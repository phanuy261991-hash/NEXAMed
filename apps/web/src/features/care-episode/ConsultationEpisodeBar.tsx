import { useState, type ReactNode } from 'react';
import type { CareEpisode } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useHasPermission } from '../auth/usePermission';
import { capabilitiesOf } from '../branch/specialty-capabilities';
import { formatDateStringVi } from '../encounter/follow-up-date';
import { CloseEpisodeDialog, OpenEpisodeDialog, type EpisodePatient } from './CareEpisodeDialogs';
import { consultationEpisodeState } from './care-episode-model';
import { useCareEpisodeMutation, useCareEpisodesQuery, useHasOpenPregnancy } from './care-episode.queries';

/** Nhãn cho mọi người xem được hồ sơ bệnh nhân (lễ tân, điều dưỡng): chỉ biết là đang có hồ sơ. */
export function OpenPregnancyBadge({ patient }: { patient: { id: string; gender: string } }) {
  return useHasOpenPregnancy(patient) ? <StatusBadge tone="accent">Đang có hồ sơ thai kỳ</StatusBadge> : null;
}

/** Dòng hồ sơ thai kỳ ở đầu màn khám (docs/DECISIONS.md #359, mockup S0 màn 4). Không có gì để hiện thì không chiếm chỗ. */
export function ConsultationEpisodeBar({
  patient,
  encounter,
  readOnly,
}: {
  patient: EpisodePatient & { gender: string };
  encounter: { id: string; specialty: string; careEpisodeId: string | null };
  /** Lượt đã huỷ: chỉ xem. */
  readOnly: boolean;
}) {
  const query = useCareEpisodesQuery(patient);
  const canManage = useHasPermission('care_episode', 'manage') && !readOnly;
  const mutation = useCareEpisodeMutation(patient.id);
  const { saveError, run } = useSaveAttempt();
  const [dialog, setDialog] = useState<'open' | 'close' | null>(null);

  if (query.isError) {
    return (
      <Strip>
        <ErrorBanner message="Không tải được hồ sơ thai kỳ." onRetry={() => void query.refetch()} />
      </Strip>
    );
  }
  if (!query.data) return null;
  const canOpen = canManage && patient.gender !== 'male' && capabilitiesOf([encounter.specialty]).pregnancyEpisode;
  const state = consultationEpisodeState(query.data.items, encounter.careEpisodeId, canOpen);
  if (state.kind === 'hidden') return null;

  return (
    <Strip>
      {saveError && <SaveErrorBanner message={saveError.message} />}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {state.kind === 'none' ? (
          <p className="text-sm font-semibold text-slate-900">Chưa có hồ sơ thai kỳ</p>
        ) : (
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">
              {state.kind === 'attached' ? 'Hồ sơ thai kỳ' : 'Đang có hồ sơ thai kỳ'}: {state.episode.title}
            </p>
            <p className="text-[13px] tabular-nums text-slate-600">{state.kind === 'attached' ? attachedText(state.episode) : 'Lượt khám này chưa gắn vào hồ sơ'}</p>
          </div>
        )}
        <div className="flex flex-none flex-wrap gap-2">
          {state.kind === 'none' && (
            <Button type="button" variant="info" onClick={() => setDialog('open')}>
              Mở hồ sơ thai kỳ
            </Button>
          )}
          {state.kind !== 'none' && (
            // Thẻ mới: không mất phiếu khám đang nhập dở.
            <Button type="button" variant="secondary" onClick={() => window.open(`/patients/${patient.id}?tab=record&episode=${state.episode.id}`, '_blank', 'noopener')}>
              Xem hồ sơ
            </Button>
          )}
          {state.kind === 'attached' && canManage && (
            <>
              <Button type="button" variant="secondary" loading={mutation.isPending} onClick={() => void run(() => mutation.mutateAsync({ type: 'detach', id: state.episode.id, encounterId: encounter.id }))}>
                Gỡ khỏi hồ sơ
              </Button>
              {state.episode.closedOn === null && (
                <Button type="button" variant="secondary" onClick={() => setDialog('close')}>
                  Đóng hồ sơ
                </Button>
              )}
            </>
          )}
          {state.kind === 'detached' && canManage && (
            <Button type="button" variant="info" loading={mutation.isPending} onClick={() => void run(() => mutation.mutateAsync({ type: 'attach', id: state.episode.id, encounterIds: [encounter.id] }))}>
              Gắn vào hồ sơ
            </Button>
          )}
        </div>
      </div>
      {dialog === 'open' && <OpenEpisodeDialog patient={patient} kind="PREGNANCY" encounterId={encounter.id} onClose={() => setDialog(null)} />}
      {dialog === 'close' && state.kind === 'attached' && <CloseEpisodeDialog patient={patient} episode={state.episode} onClose={() => setDialog(null)} />}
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

function attachedText(episode: CareEpisode): string {
  const opened = `Mở ${formatDateStringVi(episode.openedOn)}`;
  const closed = episode.closedOn ? ` · Đã đóng ${formatDateStringVi(episode.closedOn)}` : '';
  return `${opened}${closed} · ${episode.encounterCount} lượt khám, kể cả lượt này`;
}
