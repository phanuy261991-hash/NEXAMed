import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

const DRUG_SELECT = { id: true, code: true, name: true, manufacturerCode: true, countryOfOrigin: true, isActive: true } satisfies Prisma.DrugSelect;
const PACK_REF_SELECT = {
  id: true,
  packNo: true,
  name: true,
  status: true,
  branchId: true,
  patientId: true,
  expiresOn: true,
  items: { where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true } },
} satisfies Prisma.VaccinePackSelect;

const ORDER_INCLUDE = {
  items: {
    where: { deletedAt: null },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    include: {
      vaccine: { select: { name: true } },
      drug: { select: DRUG_SELECT },
      packItem: { select: { id: true, doseNo: true, plannedDate: true, pack: { select: PACK_REF_SELECT } } },
      invoiceLines: { where: { deletedAt: null, invoice: { deletedAt: null } }, select: { invoice: { select: { invoiceNo: true, status: true } } }, take: 1 },
      records: { where: { deletedAt: null }, select: { administeredAt: true }, take: 1 },
    },
  },
} satisfies Prisma.VaccinationOrderInclude;
export type VaccinationOrderRow = Prisma.VaccinationOrderGetPayload<{ include: typeof ORDER_INCLUDE }>;
export type VaccinationOrderItemRow = VaccinationOrderRow['items'][number];

/** Gói (chờ thu / đã thu còn hạn) của bệnh nhân ở chi nhánh, kèm mũi + dòng chỉ định còn hiệu lực của từng mũi — nguồn "Thêm mũi từ gói đã mua". */
const PACK_CANDIDATE_SELECT = {
  ...PACK_REF_SELECT,
  patient: { select: { dob: true } },
  items: {
    where: { deletedAt: null },
    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      vaccineId: true,
      doseNo: true,
      plannedDate: true,
      plannedDateIsManual: true,
      vaccine: { select: { name: true } },
      drug: { select: DRUG_SELECT },
      // Dòng chỉ định còn hiệu lực của mũi: ĐANG chỉ định (chặn chỉ định ở lượt khám khác) hoặc ĐÃ TIÊM (#341 lát 4b — mũi xong, không chỉ định lại).
      orderItems: { where: { deletedAt: null, status: { in: ['ORDERED', 'ADMINISTERED'] } }, select: { orderId: true, status: true } },
      // Mũi đang chờ thu tiền "Đổi sản phẩm" (#341 mục 5c) chưa chỉ định được — sản phẩm còn đổi khi thu.
      changes: { where: { deletedAt: null, status: 'PENDING_PAYMENT' }, select: { id: true } },
    },
  },
} satisfies Prisma.VaccinePackSelect;
export type VaccinationPackCandidateRow = Prisma.VaccinePackGetPayload<{ select: typeof PACK_CANDIDATE_SELECT }>;

export interface VaccinationOrderItemData {
  vaccineId: string;
  drugId: string;
  doseNo: number;
  kind: 'PACK' | 'SINGLE';
  packItemId: string | null;
  singleReason: string | null;
  note: string | null;
}

const DRAFT_REPLACED_REASON = 'Lưu lại chỉ định tiêm nháp';
const DRAFT_DISCARDED_REASON = 'Huỷ lượt khám — bỏ chỉ định tiêm nháp';
const EMPTY_SIGNED_REASON = 'Hoàn tất khám — chỉ định tiêm nháp không có mũi';

/**
 * Chỗ DUY NHẤT gọi Prisma cho `vaccination_order`/`vaccination_order_item` (chỉ định tiêm, docs/DECISIONS.md #341 lát 4a). Mọi hàm chạy trong transaction của nơi gọi,
 * lọc `tenant_id`; phiếu THEO CHI NHÁNH lượt khám (nơi gọi đã kiểm lượt khám thuộc chi nhánh đang làm việc). UPDATE trạng thái kèm điều kiện trạng thái hiện tại
 * và trả số dòng (0 = đã đổi ở nơi khác).
 */
