import type { ClinicalSeasonReport } from '@nexamed/shared';
import { TABLE_FOOT_ROW_CLASS, TABLE_ROW_SELECTED_CLASS } from '../../../shared/ui/table-style';
import { formatCount } from '../operations/operations-model';
import { formatChange, heatLevel, monthColumnLabels } from './clinical-model';

/** Năm bậc xanh, bậc 0 = trắng (tháng ít nhất của hàng). */
const HEAT_CLASS = ['bg-white', 'bg-blue-50', 'bg-blue-100', 'bg-blue-200', 'bg-blue-300'] as const;

type Counts = ClinicalSeasonReport['totals'];

function SummaryCells({ row, strong = false }: { row: Counts; strong?: boolean }) {
  return (
    <>
      <td className="px-2 py-2.5 text-right font-semibold tabular-nums">{formatCount(row.total)}</td>
      <td className={`px-2 py-2.5 text-right tabular-nums ${strong ? 'font-semibold' : ''}`}>{row.previousTotal === null ? '—' : formatCount(row.previousTotal)}</td>
      <td className={`py-2.5 pl-2 pr-4 text-right tabular-nums ${strong ? 'font-semibold' : ''}`}>{formatChange(row.changePercent)}</td>
    </>
  );
}

/**
 * Bảng nhóm bệnh × tháng (#352): ô tô đậm nhạt theo các tháng khác của CÙNG hàng, tháng nhiều nhất chữ đậm. Bấm một hàng để chọn nhóm vẽ ở biểu đồ bên dưới. Dùng `<table>` thật vì ô màu phải
 * liền mép nhau, `ReportGridTable` chừa khe giữa các cột.
 */
export function SeasonHeatTable({ report, selectedCode, onSelect }: { report: ClinicalSeasonReport; selectedCode: string; onSelect: (code: string) => void }) {
  const byCode = report.groupBy === 'CODE';
  const { other, totals } = report;
  const monthCell = 'border-l-2 border-white px-0.5 py-2.5 text-center tabular-nums';
  return (
    <div className="scroll-hover overflow-x-auto">
      <table aria-label="Lượt khám theo tháng" className="w-full table-fixed border-separate border-spacing-0 text-sm text-slate-800 [&_tbody_td]:border-b [&_tbody_td]:border-b-slate-200 [&_tbody_th]:border-b [&_tbody_th]:border-b-slate-200" style={{ minWidth: 456 + report.months.length * 42 }}>
        <colgroup>
          <col />
          {report.months.map((m) => (
            <col key={m} style={{ width: 42 }} />
          ))}
          <col style={{ width: 72 }} />
          <col style={{ width: 72 }} />
          <col style={{ width: 86 }} />
        </colgroup>
        <thead>
          <tr className="text-[13px] font-semibold text-slate-700 [&>th]:border-b [&>th]:border-slate-300 [&>th]:py-2.5 [&>th]:font-semibold">
            <th scope="col" className="px-4 text-left">
              {byCode ? 'Mã bệnh' : 'Nhóm bệnh'}
            </th>
            {monthColumnLabels(report.months).map((label) => (
              <th key={label} scope="col" className="text-center">
                {label}
              </th>
            ))}
            <th scope="col" className="px-2 text-right">Cả kỳ</th>
            <th scope="col" className="px-2 text-right">Cùng kỳ</th>
            <th scope="col" className="pl-2 pr-4 text-right">Thay đổi</th>
          </tr>
        </thead>
        <tbody>
          {report.rows.map((r) => {
            const selected = r.code === selectedCode;
            const peak = Math.max(...r.months);
            return (
              <tr key={r.code} onClick={() => onSelect(r.code)} className="cursor-pointer">
                <th scope="row" className={`px-4 py-2.5 text-left font-normal ${selected ? TABLE_ROW_SELECTED_CLASS : ''}`}>
                  <button type="button" aria-pressed={selected} className={`text-left font-semibold ${selected ? 'text-blue-700' : 'text-slate-900 hover:text-blue-700'}`}>
                    {r.name}
                  </button>
                  <div className="text-[12.5px] text-slate-600">{r.code}</div>
                </th>
                {r.months.map((v, i) => (
                  <td key={i} className={`${monthCell} ${HEAT_CLASS[heatLevel(v, r.months)]} ${v === peak && v > 0 ? 'font-semibold text-slate-900' : ''}`}>
                    {formatCount(v)}
                  </td>
                ))}
                <SummaryCells row={r} />
              </tr>
            );
          })}
          {other && (
            <tr>
              <th scope="row" className="px-4 py-2.5 text-left font-normal">
                <div className="font-semibold text-slate-900">{byCode ? 'Mã khác' : 'Nhóm khác'}</div>
                <div className="text-[12.5px] text-slate-600">{`${formatCount(other.groupCount)} ${byCode ? 'mã' : 'nhóm'}, xem đủ trong Excel`}</div>
              </th>
              {other.months.map((v, i) => (
                <td key={i} className={monthCell}>
                  {formatCount(v)}
                </td>
              ))}
              <SummaryCells row={other} />
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className={`${TABLE_FOOT_ROW_CLASS} [&>*]:border-t-2 [&>*]:border-slate-300`}>
            <th scope="row" className="px-4 py-2.5 text-left font-semibold">Cộng</th>
            {totals.months.map((v, i) => (
              <td key={i} className="px-0.5 py-2.5 text-center font-semibold tabular-nums">
                {formatCount(v)}
              </td>
            ))}
            <SummaryCells row={totals} strong />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
