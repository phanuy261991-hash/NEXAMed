import type {
  CreateVaccinePackRequest,
  DoseAgeBound,
  PatientGender,
  VaccineInterval,
  VaccinePackCatalogVaccine,
  VaccinePackDetail,
  VaccinePackPricingMode,
  VaccinePackProduct,
  VaccinePackStatus,
  VaccinePackTemplate,
} from '@nexamed/shared';

/**
 * Mô hình thuần của tab "Tư vấn gói mới" ở màn "Bán gói tiêm" (docs/DECISIONS.md #341 lát 3b mục 5a, mockup H). Giá gói và ngày dự kiến tính NGAY trên trình duyệt để người bán
 * thấy tức thì; máy chủ tính lại chính thức khi lưu (`VaccinePackSaleService.compute`) và khi thu. Web chỉ import KIỂU từ `@nexamed/shared`, nên các quy tắc dưới đây khai song
 * song với `packages/core/src/vaccine/vaccine-pack.ts` (isVaccinePackCustomized, resolveVaccinePackPricing, computeVaccinePackPrice, planVaccinePackDates) và PHẢI giữ khớp.
 */
export const VACCINE_PACK_STATUS_LABELS: Record<VaccinePackStatus, string> = {
  DRAFT: 'Nháp',
  PENDING_PAYMENT: 'Chờ thu',
  PAID: 'Đã thanh toán',
  CANCELLED: 'Đã huỷ',
  REFUNDED: 'Đã hoàn tiền',
};
export const VACCINE_PACK_STATUS_TONES: Record<VaccinePackStatus, 'neutral' | 'warning' | 'success' | 'danger' | 'info'> = {
  DRAFT: 'neutral',
  PENDING_PAYMENT: 'warning',
  PAID: 'success',
  CANCELLED: 'danger',
  REFUNDED: 'info',
};
/** Khớp `MAX_VACCINE_PACK_ITEMS` và `VACCINE_PACK_AUTO_CANCEL_DAYS_DEFAULT` ở `packages/shared`. */
export const MAX_SALE_ITEMS = 40;
export const AUTO_CANCEL_DAYS = 7;

export type BuyerMode = 'PATIENT' | 'NEW';

export interface SaleBuyerPatient {
  id: string;
  fullName: string;
  patientCode: string;
  dob: string;
  gender: PatientGender;
}

export interface NewBuyerFields {
  fullName: string;
  dob: string;
  gender: PatientGender | '';
  guardianName: string;
  phone: string;
}

/**
 * Một dòng mũi. `fromTemplate` = dòng lấy từ gói mẫu (bỏ chọn thì hiện gạch ngang "Bỏ khỏi gói riêng"); dòng thêm ngoài mẫu bỏ là xoá hẳn.
 * `drugId = ''` = chưa chọn sản phẩm (chỉ lưu nháp được).
 */
export interface SaleRow {
  key: string;
  vaccineId: string;
  doseNo: number | null;
  drugId: string;
  selected: boolean;
  fromTemplate: boolean;
}

export interface SaleForm {
  buyerMode: BuyerMode;
  patient: SaleBuyerPatient | null;
  newBuyer: NewBuyerFields;
  templateId: string;
  extraDiscountPercent: string;
  rows: SaleRow[];
}

let rowSeq = 0;
const nextKey = () => `sale-row-${++rowSeq}`;

export function emptyNewBuyer(): NewBuyerFields {
  return { fullName: '', dob: '', gender: '', guardianName: '', phone: '' };
}

export function emptySaleForm(): SaleForm {
  return { buyerMode: 'PATIENT', patient: null, newBuyer: emptyNewBuyer(), templateId: '', extraDiscountPercent: '0', rows: [] };
}

export function rowsFromTemplate(template: VaccinePackTemplate): SaleRow[] {
  return template.items.map((i) => ({ key: nextKey(), vaccineId: i.vaccineId, doseNo: i.doseNo, drugId: i.defaultProduct?.drugId ?? '', selected: true, fromTemplate: true }));
}

export function emptyExtraRow(): SaleRow {
  return { key: nextKey(), vaccineId: '', doseNo: null, drugId: '', selected: true, fromTemplate: false };
}

