import { useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import type { PaymentMethod, ReferenceCatalogItem } from '@nexamed/shared';
import { useHotkeys } from '../../shared/hooks/useHotkeys';
import { Button } from '../../shared/ui/Button';
import { CashTenderPad, type NoteCounts } from '../../shared/ui/CashTenderPad';
import { Kbd } from '../../shared/ui/Kbd';
import { MoneyInput } from '../../shared/ui/MoneyInput';
import { ShortcutHelpDialog, type ShortcutGroup } from '../../shared/ui/ShortcutHelpDialog';
import { formatVnd } from '../../shared/format/currency';
import { topUpSuggestions, type CollectPlan, type InvoiceSum, type WalletOption } from './invoice-payment';

/** Phím tắt cho 3 mã có sẵn; phương thức phòng khám tự thêm bấm bằng chuột hoặc Tab. */
const METHOD_KEY: Record<string, string> = { CASH: 'F2', BANK_TRANSFER: 'F3', WALLET: 'F4' };
const CASH_INPUT_ID = 'invoice-cash-received';

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Khi thu tiền',
    items: [
      { keys: 'F2', label: 'Tiền mặt, đưa con trỏ vào ô Tiền khách đưa' },
      { keys: 'F3', label: 'Chuyển khoản' },
      { keys: 'F4', label: 'Ví tạm ứng' },
      { keys: 'F7', label: 'Vừa đủ' },
      { keys: 'F8', label: 'Lưu tạm' },
      { keys: 'F9', label: 'Thu và in' },
      { keys: 'Enter', label: 'Thu và in, khi đang ở ô nhập tiền' },
    ],
  },
  {
    title: 'Sau khi thu',
    items: [
      { keys: 'Ctrl + P', label: 'In lại phiếu thu' },
      { keys: 'Enter', label: 'Thu tiếp, hoặc về danh sách cần thu' },
    ],
  },
  {
    title: 'Ở hộp thoại',
    items: [
      { keys: 'Enter', label: 'Đồng ý' },
      { keys: 'Esc', label: 'Đóng' },
    ],
  },
];

const CHIP_BASE = 'relative flex min-h-12 min-w-[104px] flex-1 items-center justify-center rounded-md border-2 px-1 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50';
const chipClass = (on: boolean) => `${CHIP_BASE} ${on ? 'border-brand-teal bg-brand-teal text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:bg-brand-teal-tint'}`;
const TEXT_BUTTON_CLASS = 'flex min-h-9 items-center gap-1.5 rounded text-sm font-medium hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 disabled:no-underline';
const RADIO_ROW_CLASS = 'flex min-h-10 cursor-pointer items-center gap-2.5 text-sm text-slate-900';

export type PaymentMethodOption = Pick<ReferenceCatalogItem, 'code' | 'name'>;

