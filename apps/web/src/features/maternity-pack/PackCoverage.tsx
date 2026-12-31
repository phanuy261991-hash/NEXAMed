import type { ReactNode } from 'react';
import { ReasonConfirmDialog } from '../../shared/ui/ReasonConfirmDialog';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import type { DraftCoverage } from './maternity-pack-view';

const NOTES: Record<DraftCoverage['state'], string> = { none: '', covered: '', exhausted: 'Gói đã dùng hết lượt', 'opted-out': 'Chuyển thu lẻ' };

/** Ô "Thanh toán" của một dòng dịch vụ khi người bệnh có gói thai sản. */
export function PackPaymentCell({ coverage }: { coverage: DraftCoverage }) {
  const covered = coverage.state === 'covered';
  const note = covered ? coverage.note : NOTES[coverage.state];
  return (
    <>
      <StatusBadge tone={covered ? 'success' : 'neutral'}>{covered ? 'Trong gói' : 'Ngoài gói'}</StatusBadge>
      {note && <span className="mt-0.5 block text-[13px] font-normal text-slate-600">{note}</span>}
    </>
  );
}

/** Chuyển một dòng trong gói sang thu lẻ; bắt buộc lý do. */
export function ChargeSeparatelyDialog({ service, price, onConfirm, onClose }: { service: string; price: string; onConfirm: (reason: string) => Promise<unknown>; onClose: () => void }) {
  return (
    <ReasonConfirmDialog
      title="Chuyển sang thu lẻ"
      rows={[
        { label: 'Dịch vụ', value: service },
        { label: 'Phải thu', value: price },
      ]}
      note="Lượt trong gói được giữ lại, người bệnh trả tiền ở Thu ngân."
      confirmLabel="Chuyển thu lẻ"
      confirmVariant="primary"
      onConfirm={(reason) => onConfirm(reason.trim())}
      onDone={onClose}
      onClose={onClose}
    />
  );
}

/** Dải xanh báo người bệnh có gói ở màn Tiếp nhận. */
export function PackStrip({ children, action }: { children: ReactNode; action: ReactNode }) {
  return (
    <div role="status" className="mb-4 flex items-center gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2">
      <p className="min-w-0 flex-1 text-sm font-semibold text-emerald-900">{children}</p>
      {action}
    </div>
  );
}
