import { describe, expect, it } from 'vitest';
import {
  computeVaccinePackPrice,
  isVaccinePackCustomized,
  planVaccinePackDates,
  planVaccinePackProductChange,
  vaccinePackPaidUnitPrice,
  type VaccinePackChangeItem,
  rescheduleVaccinePackDose,
  resolveVaccinePackPricing,
  vaccinePackExpiresOn,
  type VaccinePackRescheduleItem,
  type VaccinePackScheduleItem,
} from './vaccine-pack';

describe('isVaccinePackCustomized', () => {
  const template = [
    { vaccineId: 'hepb', doseNo: 2, defaultDrugId: 'engerix' },
    { vaccineId: 'pcv', doseNo: 1, defaultDrugId: 'synflorix' },
    { vaccineId: 'rota', doseNo: 1, defaultDrugId: null },
  ];
  const same = [
    { vaccineId: 'hepb', doseNo: 2, drugId: 'engerix' },
    { vaccineId: 'pcv', doseNo: 1, drugId: 'synflorix' },
    { vaccineId: 'rota', doseNo: 1, drugId: 'rotateq' },
  ];

  it('đúng mẫu, chọn sản phẩm cho dòng "Chọn khi bán" → không khác mẫu', () => {
    expect(isVaccinePackCustomized(template, same)).toBe(false);
  });

  it('đổi sản phẩm dòng đã cố định, bỏ mũi, thêm mũi → khác mẫu', () => {
    expect(isVaccinePackCustomized(template, same.map((p) => (p.vaccineId === 'pcv' ? { ...p, drugId: 'prevenar13' } : p)))).toBe(true);
    expect(isVaccinePackCustomized(template, same.slice(0, 2))).toBe(true);
    expect(isVaccinePackCustomized(template, [...same.slice(0, 2), { vaccineId: 'flu', doseNo: 1, drugId: 'vaxigrip' }])).toBe(true);
  });
});

describe('resolveVaccinePackPricing', () => {
  it('mẫu giá cố định: giữ nếu đúng mẫu; gói riêng chuyển sang tổng trừ chiết khấu', () => {
    const fixed = { pricingMode: 'FIXED' as const, discountPercent: 0, fixedPrice: 2_000_000 };
    expect(resolveVaccinePackPricing(fixed, false)).toEqual({ pricingMode: 'FIXED', discountPercent: 0, fixedPrice: 2_000_000 });
    expect(resolveVaccinePackPricing(fixed, true)).toEqual({ pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 0, fixedPrice: null });
    expect(resolveVaccinePackPricing({ pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 5, fixedPrice: null }, true)).toEqual({ pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 5, fixedPrice: null });
  });
});

describe('computeVaccinePackPrice', () => {
  const mockup = [280_000, 1_050_000, 420_000, 280_000, 680_000];

  it('số liệu mockup H: 2.710.000 − 5% = 2.574.500', () => {
    expect(computeVaccinePackPrice({ pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 5, fixedPrice: null, extraDiscountPercent: 0, unitPrices: mockup })).toEqual({
      subtotal: 2_710_000,
      basePrice: 2_574_500,
      extraDiscountAmount: 0,
      total: 2_574_500,
      unpricedCount: 0,
    });
  });

  it('hạ thêm 3% tính trên giá gói, làm tròn half-up về đồng', () => {
    // 2.574.500 × 3% = 77.235
    expect(computeVaccinePackPrice({ pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 5, fixedPrice: null, extraDiscountPercent: 3, unitPrices: mockup })).toMatchObject({ extraDiscountAmount: 77_235, total: 2_497_265 });
    // 1.050 × 3% = 31,5 → 32
    expect(computeVaccinePackPrice({ pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 0, fixedPrice: null, extraDiscountPercent: 3, unitPrices: [1_050] })).toMatchObject({ extraDiscountAmount: 32, total: 1_018 });
  });

  it('giá cố định: tổng đơn giá vẫn hiện, giá gói = giá cố định', () => {
    expect(computeVaccinePackPrice({ pricingMode: 'FIXED', discountPercent: 0, fixedPrice: 2_000_000, extraDiscountPercent: 2, unitPrices: mockup })).toEqual({
      subtotal: 2_710_000,
      basePrice: 2_000_000,
      extraDiscountAmount: 40_000,
      total: 1_960_000,
      unpricedCount: 0,
    });
  });

  it('mũi chưa có giá được đếm riêng, không cộng vào tổng', () => {
    expect(computeVaccinePackPrice({ pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 0, fixedPrice: null, extraDiscountPercent: 0, unitPrices: [280_000, null] })).toMatchObject({ subtotal: 280_000, unpricedCount: 1 });
  });
});

