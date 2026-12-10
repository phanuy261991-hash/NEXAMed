import type { GrowthBand, GrowthIndicator } from '@nexamed/shared';
import { indicatorNames } from './growth-model';

/** Chip chọn chỉ số của biểu đồ — nền xanh đặc khi chọn; tách rời từng chip để tự xuống dòng khi hẹp. */
export function GrowthIndicatorChips({ indicators, band, value, onChange }: { indicators: readonly GrowthIndicator[]; band: GrowthBand; value: GrowthIndicator; onChange: (next: GrowthIndicator) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chọn chỉ số">
      {indicators.map((indicator) => (
        <button
          key={indicator}
          type="button"
          aria-pressed={value === indicator}
          onClick={() => onChange(indicator)}
          className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${value === indicator ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 ring-1 ring-inset ring-slate-300 hover:bg-slate-50'}`}
        >
          {indicatorNames(indicator, band).name}
        </button>
      ))}
    </div>
  );
}
