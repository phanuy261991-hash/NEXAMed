import { describe, expect, it } from 'vitest';
import {
  closeCareEpisodeRequestSchema,
  compareUltrasound,
  datingDueDate,
  datingInputSchema,
  defaultFetusNames,
  formatGestationalAge,
  gestationalDaysOn,
  toPregnancyPrint,
  toPregnancyRecord,
  toPregnancyTag,
  ultrasoundToleranceDays,
  updatePregnancyEpisodeRequestSchema,
} from './pregnancy-episode';
import { resolvePara } from './obgyn-history';

const none = { referenceDays: null, embryoDay: null };
const days = (weeks: number, rest = 0) => weeks * 7 + rest;

describe('ngày dự sinh và tuổi thai', () => {
  it('năm cách tính, qua năm và năm nhuận', () => {
    expect(datingDueDate({ ...none, method: 'LMP', referenceOn: '2026-08-25' })).toBe('2027-06-01');
    expect(datingDueDate({ ...none, method: 'ULTRASOUND', referenceOn: '2026-11-16', referenceDays: days(10, 5) })).toBe('2027-06-09');
    expect(datingDueDate({ ...none, method: 'IUI', referenceOn: '2026-10-12' })).toBe('2027-07-05');
    expect(datingDueDate({ ...none, method: 'EMBRYO_TRANSFER', referenceOn: '2026-10-14', embryoDay: 5 })).toBe('2027-07-02');
    expect(datingDueDate({ ...none, method: 'EMBRYO_TRANSFER', referenceOn: '2026-10-14', embryoDay: 3 })).toBe('2027-07-04');
    expect(datingDueDate({ ...none, method: 'LMP', referenceOn: '2027-06-10' })).toBe('2028-03-16');
    expect(datingDueDate({ ...none, method: 'UNKNOWN', referenceOn: null })).toBeNull();
    expect(datingDueDate({ ...none, method: 'ULTRASOUND', referenceOn: '2026-11-16' })).toBeNull();
  });

  it('tuổi thai ở một ngày và cách đọc', () => {
    expect(formatGestationalAge(gestationalDaysOn('2027-06-09', '2026-12-28'))).toBe('16 tuần 5 ngày');
    expect(gestationalDaysOn('2027-06-01', '2026-08-25')).toBe(0);
    expect(formatGestationalAge(147)).toBe('21 tuần');
  });

  it('mức lệch siêu âm cho phép đổi đúng ở từng ranh giới tuần thai', () => {
    const cases: [number, number][] = [[days(8, 6), 5], [days(9), 7], [days(15, 6), 7], [days(16), 10], [days(21, 6), 10], [days(22), 14], [days(27, 6), 14], [days(28), 21], [days(38), 21]];
    for (const [at, tolerance] of cases) expect(ultrasoundToleranceDays(at), String(at)).toBe(tolerance);
  });

  it('chỉ gợi ý đổi khi đang theo kinh cuối và lệch QUÁ mức', () => {
    const lmp = { method: 'LMP' as const, dueDate: '2027-06-01' };
    expect(compareUltrasound(lmp, { referenceOn: '2026-11-16', dueDate: '2027-06-09' })).toEqual({ differenceDays: 8, toleranceDays: 7, suggestChange: true });
    expect(compareUltrasound(lmp, { referenceOn: '2026-11-16', dueDate: '2027-06-08' })).toEqual({ differenceDays: 7, toleranceDays: 7, suggestChange: false });
    expect(compareUltrasound(lmp, { referenceOn: '2026-11-16', dueDate: '2027-05-20' })).toMatchObject({ differenceDays: 12, suggestChange: true });
    expect(compareUltrasound({ ...lmp, method: 'EMBRYO_TRANSFER' }, { referenceOn: '2026-11-16', dueDate: '2027-07-01' })).toMatchObject({ toleranceDays: null, suggestChange: false });
  });
});

describe('nhãn và dòng in', () => {
  const p = { dueDate: '2027-06-09', fetusCount: 1, riskLevel: 'HIGH' };
  it('từ 42 tuần thì ngừng tuổi thai, chuyển sang nhắc', () => {
    expect(toPregnancyTag(p, '2026-12-28')).toEqual({ gestationalDays: 117, overdue: false, fetusCount: 1, highRisk: true });
    expect(toPregnancyTag(p, '2027-06-22')).toMatchObject({ gestationalDays: 293, overdue: false });
    expect(toPregnancyTag(p, '2027-06-23')).toMatchObject({ gestationalDays: null, overdue: true });
    expect(toPregnancyTag({ ...p, dueDate: null, riskLevel: null }, '2026-12-28')).toEqual({ gestationalDays: null, overdue: false, fetusCount: 1, highRisk: false });
    expect(toPregnancyTag(p, '2026-08-01').gestationalDays).toBeNull();
  });

  it('dòng in tính ở ngày khám; hết thai kỳ, quá 42 tuần thì không in; thiếu quyền thì không có ngày dự sinh', () => {
    const open = { dueDate: '2027-06-09', closedOn: null };
    expect(toPregnancyPrint(open, '2026-12-28', true)).toEqual({ gestationalDays: 117, dueDate: '2027-06-09' });
    expect(toPregnancyPrint(open, '2026-12-28', false)).toEqual({ gestationalDays: 117, dueDate: null });
    expect(toPregnancyPrint({ ...open, closedOn: '2027-06-02' }, '2027-06-02', true)).toBeNull();
    expect(toPregnancyPrint({ ...open, closedOn: '2027-06-02' }, '2027-06-01', true)).not.toBeNull();
    expect(toPregnancyPrint(open, '2027-06-23', true)).toBeNull();
    expect(toPregnancyPrint({ dueDate: null, closedOn: null }, '2026-12-28', true)).toBeNull();
    expect(toPregnancyPrint(null, '2026-12-28', true)).toBeNull();
  });
});

