import { describe, expect, it } from 'vitest';
import type { ObgynPackReport, ObgynPregnancyReport, ObgynPregnancyRow, ObgynQualityReport } from '@nexamed/shared';
import { REPORT_CATALOG } from '../report-catalog';
import { buildObgynListPrintSpec, buildObgynPacksPrintSpec, buildObgynPregnanciesPrintSpec, buildObgynQualityPrintSpec } from './obgyn-print-builders';
import { PREGNANCY_LIST_COLUMNS, listTitle, obgynReportTabs, parseObgynReportTab, partPercentText, withBranchColumn } from './obgyn-report-model';

const now = new Date('2026-12-31T03:00:00Z');
const today = { from: '2026-12-31', to: '2026-12-31', scopeLabel: null };
const month = { from: '2026-12-01', to: '2026-12-31', scopeLabel: 'Tất cả chi nhánh (2)' };
const head = { generatedAt: now.toISOString(), from: '2026-12-01', to: '2026-12-31', branchCount: 1 };

describe('trang báo cáo Sản phụ khoa', () => {
  it('không có quyền doanh thu thì không có tab Gói thai sản, kể cả gõ thẳng đường dẫn', () => {
    expect(obgynReportTabs(false).map((t) => t.id)).toEqual(['pregnancies', 'quality', 'gynecology']);
    expect([parseObgynReportTab('packs', false), parseObgynReportTab('packs', true), parseObgynReportTab('x', true)]).toEqual(['pregnancies', 'packs', 'pregnancies']);
  });
  it('bốn mục ở Trung tâm báo cáo, chỉ khi chi nhánh có loại Sản phụ khoa; mục có tiền cần quyền doanh thu', () => {
    const items = REPORT_CATALOG.filter((r) => r.group === 'Sản phụ khoa');
    expect(items.map((r) => r.name)).toEqual(['Thai phụ', 'Chất lượng theo dõi', 'Phụ khoa', 'Gói thai sản']);
    expect(items.every((r) => r.specialty === 'obstetric')).toBe(true);
    expect(items.filter((r) => r.needsRevenue).map((r) => r.id)).toEqual(['obgyn-packs']);
  });
  it('tên danh sách và tỷ lệ', () => {
    expect([listTitle({ kind: 'OVERDUE' }), listTitle({ kind: 'ALL', month: '2027-01' }), listTitle({ kind: 'HIGH_RISK', month: 'NONE' })]).toEqual(['Quá hẹn khám thai', 'Thai phụ đang theo dõi, dự sinh 01/2027', 'Thai phụ nguy cơ cao, chưa có ngày dự sinh']);
    expect([partPercentText(8, 11), partPercentText(0, 0)]).toEqual(['8 trên 11 (73%)', '–']);
  });
});

describe('bản in', () => {
  it('thai phụ: tính đến ngày, có dòng tổng', () => {
    const r: ObgynPregnancyReport = { ...head, summary: { total: 7, highRisk: 2, overdue: 1, dueSoon: 4 }, months: [{ month: '2027-01', total: 6, highRisk: 2, overdue: 1 }, { month: null, total: 1, highRisk: 0, overdue: 0 }] };
    const spec = buildObgynPregnanciesPrintSpec(r, today, now);
    expect(spec.subtitleLines).toEqual(['Tính đến ngày 31/12/2026']);
    expect(spec.sections[0]).toMatchObject({ rows: [['01/2027', '6', '2', '1'], ['Chưa có ngày dự sinh', '1', '0', '0']], totalRows: [['Tổng', '7', '2', '1']] });
  });
  it('chất lượng: thai kỳ kết thúc không sinh chỉ có con số', () => {
    const r: ObgynQualityReport = { ...head, summary: { ended: 14, births: 11, fullMilestones: 8, postpartumReturn: 7 }, milestones: [{ key: 'K', name: 'Siêu âm hình thái', done: 10, eligible: 11 }], deliveries: [{ code: 'NORMAL', name: 'Sinh thường', count: 6 }], preterm: 1, lowBirthWeight: 1 };
    const spec = buildObgynQualityPrintSpec(r, month, now);
    expect(spec.note).toContain('3 thai kỳ kết thúc không sinh chỉ tính vào tổng');
    expect(spec.subtitleLines).toEqual(['Từ 01/12/2026 đến 31/12/2026', 'Phạm vi: Tất cả chi nhánh (2)']);
    expect(spec.sections.map((s) => s.rows)).toEqual([[['Siêu âm hình thái', '10 trên 11', '91%']], [['Sinh thường', '6', '55%'], ['Sinh non dưới 37 tuần', '1', '9%'], ['Bé dưới 2.500 g', '1', '9%']]]);
  });
  it('gói thai sản: đúng cột và dòng tổng', () => {
    const pack = { sold: 7, collected: 30_520_000, refunded: 2_880_000, usedTurns: 96, totalTurns: 203, remaining: 16_180_000 };
    const r: ObgynPackReport = { ...head, summary: pack, packs: [{ name: 'Gói trọn kỳ', ...pack }] };
    const { rows, totalRows } = buildObgynPacksPrintSpec(r, month, now).sections[0]!;
    expect(rows[0]![3]).toBe('96 trên 203');
    expect(totalRows![0]!.slice(1)).toEqual(rows[0]!.slice(1));
  });
  it('danh sách bị cắt thì ghi rõ; gộp chi nhánh có thêm cột', () => {
    const row: ObgynPregnancyRow = { patientId: 'p', patientCode: 'BN1', patientName: 'Mẹ Thử', phone: '0900000071', branchName: 'Chi nhánh hai', careEpisodeId: 'e', dueOn: null, gestationalDays: 256, highRisk: true, plannedOn: '2026-12-22', overdueDays: 9 };
    const columns = withBranchColumn(PREGNANCY_LIST_COLUMNS, 2);
    const spec = buildObgynListPrintSpec('Quá hẹn khám thai', { items: [row], total: 6, to: '2026-12-31' }, columns, null, now);
    expect(spec.sections[0]!.rows).toEqual([['Mẹ Thử\nBN1', '0900000071', '36 tuần 4 ngày', '–', 'Cao', '22/12/2026', '9 ngày', 'Chi nhánh hai']]);
    expect(spec.note).toContain('Chỉ in 1 trong 6 người');
  });
});
