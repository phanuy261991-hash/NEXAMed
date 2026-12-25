import { describe, expect, it } from 'vitest';
import { buildSeasonTable, icdBlockDisplayName, sameDateLastYear, seasonPreviousState, type SeasonRaw } from './clinical-season-math';

const raw = (month: string, code: string, visits: number): SeasonRaw => ({ month, code, name: `Nhóm ${code}`, visits });
const base = { months: ['2026-01', '2026-02'], withoutDiagnosis: 0, limit: 2, minPrevious: 10, previousState: 'FULL' as const };

describe('cùng kỳ năm trước', () => {
  it('lùi đúng một năm, 29/02 về 28/02', () => {
    expect(sameDateLastYear('2026-12-25')).toBe('2025-12-25');
    expect(sameDateLastYear('2028-02-29')).toBe('2027-02-28');
  });

  it('chưa có lượt nào, có sau cùng kỳ, có giữa kỳ, có từ đầu kỳ (chừa 14 ngày nghỉ lễ)', () => {
    const state = (first: string | null) => seasonPreviousState('2025-01-01', '2025-12-25', first);
    expect(state(null)).toBe('NONE');
    expect(state('2025-12-26')).toBe('NONE');
    expect(state('2025-01-16')).toBe('PARTIAL');
    expect(state('2025-01-15')).toBe('FULL');
    expect(state('2020-05-01')).toBe('FULL');
  });
});

describe('buildSeasonTable', () => {
  const current = [raw('2026-01', 'A', 30), raw('2026-02', 'A', 10), raw('2026-02', 'B', 25), raw('2026-01', 'C', 5), raw('2026-01', 'D', 3)];
  const previous = [raw('2025-01', 'A', 40), raw('2025-02', 'B', 20), raw('2025-02', 'C', 1), raw('2025-01', 'E', 7)];

  it('ghép tháng năm trước vào đúng cột, xếp nhiều trước, gộp phần còn lại, dòng cộng khớp', () => {
    const t = buildSeasonTable({ ...base, current, previous });
    expect(t.rows.map((r) => r.code)).toEqual(['A', 'B']);
    expect(t.rows[0]).toMatchObject({ months: [30, 10], previousMonths: [40, 0], total: 40, previousTotal: 40, changePercent: 0 });
    // C, D và E (E chỉ có ở năm trước) vào "Nhóm khác" để tổng cùng kỳ không thiếu.
    expect(t.other).toMatchObject({ groupCount: 3, months: [8, 0], previousMonths: [7, 1], total: 8, previousTotal: 8 });
    expect(t.totals).toMatchObject({ months: [38, 35], total: 73, previousTotal: 68, changePercent: 7.4 });
    expect(t.rows.reduce((s, r) => s + r.total, 0) + t.other!.total).toBe(t.totals.total);
  });

  it('tóm tắt: tháng đông nhất, nhóm nhiều nhất; nhóm tăng nhiều nhất bỏ qua nhóm quá ít lượt ở cùng kỳ (C: 1 → 5)', () => {
    const { summary } = buildSeasonTable({ ...base, current, previous });
    expect(summary.peakMonth).toEqual({ month: '2026-01', visits: 38 });
    expect(summary.topGroup).toEqual({ name: 'Nhóm A', percent: 54.8 });
    expect(summary.fastestGroup).toEqual({ name: 'Nhóm B', changePercent: 25 });
  });

  it('năm trước chỉ có một phần kỳ: giữ số lượt nhưng không tính thay đổi; chưa có thì null', () => {
    const partial = buildSeasonTable({ ...base, previousState: 'PARTIAL', current, previous });
    expect(partial.totals).toMatchObject({ previousTotal: 68, changePercent: null });
    expect(partial.summary.fastestGroup).toBeNull();
    const none = buildSeasonTable({ ...base, previousState: 'NONE', current, previous: [] });
    expect(none.totals).toMatchObject({ previousTotal: null, previousMonths: null, changePercent: null });
  });

  it('không giới hạn (Excel) thì không có dòng gộp; không có lượt nào thì tóm tắt rỗng', () => {
    expect(buildSeasonTable({ ...base, limit: null, current, previous }).other).toBeNull();
    const empty = buildSeasonTable({ ...base, current: [], previous: [] });
    expect(empty.rows).toEqual([]);
    expect(empty.summary).toMatchObject({ visits: 0, peakMonth: null, topGroup: null, fastestGroup: null });
  });
});

it('bỏ phần chú trong ngoặc vuông ở cuối tên khối', () => {
  expect(icdBlockDisplayName('Bệnh sốt virus và sốt xuất huyết virus do tiết túc truyền [virus arbo]')).toBe('Bệnh sốt virus và sốt xuất huyết virus do tiết túc truyền');
  expect(icdBlockDisplayName('Cúm và viêm phổi')).toBe('Cúm và viêm phổi');
});