const doseKey = (vaccineId: string, doseNo: number | null) => `${vaccineId}#${doseNo ?? ''}`;

/**
 * Mở lại một gói đã lưu: dòng của gói theo thứ tự đã lưu; dòng của gói mẫu không còn trong gói hiện thành dòng bỏ chọn (gạch ngang) để "chọn lại" được.
 * `template` có thể thiếu (gói mẫu đã bị xoá khỏi danh sách) — khi đó chỉ dựng các dòng của gói.
 */
export function formFromDetail(detail: VaccinePackDetail, template: VaccinePackTemplate | undefined): SaleForm {
  const templateKeys = new Set((template?.items ?? []).map((i) => doseKey(i.vaccineId, i.doseNo)));
  const rows: SaleRow[] = detail.items.map((i) => ({
    key: nextKey(),
    vaccineId: i.vaccineId,
    doseNo: i.doseNo,
    drugId: i.drugId ?? '',
    selected: true,
    fromTemplate: template ? templateKeys.has(doseKey(i.vaccineId, i.doseNo)) : i.fromTemplate,
  }));
  const packKeys = new Set(detail.items.map((i) => doseKey(i.vaccineId, i.doseNo)));
  for (const t of template?.items ?? []) {
    if (!packKeys.has(doseKey(t.vaccineId, t.doseNo))) {
      rows.push({ key: nextKey(), vaccineId: t.vaccineId, doseNo: t.doseNo, drugId: t.defaultProduct?.drugId ?? '', selected: false, fromTemplate: true });
    }
  }
  const buyer = detail.buyer;
  return {
    buyerMode: buyer.patientId ? 'PATIENT' : 'NEW',
    patient: buyer.patientId ? { id: buyer.patientId, fullName: buyer.fullName, patientCode: buyer.patientCode ?? '', dob: buyer.dob, gender: buyer.gender } : null,
    newBuyer: buyer.patientId ? emptyNewBuyer() : { fullName: buyer.fullName, dob: buyer.dob, gender: buyer.gender, guardianName: buyer.guardianName ?? '', phone: buyer.phone ?? '' },
    templateId: detail.templateId,
    extraDiscountPercent: String(detail.extraDiscountPercent),
    rows,
  };
}

/** Các dòng thật sự đưa vào gói (đã chọn, đủ vắc-xin + mũi). */
export function packRows(form: SaleForm): SaleRow[] {
  return form.rows.filter((r) => r.selected && r.vaccineId !== '' && r.doseNo !== null);
}

/** Sản phẩm mặc định của gói mẫu theo (vắc-xin, mũi); `undefined` = mũi không có trong mẫu, `null` = "Chọn khi bán". */
function templateDefaults(template: VaccinePackTemplate | undefined): Map<string, string | null> {
  return new Map((template?.items ?? []).map((i) => [doseKey(i.vaccineId, i.doseNo), i.defaultProduct?.drugId ?? null]));
}

/** Dòng khác gói mẫu (tô vàng): bỏ dòng mẫu, thêm ngoài mẫu, hoặc đổi sản phẩm ở dòng mẫu đã cố định sản phẩm. */
export function rowDiffersFromTemplate(row: SaleRow, template: VaccinePackTemplate | undefined): boolean {
  if (!row.selected) return row.fromTemplate;
  const defaults = templateDefaults(template);
  const key = doseKey(row.vaccineId, row.doseNo);
  if (!defaults.has(key)) return true;
  const fixed = defaults.get(key) ?? null;
  return fixed !== null && row.drugId !== fixed;
}

/** Đổi sản phẩm ở dòng mẫu đã cố định sản phẩm → nhãn "(đổi từ mẫu)". */
export function rowProductChanged(row: SaleRow, template: VaccinePackTemplate | undefined): boolean {
  if (!row.selected || !row.fromTemplate) return false;
  const fixed = templateDefaults(template).get(doseKey(row.vaccineId, row.doseNo)) ?? null;
  return fixed !== null && row.drugId !== fixed;
}

