export type GrowthChartTone = 'normal' | 'warning' | 'danger';

export interface GrowthChartPoint {
  /** Định danh điểm — trả lại qua `onSelect` khi bấm điểm. */
  id: string;
  x: number;
  y: number;
  tone: GrowthChartTone;
  /** Chữ hiện cạnh điểm (đã định dạng đúng số lẻ). */
  label: string;
  /** Chữ hiện khi rê chuột và được screen reader đọc. */
  description: string;
}

export interface GrowthChartTick {
  value: number;
  label: string;
  subLabel?: string;
}

/** Một điểm của đường tham chiếu: `values` theo thứ tự −3, −2, 0, +2, +3 SD. */
export interface GrowthChartCurvePoint {
  x: number;
  values: readonly number[];
}

const LEVEL_LABELS = ['−3', '−2', '0', '+2', '+3'] as const;
const IDX = { m3: 0, m2: 1, zero: 2, p2: 3, p3: 4 } as const;

const SIZES = {
  normal: { width: 760, height: 340, left: 52, right: 40, top: 18, bottom: 54, font: 11, valueFont: 12, radius: 5.5 },
  compact: { width: 520, height: 280, left: 44, right: 34, top: 14, bottom: 46, font: 10, valueFont: 10, radius: 4 },
} as const;

const TONE_FILL: Record<GrowthChartTone, string> = { normal: 'fill-brand-teal', warning: 'fill-amber-500', danger: 'fill-rose-600' };
const TONE_TEXT: Record<GrowthChartTone, string> = { normal: 'fill-slate-800', warning: 'fill-amber-600', danger: 'fill-rose-600' };
const MAX_VALUE_LABELS = 12;

function niceTicks(min: number, max: number, target = 6): number[] {
  const span = max - min || 1;
  const rough = span / target;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? 10 * magnitude;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-6; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return ticks;
}

function formatTick(value: number, step: number): string {
  return value.toFixed(step < 1 ? 1 : 0).replace('.', ',');
}

/**
 * Biểu đồ tăng trưởng WHO cho MỘT chỉ số — vẽ tay bằng SVG như `TrendChart`, KHÔNG thêm thư viện chart. Nhận mọi thứ qua props (đường tham chiếu −3…+3 SD, các điểm đo, trục ngang), không biết gì
 * về cân nặng hay chiều dài nên dùng lại được cho bản in và hộp thoại ở màn khám. Dải xanh là −2…+2 SD, đường giữa là trung vị, nét đứt xanh là ±2 SD, nét đứt hồng là ±3 SD. Điểm bấm được khi
 * truyền `onSelect` (có cả Enter/Space). `curve` rỗng/null thì chỉ vẽ các điểm (đang tải đường tham chiếu).
 */
