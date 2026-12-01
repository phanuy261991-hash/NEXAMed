import { PrintDocument } from '../../shared/print/PrintDocument';
import { TrendChart, type TrendPoint } from '../../shared/ui/TrendChart';

/** Một biểu đồ nhỏ trên bản in: tiêu đề, biểu đồ, bảng giá trị gọn (mới nhất trước). */
export interface ProgressPrintChart {
  key: string;
  title: string;
  unit: string | null;
  /** Dòng phụ dưới tiêu đề (ví dụ khoảng tham chiếu). */
  note?: string | null;
  points: TrendPoint[];
  second?: { points: TrendPoint[]; low: number | null; high: number | null };
  low: number | null;
  high: number | null;
  heads: string[];
  rows: string[][];
}

/** Số dòng tối đa của bảng giá trị trên mỗi biểu đồ in (các lần đo mới nhất); biểu đồ vẫn vẽ đủ mọi điểm. */
const MAX_TABLE_ROWS = 8;

/**
 * Bản in "Diễn biến" (docs/DECISIONS.md #317, mockup màn 5): đầu phiếu theo mẫu in `REPORT` của phòng khám, tiêu đề, khoảng thời gian, người bệnh, lưới biểu đồ nhỏ (2 cột) mỗi cái kèm bảng giá trị, dòng "In lúc … bởi …".
 * KHÔNG có ô chữ ký (chủ dự án chốt). Mặc định ẨN trên màn hình, chỉ hiện khi in (`window.print()`). Điểm cao/thấp có thêm ▲/▼ để phân biệt khi in đen trắng. Nhận dữ liệu qua props.
 */
export function ProgressPrintView({
  title,
  rangeLine,
  patientLine,
  printedLine,
  charts,
}: {
  title: string;
  rangeLine: string;
  patientLine: string;
  printedLine: string;
  charts: ProgressPrintChart[];
}) {
  return (
    <PrintDocument documentType="REPORT" title={title} fixedTitle subtitle={<p className="text-xs text-slate-700">{rangeLine}</p>}>
      <p className="mt-3 rounded border border-slate-400 px-2.5 py-1.5 text-[13px] font-semibold">{patientLine}</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {charts.map((chart) => (
          <section key={chart.key} className="break-inside-avoid rounded border border-slate-400 p-2">
            <h3 className="text-[12.5px] font-bold text-slate-900">
              {chart.title} {chart.unit && <span className="font-medium text-slate-600">({chart.unit})</span>}
            </h3>
            {chart.note && <p className="text-[10.5px] text-slate-600">{chart.note}</p>}
            <TrendChart points={chart.points} low={chart.low} high={chart.high} second={chart.second} ariaLabel={`Biểu đồ ${chart.title}`} />
            <table className="mt-1 w-full border-collapse text-[10.5px]">
              <thead>
                <tr className="border-b border-slate-400">
                  {chart.heads.map((h, i) => (
                    <th key={i} className="px-1 py-0.5 text-left font-bold text-slate-700">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {chart.rows.slice(0, MAX_TABLE_ROWS).map((row, r) => (
                  <tr key={r} className="border-b border-slate-200">
                    {row.map((cell, i) => (
                      <td key={i} className="px-1 py-0.5">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {chart.rows.length > MAX_TABLE_ROWS && <p className="mt-0.5 text-[10px] italic text-slate-500">Hiện {MAX_TABLE_ROWS} lần đo gần nhất trong {chart.rows.length} lần.</p>}
          </section>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-slate-600">{printedLine}</p>
    </PrintDocument>
  );
}
