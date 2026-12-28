import { Check } from '@phosphor-icons/react';
import type { SpecialtyId } from '@nexamed/shared';
import { SPECIALTY_CHOICES, SPECIALTY_ORDER } from './branch-specialty';

/** Thẻ chọn 1-trong-nhiều theo token "Lựa chọn" (`ui-guidelines.md` mục 2.1, 12). */
const CHOICE_UNSELECTED = 'border-slate-300 bg-white hover:border-blue-400 hover:bg-brand-teal-tint';
const CHOICE_SELECTED = 'border-brand-teal bg-brand-teal text-white';

/** Chọn MỘT loại phòng khám cho chi nhánh đầu tiên ở form Thêm công ty (nền tảng, #330); người gọi tự bọc `BoxedSection` + ghi chú. */
export function SpecialtyPicker({ value, onChange, ariaLabel }: { value: SpecialtyId; onChange: (id: SpecialtyId) => void; ariaLabel: string }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {SPECIALTY_ORDER.map((id) => {
        const choice = SPECIALTY_CHOICES[id];
        const selected = value === id;
        const ChoiceIcon = choice.icon;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(id)}
            className={`flex items-center gap-3 rounded-lg border px-4 py-3 text-left transition-colors ${selected ? CHOICE_SELECTED : CHOICE_UNSELECTED}`}
          >
            <ChoiceIcon size={22} weight="regular" className={`flex-none ${selected ? '' : 'text-slate-500'}`} aria-hidden="true" />
            <span className={`min-w-0 text-[15px] font-semibold ${selected ? '' : 'text-slate-900'}`}>{choice.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Chọn NHIỀU loại ở form Sửa chi nhánh (#359): dấu tích hình tròn (chủ dự án chốt 28/12/2026), tích/bỏ tích từng loại; người gọi giữ quy tắc "ít nhất một". */
export function SpecialtyChecklist({ value, onChange, ariaLabel }: { value: readonly SpecialtyId[]; onChange: (ids: SpecialtyId[]) => void; ariaLabel: string }) {
  return (
    <div role="group" aria-label={ariaLabel} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {SPECIALTY_ORDER.map((id) => {
        const checked = value.includes(id);
        return (
          <label
            key={id}
            htmlFor={`specialty-${id}`}
            className={`relative flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 transition-colors ${checked ? 'border-brand-teal bg-brand-teal-tint' : 'border-slate-300 bg-white hover:border-blue-400'}`}
          >
            <input
              id={`specialty-${id}`}
              type="checkbox"
              checked={checked}
              onChange={(e) => onChange(SPECIALTY_ORDER.filter((s) => (s === id ? e.target.checked : value.includes(s))))}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={`flex h-5 w-5 flex-none items-center justify-center rounded-full border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-focus-visible:ring-offset-2 ${checked ? 'border-brand-teal bg-brand-teal' : 'border-slate-300 bg-white'}`}
            >
              {checked && <Check size={12} weight="bold" className="text-white" />}
            </span>
            <span className="min-w-0 text-[15px] font-semibold text-slate-900">{SPECIALTY_CHOICES[id].label}</span>
          </label>
        );
      })}
    </div>
  );
}
