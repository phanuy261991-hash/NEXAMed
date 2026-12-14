import { describe, expect, it } from 'vitest';
import type { VaccineDoseItem } from '@nexamed/shared';
import { buildDosesRequest, emptyDoseRow, formatAge, formatInterval, isScheduleDirty, rowsFromDoses, validateDoseRows, type DoseRow } from './vaccine-schedule';

const dose = (over: Partial<VaccineDoseItem> & Pick<VaccineDoseItem, 'doseNo'>): VaccineDoseItem => ({
  id: `00000000-0000-4000-8000-00000000000${over.doseNo}`,
  isBooster: false,
  minAge: { value: 2, unit: 'MONTH' },
  recommendedAge: null,
  minInterval: null,
  note: null,
  ...over,
});

const row = (over: Partial<DoseRow> = {}): DoseRow => ({ ...emptyDoseRow(), minAgeValue: '2', ...over });

describe('vaccine-schedule', () => {
  it('hiển thị tuổi và khoảng cách bằng tiếng Việt, không có thì "—"', () => {
    expect(formatAge({ value: 2, unit: 'MONTH' })).toBe('2 tháng');
    expect(formatAge({ value: 6, unit: 'DAY' })).toBe('6 ngày');
    expect(formatAge({ value: 5, unit: 'YEAR' })).toBe('5 tuổi');
    expect(formatAge(null)).toBe('—');
    expect(formatInterval({ value: 4, unit: 'WEEK' })).toBe('4 tuần');
    expect(formatInterval(null)).toBe('—');
  });

  it('hàng từ lịch đã lưu → hàng nhập → yêu cầu gửi đi giữ nguyên nội dung và đánh số lại theo thứ tự', () => {
    const saved = [
      dose({ doseNo: 2, minAge: { value: 3, unit: 'MONTH' }, minInterval: { value: 4, unit: 'WEEK' } }),
      dose({ doseNo: 1 }),
      dose({ doseNo: 3, isBooster: true, minAge: { value: 18, unit: 'MONTH' }, recommendedAge: { value: 18, unit: 'MONTH' }, minInterval: { value: 6, unit: 'MONTH' }, note: 'Nhắc lại' }),
    ];
    const rows = rowsFromDoses(saved);
    expect(rows.map((r) => r.minAgeValue)).toEqual(['2', '3', '18']);
    const request = buildDosesRequest(rows, 7);
    expect(request.version).toBe(7);
    expect(request.doses.map((d) => d.doseNo)).toEqual([1, 2, 3]);
    expect(request.doses[1]!.minInterval).toEqual({ value: 4, unit: 'WEEK' });
    expect(request.doses[2]).toMatchObject({ isBooster: true, recommendedAge: { value: 18, unit: 'MONTH' }, note: 'Nhắc lại' });
    expect(validateDoseRows(rows)).toEqual([]);
  });

  it('mũi 1 không có khoảng cách: dù ô còn chữ cũng không gửi, và báo lỗi cho người dùng sửa', () => {
    const rows = [row({ intervalValue: '4' })];
    expect(validateDoseRows(rows)).toEqual([{ doseNo: 1, message: 'Mũi 1 không có khoảng cách so với mũi trước.' }]);
    expect(buildDosesRequest(rows, 1).doses[0]!.minInterval).toBeNull();
  });

  it('báo đúng mũi sai: thiếu tuổi, khuyến nghị nhỏ hơn tối thiểu, tuổi giảm dần, cơ bản sau nhắc lại, khoảng cách không phải số', () => {
    expect(validateDoseRows([row({ minAgeValue: '' })])[0]).toMatchObject({ doseNo: 1 });
    expect(validateDoseRows([row({ minAgeValue: '4', recommendedAgeValue: '2' })])[0]!.message).toContain('khuyến nghị');
    const decreasing = validateDoseRows([row({ minAgeValue: '6' }), row({ minAgeValue: '3' })]);
    expect(decreasing).toEqual([{ doseNo: 2, message: 'Tuổi tối thiểu không được nhỏ hơn mũi 1.' }]);
    const boosterFirst = validateDoseRows([row({ isBooster: true }), row({ isBooster: false, minAgeValue: '3' })]);
    expect(boosterFirst[0]).toEqual({ doseNo: 2, message: 'Mũi cơ bản phải đứng trước các mũi nhắc lại.' });
    expect(validateDoseRows([row(), row({ minAgeValue: '3', intervalValue: 'abc' })])[0]!.message).toContain('Cách mũi trước');
  });

  it('so tuổi theo ngày thật: 18 tháng lớn hơn 1 tuổi nhưng 12 tháng thì không nhỏ hơn 1 tuổi', () => {
    expect(validateDoseRows([row({ minAgeValue: '12', minAgeUnit: 'MONTH' }), row({ minAgeValue: '1', minAgeUnit: 'YEAR' })])).toEqual([]);
    expect(validateDoseRows([row({ minAgeValue: '18', minAgeUnit: 'MONTH' }), row({ minAgeValue: '1', minAgeUnit: 'YEAR' })])).toHaveLength(1);
  });

  it('nhận ra bảng đã sửa so với lịch đã lưu', () => {
    const saved = [dose({ doseNo: 1 }), dose({ doseNo: 2, minAge: { value: 3, unit: 'MONTH' }, minInterval: { value: 4, unit: 'WEEK' } })];
    const rows = rowsFromDoses(saved);
    expect(isScheduleDirty(rows, saved)).toBe(false);
    expect(isScheduleDirty([...rows, emptyDoseRow(rows[1])], saved)).toBe(true);
    expect(isScheduleDirty(rows.map((r, i) => (i === 1 ? { ...r, note: 'ghi chú' } : r)), saved)).toBe(true);
    expect(isScheduleDirty(rows.slice(0, 1), saved)).toBe(true);
  });

  it('hàng mới nối tiếp giữ đơn vị của hàng trước', () => {
    const next = emptyDoseRow(row({ minAgeUnit: 'YEAR', intervalUnit: 'MONTH' }));
    expect(next.minAgeUnit).toBe('YEAR');
    expect(next.intervalUnit).toBe('MONTH');
    expect(next.minAgeValue).toBe('');
  });
});
