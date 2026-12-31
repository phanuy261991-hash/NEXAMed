import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { MaternityPackPlan, MaternityPlanItem } from '@nexamed/core';
import { stripVietnameseDiacritics } from '@nexamed/core';
import type { MaternityPackItemKind, MaternityPackTab } from '@nexamed/shared';

type Tx = Prisma.TransactionClient;

const PATIENT_SELECT = { id: true, patientCode: true, fullName: true, dob: true, gender: true, phone: true, addressJson: true, mergedIntoId: true } satisfies Prisma.PatientSelect;
const EPISODE_SELECT = { id: true, dueDate: true, closedOn: true, outcome: true } satisfies Prisma.CareEpisodeSelect;
const INVOICE_SELECT = { invoice: { select: { id: true, invoiceNo: true, status: true } } } satisfies Prisma.InvoiceLineSelect;

const PACK_INCLUDE = {
  branch: { select: { name: true } },
  patient: { select: PATIENT_SELECT },
  careEpisode: { select: EPISODE_SELECT },
  template: { select: { maxExtraDiscountPercent: true } },
  items: { where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
  usages: {
    where: { deletedAt: null, releasedAt: null },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, itemId: true, createdAt: true, item: { select: { itemKind: true, examTypeCode: true, technicalServiceId: true, fromWeek: true, isPostpartum: true } } },
  },
  changes: { where: { deletedAt: null, status: 'PENDING_PAYMENT' }, include: { invoiceLines: { where: { deletedAt: null }, select: INVOICE_SELECT } } },
  invoiceLines: { where: { deletedAt: null }, select: INVOICE_SELECT },
} satisfies Prisma.MaternityPackInclude;

export type MaternityPackRow = Prisma.MaternityPackGetPayload<{ include: typeof PACK_INCLUDE }>;
export type MaternityPackItemRow = MaternityPackRow['items'][number];

const USAGE_INCLUDE = {
  pack: { select: { id: true, packNo: true, name: true, status: true, branchId: true, patientId: true } },
  item: true,
  encounter: { select: { id: true, branchId: true, status: true, doctorId: true } },
  serviceItem: true,
  orderItem: true,
} satisfies Prisma.MaternityPackUsageInclude;
export type MaternityUsageRow = Prisma.MaternityPackUsageGetPayload<{ include: typeof USAGE_INCLUDE }>;

export interface MaternityUsageCreate {
  packId: string;
  itemId: string;
  encounterId: string;
  source: 'SERVICE_ITEM' | 'ORDER_ITEM';
  sourceId: string;
  listPrice: number | null;
  /** Có giá trị = ghi nhận người dùng chọn thu lẻ, không giữ lượt. */
  chargedReason?: string;
}

/** Khoá chung của dòng gói và dòng mẫu. */
export const serviceOf = (row: { itemKind: string; examTypeCode: string | null; technicalServiceId: string | null }): { kind: MaternityPackItemKind; ref: string } => ({
  kind: row.itemKind as MaternityPackItemKind,
  ref: (row.examTypeCode ?? row.technicalServiceId)!,
});
export const serviceColumns = (item: { kind: MaternityPackItemKind; ref: string | null }) => ({
  itemKind: item.kind,
  examTypeCode: item.kind === 'EXAM_TYPE' ? item.ref : null,
  technicalServiceId: item.kind === 'TECHNICAL_SERVICE' ? item.ref : null,
});

const toBig = (value: number | null) => (value === null ? null : BigInt(value));

/** Dòng gói lúc bán: nháp được thiếu giá. */
export type MaternityItemData = Omit<MaternityPlanItem, 'listPrice' | 'packPrice'> & { listPrice: number | null; packPrice: number | null };
export type MaternityPackData = Omit<MaternityPackPlan, 'items'> & { items: MaternityItemData[] };

