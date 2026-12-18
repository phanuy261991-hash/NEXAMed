import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Encounter, Prisma } from '@prisma/client';
import {
  ConcurrentModificationError,
  EncounterNotInConsultationError,
  getVietnamDateString,
  maxDataScope,
  VaccinationOrderItemInvalidError,
  VaccinationOrderLockedError,
} from '@nexamed/core';
import type {
  CancelVaccinationOrderItemRequest,
  DataScope,
  GetVaccinationOrderResponse,
  SaveVaccinationOrderRequest,
  SignVaccinationOrderRequest,
  VaccinationCatalogVaccine,
  VaccinationOrderItem,
  VaccinationPackDoseOption,
  VaccinationPackRef,
  VaccinationQuickPackRequest,
  VaccinePackStatus,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findScopesForUserPermission } from '../../infrastructure/persistence/permission-lookup.helper';
import type { RequestMeta } from '../../common/request-meta';
import { InvoiceRepository } from '../billing/invoice.repository';
import { BusinessCodeService } from '../clinic/business-code.service';
import { EncounterRepository } from '../encounter/encounter.repository';
import { PricingService } from '../pricing/pricing.service';
import { packDoseEligibility, productOf, scheduleTagOf, vnDate } from './vaccination-order.helpers';
import { VaccinationOrderSignerService } from './vaccination-order-signer.service';
import { VaccinationOrderRepository, type VaccinationOrderItemData, type VaccinationOrderRow, type VaccinationPackCandidateRow } from './vaccination-order.repository';
import { VaccinePackSaleService } from './vaccine-pack-sale.service';
import { VaccinePackRepository } from './vaccine-pack.repository';
import { VaccineRepository } from './vaccine.repository';
import { doseCountsOf, fromDateOnly, toDateOnly } from './vaccine-pack-detail';

/** Ngữ cảnh một request: người làm, chi nhánh, phạm vi dữ liệu của quyền `clinical_order`. */
interface Ctx {
  tenantId: string;
  branchId: string;
  actorId: string;
  dataScope: DataScope;
}

/** Mũi gói dùng được hôm nay của bệnh nhân ở chi nhánh, đã tính sẵn nhãn lịch + điều kiện tiêm. */
interface PackDose {
  pack: VaccinationPackCandidateRow;
  item: VaccinationPackCandidateRow['items'][number];
  ref: VaccinationPackRef;
  plannedDate: string | null;
  eligibleFrom: string | null;
  /** Đã nằm trong chỉ định còn hiệu lực của lượt khám KHÁC. */
  orderedElsewhere: boolean;
  pendingChange: boolean;
}

/**
 * Chỉ định tiêm ở màn khám (docs/DECISIONS.md #341 lát 4a, mockup A/J/K/F). Phiếu THEO CHI NHÁNH của lượt khám (kế thừa qua `encounter`, lượt khám chi nhánh khác → 404);
 * chỉ lấy mũi từ gói tiêm bán ở CHI NHÁNH ĐANG LÀM VIỆC. Quyền như chỉ định CLS (`clinical_order` read/create, bác sĩ `personal` chỉ lượt khám của mình).
 * Một lượt khám nhiều phiếu, tối đa một phiếu nháp; ký là bước riêng (`sign`), tiền tiêm lẻ vào Thu ngân ngay lúc ký (chủ dự án chốt 17/12/2026).
 */
