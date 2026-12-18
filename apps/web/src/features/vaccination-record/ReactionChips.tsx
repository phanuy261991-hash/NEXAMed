import type { VaccinationReaction } from '@nexamed/shared';
import { VACCINATION_REACTION_LABELS } from '../vaccination-queue/vaccination-labels';

const REACTIONS = Object.keys(VACCINATION_REACTION_LABELS) as VaccinationReaction[];

/** Nút chọn "Tình trạng sau tiêm" (mockup D) — dùng ở hộp Hoàn thành theo dõi và Đính chính sổ tiêm. */
export function ReactionChips({ value, onChange }: { value: VaccinationReaction | ''; onChange: (v: VaccinationReaction) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Tình trạng sau tiêm">
      {REACTIONS.map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={value === r}
          onClick={() => onChange(r)}
          className={`rounded-md px-3.5 py-2 text-sm font-semibold transition-colors ${value === r ? 'bg-blue-600 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50'}`}
        >
          {VACCINATION_REACTION_LABELS[r]}
        </button>
      ))}
    </div>
  );
}
