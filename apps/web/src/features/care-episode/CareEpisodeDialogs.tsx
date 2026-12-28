import { useState, type ReactNode } from 'react';
import { FolderOpen, type Icon } from '@phosphor-icons/react';
import type { CareEpisode, CareEpisodeKind } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { DateInput } from '../../shared/ui/DateInput';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { Textarea } from '../../shared/ui/Textarea';
import { formatDateTimeVn } from '../../shared/format/time';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { formatDateStringVi } from '../encounter/follow-up-date';
import { usePatientEncounterHistoryQuery } from '../encounter/encounter.queries';
import { EPISODE_KIND_TEXT, suggestedEpisodeTitle } from './care-episode-model';
import { useCareEpisodeMutation, useReloadCareEpisodes, type CareEpisodeAction } from './care-episode.queries';

const TEXT_MAX = 500;
const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';
const labelClassName = 'mb-1 block text-sm font-semibold text-slate-800';

export interface EpisodePatient {
  id: string;
  fullName: string;
  patientCode: string;
}

/** Khung chung của các hộp hồ sơ dài hạn: Enter để lưu, lỗi hiện trong hộp và giữ nguyên dữ liệu đang nhập, 409 thì cho tải lại bản mới. */
function EpisodeDialog({
  patientId,
  icon = FolderOpen,
  title,
  subtitle,
  submitLabel,
  canSubmit,
  buildAction,
  onClose,
  children,
  wide = false,
}: {
  patientId: string;
  icon?: Icon;
  title: string;
  subtitle: string;
  submitLabel: string;
  canSubmit: boolean;
  buildAction: () => CareEpisodeAction;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const mutation = useCareEpisodeMutation(patientId);
  const reload = useReloadCareEpisodes(patientId);
  const { saveError, run } = useSaveAttempt();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || mutation.isPending) return;
    if (await run(() => mutation.mutateAsync(buildAction()))) onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <form className={`max-h-[92vh] w-full overflow-y-auto rounded-lg bg-white p-6 shadow-xl ${wide ? 'max-w-2xl' : 'max-w-xl'}`} onSubmit={handleSubmit}>
        <ModalHeader icon={icon} title={title} subtitle={subtitle} onClose={onClose} />
        {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void reload().then(onClose) : undefined} />}
        <div className="flex flex-col gap-4">{children}</div>
        <div className="mt-6 flex justify-end gap-2.5">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" loading={mutation.isPending} disabled={!canSubmit}>
            {submitLabel}
          </Button>
        </div>
      </form>
    </div>
  );
}

