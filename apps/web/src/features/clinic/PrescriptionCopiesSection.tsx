import { useResolvedPrintTemplate } from '../../shared/print/print-template.queries';
import { TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, bodyCellClass, bodyRowClass, headCellClass } from '../../shared/ui/table-style';
import { CONTROLLED_COPY_LABELS } from '../encounter/narcotic-prescription';
import { CONFIG_SECTION_BADGE, CONFIG_SECTION_BOX } from './config-pane-styles';

const CONTROLLED = CONTROLLED_COPY_LABELS.join('; ');

/** Khối "Số liên khi in", chỉ xem: đơn thường theo mẫu in đang dùng, đơn “N” và “H” cố định 3 liên. */
export function PrescriptionCopiesSection() {
  const copies = useResolvedPrintTemplate('PRESCRIPTION')?.config.copies;
  const count = copies?.count ?? 1;
  const names = count === 1 ? 'Người bệnh' : Array.from({ length: count }, (_, i) => copies?.labels[i]?.trim() || `Liên ${i + 1}`).join('; ');
  const rows: [string, number, string][] = [
    ['Đơn thường', count, names],
    ['Đơn “N”', CONTROLLED_COPY_LABELS.length, CONTROLLED],
    ['Đơn “H”', CONTROLLED_COPY_LABELS.length, CONTROLLED],
  ];
  return (
    <section className={CONFIG_SECTION_BOX} aria-label="Số liên khi in">
      <span className={CONFIG_SECTION_BADGE}>Số liên khi in</span>
      <div className={TABLE_FRAME_CLASS}>
        <table className="w-full border-collapse text-sm" aria-label="Số liên khi in">
          <thead>
            <tr className={TABLE_HEAD_ROW_CLASS}>
              <th className={headCellClass('left')}>Loại đơn</th>
              <th className={headCellClass('right', 'w-24')}>Số liên</th>
              <th className={headCellClass('left')}>Tên từng liên</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([kind, total, labels]) => (
              <tr key={kind} className={bodyRowClass({})}>
                <td className={bodyCellClass('left', 'font-medium text-slate-900')}>{kind}</td>
                <td className={bodyCellClass('right', 'text-slate-900')}>{total}</td>
                <td className={bodyCellClass('left', 'text-slate-900')}>{labels}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2.5 text-[13px] text-slate-600">Đơn “N” và “H” luôn in 3 liên. Số liên đơn thường đặt ở Quản lý mẫu in.</p>
    </section>
  );
}
