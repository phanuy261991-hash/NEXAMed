import { describe, expect, it } from 'vitest';
import {
  computeMaternityPackPrice,
  computeMaternityRefund,
  isMaternityPackCustomized,
  lateMaternityQuantity,
  maternityPackStage,
  maternityPackUnitPrice,
  maternityUsableUntil,
  nextMaternityItem,
  pickMaternityItems,
  planMaternityItemChange,
  planMaternityPackSwitch,
  relinkMaternityUsages,
  resolveMaternityPricing,
  type MaternityPackPlan,
  type MaternityPlanItem,
} from './maternity-pack';

const TS = 'TECHNICAL_SERVICE' as const;
/** Danh sách của mockup đã duyệt: tên, tuần, số lượt, giá lẻ, đã dùng. */
const ROWS: [string, number | null, number | null, number, number, number][] = [
  ['Khám thai', 6, 40, 8, 200_000, 2],
  ['Siêu âm thai', 6, 40, 5, 250_000, 1],
  ['Siêu âm độ mờ da gáy', 11, 13, 1, 400_000, 1],
  ['Siêu âm hình thái', 18, 20, 1, 600_000, 0],
  ['Công thức máu', 6, 7, 1, 100_000, 1],
  ['Công thức máu', 28, 32, 1, 100_000, 0],
  ['Nhóm máu', 6, 7, 1, 150_000, 1],
  ['HBsAg', 6, 7, 1, 150_000, 1],
  ['HIV', 6, 7, 1, 150_000, 1],
  ['Giang mai', 6, 7, 1, 150_000, 1],
  ['Nước tiểu', 6, 40, 6, 50_000, 2],
  ['Dung nạp glucose', 24, 27, 1, 300_000, 0],
  ['Khám hậu sản', null, null, 1, 200_000, 0],
];
const items = ROWS.map(([name, fromWeek, toWeek, quantity, listPrice, used], i) => ({ id: String(i), kind: TS, ref: name, name, code: null, fromWeek, toWeek, postpartum: fromWeek === null, quantity, listPrice, used, packPrice: listPrice * 0.8 }));
const used = items.map((i) => i.used);
const plan: MaternityPackPlan = {
  templateId: 't', name: 'Trọn kỳ', isCustomized: false, pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 20, extraDiscountPercent: 0,
  subtotal: 5_450_000, basePrice: 4_360_000, extraDiscountAmount: 0, adjustment: 0, total: 4_360_000,
  items: items.map(({ id: _id, used: _used, ...i }): MaternityPlanItem => i),
};
const sumItems = (p: MaternityPackPlan) => p.items.reduce((s, i) => s + i.quantity * i.packPrice, 0);
const open = { dueDate: '2027-07-05', closedOn: null, delivered: false };

describe('Gói thai sản: giá', () => {
  it('cộng giá lẻ rồi giảm, giảm thêm, giá cố định, dòng chưa có giá', () => {
    const base = { pricingMode: 'SUM_MINUS_DISCOUNT' as const, discountPercent: 20, fixedPrice: null, extraDiscountPercent: 0, items };
    expect(computeMaternityPackPrice(base)).toEqual({ subtotal: 5_450_000, basePrice: 4_360_000, extraDiscountAmount: 0, total: 4_360_000, unpricedCount: 0 });
    expect(computeMaternityPackPrice({ ...base, extraDiscountPercent: 5 })).toMatchObject({ extraDiscountAmount: 218_000, total: 4_142_000 });
    expect(computeMaternityPackPrice({ ...base, pricingMode: 'FIXED', fixedPrice: 2_600_000 })).toMatchObject({ basePrice: 2_600_000, total: 2_600_000 });
    expect(computeMaternityPackPrice({ ...base, items: [{ quantity: 2, listPrice: null }, { quantity: 1, listPrice: 100 }] })).toMatchObject({ subtotal: 100, unpricedCount: 1 });
  });
  it('sửa gói giá cố định thì cộng giá lẻ; gói giảm % giữ mức giảm', () => {
    expect(resolveMaternityPricing({ pricingMode: 'FIXED', discountPercent: 0, fixedPrice: 100 }, false)).toEqual({ pricingMode: 'FIXED', discountPercent: 0, fixedPrice: 100 });
    expect(resolveMaternityPricing({ pricingMode: 'FIXED', discountPercent: 0, fixedPrice: 100 }, true)).toEqual({ pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 0, fixedPrice: null });
    expect(resolveMaternityPricing({ pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 20, fixedPrice: null }, true).discountPercent).toBe(20);
  });
  it('khác mẫu khi bớt dòng, thêm dòng hoặc đổi số lượt', () => {
    expect(isMaternityPackCustomized(items, items)).toBe(false);
    expect(isMaternityPackCustomized(items, items.slice(1))).toBe(true);
    expect(isMaternityPackCustomized(items, items.map((i, n) => (n === 0 ? { ...i, quantity: 7 } : i)))).toBe(true);
  });
  it('giá trong gói của một lượt làm tròn, không vượt giá lẻ', () => {
    expect(maternityPackUnitPrice(200_000, 4_360_000, 5_450_000)).toBe(160_000);
    expect(maternityPackUnitPrice(100, 1, 3)).toBe(33);
    expect(maternityPackUnitPrice(100, 200, 100)).toBe(100);
    expect(maternityPackUnitPrice(100, 200, 0)).toBe(0);
  });
});

