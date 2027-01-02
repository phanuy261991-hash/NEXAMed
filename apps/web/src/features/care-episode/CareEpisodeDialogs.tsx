import { useState } from 'react';
import type { CareEpisode, CareEpisodeKind, DatingMethod, ObgynHistory } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { DateInput } from '../../shared/ui/DateInput';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { Textarea } from '../../shared/ui/Textarea';
import { formatDateTimeVn } from '../../shared/format/time';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { formatDateStringVi } from '../encounter/follow-up-date';
import { usePatientEncounterHistoryQuery } from '../encounter/encounter.queries';
import { CheckField, Field, InputField } from '../obgyn-history/fields';
import { formatPara, resolvePara } from '../obgyn-history/obgyn-history-view';
import { useObgynHistoryQuery } from '../obgyn-history/obgyn-history.queries';
import { EPISODE_KIND_TEXT, suggestedEpisodeTitle } from './care-episode-model';
import { DatingFields, DatingResult } from './DatingFields';
import { AmberNote, EpisodeDialog, Facts, type EpisodePatient } from './EpisodeDialog';
import { PREGNANCY_EPISODE_LIMITS, datingDueDate, emptyDating, episodeGestation, episodeOutcomeText, gestationalDaysOn, isKnownOutcome, readDating, type DatingFormValues } from './pregnancy-view';
import { FetusCountField } from './PregnancyUpdateDialog';

const TEXT_MAX = 500;

/** Cách tính điền sẵn: ngày kinh cuối ở Tiền sử nếu còn hợp với một thai kỳ đang theo dõi; đã ghi "Không nhớ" thì để Chưa xác định. */
function defaultDating(history: ObgynHistory | null | undefined, method: DatingMethod | null, openedOn: string): { values: DatingFormValues; fromHistory: string | null } {
  const lmp = history?.lastPeriodOn ?? null;
  const due = lmp === null ? null : datingDueDate({ method: 'LMP', referenceOn: lmp, referenceDays: null, embryoDay: null });
  const days = due === null || openedOn === '' ? null : gestationalDaysOn(due, openedOn);
  const usable = lmp !== null && days !== null && days >= PREGNANCY_EPISODE_LIMITS.openingDays.min && days <= PREGNANCY_EPISODE_LIMITS.openingDays.max ? lmp : null;
  const chosen = method ?? (usable === null && history?.lastPeriodUnknown ? 'UNKNOWN' : 'LMP');
  return { values: emptyDating(chosen, chosen === 'LMP' ? (usable ?? '') : ''), fromHistory: usable };
}

