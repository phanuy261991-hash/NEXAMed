import { useElementWidth } from '../../hooks/useElementWidth';
import { ChartLegend } from './ChartLegend';
import { niceScale } from './chart-scale';

const DEFAULT_WIDTH = 1000;
/** Hẹp hơn mức này nhãn tháng chồng lên nhau: giữ bề ngang và cho cuộn. */
const MIN_WIDTH = 720;
const HEIGHT = 262;
const MARGIN = { left: 46, right: 12, top: 22, bottom: 40 };

export interface StackedPercentItem {
  label: string;
  /** Phần trăm của phần dưới và phần trên; `null` = chưa có số liệu, ghi `emptyLines` thay cột. */
  percents: readonly [number, number] | null;
  /** Chữ trên đỉnh cột (đã định dạng). */
  totalLabel: string;
  /** Tối đa hai dòng ghi chỗ cột trống. */
  emptyLines: readonly string[];
  /** Nội dung hiện khi rê chuột vào cột. */
  tooltip: string;
}

/** Biểu đồ cột chồng HAI phần theo phần trăm (ví dụ tự quay lại / theo hẹn từng tháng): khe trắng 2px giữa hai phần, tổng ghi trên đỉnh. Vẽ tay bằng SVG, nhận dữ liệu qua props. */
export function StackedPercentChart({ items, series, ariaLabel }: { items: readonly StackedPercentItem[]; series: readonly [{ name: string; color: string }, { name: string; color: string }]; ariaLabel: string }) {
  const [containerRef, measured] = useElementWidth<HTMLDivElement>(DEFAULT_WIDTH);
  const width = Math.max(MIN_WIDTH, measured);
  if (items.length === 0) return null;
  const highest = Math.max(0, ...items.map((i) => (i.percents ? i.percents[0] + i.percents[1] : 0)));
  const scale = highest > 80 ? { max: 100, ticks: [0, 25, 50, 75, 100] } : highest > 0 ? niceScale(highest, 4, 1.1) : { max: 100, ticks: [0, 25, 50, 75, 100] };
  const plotWidth = width - MARGIN.left - MARGIN.right;
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const baseY = MARGIN.top + plotHeight;
  const slot = plotWidth / items.length;
  const barWidth = Math.min(46, slot * 0.6);
  const y = (v: number) => baseY - (plotHeight * v) / scale.max;
  const roundedTop = (left: number, top: number, bottom: number) => {
    const r = Math.min(4, (bottom - top) / 2);
    return `M${left},${bottom} V${top + r} Q${left},${top} ${left + r},${top} H${left + barWidth - r} Q${left + barWidth},${top} ${left + barWidth},${top + r} V${bottom} Z`;
  };

  return (
    <div ref={containerRef} className="overflow-x-auto">
      <ChartLegend items={series.map((s) => ({ label: s.name, color: s.color, mark: 'square' }))} />
      <svg width={width} height={HEIGHT} role="img" aria-label={ariaLabel} className="mt-2 block">
        {scale.ticks.map((tick) => (
          <g key={tick}>
            <line x1={MARGIN.left} y1={y(tick)} x2={width - MARGIN.right} y2={y(tick)} stroke={tick === 0 ? '#cbd5e1' : '#f1f5f9'} strokeWidth={1} />
            <text x={MARGIN.left - 11} y={y(tick) + 4} textAnchor="end" fontSize={13} fill="#475569">
              {`${tick.toLocaleString('vi-VN')}%`}
            </text>
          </g>
        ))}
        {items.map((item, i) => {
          const cx = MARGIN.left + slot * (i + 0.5);
          const left = cx - barWidth / 2;
          const [bottom, upper] = item.percents ?? [0, 0];
          const joint = y(bottom);
          const top = y(bottom + upper);
          // Khe 2px chỉ khi cả hai phần đều có; phần nằm trên cùng mới bo góc.
          const gap = bottom > 0 && upper > 0 ? 2 : 0;
          return (
            <g key={item.label}>
              <title>{item.tooltip}</title>
              <rect x={cx - slot / 2} y={MARGIN.top} width={slot} height={plotHeight} fill="transparent" />
              {bottom > 0 && <path d={upper > 0 ? `M${left},${baseY} V${joint} H${left + barWidth} V${baseY} Z` : roundedTop(left, joint, baseY)} fill={series[0].color} />}
              {upper > 0 && <path d={roundedTop(left, top, Math.max(top, joint - gap))} fill={series[1].color} />}
              {item.percents ? (
                <text x={cx} y={top - 7} textAnchor="middle" fontSize={13} fontWeight={600} fill="#0f172a">
                  {item.totalLabel}
                </text>
              ) : (
                item.emptyLines.map((text, k) => (
                  <text key={k} x={cx} y={baseY - 8 - (item.emptyLines.length - 1 - k) * 17} textAnchor="middle" fontSize={12.5} fill="#64748b">
                    {text}
                  </text>
                ))
              )}
              <text x={cx} y={HEIGHT - 14} textAnchor="middle" fontSize={13} fill="#475569">
                {item.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