/** Hàng nút chọn phương thức khi ví thiếu: dùng cho cả tiền nạp thêm và phần còn thiếu. */
function MethodChips({ label, methods, value, onChange }: { label: string; methods: PaymentMethodOption[]; value: PaymentMethod | null; onChange: (code: PaymentMethod) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {methods.map((m) => (
        <button key={m.code} type="button" aria-pressed={value === m.code} onClick={() => onChange(m.code)} className={chipClass(value === m.code)}>
          {m.name}
        </button>
      ))}
    </div>
  );
}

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
  wallet,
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
  /** `null` = không hiện nút ví. */
  wallet: WalletOption | null;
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
  const [cash, setCashValue] = useState<number | undefined>(initialCash ?? undefined);
  const [notes, setNotes] = useState<NoteCounts>({});
  const [helpOpen, setHelpOpen] = useState(false);
  const [shortChoice, setShortChoice] = useState<'TOP_UP' | 'MIXED'>('TOP_UP');
  const [topUp, setTopUp] = useState<number | undefined>(undefined);
  const [topUpPick, setTopUpPick] = useState<PaymentMethod | null>(null);
  const [remainder, setRemainder] = useState<PaymentMethod | null>(null);

  /** Đặt thẳng số tiền (gõ, "Vừa đủ", "Xoá") — số tờ đã bấm không còn đúng nên bỏ. */
  function setCash(value: number | undefined) {
    setCashValue(value);
    setNotes({});
  }
  function addNote(denomination: number) {
    setCashValue((prev) => (prev ?? 0) + denomination);
    setNotes((prev) => ({ ...prev, [denomination]: (prev[denomination] ?? 0) + 1 }));
  }

  const [seenSelection, setSeenSelection] = useState(selectionKey);
  if (seenSelection !== selectionKey) {
    setSeenSelection(selectionKey);
    setCash(undefined);
    setTopUp(undefined);
  }

  const walletUsable = wallet !== null && wallet.blockedReason === null;
  const balance = wallet?.balance ?? 0;
  const method = pickedMethod === 'WALLET' && !walletUsable ? 'CASH' : pickedMethod;
  const change = cash !== undefined ? cash - sum.due : null;

  const shortfall = method === 'WALLET' ? Math.max(0, sum.due - balance) : 0;
  const canMix = mixedEnabled && balance > 0;
  const shortMode = shortChoice === 'TOP_UP' && canTopUp ? 'TOP_UP' : canMix ? 'MIXED' : canTopUp ? 'TOP_UP' : null;
  const suggestions = topUpSuggestions(shortfall);
  const topUpAmount = topUp ?? shortfall;
  const topUpMethod = topUpPick ?? methods.find((m) => m.code === 'CASH')?.code ?? methods[0]?.code ?? null;
  const remainderMethod = remainder ?? methods[0]?.code ?? null;

  let plan: CollectPlan | null;
  if (sum.count === 0) plan = null;
  else if (method !== 'WALLET') plan = method === 'CASH' && change !== null && change < 0 ? null : { kind: 'METHOD', method, cashReceived: method === 'CASH' ? (cash ?? null) : null };
  else if (shortfall === 0) plan = { kind: 'WALLET', remainderMethod: null };
  else if (shortMode === 'TOP_UP') plan = topUpAmount >= shortfall && topUpMethod ? { kind: 'TOP_UP', amount: topUpAmount, method: topUpMethod } : null;
  else plan = shortMode === 'MIXED' && remainderMethod ? { kind: 'WALLET', remainderMethod } : null;

  const submitLabel =
    sum.count === 0 ? 'Chọn phiếu cần thu' : shortfall > 0 && shortMode === 'TOP_UP' ? `Nạp ${formatVnd(topUpAmount)} và thu` : `Thu ${formatVnd(sum.due)} và in`;

  const canSubmit = plan !== null && !pending && !savingDraft;
  const canSaveDraft = sum.count > 0 && !pending && !savingDraft;
  const submit = () => plan && canSubmit && onCollect(plan);
  const saveDraft = () => onSaveDraft(method, method === 'CASH' ? (cash ?? null) : null);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    submit();
  }

  function pickCash() {
    // Ô tiền chỉ có khi đang chọn tiền mặt nên phải vẽ xong mới đưa con trỏ vào được.
    flushSync(() => setMethod('CASH'));
    const input = document.getElementById(CASH_INPUT_ID);
    if (input instanceof HTMLInputElement) {
      input.focus();
      input.select();
    }
  }
  const hasMethod = (code: string) => methods.some((m) => m.code === code);
  useHotkeys({
    F1: () => setHelpOpen(true),
    F2: hasMethod('CASH') ? pickCash : undefined,
    F3: hasMethod('BANK_TRANSFER') ? () => setMethod('BANK_TRANSFER') : undefined,
    F4: walletUsable ? () => setMethod('WALLET') : undefined,
    F7: method === 'CASH' && sum.count > 0 ? () => setCash(sum.due) : undefined,
    F8: canSaveDraft ? saveDraft : undefined,
    F9: canSubmit ? submit : undefined,
  });

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <DueSummary sum={sum} />

      <div role="group" aria-labelledby="invoice-method-label">
        <div className="mb-1 flex items-center justify-between">
          <span id="invoice-method-label" className="text-sm font-semibold text-slate-800">
            Phương thức
          </span>
          <button type="button" onClick={() => setHelpOpen(true)} className={`${TEXT_BUTTON_CLASS} text-slate-600 [@media(pointer:coarse)]:hidden`}>
            Phím tắt <Kbd hint>F1</Kbd>
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {[...methods, ...(wallet ? [{ code: 'WALLET', name: 'Ví tạm ứng' }] : [])].map((m) => {
            const key = METHOD_KEY[m.code];
            return (
              <button
                key={m.code}
                type="button"
                aria-pressed={method === m.code}
                disabled={m.code === 'WALLET' && !walletUsable}
                onClick={() => setMethod(m.code)}
                className={`${chipClass(method === m.code)} disabled:pointer-events-none disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-500`}
              >
                {m.name}
                {key && (
                  <span aria-hidden="true" className="absolute right-1.5 top-0 text-[11px] leading-4 [@media(pointer:coarse)]:hidden">
                    {key}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {wallet?.blockedReason && <p className="mt-2 text-[13px] text-slate-600">{wallet.blockedReason}</p>}
      </div>

      {method === 'CASH' && (
        <>
          <div className="flex flex-col gap-2">
            <div className="-mb-1 flex items-center justify-between">
              <label htmlFor={CASH_INPUT_ID} className="text-sm font-semibold text-slate-800">
                Tiền khách đưa
              </label>
              <span className="flex gap-4">
                <button type="button" onClick={() => setCash(sum.due)} className={`${TEXT_BUTTON_CLASS} text-brand-teal-active`}>
                  Vừa đủ <Kbd hint>F7</Kbd>
                </button>
                <button type="button" onClick={() => setCash(undefined)} disabled={cash === undefined} className={`${TEXT_BUTTON_CLASS} text-rose-700 disabled:text-slate-400`}>
                  Xoá
                </button>
              </span>
            </div>
            <MoneyInput
              id={CASH_INPUT_ID}
              value={cash}
              onChange={setCash}
              placeholder={sum.due.toLocaleString('vi-VN')}
              className="h-13 w-full rounded-md border-2 border-slate-300 px-3.5 text-right text-2xl font-normal tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            <CashTenderPad counts={notes} onAdd={addNote} />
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
                  <div className="col-span-2 flex flex-col gap-1.5">
                    <span className="text-sm font-semibold text-slate-800">Nạp bằng</span>
                    <MethodChips label="Nạp bằng" methods={methods} value={topUpMethod} onChange={setTopUpPick} />
                    {topUpMethod === 'BANK_TRANSFER' && <p className="text-[13px] text-slate-700">Kiểm tra tiền đã vào tài khoản trước khi thu.</p>}
                  </div>
                </div>
              )}
            </>
          )}
          {canMix && (
            <>
              <label className={RADIO_ROW_CLASS}>
                <input type="radio" name="wallet-short" checked={shortMode === 'MIXED'} onChange={() => setShortChoice('MIXED')} className="size-4.5 accent-blue-600" />
                Trừ hết ví, thu phần còn thiếu
              </label>
              {shortMode === 'MIXED' && (
                <div className="pl-7">
                  <MethodChips label="Thu phần còn thiếu bằng" methods={methods} value={remainderMethod} onChange={setRemainder} />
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
          {submitLabel}
          <Kbd hint>F9</Kbd>
        </Button>
        <Button type="button" variant="secondary" onClick={saveDraft} disabled={sum.count === 0 || pending} loading={savingDraft} className="min-h-10 w-full">
          {draftSaved ? 'Đã lưu tạm' : 'Lưu tạm'}
          <Kbd hint>F8</Kbd>
        </Button>
      </div>
      {helpOpen && <ShortcutHelpDialog title="Phím tắt màn thanh toán" groups={SHORTCUT_GROUPS} onClose={() => setHelpOpen(false)} />}
    </form>
  );
}