/** Mở hồ sơ từ màn khám; mặc định gắn luôn lượt khám đang mở. */
export function OpenEpisodeDialog({ patient, kind, encounterId, onClose }: { patient: EpisodePatient; kind: CareEpisodeKind; encounterId: string; onClose: () => void }) {
  const today = getVietnamTodayDateString();
  const historyQuery = useObgynHistoryQuery(patient.id);
  const [title, setTitle] = useState(() => suggestedEpisodeTitle(kind, today));
  const [openedOn, setOpenedOn] = useState(today);
  const [method, setMethod] = useState<DatingMethod | null>(null);
  const [edited, setEdited] = useState<Partial<DatingFormValues>>({});
  const [fetusCount, setFetusCount] = useState(1);
  const [note, setNote] = useState('');
  const [attach, setAttach] = useState(true);
  const [showErrors, setShowErrors] = useState(false);

  const preset = defaultDating(historyQuery.data?.item, method, today);
  const dating = { ...preset.values, ...edited };
  const read = readDating(dating, { today, openedOn });
  const openedError = openedOn === '' ? 'Nhập ngày mở.' : openedOn > today ? 'Không được sau hôm nay.' : undefined;
  const titleError = title.trim() === '' ? 'Nhập tên hồ sơ.' : undefined;

  return (
    <EpisodeDialog
      patientId={patient.id}
      title={`Mở ${EPISODE_KIND_TEXT[kind].name}`}
      subtitle={`${patient.fullName} · ${patient.patientCode}`}
      submitLabel="Mở hồ sơ"
      buildAction={() => {
        setShowErrors(true);
        if (titleError || openedError || !read.input) return null;
        return { type: 'open', body: { kind, title: title.trim(), openedOn, note: note.trim() || undefined, encounterId: attach ? encounterId : undefined, dating: read.input, fetusCount } };
      }}
      onClose={onClose}
      wide
    >
      <div className="flex flex-wrap items-start gap-3">
        <InputField id="episode-title" label="Tên hồ sơ" required autoFocus maxLength={100} className="min-w-[220px] flex-1" value={title} onChange={setTitle} error={showErrors ? titleError : undefined} />
        <Field id="episode-opened-on" label="Ngày mở" required error={openedError} className="w-44 flex-none">
          <DateInput id="episode-opened-on" value={openedOn} onChange={setOpenedOn} />
        </Field>
      </div>
      <div>
        <DatingFields
          value={dating}
          required
          allowUnknown
          errors={showErrors || dating.referenceOn !== '' ? { referenceOn: read.errors.referenceOn, weeks: showErrors ? read.errors.weeks : undefined } : {}}
          onMethodChange={(next) => {
            setMethod(next);
            setEdited({});
          }}
          onChange={(patch) => setEdited((v) => ({ ...v, ...patch }))}
        />
        {dating.method === 'LMP' && preset.fromHistory !== null && dating.referenceOn === preset.fromHistory && <p className="mt-1.5 text-[13px] text-slate-600">Ngày kinh cuối lấy từ Tiền sử sản phụ khoa.</p>}
      </div>
      <DatingResult ageLabel="Tuổi thai ngày mở" days={episodeGestation(read.dueDate, openedOn)?.days ?? null} dueDate={read.dueDate} />
      <FetusCountField id="episode-fetus-count" value={fetusCount} onChange={setFetusCount} />
      <Textarea id="episode-note" label="Ghi chú" rows={2} maxLength={TEXT_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
      <div>
        <CheckField id="episode-attach" label="Gắn lượt khám hôm nay vào hồ sơ" checked={attach} onChange={setAttach} />
      </div>
    </EpisodeDialog>
  );
}

export function ReopenEpisodeDialog({ patient, episode, blocked, onClose }: { patient: EpisodePatient; episode: CareEpisode; /** Đang có hồ sơ cùng loại khác mở. */ blocked: boolean; onClose: () => void }) {
  const historyQuery = useObgynHistoryQuery(patient.id);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const missing = reason.trim() === '';
  const outcomeText = episodeOutcomeText(episode);
  const facts: [string, string][] = [['Đã đóng', [episode.closedOn && formatDateStringVi(episode.closedOn), episode.closedByName].filter(Boolean).join(', ')]];
  if (outcomeText) facts.push(['Kết quả', outcomeText]);
  if (episode.closeNote) facts.push(['Ghi chú khi đóng', episode.closeNote]);

  return (
    <EpisodeDialog
      patientId={patient.id}
      title={`Mở lại ${EPISODE_KIND_TEXT[episode.kind].name}`}
      subtitle={`${patient.fullName} · ${patient.patientCode} · ${episode.title}`}
      submitLabel="Mở lại"
      canSubmit={!missing && !blocked}
      buildAction={() => ({ type: 'reopen', id: episode.id, body: { reason: reason.trim(), version: episode.version } })}
      onClose={onClose}
    >
      <Facts rows={facts} />
      {blocked ? (
        <AmberNote>Người bệnh đang có {EPISODE_KIND_TEXT[episode.kind].name} khác chưa đóng nên không mở lại được.</AmberNote>
      ) : (
        <>
          <div>
            <Textarea id="episode-reopen-reason" label="Lý do mở lại" required autoFocus rows={2} maxLength={TEXT_MAX} value={reason} onBlur={() => setTouched(true)} onChange={(e) => setReason(e.target.value)} />
            {touched && missing && <p className="mt-1 text-xs font-medium text-rose-600">Nhập lý do.</p>}
          </div>
          <ReopenNote episode={episode} history={historyQuery.data?.item ?? null} />
        </>
      )}
    </EpisodeDialog>
  );
}

/** Nói trước phần sẽ đổi khi mở lại: lần mang thai tự ghi bị gỡ, PARA về số cũ, hồ sơ bé giữ nguyên. */
function ReopenNote({ episode, history }: { episode: CareEpisode; history: ObgynHistory | null }) {
  if (episode.outcome === null || !isKnownOutcome(episode.outcome) || !episode.closedOn) return null;
  const rest = history && !history.hasHidden ? resolvePara(history.pregnancies.filter((p) => p.careEpisodeId !== episode.id), history.manualPara) : null;
  const year = history?.pregnancies.find((p) => p.careEpisodeId === episode.id)?.year ?? Number(episode.closedOn.slice(0, 4));
  return (
    <AmberNote>
      Lần mang thai {year} sẽ được gỡ khỏi Tiền sử sản phụ khoa.{rest && <span className="whitespace-nowrap"> PARA về {formatPara(rest)}.</span>}
      {episode.infants.some((b) => b.patient) && ' Hồ sơ bé giữ nguyên.'}
    </AmberNote>
  );
}

/** Gắn các lượt đã hoàn tất chưa thuộc hồ sơ nào. */
export function AttachEncountersDialog({ patient, episode, onClose }: { patient: EpisodePatient; episode: CareEpisode; onClose: () => void }) {
  const query = usePatientEncounterHistoryQuery(patient.id, 'COMPLETED', { careEpisodeId: 'none' });
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];

  function toggle(id: string, on: boolean) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <EpisodeDialog
      patientId={patient.id}
      title="Gắn lượt khám vào hồ sơ"
      subtitle={`${patient.fullName} · ${episode.title}`}
      submitLabel={picked.size > 0 ? `Gắn ${picked.size} lượt` : 'Gắn lượt khám'}
      canSubmit={picked.size > 0}
      buildAction={() => ({ type: 'attach', id: episode.id, encounterIds: [...picked] })}
      onClose={onClose}
      wide
    >
      {query.isPending && <Skeleton className="h-28 w-full" />}
      {query.isError && <ErrorBanner error={query.error} message="Không tải được danh sách lượt khám." onRetry={() => void query.refetch()} />}
      {query.isSuccess && items.length === 0 && <p className="text-sm text-slate-600">Mọi lượt khám đã hoàn tất đều đang thuộc một hồ sơ.</p>}
      {items.length > 0 && (
        <ul className="max-h-[46vh] overflow-y-auto">
          {items.map((it) => (
            <li key={it.encounterId} className="border-b border-slate-100">
              <label className="flex cursor-pointer items-center gap-3 px-1 py-2.5 text-sm hover:bg-slate-50">
                <input type="checkbox" checked={picked.has(it.encounterId)} onChange={(e) => toggle(it.encounterId, e.target.checked)} className="h-4 w-4 flex-none accent-blue-600" />
                <span className="w-[84px] flex-none font-semibold tabular-nums text-slate-900">{formatDateTimeVn(it.checkedInAt).slice(0, 10)}</span>
                <span className="min-w-0 flex-1 text-slate-900">
                  {it.clinical?.primaryDiagnosisName ?? 'Chưa có chẩn đoán'}
                  {it.clinical?.primaryDiagnosisCode && ` (${it.clinical.primaryDiagnosisCode})`}
                </span>
                <span className="flex-none text-[13px] text-slate-600">{[it.doctorName, it.branchName].filter(Boolean).join(' · ')}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {query.hasNextPage && (
        <Button type="button" variant="secondary" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
          Tải thêm lượt khám
        </Button>
      )}
      <p className="text-[13px] text-slate-600">Chỉ thêm liên kết, không sửa bệnh án đã ký.</p>
    </EpisodeDialog>
  );
}
