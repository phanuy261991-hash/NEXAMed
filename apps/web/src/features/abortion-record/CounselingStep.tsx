import { useState } from 'react';
import type { AbortionCounselingInput } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { Combobox, withLegacyValueOption } from '../../shared/ui/Combobox';
import { Textarea } from '../../shared/ui/Textarea';
import { useAuthStore } from '../auth/auth.store';
import { CONTRACEPTION_LABELS } from '../obgyn-history/obgyn-history-view';
import { CheckField, Field, optionsOf } from '../obgyn-history/fields';
import { ABORTION_LIMITS, COUNSELING_TOPIC_LABELS, keysOf } from './abortion-view';
import { StepSection } from './step-parts';
import { Lock, StepForm, saveSection, useStepDraft, type StepContext } from './step-context';

type Draft = Omit<AbortionCounselingInput, 'contraception'> & { contraception: string };
const TOPICS = keysOf(COUNSELING_TOPIC_LABELS);

/** Bước 2: điều dưỡng ghi được. Chưa đủ nội dung vẫn lưu được, nhưng chưa sang được bước Thực hiện. */
export function CounselingStep({ ctx }: { ctx: StepContext }) {
  const userId = useAuthStore((s) => s.user?.id);
  const saved = ctx.record?.counseling ?? null;
  const { staff } = ctx.data;
  const [d, patch, clear] = useStepDraft<Draft>(ctx, 'COUNSELING', () => ({
    topics: saved?.topics ?? [],
    decisionConfirmed: saved?.decisionConfirmed ?? false,
    contraception: saved?.contraception ?? '',
    counselorId: saved?.counselorId ?? staff.find((s) => s.id === userId)?.id ?? '',
    note: saved?.note ?? '',
  }));
  const [checked, setChecked] = useState(false);
  const options = withLegacyValueOption(staff.map((s) => ({ value: s.id, label: s.name })), d.counselorId).map((o) => (saved && o.value === saved.counselorId ? { ...o, label: saved.counselorName } : o));
  const full = ctx.record?.access === 'FULL';

  async function handleSubmit() {
    setChecked(true);
    if (d.counselorId === '') return;
    const response = await saveSection(ctx, { section: 'counseling', data: { ...d, contraception: (d.contraception || null) as AbortionCounselingInput['contraception'], note: d.note.trim() } });
    if (!response) return;
    clear();
    if (full && !ctx.amending && response.record?.steps.COUNSELING) ctx.goTo('CONSENT');
  }

  return (
    <StepForm
      ctx={ctx}
      onSubmit={() => void handleSubmit()}
      actions={
        <Button type="submit" loading={ctx.pending}>
          {full ? 'Lưu, sang cam kết' : 'Lưu'}
        </Button>
      }
    >
      <Lock ctx={ctx}>
        <StepSection title="Đã tư vấn">
          <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2">
            {TOPICS.map((k) => (
              <CheckField key={k} id={`ab-topic-${k}`} label={COUNSELING_TOPIC_LABELS[k]} checked={d.topics.includes(k)} onChange={(on) => patch({ topics: on ? [...d.topics, k] : d.topics.filter((t) => t !== k) })} />
            ))}
          </div>
        </StepSection>
        <CheckField id="ab-decision" label="Người bệnh khẳng định quyết định phá thai" checked={d.decisionConfirmed} onChange={(decisionConfirmed) => patch({ decisionConfirmed })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="ab-contraception" label="Biện pháp tránh thai chọn dùng">
            <Combobox id="ab-contraception" value={d.contraception} options={optionsOf(CONTRACEPTION_LABELS, 'Chưa chọn')} onChange={(contraception) => patch({ contraception })} disabled={ctx.readOnly} />
          </Field>
          <Field id="ab-counselor" label="Người tư vấn" required error={checked && d.counselorId === '' ? 'Chọn người tư vấn.' : undefined}>
            <Combobox id="ab-counselor" value={d.counselorId} options={options} onChange={(counselorId) => patch({ counselorId })} placeholder="Chọn người tư vấn" disabled={ctx.readOnly} />
          </Field>
        </div>
        <Textarea id="ab-counseling-note" label="Ghi chú" rows={2} maxLength={ABORTION_LIMITS.text} value={d.note} onChange={(e) => patch({ note: e.target.value })} />
      </Lock>
    </StepForm>
  );
}
