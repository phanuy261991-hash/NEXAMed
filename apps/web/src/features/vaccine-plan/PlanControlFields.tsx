import type { ReactNode } from 'react';
import { DateInput } from '../../shared/ui/DateInput';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { PERIOD_OPTIONS, SINGLE_OPTIONS, type PlanControls } from './vaccine-plan-model';

const LABEL = 'mb-1.5 block text-sm font-semibold text-slate-800';

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div>
      {htmlFor ? (
        <label htmlFor={htmlFor} className={LABEL}>
          {label}
        </label>
      ) : (
        <span className={LABEL}>{label}</span>
      )}
      {children}
    </div>
  );
}

/** Ba điều kiện tính nhu cầu (kỳ, tiêm lẻ, dự phòng) — dùng ở tab "Nhu cầu và đặt hàng" và hộp "Lập bảng dự toán". */
export function PlanControlFields({ idPrefix, value, onChange, error }: { idPrefix: string; value: PlanControls; onChange: (next: PlanControls) => void; error: string | null }) {
  const set = (patch: Partial<PlanControls>) => onChange({ ...value, ...patch });
  return (
    <>
      <div className="flex flex-wrap items-start gap-x-7 gap-y-3">
        <Field label="Tính nhu cầu cho">
          <SegmentedToggle items={PERIOD_OPTIONS} value={value.period} onChange={(period) => set({ period })} ariaLabel="Tính nhu cầu cho" />
        </Field>
        {value.period === 'CUSTOM' && (
          <Field label="Đến ngày" htmlFor={`${idPrefix}-to`}>
            <DateInput id={`${idPrefix}-to`} value={value.to} onChange={(to) => set({ to })} className="w-40" />
          </Field>
        )}
        <Field label="Tiêm lẻ dự kiến">
          <SegmentedToggle items={SINGLE_OPTIONS} value={value.single} onChange={(single) => set({ single })} ariaLabel="Tiêm lẻ dự kiến" />
        </Field>
        <Field label="Dự phòng" htmlFor={`${idPrefix}-reserve`}>
          <div className="flex items-center gap-2 text-sm text-slate-800">
            <input
              id={`${idPrefix}-reserve`}
              inputMode="numeric"
              autoComplete="off"
              value={value.reserve}
              onChange={(e) => set({ reserve: e.target.value.replace(/\D/g, '').slice(0, 3) })}
              className="w-16 rounded-md border border-slate-300 px-2.5 py-2 text-right text-sm tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            %
          </div>
        </Field>
      </div>
      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
    </>
  );
}
