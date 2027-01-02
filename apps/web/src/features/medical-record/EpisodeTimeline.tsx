import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { CaretDown, CaretRight, Folder } from '@phosphor-icons/react';
import { useNavigate } from 'react-router-dom';
import type { CareEpisode, CareEpisodeInfant, PatientEncounterHistoryItem } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { formatDateTimeVn } from '../../shared/format/time';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useHasPermission } from '../auth/usePermission';
import { AttachEncountersDialog, ReopenEpisodeDialog } from '../care-episode/CareEpisodeDialogs';
import { EndPregnancyDialog } from '../care-episode/EndPregnancyDialog';
import type { EpisodePatient } from '../care-episode/EpisodeDialog';
import { PregnancyRiskDialog } from '../care-episode/PregnancyRiskDialog';
import { HighRiskBadge } from '../care-episode/PregnancyTagLine';
import { PregnancyUpdateDialog } from '../care-episode/PregnancyUpdateDialog';
import { RegisterInfantDialog } from '../care-episode/RegisterInfantDialog';
import { episodePeriodText, isDelivered, unassignedVisitCount } from '../care-episode/care-episode-model';
import { useReloadCareEpisodes } from '../care-episode/care-episode.queries';
import { PREGNANCY_RISK_LEVEL_LABELS, datingSourceText, episodeGestation, episodeOutcomeText, formatDay, formatGestationalAge } from '../care-episode/pregnancy-view';
import { ABORTION_METHOD_LABELS } from '../obgyn-history/obgyn-history-view';
import { RestrictedInfoDialog, RestrictedNotice } from '../obgyn-history/RestrictedInfo';
import { usePatientEncounterHistoryQuery } from '../encounter/encounter.queries';
import { postpartumVisitTitle } from '../postpartum/postpartum-draft';
import { usePostpartumVisitsQuery } from '../postpartum/postpartum.queries';
import { isoToVietnamDateString } from '../appointment/schedule-grid.utils';

/** Người bệnh nhiều lượt hơn số này thì nhóm "Không thuộc hồ sơ nào" thu gọn sẵn. */
const COLLAPSE_UNASSIGNED_ABOVE = 10;
/** Mỗi hồ sơ hiện sẵn 5 lượt mới nhất, phần còn lại sau "Xem thêm". */
const FIRST_VISITS = 5;
const smallButton = 'px-2.5 py-1 text-xs';

type DialogState = { type: 'attach' | 'update' | 'risk' | 'end' | 'reopen'; episode: CareEpisode } | { type: 'infant'; episode: CareEpisode; infant: CareEpisodeInfant } | { type: 'restricted' } | null;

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
  const reload = useReloadCareEpisodes(patient.id);
  const navigate = useNavigate();
  const close = () => setDialog(null);
  const unassigned = unassignedVisitCount(completedCount, episodes);
  const shared = { patientId: patient.id, selected, onSelect, visitTypeName };

  return (
    <div className="flex flex-col gap-3 px-2.5 pb-3">
      {episodes.map((episode) => {
        const isOpen = episode.closedOn === null;
        const button = (key: string, label: string, onClick: () => void, variant: 'info' | 'secondary' = 'secondary') => (
          <Button key={key} type="button" variant={variant} className={smallButton} onClick={onClick}>
            {label}
          </Button>
        );
        const actions = [
          ...(isOpen && canManage
            ? [
                button('update', 'Cập nhật thai kỳ', () => setDialog({ type: 'update', episode }), 'info'),
                button('risk', 'Nguy cơ', () => setDialog({ type: 'risk', episode })),
                button('attach', 'Gắn lượt khám', () => setDialog({ type: 'attach', episode })),
                button('end', 'Kết thúc thai kỳ', () => setDialog({ type: 'end', episode })),
              ]
            : []),
          ...episode.infants.flatMap((infant) => {
            const { patient: child } = infant;
            const who = infant.label ?? 'bé';
            if (child) return [button(infant.id, `Xem hồ sơ ${who}`, () => navigate(`/patients/${child.id}`))];
            return canManage && infant.living ? [button(infant.id, `Tạo hồ sơ ${who}`, () => setDialog({ type: 'infant', episode, infant }))] : [];
          }),
          // Kết quả đang bị che thì phải mở khẩn trước: hộp Mở lại nói rõ phần sẽ gỡ.
          ...(!isOpen && canManage && !episode.outcomeHidden ? [button('reopen', 'Mở lại', () => setDialog({ type: 'reopen', episode }))] : []),
        ];
        return (
          <VisitGroup
            key={episode.id}
            {...shared}
            filter={episode.id}
            birth={!episode.outcomeHidden && isDelivered(episode) ? episode : undefined}
            title={episode.title}
            period={episodePeriodText(episode)}
            note={[episode.note, episode.closeNote].filter(Boolean).join(' · ') || null}
            count={episode.completedCount}
            active={isOpen}
            defaultExpanded={isOpen || focusEpisodeId === episode.id}
            selectFirst={focusEpisodeId === episode.id}
            facts={<EpisodeFacts episode={episode} onViewRestricted={() => setDialog({ type: 'restricted' })} />}
            badge={<StatusBadge tone={isOpen ? 'success' : 'dark'}>{isOpen ? 'Đang mở' : 'Đã đóng'}</StatusBadge>}
            actions={actions.length > 0 && actions}
          />
        );
      })}
      {unassigned > 0 && <VisitGroup {...shared} filter="none" title="Không thuộc hồ sơ nào" period={`${unassigned} lượt`} note={null} count={unassigned} active={false} defaultExpanded={completedCount <= COLLAPSE_UNASSIGNED_ABOVE} selectFirst={false} />}

      {dialog?.type === 'attach' && <AttachEncountersDialog patient={patient} episode={dialog.episode} onClose={close} />}
      {dialog?.type === 'update' && <PregnancyUpdateDialog patient={patient} episode={dialog.episode} onClose={close} />}
      {dialog?.type === 'risk' && <PregnancyRiskDialog patient={patient} episode={dialog.episode} onClose={close} />}
      {dialog?.type === 'end' && <EndPregnancyDialog patient={patient} episode={dialog.episode} onClose={close} />}
      {dialog?.type === 'infant' && <RegisterInfantDialog patient={patient} episode={dialog.episode} infant={dialog.infant} onClose={close} />}
      {dialog?.type === 'restricted' && (
        <RestrictedInfoDialog
          patientId={patient.id}
          patientName={patient.fullName}
          onClose={close}
          onGranted={() => {
            close();
            void reload();
          }}
        />
      )}
      {dialog?.type === 'reopen' && (
        <ReopenEpisodeDialog patient={patient} episode={dialog.episode} blocked={episodes.some((e) => e.kind === dialog.episode.kind && e.closedOn === null)} onClose={close} />
      )}
    </div>
  );
}

