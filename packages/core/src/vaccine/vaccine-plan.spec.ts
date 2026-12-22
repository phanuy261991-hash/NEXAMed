import { describe, expect, it } from 'vitest';
import { buildVaccinePlanSlices, computeVaccinePlan, freeVaccineLots, type VaccinePlanInput } from './vaccine-plan';

const FROM = '2026-12-22';
const TO = '2027-03-21';
const input = (patch: Partial<VaccinePlanInput>): VaccinePlanInput => ({ from: FROM, to: TO, slices: buildVaccinePlanSlices(FROM, TO), lots: [], incoming: [], packDates: [], singleLast90Days: 0, reservePercent: 10, ...patch });
const lot = (quantity: number, expiryDate: string | null = '2099-01-31') => [{ expiryDate, quantity }];

describe('buildVaccinePlanSlices', () => {
  it('90 ngày chia ba khoảng 30 ngày; kỳ lẻ thì khoảng cuối ngắn hơn', () => {
    expect(buildVaccinePlanSlices(FROM, TO)).toEqual([
      { from: '2026-12-22', to: '2027-01-20' },
      { from: '2027-01-21', to: '2027-02-19' },
      { from: '2027-02-20', to: '2027-03-21' },
    ]);
    expect(buildVaccinePlanSlices(FROM, '2027-01-25')).toHaveLength(2);
    expect(buildVaccinePlanSlices(FROM, FROM)).toEqual([{ from: FROM, to: FROM }]);
  });
  it('kỳ dài hơn 180 ngày chia khoảng 60 ngày', () => {
    expect(buildVaccinePlanSlices('2027-01-01', '2027-12-31')).toHaveLength(7);
  });
});

describe('computeVaccinePlan', () => {
  it('đúng ví dụ mockup: tồn 3, về 10, gói 6/5/3, lẻ 12 → thiếu 6 rồi 13, đặt 16', () => {
    const packDates = ['2026-12-08', '2026-12-12', ...Array(4).fill('2027-01-10'), ...Array(5).fill('2027-02-01'), ...Array(3).fill('2027-03-01')];
    const r = computeVaccinePlan(input({ lots: lot(3), incoming: [{ date: '2027-01-05', quantity: 10 }], packDates, singleLast90Days: 12 }));
    expect(r).toMatchObject({ pack: 14, single: 12, reserve: 3, incoming: 10, incomingDate: '2027-01-05', need: 29, order: 16 });
    expect(r.slices.map((s) => [s.opening, s.arriving, s.pack, s.single, s.closing, s.shortage])).toEqual([
      [3, 10, 6, 4, 3, 0],
      [3, 0, 5, 4, 0, 6],
      [0, 0, 3, 4, 0, 13],
    ]);
  });
  it('kho trống mà có mũi cần tiêm → hết hàng từ hôm nay; không ai cần thì không báo hết', () => {
    expect(computeVaccinePlan(input({ packDates: ['2027-01-05'] })).runOutDate).toBe(FROM);
    expect(computeVaccinePlan(input({})).runOutDate).toBeNull();
  });
  it('hết hàng tính từ ngày dùng liều cuối; hàng về kịp thì không báo', () => {
    const packDates = ['2026-12-25', '2027-01-10'];
    expect(computeVaccinePlan(input({ lots: lot(1), packDates })).runOutDate).toBe('2026-12-25');
    expect(computeVaccinePlan(input({ lots: lot(1), packDates, incoming: [{ date: '2027-01-10', quantity: 1 }] })).runOutDate).toBeNull();
  });
  it('mũi và hàng về sau kỳ không tính; hàng chưa hẹn ngày hoặc trễ hẹn tính như về hôm nay', () => {
    const r = computeVaccinePlan(input({ packDates: ['2027-03-22'], incoming: [{ date: '2027-03-22', quantity: 5 }, { date: null, quantity: 2 }, { date: '2026-12-01', quantity: 1 }] }));
    expect(r).toMatchObject({ pack: 0, incoming: 3, order: 0 });
    expect(r.slices[0]!.arriving).toBe(3);
  });
  it('dự phòng làm tròn lên, 0% thì không cộng; tổng tiêm lẻ các khoảng bằng cả kỳ', () => {
    const packDates = Array(11).fill('2027-01-01') as string[];
    expect(computeVaccinePlan(input({ packDates })).reserve).toBe(2);
    expect(computeVaccinePlan(input({ packDates, reservePercent: 0 })).order).toBe(11);
    expect(computeVaccinePlan(input({ singleLast90Days: 7 })).single).toBe(7);
  });
});

describe('lô hết hạn giữa kỳ', () => {
  /** 10 mũi mỗi khoảng 30 ngày. */
  const monthly = ['2027-01-05', '2027-02-05', '2027-03-05'].flatMap((d) => Array<string>(10).fill(d));
  it('tồn 30, cần 30 nhưng lô hết hạn sau khoảng đầu → chỉ dùng được 10, đặt 20', () => {
    const r = computeVaccinePlan(input({ lots: lot(30, '2027-01-20'), packDates: monthly, reservePercent: 0 }));
    expect(r).toMatchObject({ need: 30, expiring: 20, order: 20, runOutDate: '2027-01-21' });
    expect(r.slices.map((s) => [s.opening, s.pack, s.expiring, s.closing, s.shortage])).toEqual([[30, 10, 0, 20, 0], [20, 10, 20, 0, 10], [0, 10, 0, 0, 20]]);
  });
  it('ngày hết hạn vẫn dùng được; lô gần hết hạn dùng trước, đủ thì không báo gì', () => {
    expect(computeVaccinePlan(input({ lots: lot(1, '2027-01-05'), packDates: ['2027-01-05'], reservePercent: 0 }))).toMatchObject({ expiring: 0, order: 0, runOutDate: null });
    const r = computeVaccinePlan(input({ lots: [...lot(20), ...lot(10, '2027-01-10')], packDates: monthly, reservePercent: 0 }));
    expect(r).toMatchObject({ expiring: 0, order: 0, runOutDate: null });
  });
  it('hàng về bù phần đã thiếu trước; không ai cần thì chỉ báo số liều hết hạn, không đặt', () => {
    expect(computeVaccinePlan(input({ lots: lot(30, '2027-01-20'), packDates: monthly, incoming: [{ date: '2027-02-20', quantity: 25 }], reservePercent: 0 }))).toMatchObject({ order: 0, slices: [{}, { shortage: 10 }, { arriving: 25, closing: 5, shortage: 0 }] });
    expect(computeVaccinePlan(input({ lots: lot(5, '2027-01-20') }))).toMatchObject({ need: 0, expiring: 5, order: 0, runOutDate: null });
  });
});

describe('freeVaccineLots', () => {
  it('giữ hàng từ lô gần hết hạn; giữ nhiều hơn tồn thì không còn gì', () => {
    expect(freeVaccineLots([...lot(3), ...lot(2, '2027-01-10')], ['2027-01-05', '2027-01-06', '2027-01-07'])).toEqual(lot(2));
    expect(freeVaccineLots(lot(3), Array<string>(5).fill(FROM))).toEqual([]);
  });
  it('lô hết hạn trước ngày của mũi thì không giữ cho mũi đó', () => {
    expect(freeVaccineLots(lot(3, '2027-01-10'), ['2027-02-01'])).toEqual(lot(3, '2027-01-10'));
  });
});
