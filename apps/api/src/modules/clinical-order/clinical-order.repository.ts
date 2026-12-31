import { Injectable } from '@nestjs/common';
import type { ClinicalOrder, ClinicalOrderItem, ClinicalOrderItemStatus, ClinicalOrderPackage, InvoiceStatus, Prisma, TechnicalServiceKind } from '@prisma/client';

export interface CreateOrderItemData {
  itemKind: 'TECHNICAL_SERVICE' | 'EXAM_TYPE' | 'FREE_TEXT';
  technicalServiceId: string | null;
  examTypeCode: string | null;
  freeTextName: string | null;
  code: string | null;
  name: string;
  performance: 'IN_HOUSE' | 'EXTERNAL';
  quantity: number;
  unitPrice: bigint | null;
  priceTypeCode: string | null;
  unitCode: string | null;
  clinicalOrderPackageId: string | null;
  note: string | null;
  sortOrder: number;
}

export interface CreateOrderPackageData {
  servicePackageId: string;
  packageCode: string;
  packageName: string;
  unitPrice: bigint;
}

/** Phiếu kèm dòng/gói còn hiệu lực + Khoa/Phòng thực hiện của từng dịch vụ kỹ thuật (cột "Nơi thực hiện"). */
export interface ClinicalOrderWithLines extends ClinicalOrder {
  items: (ClinicalOrderItem & {
    technicalService: { serviceKind: TechnicalServiceKind; department: { name: string } | null } | null;
    results: { signedAt: Date | null; supersedesId: string | null }[];
  })[];
  packages: ClinicalOrderPackage[];
}

const ORDER_INCLUDE = {
  items: {
    where: { deletedAt: null },
    orderBy: [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }],
    include: {
      // `serviceKind` để màn khám biết mở kết quả ở nhóm nào (xét nghiệm / CĐHA & thăm dò chức năng).
      technicalService: { select: { serviceKind: true, department: { select: { name: true } } } },
      // Kết quả còn hiệu lực (đúng 1 bản/dịch vụ — bản đính chính thay bản cũ): mốc "Trả lúc" và cờ "đang đính chính" cho màn khám.
      results: { where: { deletedAt: null }, select: { signedAt: true, supersedesId: true }, take: 1 },
    },
  },
  packages: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' as const } },
} satisfies Prisma.ClinicalOrderInclude;

const INVOICE_STATUS_SELECT = { where: { deletedAt: null }, select: { invoice: { select: { status: true } } } } as const;

/** Lượt gói thai sản đang giữ cho dòng (#369): dòng này coi như đã thu, không có dòng hoá đơn. */
const PACK_USAGE_SELECT = { where: { deletedAt: null, releasedAt: null }, select: { id: true }, take: 1 } as const;

/** Trạng thái các hoá đơn đang chứa tiền của một dòng chỉ định: dòng lẻ theo hoá đơn của chính nó, dòng thuộc gói dịch vụ theo hoá đơn của gói, dòng trong gói thai sản là đã thu. */
export function orderItemInvoiceStatuses(item: {
  clinicalOrderPackageId: string | null;
  invoiceLines: { invoice: { status: InvoiceStatus } }[];
  package: { invoiceLines: { invoice: { status: InvoiceStatus } }[] } | null;
  maternityPackUsages: unknown[];
}): InvoiceStatus[] {
  if (item.maternityPackUsages.length > 0) return ['PAID'];
  return (item.clinicalOrderPackageId === null ? item.invoiceLines : (item.package?.invoiceLines ?? [])).map((l) => l.invoice.status);
}

/** Đã thu tiền: có hoá đơn và MỌI hoá đơn đó đã thu. */
export function isOrderItemPaid(item: Parameters<typeof orderItemInvoiceStatuses>[0]): boolean {
  const statuses = orderItemInvoiceStatuses(item);
  return statuses.length > 0 && statuses.every((s) => s === 'PAID');
}

/** Include dựng hàng đợi cận lâm sàng (GĐ4): phiếu → lượt khám → bệnh nhân, dịch vụ + Khoa/Phòng, và dòng hoá đơn (để biết đã thu tiền chưa). */
const QUEUE_ITEM_INCLUDE = {
  order: {
    select: {
      id: true,
      orderNo: true,
      createdAt: true,
      encounter: {
        select: {
          id: true,
          encounterNo: true,
          status: true,
          doctorId: true,
          patient: { select: { id: true, fullName: true, patientCode: true, dob: true, gender: true, phone: true } },
          careEpisode: { select: { id: true, kind: true, dueDate: true, datingMethod: true, fetusCount: true, fetusNames: true, closedOn: true } },
        },
      },
    },
  },
  technicalService: {
    select: { id: true, code: true, name: true, serviceKind: true, resultType: true, screeningKind: true, sentToPartner: true, specimenTypeCode: true, categoryCode: true, departmentId: true, department: { select: { id: true, name: true } } },
  },
  invoiceLines: INVOICE_STATUS_SELECT,
  maternityPackUsages: PACK_USAGE_SELECT,
  results: { where: { deletedAt: null }, select: { supersedesId: true, signedAt: true } },
  package: { select: { invoiceLines: INVOICE_STATUS_SELECT } },
  // Ống mẫu đang chứa xét nghiệm này (docs/DECISIONS.md #220) — hàng đợi hiện mã ống / màu nắp.
  specimenTube: { select: { id: true, sid: true, status: true, specimenName: true, capColor: true } },
} satisfies Prisma.ClinicalOrderItemInclude;

