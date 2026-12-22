import { BadRequestException, Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  CLINIC_CONFIG_READER_PORT,
  ConcurrentModificationError,
  DOCTOR_DIRECTORY_PORT,
  VACCINE_PLAN_MAX_DAYS,
  VACCINE_PLAN_SINGLE_LOOKBACK_DAYS,
  VaccineEstimateLockedError,
  addDaysToDateString,
  buildVaccinePlanSlices,
  computeVaccinePlan,
  convertToBaseUnitQuantity,
  diffDateStrings,
  freeVaccineLots,
  getVietnamDateString,
  isValidDateString,
  vaccinePlanSliceDays,
  vietnamDayStartUtc,
  type ClinicConfigReaderPort,
  type DoctorDirectoryPort,
  type VaccinePlanInput,
  type VaccinePlanSlice,
} from '@nexamed/core';
import type {
  CreateVaccineEstimateRequest,
  CreateVaccinePlanOrdersRequest,
  CreateVaccinePlanOrdersResponse,
  DataScope,
  ListVaccineEstimatesQuery,
  ListVaccineEstimatesResponse,
  UpdateVaccineEstimateRequest,
  VaccineAvailability,
  VaccineEstimateDetail,
  VaccineEstimateStatus,
  VaccinePlan,
  VaccinePlanDetail,
  VaccinePlanQuery,
  VaccinePlanRow,
} from '@nexamed/shared';
import type { Prisma } from '@prisma/client';
import { requireBranchId } from '../../common/branch-context';
import { ReportBranchScopeService, type ReportBranchScope } from '../../common/report-branch-scope.service';
import { buildReportExportContext, type ReportExportContext } from '../../common/report-export-support';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { BusinessCodeService } from '../clinic/business-code.service';
import { ClinicProfileService } from '../clinic/clinic-profile.service';
import { PurchaseOrderService } from '../inventory/purchase-order.service';
import { VaccinePlanRepository, type EstimateWithLines, type PlanIncomingRow, type PlanProductRow } from './vaccine-plan.repository';

interface Actor {
  tenantId: string;
  userId: string;
  branchId: string | null;
}
type PlanParams = Pick<VaccinePlanQuery, 'period' | 'to' | 'single' | 'reserve'>;
interface Period {
  from: string;
  to: string;
  slices: VaccinePlanSlice[];
}

const PERIOD_DAYS = { '1M': 30, '3M': 90, '6M': 180 } as const;
const PERIOD_NAME = { '1M': '1 tháng', '3M': '3 tháng', '6M': '6 tháng' } as const;
const HELD_LIST_LIMIT = 100;
const ESTIMATE_LIST_LIMIT = 200;
const viDate = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const toDate = (d: string) => new Date(`${d}T00:00:00Z`);
const toDateOnly = (d: Date) => d.toISOString().slice(0, 10);
const stockOf = (lots: readonly { quantity: number }[]) => lots.reduce((s, l) => s + l.quantity, 0);
const lineAmount = (quantity: number, unitCost: number | null) => (unitCost === null ? 0 : quantity * unitCost);

/**
 * "Kế hoạch vắc-xin" (docs/DECISIONS.md #345). Mỗi lần tính cho MỘT chi nhánh; xem chi nhánh khác cần `company_report.read`, còn lập dự toán và đặt hàng chỉ cho chi nhánh đang làm.
 * Phạm vi, cấu hình, tên người dùng đọc TRƯỚC khi mở transaction (#264).
 */