function Facts({ rows }: { rows: [string, string][] }) {
  return (
    <dl>
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 border-b border-slate-100 py-2 text-sm">
          <dt className="text-slate-600">{label}</dt>
          <dd className="text-right font-semibold tabular-nums text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Mở hồ sơ từ màn khám; mặc định gắn luôn lượt khám đang mở. */
export function OpenEpisodeDialog({ patient, kind, encounterId, onClose }: { patient: EpisodePatient; kind: CareEpisodeKind; encounterId: string; onClose: () => void }) {
  const today = getVietnamTodayDateString();
  const [title, setTitle] = useState(() => suggestedEpisodeTitle(kind, today));
  const [openedOn, setOpenedOn] = useState(today);
  const [note, setNote] = useState('');
  const [attach, setAttach] = useState(true);
  const future = openedOn > today;

  return (
    <EpisodeDialog
      patientId={patient.id}
      title={`Mở ${EPISODE_KIND_TEXT[kind].name}`}
      subtitle={`${patient.fullName} · ${patient.patientCode}`}
      submitLabel="Mở hồ sơ"
      canSubmit={title.trim() !== '' && openedOn !== '' && !future}
      buildAction={() => ({ type: 'open', body: { kind, title: title.trim(), openedOn, note: note.trim() || undefined, encounterId: attach ? encounterId : undefined } })}
      onClose={onClose}
    >
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[220px] flex-1">
          <label htmlFor="episode-title" className={labelClassName}>
            Tên hồ sơ <span className="text-rose-500">*</span>
          </label>
          <input id="episode-title" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} className={inputClassName} />
        </div>
        <div className="w-44 flex-none">
          <label htmlFor="episode-opened-on" className={labelClassName}>
            Ngày mở <span className="text-rose-500">*</span>
          </label>
          <DateInput id="episode-opened-on" value={openedOn} onChange={setOpenedOn} />
          {future && <p className="mt-1 text-xs font-semibold text-rose-700">Không được sau hôm nay.</p>}
        </div>
      </div>
      <Textarea id="episode-note" label="Ghi chú" rows={2} maxLength={TEXT_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
      <label htmlFor="episode-attach" className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800">
        <input id="episode-attach" type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} className="h-4 w-4 accent-blue-600" />
        Gắn lượt khám hôm nay vào hồ sơ
      </label>
    </EpisodeDialog>
  );
}

export function CloseEpisodeDialog({ patient, episode, onClose }: { patient: EpisodePatient; episode: CareEpisode; onClose: () => void }) {
  const today = getVietnamTodayDateString();
  const [closedOn, setClosedOn] = useState(today);
  const [closeNote, setCloseNote] = useState(episode.closeNote ?? '');
  const outOfRange = closedOn !== '' && (closedOn > today || closedOn < episode.openedOn);

  return (
    <EpisodeDialog
      patientId={patient.id}
      title={`Đóng ${EPISODE_KIND_TEXT[episode.kind].name}`}
      subtitle={`${patient.fullName} · ${episode.title}`}
      submitLabel="Đóng hồ sơ"
      canSubmit={closedOn !== '' && !outOfRange}
      buildAction={() => ({ type: 'close', id: episode.id, body: { closedOn, closeNote: closeNote.trim() || undefined, version: episode.version } })}
      onClose={onClose}
    >
      <Facts rows={[['Ngày mở', formatDateStringVi(episode.openedOn)], ['Số lượt khám', String(episode.encounterCount)]]} />
      <div className="w-44">
        <label htmlFor="episode-closed-on" className={labelClassName}>
          Ngày đóng <span className="text-rose-500">*</span>
        </label>
        <DateInput id="episode-closed-on" value={closedOn} onChange={setClosedOn} />
      </div>
      {outOfRange && <p className="-mt-3 text-xs font-semibold text-rose-700">Ngày đóng phải từ ngày mở đến hôm nay.</p>}
      <Textarea id="episode-close-note" label="Ghi chú" rows={2} maxLength={TEXT_MAX} value={closeNote} onChange={(e) => setCloseNote(e.target.value)} />
    </EpisodeDialog>
  );
}

export function ReopenEpisodeDialog({ patient, episode, blocked, onClose }: { patient: EpisodePatient; episode: CareEpisode; /** Đang có hồ sơ cùng loại khác mở. */ blocked: boolean; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const missing = reason.trim() === '';

  return (
    <EpisodeDialog
      patientId={patient.id}
      title={`Mở lại ${EPISODE_KIND_TEXT[episode.kind].name}`}
      subtitle={`${patient.fullName} · ${episode.title}`}
      submitLabel="Mở lại"
      canSubmit={!missing && !blocked}
      buildAction={() => ({ type: 'reopen', id: episode.id, body: { reason: reason.trim(), version: episode.version } })}
      onClose={onClose}
    >
      <Facts rows={[['Đã đóng', [episode.closedOn && formatDateStringVi(episode.closedOn), episode.closedByName].filter(Boolean).join(', ')], ...(episode.closeNote ? ([['Ghi chú khi đóng', episode.closeNote]] as [string, string][]) : [])]} />
      {blocked ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">Người bệnh đang có {EPISODE_KIND_TEXT[episode.kind].name} khác chưa đóng nên không mở lại được.</p>
      ) : (
        <div>
          <Textarea id="episode-reopen-reason" label="Lý do mở lại" required autoFocus rows={2} maxLength={TEXT_MAX} value={reason} onBlur={() => setTouched(true)} onChange={(e) => setReason(e.target.value)} />
          {touched && missing && <p className="mt-1 text-xs font-semibold text-rose-700">Nhập lý do.</p>}
        </div>
      )}
    </EpisodeDialog>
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
      {query.isError && <ErrorBanner message="Không tải được danh sách lượt khám." onRetry={() => void query.refetch()} />}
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
