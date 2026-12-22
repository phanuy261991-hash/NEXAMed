import { describe, expect, it } from 'vitest';
import type { VaccineAvailability, VaccineEstimateDetail, VaccinePlan } from '@nexamed/shared';
import { packStockRows, shortVaccineCount, singleShortages } from './stock-warning';
import { buildVaccineEstimatePrintSpec, buildVaccinePlanPrintSpec } from './vaccine-plan-print';
import { DEFAULT_CONTROLS, branchLabel, groupOrders, lineAmount, orderAmount, runOutLabel, sliceLabel, toPlanParams, validateOrders, type OrderSourceLine } from './vaccine-plan-model';

const TODAY = '2026-12-22';
const availability = (items: Array<Partial<VaccineAvailability['items'][number]> & { drugId: string }>): VaccineAvailability => ({ holdDays: 60, until: '2027-02-20', items: items.map((i) => ({ stock: 0, held: 0, sellable: 0, freeLots: i.sellable ? [{ expiryDate: null, quantity: i.sellable }] : [], arrivalDate: null, ...i })) });

describe('toPlanParams', () => {
  it('kỳ có sẵn không gửi ngày; kỳ tuỳ chọn cần ngày hợp lệ trong 366 ngày', () => {
    expect(toPlanParams({ ...DEFAULT_CONTROLS, to: '2027-05-01' }, TODAY).params).toEqual({ period: '3M', single: 'AVERAGE', reserve: 10 });
    const custom = (to: string) => toPlanParams({ ...DEFAULT_CONTROLS, period: 'CUSTOM', to }, TODAY);
    expect(custom('').error).toBe('Chọn ngày kết thúc của kỳ.');
    expect(custom('2026-12-21').error).toMatch(/từ hôm nay/);
    expect(custom('2027-12-22').error).toBeNull();
    expect(custom('2027-12-23').error).toMatch(/366 ngày/);
  });
  it('dự phòng 0–100', () => {
    for (const reserve of ['', '101']) expect(toPlanParams({ ...DEFAULT_CONTROLS, reserve }, TODAY).error).toMatch(/0 đến 100/);
    expect(toPlanParams({ ...DEFAULT_CONTROLS, reserve: '0' }, TODAY).params?.reserve).toBe(0);
  });
});

it('nhãn: khoảng, hết hàng, tên chi nhánh không lặp chữ', () => {
  expect(sliceLabel({ from: '2026-12-22', to: '2027-01-20' })).toBe('22/12 – 20/01');
  expect([runOutLabel(null, TODAY), runOutLabel(TODAY, TODAY), runOutLabel('2026-12-31', TODAY)]).toEqual(['–', 'Hôm nay', '31/12/2026']);
  expect([branchLabel('Quận 1'), branchLabel('Chi nhánh Quận 1')]).toEqual(['Chi nhánh Quận 1', 'Chi nhánh Quận 1']);
});

describe('gom đơn đặt hàng', () => {
  const line = (drugId: string, supplierId: string | null, need = 10, unitCost: number | null = 1000): OrderSourceLine => ({ drugId, drugName: drugId, vaccineName: `Vắc-xin ${drugId}`, need, unitCost, supplierId });
  it('mỗi nhà cung cấp một đơn; chưa có hoặc đã ngưng thì vào đơn cuối để chọn', () => {
    const orders = groupOrders([line('a', null), line('b', 's1'), line('c', 's2'), line('d', 's1'), line('e', 'da-ngung')], new Set(['s1', 's2']), 'kho');
    expect(orders.map((o) => [o.supplierId, o.lines.map((l) => l.drugId)])).toEqual([['s1', ['b', 'd']], ['s2', ['c']], ['', ['a', 'e']]]);
  });
  it('thành tiền và lỗi thiếu thông tin', () => {
    const [o] = groupOrders([line('a', 's1', 3, 500), line('b', 's1', 0, null)], new Set(['s1']), 'kho');
    expect(orderAmount(o!)).toBe(1500);
    expect(lineAmount({ ...o!.lines[0]!, quantity: '' })).toBe(0);
    expect(validateOrders([o!], TODAY)).toBe('Đơn 1: nhập số đặt của Vắc-xin b.');
    const full = { ...o!, lines: o!.lines.map((l) => ({ ...l, quantity: '2' })) };
    expect(validateOrders([full], TODAY)).toBeNull();
    expect(validateOrders([full, { ...full, supplierId: '' }], TODAY)).toBe('Đơn 2: chọn nhà cung cấp.');
    expect(validateOrders([{ ...full, warehouseId: '' }], TODAY)).toBe('Đơn 1: chọn kho nhận.');
    expect(validateOrders([{ ...full, expectedDate: '2026-12-01' }], TODAY)).toMatch(/từ hôm nay/);
  });
});

