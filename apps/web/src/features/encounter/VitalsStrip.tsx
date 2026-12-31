import { Button } from '../../shared/ui/Button';

export interface VitalsStripItem {
  label: string;
  /** Rỗng = chưa đo. */
  value: string;
  alert?: boolean;
  /** Dòng đỏ dưới số đo. */
  hint?: string;
}

/** Số đo lấy từ sinh hiệu của lượt khám, sửa ở hộp Sinh hiệu chứ không gõ lại trong phiếu. */
export function VitalsStrip({ items, measured, onEdit }: { items: VitalsStripItem[]; measured: { measuredAt: string; byName: string | null } | null; onEdit?: () => void }) {
  const time = measured && new Date(measured.measuredAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5">
      <div className="flex items-start gap-3">
        <dl className="flex min-w-0 flex-1 flex-wrap gap-x-6 gap-y-2">
          {items.map((i) => (
            <div key={i.label} className="min-w-0">
              <dt className="text-[13px] text-slate-600">{i.label}</dt>
              <dd className={`whitespace-nowrap text-[17px] font-semibold tabular-nums ${i.alert ? 'text-rose-700' : 'text-slate-900'}`}>{i.value || <span className="text-sm font-normal text-slate-500">Chưa đo</span>}</dd>
              {i.hint && <p className="mt-1 text-xs font-semibold text-rose-700">{i.hint}</p>}
            </div>
          ))}
        </dl>
        {onEdit && (
          <Button type="button" variant="secondary" className="flex-none whitespace-nowrap px-3 py-1.5 text-[13px]" onClick={onEdit}>
            {measured ? 'Sửa sinh hiệu' : 'Ghi sinh hiệu'}
          </Button>
        )}
      </div>
      {measured && <p className="mt-1 text-[13px] text-slate-600">{[measured.byName, `ghi lúc ${time}`].filter(Boolean).join(' ')}</p>}
    </div>
  );
}
