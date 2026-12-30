import { DateInput } from './DateInput';
import { TimeInput } from './TimeInput';

/** Ô ngày và ô giờ cạnh nhau (giờ Việt Nam, 24 giờ). Nhãn của cặp trỏ vào ô ngày qua `id`. */
export function DateTimeInput({ id, label, value, onChange, disabled }: { id: string; /** Để trình đọc màn hình gọi đúng tên ô giờ. */ label: string; value: { date: string; time: string }; onChange: (value: { date: string; time: string }) => void; disabled?: boolean }) {
  return (
    <div className="flex gap-2" role="group" aria-label={label}>
      <DateInput id={id} value={value.date} onChange={(date) => onChange({ ...value, date })} disabled={disabled} className="min-w-0 flex-1" />
      <TimeInput
        id={`${id}-time`}
        value={value.time}
        onChange={(time) => onChange({ ...value, time })}
        disabled={disabled}
        className="w-[76px] flex-none rounded-md border border-slate-300 px-2 py-2 text-center text-[15px] font-normal tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-600"
      />
    </div>
  );
}
