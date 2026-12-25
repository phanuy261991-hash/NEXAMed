import { describe, expect, it } from 'vitest';
import type { ClinicalSeasonReport } from '@nexamed/shared';
import { formatChange, heatLevel, monthColumnLabels, parseClinicalTab, seasonSeriesNames } from './clinical-model';
import { buildClinicalSeasonPrintSpec } from './clinical-print-builders';

describe('mô hình Mùa bệnh (#352)', () => {
  it('bậc màu so trong cùng hàng: ít nhất 0, nhiều nhất 4; các tháng bằng nhau thì không tô', () => {
    const row = [14, 18, 31, 58, 72];
    expect(row.map((v) => heatLevel(v, row))).toEqual([0, 0, 1, 3, 4]);
    expect(heatLevel(5, [5, 5])).toBe(0);
    expect(heatLevel(5, [5])).toBe(0);
  });

  it('thay đổi có dấu, chưa so được thì gạch', () => {
    expect([9.1, -7.1, 0, null].map(formatChange)).toEqual(['+9,1%', '−7,1%', '0%', '—']);
  });

  it('nhãn cột và tên đường: một năm ghi gọn, vắt hai năm ghi kèm năm (không trùng nhãn)', () => {
    expect(monthColumnLabels(['2026-01', '2026-12'])).toEqual(['T1', 'T12']);
    expect(monthColumnLabels(['2025-12', '2026-12'])).toEqual(['T12/25', 'T12/26']);
    expect(seasonSeriesNames(['2026-01', '2026-02'])).toMatchObject({ current: 'Năm 2026', previousShort: '2025' });
    expect(seasonSeriesNames(['2025-12', '2026-01']).current).toBe('Kỳ này');
  });

  it('?tab=season mở đúng tab; mã lạ về tab đầu', () => {
    expect(parseClinicalTab('season')).toBe('season');
    expect(parseClinicalTab('services')).toBe('diagnoses');
  });
});

describe('bản in Mùa bệnh', () => {
  const counts = { months: [3, 5], previousMonths: [1, 4], total: 8, previousTotal: 5, changePercent: 60 };
  const report: ClinicalSeasonReport = {
    generatedAt: '2026-12-25T03:00:00.000Z',
    from: '2026-01-01',
    to: '2026-02-28',
    branchCount: 1,
    ageGroup: 'UNDER_16Y',
    groupBy: 'BLOCK',
    months: ['2026-01', '2026-02'],
    previous: { from: '2025-01-01', to: '2025-02-28', state: 'FULL', firstVisitDate: '2024-01-01' },
    summary: { visits: 8, previousVisits: 5, changePercent: 60, withoutDiagnosis: 2, peakMonth: { month: '2026-02', visits: 5 }, topGroup: { name: 'Cúm', percent: 100 }, fastestGroup: null },
    rows: [{ code: 'J09-J18', name: 'Cúm', ...counts }],
    other: { groupCount: 3, ...counts },
    totals: counts,
  };
  const ctx = { from: report.from, to: report.to, scopeLabel: null };

  it('giấy ngang, mỗi dòng đủ số cột, có nhóm khác, dòng cộng và nhóm tuổi đang lọc', () => {
    const spec = buildClinicalSeasonPrintSpec(report, ctx);
    const [section] = spec.sections;
    expect(spec.landscape).toBe(true);
    expect(spec.subtitleLines).toContain('Nhóm tuổi: Dưới 16 tuổi');
    expect(section!.columns.map((c) => c.header)).toEqual(['Nhóm bệnh', 'T1', 'T2', 'Cả kỳ', 'Cùng kỳ', 'Thay đổi']);
    expect(section!.rows).toEqual([
      ['Cúm (J09-J18)', '3', '5', '8', '5', '+60%'],
      ['Nhóm khác (3 nhóm)', '3', '5', '8', '5', '+60%'],
    ]);
    expect(section!.totalRows![0]).toHaveLength(section!.columns.length);
  });

  it('năm trước chưa đủ kỳ thì nói rõ ngày bắt đầu', () => {
    const spec = buildClinicalSeasonPrintSpec({ ...report, previous: { ...report.previous, state: 'PARTIAL', firstVisitDate: '2025-02-10' }, summary: { ...report.summary, changePercent: null } }, ctx);
    expect(spec.infoLines!.join(' ')).toContain('10/02/2025');
    expect(spec.infoLines![0]).toContain('chưa so được với cùng kỳ');
  });
});
