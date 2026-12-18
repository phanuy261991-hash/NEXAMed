import type {
  GetVaccinationOrderResponse,
  SaveVaccinationOrderRequest,
  VaccinationCatalogVaccine,
  VaccinationOrder,
  VaccinationPackDoseOption,
  VaccinationPackRef,
  VaccinationScheduleTag,
  VaccinePackProduct,
} from '@nexamed/shared';
import { stripDiacritics } from '../../shared/format/strip-diacritics';
import { makeDraftId } from '../../shared/make-draft-id';
import type { StatusBadgeTone } from '../../shared/ui/StatusBadge';

/** Khớp `VACCINATION_ORDER_REASON_MAX`/`VACCINATION_ORDER_NOTE_MAX` ở `packages/shared` (web chỉ import kiểu từ shared). */
export const VACCINATION_REASON_MAX = 500;
export const VACCINATION_NOTE_MAX = 500;

export const SCHEDULE_TAG_BADGE: Record<VaccinationScheduleTag, { label: string; tone: StatusBadgeTone }> = {
  DUE: { label: 'Đến hạn', tone: 'warning' },
  OVERDUE: { label: 'Quá hạn', tone: 'danger' },
  EARLY: { label: 'Tiêm sớm', tone: 'accent' },
  EXTRA: { label: 'Tư vấn thêm', tone: 'info' },
};

/** Một mũi trên phiếu nháp đang soạn. Mũi gói: sản phẩm/mũi theo gói (không đổi ở đây). Mũi tiêm lẻ: bác sĩ chọn sản phẩm + mũi thứ mấy. */
export interface DraftRow {
  key: string;
  kind: 'PACK' | 'SINGLE';
  packItemId: string | null;
  vaccineId: string;
  vaccineName: string;
  doseNo: number;
  doseCount: number;
  drugId: string;
  pack: VaccinationPackRef | null;
  scheduleTag: VaccinationScheduleTag;
  note: string;
  singleReason: string;
}

export interface Draft {
  rows: DraftRow[];
  /** Mũi gói đến hạn bác sĩ không tiêm hôm nay → lý do (ghi nhật ký). */
  skipped: Record<string, string>;
}

export const EMPTY_DRAFT: Draft = { rows: [], skipped: {} };

/** Mũi gói đến hạn hôm nay (hoặc đã quá ngày) và tiêm được — mockup J tự hiện các mũi này. */
export function dueDoses(data: GetVaccinationOrderResponse): VaccinationPackDoseOption[] {
  return data.packDoses.filter((d) => d.eligibleToday && (d.scheduleTag === 'DUE' || d.scheduleTag === 'OVERDUE') && d.product !== null);
}

export function draftOrderOf(data: GetVaccinationOrderResponse | undefined): VaccinationOrder | null {
  return data?.orders.find((o) => o.status === 'DRAFT') ?? null;
}

export function signedOrdersOf(data: GetVaccinationOrderResponse | undefined): VaccinationOrder[] {
  return (data?.orders ?? []).filter((o) => o.status === 'SIGNED');
}

/** Vắc-xin đã có mũi (đang chỉ định hoặc đã tiêm) trong phiếu ĐÃ KÝ của lượt khám → số phiếu. Phiếu bổ sung không chỉ định lại vắc-xin này (tránh tiêm trùng trong ngày). */
export function signedVaccineIds(data: GetVaccinationOrderResponse | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const order of signedOrdersOf(data)) for (const item of order.items) if (item.status === 'ORDERED' || item.status === 'ADMINISTERED') out.set(item.vaccineId, order.orderNo);
  return out;
}

export function rowFromPackDose(d: VaccinationPackDoseOption): DraftRow {
  return {
    key: makeDraftId(),
    kind: 'PACK',
    packItemId: d.packItemId,
    vaccineId: d.vaccineId,
    vaccineName: d.vaccineName,
    doseNo: d.doseNo,
    doseCount: d.doseCount,
    drugId: d.product?.drugId ?? '',
    pack: d.pack,
    scheduleTag: d.scheduleTag,
    note: '',
    singleReason: '',
  };
}

export function singleRow(v: VaccinationCatalogVaccine): DraftRow {
  const firstPriced = v.products.find((p) => p.unitPrice !== null) ?? v.products[0];
  return {
    key: makeDraftId(),
    kind: 'SINGLE',
    packItemId: null,
    vaccineId: v.vaccineId,
    vaccineName: v.name,
    doseNo: v.suggestedDoseNo,
    doseCount: v.doseCount,
    drugId: firstPriced?.drugId ?? '',
    pack: null,
    scheduleTag: 'EXTRA',
    note: '',
    singleReason: '',
  };
}

/**
 * Bản nháp ban đầu: phiếu nháp đã lưu → các mũi của nó; chưa có phiếu nào (lần đầu mở) → tự điền mũi gói đến hạn hôm nay (mockup J). Đã có phiếu ký → phiếu bổ sung trống.
 */
export function initialDraft(data: GetVaccinationOrderResponse): Draft {
  const draft = draftOrderOf(data);
  if (draft) {
    return {
      rows: draft.items
        .filter((i) => i.status === 'ORDERED')
        .map((i) => ({
          key: i.id,
          kind: i.kind,
          packItemId: i.packItemId,
          vaccineId: i.vaccineId,
          vaccineName: i.vaccineName,
          doseNo: i.doseNo,
          doseCount: i.doseCount,
          drugId: i.product.drugId,
          pack: i.pack,
          scheduleTag: i.scheduleTag,
          note: i.note ?? '',
          singleReason: i.singleReason ?? '',
        })),
      skipped: {},
    };
  }
  if (data.orders.length > 0) return EMPTY_DRAFT;
  return { rows: dueDoses(data).map(rowFromPackDose), skipped: {} };
}

