import type { CreateVaccinePackTemplateRequest, DoseAgeBound, VaccinePackCatalogVaccine, VaccinePackPricingMode, VaccinePackProduct, VaccinePackTemplate } from '@nexamed/shared';
import { percentOff } from '../../shared/format/currency';
import type { ProductNameLookup } from './useProductNameLookup';
import { ageDays, type AgeUnit } from './vaccine-schedule';

/**
 * Mô hình thuần của form "Gói tiêm mẫu" (docs/DECISIONS.md #341 lát 3a, mockup màn G): hàng nhập ↔ yêu cầu gửi máy chủ, kiểm trước để báo lỗi tiếng Việt đúng chỗ,
 * tính tổng/giá gói xem trước. Máy chủ kiểm lại bằng Zod (`createVaccinePackTemplateRequestSchema`) và tính giá chính thức — web chỉ import KIỂU từ `@nexamed/shared`
 * nên các quy tắc dưới đây khai song song và PHẢI giữ khớp.
 */
export const VACCINE_PACK_NAME_MAX = 200;
export const MAX_VACCINE_PACK_ITEMS = 40;

export const VACCINE_PACK_PRICING_MODE_OPTIONS: ReadonlyArray<{ value: VaccinePackPricingMode; label: string }> = [
  { value: 'SUM_MINUS_DISCOUNT', label: 'Tổng các mũi trừ chiết khấu' },
  { value: 'FIXED', label: 'Giá cố định' },
];

/** Một mũi trong gói; `doseNo`/`defaultDrugId` là chuỗi để ô chọn để trống được. `defaultDrugId = ''` = "Chọn khi bán". */
export interface PackItemRow {
  key: string;
  vaccineId: string;
  doseNo: string;
  defaultDrugId: string;
}

export interface PackForm {
  name: string;
  fromAgeValue: string;
  fromAgeUnit: AgeUnit;
  toAgeValue: string;
  toAgeUnit: AgeUnit;
  pricingMode: VaccinePackPricingMode;
  discountPercent: string;
  fixedPrice: number | undefined;
  maxExtraDiscountPercent: string;
  validityMonths: string;
  isActive: boolean;
  items: PackItemRow[];
}

let rowSeq = 0;
const nextKey = () => `pack-row-${++rowSeq}`;

export function emptyPackItemRow(): PackItemRow {
  return { key: nextKey(), vaccineId: '', doseNo: '', defaultDrugId: '' };
}

export function emptyPackForm(): PackForm {
  return {
    name: '',
    fromAgeValue: '',
    fromAgeUnit: 'MONTH',
    toAgeValue: '',
    toAgeUnit: 'MONTH',
    pricingMode: 'SUM_MINUS_DISCOUNT',
    discountPercent: '0',
    fixedPrice: undefined,
    maxExtraDiscountPercent: '0',
    validityMonths: '12',
    isActive: true,
    items: [emptyPackItemRow()],
  };
}

export function formFromTemplate(t: VaccinePackTemplate): PackForm {
  return {
    name: t.name,
    fromAgeValue: String(t.fromAge.value),
    fromAgeUnit: t.fromAge.unit,
    toAgeValue: t.toAge ? String(t.toAge.value) : '',
    toAgeUnit: t.toAge?.unit ?? t.fromAge.unit,
    pricingMode: t.pricingMode,
    discountPercent: String(t.discountPercent),
    fixedPrice: t.fixedPrice ?? undefined,
    maxExtraDiscountPercent: String(t.maxExtraDiscountPercent),
    validityMonths: String(t.validityMonths),
    isActive: t.isActive,
    items: t.items.map((i) => ({ key: nextKey(), vaccineId: i.vaccineId, doseNo: String(i.doseNo), defaultDrugId: i.defaultProduct?.drugId ?? '' })),
  };
}

function parseWhole(text: string): number | null {
  const t = text.trim();
  return /^\d+$/.test(t) ? Number(t) : null;
}

export type PackField = 'name' | 'fromAge' | 'toAge' | 'discountPercent' | 'fixedPrice' | 'maxExtraDiscountPercent' | 'validityMonths' | 'items';
export interface PackIssue {
  field: PackField;
  /** Số thứ tự dòng mũi (từ 1) khi lỗi thuộc một dòng. */
  row?: number;
  message: string;
}

