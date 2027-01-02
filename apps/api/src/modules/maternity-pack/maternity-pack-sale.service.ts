import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  addDaysToDateString,
  CLINIC_CONFIG_READER_PORT,
  computeMaternityPackPrice,
  ConcurrentModificationError,
  getVietnamDateString,
  isMaternityPackCustomized,
  MATERNITY_POSTPARTUM_DAYS,
  MaternityPackConflictError,
  MaternityPackInvalidError,
  MaternityPackStateError,
  maternityPackUnitPrice,
  maternityServiceKey,
  resolveMaternityPricing,
  SpecialtyNotEnabledError,
  type ClinicConfigReaderPort,
} from '@nexamed/core';
import {
  specialtyCapabilities,
  type CancelMaternityPackRequest,
  type CreateMaternityPackRequest,
  type ListMaternityPacksQuery,
  type ListMaternityPacksResponse,
  type MaternityPackContext,
  type MaternityPackDetail,
  type MaternityPackItemInput,
  type MaternityPackPricingMode,
  type OpenMaternityEpisodeRequest,
  type PatientMaternityPack,
  type UpdateMaternityPackRequest,
} from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { InvoiceRepository } from '../billing/invoice.repository';
import { CareEpisodeService } from '../care-episode/care-episode.service';
import { BusinessCodeService } from '../clinic/business-code.service';
import { PatientBirthHistoryRepository } from '../patient/patient-birth-history.repository';
import { MaternityCatalogService } from './maternity-catalog.service';
import { MaternityPackCoverageService } from './maternity-pack-coverage.service';
import { stageOf, toBuyer, toEpisode, toMaternityPackDetail, toMaternityPackListItem, type MaternityViewContext } from './maternity-pack-detail';
import { MATERNITY_LIST_LIMIT, MaternityPackRepository, serviceOf, type MaternityPackData, type MaternityPackRow } from './maternity-pack.repository';
import { MaternityPackTemplateRepository, type MaternityTemplateRow } from './maternity-pack-template.repository';

type Tx = Prisma.TransactionClient;
export interface MaternityActor {
  tenantId: string;
  branchId: string;
  userId: string;
  meta: RequestMeta;
}
type SaveRequest = CreateMaternityPackRequest | UpdateMaternityPackRequest;
/** Cấu hình đọc qua port TRƯỚC transaction. */
type ViewSettings = Pick<MaternityViewContext, 'holdDays' | 'remindDays'>;

/** Dòng của gói mẫu đã chọn dịch vụ. */
const templateItems = (template: MaternityTemplateRow): MaternityPackItemInput[] =>
  template.items.flatMap((i) => ((i.examTypeCode ?? i.technicalServiceId) === null ? [] : [{ ...serviceOf(i), fromWeek: i.fromWeek, toWeek: i.toWeek, postpartum: i.isPostpartum, quantity: i.quantity }]));

/**
 * Bán gói thai sản (docs/DECISIONS.md #369): tư vấn, chốt, sửa, huỷ khi chưa thu, danh sách và chi tiết. Danh sách và mọi thao tác theo CHI NHÁNH bán; chi tiết xem được từ chi nhánh
 * khác nhưng không có tiền. Máy chủ tự tính lại giá.
 */