describe('planVaccinePackDates', () => {
  const item = (o: Partial<VaccinePackScheduleItem> & Pick<VaccinePackScheduleItem, 'key' | 'vaccineId' | 'doseNo'>): VaccinePackScheduleItem => ({ minAge: null, minInterval: null, manualDate: null, ...o });

  it('mũi đầu không sớm hơn ngày bắt đầu và tuổi tối thiểu; mũi sau cộng khoảng cách từ mũi trước trong gói', () => {
    const plan = planVaccinePackDates({
      dob: '2026-03-30',
      startDate: '2026-12-12',
      items: [
        item({ key: 'hepb3', vaccineId: 'hepb', doseNo: 3, minAge: { value: 4, unit: 'MONTH' }, minInterval: { value: 4, unit: 'WEEK' } }),
        item({ key: 'hepb2', vaccineId: 'hepb', doseNo: 2, minAge: { value: 2, unit: 'MONTH' }, minInterval: { value: 4, unit: 'WEEK' } }),
        item({ key: 'mmr1', vaccineId: 'mmr', doseNo: 1, minAge: { value: 9, unit: 'MONTH' } }),
      ],
    });
    // Mũi 2 viêm gan B: bé đã quá 2 tháng → ngày bắt đầu. Khoảng cách với mũi 1 (tiêm ngoài gói) không áp.
    expect(plan.get('hepb2')).toEqual({ date: '2026-12-12', isManual: false, earliest: '2026-12-12' });
    // Mũi 3: 12/12 + 4 tuần = 09/01/2027 (khớp mockup H).
    expect(plan.get('hepb3')?.date).toBe('2027-01-09');
    // MMR mũi 1: đủ 9 tháng ngày 30/12/2026 (khớp mockup H).
    expect(plan.get('mmr1')?.date).toBe('2026-12-30');
  });

  it('ngày chỉnh tay hợp lệ được giữ và mũi sau tính từ ngày đó; sớm quá thì bỏ', () => {
    const items = [
      item({ key: 'd1', vaccineId: 'rota', doseNo: 1, manualDate: '2026-12-20' }),
      item({ key: 'd2', vaccineId: 'rota', doseNo: 2, minInterval: { value: 1, unit: 'MONTH' } }),
    ];
    const plan = planVaccinePackDates({ dob: '2026-03-30', startDate: '2026-12-12', items });
    expect(plan.get('d1')).toMatchObject({ date: '2026-12-20', isManual: true });
    expect(plan.get('d2')?.date).toBe('2027-01-20');

    // Thanh toán muộn (ngày bắt đầu 22/12) → ngày chỉnh tay 20/12 thành sớm hơn ngày thu, bị bỏ.
    const late = planVaccinePackDates({ dob: '2026-03-30', startDate: '2026-12-22', items });
    expect(late.get('d1')).toEqual({ date: '2026-12-22', isManual: false, earliest: '2026-12-22' });
    expect(late.get('d2')?.date).toBe('2027-01-22');
  });

  it('cộng tháng kẹp cuối tháng (31/01 + 1 tháng = 28/02)', () => {
    const plan = planVaccinePackDates({
      dob: '2026-01-01',
      startDate: '2027-01-31',
      items: [item({ key: 'a', vaccineId: 'v', doseNo: 1 }), item({ key: 'b', vaccineId: 'v', doseNo: 2, minInterval: { value: 1, unit: 'MONTH' } })],
    });
    expect(plan.get('b')?.date).toBe('2027-02-28');
  });
});