@Injectable()
export class VaccinePlanService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: VaccinePlanRepository,
    private readonly branchScope: ReportBranchScopeService,
    private readonly businessCodes: BusinessCodeService,
    private readonly purchaseOrders: PurchaseOrderService,
    private readonly clinicProfileService: ClinicProfileService,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfig: ClinicConfigReaderPort,
  ) {}

  private resolveBranch(actor: Actor, branchId: string | undefined): Promise<ReportBranchScope> {
    const current = requireBranchId(actor);
    return this.branchScope.resolve(actor, branchId && branchId !== current ? { scope: 'pick', branchIds: [branchId] } : { scope: 'current', branchIds: [] });
  }

  private resolvePeriod(p: PlanParams, now: Date): Period {
    const from = getVietnamDateString(now);
    let to: string;
    if (p.period === 'CUSTOM') {
      if (!p.to || !isValidDateString(p.to)) throw new BadRequestException('Chọn ngày kết thúc của kỳ.');
      if (p.to < from) throw new BadRequestException('Ngày kết thúc phải từ hôm nay trở đi.');
      if ((diffDateStrings(from, p.to) ?? 0) + 1 > VACCINE_PLAN_MAX_DAYS) throw new BadRequestException(`Chỉ tính được tối đa ${VACCINE_PLAN_MAX_DAYS} ngày một lần.`);
      to = p.to;
    } else to = addDaysToDateString(from, PERIOD_DAYS[p.period] - 1)!;
    return { from, to, slices: buildVaccinePlanSlices(from, to) };
  }

  /** Hàng đang đặt đổi ra liều. Đơn vị không còn trong chuỗi quy đổi thì coi như đơn vị cơ sở. */
  private async incomingByDrug(tx: Prisma.TransactionClient, tenantId: string, rows: readonly PlanIncomingRow[], products: ReadonlyMap<string, string | null>) {
    const units = await this.repository.listUnits(tx, tenantId, [...new Set(rows.map((r) => r.drugId))]);
    const result = new Map<string, { date: string | null; quantity: number }[]>();
    for (const r of rows) {
      const base = products.get(r.drugId) ?? r.unitCode;
      const quantity = convertToBaseUnitQuantity(base, units.filter((u) => u.drugId === r.drugId), r.unitCode, r.quantity) ?? r.quantity;
      result.set(r.drugId, [...(result.get(r.drugId) ?? []), { date: r.date, quantity }]);
    }
    return result;
  }

  /** Dữ liệu vào của công thức cho mọi mặt hàng vắc-xin (hoặc chỉ `drugIds`). */
  private async loadInputs(tx: Prisma.TransactionClient, tenantId: string, branchId: string, period: Period, params: PlanParams, drugIds: readonly string[] | null) {
    const products = (await this.repository.listProducts(tx, tenantId)).filter((p) => drugIds === null || drugIds.includes(p.drugId));
    const lots = await this.repository.usableLots(tx, tenantId, branchId, period.from, drugIds);
    const demand = await this.repository.packDemand(tx, tenantId, branchId, period.from, period.to, drugIds);
    const since = vietnamDayStartUtc(addDaysToDateString(period.from, 1 - VACCINE_PLAN_SINGLE_LOOKBACK_DAYS)!);
    const singles = params.single === 'AVERAGE' ? await this.repository.singleCounts(tx, tenantId, branchId, since, drugIds) : new Map<string, number>();
    const incoming = await this.incomingByDrug(tx, tenantId, await this.repository.listIncoming(tx, tenantId, branchId, drugIds), new Map(products.map((p) => [p.drugId, p.baseUnitCode])));
    const packDates = new Map<string, string[]>();
    for (const d of demand) packDates.set(d.drugId, [...(packDates.get(d.drugId) ?? []), ...new Array<string>(d.count).fill(d.date)]);
    return products.map((product) => {
      const input: VaccinePlanInput = {
        ...period,
        lots: lots.get(product.drugId) ?? [],
        incoming: incoming.get(product.drugId) ?? [],
        packDates: packDates.get(product.drugId) ?? [],
        singleLast90Days: singles.get(product.drugId) ?? 0,
        reservePercent: params.reserve,
      };
      return { product, stock: stockOf(input.lots), result: computeVaccinePlan(input) };
    });
  }

  // ---- Nhu cầu ----

  private toRow(product: PlanProductRow, stock: number, r: ReturnType<typeof computeVaccinePlan>, supplierId: string | null): VaccinePlanRow {
    const { drugId, drugName, unitCost, vaccineId, vaccineName } = product;
    return { drugId, drugName, unitCost, vaccineId, vaccineName, stock, expiring: r.expiring, incoming: r.incoming, incomingDate: r.incomingDate, pack: r.pack, single: r.single, reserve: r.reserve, order: r.order, runOutDate: r.runOutDate, supplierId };
  }

  async getPlan(actor: Actor, query: VaccinePlanQuery, now: Date = new Date()): Promise<{ plan: VaccinePlan; scope: ReportBranchScope }> {
    const scope = await this.resolveBranch(actor, query.branchId);
    const branchId = scope.branchIds[0]!;
    const period = this.resolvePeriod(query, now);
    const { items, suppliers } = await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const loaded = await this.loadInputs(tx, actor.tenantId, branchId, period, query, null);
      return { items: loaded, suppliers: await this.repository.lastSuppliers(tx, actor.tenantId, loaded.filter((i) => i.result.need > 0).map((i) => i.product.drugId)) };
    });
    const rows = items
      .map((i) => this.toRow(i.product, i.stock, i.result, suppliers.get(i.product.drugId) ?? null))
      .filter((r) => r.stock + r.incoming + r.pack + r.single > 0 && (query.status === 'ALL' || (query.status === 'NEED') === r.order > 0))
      // Cần đặt trước, hết hàng sớm trước; còn lại theo tên.
      .sort((a, b) => Number(b.order > 0) - Number(a.order > 0) || (a.runOutDate ?? '9999').localeCompare(b.runOutDate ?? '9999') || a.vaccineName.localeCompare(b.vaccineName, 'vi') || a.drugName.localeCompare(b.drugName, 'vi'));
    const sum = (pick: (r: VaccinePlanRow) => number) => rows.reduce((s, r) => s + pick(r), 0);
    const plan: VaccinePlan = {
      generatedAt: now.toISOString(),
      from: period.from,
      to: period.to,
      branchId,
      branchName: scope.names.get(branchId) ?? '',
      isCurrentBranch: branchId === actor.branchId,
      summary: {
        pack: sum((r) => r.pack),
        stock: sum((r) => r.stock),
        expiring: sum((r) => r.expiring),
        incoming: sum((r) => r.incoming),
        single: sum((r) => r.single),
        reserve: sum((r) => r.reserve),
        order: sum((r) => r.order),
        orderVaccines: rows.filter((r) => r.order > 0).length,
        amount: sum((r) => lineAmount(r.order, r.unitCost)),
        unpricedVaccines: rows.filter((r) => r.order > 0 && r.unitCost === null).length,
      },
      rows,
    };
    return { plan, scope };
  }

  async getDetail(actor: Actor, drugId: string, query: VaccinePlanQuery, now: Date = new Date()): Promise<VaccinePlanDetail> {
    const branchId = (await this.resolveBranch(actor, query.branchId)).branchIds[0]!;
    const period = this.resolvePeriod(query, now);
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const [item] = await this.loadInputs(tx, actor.tenantId, branchId, period, query, [drugId]);
      if (!item) throw new NotFoundException();
      return {
        drugId,
        drugName: item.product.drugName,
        vaccineName: item.product.vaccineName,
        slices: item.result.slices,
        expiring: item.result.expiring,
        lots: await this.repository.listLots(tx, actor.tenantId, branchId, period.from, drugId),
        heldTotal: item.result.pack,
        held: await this.repository.listHeld(tx, actor.tenantId, branchId, period.from, period.to, drugId, HELD_LIST_LIMIT),
      };
    });
  }

  // ---- Bảng dự toán ----

  async createEstimate(actor: Actor, dto: CreateVaccineEstimateRequest, meta: RequestMeta, now: Date = new Date()): Promise<VaccineEstimateDetail> {
    const branchId = requireBranchId(actor);
    const period = this.resolvePeriod(dto, now);
    const id = await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const loaded = await this.loadInputs(tx, actor.tenantId, branchId, period, dto, dto.drugIds ?? null);
      if (dto.drugIds && loaded.length !== new Set(dto.drugIds).size) throw new UnprocessableEntityException('Có vắc-xin không còn trong danh mục. Bấm Làm mới rồi chọn lại.');
      const items = loaded
        .filter((i) => dto.drugIds !== undefined || i.result.need > 0)
        .sort((a, b) => a.product.vaccineName.localeCompare(b.product.vaccineName, 'vi') || a.product.drugName.localeCompare(b.product.drugName, 'vi'));
      if (items.length === 0) throw new UnprocessableEntityException('Không có vắc-xin nào cần dùng trong kỳ này nên chưa lập được bảng dự toán.');
      const estimateNo = await this.businessCodes.generate(tx, actor.tenantId, actor.userId, 'VACCINE_ESTIMATE', now);
      const estimateId = await this.repository.createEstimate(
        tx,
        actor.tenantId,
        actor.userId,
        {
          branchId,
          estimateNo,
          name: dto.period === 'CUSTOM' ? `Dự toán vắc-xin đến ${viDate(period.to)}` : `Dự toán vắc-xin ${PERIOD_NAME[dto.period]}, từ ${viDate(period.from)}`,
          periodFrom: toDate(period.from),
          periodTo: toDate(period.to),
          sliceDays: vaccinePlanSliceDays(period.from, period.to),
          includeSingle: dto.single === 'AVERAGE',
          reservePercent: dto.reserve,
        },
        items.map(({ product, stock, result }) => ({
          vaccineId: product.vaccineId,
          drugId: product.drugId,
          sliceNeeds: result.slices.map((s) => s.pack + s.single),
          reserveQuantity: result.reserve,
          // Chỉ phần dùng kịp trước hạn, để Tổng cần − Tồn và đang đặt = Cần đặt.
          stockQuantity: stock - result.expiring,
          incomingQuantity: result.incoming,
          orderQuantity: result.order,
          unitCost: product.unitCost === null ? null : BigInt(product.unitCost),
        })),
      );
      await this.audit(tx, actor, 'vaccine_estimate.created', estimateId, { estimateNo, from: period.from, to: period.to, lineCount: items.length }, meta);
      return estimateId;
    });
    return this.getEstimate(actor, id);
  }

  async listEstimates(actor: Actor, query: ListVaccineEstimatesQuery): Promise<ListVaccineEstimatesResponse> {
    const scope = await this.resolveBranch(actor, query.branchId);
    const branchId = scope.branchIds[0]!;
    const { total, items } = await this.unitOfWork.runInTenantScope(actor.tenantId, (tx) => this.repository.listEstimates(tx, actor.tenantId, branchId, query.status, ESTIMATE_LIST_LIMIT));
    const names = await this.doctorDirectory.getUserFullNames(actor.tenantId, [...new Set(items.map((i) => i.createdBy))]);
    return { branchId, branchName: scope.names.get(branchId) ?? '', total, items: items.map((e) => this.toSummary(e, names)) };
  }

  private toSummary(e: Omit<EstimateWithLines, 'lines'> & { lines: { orderQuantity: number; unitCost: bigint | null }[] }, names: Map<string, string>) {
    return {
      id: e.id,
      estimateNo: e.estimateNo,
      name: e.name,
      from: toDateOnly(e.periodFrom),
      to: toDateOnly(e.periodTo),
      status: e.status as VaccineEstimateStatus,
      orderQuantity: e.lines.reduce((s, l) => s + l.orderQuantity, 0),
      amount: e.lines.reduce((s, l) => s + lineAmount(l.orderQuantity, l.unitCost === null ? null : Number(l.unitCost)), 0),
      createdByName: names.get(e.createdBy) ?? 'Không rõ',
      createdAt: e.createdAt.toISOString(),
    };
  }

  /** Bảng của chi nhánh khác: chỉ xem được khi có `company_report.read`, còn lại 404. */
  async getEstimate(actor: Actor, id: string): Promise<VaccineEstimateDetail> {
    const loaded = await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const row = await this.repository.findEstimate(tx, actor.tenantId, id);
      return row && { row, suppliers: await this.repository.lastSuppliers(tx, actor.tenantId, row.lines.map((l) => l.drugId)) };
    });
    if (!loaded) throw new NotFoundException();
    const { row, suppliers } = loaded;
    await this.branchScope.assertCanReadBranch(actor, row.branchId);
    const scope = await this.resolveBranch(actor, row.branchId);
    const names = await this.doctorDirectory.getUserFullNames(actor.tenantId, [row.createdBy]);
    const summary = this.toSummary(row, names);
    return {
      ...summary,
      note: row.note,
      branchId: row.branchId,
      branchName: scope.names.get(row.branchId) ?? '',
      isCurrentBranch: row.branchId === actor.branchId,
      slices: buildVaccinePlanSlices(summary.from, summary.to, row.sliceDays),
      lines: row.lines.map((l) => {
        const unitCost = l.unitCost === null ? null : Number(l.unitCost);
        return {
          id: l.id,
          drugId: l.drugId,
          drugName: l.drug.name,
          vaccineId: l.vaccineId,
          vaccineName: l.vaccine.name,
          sliceNeeds: l.sliceNeeds,
          reserve: l.reserveQuantity,
          need: l.sliceNeeds.reduce((s, n) => s + n, 0) + l.reserveQuantity,
          supply: l.stockQuantity + l.incomingQuantity,
          orderQuantity: l.orderQuantity,
          unitCost,
          amount: lineAmount(l.orderQuantity, unitCost),
          supplierId: suppliers.get(l.drugId) ?? null,
        };
      }),
      version: row.version,
    };
  }

  /** Bảng còn Nháp của ĐÚNG chi nhánh đang làm; chi nhánh khác → 404. */
  private async requireDraft(tx: Prisma.TransactionClient, actor: Actor, id: string): Promise<EstimateWithLines> {
    const row = await this.repository.findEstimate(tx, actor.tenantId, id);
    if (!row || row.branchId !== requireBranchId(actor)) throw new NotFoundException();
    if (row.status !== 'DRAFT') throw new VaccineEstimateLockedError();
    return row;
  }

  async updateEstimate(actor: Actor, id: string, dto: UpdateVaccineEstimateRequest, meta: RequestMeta): Promise<VaccineEstimateDetail> {
    await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const row = await this.requireDraft(tx, actor, id);
      const current = new Map(row.lines.map((l) => [l.id, l.orderQuantity]));
      if (dto.lines.some((l) => !current.has(l.id))) throw new UnprocessableEntityException('Bảng dự toán đã thay đổi. Tải lại rồi sửa tiếp.');
      if ((await this.repository.updateDraft(tx, actor.tenantId, id, dto.version, actor.userId, { name: dto.name, note: dto.note || null })) === 0) throw new ConcurrentModificationError();
      const changed = dto.lines.filter((l) => current.get(l.id) !== l.orderQuantity);
      for (const l of changed) await this.repository.setOrderQuantity(tx, actor.tenantId, id, l.id, actor.userId, l.orderQuantity);
      await this.audit(tx, actor, 'vaccine_estimate.updated', id, { estimateNo: row.estimateNo, changedLines: changed.map((l) => ({ lineId: l.id, from: current.get(l.id)!, to: l.orderQuantity })) }, meta);
    });
    return this.getEstimate(actor, id);
  }

  // ---- Tạo đơn đặt hàng ----

  /** Lập mọi đơn trong MỘT transaction: một đơn lỗi thì không đơn nào được tạo. Đơn dùng đơn vị cơ sở (liều) của mặt hàng. */
  async createOrders(actor: Actor, dataScope: DataScope, dto: CreateVaccinePlanOrdersRequest, meta: RequestMeta): Promise<CreateVaccinePlanOrdersResponse> {
    const ctx = await this.purchaseOrders.prepareCreate(actor.tenantId, requireBranchId(actor), actor.userId, dataScope);
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const estimate = dto.estimateId ? await this.requireDraft(tx, actor, dto.estimateId) : null;
      const products = new Map((await this.repository.listProducts(tx, actor.tenantId)).map((p) => [p.drugId, p]));
      const orders: { id: string; orderNo: string }[] = [];
      for (const o of dto.orders) {
        const lines = o.lines.map((l) => {
          const product = products.get(l.drugId);
          if (!product) throw new UnprocessableEntityException('Có mặt hàng không phải vắc-xin trong danh mục. Bấm Làm mới rồi chọn lại.');
          if (!product.baseUnitCode) throw new UnprocessableEntityException(`"${product.drugName}" chưa có đơn vị tính nên chưa đặt hàng được.`);
          return { drugId: l.drugId, unitCode: product.baseUnitCode, quantity: l.quantity, expectedUnitCost: l.unitCost };
        });
        const note = estimate ? `Theo bảng dự toán ${estimate.estimateNo}` : null;
        orders.push(await this.purchaseOrders.createInTx(tx, ctx, { supplierId: o.supplierId, warehouseId: o.warehouseId, expectedDate: o.expectedDate, note, lines }, dto.submit, meta));
      }
      if (estimate && dto.submit) {
        const count = await this.repository.updateDraft(tx, actor.tenantId, estimate.id, estimate.version, actor.userId, { status: 'ORDERED', orderedAt: new Date(), orderedBy: actor.userId });
        if (count === 0) throw new ConcurrentModificationError();
        await this.audit(tx, actor, 'vaccine_estimate.ordered', estimate.id, { estimateNo: estimate.estimateNo, orderNos: orders.map((o) => o.orderNo) }, meta);
      }
      return { orders, submitted: dto.submit };
    });
  }

  // ---- Cảnh báo khi bán gói / chỉ định tiêm lẻ ----

  async getAvailability(actor: Actor, drugIds: readonly string[], now: Date = new Date()): Promise<VaccineAvailability> {
    const branchId = requireBranchId(actor);
    const { vaccineStockHoldDays: holdDays } = await this.clinicConfig.getVaccinationSettings(actor.tenantId);
    const today = getVietnamDateString(now);
    const until = addDaysToDateString(today, holdDays)!;
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const lots = await this.repository.usableLots(tx, actor.tenantId, branchId, today, drugIds);
      const demand = await this.repository.packDemand(tx, actor.tenantId, branchId, today, until, drugIds);
      const singles = await this.repository.openSingleOrders(tx, actor.tenantId, branchId, drugIds);
      const incoming = await this.repository.listIncoming(tx, actor.tenantId, branchId, drugIds);
      return {
        holdDays,
        until,
        items: drugIds.map((drugId) => {
          const onHand = lots.get(drugId) ?? [];
          const heldDates = [...new Array<string>(singles.get(drugId) ?? 0).fill(today), ...demand.flatMap((d) => (d.drugId === drugId ? new Array<string>(d.count).fill(d.date) : []))];
          const freeLots = freeVaccineLots(onHand, heldDates);
          // Hẹn giao đã qua thì không báo ngày (không chắc khi nào về).
          const dates = incoming.flatMap((i) => (i.drugId === drugId && i.date !== null && i.date >= today ? [i.date] : [])).sort();
          return { drugId, stock: stockOf(onHand), held: heldDates.length, sellable: stockOf(freeLots), freeLots, arrivalDate: dates[0] ?? null };
        }),
      };
    });
  }

  // ---- Excel, nhật ký ----

  async exportContext(actor: Actor, branchId: string, now: Date): Promise<ReportExportContext> {
    const [scope, header, names] = [await this.resolveBranch(actor, branchId), await this.clinicProfileService.getPrintHeader(actor.tenantId, branchId), await this.doctorDirectory.getUserFullNames(actor.tenantId, [actor.userId])];
    return buildReportExportContext(header.name, header.branchName ?? null, scope, names.get(actor.userId) ?? 'Không rõ', now);
  }

  async recordExport(actor: Actor, action: 'vaccine_plan.exported' | 'vaccine_estimate.exported', entityId: string, after: Prisma.InputJsonObject, meta: RequestMeta): Promise<void> {
    await this.unitOfWork.runInTenantScope(actor.tenantId, (tx) => this.audit(tx, actor, action, entityId, after, meta));
  }

  private async audit(tx: Prisma.TransactionClient, actor: Actor, action: string, entityId: string, afterJson: Prisma.InputJsonObject, meta: RequestMeta): Promise<void> {
    const entityType = action === 'vaccine_plan.exported' ? 'vaccine_plan_export' : 'vaccine_estimate';
    await writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action, entityType, entityId, afterJson, ip: meta.ip, userAgent: meta.userAgent });
  }
}
