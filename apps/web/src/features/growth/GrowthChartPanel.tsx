import { ApiError } from '../../shared/api/client';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { GrowthChart } from '../../shared/ui/GrowthChart';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useGrowthReferenceCurveQuery } from './growth.queries';
import type { ChartPlan } from './growth-model';

/** Chú giải đường vẽ: trung vị, ±2 SD, ±3 SD, màu điểm đo. */
export function GrowthLegend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600" aria-label="Chú giải biểu đồ">
      <li className="flex items-center gap-1.5">
        <span className="h-0.5 w-5 bg-brand-teal" aria-hidden="true" />
        Trung vị (0)
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-0 w-5 border-t-2 border-dashed border-emerald-500" aria-hidden="true" />
        ±2 SD (dải xanh là bình thường)
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-0 w-5 border-t-2 border-dashed border-rose-500" aria-hidden="true" />
        ±3 SD
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-brand-teal" aria-hidden="true" />
        Trong ±2 SD
        <span className="ml-2 h-2.5 w-2.5 rounded-full bg-amber-500" aria-hidden="true" />
        Cần chú ý
        <span className="ml-2 h-2.5 w-2.5 rounded-full bg-rose-600" aria-hidden="true" />
        Lệch nhiều
      </li>
    </ul>
  );
}

/**
 * Một biểu đồ tăng trưởng: lấy đường tham chiếu WHO theo `plan.referenceQuery` (dữ liệu công bố, lưu đệm cả ngày) rồi vẽ cùng các điểm đo. Lỗi tải đường tham chiếu chỉ báo tại chỗ và
 * vẫn vẽ các điểm đo (không mất dữ liệu đã có); đường tham chiếu đang tải thì giữ chỗ bằng khung xương đúng chiều cao.
 */
export function GrowthChartPanel({ plan, size = 'normal', onSelect }: { plan: ChartPlan; size?: 'normal' | 'compact'; onSelect?: (id: string) => void }) {
  const curveQuery = useGrowthReferenceCurveQuery(plan.referenceQuery);
  if (curveQuery.isPending) return <Skeleton className={size === 'compact' ? 'h-[280px] w-full' : 'h-[340px] w-full'} />;
  return (
    <div className="flex flex-col gap-2">
      {curveQuery.isError && (
        <ErrorBanner message={curveQuery.error instanceof ApiError ? curveQuery.error.message : 'Không tải được đường chuẩn WHO. Các số đo vẫn hiển thị.'} onRetry={() => void curveQuery.refetch()} />
      )}
      <GrowthChart
        curve={curveQuery.data?.points ?? null}
        points={plan.points}
        xMin={plan.xMin}
        xMax={plan.xMax}
        ticks={plan.ticks}
        xLabel={plan.xLabel}
        ariaLabel={`${plan.title}, ${plan.subtitle}`}
        size={size}
        onSelect={onSelect}
      />
    </div>
  );
}
