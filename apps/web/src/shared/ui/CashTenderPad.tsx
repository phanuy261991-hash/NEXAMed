import { formatVndPlain } from '../format/currency';
import { DENOMINATIONS } from './DenominationCounter';

/** Ba hàng theo cỡ tờ tiền: tờ lớn hay dùng thì cao và nổi, tờ nhỏ thấp và chìm. */
const ROW_CLASS = [
  'min-h-[54px] border-transparent bg-brand-teal-tint text-base font-semibold text-brand-teal-active',
  'min-h-[46px] border-slate-300 bg-white text-[15px] font-medium text-slate-900',
  'min-h-11 border-transparent bg-slate-100 text-sm font-medium text-slate-600',
];
const PICKED_CLASS = 'border-transparent bg-brand-teal/30 font-semibold text-brand-teal-active';
const KEY_CLASS =
  'relative rounded-lg border tabular-nums transition-[background-color,filter] hover:brightness-95 active:bg-brand-teal active:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50';

/** Số tờ đã bấm của từng mệnh giá. */
export type NoteCounts = Partial<Record<number, number>>;

/**
 * Lưới 9 mệnh giá cho ô tiền mặt khách đưa (docs/DECISIONS.md #346): mỗi lần bấm là thêm một tờ, ô đã bấm đổi màu và hiện số tờ.
 * Component thuần: nơi dùng giữ tổng tiền và `counts`; tự gõ số, "Vừa đủ" hoặc "Xoá" thì đặt `counts` về rỗng.
 */
export function CashTenderPad({ counts, onAdd }: { counts: NoteCounts; onAdd: (denomination: number) => void }) {
  return (
    <div role="group" aria-label="Mệnh giá tiền khách đưa" className="grid grid-cols-3 gap-2">
      {DENOMINATIONS.map((denom, i) => {
        const count = counts[denom] ?? 0;
        const row = ROW_CLASS[Math.floor(i / 3)]!;
        return (
          <button
            key={denom}
            type="button"
            onClick={() => onAdd(denom)}
            aria-label={`Cộng ${formatVndPlain(denom)} đồng${count > 0 ? `, đã bấm ${count} tờ` : ''}`}
            className={`${KEY_CLASS} ${count > 0 ? `${row.split(' ')[0]} text-[15px] ${PICKED_CLASS}` : row}`}
          >
            {formatVndPlain(denom)}
            {count > 0 && <span className="absolute right-2 top-0.5 text-xs font-semibold">×{count}</span>}
          </button>
        );
      })}
    </div>
  );
}
