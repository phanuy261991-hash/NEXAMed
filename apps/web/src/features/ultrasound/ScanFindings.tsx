import type { PregnancyUltrasound } from '@nexamed/shared';
import { formatDateTimeVn } from '../../shared/format/time';
import { AmberNote } from '../care-episode/EpisodeDialog';
import { hasOutOfRange, scanFindings } from './scan-summary';

/** Số đo của siêu âm trong lượt, ở phiếu khám thai: chỉ xem, sửa ở kết quả siêu âm. `prefilled` = tim thai, ngôi thai đang lấy từ đây. */
export function ScanFindings({ scan, prefilled }: { scan: PregnancyUltrasound; prefilled: boolean }) {
  const m = scan.measurements!;
  const rows = scanFindings(m, scan.gestationalDays);
  return (
    <div className="flex flex-col gap-2.5">
      {prefilled && scan.resultedAt && <p className="-mt-2 text-[13px] text-slate-600">{`Lấy từ siêu âm ${formatDateTimeVn(scan.resultedAt)}, sửa được.`}</p>}
      {rows.length > 0 && (
        <dl className="grid gap-y-1.5 text-sm">
          {rows.map((r) => (
            <div key={r.label} className="grid grid-cols-[136px_minmax(0,1fr)] gap-x-2.5">
              <dt className="text-slate-600">{r.label}</dt>
              <dd className="font-semibold text-slate-900 [overflow-wrap:anywhere]">
                {r.parts.map((p, i) => (
                  <span key={p.name ?? ''}>
                    {i > 0 && '; '}
                    {p.name && `${p.name} `}
                    <span className={p.alert ? 'text-rose-700' : ''}>{p.value}</span>
                    {p.note && `, ${p.note}`}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {hasOutOfRange(m, scan.gestationalDays) && <AmberNote>Có số đo ngoài khoảng 10 đến 90. Xem lại mức nguy cơ.</AmberNote>}
    </div>
  );
}