@Injectable()
export class MaternityPackSaleService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly packs: MaternityPackRepository,
    private readonly templates: MaternityPackTemplateRepository,
    private readonly catalog: MaternityCatalogService,
    private readonly coverage: MaternityPackCoverageService,
    private readonly invoices: InvoiceRepository,
    private readonly businessCodes: BusinessCodeService,
    private readonly branches: PatientBirthHistoryRepository,
    private readonly careEpisodes: CareEpisodeService,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfig: ClinicConfigReaderPort,
  ) {}

  async list(actor: MaternityActor, query: ListMaternityPacksQuery): Promise<ListMaternityPacksResponse> {
    const settings = await this.settings(actor.tenantId);
    return this.unitOfWork.runInTenantScope(actor.tenantId, (tx) => this.listWithin(tx, actor, query, settings));
  }

  async listWithin(tx: Tx, actor: MaternityActor, query: ListMaternityPacksQuery, settings: ViewSettings): Promise<ListMaternityPacksResponse> {
    const { tenantId, branchId } = actor;
    const today = getVietnamDateString();
    const usableSince = new Date(`${addDaysToDateString(today, -MATERNITY_POSTPARTUM_DAYS)!}T00:00:00.000Z`);
    const rows = await this.packs.list(tx, tenantId, branchId, query.tab, usableSince, query.q);
    const names = await this.packs.userNames(tx, tenantId, rows.map((r) => r.createdBy));
    const wanted = query.tab === 'ENDED' && query.ended !== 'ALL' ? query.ended : null;
    const shown = rows.slice(0, MATERNITY_LIST_LIMIT).map((r) => toMaternityPackListItem(r, { branchId, today, names, ...settings })).filter((r) => wanted === null || r.stage === wanted);
    // Gói cần hoàn tiền nằm trên cùng.
    shown.sort((a, b) => Number(b.stage === 'NEED_REFUND') - Number(a.stage === 'NEED_REFUND'));
    return { items: shown, counts: await this.packs.counts(tx, tenantId, branchId, usableSince), truncated: rows.length > MATERNITY_LIST_LIMIT };
  }

  async get(actor: MaternityActor, id: string): Promise<MaternityPackDetail> {
    const settings = await this.settings(actor.tenantId);
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const row = await this.packs.findById(tx, actor.tenantId, id);
      // Nháp và gói chờ thu là việc riêng của chi nhánh bán; gói đã thu đi theo người bệnh.
      if (!row || (row.branchId !== actor.branchId && row.paidAt === null)) throw new NotFoundException('Không tìm thấy gói thai sản này.');
      return this.view(tx, actor, row, settings);
    });
  }

  /** Người mua, thai kỳ đang mở và gói đang có. */
  context(actor: MaternityActor, patientId: string): Promise<MaternityPackContext> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const patient = await this.packs.findPatient(tx, actor.tenantId, patientId);
      if (!patient) throw new NotFoundException('Không tìm thấy hồ sơ người bệnh.');
      const today = getVietnamDateString();
      const episode = await this.packs.findOpenEpisode(tx, actor.tenantId, patientId);
      const pack = episode ? await this.packs.findOfEpisode(tx, actor.tenantId, episode.id) : ((await this.packs.listPaidOfPatient(tx, actor.tenantId, patientId)).find((p) => stageOf(p, today) === 'ACTIVE') ?? null);
      return {
        buyer: toBuyer(patient),
        episode: episode && toEpisode(episode, today),
        currentPack: pack && { id: pack.id, name: pack.name, stage: stageOf(pack, today), remaining: pack.items.reduce((sum, i) => sum + i.quantity, 0) - pack.usages.length, atSellingBranch: pack.branchId === actor.branchId },
      };
    });
  }

  /** Mở thai kỳ ngay ở màn bán gói theo ngày đầu kỳ kinh cuối. Hai transaction nối tiếp, không lồng nhau. */
  async openEpisode(actor: MaternityActor, patientId: string, dto: OpenMaternityEpisodeRequest): Promise<MaternityPackContext> {
    const today = getVietnamDateString();
    if (dto.lastPeriodOn > today) throw new MaternityPackInvalidError('Ngày đầu kỳ kinh cuối không được sau hôm nay.');
    if (dto.lastPeriodOn < addDaysToDateString(today, -308)!) throw new MaternityPackInvalidError('Ngày đầu kỳ kinh cuối đã quá 44 tuần, kiểm tra lại.');
    await this.careEpisodes.open(actor, patientId, { kind: 'PREGNANCY', title: `Thai kỳ ${today.slice(0, 4)}`, openedOn: today, note: '', dating: { method: 'LMP', referenceOn: dto.lastPeriodOn, referenceDays: null, embryoDay: null } });
    return this.context(actor, patientId);
  }

  /** Gói đang dùng của người bệnh và các dòng của lượt khám đã tính vào gói. Không có tiền gói. */
  async forPatient(actor: MaternityActor, patientId: string, encounterId?: string): Promise<PatientMaternityPack> {
    const settings = await this.settings(actor.tenantId);
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const today = getVietnamDateString();
      const packs = await this.packs.listPaidOfPatient(tx, actor.tenantId, patientId);
      // Gói cần hoàn cũng trả về để màn khám và hộp đóng thai kỳ nhắc.
      const pack = packs.find((p) => stageOf(p, today) === 'ACTIVE') ?? packs.find((p) => stageOf(p, today) === 'NEED_REFUND');
      return {
        pack: pack ? await this.view(tx, actor, pack, settings, true) : null,
        covered: encounterId ? await this.coverage.listCovered(tx, actor.tenantId, encounterId) : [],
      };
    });
  }

  async create(actor: MaternityActor, dto: CreateMaternityPackRequest): Promise<MaternityPackDetail> {
    const { tenantId, branchId, userId } = actor;
    return this.write(actor, async (tx, settings) => {
      if (!specialtyCapabilities(await this.branches.findEnabledSpecialties(tx, tenantId, branchId)).pregnancyEpisode) throw new SpecialtyNotEnabledError();
      const careEpisodeId = await this.requireBuyer(tx, tenantId, dto);
      const pack = await this.compute(tx, tenantId, await this.requireTemplate(tx, tenantId, dto.templateId, true), dto, dto.confirm);
      const packNo = await this.businessCodes.generate(tx, tenantId, userId, 'MATERNITY_PACK', new Date());
      const id = await this.packs.create(tx, tenantId, branchId, userId, { packNo, patientId: dto.patientId, careEpisodeId, pack });
      await this.audit(tx, actor, 'maternity_pack.draft_saved', id, this.snapshot(pack));
      if (dto.confirm) await this.confirm(tx, actor, (await this.packs.lock(tx, tenantId, id))!);
      return this.view(tx, actor, (await this.packs.findById(tx, tenantId, id))!, settings);
    });
  }

  /** Sửa nháp, chốt nháp, hoặc sửa gói chờ thu (hoá đơn chờ thu theo giá mới). */
  async update(actor: MaternityActor, id: string, dto: UpdateMaternityPackRequest): Promise<MaternityPackDetail> {
    const { tenantId, userId } = actor;
    return this.write(actor, async (tx, settings) => {
      const row = await this.lockAtBranch(tx, actor, id);
      if (row.status !== 'DRAFT' && row.status !== 'PENDING_PAYMENT') throw new MaternityPackStateError();
      if (row.version !== dto.version) throw new ConcurrentModificationError();
      const pending = row.status === 'PENDING_PAYMENT';
      if (pending && (dto.patientId !== row.patientId || dto.templateId !== row.templateId)) throw new MaternityPackInvalidError('Gói đã chốt không đổi được người mua và gói mẫu. Huỷ gói này rồi tư vấn gói mới.');
      const careEpisodeId = pending ? row.careEpisodeId : await this.requireBuyer(tx, tenantId, dto);
      const pack = await this.compute(tx, tenantId, await this.requireTemplate(tx, tenantId, dto.templateId, dto.templateId !== row.templateId), dto, dto.confirm || pending);
      const { count } = await this.packs.savePlan(tx, tenantId, id, row.version, row.status, userId, pack, { patientId: dto.patientId, careEpisodeId });
      if (count === 0) throw new ConcurrentModificationError();
      await this.audit(tx, actor, pending ? 'maternity_pack.updated' : 'maternity_pack.draft_saved', id, this.snapshot(pack), { totalAmount: Number(row.totalAmount), extraDiscountPercent: row.extraDiscountPercent });
      // Thu ngân vừa thu hoặc huỷ hoá đơn trong lúc sửa thì cả lần sửa lùi theo.
      if (pending && (await this.invoices.updateMaternityPackInvoice(tx, tenantId, userId, id, { name: pack.name, amount: BigInt(pack.total) })) === 0) throw new MaternityPackStateError();
      if (!pending && dto.confirm) await this.confirm(tx, actor, (await this.packs.findById(tx, tenantId, id))!);
      return this.view(tx, actor, (await this.packs.findById(tx, tenantId, id))!, settings);
    });
  }

  async cancel(actor: MaternityActor, id: string, dto: CancelMaternityPackRequest): Promise<MaternityPackDetail> {
    const { tenantId, userId } = actor;
    return this.write(actor, async (tx, settings) => {
      const row = await this.lockAtBranch(tx, actor, id);
      if (row.status !== 'DRAFT' && row.status !== 'PENDING_PAYMENT') throw new MaternityPackStateError();
      const count = await this.packs.patch(tx, tenantId, id, dto.version, row.status, userId, { status: 'CANCELLED', cancelledAt: new Date(), cancelledBy: userId, cancelSource: 'MANUAL', cancelReason: dto.reason });
      if (count === 0) throw new ConcurrentModificationError();
      if (row.status === 'PENDING_PAYMENT' && (await this.invoices.cancelMaternityPackInvoice(tx, tenantId, userId, { packId: id })) === 0) throw new MaternityPackStateError();
      await this.audit(tx, actor, 'maternity_pack.cancelled', id, { status: 'CANCELLED', reason: dto.reason }, { status: row.status });
      return this.view(tx, actor, (await this.packs.findById(tx, tenantId, id))!, settings);
    });
  }

  // ---------- dùng chung với đổi, hoàn, trả lượt ----------

  /** Port cấu hình tự mở transaction nên đọc TRƯỚC. */
  async settings(tenantId: string): Promise<ViewSettings> {
    const s = await this.clinicConfig.getMaternityPackSettings(tenantId);
    return { holdDays: s.maternityPackHoldDays, remindDays: s.maternityPackRemindDays };
  }

  /** Một transaction ghi; đụng ràng buộc "mỗi thai kỳ một gói" thì báo bằng lời. */
  async write<T>(actor: MaternityActor, fn: (tx: Tx, settings: ViewSettings) => Promise<T>): Promise<T> {
    const settings = await this.settings(actor.tenantId);
    try {
      return await this.unitOfWork.runInTenantScope(actor.tenantId, (tx) => fn(tx, settings));
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new MaternityPackConflictError('Vừa có người thao tác trên cùng thai kỳ hoặc cùng gói này. Tải lại để xem trạng thái mới nhất.');
      throw err;
    }
  }

  async view(tx: Tx, actor: MaternityActor, row: MaternityPackRow, settings: ViewSettings, hideAmounts = false): Promise<MaternityPackDetail> {
    const names = await this.packs.userNames(tx, actor.tenantId, [row.createdBy]);
    return toMaternityPackDetail(row, { branchId: actor.branchId, today: getVietnamDateString(), names, hideAmounts, ...settings });
  }

  /** Bán, đổi, huỷ, hoàn chỉ ở chi nhánh bán: nơi khác là 404. */
  async lockAtBranch(tx: Tx, actor: MaternityActor, id: string): Promise<MaternityPackRow> {
    const row = await this.packs.lock(tx, actor.tenantId, id);
    if (!row || row.branchId !== actor.branchId) throw new NotFoundException('Không tìm thấy gói thai sản này ở chi nhánh đang làm việc.');
    return row;
  }

  async requireTemplate(tx: Tx, tenantId: string, id: string, mustBeActive: boolean): Promise<MaternityTemplateRow> {
    const template = await this.templates.findById(tx, tenantId, id);
    if (!template) throw new MaternityPackInvalidError('Không tìm thấy gói mẫu đã chọn.');
    if (mustBeActive && !template.isActive) throw new MaternityPackInvalidError('Gói mẫu này đang tắt, chọn gói khác.');
    return template;
  }

  /** Tính giá chính thức. `strict` = chốt gói: mọi dịch vụ đang dùng và có giá. */
  async compute(tx: Tx, tenantId: string, template: MaternityTemplateRow, dto: { items?: MaternityPackItemInput[]; extraDiscountPercent: number }, strict: boolean): Promise<MaternityPackData> {
    if (dto.extraDiscountPercent > template.maxExtraDiscountPercent) throw new MaternityPackInvalidError(`Gói này chỉ cho giảm thêm tối đa ${template.maxExtraDiscountPercent}%.`);
    const fromTemplate = templateItems(template);
    const inputs = dto.items ?? fromTemplate;
    const services = await this.catalog.load(tx, tenantId, inputs);
    const items = inputs.map((item, index) => {
      const service = services.get(maternityServiceKey(item));
      if (!service) throw new MaternityPackInvalidError(`Dòng ${index + 1}: dịch vụ không còn trong danh mục.`);
      if (strict && !service.isActive) throw new MaternityPackInvalidError(`${service.name} đã ngừng dùng hoặc thuộc gói chức năng chưa bật, chọn dịch vụ khác.`);
      if (strict && service.listPrice === null) throw new MaternityPackInvalidError(`${service.name} chưa có giá.`);
      return { ...item, code: service.code, name: service.name, listPrice: service.listPrice };
    });
    const customized = isMaternityPackCustomized(fromTemplate, inputs);
    const pricing = resolveMaternityPricing({ pricingMode: template.pricingMode as MaternityPackPricingMode, discountPercent: template.discountPercent, fixedPrice: template.fixedPrice === null ? null : Number(template.fixedPrice) }, customized);
    const price = computeMaternityPackPrice({ ...pricing, extraDiscountPercent: dto.extraDiscountPercent, items });
    if (strict && price.total <= 0) throw new MaternityPackInvalidError('Giá gói phải lớn hơn 0 đồng.');
    return {
      templateId: template.id,
      name: template.name,
      isCustomized: customized,
      pricingMode: pricing.pricingMode,
      discountPercent: pricing.discountPercent,
      extraDiscountPercent: dto.extraDiscountPercent,
      subtotal: price.subtotal,
      basePrice: price.basePrice,
      extraDiscountAmount: price.extraDiscountAmount,
      adjustment: 0,
      total: price.total,
      items: items.map((i) => ({ ...i, packPrice: i.listPrice === null ? null : maternityPackUnitPrice(i.listPrice, price.total, price.subtotal) })),
    };
  }

  audit(tx: Tx, actor: MaternityActor, action: string, id: string, afterJson: Prisma.InputJsonValue, beforeJson?: Prisma.InputJsonValue): Promise<unknown> {
    return writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action, entityType: 'maternity_pack', entityId: id, beforeJson, afterJson, ip: actor.meta.ip, userAgent: actor.meta.userAgent });
  }

  // ---------- nội bộ ----------

  /** Hồ sơ người mua hợp lệ; trả thai kỳ đang mở (nháp được chưa có). */
  private async requireBuyer(tx: Tx, tenantId: string, dto: SaveRequest): Promise<string | null> {
    const patient = await this.packs.findPatient(tx, tenantId, dto.patientId);
    if (!patient || patient.mergedIntoId) throw new MaternityPackInvalidError('Không tìm thấy hồ sơ người mua. Chọn lại bệnh nhân.');
    if (patient.gender === 'male') throw new MaternityPackInvalidError('Người bệnh có giới tính nam, không mua được gói thai sản.');
    const episode = await this.packs.findOpenEpisode(tx, tenantId, dto.patientId);
    if (!episode && dto.confirm) throw new MaternityPackInvalidError('Người bệnh chưa có hồ sơ thai kỳ đang theo dõi. Mở hồ sơ thai kỳ rồi chốt gói.');
    return episode?.id ?? null;
  }

  private async confirm(tx: Tx, actor: MaternityActor, row: MaternityPackRow): Promise<void> {
    const { tenantId, userId } = actor;
    const current = await this.packs.findOfEpisode(tx, tenantId, row.careEpisodeId!);
    if (current) throw new MaternityPackConflictError(`Thai kỳ này đã có gói ${current.packNo}. Mỗi thai kỳ chỉ có một gói.`);
    if ((await this.packs.patch(tx, tenantId, row.id, row.version, 'DRAFT', userId, { status: 'PENDING_PAYMENT', confirmedAt: new Date(), confirmedBy: userId })) === 0) throw new MaternityPackStateError();
    await this.invoices.createMaternityPackInvoice(tx, tenantId, userId, { packId: row.id, branchId: row.branchId, patientId: row.patientId, packNo: row.packNo, name: row.name, amount: row.totalAmount });
    await this.audit(tx, actor, 'maternity_pack.confirmed', row.id, { status: 'PENDING_PAYMENT', totalAmount: Number(row.totalAmount), extraDiscountPercent: row.extraDiscountPercent });
  }

  private snapshot(pack: MaternityPackData): Prisma.InputJsonValue {
    return {
      templateId: pack.templateId,
      isCustomized: pack.isCustomized,
      extraDiscountPercent: pack.extraDiscountPercent,
      totalAmount: pack.total,
      items: pack.items.map((i) => ({ service: maternityServiceKey(i), fromWeek: i.fromWeek, toWeek: i.toWeek, quantity: i.quantity, listPrice: i.listPrice })),
    };
  }
}
