import { describe, expect, it } from 'vitest';
import type { BirthHistory } from '@nexamed/shared';
import { isPediatricVisit, recordBirthRows, vaccineCountsUntil } from './child-history';

const birth = (over: Partial<BirthHistory> = {}): BirthHistory =>
  ({ gestationalAgeWeeks: 39, deliveryMethodName: 'Sinh thường', birthWeightGram: 3200, birthLengthMm: 500, birthHeadCircumferenceMm: 340, apgar1: 8, apgar5: 9, note: null, ...over }) as BirthHistory;

describe('tiền sử nhi ở tab Hồ sơ bệnh án (#348)', () => {
  it('dưới 16 tuổi LÚC KHÁM mới là bệnh nhi', () => {
    expect(isPediatricVisit('2010-12-24', '2026-12-23T03:00:00.000Z')).toBe(true);
    expect(isPediatricVisit('2010-12-24', '2026-12-24T03:00:00.000Z')).toBe(false);
  });

  it('6 ô tiền sử sinh, bỏ ghi chú trống; không có gì thì không hiện', () => {
    expect(recordBirthRows(birth()).map((r) => `${r.label}: ${r.value}`)).toEqual(['Tuổi thai: 39 tuần', 'Cách sinh: Sinh thường', 'Cân nặng: 3,2 kg', 'Chiều dài: 50 cm', 'Vòng đầu: 34 cm', 'Apgar: 8/9']);
    expect(recordBirthRows(birth({ note: 'Vàng da' })).at(-1)).toMatchObject({ label: 'Ghi chú', value: 'Vàng da' });
    expect(recordBirthRows(null)).toEqual([]);
    expect(recordBirthRows(birth({ gestationalAgeWeeks: null, deliveryMethodName: null, birthWeightGram: null, birthLengthMm: null, birthHeadCircumferenceMm: null, apgar1: null, apgar5: null }))).toEqual([]);
  });

  it('đếm mũi tới HẾT ngày khám giờ Việt Nam, vắc-xin tiêm trước đứng trước', () => {
    const visit = '2026-12-24T01:00:00.000Z';
    const records = [
      { vaccineName: 'Sởi', administeredAt: '2026-12-24T17:00:00.000Z' }, // 00:00 ngày 25 giờ Việt Nam
      { vaccineName: '6 trong 1', administeredAt: '2026-12-24T16:59:00.000Z' },
      { vaccineName: '6 trong 1', administeredAt: '2026-05-01T02:00:00.000Z' },
      { vaccineName: 'Lao', administeredAt: '2026-02-01T02:00:00.000Z' },
    ];
    expect(vaccineCountsUntil(records, visit)).toEqual([
      { vaccineName: 'Lao', doses: 1 },
      { vaccineName: '6 trong 1', doses: 2 },
    ]);
  });
});
