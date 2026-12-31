import type { ObgynGynecologyReport, ObgynPackReport, ObgynPregnancyReport, ObgynQualityReport } from '@nexamed/shared';
import { formatVndPlain } from '../../../shared/format/currency';
import { formatDobDisplay } from '../../../shared/format/date';
import { formatDateTimeVn } from '../../../shared/format/time';
import type { ReportPrintColumn, ReportPrintSpec } from '../../../shared/print/report-print-spec';
import { SCREENING_METHOD_LABELS } from '../../gyn-care/screening-model';
import type { PrintContext } from '../operations/PeriodReportTab';
import { OBGYN_PROCEDURE_LABELS, monthText, partPercentText, partText, percentText } from './obgyn-report-model';

/** Đổi báo cáo đang xem thành bản in, cùng số liệu với màn hình và Excel. */
const n = (value: number): string => value.toLocaleString('vi-VN');
const text = (header: string): ReportPrintColumn => ({ header });
const right = (header: string): ReportPrintColumn => ({ header, align: 'right' });
const printedAt = (now: Date) => `In lúc ${formatDateTimeVn(now.toISOString())}`;
const base = (ctx: PrintContext, now: Date, note = ''): Pick<ReportPrintSpec, 'subtitleLines' | 'note'> => ({
  subtitleLines: [ctx.from === ctx.to ? `Tính đến ngày ${formatDobDisplay(ctx.to)}` : `Từ ${formatDobDisplay(ctx.from)} đến ${formatDobDisplay(ctx.to)}`, ...(ctx.scopeLabel ? [`Phạm vi: ${ctx.scopeLabel}`] : [])],
  note: [note, printedAt(now)].filter(Boolean).join(' · '),
});

export function buildObgynPregnanciesPrintSpec(r: ObgynPregnancyReport, ctx: PrintContext, now = new Date()): ReportPrintSpec {
  const s = r.summary;
  return {
    ...base(ctx, now),
    title: 'Thai phụ theo tháng dự sinh',
    infoLines: [`Dự sinh trong 30 ngày: ${n(s.dueSoon)}`],
    sections: [
      {
        columns: [text('Tháng dự sinh'), right('Thai phụ'), right('Nguy cơ cao'), right('Quá hẹn khám')],
        rows: r.months.map((m) => [monthText(m.month), n(m.total), n(m.highRisk), n(m.overdue)]),
        totalRows: [['Tổng', n(s.total), n(s.highRisk), n(s.overdue)]],
      },
    ],
  };
}

export const notBornNote = (r: ObgynQualityReport): string => {
  const others = r.summary.ended - r.summary.births;
  return others > 0 ? `${n(others)} thai kỳ kết thúc không sinh chỉ tính vào tổng, không nêu lý do.` : '';
};
export const deliveryRows = (r: ObgynQualityReport): [string, number][] => [...r.deliveries.map((d): [string, number] => [d.name, d.count]), ['Sinh non dưới 37 tuần', r.preterm], ['Bé dưới 2.500 g', r.lowBirthWeight]];

export function buildObgynQualityPrintSpec(r: ObgynQualityReport, ctx: PrintContext, now = new Date()): ReportPrintSpec {
  const s = r.summary;
  return {
    ...base(ctx, now, notBornNote(r)),
    title: 'Chất lượng theo dõi thai',
    infoLines: [`Thai kỳ kết thúc: ${n(s.ended)} · Đã sinh: ${n(s.births)} · Khám đủ mốc: ${partPercentText(s.fullMilestones, s.births)} · Khám lại sau sinh: ${partPercentText(s.postpartumReturn, s.births)}`],
    sections: [
      { title: 'Khám đủ mốc trước sinh', columns: [text('Mốc'), right('Đã làm'), right('Tỷ lệ')], rows: r.milestones.map((m) => [m.name, partText(m.done, m.eligible), percentText(m.done, m.eligible)]), emptyText: 'Chưa bật mốc khám thai nào.' },
      { title: 'Kết quả sinh', columns: [text('Kết quả'), right('Số ca'), right('Tỷ lệ')], rows: deliveryRows(r).map(([name, count]) => [name, n(count), percentText(count, s.births)]) },
    ],
  };
}

export function buildObgynGynecologyPrintSpec(r: ObgynGynecologyReport, ctx: PrintContext, now = new Date()): ReportPrintSpec {
  const s = r.summary;
  return {
    ...base(ctx, now),
    title: 'Phụ khoa',
    infoLines: [`Đã tầm soát: ${n(s.screened)} · Kết quả bất thường: ${n(s.abnormal)} · Thủ thuật: ${n(s.procedures)} · Quá hạn tầm soát lại đến hôm nay: ${n(s.overdue)}`],
    sections: [
      { title: 'Tầm soát cổ tử cung', columns: [text('Cách làm'), right('Số lần'), right('Bất thường')], rows: r.screenings.map((x) => [SCREENING_METHOD_LABELS[x.method], n(x.count), n(x.abnormal)]), emptyText: 'Chưa tầm soát lần nào trong kỳ.' },
      { title: 'Thủ thuật và tránh thai', columns: [text('Loại'), right('Số lần')], rows: r.procedures.map((x) => [OBGYN_PROCEDURE_LABELS[x.kind], n(x.count)]), emptyText: 'Chưa có thủ thuật nào trong kỳ.' },
    ],
  };
}

export const PACK_NOTE = 'Còn phải phục vụ là giá trong gói của các lượt chưa dùng, tính đến cuối kỳ, kể cả gói bán trước kỳ.';
export function buildObgynPacksPrintSpec(r: ObgynPackReport, ctx: PrintContext, now = new Date()): ReportPrintSpec {
  const cells = (name: string, p: ObgynPackReport['summary']) => [name, n(p.sold), formatVndPlain(p.collected), partText(p.usedTurns, p.totalTurns), formatVndPlain(p.remaining), formatVndPlain(p.refunded)];
  return {
    ...base(ctx, now, PACK_NOTE),
    title: 'Gói thai sản',
    sections: [
      {
        columns: [text('Gói'), right('Đã bán'), right('Đã thu'), right('Lượt đã dùng'), right('Còn phải phục vụ'), right('Đã hoàn')],
        rows: r.packs.map((p) => cells(p.name, p)),
        totalRows: r.packs.length > 0 ? [cells('Tổng', r.summary)] : [],
        emptyText: 'Không có gói nào trong kỳ.',
      },
    ],
  };
}

/** Danh sách mở ra từ một con số. */
export function buildObgynListPrintSpec<T>(title: string, r: { items: T[]; total: number; to: string }, columns: readonly { header: string; text: (row: T) => string; right?: boolean }[], scopeLabel: string | null, now = new Date()): ReportPrintSpec {
  return {
    ...base({ from: r.to, to: r.to, scopeLabel }, now, r.items.length < r.total ? `Chỉ in ${n(r.items.length)} trong ${n(r.total)} người` : `${n(r.total)} người`),
    title,
    landscape: true,
    sections: [{ columns: columns.map((c) => (c.right ? right(c.header) : text(c.header))), rows: r.items.map((i) => columns.map((c) => c.text(i))), emptyText: 'Không có ai.' }],
  };
}
