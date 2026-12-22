import type { VaccinationDoseReport, VaccinationNotGivenReport, VaccinationPackReport, VaccinationRegisterRow } from '@nexamed/shared';
import { formatVndPlain } from '../../../shared/format/currency';
import { formatDobDisplay } from '../../../shared/format/date';
import { formatDateTimeVn } from '../../../shared/format/time';
import type { ReportPrintColumn, ReportPrintSpec } from '../../../shared/print/report-print-spec';
import type { PrintContext } from '../operations/PeriodReportTab';
import { AGE_GROUP_LABEL, countOrDash, dueBadge, KIND_BADGE, MONEY_BADGE, percentFixed, reactionBadge, reactionRowLabel, reasonLabel, sumBy, vaccineDose } from './vaccination-report-model';

/** Hàm THUẦN đổi báo cáo Tiêm chủng đang xem thành bản in (docs/DECISIONS.md #344) — cùng số liệu với màn hình và Excel. Ô hai dòng dùng ký tự xuống dòng. */
export interface VaccinationPrintContext extends PrintContext {
  /** Bộ lọc riêng đang áp ("Vắc-xin: Cúm"), in dưới kỳ báo cáo. */
  filterLines?: readonly string[];
}

const n = (value: number): string => value.toLocaleString('vi-VN');
const right = (header: string): ReportPrintColumn => ({ header, align: 'right' });
const text = (header: string): ReportPrintColumn => ({ header });
const twoLines = (main: string, sub: string | null): string => (sub ? `${main}\n${sub}` : main);
const printedAt = (now: Date): string => `In lúc ${formatDateTimeVn(now.toISOString())}`;

function base(ctx: VaccinationPrintContext, now: Date): Pick<ReportPrintSpec, 'subtitleLines' | 'signatures' | 'note'> {
  return {
    subtitleLines: [`Từ ${formatDobDisplay(ctx.from)} đến ${formatDobDisplay(ctx.to)}`, ...(ctx.scopeLabel ? [`Phạm vi: ${ctx.scopeLabel}`] : []), ...(ctx.filterLines ?? [])],
    signatures: [],
    note: printedAt(now),
  };
}

export function buildVaccinationDosesPrintSpec(report: VaccinationDoseReport, ctx: VaccinationPrintContext, now = new Date()): ReportPrintSpec {
  const s = report.summary;
  const v = report.byVaccine;
  return {
    ...base(ctx, now),
    title: 'Báo cáo mũi đã tiêm',
    infoLines: [`Mũi đã tiêm: ${n(s.total)} · Người tiêm: ${n(s.patients)} · Trong gói: ${n(s.pack)} · Tiêm lẻ: ${n(s.single)}`],
    sections: [
      {
        title: 'Theo vắc-xin và mũi',
        columns: [text('Vắc-xin'), ...['Mũi 1', 'Mũi 2', 'Mũi 3', 'Mũi 4 trở lên', 'Trong gói', 'Tiêm lẻ', 'Tổng'].map(right)],
        rows: v.map((r) => [r.vaccineName, ...[r.dose1, r.dose2, r.dose3, r.dose4Plus, r.pack, r.single, r.total].map(countOrDash)]),
        totalRows: v.length > 0 ? [['Tổng cộng', ...[sumBy(v, (r) => r.dose1), sumBy(v, (r) => r.dose2), sumBy(v, (r) => r.dose3), sumBy(v, (r) => r.dose4Plus), s.pack, s.single, s.total].map(countOrDash)]] : [],
        emptyText: 'Chưa có mũi tiêm nào trong kỳ đã chọn.',
      },
      {
        title: 'Theo nhóm tuổi',
        columns: [text('Nhóm tuổi lúc tiêm'), right('Người tiêm'), right('Mũi'), right('Tỷ lệ')],
        rows: report.byAge.map((a) => [AGE_GROUP_LABEL[a.group], countOrDash(a.patients), countOrDash(a.doses), percentFixed(a.percent)]),
        totalRows: [['Tổng cộng', n(s.patients), n(s.total), s.total > 0 ? '100%' : '–']],
      },
      ...(report.branchCount > 1
        ? [
            {
              title: 'Theo chi nhánh',
              columns: [text('Chi nhánh'), right('Trong gói'), right('Tiêm lẻ'), right('Tổng')],
              rows: report.byBranch.map((b) => [b.branchName, countOrDash(b.pack), countOrDash(b.single), countOrDash(b.total)]),
              totalRows: [['Tổng cộng', n(s.pack), n(s.single), n(s.total)]],
            },
          ]
        : []),
    ],
  };
}

export function buildVaccinationRegisterPrintSpec(rows: readonly VaccinationRegisterRow[], total: number, ctx: VaccinationPrintContext, now = new Date()): ReportPrintSpec {
  return {
    ...base(ctx, now),
    title: 'Sổ tiêm chủng',
    landscape: true,
    sections: [
      {
        columns: [right('STT'), text('Ngày giờ'), text('Bệnh nhân'), text('Ngày sinh'), text('Vắc-xin và mũi'), text('Số lô'), text('Hạn dùng'), text('Hình thức'), text('Điều dưỡng'), text('Sau tiêm')],
        rows: rows.map((r, i) => [
          String(i + 1),
          formatDateTimeVn(r.administeredAt).replace(' ', '\n'),
          twoLines(r.patientName, r.patientCode),
          formatDobDisplay(r.patientDob),
          twoLines(vaccineDose(r.vaccineName, r.doseNo), r.productName),
          r.batchNo ?? '',
          r.expiryDate ? formatDobDisplay(r.expiryDate) : '',
          KIND_BADGE[r.kind].label,
          r.nurseName ?? '',
          reactionBadge(r.reaction).label,
        ]),
        emptyText: 'Chưa có mũi tiêm nào trong kỳ đã chọn.',
      },
    ],
    note: `${rows.length < total ? `Chỉ in ${n(rows.length)} trong ${n(total)} mũi` : `Tổng ${n(total)} mũi`} · ${printedAt(now)}`,
  };
}

