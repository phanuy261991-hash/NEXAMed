import type { ClinicalOrderDetail, ClinicalOrderPerformance, MaternityPackCoveredLine, MaternityPackDetail, SaveClinicalOrderRequest } from '@nexamed/shared';
import { coveredNote, packServiceState, previewLines, type DraftCoverage, type PackDraftLine } from '../maternity-pack/maternity-pack-view';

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
  /** Dòng đã lưu và đã tính vào gói thai sản (#369). */
  maternityPack: MaternityPackCoveredLine | null;
  /** Dòng chưa lưu mà bác sĩ chọn thu lẻ thay vì trừ lượt. */
  packOptOutReason?: string;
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
        maternityPack: i.maternityPack,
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

const packLine = (i: { technicalServiceId?: string | null; quantity: number; packOptOutReason?: string }): PackDraftLine => ({ kind: 'TECHNICAL_SERVICE', ref: i.technicalServiceId ?? '', quantity: i.quantity, optOutReason: i.packOptOutReason });

/**
 * Dòng nào nằm trong gói thai sản. Dòng đã lưu theo kết quả của máy chủ; dòng mới hoặc vừa đổi số lượng thì dự báo như lúc máy chủ lưu (trả lượt cũ trước, trừ lượt mới sau).
 */
export function draftCoverage(draft: Draft, order: ClinicalOrderDetail | null, pack: MaternityPackDetail | null): Map<string, DraftCoverage> {
  const saved = new Map((order?.items ?? []).map((i) => [i.id, i]));
  const kept = (i: DraftItem) => i.id !== undefined && saved.get(i.id)?.quantity === i.quantity;
  const keptIds = new Set(draft.items.filter(kept).map((i) => i.id));
  const released = [...saved.values()].filter((i) => i.maternityPack && !keptIds.has(i.id)).map(packLine);
  const fresh = draft.items.filter((i) => i.performance === 'IN_HOUSE' && !kept(i));
  const preview = previewLines(pack, fresh.map(packLine), released);
  const result = new Map<string, DraftCoverage>(fresh.map((i, n) => [i.key, preview[n]!]));
  for (const i of draft.items.filter(kept)) {
    const service = i.technicalServiceId ? packServiceState(pack, 'TECHNICAL_SERVICE', i.technicalServiceId) : undefined;
    result.set(i.key, i.maternityPack ? { state: 'covered', note: coveredNote(i.maternityPack, pack?.episode?.gestationalDays ?? null) } : { state: service && service.used >= service.total ? 'exhausted' : 'none' });
  }
  return result;
}

export function toSaveRequest(draft: Draft): SaveClinicalOrderRequest {
  return {
    items: draft.items.map((i) => ({
      ...(i.id ? { id: i.id } : {}),
      performance: i.performance,
      ...(i.technicalServiceId ? { technicalServiceId: i.technicalServiceId } : { freeTextName: i.freeTextName }),
      quantity: i.quantity,
      ...(i.performance === 'EXTERNAL' && i.note.trim() !== '' ? { note: i.note.trim() } : {}),
      ...(i.packOptOutReason ? { packOptOutReason: i.packOptOutReason } : {}),
    })),
    packages: draft.packages.map((p) => ({ ...(p.id ? { id: p.id } : {}), servicePackageId: p.servicePackageId })),
  };
}

/** Yêu cầu lưu gồm phiếu đang có trên máy chủ cộng thêm một dịch vụ (nút "Thêm chỉ định" ở mốc khám thai). Dịch vụ phòng khám không tự làm thì xếp vào chỉ định ra ngoài. */
export function withAddedService(order: ClinicalOrderDetail | null, service: { technicalServiceId: string; isPerformedInHouse: boolean }): SaveClinicalOrderRequest {
  const request = toSaveRequest(fromServer(order));
  return { ...request, items: [...request.items, { performance: service.isPerformedInHouse ? 'IN_HOUSE' : 'EXTERNAL', technicalServiceId: service.technicalServiceId, quantity: 1 }] };
}
