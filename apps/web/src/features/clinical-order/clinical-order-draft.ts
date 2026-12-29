import type { ClinicalOrderDetail, ClinicalOrderPerformance, SaveClinicalOrderRequest } from '@nexamed/shared';

/** 1 dịch vụ lẻ đang soạn. `id` có = đã lưu trên phiếu; `locked` = tiền đã thu/đã thực hiện nên không gỡ/đổi được. */
export interface DraftItem {
  key: string;
  id?: string;
  performance: ClinicalOrderPerformance;
  technicalServiceId?: string;
  freeTextName?: string;
  code: string | null;
  name: string;
  placeName: string | null;
  quantity: number;
  note: string;
  /** Đơn giá xem trước (dòng chưa lưu) hoặc đã chốt (đã lưu) — `null` = không tính tiền. */
  unitPrice: number | null;
  locked: boolean;
  /** Dòng đã huỷ theo lượt khám bị huỷ (docs/DECISIONS.md #219) — hiện nhãn "Đã huỷ", không tính vào tạm tính. */
  cancelled: boolean;
}

interface DraftChild {
  code: string | null;
  name: string;
  placeName: string | null;
  quantity: number;
}

export interface DraftPackage {
  key: string;
  id?: string;
  servicePackageId: string;
  code: string;
  name: string;
  unitPrice: number;
  children: DraftChild[];
  locked: boolean;
}

export interface Draft {
  items: DraftItem[];
  packages: DraftPackage[];
}

/** Gói mà MỌI dịch vụ con đều do khách từ chối ở quầy (#280) — không còn thực hiện, không còn tính tiền, chỉ còn hiện ở khối "Đã huỷ — khách không làm". */
function isDeadPackage(order: ClinicalOrderDetail, packageId: string): boolean {
  const children = order.items.filter((i) => i.packageId === packageId);
  return children.length > 0 && children.every((i) => i.declinedAt !== null);
}

export function fromServer(order: ClinicalOrderDetail | null): Draft {
  if (!order) return { items: [], packages: [] };
  return {
    items: order.items
      .filter((i) => i.packageId === null && i.declinedAt === null)
      .map((i) => ({
        key: i.id,
        id: i.id,
        performance: i.performance,
        technicalServiceId: i.technicalServiceId ?? undefined,
        freeTextName: i.itemKind === 'FREE_TEXT' ? i.name : undefined,
        code: i.code,
        name: i.name,
        placeName: i.placeName,
        quantity: i.quantity,
        note: i.note ?? '',
        unitPrice: i.unitPrice,
        locked: !i.editable,
        cancelled: i.status === 'CANCELLED',
      })),
    packages: order.packages
      .filter((p) => !isDeadPackage(order, p.id))
      .map((p) => ({
      key: p.id,
      id: p.id,
      servicePackageId: p.servicePackageId,
      code: p.code,
      name: p.name,
      unitPrice: p.unitPrice,
      children: order.items.filter((i) => i.packageId === p.id && i.declinedAt === null).map((i) => ({ code: i.code, name: i.name, placeName: i.placeName, quantity: i.quantity })),
      locked: !p.editable,
    })),
  };
}

export function toSaveRequest(draft: Draft): SaveClinicalOrderRequest {
  return {
    items: draft.items.map((i) => ({
      ...(i.id ? { id: i.id } : {}),
      performance: i.performance,
      ...(i.technicalServiceId ? { technicalServiceId: i.technicalServiceId } : { freeTextName: i.freeTextName }),
      quantity: i.quantity,
      ...(i.performance === 'EXTERNAL' && i.note.trim() !== '' ? { note: i.note.trim() } : {}),
    })),
    packages: draft.packages.map((p) => ({ ...(p.id ? { id: p.id } : {}), servicePackageId: p.servicePackageId })),
  };
}

/** Yêu cầu lưu gồm phiếu đang có trên máy chủ cộng thêm một dịch vụ (nút "Thêm chỉ định" ở mốc khám thai). Dịch vụ phòng khám không tự làm thì xếp vào chỉ định ra ngoài. */
export function withAddedService(order: ClinicalOrderDetail | null, service: { technicalServiceId: string; isPerformedInHouse: boolean }): SaveClinicalOrderRequest {
  const request = toSaveRequest(fromServer(order));
  return { ...request, items: [...request.items, { performance: service.isPerformedInHouse ? 'IN_HOUSE' : 'EXTERNAL', technicalServiceId: service.technicalServiceId, quantity: 1 }] };
}
