import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

/** Gói đã bán + mũi + ngày sinh người tiêm — đủ để kích hoạt gói lúc thu tiền (tính lại ngày dự kiến, hạn dùng). */
export interface VaccinePackForActivation {
  id: string;
  status: string;
  validityMonths: number;
  patient: { dob: Date } | null;
  items: { id: string; vaccineId: string; doseNo: number; plannedDate: Date | null; plannedDateIsManual: boolean }[];
}

/** Luật mũi theo lịch (tuổi tối thiểu, khoảng cách tối thiểu so với mũi trước). */
export interface VaccineDoseRuleRow {
  vaccineId: string;
  doseNo: number;
  minAgeValue: number;
  minAgeUnit: string;
  minIntervalValue: number | null;
  minIntervalUnit: string | null;
}

/** Các cột của gói ghi khi lưu nháp / chốt / sửa (mục 5a). Người mua: `patientId` HOẶC 5 ô khách mới (CHECK `vaccine_pack_buyer_check`). */
export interface VaccinePackSaleData {
  patientId: string | null;
  buyerFullName: string | null;
  buyerDob: Date | null;
  buyerGender: string | null;
  buyerGuardianName: string | null;
  buyerPhone: string | null;
  templateId: string;
  name: string;
  isCustomized: boolean;
  pricingMode: string;
  discountPercent: number;
  maxExtraDiscountPercent: number;
  extraDiscountPercent: number;
  subtotalAmount: bigint;
  basePriceAmount: bigint;
  extraDiscountAmount: bigint;
  totalAmount: bigint;
  validityMonths: number;
}

export interface VaccinePackItemData {
  vaccineId: string;
  doseNo: number;
  drugId: string | null;
  unitPrice: bigint | null;
  fromTemplate: boolean;
  templateDrugId: string | null;
  plannedDate: Date | null;
  plannedDateIsManual: boolean;
}

const PATIENT_SELECT = { id: true, patientCode: true, fullName: true, dob: true, gender: true, phone: true, relativeFullName: true } satisfies Prisma.PatientSelect;
const INVOICE_LINE_SELECT = {
  where: { deletedAt: null, invoice: { deletedAt: null } },
  select: { invoice: { select: { id: true, invoiceNo: true, status: true } } },
  take: 1,
} satisfies Prisma.VaccinePack$invoiceLinesArgs;

const SALE_DETAIL_INCLUDE = {
  branch: { select: { name: true } },
  patient: { select: PATIENT_SELECT },
  invoiceLines: INVOICE_LINE_SELECT,
  items: {
    where: { deletedAt: null },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    include: {
      vaccine: { select: { name: true } },
      drug: { select: { id: true, name: true, manufacturerCode: true, countryOfOrigin: true, isActive: true } },
      appointment: { select: { status: true } },
    },
  },
} satisfies Prisma.VaccinePackInclude;
export type VaccinePackSaleRow = Prisma.VaccinePackGetPayload<{ include: typeof SALE_DETAIL_INCLUDE }>;

const SALE_LIST_INCLUDE = {
  patient: { select: PATIENT_SELECT },
  invoiceLines: INVOICE_LINE_SELECT,
  _count: { select: { items: { where: { deletedAt: null } } } },
} satisfies Prisma.VaccinePackInclude;
export type VaccinePackListRow = Prisma.VaccinePackGetPayload<{ include: typeof SALE_LIST_INCLUDE }>;

const CHANGE_SELECT = {
  id: true,
  packId: true,
  itemId: true,
  status: true,
  fromUnitPrice: true,
  toUnitPrice: true,
  diffAmount: true,
  appliedAt: true,
  createdAt: true,
  fromDrug: { select: { name: true } },
  toDrug: { select: { id: true, name: true, manufacturerCode: true, countryOfOrigin: true, isActive: true } },
  invoiceLines: { where: { deletedAt: null, invoice: { deletedAt: null } }, select: { invoice: { select: { id: true, invoiceNo: true, status: true } } }, take: 1 },
} satisfies Prisma.VaccinePackChangeSelect;
export type VaccinePackChangeRow = Prisma.VaccinePackChangeGetPayload<{ select: typeof CHANGE_SELECT }>;

