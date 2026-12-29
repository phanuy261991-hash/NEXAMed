/** Một đường trên biểu đồ theo tuần thai. */
export interface WeekSeries {
  name: string;
  tone: 'blue' | 'teal';
  points: readonly { week: number; value: number; alert: boolean; description: string }[];
}

const WIDTH = 360;
const HEIGHT = 230;
const MARGIN = { left: 38, right: 14, top: 16, bottom: 30 };
const WEEK_MIN = 4;
const WEEK_MAX = 42;
const WEEK_TICKS = [4, 10, 16, 22, 28, 34, 40];
const STROKE = { blue: 'stroke-blue-600', teal: 'stroke-brand-teal' } as const;
const FILL = { blue: 'fill-blue-600', teal: 'fill-brand-teal' } as const;

/** Biểu đồ một đại lượng theo tuần thai (4 đến 42): dải xanh là khoảng khuyến nghị, nét đứt là ngưỡng, điểm bất thường màu đỏ. Vẽ tay bằng SVG, nhận mọi thứ qua props. */
export function WeekChart({
  ariaLabel,
  series,
  min,
  max,
  step,
  band,
  thresholds = [],
}: {
  ariaLabel: string;
  series: readonly WeekSeries[];
  min: number;
  max: number;
  step: number;
  band?: readonly { week: number; low: number; high: number }[];
  thresholds?: readonly number[];
}) {
  const plotWidth = WIDTH - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (week: number) => MARGIN.left + (plotWidth * (Math.min(Math.max(week, WEEK_MIN), WEEK_MAX) - WEEK_MIN)) / (WEEK_MAX - WEEK_MIN);
  const y = (value: number) => MARGIN.top + plotHeight * (1 - (value - min) / (max - min));
  const ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
  const bandPath = band && band.length > 1 ? [...band.map((b) => `${x(b.week)},${y(b.high)}`), ...[...band].reverse().map((b) => `${x(b.week)},${y(b.low)}`)].join(' ') : null;

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={ariaLabel} className="block h-auto w-full">
      {bandPath && <polygon points={bandPath} className="fill-blue-100" />}
      {ticks.map((t) => (
        <g key={t}>
          <line x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={y(t)} y2={y(t)} className="stroke-slate-200" />
          <text x={MARGIN.left - 6} y={y(t) + 4} textAnchor="end" fontSize={11.5} className="fill-slate-600">
            {String(t).replace('.', ',')}
          </text>
        </g>
      ))}
      {WEEK_TICKS.map((w) => (
        <text key={w} x={x(w)} y={HEIGHT - 10} textAnchor="middle" fontSize={11.5} className="fill-slate-600">
          {w}
        </text>
      ))}
      {thresholds.map((t) => (
        <line key={t} x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={y(t)} y2={y(t)} className="stroke-rose-600" strokeDasharray="5 4" />
      ))}
      {series.map((s) => {
        const last = s.points.at(-1);
        return (
          <g key={s.name}>
            <polyline fill="none" strokeWidth={2} className={STROKE[s.tone]} points={s.points.map((p) => `${x(p.week)},${y(p.value)}`).join(' ')} />
            {s.points.map((p, i) => (
              <circle key={i} cx={x(p.week)} cy={y(p.value)} r={4} strokeWidth={2} className={`stroke-white ${p.alert ? 'fill-rose-600' : FILL[s.tone]}`}>
                <title>{p.description}</title>
              </circle>
            ))}
            {last && (
              <text x={Math.max(x(last.week) - 4, MARGIN.left + 22)} y={y(last.value) - 9} textAnchor="end" fontSize={12.5} className="fill-slate-900 font-semibold">
                {String(last.value).replace('.', ',')}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
