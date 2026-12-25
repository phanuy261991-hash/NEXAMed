export interface ChartLegendItem {
  label: string;
  color: string;
  /** Ký hiệu: ô vuông (cột), đường liền hoặc nét đứt. */
  mark: 'square' | 'line' | 'dashed';
}

/** Chú giải đặt trên biểu đồ nhiều chuỗi. */
export function ChartLegend({ items }: { items: readonly ChartLegendItem[] }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-slate-700">
      {items.map((item) => (
        <span key={item.label} className="inline-flex items-center gap-2">
          <svg width={item.mark === 'square' ? 12 : 20} height={12} aria-hidden="true">
            {item.mark === 'square' ? <rect width={12} height={10} y={1} rx={2} fill={item.color} /> : <line x1={0} y1={6} x2={20} y2={6} stroke={item.color} strokeWidth={2.5} strokeDasharray={item.mark === 'dashed' ? '5 4' : undefined} />}
          </svg>
          {item.label}
        </span>
      ))}
    </div>
  );
}