export type QueueItemRow = Prisma.ClinicalOrderItemGetPayload<{ include: typeof QUEUE_ITEM_INCLUDE }>;

/** Thủ thuật (#368) ghi ở phiếu thủ thuật, không có kết quả để chờ nên không tính vào tiến độ cận lâm sàng. */
const NOT_PROCEDURE = { serviceKind: { not: 'PROCEDURE' } } satisfies Prisma.TechnicalServiceWhereInput;

const PROCEDURE_ITEM_INCLUDE = {
  order: { select: { orderNo: true, encounter: { select: { id: true, branchId: true, status: true, patient: { select: { id: true, fullName: true, patientCode: true, dob: true, mergedIntoId: true } } } } } },
  technicalService: { select: { procedureForm: true, riskText: true, adviceText: true } },
  invoiceLines: INVOICE_STATUS_SELECT,
  maternityPackUsages: PACK_USAGE_SELECT,
  package: { select: { invoiceLines: INVOICE_STATUS_SELECT } },
} satisfies Prisma.ClinicalOrderItemInclude;
export type ProcedureItemRow = Prisma.ClinicalOrderItemGetPayload<{ include: typeof PROCEDURE_ITEM_INCLUDE }>;

export type OrderBookGroup = 'LAB' | 'IMAGING' | 'EXTERNAL';

/** Điều kiện lọc DÒNG chỉ định thuộc một nhóm của sổ "Phiếu chỉ định" (docs/DECISIONS.md #232). */
function bookGroupItemWhere(group: OrderBookGroup): Prisma.ClinicalOrderItemWhereInput {
  switch (group) {
    case 'LAB':
      return { deletedAt: null, performance: 'IN_HOUSE', technicalService: { serviceKind: 'LAB' } };
    case 'IMAGING':
      return { deletedAt: null, performance: 'IN_HOUSE', technicalService: { serviceKind: { in: ['IMAGING', 'FUNCTIONAL'] } } };
    case 'EXTERNAL':
      return { deletedAt: null, performance: 'EXTERNAL' };
  }
}

/** Điều kiện tiến độ ở mức phiếu (khớp `deriveOrderRowProgress` ở packages/core): mọi điều kiện phải cùng đúng. */
function bookProgressConditions(group: OrderBookGroup, progress: 'WAITING' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED'): Prisma.ClinicalOrderWhereInput[] {
  const g = bookGroupItemWhere(group);
  const some = (status: Prisma.ClinicalOrderItemWhereInput['status']): Prisma.ClinicalOrderWhereInput => ({ items: { some: { ...g, status } } });
  const none = (status: Prisma.ClinicalOrderItemWhereInput['status']): Prisma.ClinicalOrderWhereInput => ({ items: { none: { ...g, status } } });
  switch (progress) {
    case 'WAITING':
      return [none({ in: ['IN_PROGRESS', 'RESULTED', 'COMPLETED'] }), some('ORDERED')];
    case 'IN_PROGRESS':
      return [some({ in: ['IN_PROGRESS', 'RESULTED', 'COMPLETED'] }), some({ in: ['ORDERED', 'IN_PROGRESS', 'RESULTED'] })];
    case 'DONE':
      return [some('COMPLETED'), none({ in: ['ORDERED', 'IN_PROGRESS', 'RESULTED'] })];
    case 'CANCELLED':
      return [none({ not: 'CANCELLED' })];
  }
}

const BOOK_ORDER_INCLUDE = (group: OrderBookGroup) =>
  ({
    encounter: {
      select: {
        id: true,
        encounterNo: true,
        doctorId: true,
        patient: { select: { id: true, fullName: true, patientCode: true, dob: true, gender: true, phone: true } },
      },
    },
    items: {
      where: bookGroupItemWhere(group),
      orderBy: [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }],
      select: {
        id: true,
        name: true,
        status: true,
        clinicalOrderPackageId: true,
        invoiceLines: INVOICE_STATUS_SELECT,
        maternityPackUsages: PACK_USAGE_SELECT,
        package: { select: { invoiceLines: INVOICE_STATUS_SELECT } },
      },
    },
  }) satisfies Prisma.ClinicalOrderInclude;

export type OrderBookRow = Prisma.ClinicalOrderGetPayload<{ include: ReturnType<typeof BOOK_ORDER_INCLUDE> }>;

