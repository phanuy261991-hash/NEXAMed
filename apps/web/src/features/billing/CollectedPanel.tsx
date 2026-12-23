import { CheckCircle } from '@phosphor-icons/react';
import { PrintButton } from '../../shared/print/PrintButton';
import { Button } from '../../shared/ui/Button';
import { formatVnd } from '../../shared/format/currency';

/** Khung bên phải ngay sau khi thu xong (docs/DECISIONS.md #346): số đã thu, tiền trả lại khách và việc kế tiếp. */
export function CollectedPanel({
  amount,
  changeAmount,
  combined,
  onPrintAgain,
  remainingCount,
  onContinue,
  onBackToList,
}: {
  amount: number;
  /** `null` khi không thu tiền mặt hoặc không nhập tiền khách đưa. */
  changeAmount: number | null;
  combined: boolean;
  /** Bỏ trống khi vai trò không có quyền in. */
  onPrintAgain?: () => void;
  remainingCount: number;
  onContinue: () => void;
  onBackToList: () => void;
}) {
  return (
    <div className="flex flex-col gap-3.5">
      <p role="status" className="flex items-center gap-2.5 text-base font-semibold text-emerald-700">
        <CheckCircle size={22} weight="fill" aria-hidden="true" />
        Đã thu {formatVnd(amount)}
      </p>
      {changeAmount !== null && (
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-semibold text-slate-800">Trả lại khách</span>
          <span className="whitespace-nowrap text-[32px] font-semibold leading-tight tabular-nums text-emerald-700">{formatVnd(changeAmount)}</span>
        </div>
      )}
      {onPrintAgain && (
        <PrintButton documentType={combined ? 'INVOICE_COMBINED' : 'INVOICE'} onPrint={onPrintAgain} className="min-h-10 w-full">
          In lại
        </PrintButton>
      )}
      {remainingCount > 0 && (
        <Button type="button" variant="secondary" onClick={onContinue} className="min-h-10 w-full">
          Thu tiếp {remainingCount} phiếu còn chờ
        </Button>
      )}
      <Button type="button" onClick={onBackToList} className="min-h-12 w-full">
        Về danh sách cần thu
      </Button>
    </div>
  );
}