/** Kiểm form ở trình duyệt (rỗng = hợp lệ). */
export function validatePackForm(form: PackForm): PackIssue[] {
  const issues: PackIssue[] = [];
  const add = (field: PackField, message: string, row?: number) => issues.push({ field, message, row });
  if (form.name.trim() === '') add('name', 'Nhập tên gói.');
  else if (form.name.trim().length > VACCINE_PACK_NAME_MAX) add('name', 'Tên gói tối đa 200 ký tự.');
  const from = parseWhole(form.fromAgeValue);
  if (from === null || from > 1200) add('fromAge', 'Nhập "Từ tuổi" (số nguyên từ 0).');
  if (form.toAgeValue.trim() !== '') {
    const to = parseWhole(form.toAgeValue);
    if (to === null || to > 1200) add('toAge', '"Đến tuổi" phải là số nguyên từ 0.');
    else if (from !== null && ageDays({ value: to, unit: form.toAgeUnit }) < ageDays({ value: from, unit: form.fromAgeUnit })) add('toAge', 'Tuổi “đến” không được nhỏ hơn tuổi “từ”.');
  }
  const percentOk = (text: string) => {
    const n = parseWhole(text);
    return n !== null && n <= 100;
  };
  if (form.pricingMode === 'SUM_MINUS_DISCOUNT' && !percentOk(form.discountPercent)) add('discountPercent', 'Chiết khấu là số nguyên từ 0 đến 100.');
  if (form.pricingMode === 'FIXED' && form.fixedPrice === undefined) add('fixedPrice', 'Nhập giá gói.');
  if (!percentOk(form.maxExtraDiscountPercent)) add('maxExtraDiscountPercent', 'Mức hạ thêm là số nguyên từ 0 đến 100.');
  const months = parseWhole(form.validityMonths);
  if (months === null || months < 1 || months > 120) add('validityMonths', 'Hạn dùng từ 1 đến 120 tháng.');
  if (form.items.length === 0) add('items', 'Gói cần ít nhất một mũi.');
  if (form.items.length > MAX_VACCINE_PACK_ITEMS) add('items', `Tối đa ${MAX_VACCINE_PACK_ITEMS} mũi cho một gói.`);
  const seen = new Set<string>();
  form.items.forEach((item, index) => {
    const row = index + 1;
    if (item.vaccineId === '') add('items', 'Chọn vắc-xin.', row);
    else if (item.doseNo === '') add('items', 'Chọn mũi.', row);
    else {
      const key = `${item.vaccineId}#${item.doseNo}`;
      if (seen.has(key)) add('items', 'Mũi này đã có ở dòng khác.', row);
      seen.add(key);
    }
  });
  return issues;
}

/** Yêu cầu gửi máy chủ — chỉ gọi khi `validatePackForm` rỗng. */
export function buildPackRequest(form: PackForm): CreateVaccinePackTemplateRequest {
  const fixed = form.pricingMode === 'FIXED';
  return {
    name: form.name.trim(),
    fromAge: { value: parseWhole(form.fromAgeValue) ?? 0, unit: form.fromAgeUnit },
    toAge: form.toAgeValue.trim() === '' ? null : { value: parseWhole(form.toAgeValue) ?? 0, unit: form.toAgeUnit },
    pricingMode: form.pricingMode,
    discountPercent: fixed ? 0 : (parseWhole(form.discountPercent) ?? 0),
    fixedPrice: fixed ? (form.fixedPrice ?? 0) : null,
    maxExtraDiscountPercent: parseWhole(form.maxExtraDiscountPercent) ?? 0,
    validityMonths: parseWhole(form.validityMonths) ?? 12,
    isActive: form.isActive,
    items: form.items.map((i) => ({ vaccineId: i.vaccineId, doseNo: Number(i.doseNo), defaultDrugId: i.defaultDrugId === '' ? null : i.defaultDrugId })),
  };
}

