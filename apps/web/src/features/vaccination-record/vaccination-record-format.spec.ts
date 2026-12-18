import { describe, expect, it } from 'vitest';
import type { VaccinationNextDose } from '@nexamed/shared';
import { nextDoseFromText, observedMinutes, remainingMinutes } from './vaccination-record-format';

const at = '2026-12-18T02:15:00.000Z';
const base: VaccinationNextDose = {
  vaccineId: '00000000-0000-4000-8000-000000000001',
  vaccineName: 'Sởi',
  doseNo: 1,
  doseCount: 2,
  fromDate: '2026-12-30',
  basis: 'MIN_AGE',
  minAge: { value: 9, unit: 'MONTH' },
  minInterval: null,
  previousDoseNo: null,
  status: 'SOON',
};

describe('vaccination-record-format', () => {
  it('đếm phút đã theo dõi / còn lại', () => {
    expect(observedMinutes(at, '2026-12-18T02:50:30.000Z')).toBe(35);
    expect(remainingMinutes(at, 30, new Date('2026-12-18T02:35:10.000Z').getTime())).toBe(10);
    expect(remainingMinutes(at, 30, new Date('2026-12-18T02:46:00.000Z').getTime())).toBe(0);
  });

  it('"Từ ngày" theo tuổi tối thiểu hoặc khoảng cách', () => {
    expect(nextDoseFromText(base)).toEqual({ main: 'Từ 9 tháng tuổi', sub: '30/12/2026' });
    expect(nextDoseFromText({ ...base, minAge: { value: 0, unit: 'DAY' } }).main).toBe('Từ sơ sinh');
    expect(nextDoseFromText({ ...base, doseNo: 2, basis: 'INTERVAL', minInterval: { value: 4, unit: 'WEEK' }, previousDoseNo: 1, fromDate: '2026-12-12' })).toEqual({
      main: '12/12/2026',
      sub: 'cách mũi 1 từ 4 tuần',
    });
  });
});
