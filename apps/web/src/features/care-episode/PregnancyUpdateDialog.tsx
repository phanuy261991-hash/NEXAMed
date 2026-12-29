import { useState } from 'react';
import { Baby } from '@phosphor-icons/react';
import type { CareEpisode } from '@nexamed/shared';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { Field, InputField, optionsOf } from '../obgyn-history/fields';
import { DatingFields, DatingResult } from './DatingFields';
import { AmberNote, EpisodeDialog, RadioField, type EpisodePatient } from './EpisodeDialog';
import {
  CHORIONICITY_LABELS,
  PREGNANCY_EPISODE_LIMITS,
  PREGNANCY_RISK_LEVEL_LABELS,
  datingHistoryText,
  datingSourceText,
  defaultFetusNames,
  emptyDating,
  episodeGestation,
  formatDay,
  formatGestationalAge,
  isDatingBlank,
  readDating,
  ultrasoundCompareText,
  type DatingFormValues,
} from './pregnancy-view';

const FETUS_COUNT_OPTIONS = ['1', '2', '3', '4', '5'].map((v) => ({ value: v, label: v }));
const ORDINALS = ['nhất', 'hai', 'ba', 'tư', 'năm'];

export function FetusCountField({ id, label = 'Số thai', value, onChange }: { id: string; label?: string; value: number; onChange: (count: number) => void }) {
  return (
    <Field id={id} label={label} className="w-28 flex-none">
      <Combobox id={id} value={String(value)} onChange={(v) => v !== '' && onChange(Number(v))} options={FETUS_COUNT_OPTIONS} />
    </Field>
  );
}