/** Thai kỳ đang theo dõi, hoặc kết quả của hồ sơ đã đóng. Hồ sơ đóng từ trước khi có phần kết quả thì không có gì để hiện. */
function EpisodeFacts({ episode, onViewRestricted }: { episode: CareEpisode; onViewRestricted: () => void }) {
  const rows: [string, ReactNode][] = [];
  if (episode.closedOn === null) {
    const at = episodeGestation(episode.dueDate, getVietnamTodayDateString());
    const source = datingSourceText(episode.datingMethod, null).toLowerCase();
    rows.push(
      ['Tuổi thai', at ? (at.overdue ? 'Quá 42 tuần' : formatGestationalAge(at.days)) : 'Chưa rõ'],
      ['Dự sinh', episode.dueDate ? `${formatDay(episode.dueDate)}, ${source}` : 'Chưa rõ'],
      ['Số thai', episode.fetusCount],
      ['Nguy cơ', episode.riskLevel === 'HIGH' ? <HighRiskBadge /> : episode.riskLevel === null ? 'Chưa đánh giá' : PREGNANCY_RISK_LEVEL_LABELS.NORMAL],
    );
  } else if (episode.outcomeHidden) {
    rows.push(['Kết quả', 'Đã kết thúc']);
  } else {
    const outcome = episodeOutcomeText(episode);
    if (outcome) rows.push(['Kết quả', outcome]);
    if (episode.deliveryMethodName) rows.push(['Cách sinh', episode.deliveryMethodName]);
    if (episode.abortionMethod) rows.push(['Phương pháp', ABORTION_METHOD_LABELS[episode.abortionMethod]]);
    if (episode.birthPlace) rows.push(['Nơi sinh', episode.birthPlace]);
    if (episode.transferTo) rows.push(['Chuyển đến', episode.transferTo]);
    episode.infants.forEach((b) => rows.push([b.label ?? 'Con', [b.patient ? `${b.patient.fullName}, ${b.patient.patientCode}` : '', b.weightGram !== null ? `${b.weightGram.toLocaleString('vi-VN')} g` : '', b.living ? '' : 'đã mất'].filter(Boolean).join(', ') || 'Còn sống']));
  }
  if (rows.length === 0) return null;
  return (
    <>
      <dl className="mt-1.5 grid grid-cols-[80px_minmax(0,1fr)] gap-x-2 gap-y-1 text-[13px]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-slate-600">{label}</dt>
            <dd className="break-words font-semibold tabular-nums text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      {episode.outcomeHidden && (
        <div className="mt-2">
          <RestrictedNotice onView={onViewRestricted} />
        </div>
      )}
    </>
  );
}

