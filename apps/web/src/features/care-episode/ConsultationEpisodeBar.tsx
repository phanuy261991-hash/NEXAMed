import { useState, type ReactNode } from 'react';
import type { CareEpisode } from '@nexamed/shared';
import { ActionMenu, type ActionMenuItem } from '../../shared/ui/ActionMenu';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useHasPermission } from '../auth/usePermission';
import { capabilitiesOf } from '../branch/specialty-capabilities';
import { formatDateStringVi } from '../encounter/follow-up-date';
import { BirthElsewhereDialog, PostpartumExpiredDialog } from '../postpartum/BirthDialogs';
import { POSTPARTUM_MAX_DAYS, formatPostpartumAge } from '../postpartum/postpartum-model';
import { postpartumDays } from '../postpartum/postpartum-draft';
import { OpenEpisodeDialog } from './CareEpisodeDialogs';
import { EndPregnancyDialog } from './EndPregnancyDialog';
import { AmberNote, type EpisodePatient } from './EpisodeDialog';
import { PregnancyRiskDialog } from './PregnancyRiskDialog';
import { HighRiskBadge } from './PregnancyTagLine';
import { PregnancyUpdateDialog } from './PregnancyUpdateDialog';
import { consultationEpisodeState, isDelivered, postpartumEntry } from './care-episode-model';
import { useCareEpisodeMutation, useCareEpisodesQuery, usePregnancyTag } from './care-episode.queries';
import { OVERDUE_NOTICE, PREGNANCY_RISK_LEVEL_LABELS, datingSourceText, episodeGestation, formatDay, formatGestationalAge, pregnancyTagText, riskReasonText } from './pregnancy-view';

/** Nhãn cho mọi người xem được hồ sơ bệnh nhân (lễ tân, điều dưỡng): tuổi thai và Nguy cơ cao, không có ngày dự sinh hay lý do. */
export function OpenPregnancyBadge({ patient }: { patient: { id: string; gender: string } }) {
  const tag = usePregnancyTag(patient);
  if (!tag) return null;
  return (
    <>
      <StatusBadge tone={tag.overdue ? 'warning' : 'accent'}>{pregnancyTagText(tag)}</StatusBadge>
      {tag.highRisk && <HighRiskBadge />}
    </>
  );
}

type DialogKind = 'open' | 'update' | 'risk' | 'end' | 'elsewhere' | 'expired';

