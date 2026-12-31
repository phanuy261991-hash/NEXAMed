import type { Invoice, InvoiceSibling, PatientWallet, PaymentMethod } from '@nexamed/shared';

/** Logic thuần của màn thanh toán chi tiết hoá đơn (docs/DECISIONS.md #346) — tách khỏi component để kiểm bằng test. Số tiền từng phiếu do máy chủ tính, ở đây chỉ cộng. */

type InvoiceKind = Pick<Invoice, 'invoiceType' | 'packTopUp'>;

/** Tên loại phiếu ở hàng nhóm của bảng và khung thanh toán. */
export function invoiceKindLabel(invoice: InvoiceKind): string {
  switch (invoice.invoiceType) {
    case 'DRUG':
      return 'Tiền thuốc';
    case 'PARACLINICAL':
      return 'Cận lâm sàng';
    case 'VACCINATION':
      return 'Tiêm chủng';
    case 'VACCINE_PACK':
      return invoice.packTopUp ? 'Thu thêm khi đổi sản phẩm' : 'Gói tiêm đã chốt';
    case 'MATERNITY_PACK':
      return invoice.packTopUp ? 'Thu thêm khi đổi gói' : 'Gói thai sản';
    default:
      return 'Khám bệnh';
  }
}

/** Phiếu chờ thu đứng trước, rồi phiếu khám, rồi theo lúc tạo. */
export function sortInvoicesForPayment(invoices: Invoice[]): Invoice[] {
  const rank = (i: Invoice) => (i.status === 'UNPAID' ? 0 : 2) + (i.invoiceType === 'SERVICE' ? 0 : 1);
  return [...invoices].sort((a, b) => rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt));
}

/** Phiếu được chọn sẵn: mọi phiếu chờ thu; đã "Lưu tạm" thì chỉ các phiếu có nháp. */
export function defaultSelectedIds(payable: Invoice[]): string[] {
  const drafted = payable.filter((i) => i.pendingPaymentMethod !== null);
  return (drafted.length > 0 ? drafted : payable).map((i) => i.id);
}

export interface InvoiceSum {
  count: number;
  gross: number;
  discount: number;
  due: number;
}

export function sumInvoices(invoices: Pick<Invoice, 'totalAmount' | 'discountAmount' | 'dueAmount'>[]): InvoiceSum {
  return invoices.reduce<InvoiceSum>(
    (sum, i) => ({ count: sum.count + 1, gross: sum.gross + i.totalAmount, discount: sum.discount + i.discountAmount, due: sum.due + i.dueAmount }),
    { count: 0, gross: 0, discount: 0, due: 0 },
  );
}

const TOP_UP_STEP = 1_000_000;

/** Hai mức nạp gợi ý khi ví thiếu: đúng phần thiếu, và mức chuẩn làm tròn lên triệu (luôn lớn hơn phần thiếu). */
export function topUpSuggestions(shortfall: number): [number, number] {
  return [shortfall, Math.ceil((shortfall + 1) / TOP_UP_STEP) * TOP_UP_STEP];
}

/** Nút "Ví tạm ứng" ở khung thu: `blockedReason` khác `null` thì nút mờ và nói vì sao. */
export interface WalletOption {
  balance: number;
  blockedReason: string | null;
}

/**
 * Nút ví luôn hiện (#346): bệnh nhân chưa có ví coi như số dư 0, máy chủ tự tạo ví ở lần nạp đầu.
 * `wallet` là `undefined` khi chưa tải xong; `null` khi chưa có ví. Phòng khám ngừng dùng phương thức ví thì chỉ người đang có ví mới thấy nút.
 */
export function walletOption(wallet: Pick<PatientWallet, 'balance' | 'status'> | null | undefined, opts: { failed: boolean; methodActive: boolean; canTopUp: boolean }): WalletOption | null {
  if (wallet?.status === 'ACTIVE') return { balance: wallet.balance, blockedReason: null };
  if (!opts.methodActive) return null;
  const blocked = (blockedReason: string): WalletOption => ({ balance: 0, blockedReason });
  if (opts.failed) return blocked('Không tải được ví tạm ứng. Tải lại trang để thử lại.');
  if (wallet === undefined) return blocked('Đang tải ví tạm ứng.');
  if (wallet) return blocked('Ví tạm ứng đã tất toán. Mở lại ở tab Ví tạm ứng trong hồ sơ bệnh nhân.');
  return opts.canTopUp ? { balance: 0, blockedReason: null } : blocked('Bệnh nhân chưa có ví tạm ứng. Nhờ người có quyền nạp ví.');
}

/** Cách thu đã chọn ở khung thanh toán. `TOP_UP` = nạp thêm vào ví bằng `method` rồi trừ ví ngay. */
export type CollectPlan = { kind: 'METHOD'; method: PaymentMethod; cashReceived: number | null } | { kind: 'WALLET'; remainderMethod: PaymentMethod | null } | { kind: 'TOP_UP'; amount: number; method: PaymentMethod };

type InvoiceLine = Invoice['lines'][number];

export interface InvoiceLineGroup {
  key: string;
  label: string;
  subtotal: number;
  lines: InvoiceLine[];
}

function sourceOf(line: InvoiceLine): { key: string; label: string } {
  switch (line.lineSource) {
    case 'SERVICE':
      return { key: 'SERVICE', label: 'Dịch vụ khám' };
    case 'VACCINE_PACK':
      return { key: 'VACCINE_PACK', label: 'Gói tiêm' };
    case 'MATERNITY_PACK':
      return { key: 'MATERNITY_PACK', label: 'Gói thai sản' };
    case 'PARACLINICAL':
      return { key: `CLS:${line.clinicalOrderNo ?? ''}`, label: `Cận lâm sàng · Phiếu chỉ định ${line.clinicalOrderNo ?? ''}` };
    case 'VACCINATION':
      return { key: `VAC:${line.vaccinationOrderNo ?? ''}`, label: `Tiêm chủng · Phiếu chỉ định tiêm ${line.vaccinationOrderNo ?? ''}` };
    default:
      return { key: `DRUG:${line.stockIssueNo ?? ''}`, label: `Tiền thuốc · Phiếu xuất ${line.stockIssueNo ?? ''}` };
  }
}

/** Gom dòng của MỘT phiếu theo nguồn (mỗi phiếu xuất/phiếu chỉ định một nhóm) — chỉ hiện hàng nhóm khi phiếu có từ 2 nguồn. */
export function groupInvoiceLines(lines: InvoiceLine[]): InvoiceLineGroup[] {
  const groups = new Map<string, InvoiceLineGroup>();
  for (const line of lines) {
    const { key, label } = sourceOf(line);
    const group = groups.get(key) ?? { key, label, subtotal: 0, lines: [] };
    group.subtotal += line.lineTotal;
    group.lines.push(line);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** Phiếu của một gói trả trước: không có lượt khám, mở và thu theo id của phiếu. */
export const isPackInvoice = (invoiceType: Invoice['invoiceType']): boolean => invoiceType === 'VACCINE_PACK' || invoiceType === 'MATERNITY_PACK';

/** Đường dẫn mở một phiếu anh em: phiếu gói mở theo id, phiếu của lượt khám mở bằng `?invoiceId=`. */
export function invoicePath(encounterId: string, invoice: Pick<InvoiceSibling, 'invoiceId' | 'invoiceType'>): string {
  return isPackInvoice(invoice.invoiceType) ? `/billing/pack/${invoice.invoiceId}` : `/billing/${encounterId}?invoiceId=${invoice.invoiceId}`;
}