const PENDING_STATUSES = ['DRAFT', 'PENDING_PAYMENT'];
const PATIENT_VISIBLE_STATUSES = ['PENDING_PAYMENT', 'PAID', 'REFUNDED'];
const LIST_LIMIT = 200;
const REPLACED_REASON = 'Lưu lại các mũi của gói';

/**
 * Chỗ DUY NHẤT gọi Prisma cho bảng `vaccine_pack`/`vaccine_pack_item` (gói tiêm đã bán, docs/DECISIONS.md #341 lát 3b). Mọi hàm chạy trong transaction của nơi gọi,
 * lọc `tenant_id`; chuyển trạng thái kèm điều kiện trạng thái hiện tại (trả số dòng, 0 = gói đã đổi trạng thái). Hàm của màn Bán gói lọc thêm CHI NHÁNH bán.
 */
@Injectable()
export class VaccinePackRepository {
  // ---------- Bán gói (mục 5a) ----------

  /** Gói của chi nhánh đang làm việc (chi nhánh khác / công ty khác → null, nơi gọi trả 404). */
  findSaleDetail(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string): Promise<VaccinePackSaleRow | null> {
    return tx.vaccinePack.findFirst({ where: { tenantId, branchId, id, deletedAt: null }, include: SALE_DETAIL_INCLUDE });
  }

  /**
   * "Gói tiêm đã mua" ở hồ sơ (mục 5b): gói của MỌI chi nhánh (gói đi theo người bệnh) đang chờ thu / đã thu / đã hoàn — nháp và gói đã huỷ không hiện.
   * Nơi gọi che tiền của chi nhánh người xem không được gán.
   */
  listForPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<VaccinePackSaleRow[]> {
    return tx.vaccinePack.findMany({
      where: { tenantId, patientId, deletedAt: null, status: { in: PATIENT_VISIBLE_STATUSES } },
      include: SALE_DETAIL_INCLUDE,
      orderBy: [{ confirmedAt: 'desc' }, { id: 'desc' }],
      take: LIST_LIMIT,
    });
  }

