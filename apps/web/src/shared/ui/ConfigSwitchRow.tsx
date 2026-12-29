import { ToggleSwitch } from './ToggleSwitch';

/** Một công tắc trong thẻ cấu hình: tên, một câu mô tả, nút bật tắt ở cuối dòng. */
export function ConfigSwitchRow({ title, description, checked, disabled, onChange, first }: { title: string; description: string; checked: boolean; disabled: boolean; onChange: (next: boolean) => void; first?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-4 ${first ? '' : 'border-t border-slate-200 pt-3'}`}>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-800">{title}</p>
        <p className="mt-0.5 text-xs text-slate-500">{description}</p>
      </div>
      <ToggleSwitch checked={checked} disabled={disabled} onChange={onChange} label={title} />
    </div>
  );
}
