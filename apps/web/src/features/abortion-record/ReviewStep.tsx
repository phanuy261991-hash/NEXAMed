import { useState } from 'react';
import type { AbortionEncounterResponse, AbortionFullView } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { Facts, RadioField } from '../care-episode/EpisodeDialog';
import { formatDay } from '../care-episode/pregnancy-view';
import { Field, InputField, optionsOf } from '../obgyn-history/fields';
import { CONTRACEPTION_LABELS } from '../obgyn-history/obgyn-history-view';
import { ABORTION_LIMITS, ABORTION_MANAGEMENT_LABELS, ABORTION_REVIEW_OUTCOME_LABELS, REVIEW_BLEEDING_LABELS, historyLine, radioOptions, toReviewDraft, toReviewInput, validateReview } from './abortion-view';
import { StepSection, ToneStrip } from './step-parts';
import { Lock, StepForm, saveSection, useStepDraft, type StepContext } from './step-context';

/** Bước 5: khám lại. Đã hoàn toàn thì ký để kết thúc; còn sót hoặc còn thai thì chọn xử trí, hồ sơ vẫn mở. */
export function ReviewStep({ ctx, record, para }: { ctx: StepContext; record: AbortionFullView; para: AbortionEncounterResponse['para'] }) {
  const { reviews, draftReview, counseling, procedure, pastProcedures } = record.content;
  const signed = record.status !== 'OPEN';
  const shown = signed ? (reviews.at(-1) ?? null) : draftReview;
  const earlier = signed ? reviews.slice(0, -1) : reviews;
  const [d, patch, clear] = useStepDraft(ctx, 'RESULT', () => toReviewDraft(shown, counseling?.contraception ?? null));
  const [checked, setChecked] = useState(false);
  const rules = { today: ctx.today, performedOn: record.performedOn ?? '', medical: procedure === null && pastProcedures.length === 0, amend: ctx.amending };
  const errors = checked ? validateReview(d, rules) : {};
  const complete = d.outcome === 'COMPLETE';
  const transfer = d.management === 'TRANSFER';

  if (!record.steps.PERFORM && !(signed && shown)) {
    return (
      <StepForm ctx={{ ...ctx, startAmend: null }} onSubmit={() => undefined}>
        <EarlierReviews reviews={earlier} />
        <p className="text-sm text-slate-600">{signed ? 'Hồ sơ kết thúc khi chưa thực hiện nên không có kết quả.' : 'Ghi phần thực hiện trước rồi mới ghi kết quả.'}</p>
      </StepForm>
    );
  }

  const valid = () => {
    setChecked(true);
    return Object.keys(validateReview(d, rules)).length === 0;
  };
  async function save(close: boolean) {
    if (!valid()) return;
    const response = await saveSection(ctx, { section: 'review', data: toReviewInput(d) });
    if (!response) return;
    clear();
    if (close) ctx.close();
    else if (!ctx.amending && !complete && !transfer) ctx.goTo('PERFORM');
  }
  async function sign() {
    if (!valid()) return;
    if (await ctx.submit((version) => ({ type: 'sign', body: { version, data: toReviewInput(d) } }))) ctx.close();
  }

  return (
    <StepForm
      ctx={ctx}
      onSubmit={() => void (complete && !ctx.amending ? sign() : save(false))}
      actions={
        complete ? (
          <>
            <Button type="button" variant="secondary" disabled={ctx.pending} onClick={() => void save(true)}>
              Lưu nháp
            </Button>
            <Button type="submit" loading={ctx.pending}>
              Ký và kết thúc
            </Button>
          </>
        ) : (
          <Button type="submit" loading={ctx.pending}>
            {transfer ? 'Lưu chuyển tuyến' : 'Lưu, sang thực hiện'}
          </Button>
        )
      }
    >
      <EarlierReviews reviews={earlier} />
      <Lock ctx={ctx}>
        <StepSection title="Khám lại">
          <Lock ctx={{ ...ctx, readOnly: ctx.readOnly || ctx.amending }}>
            <RadioField name="ab-outcome" label="Kết quả" required options={radioOptions(ABORTION_REVIEW_OUTCOME_LABELS)} value={d.outcome} onChange={(v) => patch({ outcome: v as typeof d.outcome })} error={errors.outcome} />
          </Lock>
          {d.outcome !== '' && (
            <div className="grid gap-3 sm:grid-cols-3">
              {complete && (
                <Field id="ab-expelled" label="Ngày sẩy thai" required={rules.medical} error={errors.expelledOn}>
                  <DateInput id="ab-expelled" value={d.expelledOn} onChange={(expelledOn) => patch({ expelledOn })} />
                </Field>
              )}
              <Field id="ab-rv-bleeding" label="Ra máu">
                <Combobox id="ab-rv-bleeding" value={d.bleeding} options={optionsOf(REVIEW_BLEEDING_LABELS, 'Chưa ghi')} onChange={(bleeding) => patch({ bleeding })} disabled={ctx.readOnly} />
              </Field>
              <InputField id="ab-rv-us" label="Siêu âm" value={d.ultrasound} onChange={(ultrasound) => patch({ ultrasound })} maxLength={ABORTION_LIMITS.text} className={complete ? '' : 'sm:col-span-2'} />
            </div>
          )}
          {complete && (
            <Field id="ab-rv-contraception" label="Tránh thai từ hôm nay">
              <Combobox id="ab-rv-contraception" value={d.contraception} options={optionsOf(CONTRACEPTION_LABELS, 'Chưa chọn')} onChange={(contraception) => patch({ contraception })} disabled={ctx.readOnly} />
            </Field>
          )}
        </StepSection>
        {d.outcome !== '' && !complete && (
          <StepSection title="Xử trí">
            <Lock ctx={{ ...ctx, readOnly: ctx.readOnly || ctx.amending }}>
              <RadioField name="ab-management" label="Xử trí" required options={radioOptions(ABORTION_MANAGEMENT_LABELS)} value={d.management} onChange={(management) => patch({ management })} error={errors.management} />
            </Lock>
            {transfer ? (
              <InputField id="ab-rv-transfer" label="Nơi chuyển đến" required value={d.transferTo} onChange={(transferTo) => patch({ transferTo })} maxLength={ABORTION_LIMITS.shortText} error={errors.transferTo} />
            ) : (
              !signed && (
                <>
                  <ToneStrip tone="neutral">Hồ sơ thai kỳ vẫn mở tới khi có kết quả hoàn toàn.</ToneStrip>
                  <Field id="ab-rv-follow" label="Hẹn khám lại" required error={errors.followUpOn} className="sm:w-1/2">
                    <DateInput id="ab-rv-follow" value={d.followUpOn} onChange={(followUpOn) => patch({ followUpOn })} />
                  </Field>
                </>
              )
            )}
          </StepSection>
        )}
      </Lock>
      {complete && !signed && record.performedOn && (
        <>
          <StepSection title="Sẽ ghi vào Tiền sử sản phụ khoa">
            <Facts
              rows={[
                ['Lần mang thai', historyLine(record)],
                ...(para ? [['PARA', `${para.before} thành ${para.after}`] as [string, string]] : []),
                ['Hồ sơ thai kỳ', record.episodeTitle ? `${record.episodeTitle} được đóng` : 'Tạo một hồ sơ đã kết thúc'],
                ['Người xem được', 'Người có quyền xem thông tin hạn chế'],
              ]}
            />
          </StepSection>
          <p className="text-[13px] text-slate-600">Ký xong thì không sửa trực tiếp, chỉ đính chính.</p>
        </>
      )}
    </StepForm>
  );
}

function EarlierReviews({ reviews }: { reviews: AbortionFullView['content']['reviews'] }) {
  if (reviews.length === 0) return null;
  return (
    <StepSection title="Các lần khám lại trước">
      <ul className="space-y-1 text-sm text-slate-900">
        {reviews.map((r, i) => (
          <li key={i} className="[overflow-wrap:anywhere]">
            <span className="font-semibold tabular-nums">{formatDay(r.reviewedOn)}</span>: {[ABORTION_REVIEW_OUTCOME_LABELS[r.outcome], r.management && ABORTION_MANAGEMENT_LABELS[r.management], r.ultrasound, r.byName].filter(Boolean).join(', ')}
          </li>
        ))}
      </ul>
    </StepSection>
  );
}