/** Thai kỳ ở đầu màn khám (docs/DECISIONS.md #359, #361): tuổi thai, ngày dự sinh, số thai, nguy cơ và các thao tác. Không có gì để hiện thì không chiếm chỗ. */
export function ConsultationEpisodeBar({
  patient,
  encounter,
  readOnly,
  onPostpartumExam,
  onGynExam,
}: {
  patient: EpisodePatient & { gender: string };
  /** `visitOn`: ngày khám giờ Việt Nam. */
  encounter: { id: string; specialty: string; careEpisodeId: string | null; visitOn: string };
  /** Lượt đã huỷ: chỉ xem. */
  readOnly: boolean;
  /** Mở phiếu khám sau sinh sau khi đã gắn hồ sơ. */
  onPostpartumExam: () => void;
  onGynExam: () => void;
}) {
  const query = useCareEpisodesQuery(patient);
  const canManage = useHasPermission('care_episode', 'manage') && !readOnly;
  const mutation = useCareEpisodeMutation(patient.id);
  const { saveError, run } = useSaveAttempt();
  const [dialog, setDialog] = useState<DialogKind | null>(null);

  if (query.isError) {
    return (
      <Strip>
        <ErrorBanner error={query.error} message="Không tải được hồ sơ thai kỳ." onRetry={() => void query.refetch()} />
      </Strip>
    );
  }
  if (!query.data) return null;
  const canOpen = canManage && patient.gender !== 'male' && capabilitiesOf([encounter.specialty]).pregnancyEpisode;
  const state = consultationEpisodeState(query.data.items, encounter.careEpisodeId, canOpen);
  if (state.kind === 'hidden') return null;

  const close = () => setDialog(null);
  const episode = state.kind === 'none' ? null : state.episode;
  const delivered = state.kind === 'attached' && isDelivered(state.episode) && state.episode.closedOn! < encounter.visitOn;
  const entry = state.kind === 'none' ? postpartumEntry(query.data.items, encounter.visitOn, POSTPARTUM_MAX_DAYS) : null;
  async function startPostpartum() {
    if (entry?.kind !== 'attach') return setDialog(entry?.kind ?? null);
    if (await run(() => mutation.mutateAsync({ type: 'attach', id: entry.episode.id, encounterIds: [encounter.id] }))) onPostpartumExam();
  }
  const active = state.kind === 'attached' && state.episode.closedOn === null;
  const overdue = active && episodeGestation(state.episode.dueDate, getVietnamTodayDateString())?.overdue === true;
  // Thẻ mới: không mất phiếu khám đang nhập dở.
  const viewEpisode = () => window.open(`/patients/${patient.id}?tab=record&episode=${episode!.id}`, '_blank', 'noopener');
  const menu: ActionMenuItem[] = [{ key: 'view', label: 'Xem hồ sơ', onClick: viewEpisode }];
  if (state.kind === 'attached') menu.push({ key: 'detach', label: 'Gỡ khỏi hồ sơ', onClick: () => void run(() => mutation.mutateAsync({ type: 'detach', id: state.episode.id, encounterId: encounter.id })) });

  return (
    <Strip>
      {saveError && <SaveErrorBanner message={saveError.message} />}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2.5">
        {state.kind === 'none' && <p className="self-center text-sm font-semibold text-slate-900">Chưa có hồ sơ thai kỳ</p>}
        {active && <PregnancyFacts episode={state.episode} overdue={overdue} />}
        {delivered && <BirthFacts episode={episode!} visitOn={encounter.visitOn} />}
        {episode && !active && !delivered && (
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">
              {state.kind === 'attached' ? 'Hồ sơ thai kỳ' : 'Đang có hồ sơ thai kỳ'}: {episode.title}
            </p>
            <p className="text-[13px] tabular-nums text-slate-600">{state.kind === 'attached' ? closedText(episode) : 'Lượt khám này chưa gắn vào hồ sơ'}</p>
          </div>
        )}
        <div className="ml-auto flex flex-none flex-wrap gap-2">
          {state.kind === 'none' && (
            <>
              <Button type="button" variant="secondary" loading={mutation.isPending} onClick={() => void startPostpartum()}>
                Khám sau sinh
              </Button>
              <Button type="button" variant="info" onClick={() => setDialog('open')}>
                Mở hồ sơ thai kỳ
              </Button>
            </>
          )}
          {active && canManage && (
            <>
              <Button type="button" variant={overdue ? 'secondary' : 'info'} onClick={() => setDialog('update')}>
                Cập nhật thai kỳ
              </Button>
              {!overdue && (
                <Button type="button" variant="secondary" onClick={() => setDialog('risk')}>
                  Nguy cơ
                </Button>
              )}
              <Button type="button" variant={overdue ? 'info' : 'secondary'} onClick={() => setDialog('end')}>
                Kết thúc thai kỳ
              </Button>
            </>
          )}
          {state.kind === 'detached' && canManage && (
            <Button type="button" variant="info" loading={mutation.isPending} onClick={() => void run(() => mutation.mutateAsync({ type: 'attach', id: state.episode.id, encounterIds: [encounter.id] }))}>
              Gắn vào hồ sơ
            </Button>
          )}
          {state.kind === 'attached' && canManage && <ActionMenu label="Khác" items={menu} portal />}
          {episode && !(state.kind === 'attached' && canManage) && (
            <Button type="button" variant="secondary" onClick={viewEpisode}>
              Xem hồ sơ
            </Button>
          )}
        </div>
      </div>
      {overdue && (
        <div className="mt-2.5">
          <AmberNote>{OVERDUE_NOTICE}.</AmberNote>
        </div>
      )}
      {dialog === 'elsewhere' && (
        <BirthElsewhereDialog
          patient={patient}
          encounterId={encounter.id}
          visitOn={encounter.visitOn}
          onSaved={() => {
            close();
            onPostpartumExam();
          }}
          onClose={close}
        />
      )}
      {dialog === 'expired' && entry?.kind === 'expired' && (
        <PostpartumExpiredDialog
          patient={patient}
          episode={entry.episode}
          visitOn={encounter.visitOn}
          onGynExam={() => {
            close();
            onGynExam();
          }}
          onClose={close}
        />
      )}
      {dialog === 'open' && <OpenEpisodeDialog patient={patient} kind="PREGNANCY" encounterId={encounter.id} onClose={close} />}
      {dialog === 'update' && active && <PregnancyUpdateDialog patient={patient} episode={state.episode} onClose={close} />}
      {dialog === 'risk' && active && <PregnancyRiskDialog patient={patient} episode={state.episode} onClose={close} />}
      {/* Không đòi còn mở: lưu xong hồ sơ đã đóng nhưng hộp còn bước tạo hồ sơ cho bé. */}
      {dialog === 'end' && state.kind === 'attached' && <EndPregnancyDialog patient={patient} episode={state.episode} onClose={close} />}
    </Strip>
  );
}

