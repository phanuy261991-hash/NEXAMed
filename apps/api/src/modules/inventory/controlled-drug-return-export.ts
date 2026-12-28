import type { ControlledDrugReturnSummary } from '@nexamed/shared';
import type { ReportExportContext } from '../../common/report-export-support';
import { formatReportDateTime } from '../../common/report-excel-header';
import { buildTableReportExcel, REPORT_EXPORT_ROW_LIMIT, type ExcelTableColumn } from '../../common/report-table-excel';

const CONTROL_LABEL = { NARCOTIC: 'Gây nghiện', PSYCHOTROPIC: 'Hướng thần', PRECURSOR: 'Tiền chất' } as const;
const text = (header: string, width: number): ExcelTableColumn => ({ header, width });
const date = (d: string | null) => (d ? d.split('-').reverse().join('/') : '');

/** Sổ thuốc nhận lại: mỗi thuốc một dòng. */
export function buildControlledDrugReturnExcel(items: ControlledDrugReturnSummary[], from: string, to: string, context: ReportExportContext): Promise<Buffer> {
  return buildTableReportExcel([
    {
      name: 'Thuốc nhận lại',
      header: { ...context, title: 'Sổ thuốc nhận lại', from, to },
      note: items.length === REPORT_EXPORT_ROW_LIMIT ? `Chỉ xuất ${REPORT_EXPORT_ROW_LIMIT.toLocaleString('vi-VN')} biên bản mới nhất theo bộ lọc.` : undefined,
      sections: [
        {
          columns: [
            text('Số biên bản', 16),
            text('Ngày nhận', 17),
            text('Người bệnh', 26),
            text('Mã đơn', 20),
            text('Người nộp lại', 26),
            text('Thuốc', 34),
            text('Loại', 13),
            text('Lô', 14),
            text('Hạn dùng', 12),
            { header: 'Số lượng', width: 11, numeric: true },
            text('Đơn vị', 10),
            text('Tình trạng thuốc', 30),
            text('Trạng thái', 12),
            text('Ngày huỷ', 17),
            text('Người ghi huỷ', 24),
            text('Ghi chú huỷ', 30),
          ],
          rows: items.flatMap((r) =>
            r.lines.map((l) => [
              r.returnNo,
              formatReportDateTime(new Date(r.receivedAt)),
              r.patientName,
              r.prescriptionCode,
              r.returnerName,
              l.drugName,
              CONTROL_LABEL[l.controlType],
              l.batchNo,
              date(l.expiryDate),
              l.quantity,
              l.unitName,
              l.conditionNote,
              r.status === 'DESTROYED' ? 'Đã huỷ' : 'Chờ huỷ',
              r.destroyedAt ? formatReportDateTime(new Date(r.destroyedAt)) : '',
              r.destroyedByName,
              r.destructionNote,
            ]),
          ),
          emptyText: 'Không có thuốc nhận lại nào.',
        },
      ],
    },
  ]);
}
