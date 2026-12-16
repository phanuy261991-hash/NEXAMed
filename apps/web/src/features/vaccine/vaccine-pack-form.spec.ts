import { describe, expect, it } from 'vitest';
import type { VaccinePackCatalogVaccine, VaccinePackTemplate } from '@nexamed/shared';
import { buildPackRequest, emptyPackForm, formatAgeRange, formFromTemplate, isPackFormDirty, priceOfRow, summarizePack, validatePackForm, type PackForm } from './vaccine-pack-form';

const VA = '00000000-0000-4000-8000-00000000000a';
const VB = '00000000-0000-4000-8000-00000000000b';
const D1 = '00000000-0000-4000-8000-0000000000d1';
const D2 = '00000000-0000-4000-8000-0000000000d2';
const D3 = '00000000-0000-4000-8000-0000000000d3';

const product = (drugId: string, unitPrice: number | null, isActive = true) => ({ drugId, name: `SP ${drugId.slice(-2)}`, manufacturerCode: null, countryOfOrigin: 'Bỉ', isActive, unitPrice });
const catalog: VaccinePackCatalogVaccine[] = [
  { id: VA, name: 'Sởi – Quai bị – Rubella', isActive: true, doses: [{ doseNo: 1, isBooster: false, minAge: { value: 12, unit: 'MONTH' }, minInterval: null, note: null }], products: [product(D1, 420_000)] },
  // Sản phẩm tắt rẻ hơn không được tính vào giá "từ".
  { id: VB, name: 'Viêm não Nhật Bản', isActive: true, doses: [{ doseNo: 1, isBooster: false, minAge: { value: 12, unit: 'MONTH' }, minInterval: null, note: null }], products: [product(D2, 1_000_000), product(D3, 900_000), product('00000000-0000-4000-8000-0000000000d4', 1, false)] },
];
const byId = new Map(catalog.map((v) => [v.id, v]));

const form = (over: Partial<PackForm> = {}): PackForm => ({
  ...emptyPackForm(),
  name: 'Gói trẻ 12 – 24 tháng',
  fromAgeValue: '12',
  toAgeValue: '24',
  discountPercent: '5',
  maxExtraDiscountPercent: '3',
  items: [
    { key: 'a', vaccineId: VA, doseNo: '1', defaultDrugId: D1 },
    { key: 'b', vaccineId: VB, doseNo: '1', defaultDrugId: '' },
  ],
  ...over,
});

