import { useState } from 'react';
import type { PregnancyUltrasound } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useHasPermission } from '../auth/usePermission';
import { formatDay } from '../care-episode/pregnancy-view';
import { ParaclinicalResultViewDialog } from '../paraclinical-result/ParaclinicalResultViewDialog';
import { useStartParaclinicalMutation } from '../paraclinical-result/paraclinical-result.queries';
import { FetalGrowthDialog } from './FetalGrowthDialog';
import { growthScans } from './growth-chart-model';
import { scanSummary } from './scan-summary';
import { usePregnancyUltrasoundsQuery } from './ultrasound.queries';

const VISIBLE = 4;

/** Khối "Siêu âm thai" ở màn khám: các lần siêu âm của thai kỳ, kể cả ở chi nhánh khác. Chưa có chỉ định siêu âm nào thì ẩn. */
export function UltrasoundEncounterBlock({ patient, careEpisodeId, encounterId }: { patient: { id: string; fullName: string; patientCode: string }; careEpisodeId: string; encounterId: string }) {
  const query = usePregnancyUltrasoundsQuery(patient.id, careEpisodeId, { live: true });
  const [viewing, setViewing] = useState<string | null>(null);
  const [chart, setChart] = useState(false);
  const [showAll, setShowAll] = useState(false);
  if (query.isError) return <ErrorBanner error={query.error} message="Không tải được các lần siêu âm thai." onRetry={() => void query.refetch()} />;
  const items = query.data?.items ?? [];
  if (items.length === 0) return null;
  const shown = showAll ? items : items.slice(0, VISIBLE);

  return (
    <section className="mt-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800">Siêu âm thai</h3>
        {growthScans(query.data).length > 0 && (
          <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => setChart(true)}>
            Biểu đồ tăng trưởng
          </Button>
        )}
      </div>
      <div className="rounded-lg border border-slate-200 px-3.5">
        {shown.map((item) => (
          <div key={item.itemId} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 py-2.5 last:border-b-0">
            <div className="min-w-[220px] flex-1">
              <p className="text-sm font-semibold text-slate-900">{`${item.serviceName}, ${formatDay(item.on)}`}</p>
              <p className="text-[13px] text-slate-600">{scanSummary(item)}</p>
            </div>
            <StatusBadge tone={item.status === 'COMPLETED' ? 'success' : 'toxic'}>{item.status === 'COMPLETED' ? 'Đã làm' : 'Chờ kết quả'}</StatusBadge>
            {item.status === 'COMPLETED' ? (
              <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => setViewing(item.itemId)}>
                Xem
              </Button>
            ) : (
              item.encounterId === encounterId && <EnterScanButton item={item} />
            )}
          </div>
        ))}
        {items.length > VISIBLE && (
          <button type="button" className="block w-full py-2.5 text-left text-[13px] font-semibold text-blue-600 hover:underline" onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Thu gọn' : `Xem cả ${items.length} lần`}
          </button>
        )}
      </div>
      {viewing && <ParaclinicalResultViewDialog group="imaging" itemId={viewing} patientId={patient.id} onClose={() => setViewing(null)} />}
      {chart && <FetalGrowthDialog patient={patient} careEpisodeId={careEpisodeId} onClose={() => setChart(false)} />}
    </section>
  );
}

/** Bác sĩ khám cũng là người siêu âm: gọi vào phòng luôn rồi mở màn nhập ở thẻ mới, không mất phiếu khám đang nhập dở. */
function EnterScanButton({ item }: { item: PregnancyUltrasound }) {
  const canEnter = useHasPermission('imaging_result', 'enter');
  const start = useStartParaclinicalMutation();
  const { saveError, run } = useSaveAttempt();
  if (!canEnter) return null;
  async function open() {
    if (item.status === 'ORDERED' && !(await run(() => start.mutateAsync({ itemIds: [item.itemId] })))) return;
    window.open(`/paraclinical/imaging/items/${item.itemId}`, '_blank', 'noopener');
  }
  return (
    <>
      <Button type="button" variant="info" className="px-3 py-1.5 text-[13px]" loading={start.isPending} onClick={() => void open()}>
        Mở phiếu siêu âm
      </Button>
      {saveError && (
        <p role="alert" className="w-full text-[13px] font-medium text-rose-600">
          {saveError.message}
        </p>
      )}
    </>
  );
}
