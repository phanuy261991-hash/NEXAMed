import type { SpecialtyId } from '@nexamed/shared';
import { SPECIALTY_CHOICES, SPECIALTY_ORDER } from './branch-specialty';

/** Thẻ chọn 1-trong-nhiều theo token "Lựa chọn" (`ui-guidelines.md` mục 2.1, 12). */
const CHOICE_UNSELECTED = 'border-slate-300 bg-white hover:border-blue-400 hover:bg-brand-teal-tint';
const CHOICE_SELECTED = 'border-brand-teal bg-brand-teal text-white';

/** Chọn loại phòng khám (#329/#330): hai thẻ Đa khoa / Nhi khoa. Dùng ở form Sửa chi nhánh và form Thêm công ty (nền tảng); người gọi tự bọc `BoxedSection` + ghi chú. */
export function SpecialtyPicker({ value, onChange, ariaLabel }: { value: SpecialtyId; onChange: (id: SpecialtyId) => void; ariaLabel: string }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
            className={`flex items-start gap-3 rounded-lg border px-4 py-3.5 text-left transition-colors ${selected ? CHOICE_SELECTED : CHOICE_UNSELECTED}`}
          >
            <ChoiceIcon size={22} weight="regular" className={`mt-0.5 flex-none ${selected ? '' : 'text-slate-500'}`} aria-hidden="true" />
            <span className="min-w-0">
              <span className={`block text-[15px] font-semibold ${selected ? '' : 'text-slate-900'}`}>{choice.label}</span>
              <span className={`mt-0.5 block text-[13px] ${selected ? 'text-white/90' : 'text-slate-500'}`}>{choice.description}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
