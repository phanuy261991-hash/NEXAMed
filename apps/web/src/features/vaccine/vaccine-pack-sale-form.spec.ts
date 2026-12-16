import { describe, expect, it } from 'vitest';
import type { VaccinePackCatalogVaccine, VaccinePackDetail, VaccinePackTemplate } from '@nexamed/shared';
import {
  addAgeToDate,
  addDaysVn,
  buildSaleRequest,
  computeSalePrice,
  emptyExtraRow,
  emptySaleForm,
  formFromDetail,
  isSaleCustomized,
  planSaleDates,
  rowDiffersFromTemplate,
  rowProductChanged,
  rowsFromTemplate,
  saleFormSnapshot,
  templateFitsAge,
  validateSale,
  type SaleForm,
} from './vaccine-pack-sale-form';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const DRUG_A = '00000000-0000-4000-8000-0000000000a1';
const DRUG_B1 = '00000000-0000-4000-8000-0000000000b1';
const DRUG_B2 = '00000000-0000-4000-8000-0000000000b2';
const PATIENT = '00000000-0000-4000-8000-000000000001';

const product = (drugId: string, unitPrice: number | null, isActive = true) => ({ drugId, name: drugId.slice(-2), manufacturerCode: null, countryOfOrigin: null, isActive, unitPrice });

const vaccines: VaccinePackCatalogVaccine[] = [
  {
    id: A,
    name: 'Viêm gan B',
    isActive: true,
    doses: [
      { doseNo: 1, isBooster: false, minAge: { value: 0, unit: 'DAY' }, minInterval: null, note: null },
      { doseNo: 2, isBooster: false, minAge: { value: 1, unit: 'MONTH' }, minInterval: { value: 4, unit: 'WEEK' }, note: null },
    ],
    products: [product(DRUG_A, 400_000)],
  },
  {
    id: B,
    name: 'Phế cầu',
    isActive: true,
    doses: [{ doseNo: 1, isBooster: false, minAge: { value: 2, unit: 'MONTH' }, minInterval: null, note: null }],
    products: [product(DRUG_B1, 300_000), product(DRUG_B2, 500_000)],
  },
] as VaccinePackCatalogVaccine[];
const vaccineById = new Map(vaccines.map((v) => [v.id, v]));

function template(patch: Partial<VaccinePackTemplate> = {}): VaccinePackTemplate {
  const item = (vaccineId: string, doseNo: number, drugId: string | null) => ({
    vaccineId,
    vaccineName: '',
    doseNo,
    doseCount: 2,
    minAge: null,
    isBooster: false,
    doseNote: null,
    defaultProduct: drugId ? product(drugId, null) : null,
    unitPrice: null,
    priceIsFrom: false,
  });
  return {
    id: 'tpl',
    name: 'Gói mẫu',
    fromAge: { value: 0, unit: 'MONTH' },
    toAge: { value: 11, unit: 'MONTH' },
    pricingMode: 'SUM_MINUS_DISCOUNT',
    discountPercent: 10,
    fixedPrice: null,
    maxExtraDiscountPercent: 5,
    validityMonths: 12,
    isActive: true,
    items: [item(A, 1, DRUG_A), item(A, 2, DRUG_A), item(B, 1, null)],
    retailTotal: 0,
    packPrice: null,
    isEstimate: false,
    unpricedItemCount: 0,
    version: 1,
    ...patch,
  } as VaccinePackTemplate;
}

function formWith(tpl: VaccinePackTemplate, patch: Partial<SaleForm> = {}): SaleForm {
  return { ...emptySaleForm(), patient: { id: PATIENT, fullName: 'An', patientCode: 'BN1', dob: '2026-10-01', gender: 'male' }, templateId: tpl.id, rows: rowsFromTemplate(tpl), ...patch };
}

describe('giá gói (khớp core computeVaccinePackPrice)', () => {
  it('theo mẫu: dòng "Chọn khi bán" chưa chọn sản phẩm thì chưa có giá — tạm tính', () => {
    const tpl = template();
    const price = computeSalePrice(formWith(tpl), tpl, vaccineById);
    expect(price).toMatchObject({ subtotal: 800_000, basePrice: 720_000, unpricedCount: 1, isCustomized: false, total: 720_000 });
  });

  it('chọn sản phẩm cho dòng "Chọn khi bán" KHÔNG làm gói khác mẫu; hạ thêm 5% làm tròn half-up (cùng ca API 940.500)', () => {
    const tpl = template();
    const form = formWith(tpl);
    form.rows[2]!.drugId = DRUG_B1;
    form.extraDiscountPercent = '5';
    const price = computeSalePrice(form, tpl, vaccineById);
    expect(price).toMatchObject({ subtotal: 1_100_000, basePrice: 990_000, extraDiscountAmount: 49_500, total: 940_500, isCustomized: false, unpricedCount: 0 });
  });

  it('giá cố định giữ nguyên khi theo mẫu; bỏ một mũi → gói riêng, tính tổng trừ chiết khấu % của mẫu', () => {
    const tpl = template({ pricingMode: 'FIXED', fixedPrice: 1_000_000, discountPercent: 0 });
    const form = formWith(tpl);
    form.rows[2]!.drugId = DRUG_B2;
    expect(computeSalePrice(form, tpl, vaccineById)).toMatchObject({ pricingMode: 'FIXED', basePrice: 1_000_000, subtotal: 1_300_000, templateDiscountAmount: 300_000 });
    form.rows[1]!.selected = false;
    expect(computeSalePrice(form, tpl, vaccineById)).toMatchObject({ pricingMode: 'SUM_MINUS_DISCOUNT', basePrice: 900_000, isCustomized: true });
  });
});