describe('cảnh báo thiếu hàng', () => {
  const dose = (key: string, drugId: string, plannedDate: string, doseNo = 1) => ({ key, drugId, vaccineName: drugId, doseNo, plannedDate });
  it('bán gói: lô hết hạn trước ngày của mũi thì không tính cho mũi đó', () => {
    const rows = packStockRows([dose('1', 'a', '2026-12-22'), dose('2', 'a', '2027-01-22', 2), dose('3', 'a', '2027-02-10', 3)], availability([{ drugId: 'a', sellable: 6, freeLots: [{ expiryDate: '2027-01-10', quantity: 5 }, { expiryDate: null, quantity: 1 }] }]));
    expect(rows.map((r) => [r.sellable, r.short])).toEqual([[6, false], [1, false], [1, true]]);
  });
  it('bán gói: mũi thứ k theo ngày là đủ khi k ≤ số còn bán được; bỏ mũi sau hạn giữ hàng', () => {
    const rows = packStockRows([dose('3', 'a', '2027-02-10', 3), dose('1', 'a', '2026-12-22'), dose('2', 'b', '2027-01-05'), dose('4', 'a', '2027-03-10', 4)], availability([{ drugId: 'a', sellable: 1 }, { drugId: 'b', sellable: 0 }]));
    expect(rows.map((r) => [r.key, r.short])).toEqual([['1', false], ['2', true], ['3', true]]);
    expect(shortVaccineCount(rows)).toBe(2);
  });
  it('tiêm lẻ: câu báo theo tồn; không kiểm được tồn thì không báo', () => {
    const singles = [{ drugId: 'a', name: 'Prevenar 13' }];
    expect(singleShortages(singles, availability([{ drugId: 'a', stock: 3, arrivalDate: '2027-01-05' }]))).toEqual([{ drugId: 'a', message: 'Prevenar 13 còn 3 liều, đều đang giữ cho gói đã bán.', arrivalDate: '2027-01-05' }]);
    expect(singleShortages(singles, availability([{ drugId: 'a' }]))[0]!.message).toBe('Prevenar 13 đã hết hàng.');
    expect(singleShortages(singles, availability([{ drugId: 'a', stock: 3, sellable: 1 }]))).toEqual([]);
    expect(singleShortages(singles, null)).toEqual([]);
  });
});

describe('bản in', () => {
  const now = new Date('2026-12-22T02:14:00Z');
  it('nhu cầu: mỗi dòng và dòng tổng đủ cột; ẩn chi nhánh khi công ty chỉ có một', () => {
    const plan = { from: TODAY, to: '2027-03-21', summary: { stock: 3, incoming: 10, pack: 14, single: 12, reserve: 3, order: 16 }, rows: [{ drugId: 'a', drugName: 'Prevenar 13', vaccineName: 'Phế cầu', stock: 3, expiring: 2, incoming: 10, incomingDate: '2027-01-05', pack: 14, single: 12, reserve: 3, order: 16, runOutDate: '2026-12-31' }] } as unknown as VaccinePlan;
    const spec = buildVaccinePlanPrintSpec(plan, null, now);
    expect(spec.subtitleLines).toEqual(['Từ 22/12/2026 đến 21/03/2027']);
    const [s] = spec.sections;
    expect(s!.rows[0]).toEqual(['Phế cầu\nPrevenar 13', '3\n2 sẽ hết hạn', '10\nvề 05/01/2027', '14', '12', '3', '16', '31/12/2026', 'Cần đặt']);
    expect(s!.totalRows![0]).toHaveLength(s!.columns.length);
  });
  it('dự toán: cột theo từng khoảng, số dự toán và chi nhánh ở đầu, ô ký người lập và người duyệt', () => {
    const e = { estimateNo: 'DT000004', from: TODAY, to: '2027-02-19', note: null, orderQuantity: 16, amount: 16_000, slices: [{ from: TODAY, to: '2027-01-20' }, { from: '2027-01-21', to: '2027-02-19' }], lines: [{ vaccineName: 'Phế cầu', drugName: 'Prevenar 13', sliceNeeds: [10, 9], reserve: 2, need: 21, supply: 5, orderQuantity: 16, unitCost: 1000, amount: 16_000 }] } as unknown as VaccineEstimateDetail;
    const spec = buildVaccineEstimatePrintSpec(e, 'Chi nhánh Quận 1', now);
    expect(spec).toMatchObject({ landscape: true, signatures: ['Người lập', 'Người duyệt'], subtitleLines: ['Số: DT000004', 'Từ 22/12/2026 đến 19/02/2027 · Chi nhánh Quận 1'] });
    const [s] = spec.sections;
    expect(s!.columns.map((c) => c.header).slice(2, 4)).toEqual(['22/12 – 20/01', '21/01 – 19/02']);
    expect(s!.rows[0]).toEqual(['1', 'Phế cầu\nPrevenar 13', '10', '9', '2', '21', '5', '16', '1.000', '16.000']);
    expect(s!.totalRows![0]).toHaveLength(s!.columns.length);
  });
});