/** Cùng quy tắc `isVaccinePackCustomized` (core): thêm/bỏ mũi hoặc đổi sản phẩm đã cố định ở mẫu. */
export function isSaleCustomized(form: SaleForm, template: VaccinePackTemplate | undefined): boolean {
  const rows = packRows(form);
  if (!template || template.items.length !== rows.length) return true;
  return rows.some((r) => rowDiffersFromTemplate(r, template));
}

export function findProduct(vaccine: VaccinePackCatalogVaccine | undefined, drugId: string): VaccinePackProduct | undefined {
  return drugId === '' ? undefined : vaccine?.products.find((p) => p.drugId === drugId);
}

/** Đơn giá của dòng: giá sản phẩm đã chọn; chưa chọn sản phẩm → `null` (máy chủ cũng tính như chưa có giá). */
export function rowUnitPrice(row: SaleRow, vaccine: VaccinePackCatalogVaccine | undefined): number | null {
  return findProduct(vaccine, row.drugId)?.unitPrice ?? null;
}

/** Giá thấp nhất trong các sản phẩm đang dùng có giá — gợi ý "từ …" ở dòng chưa chọn sản phẩm. */
export function lowestPrice(vaccine: VaccinePackCatalogVaccine | undefined): number | null {
  const prices = (vaccine?.products ?? []).filter((p) => p.isActive && p.unitPrice !== null).map((p) => p.unitPrice as number);
  return prices.length === 0 ? null : Math.min(...prices);
}

export interface SalePrice {
  pricingMode: VaccinePackPricingMode;
  discountPercent: number;
  subtotal: number;
  basePrice: number;
  /** Tiền chiết khấu của mẫu (tổng − giá gói trước hạ thêm); giá cố định thì là chênh lệch so với tổng (có thể âm). */
  templateDiscountAmount: number;
  extraPercent: number;
  extraDiscountAmount: number;
  total: number;
  /** Số mũi chưa có giá (chưa chọn sản phẩm / sản phẩm chưa có giá) → giá đang tạm tính, chưa chốt được. */
  unpricedCount: number;
  isCustomized: boolean;
}

/** Số nguyên không âm từ chuỗi nhập; rỗng/không hợp lệ → `null`. */
export function parseWhole(text: string): number | null {
  const t = text.trim();
  return /^\d+$/.test(t) ? Number(t) : null;
}

/** Làm tròn half-up của a/b (a, b ≥ 0) — cùng `roundHalfUpDiv` ở máy chủ. */
const roundHalfUpDiv = (a: number, b: number) => Math.floor((a * 2 + b) / (b * 2));

/** Giá gói — cùng `resolveVaccinePackPricing` + `computeVaccinePackPrice` (core): gói khác mẫu luôn "tổng trừ chiết khấu %" của mẫu; hạ thêm làm tròn half-up. */
export function computeSalePrice(form: SaleForm, template: VaccinePackTemplate | undefined, vaccineById: ReadonlyMap<string, VaccinePackCatalogVaccine>): SalePrice {
  const isCustomized = isSaleCustomized(form, template);
  const fixed = !isCustomized && template?.pricingMode === 'FIXED';
  const discountPercent = fixed ? 0 : Math.min(100, Math.max(0, template?.discountPercent ?? 0));
  let subtotal = 0;
  let unpricedCount = 0;
  for (const row of packRows(form)) {
    const price = rowUnitPrice(row, vaccineById.get(row.vaccineId));
    if (price === null) unpricedCount += 1;
    else subtotal += price;
  }
  const basePrice = fixed ? (template?.fixedPrice ?? 0) : Math.max(0, roundHalfUpDiv(subtotal * (100 - discountPercent), 100));
  const extraPercent = Math.min(100, parseWhole(form.extraDiscountPercent) ?? 0);
  const extraDiscountAmount = Math.min(basePrice, Math.floor((basePrice * extraPercent + 50) / 100));
  return {
    pricingMode: fixed ? 'FIXED' : 'SUM_MINUS_DISCOUNT',
    discountPercent,
    subtotal,
    basePrice,
    templateDiscountAmount: subtotal - basePrice,
    extraPercent,
    extraDiscountAmount,
    total: basePrice - extraDiscountAmount,
    unpricedCount,
    isCustomized,
  };
}

// ------------------------------------------------------------------------------- ngày dự kiến

function parseYmd(date: string): [number, number, number] {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return [y, m, d];
}

