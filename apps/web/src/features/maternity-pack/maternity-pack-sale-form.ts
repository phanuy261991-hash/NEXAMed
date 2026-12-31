import type { CreateMaternityPackRequest, MaternityPackBuyer, MaternityPackDetail, MaternityPackItemKind, MaternityPackPricingMode, MaternityPackTemplate, MaternityService, PatientGender } from '@nexamed/shared';
import { makeDraftId } from '../../shared/make-draft-id';

/**
 * Mô hình thuần của tab "Tư vấn gói mới" (docs/DECISIONS.md #369). Giá tính ngay trên trình duyệt để người bán thấy tức thì, máy chủ tính lại khi lưu. Web không import giá trị từ
 * `packages/core` nên phép tính ở đây khai song song với `packages/core/src/maternity-pack/maternity-pack.ts`; `maternity-pack.spec.ts` hai bên kiểm cùng bộ số của mockup đã duyệt.
 */
export const PACK_LIMITS = { items: 60, quantity: 50, weekMax: 42 } as const;

export interface PackPatient {
  id: string;
  fullName: string;
  patientCode: string;
  dob: string;
  gender: PatientGender;
}
export interface PackRow {
  key: string;
  kind: MaternityPackItemKind;
  ref: string;
  name: string;
  listPrice: number | null;
  fromWeek: string;
  toWeek: string;
  postpartum: boolean;
  quantity: string;
  selected: boolean;
  /** Số lượt của gói mẫu; `null` = dòng thêm ngoài mẫu (chọn dịch vụ và tuần tại chỗ, bỏ là xoá hẳn). */
  templateQuantity: number | null;
}
export interface SaleForm {
  patient: PackPatient | null;
  templateId: string;
  rows: PackRow[];
  extraDiscountPercent: string;
}

export const emptySaleForm = (patient: PackPatient | null = null): SaleForm => ({ patient, templateId: '', rows: [], extraDiscountPercent: '0' });
export const toPackPatient = (p: MaternityPackBuyer): PackPatient => ({ id: p.patientId, fullName: p.fullName, patientCode: p.patientCode, dob: p.dob, gender: p.gender });
export const serviceValue = (s: { kind: MaternityPackItemKind; ref: string }): string => (s.ref === '' ? '' : `${s.kind}:${s.ref}`);

/** Số nguyên không âm; để trống hoặc gõ sai là `null`. */
export function parseCount(text: string): number | null {
  return /^\d{1,4}$/.test(text.trim()) ? Number(text) : null;
}

/** Số lượt gợi ý khi mua muộn: khoảng tuần đã qua thì 0, đang ở giữa thì chia theo số tuần còn lại, làm tròn lên. */
export function lateQuantity(item: { fromWeek: number | null; toWeek: number | null; postpartum: boolean; quantity: number }, gestDays: number | null): number {
  if (item.postpartum || gestDays === null || item.fromWeek === null || item.toWeek === null) return item.quantity;
  const week = Math.floor(gestDays / 7);
  if (week <= item.fromWeek) return item.quantity;
  if (week > item.toWeek) return 0;
  return Math.ceil((item.quantity * (item.toWeek - week + 1)) / (item.toWeek - item.fromWeek + 1));
}

const weekText = (week: number | null) => (week === null ? '' : String(week));

/** Dòng của gói mẫu; `gestDays` có thì bớt sẵn các lượt đã qua. */
export function rowsFromTemplate(template: MaternityPackTemplate, gestDays: number | null): PackRow[] {
  return template.items.flatMap((i) => {
    if (i.ref === null) return [];
    const quantity = lateQuantity(i, gestDays);
    return [{ key: makeDraftId(), kind: i.kind, ref: i.ref, name: i.service?.name ?? i.label, listPrice: i.service?.listPrice ?? null, fromWeek: weekText(i.fromWeek), toWeek: weekText(i.toWeek), postpartum: i.postpartum, quantity: String(quantity || i.quantity), selected: quantity > 0, templateQuantity: i.quantity }];
  });
}
export const emptyRow = (): PackRow => ({ key: makeDraftId(), kind: 'TECHNICAL_SERVICE', ref: '', name: '', listPrice: null, fromWeek: '6', toWeek: '40', postpartum: false, quantity: '1', selected: true, templateQuantity: null });

