import { describe, expect, it } from 'vitest';
import type { PatientIndicatorTrendResponse, PatientVitalTrendItem } from '@nexamed/shared';
import { labPrintCharts, progressPatientLine, vitalPrintCharts } from './progress-print-model';

const TODAY = '2026-12-01';

const trend: PatientIndicatorTrendResponse = {
  code: 'CHOL',
  unit: 'mmol/L',
  name: 'Cholesterol toàn phần',
  multiBranch: false,
  points: [
    { itemId: 'a', orderNo: 'X1', signedAt: '2025-01-10T03:00:00.000Z', value: 6.2, valueText: '6.2', flag: 'HIGH', referenceText: '3,9 – 5,2', low: 3.9, high: 5.2, branchName: null, isOtherBranch: false, partnerName: null },
    { itemId: 'b', orderNo: 'X2', signedAt: '2026-09-15T03:00:00.000Z', value: 5.0, valueText: '5.0', flag: 'NORMAL', referenceText: '3,9 – 5,2', low: 3.9, high: 5.2, branchName: null, isOtherBranch: false, partnerName: null },
    { itemId: 'c', orderNo: 'X3', signedAt: '2026-11-30T03:00:00.000Z', value: 5.4, valueText: '5.4', flag: 'HIGH', referenceText: '3,9 – 5,2', low: 3.9, high: 5.2, branchName: null, isOtherBranch: false, partnerName: 'Lab ABC' },
  ],
};

describe('labPrintCharts', () => {
  it('chỉ lấy điểm trong khoảng; điểm cao có ▲; bảng mới nhất trước kèm nguồn', () => {
    const [chart] = labPrintCharts([trend], '12m', TODAY);
    expect(chart!.points.map((p) => p.valueLabel)).toEqual(['5,0', '5,4 ▲']);
    expect(chart!.rows).toEqual([
      ['30/11/2026', '5,4', 'Cao', 'Đối tác Lab ABC'],
      ['15/09/2026', '5,0', 'Bình thường', 'Phòng khám'],
    ]);
    expect(chart!.note).toBe('Khoảng tham chiếu 3,9 – 5,2');
    expect(labPrintCharts([trend], 'all', TODAY)[0]!.points).toHaveLength(3);
  });
  it('chỉ số không còn lần đo nào trong khoảng thì bỏ; phần tử chưa tải được bỏ qua', () => {
    expect(labPrintCharts([trend, undefined], '3m', TODAY)).toHaveLength(1);
    expect(labPrintCharts([{ ...trend, points: [trend.points[0]!] }, undefined], '12m', TODAY)).toEqual([]);
  });
});

const vital = (over: Partial<PatientVitalTrendItem>): PatientVitalTrendItem => ({
  id: 'v', encounterId: 'e', measuredAt: '2026-11-30T02:00:00.000Z', weightGram: null, heightMm: null, headCircumferenceMm: null, bpSystolic: null, bpDiastolic: null, temperatureC: null, pulse: null, spo2: null, encounterNo: null, doctorName: null, ...over,
});

describe('vitalPrintCharts', () => {
  const ranges = { pulse: { low: 60, high: 100 }, temperatureC: { low: 36, high: 38.5 }, spo2: { low: 95, high: null }, bpSystolic: { low: 90, high: 140 }, bpDiastolic: { low: 60, high: 90 } };
  const items = [vital({ id: 'n', measuredAt: '2026-11-30T02:00:00.000Z', pulse: 108, bpSystolic: 142, bpDiastolic: 88 }), vital({ id: 'o', measuredAt: '2026-10-01T02:00:00.000Z', pulse: 80, bpSystolic: 130, bpDiastolic: 84 })];
  it('mỗi đại lượng có số đo một biểu đồ; huyết áp có hai đường và đánh giá gộp', () => {
    const charts = vitalPrintCharts({ items, ranges }, '12m', TODAY);
    expect(charts.map((c) => c.key)).toEqual(['pulse', 'bp']);
    const bp = charts.find((c) => c.key === 'bp')!;
    expect(bp.second?.points).toHaveLength(2);
    expect(bp.heads).toEqual(['Ngày', 'Tâm thu', 'Tâm trương', 'Đánh giá']);
    expect(bp.rows[0]).toEqual(['30/11/2026', '142', '88', 'Cao']);
    expect(charts.find((c) => c.key === 'pulse')!.points.map((p) => p.valueLabel)).toEqual(['80', '108 ▲']);
  });
  it('trẻ em (không dải): không đánh giá, có ghi chú', () => {
    const [pulse] = vitalPrintCharts({ items, ranges: null }, 'all', TODAY);
    expect(pulse!.note).toContain('dưới 13 tuổi');
    expect(pulse!.rows.every((r) => r[2] === '—')).toBe(true);
  });
});

describe('progressPatientLine', () => {
  it('đủ thông tin: tên · giới · tuổi · mã', () => {
    expect(progressPatientLine({ name: 'Nguyễn Văn Hùng', gender: 'male', ageYears: 58, code: 'BN2611000172' })).toBe('Nguyễn Văn Hùng · Nam · 58 tuổi · Mã BN: BN2611000172');
  });
  it('thiếu giới hoặc tuổi: bỏ phần đó, không để dấu chấm thừa', () => {
    expect(progressPatientLine({ name: 'Lê Thu', gender: null, ageYears: null, code: 'BN1' })).toBe('Lê Thu · Mã BN: BN1');
    expect(progressPatientLine({ name: 'Lê Thu', gender: 'female', ageYears: null, code: 'BN1' })).toBe('Lê Thu · Nữ · Mã BN: BN1');
  });
});