describe('Gói thai sản: mua muộn', () => {
  it('tuần 20: bớt các lượt đã qua đúng như bản duyệt', () => {
    const late = items.map((i) => lateMaternityQuantity(i, 20 * 7 + 1));
    expect(late).toEqual([5, 3, 0, 1, 0, 1, 0, 0, 0, 0, 4, 1, 1]);
    const price = computeMaternityPackPrice({ pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 20, fixedPrice: null, extraDiscountPercent: 0, items: items.map((i, n) => ({ ...i, quantity: late[n]! })) });
    expect(price.subtotal).toBe(3_150_000);
  });
  it('chưa biết tuổi thai hoặc chưa tới tuần thì giữ nguyên', () => {
    expect(lateMaternityQuantity(items[0]!, null)).toBe(8);
    expect(lateMaternityQuantity(items[0]!, 40)).toBe(8);
  });
});

describe('Gói thai sản: trừ lượt', () => {
  it('chọn đúng khoảng tuần, làm sớm hay muộn vẫn trừ, hết lượt thì không', () => {
    const blood = [items[4]!, items[5]!].map((i) => ({ ...i, used: 0 }));
    expect(pickMaternityItems(blood, 1, 45, false)).toEqual(['4']);
    expect(pickMaternityItems(blood, 1, 29 * 7, false)).toEqual(['5']);
    expect(pickMaternityItems(blood, 1, 20 * 7, false)).toEqual(['5']);
    expect(pickMaternityItems(blood, 1, 40 * 7, false)).toEqual(['5']);
    expect(pickMaternityItems(blood, 2, 45, false)).toEqual(['4', '5']);
    expect(pickMaternityItems(blood, 3, 45, false)).toBeNull();
    expect(pickMaternityItems([items[7]!], 1, 93, false)).toBeNull();
    expect(pickMaternityItems([], 1, 93, false)).toBeNull();
  });
  it('đã sinh thì ưu tiên dòng sau sinh', () => {
    const exam = [{ ...items[0]!, used: 0 }, { ...items[12]!, ref: 'Khám thai' }];
    expect(pickMaternityItems(exam, 1, null, true)).toEqual(['12']);
    expect(pickMaternityItems(exam, 1, 93, false)).toEqual(['0']);
  });
  it('việc sắp tới: bỏ qua dòng trải cả thai kỳ, nhắc trong 14 ngày', () => {
    expect(nextMaternityItem(items, open, 93, 14)).toMatchObject({ name: 'Siêu âm hình thái', fromWeek: 18, toWeek: 20, soon: false });
    expect(nextMaternityItem(items, open, 16 * 7, 14)).toMatchObject({ name: 'Siêu âm hình thái', soon: true });
    expect(nextMaternityItem(items, { dueDate: null, closedOn: '2026-12-12', delivered: true }, null, 14)).toMatchObject({ name: 'Khám hậu sản', dueBy: '2027-01-23', soon: true });
    expect(nextMaternityItem(items.map((i) => ({ ...i, used: i.quantity })), open, 93, 14)).toBeNull();
  });
});

