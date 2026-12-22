import { WarningIcon } from '@phosphor-icons/react';
import { formatDobDisplay } from '../../shared/format/date';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { StockWarningBox } from './StockWarningBox';
import type { SingleShortage } from './stock-warning';

/** Hỏi lại khi ký chỉ định tiêm lẻ mà số còn bán được không đủ (docs/DECISIONS.md #345) — bác sĩ vẫn chỉ định được. */
export function SingleStockDialog({ shortages, onBack, onContinue }: { shortages: readonly SingleShortage[]; onBack: () => void; onContinue: () => void }) {
  return (
    <ConfirmDialog
      icon={WarningIcon}
      size="md"
      title="Có thể thiếu vắc-xin"
      onClose={onBack}
      actions={
        <>
          <Button type="button" variant="secondary" onClick={onBack}>
            Quay lại
          </Button>
          <Button type="button" autoFocus onClick={onContinue}>
            Vẫn chỉ định
          </Button>
        </>
      }
    >
      <div className="space-y-2">
        {shortages.map((s) => (
          <StockWarningBox key={s.drugId} strong={s.message} text={s.arrivalDate ? `Hàng về dự kiến ${formatDobDisplay(s.arrivalDate)}.` : undefined} />
        ))}
      </div>
    </ConfirmDialog>
  );
}
