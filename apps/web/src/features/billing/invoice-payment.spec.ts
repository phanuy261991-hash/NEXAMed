import { describe, expect, it } from 'vitest';
import type { Invoice } from '@nexamed/shared';
import { SAMPLE_INVOICE } from '../print-template/print-samples';
import { defaultSelectedIds, groupInvoiceLines, invoiceKindLabel, invoicePath, sortInvoicesForPayment, sumInvoices, topUpSuggestions, walletOption } from './invoice-payment';

const inv = (id: string, over: Partial<Invoice> = {}): Invoice => ({ ...SAMPLE_INVOICE, id, status: 'UNPAID', createdAt: `2026-12-22T0${id}:00:00.000Z`, ...over });

describe('invoice-payment (#346)', () => {
  it('xếp phiếu chờ thu trước, phiếu khám trước, rồi theo lúc tạo', () => {
    const list = [inv('1', { status: 'PAID' }), inv('4', { invoiceType: 'DRUG' }), inv('3', { invoiceType: 'PARACLINICAL' }), inv('5'), inv('2', { invoiceType: 'DRUG', status: 'CANCELLED' })];
    expect(sortInvoicesForPayment(list).map((i) => i.id)).toEqual(['5', '3', '4', '1', '2']);
  });

  it('chọn sẵn mọi phiếu chờ thu; có nháp thì chỉ chọn phiếu có nháp', () => {
    expect(defaultSelectedIds([inv('1'), inv('2')])).toEqual(['1', '2']);
    expect(defaultSelectedIds([inv('1'), inv('2', { pendingPaymentMethod: 'CASH' })])).toEqual(['2']);
    expect(defaultSelectedIds([])).toEqual([]);
  });

  it('cộng tiền các phiếu đang chọn', () => {
    expect(sumInvoices([inv('1', { totalAmount: 200_000, discountAmount: 20_000, dueAmount: 180_000 }), inv('2', { totalAmount: 62_000, discountAmount: 0, dueAmount: 62_000 })])).toEqual({
      count: 2,
      gross: 262_000,
      discount: 20_000,
      due: 242_000,
    });
    expect(sumInvoices([])).toEqual({ count: 0, gross: 0, discount: 0, due: 0 });
  });

  it('nút ví: chưa có ví thì coi như 0 đ; hết quyền nạp, ví đã tất toán, chưa tải được thì mờ kèm lý do', () => {
    const opts = { failed: false, methodActive: true, canTopUp: true };
    expect(walletOption({ balance: 50_000, status: 'ACTIVE' }, { ...opts, methodActive: false, canTopUp: false })).toEqual({ balance: 50_000, blockedReason: null });
    expect(walletOption(null, opts)).toEqual({ balance: 0, blockedReason: null });
    expect(walletOption(null, { ...opts, canTopUp: false })?.blockedReason).toContain('chưa có ví');
    expect(walletOption({ balance: 0, status: 'CLOSED' }, opts)?.blockedReason).toContain('đã tất toán');
    expect(walletOption(undefined, opts)?.blockedReason).toContain('Đang tải');
    expect(walletOption(undefined, { ...opts, failed: true })?.blockedReason).toContain('Không tải được');
    expect(walletOption(null, { ...opts, methodActive: false })).toBeNull();
  });

  it('mức nạp gợi ý: phần thiếu và mức chuẩn luôn lớn hơn phần thiếu', () => {
    expect(topUpSuggestions(102_000)).toEqual([102_000, 1_000_000]);
    expect(topUpSuggestions(1_000_000)).toEqual([1_000_000, 2_000_000]);
  });

  it('gom dòng theo nguồn, mỗi phiếu xuất một nhóm', () => {
    const base = SAMPLE_INVOICE.lines[0]!;
    const lines = [
      { ...base, id: 'a', lineSource: 'SERVICE' as const, lineTotal: 200 },
      { ...base, id: 'b', lineSource: 'DRUG' as const, stockIssueNo: 'PXK1', lineTotal: 50 },
      { ...base, id: 'c', lineSource: 'DRUG' as const, stockIssueNo: 'PXK2', lineTotal: 30 },
      { ...base, id: 'd', lineSource: 'DRUG' as const, stockIssueNo: 'PXK1', lineTotal: 12 },
    ];
    expect(groupInvoiceLines(lines).map((g) => [g.label, g.subtotal, g.lines.length])).toEqual([
      ['Dịch vụ khám', 200, 1],
      ['Tiền thuốc · Phiếu xuất PXK1', 62, 2],
      ['Tiền thuốc · Phiếu xuất PXK2', 30, 1],
    ]);
  });

  it('tên loại phiếu và đường dẫn phiếu gói', () => {
    expect(invoiceKindLabel({ invoiceType: 'VACCINE_PACK', packTopUp: true })).toBe('Thu thêm khi đổi sản phẩm');
    expect(invoicePath('enc', { invoiceId: 'x', invoiceType: 'VACCINE_PACK' })).toBe('/billing/pack/x');
    expect(invoiceKindLabel({ invoiceType: 'MATERNITY_PACK', packTopUp: false })).toBe('Gói thai sản');
    expect(invoiceKindLabel({ invoiceType: 'MATERNITY_PACK', packTopUp: true })).toBe('Thu thêm khi đổi gói');
    expect(invoicePath('enc', { invoiceId: 'x', invoiceType: 'MATERNITY_PACK' })).toBe('/billing/pack/x');
    expect(invoicePath('enc', { invoiceId: 'x', invoiceType: 'DRUG' })).toBe('/billing/enc?invoiceId=x');
  });
});