describe('Gói thai sản: hạn dùng và hoàn', () => {
  it('còn mang thai, đã sinh, kết thúc khác', () => {
    expect(maternityUsableUntil(open)).toBe('2027-08-16');
    const born = { dueDate: null, closedOn: '2026-11-02', delivered: true };
    expect(maternityUsableUntil(born)).toBe('2026-12-14');
    expect(maternityPackStage('PAID', open, '2026-12-30', 3)).toBe('ACTIVE');
    expect(maternityPackStage('PAID', born, '2026-12-14', 3)).toBe('ACTIVE');
    expect(maternityPackStage('PAID', born, '2026-12-15', 3)).toBe('EXPIRED');
    const ended = { dueDate: null, closedOn: '2026-12-29', delivered: false };
    expect(maternityPackStage('PAID', ended, '2026-12-30', 24)).toBe('NEED_REFUND');
    expect(maternityPackStage('PAID', ended, '2026-12-30', 0)).toBe('EXPIRED');
    expect(maternityPackStage('REFUNDED', ended, '2026-12-30', 24)).toBe('REFUNDED');
  });
  it('phần đã dùng tính theo giá trong gói; dùng hết thì không hoàn', () => {
    expect(computeMaternityRefund(4_360_000, items)).toEqual({ used: 1_480_000, refund: 2_880_000 });
    expect(computeMaternityRefund(100, [{ quantity: 3, used: 3, packPrice: 33 }])).toEqual({ used: 100, refund: 0 });
    expect(computeMaternityRefund(100, [{ quantity: 3, used: 2, packPrice: 90 }])).toEqual({ used: 100, refund: 0 });
    expect(computeMaternityRefund(100, [{ quantity: 3, used: 0, packPrice: 33 }])).toEqual({ used: 0, refund: 100 });
  });
});

describe('Gói thai sản: đổi', () => {
  const heart = { kind: TS, ref: 'Siêu âm tim thai', code: null, name: 'Siêu âm tim thai', listPrice: 450_000 };
  it('đổi lượt đắt hơn thì thu thêm, tổng giá các lượt vẫn bằng số đã trả', () => {
    const r = planMaternityItemChange(plan, used, 1, 1, heart);
    expect(r).toMatchObject({ ok: true, newAmount: 360_000, oldAmount: 200_000, charge: 160_000 });
    if (!r.ok) return;
    expect(r.plan.total).toBe(4_520_000);
    expect(sumItems(r.plan)).toBe(4_520_000);
    expect(r.plan.items.find((i) => i.name === 'Siêu âm thai')!.quantity).toBe(4);
  });
  it('rẻ hơn thì giữ giá; đổi hết lượt thì bỏ dòng; chặn quá số còn lại, trùng, chưa có giá', () => {
    const cheap = planMaternityItemChange(plan, used, 3, 1, { ...heart, listPrice: 100_000 });
    expect(cheap).toMatchObject({ ok: true, charge: 0 });
    if (cheap.ok) {
      expect(cheap.plan.items.some((i) => i.name === 'Siêu âm hình thái')).toBe(false);
      expect(sumItems(cheap.plan)).toBe(4_360_000);
    }
    expect(planMaternityItemChange(plan, used, 1, 5, heart)).toMatchObject({ ok: false, reason: 'Chỉ còn 4 lượt chưa dùng.' });
    expect(planMaternityItemChange(plan, used, 1, 1, { ...heart, ref: 'Siêu âm thai' }).ok).toBe(false);
    expect(planMaternityItemChange(plan, used, 1, 1, { ...heart, listPrice: null }).ok).toBe(false);
  });
  it('đổi gói: lớn hơn thu thêm, nhỏ hơn giữ số đã trả, thiếu lượt đã dùng thì chặn', () => {
    const basic: MaternityPackPlan = { ...plan, name: 'Cơ bản', basePrice: 2_600_000, total: 2_600_000, items: plan.items.slice(0, 2).map((i) => ({ ...i, quantity: 5 })) };
    expect(planMaternityPackSwitch(basic, [4, 2], plan)).toMatchObject({ ok: true, charge: 1_760_000, plan: { total: 4_360_000, adjustment: 0 } });
    expect(planMaternityPackSwitch(plan, [2, 1], basic)).toMatchObject({ ok: true, charge: 0, plan: { total: 4_360_000, adjustment: 1_760_000 } });
    expect(planMaternityPackSwitch(plan, used, basic)).toMatchObject({ ok: false });
  });
  it('nối lại lượt đã dùng theo dịch vụ, ưu tiên cùng khoảng tuần', () => {
    const usage = (ref: string, fromWeek: number | null) => ({ kind: TS, ref, fromWeek, postpartum: fromWeek === null });
    expect(relinkMaternityUsages(items, [usage('Công thức máu', 28), usage('Công thức máu', 6), usage('Khám thai', 6)])).toEqual([5, 4, 0]);
    expect(relinkMaternityUsages(items, [usage('Công thức máu', 28), usage('Công thức máu', 28)])).toEqual([5, 4]);
    expect(relinkMaternityUsages(items, [usage('Dịch vụ lạ', 6)])).toBeNull();
  });
});
