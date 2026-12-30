import { PrintDocument } from '../../shared/print/PrintDocument';

/** Tờ in một danh sách của phần phụ khoa; khung và đầu trang mượn mẫu in "Báo cáo". Xuống dòng trong ô bằng `\n`. */
export function ListPrintView({ title, subtitle, head, rows, landscape = false }: { title: string; subtitle: string; head: readonly string[]; rows: readonly (readonly string[])[]; landscape?: boolean }) {
  return (
    <PrintDocument documentType="REPORT" title={title} fixedTitle landscape={landscape} subtitle={<p className="text-xs text-slate-700">{subtitle}</p>}>
      <table className="mt-4 w-full border-collapse text-[12.5px] leading-snug">
        <thead className="table-header-group">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="border border-slate-500 px-2 py-1.5 text-left font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="break-inside-avoid">
              {row.map((cell, j) => (
                <td key={j} className="whitespace-pre-line border border-slate-500 px-2 py-1.5 align-top">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </PrintDocument>
  );
}
