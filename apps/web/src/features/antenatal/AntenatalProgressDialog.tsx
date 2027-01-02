import { ChartLineUp, Printer } from '@phosphor-icons/react';
import type { AntenatalVisitListResponse } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { Skeleton } from '../../shared/ui/Skeleton';
import { formatDay, formatGestationalAge } from '../care-episode/pregnancy-view';
import { WeekChart } from './WeekChart';
import { ANTENATAL_ALERT_THRESHOLDS, URINE_PROTEIN_LABELS, antenatalAlerts, bloodPressureText, decimalText, heartRateText, measuresOf, presentationText } from './antenatal-view';
import { useAntenatalVisitsQuery } from './antenatal.queries';
import { useAntenatalPaper } from './useAntenatalPaper';
import { bloodPressureSeries, fundalHeightChart, weightGainChart } from './progress-model';

/** Diễn biến cả thai kỳ: tăng cân, huyết áp, bề cao tử cung theo tuần và bảng từng lần khám, kể cả ở chi nhánh khác. */
export function AntenatalProgressDialog({ patient, careEpisodeId, encounterId, onClose }: { patient: { id: string; fullName: string; patientCode: string }; careEpisodeId: string; encounterId: string; onClose: () => void }) {
  const query = useAntenatalVisitsQuery(patient.id, careEpisodeId);
  const { print, printing, sheet } = useAntenatalPaper({ patientId: patient.id, careEpisodeId, encounterId, nextVisitOn: null });
  const latest = query.data?.items[0];
  const age = latest?.gestationalDays;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Diễn biến thai kỳ">
      <div className="flex max-h-[94vh] w-full max-w-[1240px] flex-col rounded-lg bg-white shadow-xl">
        <div className="px-6 pt-6">
          <ModalHeader icon={ChartLineUp} title="Diễn biến thai kỳ" subtitle={`${patient.fullName} · ${patient.patientCode}${age == null ? '' : ` · Thai ${formatGestationalAge(age)}`}`} onClose={onClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-2">
          {query.isError && <ErrorBanner error={query.error} message="Không tải được diễn biến thai kỳ." onRetry={() => void query.refetch()} />}
          {query.isPending && <Skeleton className="h-72 w-full rounded-lg" />}
          {query.data && (query.data.items.length === 0 ? <p className="py-10 text-center text-sm text-slate-600">Chưa có lần khám thai nào.</p> : <Progress data={query.data} />)}
        </div>
        <div className="flex justify-end gap-2 px-6 py-4">
          <Button type="button" variant="secondary" disabled={!latest} loading={printing} onClick={() => print('summary')}>
            <Printer size={15} weight="bold" aria-hidden="true" />
            In tóm tắt
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>
      {sheet}
    </div>
  );
}

function Progress({ data }: { data: AntenatalVisitListResponse }) {
  const gain = weightGainChart(data);
  const bp = bloodPressureSeries(data.items);
  const fundal = fundalHeightChart(data);
  const T = ANTENATAL_ALERT_THRESHOLDS;
  const context = { fetusCount: data.fetusCount, prePregnancyWeightGram: data.prePregnancyWeightGram };
  const danger = (on: boolean) => (on ? 'font-semibold text-rose-700' : '');
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title="Tăng cân (kg)" note={gain ? (gain.band ? 'Vùng xanh: mức khuyến nghị theo BMI trước mang thai' : undefined) : 'Cần có cân nặng trước mang thai.'}>
          {gain && <WeekChart ariaLabel="Tăng cân theo tuần thai" {...gain} />}
        </ChartCard>
        <ChartCard title="Huyết áp (mmHg)" note={bp ? `Nét đứt: ${T.bpSystolic} và ${T.bpDiastolic}. Trên: tối đa, dưới: tối thiểu` : 'Chưa có số đo.'}>
          {bp && <WeekChart ariaLabel="Huyết áp theo tuần thai" {...bp} thresholds={[T.bpSystolic, T.bpDiastolic]} />}
        </ChartCard>
        <ChartCard title="Bề cao tử cung (cm)" note={fundal ? (fundal.band ? 'Vùng xanh: theo tuần thai, lệch 3 cm' : undefined) : 'Chưa có số đo.'}>
          {fundal && <WeekChart ariaLabel="Bề cao tử cung theo tuần thai" {...fundal} />}
        </ChartCard>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full border-collapse whitespace-nowrap text-left text-sm">
          <thead className="bg-slate-100 text-slate-700">
            <tr>
              {['Ngày khám', 'Tuổi thai', 'Cân nặng', 'Huyết áp', 'Protein niệu', 'Bề cao tử cung', 'Tim thai', 'Ngôi thai', 'Bác sĩ'].map((h) => (
                <th key={h} scope="col" className="px-3 py-2 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.items.map((v) => {
              const m = measuresOf(v.exam, v.vitals, { ...context, gestationalDays: v.gestationalDays, heightMm: v.vitals?.heightMm ?? data.heightMm });
              const alerts = new Set(antenatalAlerts(m).map((a) => a.field));
              return (
                <tr key={v.encounterId} className="border-t border-slate-200 tabular-nums text-slate-900">
                  <td className="px-3 py-2 font-semibold">{formatDay(v.visitOn)}</td>
                  <td className="px-3 py-2">{v.gestationalDays === null ? '' : formatGestationalAge(v.gestationalDays)}</td>
                  <td className={`px-3 py-2 ${danger(alerts.has('weightGain'))}`}>{m.weightGram === null ? '' : `${decimalText(m.weightGram, 1000)} kg`}</td>
                  <td className={`px-3 py-2 ${danger(alerts.has('bloodPressure'))}`}>{bloodPressureText(v.vitals)}</td>
                  <td className={`px-3 py-2 ${danger(alerts.has('urineProtein'))}`}>{m.urineProtein ? URINE_PROTEIN_LABELS[m.urineProtein] : ''}</td>
                  <td className={`px-3 py-2 ${danger(alerts.has('fundalHeight'))}`}>{m.fundalHeightMm === null ? '' : `${decimalText(m.fundalHeightMm, 10)} cm`}</td>
                  <td className={`px-3 py-2 ${danger(alerts.has('fetalHeartRate'))}`}>{heartRateText(v.exam)}</td>
                  <td className="px-3 py-2">{presentationText(v.exam)}</td>
                  <td className="px-3 py-2">{v.doctorName}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ChartCard({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 p-3.5">
      <h3 className="mb-2 text-sm font-semibold text-slate-800">{title}</h3>
      {children}
      {note && <p className="mt-1 text-[13px] text-slate-600">{note}</p>}
    </section>
  );
}