describe('khác gói mẫu', () => {
  it('đổi sản phẩm ở dòng mẫu đã cố định → khác mẫu + "(đổi từ mẫu)"; dòng thêm ngoài mẫu khác mẫu', () => {
    const tpl = template({ items: [{ ...template().items[2]!, defaultProduct: product(DRUG_B1, null) }] });
    const form = formWith(tpl);
    expect(isSaleCustomized(form, tpl)).toBe(false);
    form.rows[0]!.drugId = DRUG_B2;
    expect(rowProductChanged(form.rows[0]!, tpl)).toBe(true);
    expect(isSaleCustomized(form, tpl)).toBe(true);
    const extra = { ...emptyExtraRow(), vaccineId: A, doseNo: 1 };
    expect(rowDiffersFromTemplate(extra, tpl)).toBe(true);
  });

  it('mở lại gói: dòng mẫu đã bỏ hiện thành dòng bỏ chọn', () => {
    const tpl = template();
    const detail = {
      buyer: { patientId: PATIENT, patientCode: 'BN1', fullName: 'An', dob: '2026-10-01', gender: 'male', phone: null, guardianName: null, latestWeightGram: null },
      templateId: tpl.id,
      extraDiscountPercent: 2,
      items: [{ vaccineId: A, doseNo: 1, drugId: DRUG_A, fromTemplate: true }],
    } as unknown as VaccinePackDetail;
    const form = formFromDetail(detail, tpl);
    expect(form.rows.map((r) => [r.vaccineId, r.doseNo, r.selected])).toEqual([
      [A, 1, true],
      [A, 2, false],
      [B, 1, false],
    ]);
    expect(form.extraDiscountPercent).toBe('2');
    expect(isSaleCustomized(form, tpl)).toBe(true);
  });
});

describe('ngày dự kiến (khớp core planVaccinePackDates)', () => {
  it('mũi đầu = muộn nhất (ngày sinh + tuổi tối thiểu, hôm nay); mũi sau cộng khoảng cách từ mũi trước trong gói', () => {
    const tpl = template();
    const rows = rowsFromTemplate(tpl);
    const dates = planSaleDates('2026-10-01', '2026-12-16', rows, vaccineById);
    expect(dates.get(rows[0]!.key)).toBe('2026-12-16');
    expect(dates.get(rows[1]!.key)).toBe('2027-01-13');
    expect(dates.get(rows[2]!.key)).toBe('2026-12-16');
    // Bé mới sinh: phế cầu đợi đủ 2 tháng tuổi.
    expect(planSaleDates('2026-12-10', '2026-12-16', rows, vaccineById).get(rows[2]!.key)).toBe('2027-02-10');
  });

  it('cộng tháng kẹp cuối tháng; ngày tự huỷ theo ngày Việt Nam', () => {
    expect(addAgeToDate('2026-01-31', { value: 1, unit: 'MONTH' })).toBe('2026-02-28');
    expect(addDaysVn('2026-12-15T18:30:00.000Z', 7)).toBe('2026-12-23');
  });

  it('gói mẫu hợp tuổi gồm trọn tháng cuối', () => {
    expect(templateFitsAge(template(), '2026-01-01', '2026-12-20')).toBe(true);
    expect(templateFitsAge(template(), '2025-12-01', '2026-12-20')).toBe(false);
  });
});

describe('kiểm + yêu cầu gửi', () => {
  const ctx = (confirm: boolean, tpl = template()) => ({ confirm, template: tpl, vaccineById, today: '2026-12-16' });

  it('lưu nháp cho phép thiếu sản phẩm; chốt gói báo đúng dòng', () => {
    const tpl = template();
    const form = formWith(tpl);
    expect(validateSale(form, ctx(false, tpl))).toEqual([]);
    expect(validateSale(form, ctx(true, tpl))).toEqual([{ field: 'items', row: 3, message: 'Chọn sản phẩm trước khi chốt gói.' }]);
  });

  it('khách mới thiếu ô bắt buộc; hạ thêm quá mức', () => {
    const tpl = template();
    const form = formWith(tpl, { buyerMode: 'NEW', extraDiscountPercent: '6' });
    const fields = validateSale(form, ctx(false, tpl)).map((i) => i.field);
    expect(fields).toEqual(['fullName', 'dob', 'gender', 'guardianName', 'phone', 'extraDiscount']);
  });

  it('dòng trùng mũi bị chặn; dòng bỏ chọn không gửi', () => {
    const tpl = template();
    const form = formWith(tpl);
    form.rows.push({ ...emptyExtraRow(), vaccineId: A, doseNo: 1 });
    expect(validateSale(form, ctx(false, tpl))).toEqual([{ field: 'items', row: 4, message: 'Mũi này đã có ở dòng khác.' }]);
    form.rows.pop();
    form.rows[1]!.selected = false;
    const body = buildSaleRequest(form, false);
    expect(body.items).toEqual([
      { vaccineId: A, doseNo: 1, drugId: DRUG_A, manualPlannedDate: null },
      { vaccineId: B, doseNo: 1, drugId: null, manualPlannedDate: null },
    ]);
    expect(body.buyer).toEqual({ kind: 'PATIENT', patientId: PATIENT });
  });

  it('ảnh chụp bỏ qua dòng bỏ chọn và khoảng trắng', () => {
    const tpl = template();
    const form = formWith(tpl);
    const before = saleFormSnapshot(form);
    form.rows.push(emptyExtraRow());
    expect(saleFormSnapshot(form)).toBe(before);
    form.rows[0]!.drugId = '';
    expect(saleFormSnapshot(form)).not.toBe(before);
  });
});
