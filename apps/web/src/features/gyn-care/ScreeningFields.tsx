import type { HpvType, ScreeningKind } from '@nexamed/shared';
import { FieldError } from '../abortion-record/step-parts';
import { radioOptions } from '../abortion-record/abortion-view';
import { RadioField } from '../care-episode/EpisodeDialog';
import { CheckField } from '../obgyn-history/fields';
import type { ScreeningDraft } from './gyn-care-view';
import { CYTOLOGY_HINTS, HPV_TYPES, HPV_TYPE_LABELS, SCREENING_OUTCOMES, SCREENING_OUTCOME_LABELS } from './screening-model';

const QUALITY = [
  { value: 'OK', label: 'Đạt' },
  { value: 'BAD', label: 'Không đạt, lấy lại' },
];
const CYTOLOGY_OPTIONS = SCREENING_OUTCOMES.CYTOLOGY.filter((o) => o !== 'UNSATISFACTORY').map((value) => ({ value, label: SCREENING_OUTCOME_LABELS.CYTOLOGY[value]! }));

/** Ô phân loại kết quả tầm soát, dùng ở màn nhập kết quả, hộp duyệt của đối tác và hộp ghi kết quả nơi khác. */
export function ScreeningFields({ id, method, value, onChange, disabled = false, error }: { id: string; method: ScreeningKind; value: ScreeningDraft; onChange: (value: ScreeningDraft) => void; disabled?: boolean; error?: string }) {
  const pick = (outcome: string) => onChange({ outcome, hpvTypes: outcome === 'POSITIVE' ? value.hpvTypes : [] });
  const toggle = (type: HpvType, on: boolean) => onChange({ ...value, hpvTypes: HPV_TYPES.filter((t) => (t === type ? on : value.hpvTypes.includes(t))) });
  const unsatisfactory = value.outcome === 'UNSATISFACTORY';
  return (
    <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-3 border-0 p-0">
      {method === 'CYTOLOGY' ? (
        <>
          <RadioField name={`${id}-quality`} label="Chất lượng mẫu" options={QUALITY} value={unsatisfactory ? 'BAD' : 'OK'} onChange={(q) => pick(q === 'BAD' ? 'UNSATISFACTORY' : '')} />
          {!unsatisfactory && <RadioField name={`${id}-outcome`} label="Kết quả" required options={CYTOLOGY_OPTIONS} value={value.outcome} onChange={pick} />}
          {CYTOLOGY_HINTS[value.outcome] && <p className="text-[13px] text-slate-600">{CYTOLOGY_HINTS[value.outcome]}</p>}
        </>
      ) : (
        <RadioField name={`${id}-outcome`} label="Kết quả" required options={radioOptions(SCREENING_OUTCOME_LABELS[method])} value={value.outcome} onChange={pick} />
      )}
      {method === 'HPV' && value.outcome === 'POSITIVE' && (
        <div className="flex flex-wrap gap-x-6 gap-y-2" role="group" aria-label="Týp HPV">
          {HPV_TYPES.map((t) => (
            <CheckField key={t} id={`${id}-hpv-${t}`} label={HPV_TYPE_LABELS[t]} checked={value.hpvTypes.includes(t)} onChange={(on) => toggle(t, on)} />
          ))}
        </div>
      )}
      <FieldError>{error}</FieldError>
    </fieldset>
  );
}