/** Cập nhật ngày dự sinh (kèm gợi ý khi siêu âm lệch), số thai, tên từng thai, ghi chú. Phần mềm chỉ gợi ý; ngày chỉ đổi khi bác sĩ chọn. */
export function PregnancyUpdateDialog({ patient, episode, initialDating, onClose }: { patient: EpisodePatient; episode: CareEpisode; /** Ngày theo siêu âm vừa đo, mở từ màn Nhập kết quả: điền và chọn sẵn, bác sĩ còn ghi lý do rồi mới lưu. */ initialDating?: DatingFormValues; onClose: () => void }) {
  const today = getVietnamTodayDateString();
  const [dating, setDating] = useState<DatingFormValues>(() => initialDating ?? emptyDating('ULTRASOUND'));
  const [useNew, setUseNew] = useState(initialDating !== undefined);
  const [reason, setReason] = useState('');
  const [fetusCount, setFetusCount] = useState(episode.fetusCount);
  const [names, setNames] = useState<string[]>(episode.fetusNames);
  const [chorionicity, setChorionicity] = useState<string>(episode.chorionicity ?? '');
  const [riskLevel, setRiskLevel] = useState(episode.riskLevel);
  const [note, setNote] = useState(episode.note ?? '');
  const [showErrors, setShowErrors] = useState(false);

  const read = readDating(dating, { today, openedOn: episode.openedOn });
  const blank = isDatingBlank(dating);
  const current = episode.dueDate === null ? null : { method: episode.datingMethod, dueDate: episode.dueDate };
  // Hồ sơ chưa có ngày dự sinh thì không có gì để so: nhập đủ là dùng luôn.
  const applied = !blank && read.input !== null && (current === null || useNew);
  const compare = current && read.dueDate && dating.method === 'ULTRASOUND' ? ultrasoundCompareText(current, { referenceOn: dating.referenceOn, dueDate: read.dueDate }) : null;
  const newLabel = `${datingSourceText(dating.method, null)}${current?.method === dating.method ? ' mới' : ''}`;
  const ageToday = (dueDate: string) => {
    const at = episodeGestation(dueDate, today);
    return at ? formatGestationalAge(at.days) : '—';
  };

  const datingErrors = showErrors && !blank ? read.errors : {};
  const reasonMissing = applied && current !== null && reason.trim() === '';
  const nameErrors = names.map((n, i) => (n.trim() === '' ? 'Nhập tên.' : names.some((m, j) => j !== i && m.trim().toLocaleLowerCase('vi-VN') === n.trim().toLocaleLowerCase('vi-VN')) ? 'Tên bị trùng.' : undefined));

  function changeFetusCount(count: number) {
    setFetusCount(count);
    setNames(defaultFetusNames(count).map((name, i) => names[i] ?? name));
    if (count < 2) setChorionicity('');
  }

  function buildAction() {
    setShowErrors(true);
    if ((!blank && read.input === null) || reasonMissing || nameErrors.some(Boolean)) return null;
    return {
      type: 'pregnancy' as const,
      id: episode.id,
      body: {
        ...(applied && read.input ? { dating: read.input, datingReason: reason.trim() || null } : {}),
        fetusCount,
        fetusNames: names.map((n) => n.trim()),
        chorionicity: (chorionicity || null) as CareEpisode['chorionicity'],
        note: note.trim() || null,
        ...(riskLevel !== null && riskLevel !== episode.riskLevel ? { riskLevel } : {}),
        version: episode.version,
      },
    };
  }

  return (
    <EpisodeDialog patientId={patient.id} icon={Baby} title="Cập nhật thai kỳ" subtitle={`${patient.fullName} · ${patient.patientCode} · ${episode.title}`} submitLabel="Lưu" buildAction={buildAction} onClose={onClose} wide>
      <div className="flex flex-col gap-7 pt-3">
        <BoxedSection badge="Ngày dự sinh">
          <div className="flex flex-col gap-4">
            <DatingFields
              value={dating}
              allowUnknown={false}
              errors={datingErrors}
              onMethodChange={(method) => {
                setDating(emptyDating(method));
                setUseNew(false);
              }}
              onChange={(patch) => setDating((v) => ({ ...v, ...patch }))}
            />
            {current ? (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[420px] border-collapse text-left text-sm">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th className="px-3 py-2">
                        <span className="sr-only">Cách tính</span>
                      </th>
                      <th className="px-3 py-2 font-semibold">Tuổi thai hôm nay</th>
                      <th className="px-3 py-2 font-semibold">Ngày dự sinh</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-t border-slate-200 text-slate-900">
                      <td className="px-3 py-2.5">
                        <span className="font-semibold">{datingSourceText(current.method, null)}</span> (đang dùng)
                      </td>
                      <td className="px-3 py-2.5 tabular-nums">{ageToday(current.dueDate)}</td>
                      <td className="px-3 py-2.5 tabular-nums">{formatDay(current.dueDate)}</td>
                    </tr>
                    {read.dueDate && (
                      <tr className="border-t border-slate-200 text-slate-900">
                        <td className="px-3 py-2.5 font-semibold">{newLabel}</td>
                        <td className="px-3 py-2.5 tabular-nums">{ageToday(read.dueDate)}</td>
                        <td className="px-3 py-2.5 tabular-nums">{formatDay(read.dueDate)}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <DatingResult ageLabel="Tuổi thai hôm nay" days={read.dueDate ? (episodeGestation(read.dueDate, today)?.days ?? null) : null} dueDate={read.dueDate} />
            )}
            {compare &&
              (compare.suggestChange ? <AmberNote>{compare.text}</AmberNote> : <p role="status" className="text-sm text-slate-700">{compare.text}</p>)}
            {current && read.dueDate && (
              <>
                <RadioField
                  name="dating-choice"
                  label="Dùng ngày"
                  value={useNew ? 'new' : 'current'}
                  onChange={(v) => setUseNew(v === 'new')}
                  options={[
                    { value: 'current', label: `${datingSourceText(current.method, null)}, ${formatDay(current.dueDate)}` },
                    { value: 'new', label: `${newLabel}, ${formatDay(read.dueDate)}` },
                  ]}
                />
                {useNew && <InputField id="dating-reason" label="Lý do đổi" required maxLength={PREGNANCY_EPISODE_LIMITS.text} value={reason} onChange={setReason} error={showErrors && reasonMissing ? 'Nhập lý do đổi.' : undefined} />}
              </>
            )}
          </div>
        </BoxedSection>

        {episode.datings.length > 0 && (
          <BoxedSection badge="Các lần đổi">
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[560px] border-collapse text-left text-sm">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    {['Ngày', 'Ngày dự sinh', 'Cách tính', 'Người chốt'].map((h) => (
                      <th key={h} className="px-3 py-2 font-semibold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {episode.datings.map((d) => (
                    <tr key={d.id} className="border-t border-slate-200 align-top text-slate-900">
                      <td className="px-3 py-2.5 tabular-nums">{formatDay(d.datedOn)}</td>
                      <td className="px-3 py-2.5 tabular-nums">{d.dueDate ? formatDay(d.dueDate) : 'Chưa rõ'}</td>
                      <td className="px-3 py-2.5">
                        <div>{datingHistoryText(d)}</div>
                        {d.reason && <div className="break-words text-[13px] text-slate-600">{d.reason}</div>}
                      </td>
                      <td className="px-3 py-2.5">{d.byName ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </BoxedSection>
        )}
      </div>

      <div className="flex flex-wrap items-start gap-3">
        <FetusCountField id="episode-fetus-count" value={fetusCount} onChange={changeFetusCount} />
        {fetusCount > 1 && (
          <Field id="episode-chorionicity" label="Bánh nhau, buồng ối" className="min-w-[220px] flex-1">
            <Combobox id="episode-chorionicity" value={chorionicity} onChange={setChorionicity} options={optionsOf(CHORIONICITY_LABELS)} />
          </Field>
        )}
        <InputField id="episode-update-note" label="Ghi chú" className="min-w-[220px] flex-1" maxLength={PREGNANCY_EPISODE_LIMITS.text} value={note} onChange={setNote} />
      </div>
      {fetusCount > 1 && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {names.map((name, i) => (
              <InputField
                key={i}
                id={`episode-fetus-${i}`}
                label={`Thai thứ ${ORDINALS[i]}`}
                required
                maxLength={PREGNANCY_EPISODE_LIMITS.fetusName}
                value={name}
                onChange={(v) => setNames((list) => list.map((n, j) => (j === i ? v : n)))}
                error={showErrors ? nameErrors[i] : undefined}
              />
            ))}
          </div>
          <AmberNote
            action={
              <Button type="button" variant="secondary" className="flex-none px-2.5 py-1 text-xs" onClick={() => setRiskLevel(riskLevel === 'HIGH' ? 'NORMAL' : 'HIGH')}>
                Đổi mức
              </Button>
            }
          >
            Đa thai là yếu tố nguy cơ. Mức đang chọn: {riskLevel ? PREGNANCY_RISK_LEVEL_LABELS[riskLevel] : 'Chưa đánh giá'}.
          </AmberNote>
        </>
      )}
    </EpisodeDialog>
  );
}
