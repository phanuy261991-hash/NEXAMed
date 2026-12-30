import { useState } from 'react';
import { Button } from '../../shared/ui/Button';
import { DateInput } from '../../shared/ui/DateInput';
import { InfoStrip } from '../../shared/ui/InfoStrip';
import { Textarea } from '../../shared/ui/Textarea';
import { formatGestationalAge } from '../care-episode/pregnancy-view';
import { RadioField } from '../care-episode/EpisodeDialog';
import { CheckField, Field, InputField } from '../obgyn-history/fields';
import {
  ABORTION_CARE_METHOD_LABELS,
  ABORTION_CAUTION_LABELS,
  ABORTION_CONTRAINDICATION_LABELS,
  ABORTION_HOME_MAX_DAYS,
  ABORTION_LIMITS,
  ABORTION_MAX_DAYS,
  assessmentAges,
  gestationText,
  keysOf,
  radioOptions,
  toAssessmentDraft,
  toAssessmentInput,
  validateAssessment,
} from './abortion-view';
import { FieldError, StepSection, ToneStrip } from './step-parts';
import { Lock, StepForm, saveSection, useStepDraft, type StepContext } from './step-context';

const toggle = <T,>(list: readonly T[], item: T, on: boolean): T[] => (on ? [...list, item] : list.filter((x) => x !== item));
const METHODS = radioOptions(ABORTION_CARE_METHOD_LABELS);