/** Cộng tuổi vào ngày YYYY-MM-DD theo lịch (tháng/năm kẹp cuối tháng) — cùng `addAge` của core. */
export function addAgeToDate(date: string, bound: DoseAgeBound): string {
  const [y, m, d] = parseYmd(date);
  if (bound.unit === 'DAY') return new Date(Date.UTC(y, m - 1, d + bound.value)).toISOString().slice(0, 10);
  const months = bound.unit === 'MONTH' ? bound.value : bound.value * 12;
  const total = y * 12 + (m - 1) + months;
  const ty = Math.floor(total / 12);
  const tm = total % 12;
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return `${String(ty).padStart(4, '0')}-${String(tm + 1).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

function addInterval(date: string, interval: VaccineInterval): string {
  if (interval.unit === 'WEEK') return addAgeToDate(date, { value: interval.value * 7, unit: 'DAY' });
  return addAgeToDate(date, { value: interval.value, unit: interval.unit });
}

const maxDate = (a: string, b: string) => (a >= b ? a : b);

/**
 * Ngày dự kiến theo khoá dòng — cùng `planVaccinePackDates` (core, chưa có ngày chỉnh tay): mũi đầu mỗi vắc-xin = muộn nhất (ngày sinh + tuổi tối thiểu, hôm nay); mũi sau
 * cộng thêm khoảng cách tối thiểu tính từ mũi trước TRONG GÓI.
 */
export function planSaleDates(dob: string, today: string, rows: readonly SaleRow[], vaccineById: ReadonlyMap<string, VaccinePackCatalogVaccine>): Map<string, string> {
  const result = new Map<string, string>();
  const byVaccine = new Map<string, SaleRow[]>();
  for (const row of rows) byVaccine.set(row.vaccineId, [...(byVaccine.get(row.vaccineId) ?? []), row]);
  for (const [vaccineId, doses] of byVaccine) {
    const schedule = vaccineById.get(vaccineId)?.doses ?? [];
    let previous: string | null = null;
    for (const row of [...doses].sort((a, b) => (a.doseNo ?? 0) - (b.doseNo ?? 0))) {
      const dose = schedule.find((d) => d.doseNo === row.doseNo);
      let date = today;
      if (dose) date = maxDate(date, addAgeToDate(dob, dose.minAge));
      if (previous && dose?.minInterval) date = maxDate(date, addInterval(previous, dose.minInterval));
      result.set(row.key, date);
      previous = date;
    }
  }
  return result;
}

/** Gói mẫu hợp tuổi người mua: từ tuổi ≤ tuổi hiện tại < "đến tuổi" + 1 đơn vị ("0 – 11 tháng" gồm cả bé 11 tháng 20 ngày). */
export function templateFitsAge(template: Pick<VaccinePackTemplate, 'fromAge' | 'toAge'>, dob: string, today: string): boolean {
  if (today < addAgeToDate(dob, template.fromAge)) return false;
  return template.toAge === null || today < addAgeToDate(dob, { value: template.toAge.value + 1, unit: template.toAge.unit });
}

/** Ngày tự huỷ hiển thị: lần lưu nháp cuối / lúc chốt + số ngày cấu hình (theo ngày Việt Nam). */
export function addDaysVn(iso: string, days: number): string {
  const vn = new Date(new Date(iso).getTime() + 7 * 3_600_000);
  return new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate() + days)).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------------- kiểm + gửi

export type SaleField = 'patient' | 'fullName' | 'dob' | 'gender' | 'guardianName' | 'phone' | 'template' | 'extraDiscount' | 'items';
export interface SaleIssue {
  field: SaleField;
  /** Số thứ tự dòng (từ 1, theo bảng) khi lỗi thuộc một dòng. */
  row?: number;
  message: string;
}

/** Kiểm ở trình duyệt. `confirm` = "Chốt gói": bắt buộc chọn sản phẩm có giá cho mọi mũi. */
export function validateSale(
  form: SaleForm,
  ctx: { confirm: boolean; template: VaccinePackTemplate | undefined; vaccineById: ReadonlyMap<string, VaccinePackCatalogVaccine>; today: string },
): SaleIssue[] {
  const issues: SaleIssue[] = [];
  const add = (field: SaleField, message: string, row?: number) => issues.push({ field, message, row });
  if (form.buyerMode === 'PATIENT') {
    if (!form.patient) add('patient', 'Chọn bệnh nhân.');
  } else {
    const b = form.newBuyer;
    if (b.fullName.trim() === '') add('fullName', 'Nhập họ tên.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.dob)) add('dob', 'Nhập ngày sinh.');
    else if (b.dob > ctx.today) add('dob', 'Ngày sinh không được sau hôm nay.');
    if (b.gender === '') add('gender', 'Chọn giới tính.');
    if (b.guardianName.trim() === '') add('guardianName', 'Nhập người giám hộ.');
    const phone = b.phone.trim();
    if (phone.length < 8 || phone.length > 15) add('phone', 'Số điện thoại từ 8 đến 15 số.');
  }
  if (!ctx.template) add('template', 'Chọn gói mẫu.');
  const extra = parseWhole(form.extraDiscountPercent);
  const maxExtra = ctx.template?.maxExtraDiscountPercent ?? 0;
  if (extra === null || extra > maxExtra) add('extraDiscount', `Hạ thêm từ 0 đến ${maxExtra}%.`);

  const rows = packRows(form);
  if (rows.length === 0) add('items', 'Gói cần ít nhất một mũi.');
  if (rows.length > MAX_SALE_ITEMS) add('items', `Tối đa ${MAX_SALE_ITEMS} mũi cho một gói.`);
  const seen = new Set<string>();
  form.rows.forEach((row, index) => {
    if (!row.selected) return;
    const line = index + 1;
    const vaccine = ctx.vaccineById.get(row.vaccineId);
    if (row.vaccineId === '') return add('items', 'Chọn vắc-xin.', line);
    if (row.doseNo === null) return add('items', 'Chọn mũi.', line);
    const key = doseKey(row.vaccineId, row.doseNo);
    if (seen.has(key)) add('items', 'Mũi này đã có ở dòng khác.', line);
    seen.add(key);
    if (!ctx.confirm) return;
    const product = findProduct(vaccine, row.drugId);
    if (!product) add('items', 'Chọn sản phẩm trước khi chốt gói.', line);
    else if (!product.isActive) add('items', 'Sản phẩm đã ngừng dùng, chọn sản phẩm khác.', line);
    else if (product.unitPrice === null) add('items', 'Sản phẩm chưa có giá bán.', line);
  });
  return issues;
}

/** Yêu cầu gửi máy chủ — chỉ gọi khi `validateSale` rỗng. */
export function buildSaleRequest(form: SaleForm, confirm: boolean): CreateVaccinePackRequest {
  const b = form.newBuyer;
  return {
    templateId: form.templateId,
    buyer:
      form.buyerMode === 'PATIENT' && form.patient
        ? { kind: 'PATIENT', patientId: form.patient.id }
        : { kind: 'NEW', fullName: b.fullName.trim(), dob: b.dob, gender: b.gender as PatientGender, guardianName: b.guardianName.trim(), phone: b.phone.trim() },
    extraDiscountPercent: parseWhole(form.extraDiscountPercent) ?? 0,
    items: packRows(form).map((r) => ({ vaccineId: r.vaccineId, doseNo: r.doseNo as number, drugId: r.drugId === '' ? null : r.drugId, manualPlannedDate: null })),
    confirm,
  };
}

/** Ảnh chụp các ô có nghĩa của form — so với bản đã lưu/bản trống để biết còn thay đổi chưa lưu. */
export function saleFormSnapshot(form: SaleForm): string {
  return JSON.stringify({
    buyerMode: form.buyerMode,
    patientId: form.buyerMode === 'PATIENT' ? (form.patient?.id ?? null) : null,
    newBuyer: form.buyerMode === 'NEW' ? { ...form.newBuyer, fullName: form.newBuyer.fullName.trim(), guardianName: form.newBuyer.guardianName.trim(), phone: form.newBuyer.phone.trim() } : null,
    templateId: form.templateId,
    extra: parseWhole(form.extraDiscountPercent),
    rows: packRows(form).map((r) => [r.vaccineId, r.doseNo, r.drugId]),
  });
}