export function productOfRow(row: DraftRow, data: GetVaccinationOrderResponse): VaccinePackProduct | null {
  if (row.kind === 'PACK') return data.packDoses.find((d) => d.packItemId === row.packItemId)?.product ?? draftOrderOf(data)?.items.find((i) => i.packItemId === row.packItemId)?.product ?? null;
  return data.catalog.find((v) => v.vaccineId === row.vaccineId)?.products.find((p) => p.drugId === row.drugId) ?? null;
}

/** Tiền tiêm lẻ cần thu (giá hôm nay, máy chủ chốt lúc ký). Sản phẩm chưa có giá không cộng (máy chủ chặn ký). */
export function singleTotal(draft: Draft, data: GetVaccinationOrderResponse): number {
  return draft.rows.filter((r) => r.kind === 'SINGLE').reduce((sum, r) => sum + (productOfRow(r, data)?.unitPrice ?? 0), 0);
}

/** Mũi gói ĐÃ THU còn tiêm được hôm nay, cùng vắc-xin với mũi tiêm lẻ, chưa nằm trong nháp → mũi tiêm lẻ phải ghi lý do. */
export function packAlternativeOf(row: DraftRow, draft: Draft, data: GetVaccinationOrderResponse): VaccinationPackDoseOption | null {
  if (row.kind !== 'SINGLE') return null;
  const used = new Set(draft.rows.map((r) => r.packItemId).filter((id): id is string => id !== null));
  return data.packDoses.find((d) => d.vaccineId === row.vaccineId && d.pack.status === 'PAID' && d.eligibleToday && !used.has(d.packItemId)) ?? null;
}

export type DraftIssue = { key: string; message: string };

/** Kiểm ở trình duyệt trước khi gửi (máy chủ vẫn kiểm lại đầy đủ). */
export function validateDraft(draft: Draft, data: GetVaccinationOrderResponse): DraftIssue[] {
  const issues: DraftIssue[] = [];
  const seen = new Set<string>();
  const signed = signedVaccineIds(data);
  for (const row of draft.rows) {
    const signedIn = signed.get(row.vaccineId);
    if (signedIn) {
      issues.push({ key: row.key, message: `${row.vaccineName}: đã chỉ định ở phiếu ${signedIn} hôm nay.` });
      continue;
    }
    if (seen.has(row.vaccineId)) issues.push({ key: row.key, message: `${row.vaccineName}: mỗi vắc-xin chỉ một mũi trong một lần chỉ định.` });
    seen.add(row.vaccineId);
    if (row.kind === 'SINGLE') {
      if (row.drugId === '') issues.push({ key: row.key, message: `${row.vaccineName}: chọn sản phẩm.` });
      if (packAlternativeOf(row, draft, data) && row.singleReason.trim() === '') issues.push({ key: row.key, message: `${row.vaccineName}: còn mũi trong gói đã mua — ghi lý do tiêm lẻ.` });
    }
  }
  for (const [packItemId, reason] of Object.entries(draft.skipped)) {
    if (reason.trim() === '') {
      const dose = data.packDoses.find((d) => d.packItemId === packItemId);
      issues.push({ key: packItemId, message: `${dose?.vaccineName ?? 'Mũi'}: nhập lý do không tiêm hôm nay.` });
    }
  }
  return issues;
}

export function buildDraftRequest(draft: Draft, data: GetVaccinationOrderResponse): SaveVaccinationOrderRequest {
  const used = new Set(draft.rows.map((r) => r.packItemId));
  const alternatives = new Map(draft.rows.map((r) => [r.key, packAlternativeOf(r, draft, data)]));
  return {
    version: draftOrderOf(data)?.version ?? null,
    items: draft.rows.map((r) =>
      r.kind === 'PACK'
        ? { kind: 'PACK' as const, packItemId: r.packItemId as string, ...(r.note.trim() ? { note: r.note.trim() } : {}) }
        : {
            kind: 'SINGLE' as const,
            vaccineId: r.vaccineId,
            drugId: r.drugId,
            doseNo: r.doseNo,
            ...(alternatives.get(r.key) && r.singleReason.trim() ? { singleReason: r.singleReason.trim() } : {}),
            ...(r.note.trim() ? { note: r.note.trim() } : {}),
          },
    ),
    skipped: Object.entries(draft.skipped)
      .filter(([packItemId]) => !used.has(packItemId))
      .map(([packItemId, reason]) => ({ packItemId, reason: reason.trim() })),
  };
}

/** Chữ ký nội dung để biết có thay đổi chưa lưu. */
export function draftSignature(draft: Draft): string {
  return JSON.stringify([
    draft.rows.map((r) => [r.kind, r.packItemId, r.vaccineId, r.drugId, r.doseNo, r.note.trim(), r.singleReason.trim()]),
    Object.entries(draft.skipped)
      .map(([k, v]) => [k, v.trim()])
      .sort(),
  ]);
}

/** Code 128 (tập B) chỉ mã hoá ASCII in được: số phiếu mặc định "CĐT-000087" mã vạch thành "CDT-000087"; khuôn số phiếu lạ không mã hoá được thì bỏ mã vạch. */
export function orderBarcodeValue(orderNo: string): string | null {
  const ascii = stripDiacritics(orderNo).toUpperCase();
  return /^[\x20-\x7E]+$/.test(ascii) ? ascii : null;
}
