import { BIOMETRY_LABELS, WHO_FIRST_WEEK, WHO_LAST_WEEK, WHO_SOURCE } from './ultrasound-model';
import { axisText, spreadLabels, type GrowthChart, type GrowthSeries } from './growth-chart-model';

const WIDTH = 380;
const HEIGHT = 266;
const MARGIN = { left: 44, right: 34, top: 12, bottom: 28 };
const WEEK_TICKS = [14, 18, 22, 26, 30, 34, 38];
const STROKE = { blue: 'stroke-blue-600', teal: 'stroke-teal-700', violet: 'stroke-violet-600', amber: 'stroke-amber-600' } as const;
const FILL = { blue: 'fill-blue-600', teal: 'fill-teal-700', violet: 'fill-violet-600', amber: 'fill-amber-600' } as const;
const LEGEND = { blue: 'bg-blue-600', teal: 'bg-teal-700', violet: 'bg-violet-600', amber: 'bg-amber-600' } as const;

/** Một đại lượng trên 5 đường chuẩn WHO, tuần 14 đến 40. Vẽ tay bằng SVG, nhận mọi thứ qua props. */
function ChartSvg({ chart }: { chart: GrowthChart }) {
  const { key, max, step, curves, series } = chart;
  const plotWidth = WIDTH - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (week: number) => MARGIN.left + (plotWidth * (week - WHO_FIRST_WEEK)) / (WHO_LAST_WEEK - WHO_FIRST_WEEK);
  const y = (value: number) => MARGIN.top + plotHeight * (1 - Math.min(value, max) / max);
  const ticks = Array.from({ length: max / step + 1 }, (_, i) => i * step);
  const labels = [...curves].reverse();
  const labelY = spreadLabels(labels.map((c) => y(c.values.at(-1)!)), 11);

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`${BIOMETRY_LABELS[key]} theo tuần thai`} className="block h-auto w-full">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={MARGIN.left} x2={WIDTH - MARGIN.right} y1={y(t)} y2={y(t)} className="stroke-slate-200" />
          <text x={MARGIN.left - 6} y={y(t) + 4} textAnchor="end" fontSize={11.5} className="fill-slate-600">
            {axisText(t)}
          </text>
        </g>
      ))}
      {WEEK_TICKS.map((w) => (
        <text key={w} x={x(w)} y={HEIGHT - 8} textAnchor="middle" fontSize={11.5} className="fill-slate-600">
          {w}
        </text>
      ))}
      {curves.map((c) => (
        <polyline
          key={c.percentile}
          fill="none"
          points={c.values.map((v, i) => `${x(WHO_FIRST_WEEK + i)},${y(v)}`).join(' ')}
          className={c.percentile === 50 ? 'stroke-slate-600' : 'stroke-slate-400'}
          strokeWidth={c.percentile === 50 ? 1.75 : 1}
          strokeDasharray={c.percentile === 5 || c.percentile === 95 ? '4 3' : undefined}
        />
      ))}
      {labels.map((c, i) => (
        <text key={c.percentile} x={WIDTH - MARGIN.right + 4} y={labelY[i]! + 4} fontSize={11} className="fill-slate-600">
          {c.percentile}
        </text>
      ))}
      {series.map((s) => (
        <polyline key={s.name ?? ''} fill="none" strokeWidth={2} className={STROKE[s.tone]} points={s.points.map((p) => `${x(p.week)},${y(p.value)}`).join(' ')} />
      ))}
      {series.flatMap((s) =>
        s.points.map((p, i) => (
          <circle key={`${s.name ?? ''}-${i}`} cx={x(p.week)} cy={y(p.value)} r={4.5} strokeWidth={2} className={`stroke-white ${p.alert ? 'fill-rose-600' : FILL[s.tone]}`}>
            <title>{p.description}</title>
          </circle>
        )),
      )}
    </svg>
  );
}

export function GrowthChartCard({ chart }: { chart: GrowthChart }) {
  return (
    <section className="break-inside-avoid rounded-lg border border-slate-200 p-3.5">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-900">{BIOMETRY_LABELS[chart.key]}</h3>
        {chart.latest && <span className={`text-sm font-semibold tabular-nums ${chart.latest.alert ? 'text-rose-700' : 'text-slate-900'}`}>{chart.latest.text}</span>}
      </div>
      <ChartSvg chart={chart} />
    </section>
  );
}

/** Chú giải màu từng thai; một thai thì không cần. */
export function GrowthLegend({ series }: { series: readonly GrowthSeries[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-900">
      {series.map((s) => (
        <li key={s.name ?? ''} className="flex items-center gap-2">
          <span className={`h-[3px] w-5 rounded-full ${LEGEND[s.tone]}`} aria-hidden="true" />
          {s.name}
        </li>
      ))}
    </ul>
  );
}

export const GrowthSource = () => <p className="text-[13px] text-slate-600">{WHO_SOURCE} Trục ngang: tuần thai.</p>;