  /** Khoá phiên bản gói ĐÃ THU của chi nhánh trước khi đổi ngày mũi (0 = người khác vừa sửa / gói đã đổi trạng thái). */
  async bumpPaidVersion(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    const r = await tx.vaccinePack.updateMany({
      where: { tenantId, branchId, id, status: 'PAID', version: expectedVersion, deletedAt: null },
      data: { updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Tab "Gói chờ thanh toán" (nháp + chờ thu) hoặc "Gói đã bán hôm nay" (đã thu trong ngày, chưa hoàn) của chi nhánh. */
  listForSale(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    filter: { tab: 'pending' | 'sold_today'; q?: string; dayStart: Date; dayEnd: Date },
  ): Promise<VaccinePackListRow[]> {
    const where: Prisma.VaccinePackWhereInput = { ...this.tabWhere(tenantId, branchId, filter.tab, filter.dayStart, filter.dayEnd) };
    const q = filter.q?.trim();
    if (q) {
      const contains = { contains: q, mode: 'insensitive' as const };
      where.OR = [
        { packNo: contains },
        { buyerFullName: contains },
        { buyerPhone: contains },
        { patient: { OR: [{ fullName: contains }, { phone: contains }, { patientCode: contains }, { relativePhone: contains }] } },
      ];
    }
    return tx.vaccinePack.findMany({
      where,
      include: SALE_LIST_INCLUDE,
      orderBy: filter.tab === 'pending' ? [{ updatedAt: 'desc' }, { id: 'desc' }] : [{ paidAt: 'desc' }, { id: 'desc' }],
      take: LIST_LIMIT,
    });
  }

  countForSale(tx: Prisma.TransactionClient, tenantId: string, branchId: string, tab: 'pending' | 'sold_today', dayStart: Date, dayEnd: Date): Promise<number> {
    return tx.vaccinePack.count({ where: this.tabWhere(tenantId, branchId, tab, dayStart, dayEnd) });
  }

  private tabWhere(tenantId: string, branchId: string, tab: 'pending' | 'sold_today', dayStart: Date, dayEnd: Date): Prisma.VaccinePackWhereInput {
    return tab === 'pending'
      ? { tenantId, branchId, deletedAt: null, status: { in: PENDING_STATUSES } }
      : { tenantId, branchId, deletedAt: null, status: 'PAID', paidAt: { gte: dayStart, lt: dayEnd } };
  }

  createForSale(tx: Prisma.TransactionClient, tenantId: string, branchId: string, actorId: string, packNo: string, data: VaccinePackSaleData): Promise<{ id: string }> {
    return tx.vaccinePack.create({ data: { ...data, tenantId, branchId, packNo, status: 'DRAFT', createdBy: actorId, updatedBy: actorId }, select: { id: true } });
  }

  /** Sửa nháp / gói chờ thu: khoá lạc quan + điều kiện trạng thái (0 dòng = lệch phiên bản hoặc gói đã đổi trạng thái). */
  async updateForSale(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string, expectedVersion: number, actorId: string, data: VaccinePackSaleData): Promise<number> {
    const r = await tx.vaccinePack.updateMany({
      where: { tenantId, branchId, id, version: expectedVersion, status: { in: PENDING_STATUSES }, deletedAt: null },
      data: { ...data, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Nháp → "Chờ thanh toán" (đã có hồ sơ người mua). */
  async markConfirmed(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string, confirmedAt: Date): Promise<number> {
    const r = await tx.vaccinePack.updateMany({
      where: { tenantId, id, status: 'DRAFT', patientId: { not: null }, deletedAt: null },
      data: { status: 'PENDING_PAYMENT', confirmedAt, confirmedBy: actorId, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Huỷ tay nháp / gói chờ thu (bắt buộc lý do). */
  async cancelManual(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string, expectedVersion: number, actorId: string, reason: string, at: Date): Promise<number> {
    const r = await tx.vaccinePack.updateMany({
      where: { tenantId, branchId, id, version: expectedVersion, status: { in: PENDING_STATUSES }, deletedAt: null },
      data: { status: 'CANCELLED', cancelledAt: at, cancelledBy: actorId, cancelSource: 'MANUAL', cancelReason: reason, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Gói nháp / chờ thu quá hạn giữ (mốc trước `before`) — job tự huỷ (#341 mục 6), mọi chi nhánh của công ty. */
  findHoldExpiredPacks(tx: Prisma.TransactionClient, tenantId: string, before: Date): Promise<{ id: string; status: string; version: number }[]> {
    return tx.vaccinePack.findMany({
      where: { tenantId, deletedAt: null, OR: [{ status: 'DRAFT', updatedAt: { lt: before } }, { status: 'PENDING_PAYMENT', confirmedAt: { lt: before } }] },
      select: { id: true, status: true, version: true },
      orderBy: { id: 'asc' },
    });
  }

  /** Tự huỷ (không có người huỷ — CHECK `vaccine_pack_cancel_check`). 0 = gói vừa được sửa/thu/huỷ. */
  async cancelAuto(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, reason: string, at: Date): Promise<number> {
    const r = await tx.vaccinePack.updateMany({
      where: { tenantId, id, version: expectedVersion, status: { in: PENDING_STATUSES }, deletedAt: null },
      data: { status: 'CANCELLED', cancelledAt: at, cancelledBy: null, cancelSource: 'AUTO', cancelReason: reason, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Lần đổi sản phẩm chờ thu thêm tạo trước `before` — job tự huỷ (#341 mục 6). */
  findHoldExpiredChanges(tx: Prisma.TransactionClient, tenantId: string, before: Date): Promise<{ id: string; packId: string }[]> {
    return tx.vaccinePackChange.findMany({
      where: { tenantId, status: 'PENDING_PAYMENT', deletedAt: null, createdAt: { lt: before } },
      select: { id: true, packId: true },
      orderBy: { id: 'asc' },
    });
  }

  /** Thay TOÀN BỘ các mũi (bulk-replace): xoá mềm mũi cũ rồi tạo lại theo thứ tự gửi lên. Gọi SAU khi đã khoá lạc quan trên gói. */
  async replaceItems(tx: Prisma.TransactionClient, tenantId: string, packId: string, actorId: string, items: readonly VaccinePackItemData[]): Promise<void> {
    await tx.vaccinePackItem.updateMany({
      where: { tenantId, packId, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: REPLACED_REASON, version: { increment: 1 }, updatedBy: actorId },
    });
    await tx.vaccinePackItem.createMany({
      data: items.map((item, index) => ({ ...item, tenantId, packId, sortOrder: index, createdBy: actorId, updatedBy: actorId })),
    });
  }

  /** Mũi của các gói KHÁC còn hiệu lực (chờ thu, hoặc đã thu chưa hết hạn) của người mua — cảnh báo trùng vắc-xin. Gói đi theo người bệnh nên không lọc chi nhánh. */
  listActiveDosesOfPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string, today: Date, excludePackId?: string) {
    return tx.vaccinePack.findMany({
      where: {
        tenantId,
        patientId,
        deletedAt: null,
        ...(excludePackId ? { id: { not: excludePackId } } : {}),
        OR: [{ status: 'PENDING_PAYMENT' }, { status: 'PAID', expiresOn: { gte: today } }],
      },
      select: { id: true, packNo: true, name: true, items: { where: { deletedAt: null }, select: { vaccineId: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Người mua đã có hồ sơ (chưa xoá, chưa bị gộp vào hồ sơ khác). Hồ sơ dùng chung cả công ty. */
  findBuyerPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string) {
    return tx.patient.findFirst({ where: { tenantId, id: patientId, deletedAt: null, mergedIntoId: null }, select: PATIENT_SELECT });
  }

  /** Cân nặng đo gần nhất của người bệnh (gram) — hiện cạnh tên người mua. */
  async findLatestWeightGram(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<number | null> {
    const row = await tx.vitalSign.findFirst({
      where: { tenantId, deletedAt: null, weightGram: { not: null }, encounter: { patientId, deletedAt: null } },
      orderBy: { measuredAt: 'desc' },
      select: { weightGram: true },
    });
    return row?.weightGram ?? null;
  }

  /** Tên hiển thị của người bán (người tạo gói). */
  async findUserNames(tx: Prisma.TransactionClient, tenantId: string, userIds: readonly string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const rows = await tx.userAccount.findMany({ where: { tenantId, id: { in: [...new Set(userIds)] } }, select: { id: true, fullName: true, displayName: true } });
    return new Map(rows.map((u) => [u.id, u.displayName?.trim() || u.fullName]));
  }

  // ---------- Thu ngân (mục 2-4) ----------

  findForActivation(tx: Prisma.TransactionClient, tenantId: string, packId: string): Promise<VaccinePackForActivation | null> {
    return tx.vaccinePack.findFirst({
      where: { tenantId, id: packId, deletedAt: null },
      select: {
        id: true,
        status: true,
        validityMonths: true,
        patient: { select: { dob: true } },
        items: {
          where: { deletedAt: null },
          orderBy: { sortOrder: 'asc' },
          select: { id: true, vaccineId: true, doseNo: true, plannedDate: true, plannedDateIsManual: true },
        },
      },
    });
  }

  findDoseRules(tx: Prisma.TransactionClient, tenantId: string, vaccineIds: string[]): Promise<VaccineDoseRuleRow[]> {
    if (vaccineIds.length === 0) return Promise.resolve([]);
    return tx.vaccineDose.findMany({
      where: { tenantId, vaccineId: { in: vaccineIds }, deletedAt: null },
      select: { vaccineId: true, doseNo: true, minAgeValue: true, minAgeUnit: true, minIntervalValue: true, minIntervalUnit: true },
    });
  }

  /** "Chờ thanh toán" → "Đã thanh toán" + ngày thu + hạn dùng. */
  async markPaid(tx: Prisma.TransactionClient, tenantId: string, packId: string, paidAt: Date, expiresOn: Date, actorId: string): Promise<number> {
    const r = await tx.vaccinePack.updateMany({
      where: { tenantId, id: packId, status: 'PENDING_PAYMENT', deletedAt: null },
      data: { status: 'PAID', paidAt, expiresOn, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Thu nhầm → về "Chờ thanh toán", bỏ ngày thu + hạn dùng (ràng buộc `vaccine_pack_paid_check`). */
  async revertToPending(tx: Prisma.TransactionClient, tenantId: string, packId: string, actorId: string): Promise<number> {
    const r = await tx.vaccinePack.updateMany({
      where: { tenantId, id: packId, status: 'PAID', deletedAt: null },
      data: { status: 'PENDING_PAYMENT', paidAt: null, expiresOn: null, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Hoàn tiền → "Đã hoàn tiền" (giữ ngày thu + hạn dùng để tra cứu). */
  async markRefunded(tx: Prisma.TransactionClient, tenantId: string, packId: string, actorId: string): Promise<number> {
    const r = await tx.vaccinePack.updateMany({
      where: { tenantId, id: packId, status: 'PAID', deletedAt: null },
      data: { status: 'REFUNDED', updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Gộp hồ sơ: chuyển MỌI gói của hồ sơ nguồn (mọi trạng thái, mọi chi nhánh bán) sang hồ sơ đích — gói đi theo người bệnh. */
  async moveAll(tx: Prisma.TransactionClient, tenantId: string, fromPatientId: string, toPatientId: string, actorId: string): Promise<number> {
    const r = await tx.vaccinePack.updateMany({
      where: { tenantId, patientId: fromPatientId, deletedAt: null },
      data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  // ---------- Đổi sản phẩm (mục 5c) ----------

  /** Các lần đổi (mọi trạng thái, chưa xoá) của các gói — dựng "Chờ thu thêm" / "đổi từ …" và tiền thu thêm ở hồ sơ. */
  listChangesForPacks(tx: Prisma.TransactionClient, tenantId: string, packIds: readonly string[]): Promise<VaccinePackChangeRow[]> {
    if (packIds.length === 0) return Promise.resolve([]);
    return tx.vaccinePackChange.findMany({
      where: { tenantId, packId: { in: [...packIds] }, deletedAt: null },
      select: CHANGE_SELECT,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  createChange(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    data: { packId: string; itemId: string; fromDrugId: string; toDrugId: string; fromUnitPrice: bigint; toUnitPrice: bigint; status: 'PENDING_PAYMENT' | 'APPLIED'; reason: string; appliedAt: Date | null },
  ): Promise<{ id: string }> {
    return tx.vaccinePackChange.create({
      data: { ...data, tenantId, diffAmount: data.toUnitPrice - data.fromUnitPrice, createdBy: actorId, updatedBy: actorId },
      select: { id: true },
    });
  }

  findChangesByIds(tx: Prisma.TransactionClient, tenantId: string, ids: readonly string[]) {
    return tx.vaccinePackChange.findMany({
      where: { tenantId, id: { in: [...ids] }, deletedAt: null },
      select: { id: true, packId: true, itemId: true, status: true, fromDrugId: true, toDrugId: true, fromUnitPrice: true, toUnitPrice: true, createdAt: true, pack: { select: { status: true } } },
    });
  }

  /** Lần đổi đang chờ thu thêm của một mũi (tối đa 1 — chỉ mục duy nhất `vaccine_pack_change_pending_item_key`). */
  findPendingChangeOfItem(tx: Prisma.TransactionClient, tenantId: string, packId: string, itemId: string): Promise<{ id: string } | null> {
    return tx.vaccinePackChange.findFirst({ where: { tenantId, packId, itemId, status: 'PENDING_PAYMENT', deletedAt: null }, select: { id: true } });
  }

  /** Mũi đổi sang sản phẩm mới — chỉ khi mũi vẫn đang ghi sản phẩm cũ (0 = mũi đã đổi khác trong lúc chờ). */
  async applyItemProduct(tx: Prisma.TransactionClient, tenantId: string, itemId: string, expectedDrugId: string, drugId: string, unitPrice: bigint, actorId: string): Promise<number> {
    const r = await tx.vaccinePackItem.updateMany({
      where: { tenantId, id: itemId, drugId: expectedDrugId, deletedAt: null },
      data: { drugId, unitPrice, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  async markChangeApplied(tx: Prisma.TransactionClient, tenantId: string, id: string, at: Date, actorId: string): Promise<number> {
    const r = await tx.vaccinePackChange.updateMany({
      where: { tenantId, id, status: 'PENDING_PAYMENT', deletedAt: null },
      data: { status: 'APPLIED', appliedAt: at, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Thu nhầm phiếu thu thêm → lần đổi về "Chờ thu thêm". */
  async revertChangeToPending(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string): Promise<number> {
    const r = await tx.vaccinePackChange.updateMany({
      where: { tenantId, id, status: 'APPLIED', deletedAt: null },
      data: { status: 'PENDING_PAYMENT', appliedAt: null, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Huỷ các lần đổi đang chờ thu (huỷ tay / hoàn cả gói / tự huỷ). Tự huỷ không có người huỷ (CHECK `vaccine_pack_change_cancel_check`). */
  async cancelPendingChanges(
    tx: Prisma.TransactionClient,
    tenantId: string,
    where: { ids: readonly string[] } | { packId: string },
    cancel: { source: 'MANUAL' | 'PACK_REFUND' | 'AUTO'; by: string | null; reason: string; at: Date },
    actorId: string,
  ): Promise<number> {
    const r = await tx.vaccinePackChange.updateMany({
      where: { tenantId, status: 'PENDING_PAYMENT', deletedAt: null, ...('ids' in where ? { id: { in: [...where.ids] } } : { packId: where.packId }) },
      data: { status: 'CANCELLED', cancelledAt: cancel.at, cancelledBy: cancel.by, cancelSource: cancel.source, cancelReason: cancel.reason, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Lần đổi chưa huỷ của gói — có thì không "Đánh dấu chưa thu" phiếu thu gói được. */
  countActiveChanges(tx: Prisma.TransactionClient, tenantId: string, packId: string): Promise<number> {
    return tx.vaccinePackChange.count({ where: { tenantId, packId, deletedAt: null, status: { not: 'CANCELLED' } } });
  }

  /** Mũi gói đã tiêm (#341 lát 4b) → giờ tiêm: mũi đó không đổi ngày; mũi sau tính khoảng cách từ ngày tiêm thật. */
  async findAdministeredAt(tx: Prisma.TransactionClient, tenantId: string, packItemIds: readonly string[]): Promise<Map<string, Date>> {
    if (packItemIds.length === 0) return new Map();
    const rows = await tx.vaccinationRecord.findMany({
      where: { tenantId, deletedAt: null, orderItem: { packItemId: { in: [...packItemIds] } } },
      select: { administeredAt: true, orderItem: { select: { packItemId: true } } },
    });
    return new Map(rows.filter((r) => r.orderItem?.packItemId).map((r) => [r.orderItem!.packItemId as string, r.administeredAt]));
  }

  /** Số mũi của gói đã tiêm (#341 lát 4b) — có thì không hoàn / đánh dấu chưa thu cả gói. */
  countAdministeredItems(tx: Prisma.TransactionClient, tenantId: string, packId: string): Promise<number> {
    return tx.vaccinationOrderItem.count({ where: { tenantId, deletedAt: null, status: 'ADMINISTERED', packItem: { packId, deletedAt: null } } });
  }

  /** Hoàn cả gói: lần đổi đã thu thêm → "Đã hoàn" (phiếu thu thêm hoàn cùng lúc). */
  async markChargedChangesRefunded(tx: Prisma.TransactionClient, tenantId: string, packId: string, actorId: string): Promise<number> {
    const r = await tx.vaccinePackChange.updateMany({
      where: { tenantId, packId, status: 'APPLIED', diffAmount: { gt: 0n }, deletedAt: null },
      data: { status: 'REFUNDED', updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Mũi đã có lần đổi chưa huỷ tạo SAU mốc — có thì không lùi lần đổi trước được. */
  countLaterChanges(tx: Prisma.TransactionClient, tenantId: string, itemId: string, after: Date, excludeIds: readonly string[]): Promise<number> {
    return tx.vaccinePackChange.count({
      where: { tenantId, itemId, deletedAt: null, status: { not: 'CANCELLED' }, createdAt: { gt: after }, id: { notIn: [...excludeIds] } },
    });
  }

  /** Khoá phiên bản gói khi Thu ngân đổi mũi theo lần đổi (không lọc chi nhánh — Thu ngân đã lọc theo hoá đơn). */
  async bumpVersion(tx: Prisma.TransactionClient, tenantId: string, packId: string, actorId: string): Promise<void> {
    await tx.vaccinePack.updateMany({ where: { tenantId, id: packId, deletedAt: null }, data: { updatedBy: actorId, version: { increment: 1 } } });
  }

  // ---------- Lịch hẹn Tiêm chủng tự đặt (lát lịch hẹn) ----------

  /** Gói + người bệnh + mũi kèm trạng thái lịch hẹn đang gắn — để đặt / dời / gỡ lịch cả ngày. Không lọc chi nhánh (lịch đặt ở chi nhánh bán gói). */
  findForAppointments(tx: Prisma.TransactionClient, tenantId: string, packId: string) {
    return tx.vaccinePack.findFirst({
      where: { tenantId, id: packId, deletedAt: null },
      select: {
        id: true,
        status: true,
        branchId: true,
        expiresOn: true,
        patient: { select: { id: true, fullName: true, phone: true } },
        items: {
          where: { deletedAt: null },
          select: { id: true, plannedDate: true, appointmentId: true, appointment: { select: { status: true } } },
        },
      },
    });
  }

  /** Lịch cả ngày còn "Đã đặt" của người bệnh ở ngày `dayStart` (đang gắn mũi của bất kỳ gói nào của người đó) — mỗi bệnh nhân mỗi ngày một lịch. */
  async findPatientDayAppointmentId(tx: Prisma.TransactionClient, tenantId: string, branchId: string, patientId: string, dayStart: Date): Promise<string | null> {
    const row = await tx.vaccinePackItem.findFirst({
      where: {
        tenantId,
        deletedAt: null,
        appointment: { branchId, isAllDay: true, status: 'SCHEDULED', deletedAt: null, scheduledAt: dayStart },
        pack: { patientId, deletedAt: null },
      },
      select: { appointmentId: true },
    });
    return row?.appointmentId ?? null;
  }

  async setItemsAppointment(tx: Prisma.TransactionClient, tenantId: string, itemIds: readonly string[], appointmentId: string | null, actorId: string): Promise<void> {
    if (itemIds.length === 0) return;
    await tx.vaccinePackItem.updateMany({
      where: { tenantId, id: { in: [...itemIds] }, deletedAt: null },
      data: { appointmentId, updatedBy: actorId, version: { increment: 1 } },
    });
  }

  countItemsOnAppointment(tx: Prisma.TransactionClient, tenantId: string, appointmentId: string): Promise<number> {
    return tx.vaccinePackItem.count({ where: { tenantId, appointmentId, deletedAt: null } });
  }

  /** Gói đã thu còn hạn có mũi dự kiến từ `todayDate` (DATE) trở đi — đặt bù khi bật công tắc. */
  async listPaidPackIdsWithUpcomingDoses(tx: Prisma.TransactionClient, tenantId: string, todayDate: Date): Promise<string[]> {
    const rows = await tx.vaccinePack.findMany({
      where: {
        tenantId,
        deletedAt: null,
        status: 'PAID',
        patientId: { not: null },
        OR: [{ expiresOn: null }, { expiresOn: { gte: todayDate } }],
        items: { some: { deletedAt: null, plannedDate: { gte: todayDate } } },
      },
      select: { id: true },
    });
    return rows.map((r) => r.id);
  }

  /** Mũi gắn lịch cả ngày của chi nhánh trong khoảng [start, end) — panel "Tiêm chủng cả ngày" ở màn Lịch hẹn. */
  listAppointmentDoses(tx: Prisma.TransactionClient, tenantId: string, branchId: string, start: Date, end: Date) {
    return tx.vaccinePackItem.findMany({
      where: { tenantId, deletedAt: null, appointment: { branchId, isAllDay: true, deletedAt: null, scheduledAt: { gte: start, lt: end } } },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        vaccineId: true,
        doseNo: true,
        appointmentId: true,
        vaccine: { select: { name: true } },
        drug: { select: { name: true } },
        pack: { select: { id: true, name: true, patientId: true, patient: { select: { dob: true } } } },
      },
    });
  }

  /** Mũi đang gắn một lịch của chi nhánh (Dời lịch từ màn Lịch hẹn). Lịch của chi nhánh khác → rỗng. */
  findItemsOnAppointment(tx: Prisma.TransactionClient, tenantId: string, branchId: string, appointmentId: string) {
    return tx.vaccinePackItem.findMany({
      where: { tenantId, deletedAt: null, appointmentId, appointment: { branchId, deletedAt: null } },
      select: { id: true, packId: true, appointment: { select: { status: true, version: true } } },
    });
  }

  /** Ghi ngày dự kiến từng mũi (tính lại lúc thu). */
  async setPlannedDates(tx: Prisma.TransactionClient, tenantId: string, packId: string, dates: { id: string; plannedDate: Date; isManual: boolean }[], actorId: string): Promise<void> {
    for (const d of dates) {
      await tx.vaccinePackItem.updateMany({
        where: { tenantId, packId, id: d.id, deletedAt: null },
        data: { plannedDate: d.plannedDate, plannedDateIsManual: d.isManual, updatedBy: actorId, version: { increment: 1 } },
      });
    }
  }
}