export function GrowthChart({
  curve,
  points,
  xMin,
  xMax,
  ticks,
  xLabel,
  ariaLabel,
  size = 'normal',
  onSelect,
}: {
  curve: readonly GrowthChartCurvePoint[] | null;
  points: readonly GrowthChartPoint[];
  xMin: number;
  xMax: number;
  ticks: readonly GrowthChartTick[];
  xLabel: string;
  ariaLabel: string;
  size?: keyof typeof SIZES;
  onSelect?: (id: string) => void;
}) {
  const s = SIZES[size];
  const plotWidth = s.width - s.left - s.right;
  const plotHeight = s.height - s.top - s.bottom;
  const visibleCurve = (curve ?? []).filter((c) => c.x >= xMin - 1e-9 && c.x <= xMax + 1e-9 && c.values.length === LEVEL_LABELS.length);
  const visiblePoints = points.filter((p) => p.x >= xMin && p.x <= xMax);

  const ys: number[] = [...visiblePoints.map((p) => p.y), ...visibleCurve.flatMap((c) => [c.values[IDX.m3]!, c.values[IDX.p3]!])];
  let yMin = ys.length > 0 ? Math.min(...ys) : 0;
  let yMax = ys.length > 0 ? Math.max(...ys) : 1;
  const pad = (yMax - yMin) * 0.04 || 1;
  yMin -= pad;
  yMax += pad;
  const yTicks = niceTicks(yMin, yMax);
  const yStep = yTicks.length > 1 ? yTicks[1]! - yTicks[0]! : 1;

  const x = (value: number) => s.left + (plotWidth * (value - xMin)) / (xMax - xMin || 1);
  const y = (value: number) => s.top + plotHeight * (1 - (value - yMin) / (yMax - yMin));
  const line = (level: number) => visibleCurve.map((c, i) => `${i === 0 ? 'M' : 'L'}${x(c.x).toFixed(1)},${y(c.values[level]!).toFixed(1)}`).join(' ');
  const band =
    visibleCurve.length > 1
      ? `${line(IDX.p2)} ${[...visibleCurve]
          .reverse()
          .map((c) => `L${x(c.x).toFixed(1)},${y(c.values[IDX.m2]!).toFixed(1)}`)
          .join(' ')} Z`
      : '';

  const sorted = [...visiblePoints].sort((a, b) => a.x - b.x);
  const valueStep = Math.max(1, Math.ceil(sorted.length / MAX_VALUE_LABELS));
  const lastCurve = visibleCurve[visibleCurve.length - 1];

  return (
    <svg viewBox={`0 0 ${s.width} ${s.height}`} role="img" aria-label={ariaLabel} className="block h-auto w-full">
      {yTicks.map((tick) => (
        <g key={tick}>
          <line x1={s.left} x2={s.width - s.right} y1={y(tick)} y2={y(tick)} className="stroke-slate-200" strokeWidth={1} />
          <text x={s.left - 7} y={y(tick) + 4} textAnchor="end" fontSize={s.font} className="fill-slate-500">
            {formatTick(tick, yStep)}
          </text>
        </g>
      ))}
      {ticks.map((tick) => (
        <g key={tick.value}>
          <line x1={x(tick.value)} x2={x(tick.value)} y1={s.top} y2={s.top + plotHeight} className="stroke-slate-100" strokeWidth={1} />
          <text x={x(tick.value)} y={s.height - s.bottom + 16} textAnchor="middle" fontSize={s.font} className="fill-slate-500">
            {tick.label}
          </text>
          {tick.subLabel && (
            <text x={x(tick.value)} y={s.height - s.bottom + 28} textAnchor="middle" fontSize={s.font - 1} className="fill-slate-500">
              {tick.subLabel}
            </text>
          )}
        </g>
      ))}
      <text x={s.left + plotWidth / 2} y={s.height - 6} textAnchor="middle" fontSize={s.font} className="fill-slate-500">
        {xLabel}
      </text>

      {visibleCurve.length > 1 && (
        <>
          <path d={band} className="fill-emerald-500/15" />
          <path d={line(IDX.p3)} fill="none" className="stroke-rose-500" strokeWidth={1.25} strokeDasharray="5 3" />
          <path d={line(IDX.m3)} fill="none" className="stroke-rose-500" strokeWidth={1.25} strokeDasharray="5 3" />
          <path d={line(IDX.p2)} fill="none" className="stroke-emerald-500" strokeWidth={1.25} strokeDasharray="5 3" />
          <path d={line(IDX.m2)} fill="none" className="stroke-emerald-500" strokeWidth={1.25} strokeDasharray="5 3" />
          <path d={line(IDX.zero)} fill="none" className="stroke-brand-teal" strokeWidth={1.75} />
          {lastCurve &&
            LEVEL_LABELS.map((label, level) => (
              <text key={label} x={x(lastCurve.x) + 5} y={y(lastCurve.values[level]!) + 4} fontSize={s.font} className={`font-semibold ${level === IDX.m3 || level === IDX.p3 ? 'fill-rose-600' : level === IDX.zero ? 'fill-brand-teal' : 'fill-emerald-600'}`}>
                {label}
              </text>
            ))}
        </>
      )}

      {sorted.length > 1 && <polyline fill="none" className="stroke-slate-400" strokeWidth={1.75} points={sorted.map((p) => `${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ')} />}
      {sorted.map((p, i) => (
        <g key={p.id}>
          <circle
            cx={x(p.x)}
            cy={y(p.y)}
            r={s.radius}
            strokeWidth={2}
            className={`stroke-white ${TONE_FILL[p.tone]} ${onSelect ? 'cursor-pointer' : ''}`}
            {...(onSelect
              ? {
                  role: 'button',
                  tabIndex: 0,
                  'aria-label': p.description,
                  onClick: () => onSelect(p.id),
                  onKeyDown: (e: React.KeyboardEvent) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect(p.id);
                    }
                  },
                }
              : {})}
          >
            <title>{p.description}</title>
          </circle>
          {(i % valueStep === 0 || i === sorted.length - 1) && (
            <text x={x(p.x)} y={y(p.y) - 10} textAnchor="middle" fontSize={s.valueFont} className={`font-semibold ${TONE_TEXT[p.tone]}`}>
              {p.label}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