@Injectable()
export class VaccinationOrderService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: VaccinationOrderRepository,
    private readonly encounters: EncounterRepository,
    private readonly invoices: InvoiceRepository,
    private readonly vaccines: VaccineRepository,
    private readonly packs: VaccinePackRepository,
    private readonly pricing: PricingService,
    private readonly businessCodes: BusinessCodeService,
    private readonly packSale: VaccinePackSaleService,
    private readonly signer: VaccinationOrderSignerService,
  ) {}

  get(ctx: Ctx, encounterId: string): Promise<GetVaccinationOrderResponse> {
    return this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
      const encounter = await this.assertEncounterVisible(tx, ctx, encounterId);
      return this.load(tx, ctx, encounter);
    });
  }

  save(ctx: Ctx, encounterId: string, dto: SaveVaccinationOrderRequest, meta: RequestMeta): Promise<GetVaccinationOrderResponse> {
    return this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
      const encounter = await this.assertEncounterVisible(tx, ctx, encounterId);
      await this.saveWithin(tx, ctx, encounter, dto, meta);
      return this.load(tx, ctx, encounter);
    });
  }

  /** "Tạo gói nhanh tại đây" (mockup K): chốt gói cho bệnh nhân của lượt khám + thêm mũi hôm nay vào chỉ định — MỘT transaction. Cần thêm quyền Bán gói tiêm. */
  async quickPack(ctx: Ctx, encounterId: string, dto: VaccinationQuickPackRequest, meta: RequestMeta): Promise<GetVaccinationOrderResponse> {
    const prices = await this.packSale.quickSalePrices(ctx.tenantId, dto.items);
    return this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
      if (maxDataScope(await findScopesForUserPermission(tx, ctx.tenantId, ctx.actorId, 'vaccine_pack', 'sell')) === 'none') {
        throw new ForbiddenException('Bạn chưa có quyền Bán gói tiêm.');
      }
      const encounter = await this.assertEncounterVisible(tx, ctx, encounterId);
      if (encounter.status !== 'IN_CONSULTATION') throw new EncounterNotInConsultationError();
      const packId = await this.packSale.createWithin(
        tx,
        ctx.tenantId,
        ctx.branchId,
        ctx.actorId,
        { templateId: dto.templateId, buyer: { kind: 'PATIENT', patientId: encounter.patientId }, extraDiscountPercent: dto.extraDiscountPercent, items: dto.items, confirm: true },
        prices,
        '',
        meta,
      );
      const itemIds = await this.repository.listPackItemIds(tx, ctx.tenantId, packId);
      const added = [...new Set(dto.todayIndexes)].map((index) => itemIds[index]).filter((id): id is string => id !== undefined);
      await this.saveWithin(tx, ctx, encounter, { ...dto.order, items: [...dto.order.items, ...added.map((packItemId) => ({ kind: 'PACK' as const, packItemId }))] }, meta);
      return this.load(tx, ctx, encounter);
    });
  }

  /** "In & ký phiếu chỉ định tiêm": ký phiếu nháp đã lưu (lượt khám vẫn đang khám), tiền tiêm lẻ vào Thu ngân ngay. Không bắt buộc chẩn đoán chính. */
  sign(ctx: Ctx, encounterId: string, dto: SignVaccinationOrderRequest, meta: RequestMeta): Promise<GetVaccinationOrderResponse> {
    return this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
      const encounter = await this.assertEncounterVisible(tx, ctx, encounterId);
      if (encounter.status !== 'IN_CONSULTATION') throw new EncounterNotInConsultationError();
      await this.repository.lockEncounter(tx, ctx.tenantId, encounterId);
      const draft = await this.repository.findDraft(tx, ctx.tenantId, encounterId);
      if (!draft) throw new NotFoundException('Không có phiếu chỉ định tiêm nháp để ký. Tải lại.');
      if (draft.version !== dto.version) throw new ConcurrentModificationError();
      await this.signer.sign(tx, { tenantId: ctx.tenantId, branchId: ctx.branchId, encounterId, actorId: ctx.actorId }, draft, meta);
      return this.load(tx, ctx, encounter);
    });
  }

  /** "Huỷ chỉ định" một mũi của phiếu ĐÃ KÝ (chưa thu tiền): gỡ dòng tiền chưa thu, mũi gói trở lại gói. Đã thu → đi đường hoàn tiền (lát 4d). */
  cancelItem(ctx: Ctx, encounterId: string, orderId: string, itemId: string, dto: CancelVaccinationOrderItemRequest, meta: RequestMeta): Promise<GetVaccinationOrderResponse> {
    return this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
      const encounter = await this.assertEncounterVisible(tx, ctx, encounterId);
      await this.repository.lockEncounter(tx, ctx.tenantId, encounterId);
      const order = await this.repository.findById(tx, ctx.tenantId, encounterId, orderId);
      const item = order?.items.find((i) => i.id === itemId);
      if (!order || !item) throw new NotFoundException('Không tìm thấy mũi này trong chỉ định tiêm.');
      if (order.status !== 'SIGNED') throw new BadRequestException('Chỉ định chưa ký — bỏ mũi ngay trong bảng rồi lưu nháp.');
      if (order.version !== dto.version) throw new ConcurrentModificationError();
      if (item.status !== 'ORDERED') throw new VaccinationOrderLockedError('CANCELLED');

      if (item.kind === 'SINGLE') {
        const lines = await this.invoices.findLinesByVaccinationItems(tx, ctx.tenantId, [item.id]);
        if (lines.some((l) => l.invoice.status !== 'UNPAID')) throw new VaccinationOrderLockedError('PAID');
        for (const line of lines) await this.invoices.removeOrderLines(tx, ctx.tenantId, line.invoiceId, [line.id], ctx.actorId, line.lineTotal);
      }
      if ((await this.repository.cancelItem(tx, ctx.tenantId, item.id, ctx.actorId, dto.reason, new Date())) === 0) throw new VaccinationOrderLockedError('CANCELLED');
      if ((await this.repository.bumpVersion(tx, ctx.tenantId, order.id, order.version, ctx.actorId)) === 0) throw new ConcurrentModificationError();
      await writeAuditLog(tx, ctx.tenantId, {
        actorId: ctx.actorId,
        action: 'vaccination_order.item_cancelled',
        entityType: 'vaccination_order',
        entityId: order.id,
        afterJson: { itemId: item.id, kind: item.kind, vaccineId: item.vaccineId, doseNo: item.doseNo, packItemId: item.packItemId, reason: dto.reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return this.load(tx, ctx, encounter);
    });
  }

  /** Ghi nhật ký mỗi lần in phiếu chỉ định tiêm (mockup F) — web tự dựng bản in từ dữ liệu đã tải. */
  async recordPrint(ctx: Ctx, encounterId: string, orderId: string, meta: RequestMeta): Promise<void> {
    await this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
      await this.assertEncounterVisible(tx, ctx, encounterId);
      const order = await this.repository.findById(tx, ctx.tenantId, encounterId, orderId);
      if (!order || order.status !== 'SIGNED') throw new NotFoundException('Chưa có phiếu chỉ định tiêm đã ký để in.');
      await writeAuditLog(tx, ctx.tenantId, { actorId: ctx.actorId, action: 'vaccination_order.printed', entityType: 'vaccination_order', entityId: order.id, ip: meta.ip, userAgent: meta.userAgent });
    });
  }

  // ---------- nội bộ ----------

  private async assertEncounterVisible(tx: Prisma.TransactionClient, ctx: Ctx, encounterId: string): Promise<Encounter> {
    const encounter = await this.encounters.findById(tx, ctx.tenantId, ctx.branchId, encounterId);
    if (!encounter || (ctx.dataScope === 'personal' && encounter.doctorId !== ctx.actorId)) throw new NotFoundException();
    return encounter;
  }

  /** "Lưu nháp": kiểm từng mũi rồi thay toàn bộ dòng của phiếu nháp. Mũi gói đến hạn bị bỏ tick ghi nhật ký kèm lý do (mũi giữ nguyên ngày dự kiến). */
  private async saveWithin(tx: Prisma.TransactionClient, ctx: Ctx, encounter: Encounter, dto: SaveVaccinationOrderRequest, meta: RequestMeta): Promise<void> {
    if (encounter.status !== 'IN_CONSULTATION') throw new EncounterNotInConsultationError();
    await this.repository.lockEncounter(tx, ctx.tenantId, encounter.id);
    let order = await this.repository.findDraft(tx, ctx.tenantId, encounter.id);
    if ((order?.version ?? null) !== dto.version) throw new ConcurrentModificationError();
    if (!order && dto.items.length === 0 && dto.skipped.length === 0) return;

    const today = getVietnamDateString();
    const packDoses = await this.packDoses(tx, ctx, encounter, today, order?.id ?? null);
    const doseById = new Map(packDoses.map((d) => [d.item.id, d]));
    const vaccineIds = [...new Set(dto.items.map((i) => i.vaccineId).filter((id): id is string => id !== undefined))];
    const vaccines = new Map((await this.vaccines.findManyByIds(tx, ctx.tenantId, vaccineIds)).map((v) => [v.id, v]));

    // Vắc-xin đã có mũi (chưa huỷ) trong phiếu ĐÃ KÝ của lượt khám → phiếu bổ sung không chỉ định lại (tránh tiêm trùng trong ngày).
    const signedVaccines = new Map<string, string>();
    for (const signed of (await this.repository.listByEncounter(tx, ctx.tenantId, encounter.id)).filter((o) => o.status === 'SIGNED')) {
      for (const item of signed.items) if (item.status === 'ORDERED' || item.status === 'ADMINISTERED') signedVaccines.set(item.vaccineId, signed.orderNo);
    }
    const rows: VaccinationOrderItemData[] = [];
    const seenVaccines = new Set<string>();
    const orderedPackItems = new Set(dto.items.map((i) => i.packItemId).filter((id): id is string => id !== undefined));
    for (const input of dto.items) {
      let row: VaccinationOrderItemData;
      let label: string;
      if (input.kind === 'PACK') {
        const dose = doseById.get(input.packItemId as string);
        if (!dose) throw new VaccinationOrderItemInvalidError('Mũi trong gói không còn dùng được (gói đã huỷ, hết hạn, ở chi nhánh khác hoặc mũi đã chỉ định ở lượt khám khác). Tải lại rồi chọn lại.');
        label = `${dose.item.vaccine.name} mũi ${dose.item.doseNo}`;
        if (dose.orderedElsewhere) throw new VaccinationOrderItemInvalidError(`${label} đã được chỉ định ở lượt khám khác.`);
        if (dose.pendingChange) throw new VaccinationOrderItemInvalidError(`${label} đang chờ thu tiền đổi sản phẩm — thu xong mới chỉ định được.`);
        if (!dose.item.drug) throw new VaccinationOrderItemInvalidError(`${label}: gói chưa chọn sản phẩm.`);
        if (dose.eligibleFrom) throw new VaccinationOrderItemInvalidError(`${label} sớm nhất ngày ${vnDate(dose.eligibleFrom)} (theo tuổi tối thiểu và khoảng cách với mũi trước).`);
        row = { vaccineId: dose.item.vaccineId, drugId: dose.item.drug.id, doseNo: dose.item.doseNo, kind: 'PACK', packItemId: dose.item.id, singleReason: null, note: input.note || null };
      } else {
        const vaccine = vaccines.get(input.vaccineId as string);
        if (!vaccine || !vaccine.isActive) throw new VaccinationOrderItemInvalidError('Vắc-xin không còn trong danh mục.');
        label = `${vaccine.name} mũi ${input.doseNo}`;
        if (!vaccine.doses.some((d) => d.doseNo === input.doseNo)) throw new VaccinationOrderItemInvalidError(`Mũi ${input.doseNo} không có trong lịch của ${vaccine.name}.`);
        const product = vaccine.products.find((p) => p.drugId === input.drugId);
        if (!product) throw new VaccinationOrderItemInvalidError(`Sản phẩm không thuộc vắc-xin ${vaccine.name}.`);
        if (!product.drug.isActive) throw new VaccinationOrderItemInvalidError(`Sản phẩm ${product.drug.name} đã ngừng dùng, chọn sản phẩm khác.`);
        // Còn mũi cùng vắc-xin trong gói ĐÃ THU tiêm được hôm nay → mặc định dùng gói; giữ tiêm lẻ phải ghi lý do.
        const inPack = packDoses.find(
          (d) => d.item.vaccineId === vaccine.id && d.pack.status === 'PAID' && !d.orderedElsewhere && !d.pendingChange && d.eligibleFrom === null && !orderedPackItems.has(d.item.id),
        );
        if (inPack && !input.singleReason) {
          throw new VaccinationOrderItemInvalidError(`${vaccine.name}: bệnh nhân còn mũi ${inPack.item.doseNo} trong gói ${inPack.pack.packNo} — thêm mũi từ gói hoặc ghi lý do tiêm lẻ.`);
        }
        row = { vaccineId: vaccine.id, drugId: product.drugId, doseNo: input.doseNo as number, kind: 'SINGLE', packItemId: null, singleReason: inPack ? (input.singleReason ?? null) : null, note: input.note || null };
      }
      const signedIn = signedVaccines.get(row.vaccineId);
      if (signedIn) throw new VaccinationOrderItemInvalidError(`${label}: vắc-xin này đã chỉ định ở phiếu ${signedIn} hôm nay — huỷ mũi đó trước nếu muốn đổi.`);
      if (seenVaccines.has(row.vaccineId)) throw new VaccinationOrderItemInvalidError(`${label}: mỗi vắc-xin chỉ một mũi trong một lần chỉ định.`);
      seenVaccines.add(row.vaccineId);
      rows.push(row);
    }

    for (const skip of dto.skipped) {
      const dose = doseById.get(skip.packItemId);
      if (!dose || orderedPackItems.has(skip.packItemId)) throw new BadRequestException('Mũi bỏ qua không hợp lệ. Tải lại rồi thử lại.');
    }

    if (!order) {
      const orderNo = await this.businessCodes.generate(tx, ctx.tenantId, ctx.actorId, 'VACCINATION_ORDER', new Date());
      const created = await this.repository.createOrder(tx, ctx.tenantId, ctx.actorId, { branchId: ctx.branchId, encounterId: encounter.id, patientId: encounter.patientId, orderNo });
      order = { ...created, orderNo } as VaccinationOrderRow;
    } else if ((await this.repository.bumpDraftVersion(tx, ctx.tenantId, order.id, order.version, ctx.actorId)) === 0) {
      throw new ConcurrentModificationError();
    }
    await this.repository.replaceDraftItems(tx, ctx.tenantId, order.id, ctx.actorId, rows);

    await writeAuditLog(tx, ctx.tenantId, {
      actorId: ctx.actorId,
      action: 'vaccination_order.saved',
      entityType: 'vaccination_order',
      entityId: order.id,
      afterJson: { orderNo: order.orderNo, encounterId: encounter.id, items: rows.map((r) => ({ kind: r.kind, vaccineId: r.vaccineId, doseNo: r.doseNo, drugId: r.drugId, packItemId: r.packItemId })) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    for (const skip of dto.skipped) {
      const dose = doseById.get(skip.packItemId) as PackDose;
      await writeAuditLog(tx, ctx.tenantId, {
        actorId: ctx.actorId,
        action: 'vaccine_pack.dose_skipped',
        entityType: 'vaccine_pack',
        entityId: dose.pack.id,
        afterJson: { itemId: skip.packItemId, encounterId: encounter.id, plannedDate: dose.plannedDate, reason: skip.reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    }
  }

  /** Mũi của gói chờ thu / đã thu còn hạn của bệnh nhân ở chi nhánh đang làm việc. `currentOrderId` = phiếu NHÁP đang soạn (mũi đã nằm trong đó vẫn là "của mình"). */
  private async packDoses(tx: Prisma.TransactionClient, ctx: Ctx, encounter: Encounter, today: string, currentOrderId: string | null): Promise<PackDose[]> {
    const packs = await this.repository.listPackCandidates(tx, ctx.tenantId, ctx.branchId, encounter.patientId, fromDateOnly(today));
    const rules = await this.packs.findDoseRules(tx, ctx.tenantId, [...new Set(packs.flatMap((p) => p.items.map((i) => i.vaccineId)))]);
    const out: PackDose[] = [];
    for (const pack of packs) {
      if (!pack.patient) continue;
      const eligibility = packDoseEligibility({ patientDob: pack.patient.dob, expiresOn: pack.expiresOn, items: pack.items }, rules, today);
      pack.items.forEach((item, index) => {
        // Mũi đã tiêm (#341 lát 4b) không còn chỉ định được.
        if (item.orderItems.some((o) => o.status === 'ADMINISTERED')) return;
        out.push({
          pack,
          item,
          ref: { packId: pack.id, packNo: pack.packNo, name: pack.name, status: pack.status as VaccinePackStatus, position: index + 1, itemCount: pack.items.length },
          plannedDate: item.plannedDate ? toDateOnly(item.plannedDate) : null,
          eligibleFrom: eligibility.get(item.id) ?? null,
          orderedElsewhere: item.orderItems.some((o) => o.orderId !== currentOrderId),
          pendingChange: item.changes.length > 0,
        });
      });
    }
    return out;
  }

  /** Dựng phản hồi: phiếu (nếu có) + mũi gói chỉ định được + danh mục vắc-xin cho mũi tiêm lẻ (giá hôm nay, mũi gợi ý). */
  private async load(tx: Prisma.TransactionClient, ctx: Ctx, encounter: Encounter): Promise<GetVaccinationOrderResponse> {
    const today = getVietnamDateString();
    const orders = await this.repository.listByEncounter(tx, ctx.tenantId, encounter.id);
    const draftId = orders.find((o) => o.status === 'DRAFT')?.id ?? null;
    const packDoses = await this.packDoses(tx, ctx, encounter, today, draftId);
    const catalogRows = (await this.vaccines.list(tx, ctx.tenantId)).filter((v) => v.isActive && v.products.some((p) => p.drug.isActive));
    const orderItems = orders.flatMap((o) => o.items);
    const vaccineIds = [...new Set([...catalogRows.map((v) => v.id), ...packDoses.map((d) => d.item.vaccineId), ...orderItems.map((i) => i.vaccineId)])];
    const doseCounts = doseCountsOf(await this.packs.findDoseRules(tx, ctx.tenantId, vaccineIds));
    const prior = await this.repository.countPriorDoses(tx, ctx.tenantId, encounter.patientId);
    const drugIds = [
      ...catalogRows.flatMap((v) => v.products.map((p) => p.drugId)),
      ...packDoses.flatMap((d) => (d.item.drug ? [d.item.drug.id] : [])),
      ...orderItems.map((i) => i.drugId),
    ];
    const prices = await this.pricing.resolveDrugBaseUnitPricesWithin(tx, ctx.tenantId, today, drugIds);
    const signerNames = new Map<string, string | null>();
    for (const id of new Set(orders.map((o) => o.signedBy).filter((v): v is string => v !== null))) signerNames.set(id, await this.repository.findUserName(tx, ctx.tenantId, id));

    const packDoseOptions: VaccinationPackDoseOption[] = packDoses
      .filter((d) => !d.orderedElsewhere && !d.pendingChange)
      .map((d) => ({
        packItemId: d.item.id,
        vaccineId: d.item.vaccineId,
        vaccineName: d.item.vaccine.name,
        doseNo: d.item.doseNo,
        doseCount: doseCounts.get(d.item.vaccineId) ?? d.item.doseNo,
        product: d.item.drug ? productOf(d.item.drug, prices) : null,
        pack: d.ref,
        plannedDate: d.plannedDate,
        scheduleTag: scheduleTagOf(d.plannedDate, today),
        eligibleToday: d.eligibleFrom === null,
        eligibleFrom: d.eligibleFrom,
      }));

    const catalog: VaccinationCatalogVaccine[] = catalogRows.map((v) => {
      const maxDose = v.doses.reduce((m, d) => Math.max(m, d.doseNo), 1);
      return {
        vaccineId: v.id,
        name: v.name,
        disease: v.disease,
        doseCount: doseCounts.get(v.id) ?? v.doses.length,
        suggestedDoseNo: Math.min((prior.get(v.id) ?? 0) + 1, maxDose),
        products: v.products.filter((p) => p.drug.isActive).map((p) => productOf(p.drug, prices)),
      };
    });

    return {
      orders: orders.map((order) => ({
        id: order.id,
        orderNo: order.orderNo,
        status: order.status as 'DRAFT' | 'SIGNED',
        signedAt: order.signedAt?.toISOString() ?? null,
        signedByName: order.signedBy ? (signerNames.get(order.signedBy) ?? null) : null,
        version: order.version,
        items: order.items.map((item) => this.toItem(item, order.status === 'SIGNED', doseCounts, prices, today)),
      })),
      packDoses: packDoseOptions,
      catalog,
    };
  }

  private toItem(
    item: VaccinationOrderRow['items'][number],
    signed: boolean,
    doseCounts: ReadonlyMap<string, number>,
    prices: ReadonlyMap<string, number | null>,
    today: string,
  ): VaccinationOrderItem {
    const pack = item.packItem?.pack ?? null;
    const plannedDate = item.packItem?.plannedDate ? toDateOnly(item.packItem.plannedDate) : null;
    const invoice = item.invoiceLines[0]?.invoice ?? null;
    const position = pack ? pack.items.findIndex((i) => i.id === item.packItemId) + 1 : 0;
    let unitPrice: number | null;
    if (item.kind === 'PACK') unitPrice = 0;
    else if (signed && item.unitPrice !== null) unitPrice = Number(item.unitPrice);
    else unitPrice = prices.get(item.drugId) ?? null;
    return {
      id: item.id,
      kind: item.kind as 'PACK' | 'SINGLE',
      status: item.status as VaccinationOrderItem['status'],
      vaccineId: item.vaccineId,
      vaccineName: item.vaccine.name,
      doseNo: item.doseNo,
      doseCount: doseCounts.get(item.vaccineId) ?? item.doseNo,
      product: productOf(item.drug, prices),
      pack: pack ? { packId: pack.id, packNo: pack.packNo, name: pack.name, status: pack.status as VaccinePackStatus, position, itemCount: pack.items.length } : null,
      packItemId: item.packItemId,
      plannedDate,
      scheduleTag: item.kind === 'PACK' ? scheduleTagOf(plannedDate, today) : 'EXTRA',
      unitPrice,
      singleReason: item.singleReason,
      note: item.note,
      invoiceStatus: invoice ? (invoice.status as VaccinationOrderItem['invoiceStatus']) : null,
      invoiceNo: invoice?.invoiceNo ?? null,
      cancelledAt: item.cancelledAt?.toISOString() ?? null,
      cancelReason: item.cancelReason,
      administeredAt: item.records[0]?.administeredAt.toISOString() ?? null,
      notGivenReason: (item.notGivenReason as VaccinationOrderItem['notGivenReason']) ?? null,
      notGivenNote: item.notGivenNote,
    };
  }
}