/** "Sinh 18/11/2026", cách sinh, tuổi thai và các bé. */
function BirthRow({ episode }: { episode: CareEpisode }) {
  const at = episodeGestation(episode.dueDate, episode.closedOn!);
  const weight = episode.infants.map((b) => (b.weightGram === null ? '' : `${b.weightGram.toLocaleString('vi-VN')} g`)).filter(Boolean).join(', ');
  const text = [episode.deliveryMethodName, at ? formatGestationalAge(at.days) : episode.birthWeeks !== null ? `${episode.birthWeeks} tuần` : '', episode.infants.length > 0 ? `${episode.infants.length} bé ${weight}`.trim() : ''].filter(Boolean).join(', ');
  return (
    <li className="border-b border-slate-100 bg-slate-50 px-3 py-2 last:border-b-0">
      <p className="text-[13px] font-semibold text-slate-900">Sinh {formatDay(episode.closedOn!)}</p>
      {text && <p className="text-[13px] text-slate-900">{text}</p>}
      {episode.birthPlace && <p className="text-xs text-slate-600">{episode.birthPlace}</p>}
    </li>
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
  birth,
  badge,
  facts,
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
  /** Hồ sơ đã sinh: thêm dòng "Sinh" vào đúng ngày và ghi tên các lần khám sau sinh. */
  birth?: CareEpisode;
  badge?: ReactNode;
  facts?: ReactNode;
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
  const postpartum = usePostpartumVisitsQuery(patientId, filter, expanded && birth !== undefined);
  const visits = new Map(postpartum.data?.items.map((v) => [v.encounterId, v]));
  // Danh sách mới nhất ở trên: dòng "Sinh" đứng ngay trước lượt cuối cùng còn mang thai.
  const beforeBirth = birth ? items.findIndex((i) => isoToVietnamDateString(i.checkedInAt) <= birth.closedOn!) : -1;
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
        {facts && <div className={indent}>{facts}</div>}
        {actions && <div className={`${indent} mt-2 flex flex-wrap gap-1.5`}>{actions}</div>}
      </div>

      {expanded && (
        <div className={`mb-1.5 ml-5 mr-2 mt-1 border-l-2 ${active ? 'border-brand-teal/40' : 'border-slate-300'}`}>
          {count === 0 && <p className="px-3 py-2 text-[13px] text-slate-600">Chưa có lượt khám nào hoàn tất.</p>}
          {count > 0 && query.isPending && <Skeleton className="m-2 h-16" />}
          {query.isError && (
            <div className="p-2">
              <ErrorBanner error={query.error} message="Không tải được lượt khám." onRetry={() => void query.refetch()} />
            </div>
          )}
          <ul>
            {items.map((it, index) => {
              const visit = visits.get(it.encounterId);
              const current = it.encounterId === selected?.encounterId;
              const diagnosis = [it.clinical?.primaryDiagnosisCode, it.clinical?.primaryDiagnosisName ?? 'Chưa có chẩn đoán'].filter(Boolean).join(' ');
              const by = [it.encounterNo, it.doctorName, it.branchName].filter(Boolean).join(' · ');
              return (
                <Fragment key={it.encounterId}>
                {birth && index === beforeBirth && <BirthRow episode={birth} />}
                <li className="border-b border-slate-100 last:border-b-0">
                  <button type="button" aria-current={current ? 'true' : undefined} onClick={() => onSelect(it)} className={`flex w-full flex-col px-3 py-2 text-left ${current ? 'bg-blue-50' : 'hover:bg-slate-50'}`}>
                    <span className="flex justify-between gap-1.5">
                      <span className={`text-[13px] font-semibold tabular-nums ${current ? 'text-blue-700' : 'text-slate-900'}`}>{formatDateTimeVn(it.checkedInAt).slice(0, 10)}</span>
                      <span className="text-xs text-slate-600">{visit ? postpartumVisitTitle(visit) : (visitTypeName(it.receptionTypeCode) ?? 'Đã ký')}</span>
                    </span>
                    <span className="truncate text-[13px] text-slate-900" title={visit?.conclusion ?? diagnosis}>
                      {visit?.conclusion ?? diagnosis}
                    </span>
                    <span className="truncate text-xs text-slate-600" title={by}>
                      {by}
                    </span>
                  </button>
                </li>
                </Fragment>
              );
            })}
            {birth && beforeBirth === -1 && !hasNextPage && !(count > 0 && query.isPending) && <BirthRow episode={birth} />}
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
