import { useState } from 'react';
import { ChartLineUp } from '@phosphor-icons/react';
import { ApiError } from '../../shared/api/client';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useHasPermission } from '../auth/usePermission';
import { HistoryBoxCard } from '../patient/AllergyBanner';
import { GrowthChartDialog } from './GrowthChartDialog';
import { usePatientGrowthQuery } from './growth.queries';
import { formatAgeBetween, formatDayMonthYear, formatZ } from './growth-format';
import { indicatorNames, summarizeCards } from './growth-model';

const Z_TEXT = { normal: 'text-emerald-700', warning: 'text-amber-700', danger: 'text-rose-700' } as const;

/**
 * Khung "Tăng trưởng" ở cột trái màn khám (gói Nhi N2, mockup đã duyệt): dòng "Đo ngày … · tuổi …", các chỉ số lệch tô màu (không lệch thì "Các chỉ số trong ±2 SD") và nút "Xem biểu đồ".
 * Thu gọn được như các khung tiền sử. Chỉ dựng khi nơi gọi xác nhận lượt khám thuộc chi nhánh Nhi và bệnh nhân ≤ 19 tuổi; thiếu quyền xem hồ sơ khám thì không hiện.
 */
export function GrowthConsultCard({ patientId, patientName, patientCode }: { patientId: string; patientName: string; patientCode: string }) {
  const canRead = useHasPermission('encounter', 'read_clinical');
  const [chartOpen, setChartOpen] = useState(false);
  const query = usePatientGrowthQuery(patientId, true, canRead);
  if (!canRead) return null;

  const data = query.data;
  const latest = data?.items[0] ?? null;
  const summary = latest ? summarizeCards(Object.values(latest.results)) : null;

  return (
    <>
      <HistoryBoxCard title="Tăng trưởng" frameKey="growth">
        {query.isPending && <Skeleton className="h-12 w-full" />}
        {query.isError && <ErrorBanner message={query.error instanceof ApiError ? query.error.message : 'Không tải được dữ liệu tăng trưởng.'} onRetry={() => void query.refetch()} />}
        {data && data.sex === null && <p className="text-[13px] text-slate-500">Cần giới tính nam hoặc nữ trong hồ sơ để tính biểu đồ WHO.</p>}
        {data && data.sex !== null && !latest && <p className="text-[13px] text-slate-400">Chưa có số đo.</p>}
        {data && data.sex !== null && latest && summary && (
          <div className="flex flex-col gap-1.5">
            <p className="text-[12px] text-slate-500">
              Đo {formatDayMonthYear(latest.measuredOn)} · {formatAgeBetween(data.dob, latest.measuredOn)}
            </p>
            {summary.flagged.length === 0 ? (
              <p className={`text-[13px] font-semibold ${Z_TEXT.normal}`}>Các chỉ số trong ±2 SD</p>
            ) : (
              <ul className="flex flex-col gap-0.5">
                {summary.flagged.map((r) => (
                  <li key={r.indicator} className={`text-[13px] font-semibold ${Z_TEXT[r.tone]}`}>
                    {indicatorNames(r.indicator, r.band).short} {formatZ(r.z)} · {r.label}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {data && data.sex !== null && (
          <div className="mt-2.5">
            <Button type="button" variant="info" onClick={() => setChartOpen(true)} className="px-3 py-1.5">
              <ChartLineUp size={16} weight="bold" aria-hidden="true" />
              Xem biểu đồ
            </Button>
          </div>
        )}
      </HistoryBoxCard>
      {chartOpen && <GrowthChartDialog patientId={patientId} patientName={patientName} patientCode={patientCode} onClose={() => setChartOpen(false)} />}
    </>
  );
}