describe('rescheduleVaccinePackDose', () => {
  const dose = (o: Partial<VaccinePackRescheduleItem> & Pick<VaccinePackRescheduleItem, 'key' | 'vaccineId' | 'doseNo' | 'date'>): VaccinePackRescheduleItem => ({ minAge: null, minInterval: null, isManual: false, ...o });
  // Viêm gan B 3 mũi cách nhau ≥ 4 tuần + MMR (vắc-xin khác, không bị đụng).
  const items = [
    dose({ key: 'b1', vaccineId: 'hepb', doseNo: 1, date: '2026-12-12' }),
    dose({ key: 'b2', vaccineId: 'hepb', doseNo: 2, date: '2027-01-09', minInterval: { value: 4, unit: 'WEEK' } }),
    dose({ key: 'b3', vaccineId: 'hepb', doseNo: 3, date: '2027-03-01', minInterval: { value: 4, unit: 'WEEK' }, isManual: true }),
    dose({ key: 'm1', vaccineId: 'mmr', doseNo: 1, date: '2026-12-30', minAge: { value: 9, unit: 'MONTH' } }),
  ];
  const base = { dob: '2026-03-30', today: '2026-12-16', expiresOn: '2027-12-12', items };

  it('lùi mũi 2 → mũi 3 vi phạm 4 tuần tự lùi (bỏ cờ chỉnh tay); vắc-xin khác không đổi', () => {
    const r = rescheduleVaccinePackDose({ ...base, targetKey: 'b2', newDate: '2027-02-15' });
    expect(r).toEqual({
      ok: true,
      changes: [
        { key: 'b2', from: '2027-01-09', to: '2027-02-15', isManual: true },
        { key: 'b3', from: '2027-03-01', to: '2027-03-15', isManual: false },
      ],
    });
  });

  it('mũi sau còn hợp lệ thì giữ nguyên (kể cả ngày chỉnh tay)', () => {
    const r = rescheduleVaccinePackDose({ ...base, targetKey: 'b2', newDate: '2027-01-20' });
    expect(r).toEqual({ ok: true, changes: [{ key: 'b2', from: '2027-01-09', to: '2027-01-20', isManual: true }] });
  });

  it('sớm hơn khoảng cách với mũi trước / tuổi tối thiểu / hôm nay → chặn, trả mốc sớm nhất', () => {
    expect(rescheduleVaccinePackDose({ ...base, targetKey: 'b2', newDate: '2027-01-05' })).toEqual({ ok: false, reason: 'TOO_EARLY', earliest: '2027-01-09' });
    expect(rescheduleVaccinePackDose({ ...base, targetKey: 'm1', newDate: '2026-12-20' })).toEqual({ ok: false, reason: 'TOO_EARLY', earliest: '2026-12-30' });
    expect(rescheduleVaccinePackDose({ ...base, targetKey: 'b1', newDate: '2026-12-14' })).toEqual({ ok: false, reason: 'TOO_EARLY', earliest: '2026-12-16' });
  });

  it('mũi đổi hoặc mũi bị lùi rơi sau hạn dùng gói → chặn', () => {
    expect(rescheduleVaccinePackDose({ ...base, targetKey: 'b3', newDate: '2027-12-13' })).toEqual({ ok: false, reason: 'AFTER_EXPIRY', key: 'b3', date: '2027-12-13' });
    expect(rescheduleVaccinePackDose({ ...base, targetKey: 'b2', newDate: '2027-11-30' })).toEqual({ ok: false, reason: 'AFTER_EXPIRY', key: 'b3', date: '2027-12-28' });
  });
});

describe('vaccinePackExpiresOn', () => {
  it('ngày thu + 12 tháng (mockup I: thu 12/12/2026 → hạn 12/12/2027)', () => {
    expect(vaccinePackExpiresOn('2026-12-12', 12)).toBe('2027-12-12');
    expect(vaccinePackExpiresOn('2027-02-28', 12)).toBe('2028-02-28');
  });
});

