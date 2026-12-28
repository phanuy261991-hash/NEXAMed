import { useState } from 'react';
import { ShieldWarning } from '@phosphor-icons/react';
import type { CareEpisode, PregnancyRiskFactor, PregnancyRiskLevel } from '@nexamed/shared';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { InputField } from '../obgyn-history/fields';
import { EpisodeDialog, RadioField, type EpisodePatient } from './EpisodeDialog';
import { PREGNANCY_EPISODE_LIMITS, PREGNANCY_RISK_FACTORS, PREGNANCY_RISK_FACTOR_LABELS, PREGNANCY_RISK_LEVEL_LABELS } from './pregnancy-view';

const LEVEL_OPTIONS = Object.entries(PREGNANCY_RISK_LEVEL_LABELS).map(([value, label]) => ({ value, label }));

/** Yếu tố nguy cơ và mức nguy cơ. Yếu tố phần mềm tìm thấy được tích sẵn ở lần đánh giá đầu; mức luôn do bác sĩ chọn. */
export function PregnancyRiskDialog({ patient, episode, onClose }: { patient: EpisodePatient; episode: CareEpisode; onClose: () => void }) {
  const found = new Map(episode.foundRisks.map((r) => [r.code, r.detail]));
  const [picked, setPicked] = useState<ReadonlySet<PregnancyRiskFactor>>(() => new Set([...episode.riskFactors, ...(episode.riskLevel === null ? found.keys() : [])]));
  const [other, setOther] = useState(episode.riskOther ?? '');
  const [level, setLevel] = useState<PregnancyRiskLevel | ''>(episode.riskLevel ?? '');
  const [showErrors, setShowErrors] = useState(false);

  function toggle(code: PregnancyRiskFactor, on: boolean) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(code);
      else next.delete(code);
      return next;
    });
  }
  const row = (code: PregnancyRiskFactor) => (
    <label key={code} className="flex cursor-pointer items-center gap-2.5 border-b border-slate-100 py-2 text-sm font-semibold text-slate-800">
      <input type="checkbox" checked={picked.has(code)} onChange={(e) => toggle(code, e.target.checked)} className="h-4 w-4 flex-none accent-blue-600" />
      <span className="min-w-0 flex-1">{PREGNANCY_RISK_FACTOR_LABELS[code]}</span>
      {found.has(code) && <span className="text-[13px] font-normal text-slate-600">{found.get(code)}</span>}
    </label>
  );

  return (
    <EpisodeDialog
      patientId={patient.id}
      icon={ShieldWarning}
      title="Nguy cơ thai kỳ"
      subtitle={`${patient.fullName} · ${patient.patientCode} · ${episode.title}`}
      submitLabel="Lưu"
      buildAction={() => {
        setShowErrors(true);
        return level === '' ? null : { type: 'risk', id: episode.id, body: { riskFactors: PREGNANCY_RISK_FACTORS.filter((f) => picked.has(f)), riskOther: other.trim() || null, riskLevel: level, version: episode.version } };
      }}
      onClose={onClose}
    >
      <div className="flex flex-col gap-7 pt-3">
        {found.size > 0 && <BoxedSection badge="Tìm thấy trong hồ sơ">{[...found.keys()].map(row)}</BoxedSection>}
        <BoxedSection badge="Yếu tố khác">
          <div className="grid grid-cols-1 gap-x-7 sm:grid-cols-2">{PREGNANCY_RISK_FACTORS.filter((f) => !found.has(f)).map(row)}</div>
        </BoxedSection>
      </div>
      <InputField id="risk-other" label="Yếu tố nguy cơ khác" maxLength={PREGNANCY_EPISODE_LIMITS.text} value={other} onChange={setOther} />
      <RadioField name="risk-level" label="Mức nguy cơ" required options={LEVEL_OPTIONS} value={level} onChange={(v) => setLevel(v as PregnancyRiskLevel)} error={showErrors && level === '' ? 'Chọn mức nguy cơ.' : undefined} />
    </EpisodeDialog>
  );
}