describe('kết thúc thai kỳ', () => {
  const base = { closedOn: '2027-06-02', closeNote: null };
  const infant = { weightGram: 3150, living: true };
  it('ghi một lần mang thai; đa thai ghi cân nặng từng bé vào ghi chú; phá thai luôn hạn chế', () => {
    expect(toPregnancyRecord({ ...base, outcome: 'TERM', deliveryMethod: 'CESAREAN', infants: [infant] }, 273, [])).toEqual({
      year: 2027, outcome: 'TERM', gestationalWeeks: 39, deliveryMethod: 'CESAREAN', abortionMethod: null, infantCount: 1, infantWeightGram: 3150, livingCount: 1, note: null, restricted: false,
    });
    expect(toPregnancyRecord({ ...base, outcome: 'PRETERM', closeNote: 'Theo dõi thêm', infants: [{ weightGram: 2400, living: true }, { weightGram: null, living: false }] }, 250, ['Bé trên', 'Bé dưới'])).toMatchObject({
      infantCount: 2, livingCount: 1, infantWeightGram: null, note: 'Bé trên 2.400 g. Theo dõi thêm',
    });
    expect(toPregnancyRecord({ ...base, outcome: 'ABORTION', abortionMethod: 'MEDICAL' }, 3, [])).toMatchObject({ outcome: 'ABORTION', abortionMethod: 'MEDICAL', restricted: true, gestationalWeeks: null, infantCount: null, livingCount: null });
    for (const outcome of ['TRANSFERRED', 'LOST'] as const) expect(toPregnancyRecord({ ...base, outcome }, 100, [])).toBeNull();
  });

  it('thông tin không hợp với kết quả thì từ chối', () => {
    const ok = (v: object) => closeCareEpisodeRequestSchema.safeParse({ ...base, version: 1, ...v }).success;
    expect(ok({ outcome: 'TERM', infants: [infant] })).toBe(true);
    expect(ok({ outcome: 'TERM' })).toBe(false);
    expect(ok({ outcome: 'MISCARRIAGE', infants: [infant] })).toBe(false);
    expect(ok({ outcome: 'MISCARRIAGE', abortionMethod: 'MEDICAL' })).toBe(false);
    expect(ok({ outcome: 'LOST', transferTo: 'BV' })).toBe(false);
    expect(ok({ outcome: 'TRANSFERRED', transferTo: 'BV Hùng Vương' })).toBe(true);
    expect(ok({})).toBe(false);
  });
});

describe('dữ liệu nhập', () => {
  it('cách tính phải đủ đúng ô của nó', () => {
    const ok = (v: object) => datingInputSchema.safeParse({ referenceOn: '2026-11-16', ...none, ...v }).success;
    expect(ok({ method: 'LMP' })).toBe(true);
    expect(ok({ method: 'LMP', referenceDays: 70 })).toBe(false);
    expect(ok({ method: 'ULTRASOUND' })).toBe(false);
    expect(ok({ method: 'EMBRYO_TRANSFER', embryoDay: 4 })).toBe(false);
    expect(ok({ method: 'UNKNOWN' })).toBe(false);
    expect(ok({ method: 'UNKNOWN', referenceOn: null })).toBe(true);
  });

  it('đa thai phải đủ tên, không trùng; một thai không có tên', () => {
    const ok = (v: object) => updatePregnancyEpisodeRequestSchema.safeParse({ fetusCount: 1, fetusNames: [], chorionicity: null, note: null, version: 1, ...v }).success;
    expect(ok({})).toBe(true);
    expect(ok({ fetusCount: 2, fetusNames: defaultFetusNames(2), chorionicity: 'DCDA' })).toBe(true);
    expect(ok({ fetusCount: 2, fetusNames: ['Thai A'] })).toBe(false);
    expect(ok({ fetusCount: 2, fetusNames: ['Thai A', 'thai a'] })).toBe(false);
    expect(ok({ chorionicity: 'DCDA' })).toBe(false);
  });
});

describe('PARA khi có lần tự ghi', () => {
  const manual = { term: 1, preterm: 0, abortion: 0, living: 1 };
  const row = (careEpisodeId: string | null) => ({ outcome: 'TERM' as const, livingCount: 1, careEpisodeId });
  it('chỉ có lần tự ghi thì cộng vào bốn số gõ tay; có lần ghi tay thì tính từ danh sách', () => {
    expect(resolvePara([], manual)).toEqual(manual);
    expect(resolvePara([row('e')], manual)).toEqual({ term: 2, preterm: 0, abortion: 0, living: 2 });
    expect(resolvePara([row(null), row('e')], manual)).toEqual({ term: 2, preterm: 0, abortion: 0, living: 2 });
    expect(resolvePara([row(null)], manual)).toEqual({ term: 1, preterm: 0, abortion: 0, living: 1 });
    expect(resolvePara([row('e')], null)).toEqual({ term: 1, preterm: 0, abortion: 0, living: 1 });
  });
});