/** Form đã khác bản đang lưu chưa (so trên yêu cầu sẽ gửi, nên khác biệt chỉ ở khoảng trắng/khoá hàng không tính). */
export function isPackFormDirty(form: PackForm, saved: VaccinePackTemplate | null): boolean {
  const base = saved ? formFromTemplate(saved) : emptyPackForm();
  const normalize = (f: PackForm) => JSON.stringify({ ...f, name: f.name.trim(), items: f.items.map(({ vaccineId, doseNo, defaultDrugId }) => ({ vaccineId, doseNo, defaultDrugId })) });
  return normalize(form) !== normalize(base);
}

/** Giá thấp nhất trong các sản phẩm đang dùng có giá — đơn giá "từ …" của dòng "Chọn khi bán" (cùng quy tắc máy chủ). */
export function lowestProductPrice(products: readonly VaccinePackProduct[]): number | null {
  const prices = products.filter((p) => p.isActive && p.unitPrice !== null).map((p) => p.unitPrice as number);
  return prices.length === 0 ? null : Math.min(...prices);
}

export interface PackRowPrice {
  unitPrice: number | null;
  priceIsFrom: boolean;
}

export function priceOfRow(row: PackItemRow, vaccine: VaccinePackCatalogVaccine | undefined): PackRowPrice {
  if (!vaccine) return { unitPrice: null, priceIsFrom: false };
  const product = row.defaultDrugId === '' ? undefined : vaccine.products.find((p) => p.drugId === row.defaultDrugId);
  if (product) return { unitPrice: product.unitPrice, priceIsFrom: false };
  return { unitPrice: lowestProductPrice(vaccine.products), priceIsFrom: true };
}

export interface PackSummary {
  retailTotal: number;
  /** `undefined` = chưa tính được (giá cố định chưa nhập). */
  packPrice: number | undefined;
  /** Có dòng "từ …" hoặc dòng chưa có giá → tạm tính. */
  isEstimate: boolean;
}

/** Tổng đơn giá và giá gói xem trước — cùng cách tính `computeServicePackagePrice` ở máy chủ (chiết khấu %). Dòng chưa chọn vắc-xin không tính. */
export function summarizePack(form: PackForm, vaccineById: ReadonlyMap<string, VaccinePackCatalogVaccine>): PackSummary {
  let retailTotal = 0;
  let isEstimate = false;
  for (const row of form.items) {
    if (row.vaccineId === '') continue;
    const price = priceOfRow(row, vaccineById.get(row.vaccineId));
    if (price.unitPrice === null || price.priceIsFrom) isEstimate = true;
    retailTotal += price.unitPrice ?? 0;
  }
  if (form.pricingMode === 'FIXED') return { retailTotal, packPrice: form.fixedPrice, isEstimate };
  const percent = Math.min(100, parseWhole(form.discountPercent) ?? 0);
  return { retailTotal, packPrice: percentOff(retailTotal, percent), isEstimate };
}

const AGE_WORD: Record<AgeUnit, string> = { DAY: 'ngày', MONTH: 'tháng', YEAR: 'tuổi' };

/** "0 – 11 tháng", "6 tháng – 2 tuổi", "từ 18 tuổi". */
export function formatAgeRange(from: DoseAgeBound, to: DoseAgeBound | null): string {
  if (to === null) return `từ ${from.value} ${AGE_WORD[from.unit]}`;
  if (from.unit === to.unit) return `${from.value} – ${to.value} ${AGE_WORD[to.unit]}`;
  return `${from.value} ${AGE_WORD[from.unit]} – ${to.value} ${AGE_WORD[to.unit]}`;
}

/** Nhãn sản phẩm "Tên · Hãng · Nước SX" (bỏ phần trống); hãng và nước lưu MÃ danh mục nên tra tên qua `names`. */
export function productLabel(p: Pick<VaccinePackProduct, 'name' | 'manufacturerCode' | 'countryOfOrigin'>, names: ProductNameLookup): string {
  return [p.name, p.manufacturerCode ? names.manufacturerName(p.manufacturerCode) : null, p.countryOfOrigin ? names.countryName(p.countryOfOrigin) : null].filter(Boolean).join(' · ');
}