/** Điều kiện lọc của "Tra cứu kết quả" (docs/DECISIONS.md #232). */
export interface LookupFilter {
  kinds: readonly ('LAB' | 'IMAGING' | 'FUNCTIONAL')[];
  /** Mốc duyệt kết quả: `[from, to]` gồm cả hai đầu. */
  from: Date;
  to: Date;
  /** `AMENDED` = bản đính chính (`supersedes_id` có giá trị); `APPROVED` = bản duyệt lần đầu. */
  status?: 'APPROVED' | 'AMENDED';
  /** Chỉ dịch vụ do Khoa/Phòng này thực hiện (scope `department`). */
  departmentId?: string;
  search?: { raw: string; normalized: string };
  cursor?: string;
  /** Số PHIẾU tối đa mỗi lần lấy (lấy thêm 1 để biết còn trang sau). */
  limit: number;
}

function lookupItemWhere(f: LookupFilter): Prisma.ClinicalOrderItemWhereInput {
  return {
    deletedAt: null,
    performance: 'IN_HOUSE',
    status: 'COMPLETED',
    technicalService: { serviceKind: { in: [...f.kinds] }, ...(f.departmentId ? { departmentId: f.departmentId } : {}) },
    results: {
      some: {
        deletedAt: null,
        signedAt: { gte: f.from, lte: f.to },
        ...(f.status === 'AMENDED' ? { supersedesId: { not: null } } : f.status === 'APPROVED' ? { supersedesId: null } : {}),
      },
    },
  };
}

const LOOKUP_ORDER_INCLUDE = (itemWhere: Prisma.ClinicalOrderItemWhereInput) =>
  ({
    encounter: { select: { id: true, patient: { select: { id: true, fullName: true, patientCode: true, dob: true, gender: true } } } },
    items: {
      where: itemWhere,
      orderBy: [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }],
      select: {
        id: true,
        name: true,
        clinicalOrderPackageId: true,
        invoiceLines: INVOICE_STATUS_SELECT,
        maternityPackUsages: PACK_USAGE_SELECT,
        package: { select: { invoiceLines: INVOICE_STATUS_SELECT } },
        technicalService: { select: { serviceKind: true } },
        results: {
          where: { deletedAt: null, signedAt: { not: null } },
          select: {
            signedAt: true,
            signedBy: true,
            supersedesId: true,
            conclusionText: true,
            values: { where: { deletedAt: null }, select: { valueType: true, valueText: true, referenceSnapshot: true, indicator: { select: { antenatalUse: true } } } },
          },
        },
      },
    },
  }) satisfies Prisma.ClinicalOrderInclude;

export type LookupOrderRow = Prisma.ClinicalOrderGetPayload<{ include: ReturnType<typeof LOOKUP_ORDER_INCLUDE> }>;

