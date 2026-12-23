import { useState, type FormEvent } from 'react';
import { Bank, CreditCard, Money, Printer, Wallet, type Icon } from '@phosphor-icons/react';
import type { PaymentMethod, ReferenceCatalogItem } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { CashTenderPad } from '../../shared/ui/CashTenderPad';
import { MoneyInput } from '../../shared/ui/MoneyInput';
import { formatVnd } from '../../shared/format/currency';
import { topUpSuggestions, type CollectPlan, type InvoiceSum } from './invoice-payment';

/** Icon riêng cho 3 mã seed sẵn; mã phòng khám tự thêm dùng icon thẻ. */
const METHOD_ICON: Record<string, Icon> = { CASH: Money, BANK_TRANSFER: Bank, WALLET: Wallet };

const CHIP_BASE = 'flex min-h-12 min-w-[110px] flex-1 items-center justify-center gap-2 rounded-md border-2 px-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50';
const chipClass = (on: boolean) => `${CHIP_BASE} ${on ? 'border-brand-teal bg-brand-teal text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:bg-brand-teal-tint'}`;
const RADIO_ROW_CLASS = 'flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-slate-900';

export type PaymentMethodOption = Pick<ReferenceCatalogItem, 'code' | 'name'>;

/** Tạm tính, chiết khấu và số cần thu của các phiếu đang chọn. */
function DueSummary({ sum }: { sum: InvoiceSum }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex justify-between text-slate-600">
        <span>{sum.count > 1 ? `Tạm tính ${sum.count} phiếu` : 'Tạm tính'}</span>
        <span className="tabular-nums">{formatVnd(sum.gross)}</span>
      </div>
      {sum.discount > 0 && (
        <div className="flex justify-between text-emerald-700">
          <span>Chiết khấu</span>
          <span className="tabular-nums">-{formatVnd(sum.discount)}</span>
        </div>
      )}
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-base font-semibold text-slate-900">Cần thu</span>
        <span className="whitespace-nowrap text-[34px] font-semibold leading-tight tabular-nums text-slate-900" aria-live="polite">
          {formatVnd(sum.due)}
        </span>
      </div>
    </div>
  );
}

/**
 * Khung thu tiền bên phải màn thanh toán (docs/DECISIONS.md #346, mockup phương án A): số cần thu, phương thức, tiền khách đưa/ví, rồi MỘT nút thu lớn. Bọc `<form>` nên Enter là thu.
 * Chỉ giữ dữ liệu đang nhập; việc gọi máy chủ, cổng ca thu ngân và bản in do trang cha lo (`onCollect`/`onSaveDraft`).
 */
