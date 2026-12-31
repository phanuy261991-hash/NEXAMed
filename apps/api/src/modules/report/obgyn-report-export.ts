import {
  OBGYN_PROCEDURE_LABELS,
  SCREENING_METHOD_LABELS,
  type ObgynGynecologyReport,
  type ObgynPackReport,
  type ObgynPregnancyList,
  type ObgynPregnancyListKind,
  type ObgynPregnancyReport,
  type ObgynQualityReport,
  type ObgynScreeningOverdueList,
} from '@nexamed/shared';
import { formatReportDate } from '../../common/report-excel-header';
import type { ReportExportContext } from '../../common/report-export-support';
import { buildTableReportExcel, type ExcelCell, type ExcelTableColumn, type ExcelTableSection } from '../../common/report-table-excel';

/** Bản Excel của trang báo cáo "Sản phụ khoa" (docs/DECISIONS.md #370), cùng số liệu với màn hình. */
const LIST_TITLES: Record<ObgynPregnancyListKind, string> = { ALL: 'Thai phụ đang theo dõi', HIGH_RISK: 'Thai phụ nguy cơ cao', OVERDUE: 'Quá hẹn khám thai', DUE_SOON: 'Dự sinh trong 30 ngày' };
const text = (header: string, width: number): ExcelTableColumn => ({ header, width });
const num = (header: string, width = 14): ExcelTableColumn => ({ header, width, numeric: true });
const date = (d: string | null): string => (d === null ? '' : formatReportDate(d));
const month = (m: string): string => `${m.slice(5)}/${m.slice(0, 4)}`;
const pct = (part: number, whole: number): string => (whole === 0 ? '—' : `${Math.round((part / whole) * 100)}%`);
const weeks = (days: number | null): string => (days === null ? '' : `${Math.floor(days / 7)} tuần ${days % 7} ngày`);

function build(ctx: ReportExportContext, report: { from: string; to: string }, title: string, sections: ExcelTableSection[], infoLines: string[] = [], note?: string): Promise<Buffer> {
  return buildTableReportExcel([{ name: title, header: { ...ctx, title, from: report.from, to: report.to }, infoLines, sections, ...(note ? { note } : {}) }]);
}
const cutNote = (r: { items: unknown[]; total: number }): string | undefined => (r.total > r.items.length ? `Chỉ xuất ${r.items.length} trong ${r.total} người.` : undefined);

export function buildObgynPregnanciesExcel(r: ObgynPregnancyReport, ctx: ReportExportContext): Promise<Buffer> {
  const s = r.summary;
  return build(ctx, r, 'Thai phụ theo tháng dự sinh', [
    {
      columns: [text('Tháng dự sinh', 28), num('Thai phụ'), num('Nguy cơ cao'), num('Quá hẹn khám', 16)],
      rows: r.months.map((m) => [m.month === null ? 'Chưa có ngày dự sinh' : month(m.month), m.total, m.highRisk, m.overdue]),
      totalRows: [['Tổng', s.total, s.highRisk, s.overdue]],
    },
  ], [`Dự sinh trong 30 ngày: ${s.dueSoon}`]);
}

export function buildObgynPregnancyListExcel(r: ObgynPregnancyList, query: { kind: ObgynPregnancyListKind; month?: string }, ctx: ReportExportContext): Promise<Buffer> {
  const suffix = query.month === undefined ? '' : query.month === 'NONE' ? ', chưa có ngày dự sinh' : `, dự sinh ${month(query.month)}`;
  const multi = r.branchCount > 1;
  return build(ctx, r, LIST_TITLES[query.kind] + suffix, [
    {
      columns: [text('Mã BN', 14), text('Người bệnh', 28), text('Điện thoại', 16), text('Tuổi thai', 18), text('Dự sinh', 14), text('Nguy cơ', 12), text('Hẹn gần nhất', 14), num('Quá hẹn (ngày)', 16), ...(multi ? [text('Chi nhánh', 24)] : [])],
      rows: r.items.map((i): ExcelCell[] => [i.patientCode, i.patientName, i.phone, weeks(i.gestationalDays), date(i.dueOn), i.highRisk ? 'Cao' : '', date(i.plannedOn), i.overdueDays || null, ...(multi ? [i.branchName] : [])]),
      emptyText: 'Không có thai phụ nào.',
    },
  ], [`${r.total} thai phụ`], cutNote(r));
}

