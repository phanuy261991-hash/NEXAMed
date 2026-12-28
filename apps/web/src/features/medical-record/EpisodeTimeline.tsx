import { useEffect, useState, type ReactNode } from 'react';
import { CaretDown, CaretRight, Folder } from '@phosphor-icons/react';
import type { CareEpisode, PatientEncounterHistoryItem } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { formatDateTimeVn } from '../../shared/format/time';
import { useHasPermission } from '../auth/usePermission';
import { AttachEncountersDialog, CloseEpisodeDialog, ReopenEpisodeDialog, type EpisodePatient } from '../care-episode/CareEpisodeDialogs';
import { episodePeriodText, unassignedVisitCount } from '../care-episode/care-episode-model';
import { usePatientEncounterHistoryQuery } from '../encounter/encounter.queries';

/** Người bệnh nhiều lượt hơn số này thì nhóm "Không thuộc hồ sơ nào" thu gọn sẵn. */
const COLLAPSE_UNASSIGNED_ABOVE = 10;
/** Mỗi hồ sơ hiện sẵn 5 lượt mới nhất, phần còn lại sau "Xem thêm". */
const FIRST_VISITS = 5;
const smallButton = 'px-2.5 py-1 text-xs';

type DialogState = { type: 'attach' | 'close' | 'reopen'; episode: CareEpisode } | null;

/**
 * Danh sách lượt khám gom theo hồ sơ dài hạn (docs/DECISIONS.md #359, mockup S0 màn 9 và 9b): mỗi hồ sơ một khung, hồ sơ đã đóng thu gọn sẵn, tên hồ sơ giữ ở đầu khi
 * cuộn. Lượt đang xem nằm trong hồ sơ nào thì hồ sơ đó tự mở.
 */