/** Bước 1: tuổi thai, phương pháp, chống chỉ định. Quá 12 tuần thì chỉ còn chuyển tuyến. */
export function AssessmentStep({ ctx, onCancelRecord }: { ctx: StepContext; /** Dừng hồ sơ khi người bệnh đổi ý, chưa thực hiện. */ onCancelRecord: (() => void) | null }) {
  const saved = ctx.record?.access === 'FULL' ? ctx.record.content.assessment : null;
  const [d, patch, clear] = useStepDraft(ctx, 'ASSESSMENT', () => toAssessmentDraft(saved, ctx.data.suggestion));
  const [checked, setChecked] = useState(false);
  const day = ctx.readOnly && saved ? saved.assessedOn : ctx.today;
  const ages = assessmentAges(d, day);
  const tooLate = ages.used !== null && ages.used > ABORTION_MAX_DAYS;
  const draft = tooLate ? { ...d, method: 'TRANSFER' as const } : d;
  const errors = checked ? validateAssessment(draft, ctx.today) : {};
  const transfer = draft.method === 'TRANSFER';

  async function handleSubmit() {
    setChecked(true);
    if (Object.keys(validateAssessment(draft, ctx.today)).length > 0) return;
    const response = await saveSection(ctx, { section: 'assessment', data: toAssessmentInput(draft) });
    if (!response) return;
    clear();
    if (!transfer) ctx.goTo('COUNSELING');
  }

  return (
    <StepForm
      ctx={ctx}
      onSubmit={() => void handleSubmit()}
      extra={
        onCancelRecord && (
          <Button type="button" variant="dangerGhost" onClick={onCancelRecord}>
            Dừng hồ sơ
          </Button>
        )
      }
      actions={
        <Button type="submit" loading={ctx.pending}>
          {transfer ? 'Lưu chuyển tuyến' : 'Lưu, sang tư vấn'}
        </Button>
      }
    >
      <Lock ctx={ctx}>
        <StepSection title="Tuổi thai">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="ab-lmp" label="Kinh cuối" error={errors.lmpOn}>
              <DateInput id="ab-lmp" value={d.lmpOn} onChange={(lmpOn) => patch({ lmpOn })} />
            </Field>
            <InputField id="ab-lmp-age" label="Theo kinh cuối" value={gestationText(ages.lmp)} onChange={() => undefined} disabled />
            <InputField id="ab-us-age" label="Theo siêu âm" value={gestationText(ages.ultrasound)} onChange={() => undefined} disabled />
            <Field id="ab-us-on" label="Ngày siêu âm" error={errors.ultrasoundOn}>
              <DateInput id="ab-us-on" value={d.ultrasoundOn} onChange={(ultrasoundOn) => patch({ ultrasoundOn })} />
            </Field>
            <Field id="ab-us-weeks" label="Tuổi thai trên siêu âm" error={errors.ultrasoundWeeks} className="sm:col-span-2">
              <div className="grid grid-cols-2 gap-3">
                <SuffixInput id="ab-us-weeks" label="Tuần" suffix="tuần" value={d.ultrasoundWeeks} onChange={(ultrasoundWeeks) => patch({ ultrasoundWeeks })} />
                <SuffixInput id="ab-us-rest" label="Ngày lẻ" suffix="ngày" value={d.ultrasoundRest} onChange={(ultrasoundRest) => patch({ ultrasoundRest })} />
              </div>
            </Field>
          </div>
          <RadioField
            name="ab-basis"
            label="Dùng để tính"
            options={[
              { value: 'LMP', label: 'Kinh cuối' },
              { value: 'ULTRASOUND', label: 'Siêu âm' },
            ]}
            value={d.datingBasis}
            onChange={(v) => patch({ datingBasis: v as typeof d.datingBasis })}
            error={errors.datingBasis}
          />
          <InputField id="ab-us-note" label="Kết quả siêu âm" value={d.ultrasoundNote} onChange={(ultrasoundNote) => patch({ ultrasoundNote })} maxLength={ABORTION_LIMITS.text} />
        </StepSection>

        {tooLate && <ToneStrip tone="danger">Thai {formatGestationalAge(ages.used!)}, quá giới hạn 12 tuần 0 ngày của phòng khám. Chỉ chuyển tuyến được.</ToneStrip>}

        <StepSection title="Phương pháp">
          <RadioField name="ab-method" label="Phương pháp" required options={tooLate ? METHODS.filter((m) => m.value === 'TRANSFER') : METHODS} value={draft.method} onChange={(v) => patch({ method: v as typeof d.method })} error={errors.method} />
          {draft.method === 'MEDICAL' && ages.used !== null && ages.used >= 0 && (
            <InfoStrip>{ages.used <= ABORTION_HOME_MAX_DAYS ? 'Thai đến hết 9 tuần 0 ngày: dùng thuốc và theo dõi tại nhà.' : 'Thai trên 9 tuần 0 ngày: dùng thuốc và theo dõi tại cơ sở y tế.'}</InfoStrip>
          )}
          {transfer && (
            <>
              <InputField id="ab-transfer-to" label="Nơi chuyển đến" required value={d.transferTo} onChange={(transferTo) => patch({ transferTo })} maxLength={ABORTION_LIMITS.shortText} error={errors.transferTo} />
              <Textarea id="ab-transfer-note" label="Lý do, ghi chú" rows={2} maxLength={ABORTION_LIMITS.text} value={d.transferNote} onChange={(e) => patch({ transferNote: e.target.value })} />
              {!ctx.readOnly && <p className="text-[13px] text-slate-600">Lưu xong thì hồ sơ kết thúc.</p>}
            </>
          )}
        </StepSection>

        {draft.method === 'MEDICAL' && (
          <StepSection title="Chống chỉ định của thuốc">
            <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
              {keysOf(ABORTION_CONTRAINDICATION_LABELS).map((k) => (
                <CheckField key={k} id={`ab-ci-${k}`} label={ABORTION_CONTRAINDICATION_LABELS[k]} checked={d.contraindications.includes(k)} onChange={(on) => patch({ contraindications: toggle(d.contraindications, k, on), noneOfAbove: false })} />
              ))}
            </div>
            <div className="border-t border-slate-200 pt-3">
              <p className="mb-2.5 text-sm font-semibold text-slate-800">Cần thận trọng</p>
              <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
                {keysOf(ABORTION_CAUTION_LABELS).map((k) => (
                  <CheckField key={k} id={`ab-ca-${k}`} label={ABORTION_CAUTION_LABELS[k]} checked={d.cautions.includes(k)} onChange={(on) => patch({ cautions: toggle(d.cautions, k, on), noneOfAbove: false })} />
                ))}
              </div>
            </div>
            <CheckField
              id="ab-none"
              label="Đã hỏi và khám, không có mục nào ở trên"
              checked={d.noneOfAbove}
              onChange={(noneOfAbove) => patch(noneOfAbove ? { noneOfAbove, contraindications: [], cautions: [] } : { noneOfAbove })}
            />
            <FieldError>{errors.noneOfAbove}</FieldError>
          </StepSection>
        )}
      </Lock>
    </StepForm>
  );
}

function SuffixInput({ id, label, suffix, value, onChange }: { id: string; label: string; suffix: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="relative">
      <input
        id={id}
        aria-label={label}
        inputMode="numeric"
        autoComplete="off"
        maxLength={2}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
        className="w-full rounded-md border border-slate-300 py-2 pl-3 pr-14 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-600"
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">{suffix}</span>
    </div>
  );
}