function Strip({ children }: { children: ReactNode }) {
  return (
    <section aria-label="Hồ sơ thai kỳ" className="flex-shrink-0 border-b border-slate-200 bg-white px-5 py-2.5">
      {children}
    </section>
  );
}

/** Hồ sơ đã sinh: lần sinh, cách sinh và các bé. */
function BirthFacts({ episode, visitOn }: { episode: CareEpisode; visitOn: string }) {
  const at = episodeGestation(episode.dueDate, episode.closedOn!);
  const weeks = at ? `Thai ${formatGestationalAge(at.days)}` : episode.birthWeeks !== null ? `Thai ${episode.birthWeeks} tuần` : undefined;
  return (
    <dl className="flex min-w-0 flex-1 flex-wrap gap-x-7 gap-y-2">
      <Fact label="Đã sinh" note={`Sau sinh ${formatPostpartumAge(postpartumDays(episode.closedOn!, visitOn))}`}>
        {formatDay(episode.closedOn!)}
      </Fact>
      <Fact label="Cách sinh" note={weeks}>
        {episode.deliveryMethodName ?? 'Chưa rõ'}
      </Fact>
      <Fact label="Bé" note={episode.infants.map((b) => (b.weightGram === null ? '' : `${b.weightGram.toLocaleString('vi-VN')} g`)).filter(Boolean).join(', ')}>
        {episode.infants.some((b) => !b.living) ? `${episode.infants.length} bé, ${episode.infants.filter((b) => b.living).length} còn sống` : `${episode.infants.length} bé`}
      </Fact>
    </dl>
  );
}

function PregnancyFacts({ episode, overdue }: { episode: CareEpisode; overdue: boolean }) {
  const at = episodeGestation(episode.dueDate, getVietnamTodayDateString());
  const reasons = riskReasonText(episode);
  return (
    <dl className="flex min-w-0 flex-1 flex-wrap gap-x-7 gap-y-2">
      <Fact label="Tuổi thai">{overdue ? 'Quá 42 tuần' : at ? formatGestationalAge(at.days) : 'Chưa rõ'}</Fact>
      <Fact label="Ngày dự sinh" note={overdue ? undefined : datingSourceText(episode.datingMethod, episode.datingReferenceOn)}>
        {episode.dueDate ? formatDay(episode.dueDate) : 'Chưa rõ'}
      </Fact>
      {!overdue && <Fact label="Số thai">{episode.fetusCount}</Fact>}
      {(!overdue || episode.riskLevel === 'HIGH') && (
        <Fact label="Nguy cơ" note={reasons} small={episode.riskLevel !== 'HIGH'}>
          {episode.riskLevel === 'HIGH' ? <HighRiskBadge /> : episode.riskLevel === null ? 'Chưa đánh giá' : PREGNANCY_RISK_LEVEL_LABELS.NORMAL}
        </Fact>
      )}
    </dl>
  );
}

function Fact({ label, note, small = false, children }: { label: string; note?: string; small?: boolean; children: ReactNode }) {
  return (
    <div className="min-w-0 max-w-sm">
      <dt className="text-[13px] text-slate-600">{label}</dt>
      <dd>
        <div className={`whitespace-nowrap font-semibold tabular-nums text-slate-900 ${small ? 'text-sm' : 'text-[17px]'}`}>{children}</div>
        {note && <div className="break-words text-[13px] text-slate-600">{note}</div>}
      </dd>
    </div>
  );
}

function closedText(episode: CareEpisode): string {
  return [`Mở ${formatDateStringVi(episode.openedOn)}`, episode.closedOn && `Đã đóng ${formatDateStringVi(episode.closedOn)}`, `${episode.encounterCount} lượt khám, kể cả lượt này`].filter(Boolean).join(' · ');
}