/** Có dòng nào bị bớt vì mua muộn: để hiện câu nhắc "Tích lại nếu vẫn cần". */
export const isReducedByAge = (template: MaternityPackTemplate | undefined, gestDays: number | null): boolean => !!template?.items.some((i) => lateQuantity(i, gestDays) < i.quantity);

const rowKey = (r: { kind: string; ref: string; fromWeek: string; toWeek: string; postpartum: boolean }) => `${r.kind}:${r.ref}#${r.postpartum ? 'P' : `${r.fromWeek}-${r.toWeek}`}`;

export function formFromDetail(pack: MaternityPackDetail, template: MaternityPackTemplate | undefined, services: readonly MaternityService[]): SaleForm {
  const saved = new Map(pack.items.map((i) => [rowKey({ ...i, fromWeek: weekText(i.fromWeek), toWeek: weekText(i.toWeek) }), i]));
  const rows = template ? rowsFromTemplate(template, null).map((r) => ({ ...r, selected: false })) : [];
  for (const row of rows) {
    const item = saved.get(rowKey(row));
    if (!item) continue;
    row.selected = true;
    row.quantity = String(item.quantity);
    saved.delete(rowKey(row));
  }
  for (const i of saved.values()) {
    const service = services.find((s) => s.kind === i.kind && s.ref === i.ref);
    rows.push({ key: i.id, kind: i.kind, ref: i.ref, name: i.name, listPrice: service ? service.listPrice : i.listPrice, fromWeek: weekText(i.fromWeek), toWeek: weekText(i.toWeek), postpartum: i.postpartum, quantity: String(i.quantity), selected: true, templateQuantity: null });
  }
  return { patient: toPackPatient(pack.buyer), templateId: pack.templateId, rows, extraDiscountPercent: String(pack.extraDiscountPercent) };
}

export const saleSnapshot = (form: SaleForm): string => JSON.stringify([form.patient?.id ?? '', form.templateId, form.extraDiscountPercent, form.rows.map((r) => [rowKey(r), r.selected ? r.quantity : 0])]);

const roundDiv = (value: number, divisor: number) => Math.floor((value * 2 + divisor) / (divisor * 2));
export interface PackPricing {
  pricingMode: MaternityPackPricingMode;
  discountPercent: number;
  fixedPrice: number | null;
}
export interface PackPrice {
  subtotal: number;
  basePrice: number;
  /** Mức giảm theo mẫu; 0 khi giá cố định. */
  discountPercent: number;
  fixed: boolean;
  extraPercent: number;
  extraDiscountAmount: number;
  total: number;
  unpricedCount: number;
}
/** Gói đã sửa khác mẫu giá cố định thì cộng giá lẻ, vì số cố định chỉ đúng với danh sách của mẫu. */
export function computePackPrice(pricing: PackPricing, customized: boolean, extraPercent: number, items: readonly { quantity: number; listPrice: number | null }[]): PackPrice {
  const fixed = pricing.pricingMode === 'FIXED' && !customized;
  const discountPercent = pricing.pricingMode === 'FIXED' ? 0 : pricing.discountPercent;
  const subtotal = items.reduce((sum, i) => sum + i.quantity * (i.listPrice ?? 0), 0);
  const basePrice = fixed ? (pricing.fixedPrice ?? 0) : roundDiv(subtotal * (100 - discountPercent), 100);
  const extraDiscountAmount = Math.min(basePrice, roundDiv(basePrice * Math.min(100, Math.max(0, extraPercent)), 100));
  return { subtotal, basePrice, discountPercent, fixed, extraPercent, extraDiscountAmount, total: basePrice - extraDiscountAmount, unpricedCount: items.filter((i) => i.listPrice === null).length };
}

export const isCustomized = (rows: readonly PackRow[]): boolean => rows.some((r) => (r.templateQuantity === null ? r.selected : !r.selected || parseCount(r.quantity) !== r.templateQuantity));
export const selectedRows = (rows: readonly PackRow[]): PackRow[] => rows.filter((r) => r.selected);
export const priceOfForm = (form: SaleForm, template: MaternityPackTemplate): PackPrice =>
  computePackPrice(template, isCustomized(form.rows), parseCount(form.extraDiscountPercent) ?? 0, selectedRows(form.rows).map((r) => ({ quantity: parseCount(r.quantity) ?? 0, listPrice: r.listPrice })));

