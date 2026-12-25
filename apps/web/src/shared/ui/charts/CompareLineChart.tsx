import { useElementWidth } from '../../hooks/useElementWidth';
import { ChartLegend } from './ChartLegend';
import { niceScale } from './chart-scale';

const DEFAULT_WIDTH = 1000;
/** Hẹp hơn mức này nhãn tháng chồng lên nhau: giữ bề ngang và cho cuộn. */
const MIN_WIDTH = 720;
const HEIGHT = 262;
const MARGIN = { left: 46, right: 100, top: 14, bottom: 40 };
const PREVIOUS_COLOR = '#64748b';

export interface CompareSeries {
  name: string;
  /** Tên ngắn ở cuối đường ("2026"). */
  shortName: string;
  values: readonly number[];
}

/**
 * Biểu đồ đường so HAI chuỗi cùng trục (ví dụ lượt khám năm nay và năm trước): chuỗi hiện tại nét liền có chấm và số ở đỉnh, chuỗi so sánh nét đứt; giá trị cuối ghi ở cuối đường; rê chuột vào
 * một cột tháng hiện đủ số. `previous = null` thì vẽ một đường. Vẽ tay bằng SVG, nhận dữ liệu qua props.
 */
export function CompareLineChart({ labels, current, previous, unit, ariaLabel, color = '#2563eb' }: { labels: readonly string[]; current: CompareSeries; previous: CompareSeries | null; unit: string; ariaLabel: string; color?: string }) {
  const [containerRef, measured] = useElementWidth<HTMLDivElement>(DEFAULT_WIDTH);
  const width = Math.max(MIN_WIDTH, measured);
  if (labels.length < 2) return null;
  const scale = niceScale(Math.max(...current.values, ...(previous?.values ?? [])), 4, 1.05);
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const baseY = MARGIN.top + plotHeight;
  const x = (i: number) => MARGIN.left + (plotWidth * i) / (labels.length - 1);
  const y = (v: number) => MARGIN.top + plotHeight * (1 - v / scale.max);
  const line = (values: readonly number[]) => values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const last = labels.length - 1;
  const peak = current.values.reduce((best, v, i) => (v > current.values[best]! ? i : best), 0);

  // Nhãn cuối hai đường: giữ cách nhau ít nhất 20px, chuỗi nào cao hơn ghi ở trên, không tràn khỏi vùng vẽ.
  const endCurrent = y(current.values[last]!);
  const endPrevious = previous ? y(previous.values[last]!) : endCurrent;
  const middle = Math.min(baseY - 10, Math.max(MARGIN.top + 10, (endCurrent + endPrevious) / 2));
  const spread = Math.max(20, Math.abs(endCurrent - endPrevious)) / 2;
  const currentAbove = endCurrent <= endPrevious;
  const labelY = (above: boolean) => (previous ? middle + (above ? -spread : spread) : endCurrent) + 4;

  return (
    <div ref={containerRef} className="overflow-x-auto">
      <ChartLegend items={[{ label: current.name, color, mark: 'line' }, ...(previous ? [{ label: previous.name, color: PREVIOUS_COLOR, mark: 'dashed' as const }] : [])]} />
      <svg width={width} height={HEIGHT} role="img" aria-label={ariaLabel} className="mt-2 block">
        {scale.ticks.map((tick) => (
          <g key={tick}>
            <line x1={MARGIN.left} y1={y(tick)} x2={width - MARGIN.right} y2={y(tick)} stroke={tick === 0 ? '#cbd5e1' : '#f1f5f9'} strokeWidth={1} />
            <text x={MARGIN.left - 11} y={y(tick) + 4} textAnchor="end" fontSize={13} fill="#475569">
              {tick.toLocaleString('vi-VN')}
            </text>
          </g>
        ))}
        {previous && <path d={line(previous.values)} fill="none" stroke={PREVIOUS_COLOR} strokeWidth={2} strokeDasharray="6 5" strokeLinejoin="round" />}
        <path d={line(current.values)} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        {current.values[peak]! > 0 && (
          <>
            <circle cx={x(peak)} cy={y(current.values[peak]!)} r={5.5} fill={color} stroke="#ffffff" strokeWidth={2} />
            {peak !== last && (
              <text x={x(peak) + 12} y={Math.max(12, y(current.values[peak]!) + 1)} fontSize={13.5} fontWeight={600} fill="#0f172a">
                {`${current.values[peak]!.toLocaleString('vi-VN')} ${unit}`}
              </text>
            )}
          </>
        )}
        <text x={x(last) + 12} y={labelY(currentAbove)} fontSize={13.5} fontWeight={600} fill="#0f172a">
          {`${current.shortName}: ${current.values[last]!.toLocaleString('vi-VN')}`}
        </text>
        {previous && (
          <text x={x(last) + 12} y={labelY(!currentAbove)} fontSize={13.5} fill="#475569">
            {`${previous.shortName}: ${previous.values[last]!.toLocaleString('vi-VN')}`}
          </text>
        )}
        {labels.map((label, i) => (
          <g key={label}>
            <text x={x(i)} y={HEIGHT - 14} textAnchor="middle" fontSize={13} fill="#475569">
              {label}
            </text>
            <rect x={x(i) - plotWidth / last / 2} y={MARGIN.top} width={plotWidth / last} height={plotHeight} fill="transparent">
              <title>{`${label}\n${current.name}: ${current.values[i]!.toLocaleString('vi-VN')} ${unit}${previous ? `\n${previous.name}: ${previous.values[i]!.toLocaleString('vi-VN')} ${unit}` : ''}`}</title>
            </rect>
          </g>
        ))}
      </svg>
    </div>
  );
}
