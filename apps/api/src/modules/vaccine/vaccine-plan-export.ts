import type { VaccineEstimateDetail, VaccinePlan } from '@nexamed/shared';
import type { ReportExportContext } from '../../common/report-export-support';
import { buildTableReportExcel, type ExcelTableColumn } from '../../common/report-table-excel';

/** Bản Excel của "Kế hoạch vắc-xin" (docs/DECISIONS.md #345) — cùng số với màn hình, ô số ghi SỐ. */
const text = (header: string, width: number): ExcelTableColumn => ({ header, width });
const num = (header: string, width = 13): ExcelTableColumn => ({ header, width, numeric: true });
const date = (d: string | null): string => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
const short = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const excelHeader = (ctx: ReportExportContext, title: string, from: string, to: string) => ({ ...ctx, title, from, to });

export function buildVaccinePlanExcel(plan: VaccinePlan, ctx: ReportExportContext): Promise<Buffer> {
  const s = plan.summary;
  return buildTableReportExcel([
    {
      name: 'Nhu cầu vắc-xin',
      header: excelHeader(ctx, 'Nhu cầu vắc-xin', plan.from, plan.to),
      sections: [
        {
          columns: [text('Vắc-xin', 28), text('Sản phẩm', 28), num('Tồn dùng được'), num('Hết hạn trước khi dùng', 16), num('Đang đặt'), text('Ngày về', 12), num('Cần cho gói'), num('Tiêm lẻ dự kiến'), num('Dự phòng'), num('Cần đặt thêm'), text('Hết hàng từ', 12), num('Đơn giá'), num('Thành tiền', 16)],
          rows: plan.rows.map((r) => [r.vaccineName, r.drugName, r.stock, r.expiring, r.incoming, date(r.incomingDate), r.pack, r.single, r.reserve, r.order, date(r.runOutDate), r.unitCost, r.order * (r.unitCost ?? 0)]),
          totalRows: plan.rows.length > 0 ? [['Tổng cộng', null, s.stock, s.expiring, s.incoming, null, s.pack, s.single, s.reserve, s.order, null, null, s.amount]] : undefined,
          emptyText: 'Chưa có vắc-xin nào có tồn hoặc nhu cầu trong kỳ.',
        },
      ],
    },
  ]);
}

export function buildVaccineEstimateExcel(e: VaccineEstimateDetail, ctx: ReportExportContext): Promise<Buffer> {
  const sum = (pick: (l: VaccineEstimateDetail['lines'][number]) => number) => e.lines.reduce((t, l) => t + pick(l), 0);
  return buildTableReportExcel([
    {
      name: e.estimateNo,
      header: excelHeader(ctx, 'Bảng dự toán vắc-xin', e.from, e.to),
      infoLines: [`Số: ${e.estimateNo} · ${e.name}`, ...(e.note ? [`Ghi chú: ${e.note}`] : [])],
      sections: [
        {
          columns: [num('STT', 7), text('Vắc-xin', 28), text('Sản phẩm', 28), ...e.slices.map((s) => num(`${short(s.from)} – ${short(s.to)}`, 15)), num('Dự phòng'), num('Tổng cần'), num('Tồn và đang đặt', 16), num('Cần đặt'), num('Đơn giá'), num('Thành tiền', 16)],
          rows: e.lines.map((l, i) => [i + 1, l.vaccineName, l.drugName, ...l.sliceNeeds, l.reserve, l.need, l.supply, l.orderQuantity, l.unitCost, l.amount]),
          totalRows: [[null, 'Tổng cộng', null, ...e.slices.map((_, i) => sum((l) => l.sliceNeeds[i] ?? 0)), sum((l) => l.reserve), sum((l) => l.need), sum((l) => l.supply), e.orderQuantity, null, e.amount]],
        },
      ],
    },
  ]);
}