/** Lỗi của một dòng (dùng chung cho màn bán và gói mẫu). */
export function rowIssue(row: Pick<PackRow, 'ref' | 'fromWeek' | 'toWeek' | 'postpartum' | 'quantity' | 'listPrice' | 'kind'>, others: readonly Pick<PackRow, 'ref' | 'kind' | 'fromWeek' | 'postpartum'>[], opts: { needRef: boolean; needPrice: boolean }): string | null {
  if (opts.needRef && row.ref === '') return 'Chọn dịch vụ.';
  if (!row.postpartum) {
    const from = parseCount(row.fromWeek);
    const to = parseCount(row.toWeek);
    if (from === null || to === null) return 'Nhập từ tuần và đến tuần.';
    if (from > PACK_LIMITS.weekMax || to > PACK_LIMITS.weekMax) return `Tuần thai không quá ${PACK_LIMITS.weekMax}.`;
    if (to < from) return 'Đến tuần không được nhỏ hơn từ tuần.';
  }
  const quantity = parseCount(row.quantity);
  if (quantity === null || quantity < 1 || quantity > PACK_LIMITS.quantity) return `Số lượt từ 1 đến ${PACK_LIMITS.quantity}.`;
  if (row.ref !== '' && others.some((o) => o.kind === row.kind && o.ref === row.ref && o.postpartum === row.postpartum && (row.postpartum || o.fromWeek === row.fromWeek))) return 'Dịch vụ này đã có trong gói ở cùng khoảng tuần.';
  return opts.needPrice && row.listPrice === null ? 'Dịch vụ chưa có giá.' : null;
}

export interface SaleIssues {
  patient?: string;
  template?: string;
  items?: string;
  extra?: string;
  rows: Record<string, string>;
}
export function validateSale(form: SaleForm, template: MaternityPackTemplate | undefined, opts: { confirm: boolean; hasEpisode: boolean }): SaleIssues {
  const picked = selectedRows(form.rows);
  const issues: SaleIssues = { rows: {} };
  if (!form.patient) issues.patient = 'Chọn bệnh nhân.';
  else if (opts.confirm && !opts.hasEpisode) issues.patient = 'Mở hồ sơ thai kỳ trước khi chốt gói.';
  if (!template) issues.template = 'Chọn gói mẫu.';
  else if (picked.length === 0) issues.items = 'Gói cần ít nhất một dịch vụ.';
  const extra = parseCount(form.extraDiscountPercent);
  if (template && (extra === null || extra > template.maxExtraDiscountPercent)) issues.extra = `Giảm thêm từ 0 đến ${template.maxExtraDiscountPercent}%.`;
  for (const row of picked) {
    const issue = rowIssue(row, picked.filter((r) => r !== row), { needRef: true, needPrice: opts.confirm });
    if (issue) issues.rows[row.key] = issue;
  }
  return issues;
}
export const hasIssues = (i: SaleIssues): boolean => !!(i.patient ?? i.template ?? i.items ?? i.extra) || Object.keys(i.rows).length > 0;

export function toItemInput(row: Pick<PackRow, 'fromWeek' | 'toWeek' | 'postpartum' | 'quantity'>) {
  return { fromWeek: row.postpartum ? null : parseCount(row.fromWeek), toWeek: row.postpartum ? null : parseCount(row.toWeek), postpartum: row.postpartum, quantity: parseCount(row.quantity) ?? 0 };
}
/** Chỉ gọi khi `validateSale` không còn lỗi. */
export function toSaleRequest(form: SaleForm, confirm: boolean): CreateMaternityPackRequest {
  return { patientId: form.patient!.id, templateId: form.templateId, extraDiscountPercent: parseCount(form.extraDiscountPercent) ?? 0, items: selectedRows(form.rows).map((r) => ({ kind: r.kind, ref: r.ref, ...toItemInput(r) })), confirm };
}