const packColumns = (data: MaternityPackData) => ({
  templateId: data.templateId,
  name: data.name,
  isCustomized: data.isCustomized,
  pricingMode: data.pricingMode,
  discountPercent: data.discountPercent,
  extraDiscountPercent: data.extraDiscountPercent,
  subtotalAmount: BigInt(data.subtotal),
  basePriceAmount: BigInt(data.basePrice),
  extraDiscountAmount: BigInt(data.extraDiscountAmount),
  adjustmentAmount: BigInt(data.adjustment),
  totalAmount: BigInt(data.total),
});

const BIRTH_OUTCOMES = ['TERM', 'PRETERM'];
export const MATERNITY_LIST_LIMIT = 300;

/**
 * Chỗ DUY NHẤT gọi Prisma cho `maternity_pack*` đã bán (docs/DECISIONS.md #369). Mọi truy vấn lọc `tenant_id`; tiền và thao tác bán lọc thêm chi nhánh bán ở service. Nơi ghi khoá
 * dòng gói (`lock`) trước khi đọc, để trừ lượt, đổi, hoàn không chồng nhau.
 */
@Injectable()
export class MaternityPackRepository {
  findById(tx: Tx, tenantId: string, id: string): Promise<MaternityPackRow | null> {
    return tx.maternityPack.findFirst({ where: { tenantId, id, deletedAt: null }, include: PACK_INCLUDE });
  }

  /** Khoá dòng gói rồi đọc lại đủ nội dung. */
  async lock(tx: Tx, tenantId: string, id: string): Promise<MaternityPackRow | null> {
    await tx.$queryRaw`SELECT id FROM maternity_pack WHERE tenant_id = ${tenantId}::uuid AND id = ${id}::uuid AND deleted_at IS NULL FOR UPDATE`;
    return this.findById(tx, tenantId, id);
  }

  /** Các gói đã thu của người bệnh, mới nhất trước, ở mọi chi nhánh; `forUpdate` khi sắp trừ lượt. */
  async listPaidOfPatient(tx: Tx, tenantId: string, patientId: string, forUpdate = false): Promise<MaternityPackRow[]> {
    if (forUpdate) await tx.$queryRaw`SELECT id FROM maternity_pack WHERE tenant_id = ${tenantId}::uuid AND patient_id = ${patientId}::uuid AND status = 'PAID' AND deleted_at IS NULL ORDER BY id FOR UPDATE`;
    return tx.maternityPack.findMany({ where: { tenantId, patientId, status: 'PAID', deletedAt: null }, include: PACK_INCLUDE, orderBy: [{ paidAt: 'desc' }, { id: 'desc' }] });
  }

  /** Gói chờ thu hoặc đã thu của một thai kỳ (mỗi thai kỳ một gói). */
  findOfEpisode(tx: Tx, tenantId: string, careEpisodeId: string): Promise<MaternityPackRow | null> {
    return tx.maternityPack.findFirst({ where: { tenantId, careEpisodeId, status: { in: ['PENDING_PAYMENT', 'PAID'] }, deletedAt: null }, include: PACK_INCLUDE });
  }

