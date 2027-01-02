import { useState } from 'react';
import { PencilSimple } from '@phosphor-icons/react';
import type { AntenatalExamContent, AntenatalExamResponse, AntenatalVisit, AntenatalVitals } from '@nexamed/shared';
import { ActionMenu } from '../../shared/ui/ActionMenu';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { useHasPermission } from '../auth/usePermission';
import type { EpisodePatient } from '../care-episode/EpisodeDialog';
import { HistoryBoxCard } from '../patient/AllergyBanner';
import { AntenatalExamDialog, type FollowUpBinding } from './AntenatalExamDialog';
import { AntenatalProgressDialog } from './AntenatalProgressDialog';
import { antenatalRows, visitTitle } from './antenatal-view';
import { useAntenatalExamQuery, useAntenatalMilestonesQuery } from './antenatal.queries';
import { ANTENATAL_PAPER_LABELS, type AntenatalPaper } from './print-model';
import { useAntenatalPaper } from './useAntenatalPaper';

type Pregnancy = NonNullable<AntenatalExamResponse['pregnancy']>;
type Patient = EpisodePatient & { gender: string };

/** Các dòng đã ghi của một lần khám thai; dòng bất thường màu đỏ. */
export function AntenatalRows({ exam, vitals, gestationalDays, pregnancy, heightMm }: { exam: AntenatalExamContent | null; vitals: AntenatalVitals | null; gestationalDays: number | null; pregnancy: Pick<Pregnancy, 'fetusCount' | 'prePregnancyWeightGram'>; heightMm: number | null }) {
  const rows = antenatalRows(exam, vitals, { gestationalDays, fetusCount: pregnancy.fetusCount, prePregnancyWeightGram: pregnancy.prePregnancyWeightGram, heightMm });
  return (
    <dl className="grid gap-y-1.5 text-[13.5px]">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[112px_minmax(0,1fr)] gap-x-2.5">
          <dt className="text-slate-600">{r.label}</dt>
          <dd className={`font-semibold [overflow-wrap:anywhere] ${r.alert ? 'text-rose-700' : 'text-slate-900'}`}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Khối "Khám thai" ở tab Khám & Chẩn đoán, chỉ khi lượt Sản phụ khoa đã gắn hồ sơ thai kỳ. */
export function AntenatalExamBlock({ encounterId, patient, mode, followUp, onEditVitals }: { encounterId: string; patient: Patient; mode: 'edit' | 'view' | 'amend'; followUp: FollowUpBinding; onEditVitals: () => void }) {
  const canUpdate = useHasPermission('antenatal_exam', 'update');
  const query = useAntenatalExamQuery(encounterId, true);
  const suggestion = useAntenatalMilestonesQuery(patient.id, query.data?.pregnancy?.careEpisodeId ?? null).data?.nextVisit ?? null;
  const [open, setOpen] = useState(false);

  if (query.isError) return <ErrorBanner error={query.error} message="Không tải được phiếu khám thai." onRetry={() => void query.refetch()} />;
  const data = query.data;
  if (!data?.pregnancy) return null;
  const editable = canUpdate && data.applicable && mode !== 'view';
  if (data.item === null && !editable) return null;

  return (
    <section className="mt-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800">
          Khám thai
          {data.item?.amendmentReason && <span className="ml-1.5 text-xs font-medium text-slate-600">(đã đính chính)</span>}
        </h3>
        <div className="flex items-center gap-2">
          {data.item && <PaperMenu patientId={patient.id} careEpisodeId={data.pregnancy.careEpisodeId} encounterId={encounterId} nextVisitOn={followUp.date} />}
          {editable && mode === 'edit' && (
            <Button type="button" variant="info" className="px-3 py-1.5 text-[13px]" onClick={() => setOpen(true)}>
              {data.item ? 'Sửa phiếu khám' : 'Ghi phiếu khám'}
            </Button>
          )}
          {editable && mode === 'amend' && (
            <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700">
              <PencilSimple size={13} weight="bold" aria-hidden="true" />
              Đính chính phiếu khám
            </button>
          )}
        </div>
      </div>
      <div className="rounded-lg border border-slate-200 p-3.5">
        {data.item ? (
          <AntenatalRows exam={data.item} vitals={data.vitals} gestationalDays={data.pregnancy.gestationalDays} pregnancy={data.pregnancy} heightMm={data.heightMm} />
        ) : (
          <p className="text-[13px] text-slate-400">Chưa ghi nhận.</p>
        )}
      </div>
      {open && <AntenatalExamDialog encounterId={encounterId} patient={patient} data={data} amend={mode === 'amend'} followUp={followUp} suggestion={suggestion} onEditVitals={onEditVitals} onClose={() => setOpen(false)} />}
    </section>
  );
}

function PaperMenu(props: { patientId: string; careEpisodeId: string; encounterId: string; nextVisitOn: string | null }) {
  const { print, sheet } = useAntenatalPaper(props);
  return (
    <>
      <ActionMenu label="In" items={(Object.keys(ANTENATAL_PAPER_LABELS) as AntenatalPaper[]).map((key) => ({ key, label: ANTENATAL_PAPER_LABELS[key], onClick: () => print(key) }))} />
      {sheet}
    </>
  );
}

/** Thẻ "Khám thai lần trước" ở cột trái màn khám. Lỗi tải đã báo ở khối Khám thai nên ở đây không báo lần hai. */
export function PreviousAntenatalCard({ encounterId, patient }: { encounterId: string; patient: Patient }) {
  const { data } = useAntenatalExamQuery(encounterId, true);
  const [progress, setProgress] = useState(false);
  if (!data?.pregnancy) return null;
  const { previous, pregnancy } = data;
  return (
    <>
      <HistoryBoxCard title="Khám thai lần trước" frameKey="antenatal" onAdd={previous ? () => setProgress(true) : undefined} actionLabel="Diễn biến">
        {previous ? <PreviousVisit visit={previous} pregnancy={pregnancy} heightMm={data.heightMm} /> : <p className="text-[13px] text-slate-400">Đây là lần khám thai đầu.</p>}
      </HistoryBoxCard>
      {progress && <AntenatalProgressDialog patient={patient} careEpisodeId={pregnancy.careEpisodeId} encounterId={encounterId} onClose={() => setProgress(false)} />}
    </>
  );
}

function PreviousVisit({ visit, pregnancy, heightMm }: { visit: AntenatalVisit; pregnancy: Pregnancy; heightMm: number | null }) {
  return (
    <>
      <p className="mb-1.5 text-[13px] text-slate-600">{[visitTitle(visit), visit.doctorName].filter(Boolean).join(' · ')}</p>
      <AntenatalRows exam={visit.exam} vitals={visit.vitals} gestationalDays={visit.gestationalDays} pregnancy={pregnancy} heightMm={visit.vitals?.heightMm ?? heightMm} />
    </>
  );
}