export function InvoicePaymentForm({
  sum,
  selectionKey,
  methods,
  walletBalance,
  mixedEnabled,
  canTopUp,
  initialMethod,
  initialCash,
  pending,
  savingDraft,
  draftSaved,
  error,
  onCollect,
  onSaveDraft,
}: {
  sum: InvoiceSum;
  /** Đổi khi chọn/bỏ phiếu — số tiền khách đưa nhập cho tổng cũ không còn đúng nên xoá. */
  selectionKey: string;
  methods: PaymentMethodOption[];
  /** `null` = bệnh nhân không có ví đang hoạt động. */
  walletBalance: number | null;
  mixedEnabled: boolean;
  canTopUp: boolean;
  initialMethod: PaymentMethod | null;
  initialCash: number | null;
  pending: boolean;
  savingDraft: boolean;
  draftSaved: boolean;
  error: string | null;
  onCollect: (plan: CollectPlan) => void;
  onSaveDraft: (method: PaymentMethod, cashReceived: number | null) => void;
}) {
  const [pickedMethod, setMethod] = useState<PaymentMethod>(initialMethod ?? 'CASH');
  const [cash, setCash] = useState<number | undefined>(initialCash ?? undefined);
  const [shortChoice, setShortChoice] = useState<'TOP_UP' | 'MIXED'>('TOP_UP');
  const [topUp, setTopUp] = useState<number | undefined>(undefined);
  const [remainder, setRemainder] = useState<PaymentMethod | null>(null);

  const [seenSelection, setSeenSelection] = useState(selectionKey);
  if (seenSelection !== selectionKey) {
    setSeenSelection(selectionKey);
    setCash(undefined);
    setTopUp(undefined);
  }

  const hasWallet = walletBalance !== null;
  const balance = walletBalance ?? 0;
  const method = pickedMethod === 'WALLET' && !hasWallet ? 'CASH' : pickedMethod;
  const change = cash !== undefined ? cash - sum.due : null;

  const shortfall = method === 'WALLET' ? Math.max(0, sum.due - balance) : 0;
  const shortMode = shortChoice === 'TOP_UP' && canTopUp ? 'TOP_UP' : mixedEnabled ? 'MIXED' : canTopUp ? 'TOP_UP' : null;
  const suggestions = topUpSuggestions(shortfall);
  const topUpAmount = topUp ?? shortfall;
  const remainderMethod = remainder ?? methods[0]?.code ?? null;

  let plan: CollectPlan | null;
  if (sum.count === 0) plan = null;
  else if (method !== 'WALLET') plan = method === 'CASH' && change !== null && change < 0 ? null : { kind: 'METHOD', method, cashReceived: method === 'CASH' ? (cash ?? null) : null };
  else if (shortfall === 0) plan = { kind: 'WALLET', remainderMethod: null };
  else if (shortMode === 'TOP_UP') plan = topUpAmount >= shortfall ? { kind: 'TOP_UP', amount: topUpAmount } : null;
  else plan = shortMode === 'MIXED' && remainderMethod ? { kind: 'WALLET', remainderMethod } : null;

  const submitLabel =
    sum.count === 0 ? 'Chọn phiếu cần thu' : shortfall > 0 && shortMode === 'TOP_UP' ? `Nạp ${formatVnd(topUpAmount)} và thu` : `Thu ${formatVnd(sum.due)} và in`;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (plan && !pending && !savingDraft) onCollect(plan);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <DueSummary sum={sum} />

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-slate-800">Phương thức</legend>
        <div className="flex flex-wrap gap-2">
          {[...methods, ...(hasWallet ? [{ code: 'WALLET', name: 'Ví tạm ứng' }] : [])].map((m) => {
            const MethodIcon = METHOD_ICON[m.code] ?? CreditCard;
            return (
              <button key={m.code} type="button" aria-pressed={method === m.code} onClick={() => setMethod(m.code)} className={chipClass(method === m.code)}>
                <MethodIcon size={18} className="flex-none" aria-hidden="true" />
                {m.name}
              </button>
            );
          })}
        </div>
      </fieldset>

      {method === 'CASH' && (
        <>
          <div className="flex flex-col gap-2">
            <label htmlFor="invoice-cash-received" className="text-sm font-semibold text-slate-800">
              Tiền khách đưa
            </label>
            <MoneyInput
              id="invoice-cash-received"
              value={cash}
              onChange={setCash}
              placeholder={sum.due.toLocaleString('vi-VN')}
              className="h-13 w-full rounded-md border-2 border-slate-300 px-3.5 text-right text-2xl font-normal tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            <CashTenderPad value={cash ?? 0} exactAmount={sum.due} onChange={setCash} />
          </div>
          <div className="flex items-baseline justify-between border-t border-slate-200 pt-3" aria-live="polite">
            <span className="text-sm font-semibold text-slate-800">{change !== null && change < 0 ? 'Còn thiếu' : 'Trả lại'}</span>
            <span className={`text-[26px] font-semibold leading-tight tabular-nums ${change !== null && change < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{formatVnd(Math.abs(change ?? 0))}</span>
          </div>
        </>
      )}

      {method === 'BANK_TRANSFER' && <p className="text-sm text-slate-600">Kiểm tra tiền đã vào tài khoản rồi bấm nút thu bên dưới.</p>}

      {method === 'WALLET' && shortfall === 0 && (
        <div className="flex items-baseline justify-between border-t border-slate-200 pt-3">
          <span className="text-sm font-semibold text-slate-800">Ví còn lại sau khi thu</span>
          <span className="text-xl font-semibold tabular-nums text-slate-900">{formatVnd(balance - sum.due)}</span>
        </div>
      )}

      {method === 'WALLET' && shortfall > 0 && (
        <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
          <div className="flex justify-between text-sm font-semibold text-amber-800">
            <span>Ví còn thiếu</span>
            <span className="tabular-nums">{formatVnd(shortfall)}</span>
          </div>
          {canTopUp && (
            <>
              <label className={RADIO_ROW_CLASS}>
                <input type="radio" name="wallet-short" checked={shortMode === 'TOP_UP'} onChange={() => setShortChoice('TOP_UP')} className="size-4.5 accent-blue-600" />
                Nạp thêm rồi thu
              </label>
              {shortMode === 'TOP_UP' && (
                <div className="grid grid-cols-2 gap-2 pl-7">
                  {suggestions.map((amount) => (
                    <button key={amount} type="button" aria-pressed={topUpAmount === amount} onClick={() => setTopUp(amount)} className={`${chipClass(topUpAmount === amount)} min-w-0 tabular-nums`}>
                      {formatVnd(amount)}
                    </button>
                  ))}
                  <MoneyInput
                    id="invoice-custom-topup"
                    ariaLabel="Nhập số nạp khác"
                    placeholder="Số khác"
                    value={topUp !== undefined && !suggestions.includes(topUp) ? topUp : undefined}
                    onChange={setTopUp}
                    className="col-span-2 h-11 w-full rounded-md border border-slate-300 bg-white px-2.5 text-right text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  {topUpAmount < shortfall && <p className="col-span-2 text-[13px] text-rose-700">Nạp ít nhất {formatVnd(shortfall)}.</p>}
                </div>
              )}
            </>
          )}
          {mixedEnabled && (
            <>
              <label className={RADIO_ROW_CLASS}>
                <input type="radio" name="wallet-short" checked={shortMode === 'MIXED'} onChange={() => setShortChoice('MIXED')} className="size-4.5 accent-blue-600" />
                Trừ hết ví, thu phần còn thiếu
              </label>
              {shortMode === 'MIXED' && (
                <div className="flex flex-wrap gap-2 pl-7">
                  {methods.map((m) => (
                    <button key={m.code} type="button" aria-pressed={remainderMethod === m.code} onClick={() => setRemainder(m.code)} className={chipClass(remainderMethod === m.code)}>
                      {m.name}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {shortMode === null && <p className="text-[13px] text-slate-700">Chọn phương thức khác, hoặc nhờ người có quyền nạp thêm vào ví.</p>}
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <Button type="submit" disabled={plan === null || savingDraft} loading={pending} className="min-h-14 w-full text-[17px]">
          {!pending && <Printer size={20} aria-hidden="true" />}
          {submitLabel}
        </Button>
        <Button type="button" variant="secondary" onClick={() => onSaveDraft(method, method === 'CASH' ? (cash ?? null) : null)} disabled={sum.count === 0 || pending} loading={savingDraft} className="min-h-10 w-full">
          {draftSaved ? 'Đã lưu tạm' : 'Lưu tạm'}
        </Button>
      </div>
    </form>
  );
}
