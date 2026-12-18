import { describe, expect, it } from 'vitest';
import { suggestNextVaccineDoses, type NextDoseVaccineInput } from './vaccination-book';

const m = (value: number) => ({ value, unit: 'MONTH' as const });
const hexa: NextDoseVaccineInput = {
  vaccineId: 'hexa',
  vaccineName: '6 trong 1',
  doses: [
    { doseNo: 1, minAge: m(2), recommendedAge: m(3), minInterval: null },
    { doseNo: 2, minAge: m(3), recommendedAge: null, minInterval: { value: 4, unit: 'WEEK' } },
    { doseNo: 3, minAge: m(4), recommendedAge: null, minInterval: { value: 4, unit: 'WEEK' } },
  ],
};
const mmr: NextDoseVaccineInput = {
  vaccineId: 'mmr',
  vaccineName: 'Sởi – Quai bị – Rubella',
  doses: [
    { doseNo: 1, minAge: m(9), recommendedAge: null, minInterval: null },
    { doseNo: 2, minAge: m(15), recommendedAge: null, minInterval: { value: 1, unit: 'MONTH' } },
  ],
};
const base = { dob: '2026-06-01', soonDays: 30, vaccines: [hexa, mmr] };

describe('suggestNextVaccineDoses', () => {
  it('chưa tiêm mũi nào: mũi 1 đã đến tuổi → Đến hạn; vắc-xin còn xa tuổi tối thiểu → không gợi ý', () => {
    const rows = suggestNextVaccineDoses({ ...base, today: '2026-08-10', records: [] });
    expect(rows).toEqual([expect.objectContaining({ vaccineId: 'hexa', doseNo: 1, doseCount: 3, fromDate: '2026-08-01', basis: 'MIN_AGE', status: 'DUE', previousDoseNo: null })]);
  });

  it('quá tuổi khuyến nghị → Quá hạn; mũi 1 sắp đến tuổi trong số ngày báo → Sắp đến', () => {
    const rows = suggestNextVaccineDoses({ ...base, today: '2027-02-10', records: [] });
    expect(rows.map((r) => [r.vaccineId, r.status, r.fromDate])).toEqual([
      ['hexa', 'OVERDUE', '2026-08-01'],
      ['mmr', 'SOON', '2027-03-01'],
    ]);
  });

  it('đã tiêm mũi 1: mũi 2 tính từ khoảng cách khi muộn hơn tuổi tối thiểu', () => {
    const rows = suggestNextVaccineDoses({ ...base, today: '2026-09-10', records: [{ vaccineId: 'hexa', doseNo: 1, date: '2026-08-20' }] });
    expect(rows).toEqual([expect.objectContaining({ vaccineId: 'hexa', doseNo: 2, fromDate: '2026-09-17', basis: 'INTERVAL', previousDoseNo: 1, status: 'SOON' })]);
  });

  it('đã bắt đầu nhưng mũi sau còn xa → Chưa đến (vẫn hiện); tuổi tối thiểu muộn hơn khoảng cách → theo tuổi', () => {
    const rows = suggestNextVaccineDoses({ ...base, today: '2027-03-10', records: [{ vaccineId: 'mmr', doseNo: 1, date: '2027-03-05' }] });
    const mmrRow = rows.find((r) => r.vaccineId === 'mmr');
    expect(mmrRow).toMatchObject({ doseNo: 2, fromDate: '2027-09-01', basis: 'MIN_AGE', status: 'LATER' });
    expect(rows[rows.length - 1]?.vaccineId).toBe('mmr');
  });

  it('đủ mũi → không gợi ý; mũi ghi lệch thứ tự lấy mũi cao nhất', () => {
    const records = [
      { vaccineId: 'hexa', doseNo: 3, date: '2026-12-01' },
      { vaccineId: 'mmr', doseNo: 2, date: '2027-01-01' },
    ];
    expect(suggestNextVaccineDoses({ ...base, today: '2027-02-01', records })).toEqual([]);
  });

  it('vắc-xin không có lịch mũi → bỏ qua', () => {
    expect(suggestNextVaccineDoses({ ...base, vaccines: [{ vaccineId: 'x', vaccineName: 'X', doses: [] }], today: '2027-01-01', records: [] })).toEqual([]);
  });
});
