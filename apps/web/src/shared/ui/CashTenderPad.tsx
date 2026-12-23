import { formatVndPlain } from '../format/currency';
import { DENOMINATIONS } from './DenominationCounter';

/** Dải màu mảnh bên trái phím, gợi màu tờ tiền thật để thu ngân nhận ra nhanh. */
const NOTE_COLOR: Record<number, string> = {
  500_000: 'bg-cyan-600',
  200_000: 'bg-rose-400',
  100_000: 'bg-emerald-600',
  50_000: 'bg-pink-400',
  20_000: 'bg-blue-500',
  10_000: 'bg-amber-500',
  5_000: 'bg-indigo-400',
  2_000: 'bg-stone-400',
  1_000: 'bg-violet-300',
};

const KEY_CLASS =
  'relative flex min-h-11 items-center justify-center overflow-hidden rounded-md border bg-white text-sm font-medium tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50';

/**
 * Bàn phím mệnh giá cho ô tiền mặt khách đưa (docs/DECISIONS.md #346, thay dãy pill cũ): lưới 4 cột đều nhau gồm "Vừa đủ", đủ 9 mệnh giá và "Xoá".
 * Bấm mệnh giá là CỘNG DỒN vào `value` (khách đưa 2 tờ 200.000 thì bấm 2 lần). Component thuần, dùng chung `DENOMINATIONS` với `DenominationCounter`.
 */
export function CashTenderPad({ value, exactAmount, onChange }: { value: number; exactAmount: number; onChange: (next: number | undefined) => void }) {
  return (
    <div role="group" aria-label="Mệnh giá tiền khách đưa" className="grid grid-cols-4 gap-1.5">
      <button type="button" onClick={() => onChange(exactAmount)} className={`${KEY_CLASS} col-span-2 border-brand-teal text-brand-teal hover:bg-brand-teal-tint`}>
        Vừa đủ
      </button>
      {DENOMINATIONS.map((denom) => (
        <button
          key={denom}
          type="button"
          onClick={() => onChange(value + denom)}
          aria-label={`Cộng ${formatVndPlain(denom)} đồng`}
          className={`${KEY_CLASS} border-slate-300 pl-1 text-slate-900 hover:border-blue-400 hover:bg-slate-50 active:bg-slate-100`}
        >
          <span className={`absolute inset-y-0 left-0 w-1 ${NOTE_COLOR[denom] ?? 'bg-slate-300'}`} aria-hidden="true" />
          {formatVndPlain(denom)}
        </button>
      ))}
      <button type="button" onClick={() => onChange(undefined)} disabled={value === 0} className={`${KEY_CLASS} border-slate-300 text-rose-700 hover:border-rose-300 hover:bg-rose-50 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:border-slate-300 disabled:hover:bg-white`}>
        Xoá
      </button>
    </div>
  );
}