@Injectable()
export class VaccinationOrderRepository {
  /** Các phiếu của lượt khám theo thứ tự tạo (phiếu nháp — nếu có — tạo sau cùng nên đứng cuối). */
  listByEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<VaccinationOrderRow[]> {
    return tx.vaccinationOrder.findMany({ where: { tenantId, encounterId, deletedAt: null }, include: ORDER_INCLUDE, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  }

  findDraft(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<VaccinationOrderRow | null> {
    return tx.vaccinationOrder.findFirst({ where: { tenantId, encounterId, status: 'DRAFT', deletedAt: null }, include: ORDER_INCLUDE });
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, id: string): Promise<VaccinationOrderRow | null> {
    return tx.vaccinationOrder.findFirst({ where: { tenantId, encounterId, id, deletedAt: null }, include: ORDER_INCLUDE });
  }

  /** Khoá phiếu của lượt khám (2 máy cùng lưu/ký xếp hàng). */
  async lockEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:vaccination-order:${encounterId}`}, 0))`;
  }

  createOrder(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    data: { branchId: string; encounterId: string; patientId: string; orderNo: string },
  ): Promise<{ id: string; version: number }> {
    return tx.vaccinationOrder.create({ data: { tenantId, ...data, createdBy: actorId, updatedBy: actorId }, select: { id: true, version: true } });
  }

  async bumpDraftVersion(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    const r = await tx.vaccinationOrder.updateMany({
      where: { tenantId, id, version: expectedVersion, status: 'DRAFT', deletedAt: null },
      data: { version: { increment: 1 }, updatedBy: actorId },
    });
    return r.count;
  }

  async bumpVersion(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    const r = await tx.vaccinationOrder.updateMany({ where: { tenantId, id, version: expectedVersion, deletedAt: null }, data: { version: { increment: 1 }, updatedBy: actorId } });
    return r.count;
  }

  /** Nháp lưu lại = thay toàn bộ dòng (dòng nháp chưa có tiền, chưa ai dùng). */
  async replaceDraftItems(tx: Prisma.TransactionClient, tenantId: string, orderId: string, actorId: string, items: readonly VaccinationOrderItemData[]): Promise<void> {
    await tx.vaccinationOrderItem.updateMany({
      where: { tenantId, orderId, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: DRAFT_REPLACED_REASON, updatedBy: actorId, version: { increment: 1 } },
    });
    if (items.length === 0) return;
    await tx.vaccinationOrderItem.createMany({
      data: items.map((item, i) => ({ tenantId, orderId, ...item, sortOrder: i, createdBy: actorId, updatedBy: actorId })),
    });
  }

  async markSigned(tx: Prisma.TransactionClient, tenantId: string, id: string, signedAt: Date, signedBy: string, actorId: string): Promise<number> {
    const r = await tx.vaccinationOrder.updateMany({
      where: { tenantId, id, status: 'DRAFT', deletedAt: null },
      data: { status: 'SIGNED', signedAt, signedBy, version: { increment: 1 }, updatedBy: actorId },
    });
    return r.count;
  }

  async setUnitPrice(tx: Prisma.TransactionClient, tenantId: string, itemId: string, unitPrice: bigint, actorId: string): Promise<void> {
    await tx.vaccinationOrderItem.updateMany({
      where: { tenantId, id: itemId, kind: 'SINGLE', deletedAt: null },
      data: { unitPrice, version: { increment: 1 }, updatedBy: actorId },
    });
  }

  async cancelItem(tx: Prisma.TransactionClient, tenantId: string, itemId: string, actorId: string, reason: string, at: Date): Promise<number> {
    const r = await tx.vaccinationOrderItem.updateMany({
      where: { tenantId, id: itemId, status: 'ORDERED', deletedAt: null },
      data: { status: 'CANCELLED', cancelledAt: at, cancelledBy: actorId, cancelReason: reason, version: { increment: 1 }, updatedBy: actorId },
    });
    return r.count;
  }

  /** Bỏ phiếu nháp của lượt khám (huỷ khám / phiếu nháp rỗng lúc hoàn tất khám). Trả số phiếu bị bỏ. */
  async discardDraft(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, actorId: string, reason: 'ENCOUNTER_CANCELLED' | 'EMPTY'): Promise<number> {
    const draft = await tx.vaccinationOrder.findFirst({ where: { tenantId, encounterId, status: 'DRAFT', deletedAt: null }, select: { id: true } });
    if (!draft) return 0;
    const deletedReason = reason === 'EMPTY' ? EMPTY_SIGNED_REASON : DRAFT_DISCARDED_REASON;
    const now = new Date();
    await tx.vaccinationOrderItem.updateMany({ where: { tenantId, orderId: draft.id, deletedAt: null }, data: { deletedAt: now, deletedReason, updatedBy: actorId, version: { increment: 1 } } });
    const r = await tx.vaccinationOrder.updateMany({
      where: { tenantId, id: draft.id, status: 'DRAFT', deletedAt: null },
      data: { deletedAt: now, deletedReason, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Gói chờ thu / đã thu (chưa hết hạn) của bệnh nhân ở chi nhánh đang làm việc — mũi chỉ định được. */
  listPackCandidates(tx: Prisma.TransactionClient, tenantId: string, branchId: string, patientId: string, today: Date): Promise<VaccinationPackCandidateRow[]> {
    return tx.vaccinePack.findMany({
      where: {
        tenantId,
        branchId,
        patientId,
        deletedAt: null,
        OR: [{ status: 'PENDING_PAYMENT' }, { status: 'PAID', OR: [{ expiresOn: null }, { expiresOn: { gte: today } }] }],
      },
      select: PACK_CANDIDATE_SELECT,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  /** Id mũi của một gói theo thứ tự trong gói ("Tạo gói nhanh": chỉ số mũi hôm nay → id). */
  async listPackItemIds(tx: Prisma.TransactionClient, tenantId: string, packId: string): Promise<string[]> {
    const rows = await tx.vaccinePackItem.findMany({ where: { tenantId, packId, deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true } });
    return rows.map((r) => r.id);
  }

  /** Mũi gói còn chỉ định (chưa huỷ) hoặc đã tiêm — chặn "Đổi sản phẩm" mũi đó (#341 lát 4a, 4b). */
  async findOrderedPackItemIds(tx: Prisma.TransactionClient, tenantId: string, packItemIds: readonly string[]): Promise<Set<string>> {
    if (packItemIds.length === 0) return new Set();
    const rows = await tx.vaccinationOrderItem.findMany({
      where: { tenantId, packItemId: { in: [...packItemIds] }, status: { in: ['ORDERED', 'ADMINISTERED'] }, deletedAt: null, order: { deletedAt: null } },
      select: { packItemId: true },
    });
    return new Set(rows.map((r) => r.packItemId).filter((id): id is string => id !== null));
  }

  /**
   * Số mũi đã có của từng vắc-xin của bệnh nhân (dòng chỉ định ĐÃ KÝ, chưa huỷ) — gợi ý "mũi thứ mấy" cho mũi tiêm lẻ. Hồ sơ dùng chung cả công ty nên không lọc
   * chi nhánh. Đếm cả mũi đã tiêm (lát 4b); lát 4c thêm mũi tiêm nơi khác từ sổ tiêm.
   */
  async countPriorDoses(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<Map<string, number>> {
    const rows = await tx.vaccinationOrderItem.groupBy({
      by: ['vaccineId'],
      where: {
        tenantId,
        deletedAt: null,
        status: { in: ['ORDERED', 'ADMINISTERED'] },
        order: { patientId, status: 'SIGNED', deletedAt: null },
      },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.vaccineId, r._count._all]));
  }

  async findUserName(tx: Prisma.TransactionClient, tenantId: string, userId: string): Promise<string | null> {
    const u = await tx.userAccount.findFirst({ where: { tenantId, id: userId }, select: { fullName: true, displayName: true } });
    return u ? u.displayName?.trim() || u.fullName : null;
  }

  /** Mặt hàng kho (sản phẩm vắc-xin) theo id — đúng công ty, đang dùng, gắn với vắc-xin. */
  findProducts(tx: Prisma.TransactionClient, tenantId: string, drugIds: readonly string[]) {
    if (drugIds.length === 0) return Promise.resolve([]);
    return tx.vaccineProduct.findMany({
      where: { tenantId, drugId: { in: [...drugIds] }, deletedAt: null },
      select: { vaccineId: true, drug: { select: DRUG_SELECT } },
    });
  }
}