export function buildObgynQualityExcel(r: ObgynQualityReport, ctx: ReportExportContext): Promise<Buffer> {
  const s = r.summary;
  const outcome = (name: string, count: number): ExcelCell[] => [name, count, pct(count, s.births)];
  return build(ctx, r, 'Chất lượng theo dõi thai', [
    { title: 'Khám đủ mốc trước sinh', columns: [text('Mốc', 44), num('Đã làm'), num('Số ca tới mốc', 16), text('Tỷ lệ', 12)], rows: r.milestones.map((m) => [m.name, m.done, m.eligible, pct(m.done, m.eligible)]), emptyText: 'Chưa bật mốc khám thai nào.' },
    {
      title: 'Kết quả sinh',
      columns: [text('Kết quả', 44), num('Số ca'), text('Tỷ lệ', 16)],
      rows: [...r.deliveries.map((d) => outcome(d.name, d.count)), outcome('Sinh non dưới 37 tuần', r.preterm), outcome('Có bé dưới 2.500 g', r.lowBirthWeight)],
    },
  ], [`Thai kỳ kết thúc: ${s.ended} · Đã sinh: ${s.births} · Khám đủ mốc: ${s.fullMilestones} · Khám lại sau sinh: ${s.postpartumReturn}`], 'Không tính lần sinh ở nơi khác mà phòng khám không theo dõi thai.');
}

export function buildObgynGynecologyExcel(r: ObgynGynecologyReport, ctx: ReportExportContext): Promise<Buffer> {
  const s = r.summary;
  return build(ctx, r, 'Phụ khoa', [
    { title: 'Tầm soát cổ tử cung', columns: [text('Cách làm', 36), num('Số lần'), num('Bất thường')], rows: r.screenings.map((x) => [SCREENING_METHOD_LABELS[x.method], x.count, x.abnormal]), totalRows: [['Tổng', s.screened, s.abnormal]] },
    { title: 'Thủ thuật và tránh thai', columns: [text('Loại', 36), num('Số lần')], rows: r.procedures.map((x) => [OBGYN_PROCEDURE_LABELS[x.kind], x.count]) },
  ], [`Quá hạn tầm soát lại tính đến hôm nay: ${s.overdue} người`]);
}

export function buildObgynOverdueExcel(r: ObgynScreeningOverdueList, ctx: ReportExportContext): Promise<Buffer> {
  const multi = r.branchCount > 1;
  return build(ctx, r, 'Quá hạn tầm soát lại', [
    {
      columns: [text('Mã BN', 14), text('Người bệnh', 28), text('Điện thoại', 16), text('Lần gần nhất', 24), text('Ngày làm', 14), text('Ngày cần hẹn', 14), num('Quá hạn (ngày)', 16), ...(multi ? [text('Chi nhánh', 24)] : [])],
      rows: r.items.map((i): ExcelCell[] => [i.patientCode, i.patientName, i.phone, SCREENING_METHOD_LABELS[i.method], date(i.performedOn), date(i.dueOn), i.overdueDays, ...(multi ? [i.branchName] : [])]),
      emptyText: 'Không có ai quá hạn.',
    },
  ], [`${r.total} người`], cutNote(r));
}

export function buildObgynPacksExcel(r: ObgynPackReport, ctx: ReportExportContext): Promise<Buffer> {
  const cells = (name: string, p: ObgynPackReport['summary']): ExcelCell[] => [name, p.sold, p.collected, p.usedTurns, p.totalTurns, p.remaining, p.refunded];
  return build(ctx, r, 'Gói thai sản', [
    {
      columns: [text('Gói', 36), num('Đã bán'), num('Đã thu (đ)', 18), num('Lượt đã dùng', 16), num('Tổng số lượt', 16), num('Còn phải phục vụ (đ)', 22), num('Đã hoàn (đ)', 18)],
      rows: r.packs.map((p) => cells(p.name, p)),
      totalRows: [cells('Tổng', r.summary)],
      emptyText: 'Không có gói nào trong kỳ.',
    },
  ], [], 'Đã bán, đã thu, đã hoàn tính trong kỳ. Lượt và số còn phải phục vụ là của mọi gói còn hiệu lực ở cuối kỳ.');
}