describe('vaccine-pack-form', () => {
  it('giá dòng: sản phẩm mặc định lấy đúng giá; "Chọn khi bán" lấy giá thấp nhất của sản phẩm ĐANG dùng và đánh dấu "từ"', () => {
    expect(priceOfRow({ key: 'a', vaccineId: VA, doseNo: '1', defaultDrugId: D1 }, byId.get(VA))).toEqual({ unitPrice: 420_000, priceIsFrom: false });
    expect(priceOfRow({ key: 'b', vaccineId: VB, doseNo: '1', defaultDrugId: '' }, byId.get(VB))).toEqual({ unitPrice: 900_000, priceIsFrom: true });
  });

  it('tổng trừ chiết khấu % làm tròn nửa lên như máy chủ; có dòng "từ" là tạm tính; giá cố định lấy đúng giá nhập', () => {
    expect(summarizePack(form(), byId)).toEqual({ retailTotal: 1_320_000, packPrice: 1_254_000, isEstimate: true });
    expect(summarizePack(form({ discountPercent: '3', items: [{ key: 'a', vaccineId: VA, doseNo: '1', defaultDrugId: D1 }] }), byId)).toEqual({ retailTotal: 420_000, packPrice: 407_400, isEstimate: false });
    expect(summarizePack(form({ pricingMode: 'FIXED', fixedPrice: 1_000_000 }), byId).packPrice).toBe(1_000_000);
  });

  it('kiểm form: thiếu tên/tuổi, "đến" nhỏ hơn "từ", giá cố định trống, dòng chưa chọn, mũi trùng', () => {
    expect(validatePackForm(form())).toEqual([]);
    const fields = (f: PackForm) => validatePackForm(f).map((i) => i.field);
    expect(fields(form({ name: '  ' }))).toContain('name');
    expect(fields(form({ fromAgeValue: '' }))).toContain('fromAge');
    expect(fields(form({ fromAgeValue: '2', fromAgeUnit: 'YEAR', toAgeValue: '11', toAgeUnit: 'MONTH' }))).toContain('toAge');
    expect(fields(form({ pricingMode: 'FIXED', fixedPrice: undefined }))).toContain('fixedPrice');
    expect(fields(form({ discountPercent: '101' }))).toContain('discountPercent');
    expect(fields(form({ validityMonths: '0' }))).toContain('validityMonths');
    expect(validatePackForm(form({ items: [{ key: 'x', vaccineId: '', doseNo: '', defaultDrugId: '' }] }))[0]).toMatchObject({ field: 'items', row: 1 });
    const dup = validatePackForm(form({ items: [{ key: 'a', vaccineId: VA, doseNo: '1', defaultDrugId: '' }, { key: 'c', vaccineId: VA, doseNo: '1', defaultDrugId: D1 }] }));
    expect(dup).toEqual([expect.objectContaining({ row: 2, message: 'Mũi này đã có ở dòng khác.' })]);
    expect(fields(form({ items: [] }))).toContain('items');
  });

  it('yêu cầu gửi: "Chọn khi bán" → null, "Đến tuổi" trống → null, giá cố định bỏ chiết khấu', () => {
    expect(buildPackRequest(form({ toAgeValue: '' }))).toMatchObject({
      name: 'Gói trẻ 12 – 24 tháng',
      fromAge: { value: 12, unit: 'MONTH' },
      toAge: null,
      discountPercent: 5,
      fixedPrice: null,
      items: [
        { vaccineId: VA, doseNo: 1, defaultDrugId: D1 },
        { vaccineId: VB, doseNo: 1, defaultDrugId: null },
      ],
    });
    expect(buildPackRequest(form({ pricingMode: 'FIXED', fixedPrice: 2_000_000 }))).toMatchObject({ pricingMode: 'FIXED', discountPercent: 0, fixedPrice: 2_000_000 });
  });

  it('nạp từ gói đã lưu rồi so: chưa sửa = không đổi; sửa tên/mũi = có đổi', () => {
    const saved: VaccinePackTemplate = {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Gói A',
      fromAge: { value: 0, unit: 'MONTH' },
      toAge: { value: 11, unit: 'MONTH' },
      pricingMode: 'SUM_MINUS_DISCOUNT',
      discountPercent: 5,
      fixedPrice: null,
      maxExtraDiscountPercent: 3,
      validityMonths: 12,
      isActive: true,
      items: [{ vaccineId: VA, vaccineName: 'X', doseNo: 1, doseCount: 1, minAge: null, isBooster: false, doseNote: null, defaultProduct: null, unitPrice: null, priceIsFrom: true }],
      retailTotal: 0,
      packPrice: 0,
      isEstimate: true,
      unpricedItemCount: 1,
      version: 1,
    };
    const loaded = formFromTemplate(saved);
    expect(isPackFormDirty(loaded, saved)).toBe(false);
    expect(isPackFormDirty({ ...loaded, name: 'Gói A ' }, saved)).toBe(false);
    expect(isPackFormDirty({ ...loaded, name: 'Gói B' }, saved)).toBe(true);
    expect(isPackFormDirty({ ...loaded, items: [] }, saved)).toBe(true);
    expect(isPackFormDirty(emptyPackForm(), null)).toBe(false);
  });

  it('khoảng tuổi hiển thị', () => {
    expect(formatAgeRange({ value: 0, unit: 'MONTH' }, { value: 11, unit: 'MONTH' })).toBe('0 – 11 tháng');
    expect(formatAgeRange({ value: 6, unit: 'MONTH' }, { value: 2, unit: 'YEAR' })).toBe('6 tháng – 2 tuổi');
    expect(formatAgeRange({ value: 18, unit: 'YEAR' }, null)).toBe('từ 18 tuổi');
  });
});
