import type { MaternityService } from '@nexamed/shared';
import { Combobox } from '../../shared/ui/Combobox';
import { serviceValue, type PackRow } from './maternity-pack-sale-form';

export const countInputClass = 'w-14 rounded-md border border-slate-300 px-1.5 py-1 text-center text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-500';

type RowPatch = Partial<Pick<PackRow, 'kind' | 'ref' | 'name' | 'listPrice' | 'fromWeek' | 'toWeek' | 'postpartum'>>;

/** Ô chọn dịch vụ khám hoặc cận lâm sàng của một dòng gói (màn tư vấn và gói mẫu). */
export function ServicePicker({ id, row, services, placeholder = 'Chọn dịch vụ', onChange }: { id: string; row: Pick<PackRow, 'kind' | 'ref'>; services: readonly MaternityService[]; placeholder?: string; onChange: (patch: RowPatch) => void }) {
  const value = serviceValue(row);
  return (
    <Combobox
      id={id}
      dense
      value={value}
      placeholder={placeholder}
      options={services.filter((s) => s.isActive || serviceValue(s) === value).map((s) => ({ value: serviceValue(s), label: s.name }))}
      onChange={(v) => {
        const s = services.find((x) => serviceValue(x) === v);
        if (s) onChange({ kind: s.kind, ref: s.ref, name: s.name, listPrice: s.listPrice });
      }}
    />
  );
}

/** "Từ tuần, đến tuần" hoặc "Sau sinh" của một dòng thêm tay. */
export function WeekFields({ row, onChange }: { row: Pick<PackRow, 'name' | 'fromWeek' | 'toWeek' | 'postpartum'>; onChange: (patch: RowPatch) => void }) {
  const name = row.name || 'dịch vụ thêm';
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      <input value={row.fromWeek} disabled={row.postpartum} inputMode="numeric" maxLength={2} aria-label={`Từ tuần, ${name}`} className={countInputClass} onChange={(e) => onChange({ fromWeek: e.target.value })} />
      đến
      <input value={row.toWeek} disabled={row.postpartum} inputMode="numeric" maxLength={2} aria-label={`Đến tuần, ${name}`} className={countInputClass} onChange={(e) => onChange({ toWeek: e.target.value })} />
      <label className="ml-1 inline-flex items-center gap-1 text-[13px]">
        <input type="checkbox" checked={row.postpartum} className="h-4 w-4 accent-blue-600" onChange={(e) => onChange({ postpartum: e.target.checked })} />
        Sau sinh
      </label>
    </span>
  );
}
