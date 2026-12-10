import type { GrowthEvaluation, GrowthIndicator, GrowthIndicatorResult } from '@nexamed/shared';
import { formatPercentile, formatZ } from './growth-format';
import { indicatorNames } from './growth-model';

const Z_TEXT = { normal: 'text-slate-600', warning: 'text-amber-600', danger: 'text-rose-600' } as const;

/** Một dòng "−0,3 SD · P38 · Bình thường" dưới ô nhập số đo. */
export function GrowthZHint({ result }: { result: GrowthIndicatorResult | undefined }) {
  if (!result) return null;
  return (
    <p className={`mt-1 text-[11px] font-semibold leading-snug ${Z_TEXT[result.tone]}`} data-testid={`growth-hint-${result.indicator}`}>
      {formatZ(result.z)} · {formatPercentile(result.percentile)}
      {result.tone !== 'normal' && ` · ${result.label}`}
    </p>
  );
}

const SUMMARY_INDICATORS: readonly GrowthIndicator[] = ['WEIGHT_FOR_LENGTH_HEIGHT', 'BMI_FOR_AGE'];

/** Khung tóm tắt Z của chỉ số ghép (cân nặng/chiều dài, BMI) và cảnh báo số đo "không thể xảy ra" (chỉ nhắc kiểm tra lại, không chặn lưu). */
export function GrowthPreviewSummary({ evaluation }: { evaluation: GrowthEvaluation | null | undefined }) {
  if (!evaluation) return null;
  const combined = SUMMARY_INDICATORS.map((id) => evaluation.results[id]).filter((r): r is GrowthIndicatorResult => r !== undefined);
  const implausible = Object.values(evaluation.results).filter((r): r is GrowthIndicatorResult => r !== undefined && r.implausible);
  if (combined.length === 0 && implausible.length === 0) return null;
  return (
    <div className="mt-3 flex flex-col gap-1.5">
      {combined.length > 0 && (
        <dl className="grid grid-cols-1 gap-x-6 gap-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm sm:grid-cols-2">
          {combined.map((r) => (
            <div key={r.indicator} className="flex items-baseline justify-between gap-3">
              <dt className="whitespace-nowrap text-slate-600">{indicatorNames(r.indicator, r.band).name}</dt>
              <dd className={`whitespace-nowrap font-semibold tabular-nums ${Z_TEXT[r.tone]}`}>
                {formatZ(r.z)} · {r.label}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {implausible.length > 0 && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {implausible.map((r) => indicatorNames(r.indicator, r.band).name).join(', ')}: số đo lệch quá xa chuẩn WHO, nên đo lại hoặc kiểm tra đơn vị. Vẫn lưu được.
        </p>
      )}
    </div>
  );
}