export function buildVaccinationNotGivenPrintSpec(report: VaccinationNotGivenReport, ctx: VaccinationPrintContext, now = new Date()): ReportPrintSpec {
  const s = report.summary;
  return {
    ...base(ctx, now),
    title: 'Không tiêm và phản ứng sau tiêm',
    infoLines: [`Không tiêm: ${n(s.notGiven)} · Chờ hoàn tiền: ${formatVndPlain(s.pendingRefundAmount)} (${n(s.pendingRefundCount)} mũi) · Phản ứng nhẹ: ${n(s.mild)} · Phản ứng cần xử lý: ${n(s.severe)} · Về sớm: ${n(s.earlyLeave)}`],
    sections: [
      {
        title: 'Lý do không tiêm',
        columns: [text('Lý do'), right('Trong gói'), right('Tiêm lẻ'), right('Tổng')],
        rows: report.reasons.map((r) => [reasonLabel(r.reason), countOrDash(r.pack), countOrDash(r.single), countOrDash(r.total)]),
        totalRows: [['Tổng cộng', countOrDash(sumBy(report.reasons, (r) => r.pack)), countOrDash(sumBy(report.reasons, (r) => r.single)), countOrDash(s.notGiven)]],
      },
      {
        title: 'Tình trạng sau tiêm',
        columns: [text('Tình trạng'), right('Mũi'), right('Tỷ lệ')],
        rows: report.reactions.map((r) => [reactionRowLabel(r.reaction), countOrDash(r.doses), percentFixed(r.percent)]),
        totalRows: [['Tổng cộng', countOrDash(s.administered), s.administered > 0 ? '100%' : '–']],
      },
      {
        title: 'Danh sách không tiêm',
        columns: [text('Ngày'), text('Bệnh nhân'), text('Vắc-xin và mũi'), text('Hình thức'), text('Lý do'), text('Tiền'), right('Số tiền')],
        rows: report.notGivenItems.map((i) => [
          formatDobDisplay(i.date),
          twoLines(i.patientName, i.patientCode),
          vaccineDose(i.vaccineName, i.doseNo),
          KIND_BADGE[i.kind].label,
          twoLines(reasonLabel(i.reason), i.note),
          MONEY_BADGE[i.money].label,
          i.amount === null ? '–' : formatVndPlain(i.amount),
        ]),
        emptyText: 'Không có mũi nào không tiêm trong kỳ.',
      },
      {
        title: 'Danh sách phản ứng sau tiêm',
        columns: [text('Ngày'), text('Bệnh nhân'), text('Vắc-xin và mũi'), text('Số lô'), text('Mức độ'), text('Mô tả')],
        rows: report.reactionItems.map((i) => [formatDobDisplay(i.date), twoLines(i.patientName, i.patientCode), vaccineDose(i.vaccineName, i.doseNo), i.batchNo ?? '', reactionBadge(i.reaction).label, i.note ?? '']),
        emptyText: 'Không ghi nhận phản ứng nào trong kỳ.',
      },
    ],
  };
}

export function buildVaccinationPacksPrintSpec(report: VaccinationPackReport, ctx: VaccinationPrintContext, now = new Date()): ReportPrintSpec {
  const s = report.summary;
  return {
    ...base(ctx, now),
    title: 'Gói tiêm và mũi đến hạn',
    landscape: true,
    infoLines: [`Gói bán trong kỳ: ${n(s.packs)} · Tiền gói: ${formatVndPlain(s.amount)} · Mũi quá hạn: ${n(s.overdue)} · Mũi đến hạn đến ${formatDobDisplay(report.dueUntil)}: ${n(s.upcoming)}`],
    sections: [
      {
        title: 'Gói bán trong kỳ',
        columns: [text('Gói'), ...['Số gói', 'Tiền gói', 'Tổng mũi', 'Đã tiêm', 'Còn lại'].map(right)],
        rows: report.packs.map((p) => [p.name, n(p.packs), formatVndPlain(p.amount), n(p.doses), n(p.given), n(p.remaining)]),
        totalRows: report.packs.length > 0 ? [['Tổng cộng', n(s.packs), formatVndPlain(s.amount), n(s.doses), n(s.given), n(s.remaining)]] : [],
        emptyText: 'Chưa bán gói nào trong kỳ đã chọn.',
      },
      {
        title: 'Mũi cần gọi nhắc',
        columns: [text('Bệnh nhân'), text('Ngày sinh'), text('Người nhà'), text('Vắc-xin và mũi'), text('Gói'), text('Ngày dự kiến'), text('Tình trạng'), text('Lịch hẹn')],
        rows: report.dueItems.map((d) => [
          twoLines(d.patientName, d.patientCode),
          formatDobDisplay(d.patientDob),
          d.guardianName ? twoLines(d.guardianName, d.phone) : d.phone,
          vaccineDose(d.vaccineName, d.doseNo),
          d.packName,
          formatDobDisplay(d.plannedDate),
          dueBadge(d.daysLeft).label,
          d.appointmentDate ? formatDobDisplay(d.appointmentDate) : 'Chưa có',
        ]),
        emptyText: 'Không có mũi nào cần gọi nhắc.',
      },
    ],
    note: `${report.dueItems.length < report.dueTotal ? `Chỉ in ${n(report.dueItems.length)} trong ${n(report.dueTotal)} mũi cần gọi nhắc · ` : ''}${printedAt(now)}`,
  };
}
