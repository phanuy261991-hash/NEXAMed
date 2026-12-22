import { describe, expect, it } from 'vitest';
import { completeAgeGroups, notGivenMoney, summarizeDosesByBranch, summarizeDosesByVaccine, summarizeDoseTotals, type VaccinationDoseCount } from './vaccination-report-math';

const row = (vaccineId: string, doseNo: number, kind: 'PACK' | 'SINGLE', branchId: string, count: number): VaccinationDoseCount => ({ vaccineId, vaccineName: `VX ${vaccineId}`, doseNo, kind, branchId, count });
const rows = [row('a', 1, 'PACK', 'b1', 3), row('a', 4, 'SINGLE', 'b1', 1), row('a', 5, 'PACK', 'b2', 2), row('b', 2, 'SINGLE', 'b1', 7), row('c', 3, 'PACK', 'b1', 7)];

describe('báo cáo tiêm chủng — số mũi', () => {
  it('theo vắc-xin: từ mũi 4 gộp chung, tổng các mũi = trong gói + tiêm lẻ, nhiều nhất trước rồi theo tên', () => {
    const out = summarizeDosesByVaccine(rows);
    expect(out.map((v) => v.vaccineId)).toEqual(['b', 'c', 'a']);
    expect(out[2]).toMatchObject({ dose1: 3, dose2: 0, dose3: 0, dose4Plus: 3, pack: 5, single: 1, total: 6 });
    for (const v of out) expect(v.dose1 + v.dose2 + v.dose3 + v.dose4Plus).toBe(v.total);
  });

  it('theo chi nhánh: giữ thứ tự, chi nhánh không có mũi vẫn hiện 0, tổng khớp', () => {
    const out = summarizeDosesByBranch(rows, ['b1', 'b2', 'b3']);
    expect(out).toEqual([
      { branchId: 'b1', pack: 10, single: 8, total: 18 },
      { branchId: 'b2', pack: 2, single: 0, total: 2 },
      { branchId: 'b3', pack: 0, single: 0, total: 0 },
    ]);
  });

  it('tổng: tỉ lệ, trung bình mỗi người, so kỳ trước; mẫu số 0 → null', () => {
    expect(summarizeDoseTotals(rows, 8, 16)).toEqual({ pack: 12, single: 8, total: 20, patients: 8, previousTotal: 16, changePercent: 25, packPercent: 60, singlePercent: 40, dosesPerPatient: 2.5 });
    expect(summarizeDoseTotals([], 0, 0)).toMatchObject({ total: 0, changePercent: null, packPercent: null, dosesPerPatient: null });
  });

  it('nhóm tuổi: luôn đủ 6 nhóm đúng thứ tự', () => {
    const out = completeAgeGroups([{ group: 'FROM_18Y', patients: 1, doses: 1 }, { group: 'M2_TO_12M', patients: 2, doses: 3 }]);
    expect(out.map((g) => g.group)).toEqual(['UNDER_2M', 'M2_TO_12M', 'M12_TO_24M', 'Y2_TO_5Y', 'Y6_TO_17Y', 'FROM_18Y']);
    expect(out[1]).toEqual({ group: 'M2_TO_12M', patients: 2, doses: 3, percent: 75 });
    expect(completeAgeGroups([])[0]!.percent).toBeNull();
  });
});

describe('tiền của mũi không tiêm', () => {
  const line = { invoiceStatus: 'PAID' as const, lineNet: 300_000, refundedAmount: 0 };
  it('mũi trong gói trả về gói; mũi lẻ chưa có hoá đơn, chưa thu hoặc 0 đồng → chưa thu tiền', () => {
    expect(notGivenMoney('PACK', null)).toEqual({ state: 'RETURNED_TO_PACK', amount: null });
    expect(notGivenMoney('SINGLE', null).state).toBe('NOT_COLLECTED');
    expect(notGivenMoney('SINGLE', { ...line, invoiceStatus: 'UNPAID' }).state).toBe('NOT_COLLECTED');
    expect(notGivenMoney('SINGLE', { ...line, invoiceStatus: 'CANCELLED' }).state).toBe('NOT_COLLECTED');
    expect(notGivenMoney('SINGLE', { ...line, lineNet: 0 }).state).toBe('NOT_COLLECTED');
  });
  it('đã thu → chờ hoàn phần còn lại; hoàn đủ hoặc hoá đơn đã hoàn trọn → đã hoàn', () => {
    expect(notGivenMoney('SINGLE', line)).toEqual({ state: 'PENDING', amount: 300_000 });
    expect(notGivenMoney('SINGLE', { ...line, refundedAmount: 300_000 })).toEqual({ state: 'REFUNDED', amount: 300_000 });
    expect(notGivenMoney('SINGLE', { ...line, invoiceStatus: 'REFUNDED', refundedAmount: 300_000 })).toEqual({ state: 'REFUNDED', amount: 300_000 });
    expect(notGivenMoney('SINGLE', { ...line, invoiceStatus: 'REFUNDED' })).toEqual({ state: 'REFUNDED', amount: 300_000 });
  });
});
