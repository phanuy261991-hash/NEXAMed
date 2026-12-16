import type { WalletActivity, WalletActivityAction, WalletTransaction } from '@nexamed/shared';
import { formatVnd } from '../../shared/format/currency';

/** Cùng khuôn `InvoiceDetailPage.formatDateTime` — quy đổi giờ Việt Nam ở tầng hiển thị (CLAUDE.md). */
export function formatWalletDateTime(iso: string): string {
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60_000);
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const hh = String(vn.getUTCHours()).padStart(2, '0');
  const min = String(vn.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${min} · ${dd}/${mm}/${vn.getUTCFullYear()}`;
}

export function formatWalletDate(iso: string): string {
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60_000);
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${vn.getUTCFullYear()}`;
}

/** Nhãn + nội dung 1 dòng lịch sử ví — tổng hợp từ dữ liệu snapshot (không có field "mô tả" riêng). */
export function walletTransactionMeta(tx: Pick<WalletTransaction, 'type'>): { label: string; badgeTone: 'success' | 'info' | 'accent' | 'neutral' } {
  switch (tx.type) {
    case 'TOPUP':
      return { label: 'Nạp tiền', badgeTone: 'success' };
    case 'DEDUCT':
      return { label: 'Cấn trừ', badgeTone: 'info' };
    case 'REFUND':
      return { label: 'Hoàn về ví', badgeTone: 'accent' };
    case 'SETTLEMENT':
      return { label: 'Tất toán', badgeTone: 'neutral' };
    case 'TRANSFER_IN':
      return { label: 'Chuyển vào', badgeTone: 'accent' };
    case 'TRANSFER_OUT':
      return { label: 'Chuyển ra', badgeTone: 'neutral' };
  }
}

export function walletTransactionDescription(tx: Pick<WalletTransaction, 'type' | 'note' | 'transferPatientCode'>): string {
  switch (tx.type) {
    case 'TOPUP':
      return tx.note ? `Nạp tạm ứng · ${tx.note}` : 'Nạp tạm ứng';
    case 'DEDUCT':
      return 'Cấn trừ phiếu thu';
    case 'REFUND':
      return tx.note ? `Hoàn về ví — ${tx.note}` : 'Hoàn về ví';
    case 'SETTLEMENT':
      return 'Tất toán — hoàn số dư còn lại';
    case 'TRANSFER_IN':
      return `Gộp từ hồ sơ ${tx.transferPatientCode ?? '—'}`;
    case 'TRANSFER_OUT':
      return `Gộp vào hồ sơ ${tx.transferPatientCode ?? '—'}`;
  }
}

/** Dòng tiền vào ví (số dương, màu xanh) — còn lại là tiền ra. */
export function isWalletCredit(type: WalletTransaction['type']): boolean {
  return type === 'TOPUP' || type === 'REFUND' || type === 'TRANSFER_IN';
}

const WALLET_ACTIVITY_LABEL: Record<WalletActivityAction, string> = {
  TOPPED_UP: 'Nạp tạm ứng',
  DEDUCTED: 'Cấn trừ',
  CREDITED_BACK: 'Hoàn về ví',
  SETTLED: 'Tất toán, khoá ví',
  REOPENED: 'Mở lại ví',
  MERGE_MOVED: 'Gộp hồ sơ',
  MERGE_TRANSFER_IN: 'Chuyển vào',
  MERGE_TRANSFER_OUT: 'Chuyển ra',
};

/** Tên thao tác ở "Lịch sử thao tác ví" (#343 (d)). */
export function walletActivityLabel(action: WalletActivityAction): string {
  return WALLET_ACTIVITY_LABEL[action];
}

/** Chi tiết một dòng "Lịch sử thao tác ví": số tiền, chứng từ, hồ sơ bên kia khi gộp. */
export function walletActivityDetail(a: Pick<WalletActivity, 'action' | 'amount' | 'documentNo' | 'counterpartPatientCode' | 'reopenReason'>): string {
  const money = a.amount === null ? '' : formatVnd(a.amount);
  const doc = a.documentNo ?? '—';
  const other = a.counterpartPatientCode ?? '—';
  switch (a.action) {
    case 'TOPPED_UP':
      return `+${money} · Phiếu thu ${doc}`;
    case 'DEDUCTED':
      return `−${money} · Phiếu thu ${doc}`;
    case 'CREDITED_BACK':
      return `+${money} · Phiếu thu ${doc}`;
    case 'SETTLED':
      return `Hoàn khách ${money} · Phiếu chi ${doc}`;
    case 'REOPENED':
      return a.reopenReason === 'MERGE' ? 'Do gộp hồ sơ còn tiền tạm ứng' : 'Nạp tiền vào ví đã tất toán';
    case 'MERGE_MOVED':
      return `Nhận cả ví từ hồ sơ ${other} · số dư ${money}`;
    case 'MERGE_TRANSFER_IN':
      return `+${money} · Gộp từ hồ sơ ${other}`;
    case 'MERGE_TRANSFER_OUT':
      return `−${money} · Gộp vào hồ sơ ${other}`;
  }
}