/** Chỗ DUY NHẤT gọi Prisma cho `clinical_order` + `clinical_order_item` + `clinical_order_package` (Cận lâm sàng GĐ3, docs/DECISIONS.md #212). */
@Injectable()
export class ClinicalOrderRepository {
  findActiveByEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<ClinicalOrderWithLines | null> {
    return tx.clinicalOrder.findFirst({ where: { tenantId, encounterId, deletedAt: null }, include: ORDER_INCLUDE });
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<ClinicalOrderWithLines | null> {
    return tx.clinicalOrder.findFirst({ where: { tenantId, id, deletedAt: null }, include: ORDER_INCLUDE });
  }

  createOrder(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: { orderNo: string; encounterId: string }): Promise<ClinicalOrder> {
    return tx.clinicalOrder.create({ data: { tenantId, ...data, createdBy: actorId, updatedBy: actorId } });
  }

  /** Tăng `version` phiếu mỗi lần lưu — các request lưu gần như đồng thời cho cùng 1 lượt khám không ghi chồng im lặng (xem service). */
  bumpVersion(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    return tx.clinicalOrder
      .updateMany({ where: { tenantId, id, version: expectedVersion, deletedAt: null }, data: { updatedBy: actorId, version: { increment: 1 } } })
      .then((r) => r.count);
  }

  createPackage(tx: Prisma.TransactionClient, tenantId: string, actorId: string, orderId: string, data: CreateOrderPackageData): Promise<ClinicalOrderPackage> {
    return tx.clinicalOrderPackage.create({ data: { tenantId, clinicalOrderId: orderId, ...data, createdBy: actorId, updatedBy: actorId } });
  }

  createItem(tx: Prisma.TransactionClient, tenantId: string, actorId: string, orderId: string, data: CreateOrderItemData): Promise<ClinicalOrderItem> {
    return tx.clinicalOrderItem.create({ data: { tenantId, clinicalOrderId: orderId, ...data, createdBy: actorId, updatedBy: actorId } });
  }

  async softDeleteItems(tx: Prisma.TransactionClient, tenantId: string, ids: string[], actorId: string, reason: string): Promise<void> {
    if (ids.length === 0) return;
    await tx.clinicalOrderItem.updateMany({ where: { tenantId, id: { in: ids }, deletedAt: null }, data: { deletedAt: new Date(), deletedReason: reason, updatedBy: actorId } });
  }

  async softDeletePackages(tx: Prisma.TransactionClient, tenantId: string, ids: string[], actorId: string, reason: string): Promise<void> {
    if (ids.length === 0) return;
    await tx.clinicalOrderPackage.updateMany({ where: { tenantId, id: { in: ids }, deletedAt: null }, data: { deletedAt: new Date(), deletedReason: reason, updatedBy: actorId } });
  }

  /** Đổi "Lưu ý cho người bệnh" tại chỗ (không ảnh hưởng tiền) — `version` của dòng tăng để vết thay đổi nhất quán với mọi bảng khác. */
  async updateItemNote(tx: Prisma.TransactionClient, tenantId: string, id: string, note: string | null, actorId: string): Promise<void> {
    await tx.clinicalOrderItem.updateMany({ where: { tenantId, id, deletedAt: null }, data: { note, updatedBy: actorId, version: { increment: 1 } } });
  }

  // ---- Cận lâm sàng GĐ4 — hàng đợi / thực hiện / kết quả ----

  /**
   * Mọi dòng chỉ định LÀM TẠI PHÒNG KHÁM của lượt khám còn hiệu lực, kèm đủ dữ liệu dựng hàng đợi: phiếu, bệnh nhân, Khoa/Phòng, tình trạng thu tiền
   * (dòng hoá đơn của chính dòng lẻ hoặc của gói chứa nó). Dòng chưa xong lấy hết mọi ngày (việc tồn đọng vẫn phải thấy); dòng `COMPLETED` chỉ lấy khi đã duyệt
   * trong khoảng `completedRange`.
   */
  listQueueItems(tx: Prisma.TransactionClient, tenantId: string, branchId: string, completedRange: { from: Date; to: Date }): Promise<QueueItemRow[]> {
    return tx.clinicalOrderItem.findMany({
      where: {
        tenantId,
        deletedAt: null,
        performance: 'IN_HOUSE',
        technicalServiceId: { not: null },
        technicalService: NOT_PROCEDURE,
        status: { not: 'CANCELLED' },
        // Chi nhánh (docs/DECISIONS.md #231): hàng đợi chỉ gồm lượt khám của chi nhánh đang làm việc.
        order: { deletedAt: null, encounter: { status: { not: 'CANCELLED' }, branchId } },
        OR: [
          { status: { not: 'COMPLETED' } },
          { status: 'COMPLETED', results: { some: { deletedAt: null, signedAt: { gte: completedRange.from, lt: completedRange.to } } } },
        ],
      },
      include: QUEUE_ITEM_INCLUDE,
      orderBy: [{ createdAt: 'asc' }, { sortOrder: 'asc' }],
    });
  }

  /** `branchId = null` = không lọc chi nhánh — CHỈ dùng khi mở kết quả qua hồ sơ bệnh nhân (kết quả đi theo người bệnh, docs/DECISIONS.md #234); mọi đường khác truyền chi nhánh đang làm việc. */
  findQueueItemsByIds(tx: Prisma.TransactionClient, tenantId: string, branchId: string | null, ids: string[]): Promise<QueueItemRow[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return tx.clinicalOrderItem.findMany({
      where: { tenantId, id: { in: ids }, deletedAt: null, order: { deletedAt: null, encounter: branchId === null ? {} : { branchId } } },
      include: QUEUE_ITEM_INCLUDE,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /** Các dòng chỉ định tại phòng khám CÙNG PHIẾU (dùng gom xét nghiệm cùng nhóm lúc mở màn nhập kết quả). */
  findQueueItemsByOrder(tx: Prisma.TransactionClient, tenantId: string, branchId: string | null, clinicalOrderId: string): Promise<QueueItemRow[]> {
    return tx.clinicalOrderItem.findMany({
      where: { tenantId, clinicalOrderId, deletedAt: null, performance: 'IN_HOUSE', technicalServiceId: { not: null }, status: { not: 'CANCELLED' }, order: { encounter: branchId === null ? {} : { branchId } } },
      include: QUEUE_ITEM_INCLUDE,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /** Siêu âm thai chưa duyệt của một thai kỳ ở chi nhánh đang làm việc: dịch vụ nằm trong `technicalServiceIds` hoặc bản nháp đã chọn bộ ô số sản khoa (#363). */
  listOpenScans(tx: Prisma.TransactionClient, tenantId: string, filter: { branchId: string; careEpisodeId: string; technicalServiceIds: string[]; measureKinds: string[]; departmentId?: string }) {
    return tx.clinicalOrderItem.findMany({
      where: {
        tenantId,
        deletedAt: null,
        performance: 'IN_HOUSE',
        status: { in: ['ORDERED', 'IN_PROGRESS', 'RESULTED'] },
        technicalService: { serviceKind: { not: 'LAB' }, ...(filter.departmentId ? { departmentId: filter.departmentId } : {}) },
        order: { deletedAt: null, encounter: { careEpisodeId: filter.careEpisodeId, branchId: filter.branchId, status: { not: 'CANCELLED' } } },
        OR: [{ technicalServiceId: { in: filter.technicalServiceIds } }, { results: { some: { deletedAt: null, measurementKind: { in: filter.measureKinds } } } }],
      },
      select: { id: true, name: true, status: true, createdAt: true, order: { select: { encounterId: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }

  /** ORDERED → IN_PROGRESS (lấy mẫu / gọi vào phòng). `WHERE status='ORDERED'` — chống 2 người bấm cùng lúc; trả số dòng thật sự chuyển. */
  async markStarted(tx: Prisma.TransactionClient, tenantId: string, ids: string[], actorId: string, at: Date): Promise<number> {
    const r = await tx.clinicalOrderItem.updateMany({
      where: { tenantId, id: { in: ids }, deletedAt: null, status: 'ORDERED' },
      data: { status: 'IN_PROGRESS', collectedAt: at, collectedBy: actorId, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Gán (hoặc gỡ, `tubeId = null`) ống mẫu cho các dòng xét nghiệm (docs/DECISIONS.md #220). */
  async setSpecimenTube(tx: Prisma.TransactionClient, tenantId: string, ids: string[], tubeId: string | null, actorId: string): Promise<number> {
    if (ids.length === 0) return 0;
    const r = await tx.clinicalOrderItem.updateMany({
      where: { tenantId, id: { in: ids }, deletedAt: null },
      data: { specimenTubeId: tubeId, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** IN_PROGRESS → ORDERED (huỷ xác nhận đã lấy mẫu / huỷ ống & lấy lại): xoá giờ + người lấy mẫu. `WHERE status='IN_PROGRESS'` chống ghi chồng; trả số dòng thật sự chuyển. */
  async revertToOrdered(tx: Prisma.TransactionClient, tenantId: string, ids: string[], actorId: string): Promise<number> {
    if (ids.length === 0) return 0;
    const r = await tx.clinicalOrderItem.updateMany({
      where: { tenantId, id: { in: ids }, deletedAt: null, status: 'IN_PROGRESS' },
      data: { status: 'ORDERED', collectedAt: null, collectedBy: null, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /**
   * Huỷ lượt khám: đóng các dòng chỉ định còn `ORDERED` (chưa bắt đầu) của lượt khám thành `CANCELLED`. Điều kiện `status = 'ORDERED'` nằm trong WHERE nên dòng đang làm dở/đã duyệt
   * không bao giờ bị chạm (chống ghi chồng với người vừa lấy mẫu). Trả số dòng đã đóng.
   */
  async cancelNotStartedForEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, actorId: string): Promise<number> {
    const r = await tx.clinicalOrderItem.updateMany({
      where: { tenantId, deletedAt: null, status: 'ORDERED', order: { encounterId, deletedAt: null } },
      data: { status: 'CANCELLED', updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /**
   * "Khách không làm dịch vụ" (docs/DECISIONS.md #280): đặt các dòng còn `ORDERED` sang `CANCELLED` KÈM lý do — KHÔNG soft-delete, để dòng còn nguyên cho khối "Đã huỷ" ở màn khám
   * và mục "Đã chỉ định nhưng không thực hiện" trên bệnh án. Có điều kiện `status = ORDERED` (chống ghi chồng: kỹ thuật viên vừa lấy mẫu giữa lúc thu ngân bấm xác nhận);
   * trả số dòng thật sự đổi — nơi gọi so với số dòng yêu cầu, lệch thì huỷ cả giao dịch.
   */
  async markDeclined(
    tx: Prisma.TransactionClient,
    tenantId: string,
    ids: string[],
    data: { reasonCode: string | null; note: string | null; actorId: string; at: Date },
  ): Promise<number> {
    if (ids.length === 0) return 0;
    const r = await tx.clinicalOrderItem.updateMany({
      where: { tenantId, id: { in: ids }, status: 'ORDERED', deletedAt: null },
      data: {
        status: 'CANCELLED',
        declineReasonCode: data.reasonCode,
        declineNote: data.note,
        declinedAt: data.at,
        declinedBy: data.actorId,
        updatedBy: data.actorId,
        version: { increment: 1 },
      },
    });
    return r.count;
  }

  /**
   * Các dịch vụ khách không làm (thu ngân bỏ ở quầy, #280) của nhiều lượt khám — đưa vào bệnh án in. Chỉ dòng có `declinedAt` (dòng CANCELLED do huỷ lượt khám #219 KHÔNG phải sự kiện
   * "khách không làm" nên không vào bệnh án mục này). Theo thứ tự thời điểm bỏ.
   */
  listDeclinedByEncounterIds(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]) {
    if (encounterIds.length === 0) return Promise.resolve([]);
    return tx.clinicalOrderItem.findMany({
      where: { tenantId, deletedAt: null, status: 'CANCELLED', declinedAt: { not: null }, order: { encounterId: { in: encounterIds }, deletedAt: null } },
      orderBy: [{ declinedAt: 'asc' }, { sortOrder: 'asc' }],
      include: { order: { select: { encounterId: true } } },
    });
  }

  /** Chốt lại giá gói sau khi tính lại theo giá lẻ (chế độ `REPRICE_SINGLE`, #280) — để màn chỉ định và hoá đơn cùng một con số. */
  async updatePackagePrice(tx: Prisma.TransactionClient, tenantId: string, packageId: string, unitPrice: bigint, actorId: string): Promise<void> {
    await tx.clinicalOrderPackage.updateMany({ where: { tenantId, id: packageId, deletedAt: null }, data: { unitPrice, updatedBy: actorId, version: { increment: 1 } } });
  }

  /** Lý do còn ĐANG DÙNG trong danh mục `SERVICE_DECLINE_REASON`? Lý do được in ra bệnh án nên không nhận mã lạ hoặc mã đã ẩn khi GHI mới (hiển thị dòng cũ thì vẫn tra cả mã đã ẩn). */
  async isActiveDeclineReason(tx: Prisma.TransactionClient, tenantId: string, code: string): Promise<boolean> {
    const row = await tx.referenceCatalog.findFirst({ where: { tenantId, category: 'SERVICE_DECLINE_REASON', code, isActive: true, deletedAt: null }, select: { id: true } });
    return row !== null;
  }

  /**
   * Tên hiển thị cho khối "Đã huỷ" + bệnh án: tên lý do (theo mã danh mục `SERVICE_DECLINE_REASON`) và tên người xác nhận. Gộp hai tra cứu nhỏ vào một chỗ để nơi dựng
   * view không phải biết bảng nào chứa gì. Mã lý do không còn trong danh mục (bị ẩn/đổi) → để nơi gọi rơi về chính mã.
   */
  async findDeclineNames(
    tx: Prisma.TransactionClient,
    tenantId: string,
    reasonCodes: string[],
    userIds: string[],
  ): Promise<{ reasons: Map<string, string>; users: Map<string, string> }> {
    const [reasons, users] = await Promise.all([
      reasonCodes.length === 0
        ? Promise.resolve([])
        : tx.referenceCatalog.findMany({ where: { tenantId, category: 'SERVICE_DECLINE_REASON', code: { in: reasonCodes } }, select: { code: true, name: true } }),
      userIds.length === 0 ? Promise.resolve([]) : tx.userAccount.findMany({ where: { tenantId, id: { in: userIds } }, select: { id: true, fullName: true } }),
    ]);
    return { reasons: new Map(reasons.map((r) => [r.code, r.name])), users: new Map(users.map((u) => [u.id, u.fullName])) };
  }

  /**
   * Chuyển trạng thái có điều kiện `status = from` (chống ghi chồng); trả số dòng thật sự chuyển. Chuyển sang `COMPLETED` (duyệt lần đầu hoặc duyệt lại sau đính chính) đặt lại
   * `doctor_seen_at` về NULL để kết quả hiện lại là "mới" ở Hàng đợi khám của bác sĩ (#221).
   */
  async transitionStatus(tx: Prisma.TransactionClient, tenantId: string, ids: string[], from: ClinicalOrderItemStatus[], to: ClinicalOrderItemStatus, actorId: string): Promise<number> {
    const r = await tx.clinicalOrderItem.updateMany({
      where: { tenantId, id: { in: ids }, deletedAt: null, status: { in: from } },
      data: { status: to, updatedBy: actorId, version: { increment: 1 }, ...(to === 'COMPLETED' ? { doctorSeenAt: null } : {}) },
    });
    return r.count;
  }

  /** Các dòng chỉ định Thủ thuật (#368): một dòng, hoặc mọi dòng của một lượt khám. Mọi chi nhánh, người gọi tự kiểm khi ghi. */
  findProcedureItems(tx: Prisma.TransactionClient, tenantId: string, filter: { id: string } | { encounterId: string }): Promise<ProcedureItemRow[]> {
    return tx.clinicalOrderItem.findMany({
      where: {
        tenantId,
        deletedAt: null,
        status: { not: 'CANCELLED' },
        technicalService: { serviceKind: 'PROCEDURE' },
        ...('id' in filter ? { id: filter.id, order: { deletedAt: null } } : { order: { deletedAt: null, encounterId: filter.encounterId } }),
      },
      include: PROCEDURE_ITEM_INCLUDE,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  /** Ký phiếu thủ thuật (#368): ORDERED → COMPLETED. Chính bác sĩ vừa ghi nên không báo "kết quả mới". Trả số dòng thật sự chuyển. */
  async completeProcedure(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string): Promise<number> {
    const now = new Date();
    const r = await tx.clinicalOrderItem.updateMany({
      where: { tenantId, id, deletedAt: null, status: 'ORDERED' },
      data: { status: 'COMPLETED', collectedAt: now, collectedBy: actorId, doctorSeenAt: now, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Mỗi lượt khám: số dịch vụ cận lâm sàng tại phòng khám chưa có kết quả được duyệt + số kết quả đã duyệt mà bác sĩ chưa xem. Lượt không có dịch vụ nào thì không có khoá (#221). */
  async progressByEncounterIds(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]): Promise<Map<string, { pendingCount: number; unseenResultCount: number }>> {
    const result = new Map<string, { pendingCount: number; unseenResultCount: number }>();
    if (encounterIds.length === 0) return result;
    // Đếm NGAY trong Postgres (GROUP BY) thay vì kéo từng dòng về rồi đếm bằng JS: danh sách tiếp nhận 1.200 lượt khám/ngày giảm ~57 ms xuống vài ms (docs/DECISIONS.md #250).
    const rows = await tx.$queryRaw<Array<{ encounter_id: string; pending: bigint; unseen: bigint }>>`
      SELECT o.encounter_id,
             count(*) FILTER (WHERE i.status <> 'COMPLETED') AS pending,
             count(*) FILTER (WHERE i.status = 'COMPLETED' AND i.doctor_seen_at IS NULL) AS unseen
        FROM clinical_order_item i
        JOIN clinical_order o ON o.tenant_id = i.tenant_id AND o.id = i.clinical_order_id
        JOIN technical_service s ON s.tenant_id = i.tenant_id AND s.id = i.technical_service_id AND s.service_kind <> 'PROCEDURE'
       WHERE i.tenant_id = ${tenantId}::uuid
         AND i.deleted_at IS NULL
         AND i.item_kind = 'TECHNICAL_SERVICE'
         AND i.performance = 'IN_HOUSE'
         AND i.status IN ('ORDERED', 'IN_PROGRESS', 'RESULTED', 'COMPLETED')
         AND o.deleted_at IS NULL
         AND o.encounter_id = ANY(${encounterIds}::uuid[])
       GROUP BY o.encounter_id
    `;
    for (const r of rows) result.set(r.encounter_id, { pendingCount: Number(r.pending), unseenResultCount: Number(r.unseen) });
    return result;
  }

  /** Như `progressByEncounterIds` nhưng theo chi nhánh + khoảng `checked_in_at` của lượt khám, không truyền danh sách id (xem `ParaclinicalProgressReaderPort.getProgressForDay`, #250). */
  async progressForDay(tx: Prisma.TransactionClient, tenantId: string, branchId: string, dayStart: Date, dayEnd: Date): Promise<Map<string, { pendingCount: number; unseenResultCount: number }>> {
    const result = new Map<string, { pendingCount: number; unseenResultCount: number }>();
    const rows = await tx.$queryRaw<Array<{ encounter_id: string; pending: bigint; unseen: bigint }>>`
      SELECT o.encounter_id,
             count(*) FILTER (WHERE i.status <> 'COMPLETED') AS pending,
             count(*) FILTER (WHERE i.status = 'COMPLETED' AND i.doctor_seen_at IS NULL) AS unseen
        FROM clinical_order_item i
        JOIN clinical_order o ON o.tenant_id = i.tenant_id AND o.id = i.clinical_order_id
        JOIN technical_service s ON s.tenant_id = i.tenant_id AND s.id = i.technical_service_id AND s.service_kind <> 'PROCEDURE'
        JOIN encounter e ON e.tenant_id = o.tenant_id AND e.id = o.encounter_id
       WHERE i.tenant_id = ${tenantId}::uuid
         AND i.deleted_at IS NULL
         AND i.item_kind = 'TECHNICAL_SERVICE'
         AND i.performance = 'IN_HOUSE'
         AND i.status IN ('ORDERED', 'IN_PROGRESS', 'RESULTED', 'COMPLETED')
         AND o.deleted_at IS NULL
         AND e.branch_id = ${branchId}::uuid
         AND e.deleted_at IS NULL
         AND e.checked_in_at >= ${dayStart} AND e.checked_in_at < ${dayEnd}
       GROUP BY o.encounter_id
    `;
    for (const r of rows) result.set(r.encounter_id, { pendingCount: Number(r.pending), unseenResultCount: Number(r.unseen) });
    return result;
  }

  /** Mỗi lượt khám: tổng dịch vụ cận lâm sàng làm tại phòng khám (không tính dòng đã huỷ) + số dịch vụ đã có kết quả được duyệt (#223). Lượt không có dịch vụ nào thì không có khoá. */
  async resultCountsByEncounterIds(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]): Promise<Map<string, { total: number; withResult: number }>> {
    const result = new Map<string, { total: number; withResult: number }>();
    if (encounterIds.length === 0) return result;
    const rows = await tx.clinicalOrderItem.findMany({
      where: {
        tenantId,
        deletedAt: null,
        itemKind: 'TECHNICAL_SERVICE',
        performance: 'IN_HOUSE',
        technicalService: NOT_PROCEDURE,
        status: { in: ['ORDERED', 'IN_PROGRESS', 'RESULTED', 'COMPLETED'] },
        order: { encounterId: { in: encounterIds }, deletedAt: null },
      },
      select: { status: true, order: { select: { encounterId: true } } },
    });
    for (const r of rows) {
      const entry = result.get(r.order.encounterId) ?? { total: 0, withResult: 0 };
      entry.total += 1;
      if (r.status === 'COMPLETED') entry.withResult += 1;
      result.set(r.order.encounterId, entry);
    }
    return result;
  }

  /** Số lượt khám ĐANG KHÁM của bác sĩ có ít nhất 1 kết quả mới chưa xem. */
  async countEncountersWithUnseenResults(tx: Prisma.TransactionClient, tenantId: string, branchId: string, doctorId: string): Promise<number> {
    const rows = await tx.clinicalOrderItem.findMany({
      where: {
        tenantId,
        deletedAt: null,
        itemKind: 'TECHNICAL_SERVICE',
        performance: 'IN_HOUSE',
        status: 'COMPLETED',
        doctorSeenAt: null,
        order: { deletedAt: null, encounter: { doctorId, branchId, status: 'IN_CONSULTATION', deletedAt: null } },
      },
      select: { order: { select: { encounterId: true } } },
    });
    return new Set(rows.map((r) => r.order.encounterId)).size;
  }

  /** Bác sĩ phụ trách đã mở xem kết quả của lượt khám: đặt `doctor_seen_at` cho mọi kết quả đã duyệt chưa xem. Trả số dòng đã đánh dấu. */
  async markResultsSeen(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, actorId: string): Promise<number> {
    const r = await tx.clinicalOrderItem.updateMany({
      where: { tenantId, deletedAt: null, itemKind: 'TECHNICAL_SERVICE', performance: 'IN_HOUSE', status: 'COMPLETED', doctorSeenAt: null, order: { encounterId, deletedAt: null } },
      data: { doctorSeenAt: new Date(), updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }
  // ---- Menu "Phiếu chỉ định" (docs/DECISIONS.md #232) ----

  /**
   * Sổ phiếu chỉ định theo nhóm dịch vụ: phiếu có ÍT NHẤT 1 dòng thuộc nhóm, của lượt khám ở chi nhánh `branchId` (chi nhánh khác không bao giờ xuất hiện), tạo trong
   * khoảng `[from, to)`. Mới nhất trước (`createdAt desc, id desc`), phân trang cursor theo id phiếu. Trả tối đa `limit + 1` dòng để biết còn trang sau.
   */
  listForBook(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    f: {
      group: OrderBookGroup;
      from: Date;
      to: Date;
      doctorId?: string;
      progress?: 'WAITING' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';
      /** Từ khoá thô (đã trim) + bản không dấu viết thường để so với `patient.search_key`. */
      search?: { raw: string; normalized: string };
      cursor?: string;
      limit: number;
    },
  ): Promise<OrderBookRow[]> {
    const and: Prisma.ClinicalOrderWhereInput[] = [{ items: { some: bookGroupItemWhere(f.group) } }];
    if (f.progress && f.group !== 'EXTERNAL') and.push(...bookProgressConditions(f.group, f.progress));
    if (f.search) {
      and.push({
        OR: [
          { orderNo: { contains: f.search.raw, mode: 'insensitive' } },
          { encounter: { patient: { OR: [{ searchKey: { contains: f.search.normalized } }, { patientCode: { contains: f.search.raw, mode: 'insensitive' } }] } } },
        ],
      });
    }
    return tx.clinicalOrder.findMany({
      where: {
        tenantId,
        deletedAt: null,
        createdAt: { gte: f.from, lt: f.to },
        encounter: { branchId, deletedAt: null, ...(f.doctorId ? { doctorId: f.doctorId } : {}) },
        AND: and,
      },
      include: BOOK_ORDER_INCLUDE(f.group),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: f.limit + 1,
      ...(f.cursor ? { cursor: { id: f.cursor }, skip: 1 } : {}),
    });
  }
  // ---- Menu "Tra cứu kết quả" (docs/DECISIONS.md #232) ----

  /**
   * Phiếu có ít nhất 1 dịch vụ thuộc nhóm đã được DUYỆT kết quả trong khoảng, của lượt khám ở chi nhánh `branchId` (chi nhánh khác không bao giờ xuất hiện). Mới nhất trước
   * theo thời điểm chỉ định (`createdAt desc, id desc`), phân trang cursor theo id phiếu. Trả tối đa `limit + 1` phiếu, mỗi phiếu kèm các dịch vụ đủ điều kiện.
   */
  listForLookup(tx: Prisma.TransactionClient, tenantId: string, branchId: string, f: LookupFilter): Promise<LookupOrderRow[]> {
    const itemWhere = lookupItemWhere(f);
    const and: Prisma.ClinicalOrderWhereInput[] = [{ items: { some: itemWhere } }];
    if (f.search) {
      and.push({
        OR: [
          { orderNo: { contains: f.search.raw, mode: 'insensitive' } },
          { encounter: { patient: { OR: [{ searchKey: { contains: f.search.normalized } }, { patientCode: { contains: f.search.raw, mode: 'insensitive' } }] } } },
        ],
      });
    }
    return tx.clinicalOrder.findMany({
      where: { tenantId, deletedAt: null, encounter: { branchId, deletedAt: null }, AND: and },
      include: LOOKUP_ORDER_INCLUDE(itemWhere),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: f.limit + 1,
      ...(f.cursor ? { cursor: { id: f.cursor }, skip: 1 } : {}),
    });
  }
}
