import { ArrowClockwise, CheckCircle, Lightbulb, Scales, Warning } from '@phosphor-icons/react';
import type { PrescriptionDoseCheck } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { doseFindingState, formatDoseValue, type DoseFinding } from './dose-check-ui';

type Suggestion = PrescriptionDoseCheck['suggestions'][number];

const NOTE = 'mt-2 flex flex-wrap items-center gap-2 rounded-md border px-2.5 py-1.5 text-[13px] font-semibold';

/**
 * Kết quả kiểm liều NGAY DƯỚI dòng thuốc (docs/DECISIONS.md #334, mockup đã duyệt 10/12/2026): cảnh báo vàng "Bỏ qua cảnh báo này", khung đỏ khi phòng khám bật chặn ký
 * (không bỏ qua được), xám "Đã bỏ qua… Hiện lại", dòng xanh "trong khoảng quy tắc" và gợi ý liều kèm nút "Áp dụng". Chỉ vẽ, mọi thao tác đi qua callback của PrescriptionPanel.
 */
export function DoseLineCheck({
  findings,
  inRule,
  suggestion,
  blockEnabled,
  canEdit,
  pending,
  onAcknowledge,
  onRestore,
  onApply,
}: {
  findings: DoseFinding[];
  inRule: string[];
  suggestion: Suggestion | null;
  blockEnabled: boolean;
  canEdit: boolean;
  pending: boolean;
  onAcknowledge: (key: string) => void;
  onRestore: (key: string) => void;
  onApply: (value: number) => void;
}) {
  return (
    <>
      {findings.map((f) => {
        const state = doseFindingState(f, blockEnabled);
        if (state === 'ack') {
          return (
            <div key={f.key} className={`${NOTE} border-slate-200 bg-slate-50 text-slate-600`}>
              Đã bỏ qua cảnh báo liều cho thuốc này.
              {canEdit && (
                <Button type="button" variant="secondary" className="px-2 py-0 text-[11px]" loading={pending} onClick={() => onRestore(f.key)}>
                  Hiện lại
                </Button>
              )}
            </div>
          );
        }
        const block = state === 'block';
        return (
          <div key={f.key} role="alert" className={`${NOTE} ${block ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
            <Warning size={16} weight="fill" className="shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              {f.message}
              {block && ' Phòng khám đang chặn ký khi liều vi phạm quy tắc, hãy sửa liều.'}
            </span>
            {!block && canEdit && (
              <Button type="button" variant="secondary" className="shrink-0 px-2.5 py-0.5 text-xs" loading={pending} onClick={() => onAcknowledge(f.key)}>
                Bỏ qua cảnh báo này
              </Button>
            )}
          </div>
        );
      })}
      {findings.length === 0 &&
        inRule.map((message) => (
          <p key={message} className={`${NOTE} border-emerald-200 bg-emerald-50 text-emerald-800`}>
            <CheckCircle size={16} weight="fill" className="shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{message}</span>
          </p>
        ))}
      {suggestion && (
        <div className={`${NOTE} border-blue-200 bg-blue-50 text-blue-900`}>
          <Lightbulb size={16} weight="fill" className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{suggestion.text}</span>
          {canEdit && (
            <Button type="button" variant="secondary" className="shrink-0 px-2.5 py-0.5 text-xs" onClick={() => onApply(suggestion.applyValue)}>
              Áp dụng {formatDoseValue(suggestion.applyValue)} {suggestion.unit}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

/**
 * Đầu đơn: báo chưa kiểm được liều (kèm Thử lại, KHÔNG chặn ký) và nhắc cân nặng thiếu/cũ (kèm nút mở "Sinh hiệu"). Không có gì để báo thì không vẽ gì.
 */
export function DoseCheckBanner({
  doseCheck,
  canEdit,
  retrying,
  onRetry,
  onOpenVitals,
}: {
  doseCheck: PrescriptionDoseCheck | null | undefined;
  canEdit: boolean;
  retrying: boolean;
  onRetry: () => void;
  onOpenVitals?: () => void;
}) {
  if (!doseCheck) return null;
  if (doseCheck.unavailable) {
    return (
      <div role="alert" className={`${NOTE} border-amber-200 bg-amber-50 text-amber-900`}>
        <Warning size={16} weight="fill" className="shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">Chưa kiểm được liều, thử lại sau. Vẫn ký đơn được.</span>
        <Button type="button" variant="secondary" className="shrink-0 px-2.5 py-0.5 text-xs" loading={retrying} onClick={onRetry}>
          <ArrowClockwise size={14} weight="bold" aria-hidden="true" />
          Thử lại
        </Button>
      </div>
    );
  }
  const notice = doseCheck.weightNotice;
  if (!notice) return null;
  return (
    <div className={`${NOTE} border-amber-200 bg-amber-50 text-amber-900`}>
      <Scales size={16} weight="fill" className="shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1">{notice.message}</span>
      {canEdit && onOpenVitals && (
        <Button type="button" variant="secondary" className="shrink-0 px-2.5 py-0.5 text-xs" onClick={onOpenVitals}>
          {notice.code === 'WEIGHT_MISSING' ? 'Nhập cân nặng' : 'Cập nhật sinh hiệu'}
        </Button>
      )}
    </div>
  );
}