export function EpisodeTimeline({
  patient,
  episodes,
  completedCount,
  selected,
  focusEpisodeId,
  canEdit,
  onSelect,
  visitTypeName,
}: {
  patient: EpisodePatient;
  episodes: readonly CareEpisode[];
  completedCount: number;
  /** `null` khi người bệnh chưa có lượt nào hoàn tất. */
  selected: PatientEncounterHistoryItem | null;
  /** Mở từ màn khám ("Xem hồ sơ"): mở sẵn hồ sơ này và chọn lượt mới nhất của nó. */
  focusEpisodeId: string | null;
  /** `false` khi hồ sơ bệnh nhân đã gộp: chỉ xem. */
  canEdit: boolean;
  onSelect: (item: PatientEncounterHistoryItem) => void;
  visitTypeName: (code: string | null) => string | null;
}) {
  const canManage = useHasPermission('care_episode', 'manage') && canEdit;
  const [dialog, setDialog] = useState<DialogState>(null);
  const unassigned = unassignedVisitCount(completedCount, episodes);
  const shared = { patientId: patient.id, selected, onSelect, visitTypeName };

  return (
    <div className="flex flex-col gap-3 px-2.5 pb-3">
      {episodes.map((episode) => {
        const isOpen = episode.closedOn === null;
        return (
          <VisitGroup
            key={episode.id}
            {...shared}
            filter={episode.id}
            title={episode.title}
            period={episodePeriodText(episode)}
            note={[episode.note, episode.closeNote].filter(Boolean).join(' · ') || null}
            count={episode.completedCount}
            active={isOpen}
            defaultExpanded={isOpen || focusEpisodeId === episode.id}
            selectFirst={focusEpisodeId === episode.id}
            badge={<StatusBadge tone={isOpen ? 'success' : 'dark'}>{isOpen ? 'Đang mở' : 'Đã đóng'}</StatusBadge>}
            actions={
              canManage &&
              (isOpen ? (
                <>
                  <Button type="button" variant="secondary" className={smallButton} onClick={() => setDialog({ type: 'attach', episode })}>
                    Gắn lượt khám
                  </Button>
                  <Button type="button" variant="secondary" className={smallButton} onClick={() => setDialog({ type: 'close', episode })}>
                    Đóng hồ sơ
                  </Button>
                </>
              ) : (
                <Button type="button" variant="secondary" className={smallButton} onClick={() => setDialog({ type: 'reopen', episode })}>
                  Mở lại
                </Button>
              ))
            }
          />
        );
      })}
      {unassigned > 0 && <VisitGroup {...shared} filter="none" title="Không thuộc hồ sơ nào" period={`${unassigned} lượt`} note={null} count={unassigned} active={false} defaultExpanded={completedCount <= COLLAPSE_UNASSIGNED_ABOVE} selectFirst={false} />}

      {dialog?.type === 'attach' && <AttachEncountersDialog patient={patient} episode={dialog.episode} onClose={() => setDialog(null)} />}
      {dialog?.type === 'close' && <CloseEpisodeDialog patient={patient} episode={dialog.episode} onClose={() => setDialog(null)} />}
      {dialog?.type === 'reopen' && (
        <ReopenEpisodeDialog patient={patient} episode={dialog.episode} blocked={episodes.some((e) => e.kind === dialog.episode.kind && e.closedOn === null)} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function VisitGroup({
  patientId,
  filter,
  title,
  period,
  note,
  count,
  active,
  defaultExpanded,
  selectFirst,
  badge,
  actions,
  selected,
  onSelect,
  visitTypeName,
}: {
  patientId: string;
  /** Id hồ sơ, hoặc `none` = chưa thuộc hồ sơ nào. */
  filter: string;
  title: string;
  period: string;
  note: string | null;
  count: number;
  /** Hồ sơ đang mở: viền và nền xanh ngọc. */
  active: boolean;
  defaultExpanded: boolean;
  selectFirst: boolean;
  badge?: ReactNode;
  actions?: ReactNode;
  /** `null` khi người bệnh chưa có lượt nào hoàn tất. */
  selected: PatientEncounterHistoryItem | null;
  onSelect: (item: PatientEncounterHistoryItem) => void;
  visitTypeName: (code: string | null) => string | null;
}) {
  const isEpisode = filter !== 'none';
  const holdsSelected = selected !== null && (selected.careEpisodeId ?? 'none') === filter;
  const [expanded, setExpanded] = useState(defaultExpanded || holdsSelected);
  useEffect(() => {
    if (holdsSelected) setExpanded(true);
  }, [holdsSelected, selected?.encounterId]);

  const query = usePatientEncounterHistoryQuery(patientId, 'COMPLETED', { careEpisodeId: filter, firstPageSize: FIRST_VISITS, enabled: expanded && count > 0 });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const first = items[0];
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!selectFirst || focused || !first) return;
    setFocused(true);
    onSelect(first);
  }, [selectFirst, focused, first, onSelect]);

  // Lượt đang xem nằm ngoài 5 lượt đầu: tải tiếp để người dùng thấy nó trong danh sách.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const selectedHidden = holdsSelected && items.length > 0 && !items.some((i) => i.encounterId === selected?.encounterId);
  useEffect(() => {
    if (selectedHidden && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [selectedHidden, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const Caret = expanded ? CaretDown : CaretRight;
  const indent = isEpisode ? 'ml-[52px]' : 'ml-[26px]';

  return (
    <section aria-label={title} className={`rounded-lg border bg-white ${active ? 'border-brand-teal' : 'border-slate-300'}`}>
      <div className={`sticky top-0 z-[1] rounded-t-lg p-3 ${expanded ? '' : 'rounded-b-lg'} ${active ? 'bg-brand-teal-tint' : 'bg-slate-100'}`}>
        <div className="flex items-start gap-2">
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className="flex min-w-0 flex-1 items-start gap-2 text-left">
            <Caret size={18} weight="bold" className="mt-0.5 flex-none text-slate-600" aria-hidden="true" />
            {isEpisode && <Folder size={18} weight="fill" className={`mt-0.5 flex-none ${active ? 'text-brand-teal' : 'text-slate-500'}`} aria-hidden="true" />}
            <span className="min-w-0 break-words text-base font-semibold leading-snug text-slate-900">{title}</span>
          </button>
          {badge}
        </div>
        <p className={`${indent} text-xs tabular-nums text-slate-600`}>{period}</p>
        {note && <p className={`${indent} mt-0.5 break-words text-xs text-slate-700`}>{note}</p>}
        {actions && <div className={`${indent} mt-2 flex flex-wrap gap-1.5`}>{actions}</div>}
      </div>

      {expanded && (
        <div className={`mb-1.5 ml-5 mr-2 mt-1 border-l-2 ${active ? 'border-brand-teal/40' : 'border-slate-300'}`}>
          {count === 0 && <p className="px-3 py-2 text-[13px] text-slate-600">Chưa có lượt khám nào hoàn tất.</p>}
          {count > 0 && query.isPending && <Skeleton className="m-2 h-16" />}
          {query.isError && (
            <div className="p-2">
              <ErrorBanner message="Không tải được lượt khám." onRetry={() => void query.refetch()} />
            </div>
          )}
          <ul>
            {items.map((it) => {
              const current = it.encounterId === selected?.encounterId;
              const diagnosis = [it.clinical?.primaryDiagnosisCode, it.clinical?.primaryDiagnosisName ?? 'Chưa có chẩn đoán'].filter(Boolean).join(' ');
              const by = [it.encounterNo, it.doctorName, it.branchName].filter(Boolean).join(' · ');
              return (
                <li key={it.encounterId} className="border-b border-slate-100 last:border-b-0">
                  <button type="button" aria-current={current ? 'true' : undefined} onClick={() => onSelect(it)} className={`flex w-full flex-col px-3 py-2 text-left ${current ? 'bg-blue-50' : 'hover:bg-slate-50'}`}>
                    <span className="flex justify-between gap-1.5">
                      <span className={`text-[13px] font-semibold tabular-nums ${current ? 'text-blue-700' : 'text-slate-900'}`}>{formatDateTimeVn(it.checkedInAt).slice(0, 10)}</span>
                      <span className="text-xs text-slate-600">{visitTypeName(it.receptionTypeCode) ?? 'Đã ký'}</span>
                    </span>
                    <span className="truncate text-[13px] text-slate-900" title={diagnosis}>
                      {diagnosis}
                    </span>
                    <span className="truncate text-xs text-slate-600" title={by}>
                      {by}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {hasNextPage && (
            <button type="button" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()} className="w-full border-t border-slate-100 px-3 py-2 text-left text-[13px] font-semibold text-blue-700 hover:bg-slate-50 disabled:opacity-60">
              {isFetchingNextPage ? 'Đang tải…' : `Xem thêm ${Math.max(1, count - items.length)} lượt`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