describe('planVaccinePackProductChange (#341 mục 5c)', () => {
  const dose = (key: string, doseNo: number, drugId: string | null, unitPrice: number | null, hasPendingChange = false, vaccineId = 'hepb'): VaccinePackChangeItem => ({
    key,
    vaccineId,
    doseNo,
    drugId,
    unitPrice,
    hasPendingChange,
  });
  const items = [dose('d1', 1, 'euvax', 150_000), dose('d2', 2, 'euvax', 150_000), dose('d3', 3, 'euvax', 150_000), dose('r1', 1, 'rotateq', 500_000, false, 'rota')];

  it('mũi chọn + các mũi SAU cùng vắc-xin, tiền chênh = giá mới − giá đã chụp, không đụng mũi trước và vắc-xin khác', () => {
    const plan = planVaccinePackProductChange({ items, targetKey: 'd2', toDrugId: 'engerix', toUnitPrice: 220_000, includeLater: true });
    expect(plan).toEqual({
      ok: true,
      chargeAmount: 140_000,
      lines: [
        { key: 'd2', doseNo: 2, fromDrugId: 'euvax', fromUnitPrice: 150_000, toUnitPrice: 220_000, diffAmount: 70_000 },
        { key: 'd3', doseNo: 3, fromDrugId: 'euvax', fromUnitPrice: 150_000, toUnitPrice: 220_000, diffAmount: 70_000 },
      ],
    });
  });

  it('bỏ chọn "đổi cả các mũi sau" → chỉ mũi chọn', () => {
    const plan = planVaccinePackProductChange({ items, targetKey: 'd2', toDrugId: 'engerix', toUnitPrice: 220_000, includeLater: false });
    expect(plan.ok && plan.lines.map((l) => l.key)).toEqual(['d2']);
  });

  it('chênh ≤ 0 không thu (chỉ cộng phần chênh dương)', () => {
    const mixed = [dose('a1', 1, 'x', 300_000), dose('a2', 2, 'x', 100_000)];
    const plan = planVaccinePackProductChange({ items: mixed, targetKey: 'a1', toDrugId: 'y', toUnitPrice: 200_000, includeLater: true });
    expect(plan.ok && plan.lines.map((l) => l.diffAmount)).toEqual([-100_000, 100_000]);
    expect(plan.ok && plan.chargeAmount).toBe(100_000);
  });

  it('mũi sau đang chờ thu / đã đúng sản phẩm mới / chưa có giá thì bỏ qua', () => {
    const list = [dose('b1', 1, 'x', 100), dose('b2', 2, 'x', 100, true), dose('b3', 3, 'y', 120), dose('b4', 4, 'x', null), dose('b5', 5, 'x', 100)];
    const plan = planVaccinePackProductChange({ items: list, targetKey: 'b1', toDrugId: 'y', toUnitPrice: 120, includeLater: true });
    expect(plan.ok && plan.lines.map((l) => l.key)).toEqual(['b1', 'b5']);
  });

  it('chặn: mũi đang chờ thu, sản phẩm trùng, mũi chưa có sản phẩm', () => {
    expect(planVaccinePackProductChange({ items: [dose('p', 1, 'x', 100, true)], targetKey: 'p', toDrugId: 'y', toUnitPrice: 1, includeLater: true })).toEqual({ ok: false, reason: 'PENDING' });
    expect(planVaccinePackProductChange({ items: [dose('p', 1, 'x', 100)], targetKey: 'p', toDrugId: 'x', toUnitPrice: 1, includeLater: true })).toEqual({ ok: false, reason: 'SAME_PRODUCT' });
    expect(planVaccinePackProductChange({ items: [dose('p', 1, null, null)], targetKey: 'p', toDrugId: 'x', toUnitPrice: 1, includeLater: true })).toEqual({ ok: false, reason: 'NO_PRODUCT' });
  });

  it('đơn giá ghi lại sau khi đổi = giá đã trả cho mũi (không giảm khi đổi sang loại rẻ hơn)', () => {
    expect(vaccinePackPaidUnitPrice(150_000, 220_000)).toBe(220_000);
    expect(vaccinePackPaidUnitPrice(220_000, 150_000)).toBe(220_000);
  });
});