  /** Danh sách của MỘT chi nhánh bán. "Hết hạn" và "cần hoàn" lọc tiếp ở service vì phụ thuộc số lượt còn lại. */
  list(tx: Tx, tenantId: string, branchId: string, tab: MaternityPackTab, usableSince: Date, q?: string): Promise<MaternityPackRow[]> {
    const usable: Prisma.MaternityPackWhereInput = { status: 'PAID', careEpisode: { OR: [{ closedOn: null }, { outcome: { in: BIRTH_OUTCOMES }, closedOn: { gte: usableSince } }] } };
    const byTab: Prisma.MaternityPackWhereInput =
      tab === 'PENDING' ? { status: { in: ['DRAFT', 'PENDING_PAYMENT'] } } : tab === 'ACTIVE' ? usable : { OR: [{ status: { in: ['REFUNDED', 'CANCELLED'] } }, { status: 'PAID', NOT: usable }] };
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    return tx.maternityPack.findMany({
      where: {
        tenantId,
        branchId,
        deletedAt: null,
        AND: [byTab, ...(q ? [{ OR: [{ packNo: contains }, { patient: { OR: [{ searchKey: { contains: stripVietnameseDiacritics(q).toLowerCase() } }, { phone: contains }, { patientCode: contains }] } }] }] : [])],
      },
      include: PACK_INCLUDE,
      orderBy: tab === 'ACTIVE' ? [{ paidAt: 'desc' }, { id: 'desc' }] : [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: MATERNITY_LIST_LIMIT + 1,
    });
  }

  async counts(tx: Tx, tenantId: string, branchId: string, usableSince: Date): Promise<{ pending: number; active: number; needRefund: number }> {
    const [row] = await tx.$queryRaw<{ pending: bigint; active: bigint; need_refund: bigint }[]>`
      SELECT COUNT(*) FILTER (WHERE p.status IN ('DRAFT', 'PENDING_PAYMENT')) AS pending,
             COUNT(*) FILTER (WHERE p.status = 'PAID' AND (e.closed_on IS NULL OR (e.outcome IN ('TERM', 'PRETERM') AND e.closed_on >= ${usableSince}::date))) AS active,
             COUNT(*) FILTER (WHERE p.status = 'PAID' AND e.closed_on IS NOT NULL AND e.outcome IS DISTINCT FROM 'TERM' AND e.outcome IS DISTINCT FROM 'PRETERM'
               AND (SELECT COALESCE(SUM(i.quantity), 0) FROM maternity_pack_item i WHERE i.tenant_id = p.tenant_id AND i.pack_id = p.id AND i.deleted_at IS NULL)
                 > (SELECT COUNT(*) FROM maternity_pack_usage u WHERE u.tenant_id = p.tenant_id AND u.pack_id = p.id AND u.deleted_at IS NULL AND u.released_at IS NULL)) AS need_refund
        FROM maternity_pack p
        LEFT JOIN care_episode e ON e.tenant_id = p.tenant_id AND e.id = p.care_episode_id
       WHERE p.tenant_id = ${tenantId}::uuid AND p.branch_id = ${branchId}::uuid AND p.deleted_at IS NULL AND p.status IN ('DRAFT', 'PENDING_PAYMENT', 'PAID')`;
    return { pending: Number(row!.pending), active: Number(row!.active), needRefund: Number(row!.need_refund) };
  }

  findPatient(tx: Tx, tenantId: string, patientId: string) {
    return tx.patient.findFirst({ where: { tenantId, id: patientId, deletedAt: null }, select: PATIENT_SELECT });
  }

  findOpenEpisode(tx: Tx, tenantId: string, patientId: string) {
    return tx.careEpisode.findFirst({ where: { tenantId, patientId, kind: 'PREGNANCY', closedOn: null, deletedAt: null }, select: EPISODE_SELECT });
  }

  async userNames(tx: Tx, tenantId: string, userIds: readonly string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const rows = await tx.userAccount.findMany({ where: { tenantId, id: { in: [...new Set(userIds)] } }, select: { id: true, fullName: true, displayName: true } });
    return new Map(rows.map((u) => [u.id, u.displayName?.trim() || u.fullName]));
  }

  // ---------- bán ----------

  async create(tx: Tx, tenantId: string, branchId: string, actorId: string, data: { packNo: string; patientId: string; careEpisodeId: string | null; pack: MaternityPackData }): Promise<string> {
    const { id } = await tx.maternityPack.create({
      data: { tenantId, branchId, packNo: data.packNo, patientId: data.patientId, careEpisodeId: data.careEpisodeId, ...packColumns(data.pack), createdBy: actorId, updatedBy: actorId },
      select: { id: true },
    });
    await this.replaceItems(tx, tenantId, id, actorId, data.pack.items);
    return id;
  }

  /** Đổi trạng thái hoặc cột của gói: khoá lạc quan bằng `version` và trạng thái đang có. Trả số dòng đổi. */
  async patch(tx: Tx, tenantId: string, id: string, version: number, status: string, actorId: string, data: Prisma.MaternityPackUncheckedUpdateManyInput): Promise<number> {
    const r = await tx.maternityPack.updateMany({ where: { tenantId, id, version, status, deletedAt: null }, data: { ...data, updatedBy: actorId, version: { increment: 1 } } });
    return r.count;
  }

  /** Thay nội dung và giá của gói. */
  async savePlan(tx: Tx, tenantId: string, id: string, version: number, status: string, actorId: string, pack: MaternityPackData, extra: Prisma.MaternityPackUncheckedUpdateManyInput = {}): Promise<{ count: number; itemIds: string[] }> {
    const count = await this.patch(tx, tenantId, id, version, status, actorId, { ...packColumns(pack), ...extra });
    return { count, itemIds: count === 0 ? [] : await this.replaceItems(tx, tenantId, id, actorId, pack.items) };
  }

  private async replaceItems(tx: Tx, tenantId: string, packId: string, actorId: string, items: readonly MaternityItemData[]): Promise<string[]> {
    await tx.maternityPackItem.updateMany({ where: { tenantId, packId, deletedAt: null }, data: { deletedAt: new Date(), deletedReason: 'maternity_pack_item_replaced', updatedBy: actorId, version: { increment: 1 } } });
    const created = await tx.maternityPackItem.createManyAndReturn({
      data: items.map((item, sortOrder) => ({
        tenantId,
        packId,
        ...serviceColumns(item),
        code: item.code,
        name: item.name,
        fromWeek: item.fromWeek,
        toWeek: item.toWeek,
        isPostpartum: item.postpartum,
        quantity: item.quantity,
        listPrice: toBig(item.listPrice),
        packPrice: toBig(item.packPrice),
        sortOrder,
        createdBy: actorId,
        updatedBy: actorId,
      })),
      select: { id: true, sortOrder: true },
    });
    return created.sort((a, b) => a.sortOrder - b.sortOrder).map((r) => r.id);
  }

  // ---------- lượt dùng ----------

  async createUsages(tx: Tx, tenantId: string, actorId: string, rows: readonly MaternityUsageCreate[]): Promise<void> {
    const now = new Date();
    await tx.maternityPackUsage.createMany({
      data: rows.map((r) => ({
        tenantId,
        packId: r.packId,
        itemId: r.itemId,
        encounterId: r.encounterId,
        sourceServiceItemId: r.source === 'SERVICE_ITEM' ? r.sourceId : null,
        sourceOrderItemId: r.source === 'ORDER_ITEM' ? r.sourceId : null,
        listPrice: toBig(r.listPrice),
        ...(r.chargedReason ? { releasedAt: now, releasedBy: actorId, releaseKind: 'CHARGED', releaseReason: r.chargedReason } : {}),
        createdBy: actorId,
        updatedBy: actorId,
      })),
    });
  }

  findUsage(tx: Tx, tenantId: string, id: string): Promise<MaternityUsageRow | null> {
    return tx.maternityPackUsage.findFirst({ where: { tenantId, id, deletedAt: null }, include: USAGE_INCLUDE });
  }

  /** Lượt đang giữ của một lượt khám. */
  listHeldOfEncounter(tx: Tx, tenantId: string, encounterId: string): Promise<MaternityUsageRow[]> {
    return tx.maternityPackUsage.findMany({ where: { tenantId, encounterId, releasedAt: null, deletedAt: null }, include: USAGE_INCLUDE, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  }

  /** Lượt đang giữ của các dòng dịch vụ, chỉ khi gói còn hiệu lực: gói đã hoàn thì lượt đó đã tính tiền xong. */
  listHeldOfSources(tx: Tx, tenantId: string, sourceIds: readonly string[]) {
    const ids = [...sourceIds];
    return tx.maternityPackUsage.findMany({
      where: { tenantId, releasedAt: null, deletedAt: null, pack: { status: 'PAID' }, OR: [{ sourceServiceItemId: { in: ids } }, { sourceOrderItemId: { in: ids } }] },
      select: { id: true, packId: true },
    });
  }

  async releaseUsages(tx: Tx, tenantId: string, ids: readonly string[], actorId: string, kind: 'CHARGED' | 'CANCELLED' | 'RETURNED', reason: string | null): Promise<number> {
    const r = await tx.maternityPackUsage.updateMany({
      where: { tenantId, id: { in: [...ids] }, releasedAt: null, deletedAt: null },
      data: { releasedAt: new Date(), releasedBy: actorId, releaseKind: kind, releaseReason: reason, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  async moveUsages(tx: Tx, tenantId: string, actorId: string, links: ReadonlyArray<{ usageId: string; itemId: string }>): Promise<void> {
    const byItem = new Map<string, string[]>();
    for (const l of links) byItem.set(l.itemId, [...(byItem.get(l.itemId) ?? []), l.usageId]);
    for (const [itemId, ids] of byItem) await tx.maternityPackUsage.updateMany({ where: { tenantId, id: { in: ids } }, data: { itemId, updatedBy: actorId, version: { increment: 1 } } });
  }

  // ---------- đổi gói ----------

  async createChange(tx: Tx, tenantId: string, actorId: string, data: { packId: string; kind: 'ITEM' | 'PACK'; summary: string; charge: number; plan: MaternityPackPlan; before: MaternityPackPlan | null; reason: string }): Promise<string> {
    const { id } = await tx.maternityPackChange.create({
      data: {
        tenantId,
        packId: data.packId,
        kind: data.kind,
        status: data.before ? 'APPLIED' : 'PENDING_PAYMENT',
        summary: data.summary,
        chargeAmount: BigInt(data.charge),
        planJson: data.plan as unknown as Prisma.InputJsonValue,
        ...(data.before ? { beforeJson: data.before as unknown as Prisma.InputJsonValue, appliedAt: new Date() } : {}),
        reason: data.reason,
        createdBy: actorId,
        updatedBy: actorId,
      },
      select: { id: true },
    });
    return id;
  }

  findChange(tx: Tx, tenantId: string, id: string) {
    return tx.maternityPackChange.findFirst({ where: { tenantId, id, deletedAt: null } });
  }

  /** Lần đổi còn hiệu lực gần nhất; chỉ lần cuối cùng mới lùi được. */
  findLatestChange(tx: Tx, tenantId: string, packId: string) {
    return tx.maternityPackChange.findFirst({ where: { tenantId, packId, status: { not: 'CANCELLED' }, deletedAt: null }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
  }

  async patchChange(tx: Tx, tenantId: string, id: string, status: string, actorId: string, data: Prisma.MaternityPackChangeUncheckedUpdateManyInput): Promise<number> {
    const r = await tx.maternityPackChange.updateMany({ where: { tenantId, id, status, deletedAt: null }, data: { ...data, updatedBy: actorId, version: { increment: 1 } } });
    return r.count;
  }

  // ---------- tự huỷ, gộp hồ sơ ----------

  /** Nháp tính từ lần lưu cuối; gói chờ thu tính từ lúc chốt. */
  findHoldExpiredPacks(tx: Tx, tenantId: string, before: Date) {
    return tx.maternityPack.findMany({
      where: { tenantId, deletedAt: null, OR: [{ status: 'DRAFT', updatedAt: { lt: before } }, { status: 'PENDING_PAYMENT', confirmedAt: { lt: before } }] },
      select: { id: true, status: true, version: true },
    });
  }

  findHoldExpiredChanges(tx: Tx, tenantId: string, before: Date) {
    return tx.maternityPackChange.findMany({ where: { tenantId, deletedAt: null, status: 'PENDING_PAYMENT', updatedAt: { lt: before } }, select: { id: true, packId: true } });
  }

  /** Gộp hồ sơ: gói gắn thai kỳ đã đi theo hồ sơ thai kỳ (khoá ngoại 3 cột); ở đây chuyển phần còn lại (nháp chưa có thai kỳ). Gọi SAU khi chuyển hồ sơ dài hạn. */
  async moveAll(tx: Tx, tenantId: string, sourceId: string, targetId: string, actorId: string): Promise<number> {
    const r = await tx.maternityPack.updateMany({ where: { tenantId, patientId: sourceId, careEpisodeId: null }, data: { patientId: targetId, updatedBy: actorId, version: { increment: 1 } } });
    return r.count;
  }
}
