import { useState } from 'react';
import { Heart } from '@phosphor-icons/react';
import type { PostpartumScreeningResponse } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { AmberNote } from '../care-episode/EpisodeDialog';
import { GynDialog } from '../gyn-care/GynDialog';
import { ChoiceField, radioOptions } from './ChoiceField';
import { MOOD_ANSWER_LABELS } from './postpartum-model';
import { useReloadPostpartumExam, useSavePostpartumScreeningMutation } from './postpartum.queries';
import { MOOD_INTRO, MOOD_QUESTIONS, isMoodPositive, moodOf, screeningBody, type Mood, type MoodAnswer } from './screening-draft';

const OPTIONS = radioOptions(MOOD_ANSWER_LABELS);
const SMALL = 'flex-none px-3 py-1.5 text-[13px]';

/** Hai câu hỏi sàng lọc; có câu "Có" thì nhắc làm thang EPDS. */
export function MoodQuestions({ value, onChange, hasEpds, onEpds }: { value: Mood; onChange: (value: Mood) => void; hasEpds: boolean; onEpds: () => void }) {
  const field = (key: keyof Mood) => <ChoiceField name={`pp-${key}`} label={MOOD_QUESTIONS[key]} options={OPTIONS} value={value[key] ?? ''} onChange={(v) => onChange({ ...value, [key]: v as MoodAnswer })} />;
  const button = (
    <Button type="button" variant="secondary" className={SMALL} onClick={onEpds}>
      {hasEpds ? 'Xem thang EPDS' : 'Làm thang EPDS'}
    </Button>
  );
  return (
    <>
      <BoxedSection badge="Tâm lý">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-slate-700">{MOOD_INTRO}</p>
          {field('lowMood')}
          {field('lowInterest')}
          {(hasEpds || !isMoodPositive(value)) && <div>{button}</div>}
        </div>
      </BoxedSection>
      {!hasEpds && isMoodPositive(value) && <AmberNote action={button}>Có câu trả lời Có: cho làm thang EPDS trước khi vào khám.</AmberNote>}
    </>
  );
}

/** Hộp hai câu hỏi mở từ phiếu khám, khi điều dưỡng chưa hỏi. */
export function MoodDialog({ encounterId, subtitle, screening, onEpds, onClose }: { encounterId: string; subtitle: string; screening: PostpartumScreeningResponse; onEpds: (mood: Mood) => void; onClose: () => void }) {
  const mutation = useSavePostpartumScreeningMutation(encounterId);
  const reload = useReloadPostpartumExam(encounterId);
  const { saveError, run } = useSaveAttempt();
  const [mood, setMood] = useState(() => moodOf(screening.item));
  const [checked, setChecked] = useState(false);
  const empty = mood.lowMood === null && mood.lowInterest === null;

  async function handleSubmit() {
    setChecked(true);
    if (empty) return;
    if (await run(() => mutation.mutateAsync(screeningBody(screening.item, mood)))) onClose();
  }
  return (
    <GynDialog
      nested
      icon={Heart}
      title="Sàng lọc tâm lý"
      subtitle={subtitle}
      pending={mutation.isPending}
      onSubmit={() => void handleSubmit()}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Lưu
          </Button>
        </>
      }
    >
      {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void reload().then(onClose, () => undefined) : undefined} />}
      {checked && empty && !saveError && <SaveErrorBanner message="Chọn câu trả lời." />}
      <div className="flex flex-col gap-4 pt-3">
        <MoodQuestions value={mood} onChange={setMood} hasEpds={screening.item?.epds != null} onEpds={() => onEpds(mood)} />
      </div>
    </GynDialog>
  );
}
