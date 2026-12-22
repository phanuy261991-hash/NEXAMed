import type { VaccineEstimateDetail, VaccinePlan } from '@nexamed/shared';
import { formatVndPlain } from '../../shared/format/currency';
import { formatDobDisplay } from '../../shared/format/date';
import { formatDateTimeVn } from '../../shared/format/time';
import type { ReportPrintColumn, ReportPrintSpec } from '../../shared/print/report-print-spec';
import { formatCount as n } from '../report/operations/operations-model';
import { needBadge, runOutLabel, sliceLabel, sumBy } from './vaccine-plan-model';

/** Bản in của "Kế hoạch vắc-xin" (docs/DECISIONS.md #345) — cùng số với màn hình và Excel. `branch` là `null` khi công ty chỉ có một chi nhánh. */
const right = (header: string): ReportPrintColumn => ({ header, align: 'right' });
const text = (header: string): ReportPrintColumn => ({ header });
const period = (from: string, to: string, branch: string | null) => `Từ ${formatDobDisplay(from)} đến ${formatDobDisplay(to)}${branch ? ` · ${branch}` : ''}`;
const printedAt = (now: Date) => `In lúc ${formatDateTimeVn(now.toISOString())}`;

export function buildVaccinePlanPrintSpec(plan: VaccinePlan, branch: string | null, now = new Date()): ReportPrintSpec {
  const s = plan.summary;
  return {
    title: 'Nhu cầu vắc-xin',
    landscape: true,
    subtitleLines: [period(plan.from, plan.to, branch)],
    sections: [
      {
        columns: [text('Vắc-xin'), right('Tồn dùng được'), right('Đang đặt'), right('Cần cho gói'), right('Tiêm lẻ dự kiến'), right('Dự phòng'), right('Cần đặt thêm'), text('Hết hàng từ'), text('Tình trạng')],
        rows: plan.rows.map((r) => [
          `${r.vaccineName}\n${r.drugName}`,
          r.expiring > 0 ? `${n(r.stock)}\n${n(r.expiring)} sẽ hết hạn` : n(r.stock),
          r.incoming > 0 ? `${n(r.incoming)}${r.incomingDate ? `\nvề ${formatDobDisplay(r.incomingDate)}` : ''}` : '–',
          n(r.pack),
          n(r.single),
          n(r.reserve),
          n(r.order),
          runOutLabel(r.runOutDate, plan.from),
          needBadge(r.order).label,
        ]),
        totalRows: plan.rows.length > 0 ? [['Tổng cộng', n(s.stock), n(s.incoming), n(s.pack), n(s.single), n(s.reserve), n(s.order), '', '']] : [],
        emptyText: 'Chưa có vắc-xin nào có tồn hoặc nhu cầu trong kỳ.',
      },
    ],
    signatures: ['Người lập', 'Người duyệt'],
    note: printedAt(now),
  };
}

export function buildVaccineEstimatePrintSpec(e: VaccineEstimateDetail, branch: string | null, now = new Date()): ReportPrintSpec {
  return {
    title: 'Bảng dự toán vắc-xin',
    landscape: true,
    subtitleLines: [`Số: ${e.estimateNo}`, period(e.from, e.to, branch), ...(e.note ? [`Ghi chú: ${e.note}`] : [])],
    sections: [
      {
        columns: [right('STT'), text('Vắc-xin'), ...e.slices.map((s) => right(sliceLabel(s))), right('Dự phòng'), right('Tổng cần'), right('Tồn và đang đặt'), right('Cần đặt'), right('Đơn giá'), right('Thành tiền')],
        rows: e.lines.map((l, i) => [
          String(i + 1),
          `${l.vaccineName}\n${l.drugName}`,
          ...e.slices.map((_, k) => n(l.sliceNeeds[k] ?? 0)),
          n(l.reserve),
          n(l.need),
          n(l.supply),
          n(l.orderQuantity),
          l.unitCost === null ? '–' : formatVndPlain(l.unitCost),
          formatVndPlain(l.amount),
        ]),
        totalRows: [['', 'Tổng cộng', ...e.slices.map((_, k) => n(sumBy(e.lines, (l) => l.sliceNeeds[k] ?? 0))), n(sumBy(e.lines, (l) => l.reserve)), n(sumBy(e.lines, (l) => l.need)), n(sumBy(e.lines, (l) => l.supply)), n(e.orderQuantity), '', formatVndPlain(e.amount)]],
      },
    ],
    signatures: ['Người lập', 'Người duyệt'],
    note: printedAt(now),
  };
}
