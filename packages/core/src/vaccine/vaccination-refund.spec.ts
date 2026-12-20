import { describe, expect, it } from 'vitest';
import { evaluateVaccinationRefund, methodsCoveringRefund } from './vaccination-refund';

describe('evaluateVaccinationRefund', () => {
  it('"Không tiêm" còn tiền → hoàn được, số tiền = phần chưa hoàn', () => {
    expect(evaluateVaccinationRefund({ invoiceStatus: 'PAID', itemStatus: 'NOT_GIVEN', lineNet: 320_000, refundedAmount: 0 })).toEqual({ refundable: true, amount: 320_000 });
    expect(evaluateVaccinationRefund({ invoiceStatus: 'PAID', itemStatus: 'NOT_GIVEN', lineNet: 320_000, refundedAmount: 100_000 })).toEqual({ refundable: true, amount: 220_000 });
  });

  it('đã tiêm → không hoàn', () => {
    expect(evaluateVaccinationRefund({ invoiceStatus: 'PAID', itemStatus: 'ADMINISTERED', lineNet: 320_000, refundedAmount: 0 })).toEqual({ refundable: false, reason: 'ADMINISTERED' });
  });

  it('còn chờ tiêm (chưa ghi "Không tiêm được") → không hoàn', () => {
    expect(evaluateVaccinationRefund({ invoiceStatus: 'PAID', itemStatus: 'ORDERED', lineNet: 320_000, refundedAmount: 0 })).toEqual({ refundable: false, reason: 'NOT_RECORDED' });
  });

  it('đã huỷ chỉ định → không hoàn', () => {
    expect(evaluateVaccinationRefund({ invoiceStatus: 'PAID', itemStatus: 'CANCELLED', lineNet: 320_000, refundedAmount: 0 })).toEqual({ refundable: false, reason: 'CANCELLED' });
  });

  it('đã hoàn hết → không hoàn lần hai', () => {
    expect(evaluateVaccinationRefund({ invoiceStatus: 'PAID', itemStatus: 'NOT_GIVEN', lineNet: 320_000, refundedAmount: 320_000 })).toEqual({ refundable: false, reason: 'ALREADY_REFUNDED' });
  });

  it('dòng 0 đồng → không có gì để hoàn', () => {
    expect(evaluateVaccinationRefund({ invoiceStatus: 'PAID', itemStatus: 'NOT_GIVEN', lineNet: 0, refundedAmount: 0 })).toEqual({ refundable: false, reason: 'NO_MONEY' });
  });

  it('hoá đơn chưa thu hoặc đã đóng → không hoàn, thắng mọi lý do khác', () => {
    expect(evaluateVaccinationRefund({ invoiceStatus: 'UNPAID', itemStatus: 'NOT_GIVEN', lineNet: 320_000, refundedAmount: 0 })).toEqual({ refundable: false, reason: 'INVOICE_UNPAID' });
    expect(evaluateVaccinationRefund({ invoiceStatus: 'REFUNDED', itemStatus: 'NOT_GIVEN', lineNet: 320_000, refundedAmount: 0 })).toEqual({ refundable: false, reason: 'INVOICE_CLOSED' });
    expect(evaluateVaccinationRefund({ invoiceStatus: 'CANCELLED', itemStatus: 'ADMINISTERED', lineNet: 1, refundedAmount: 0 })).toEqual({ refundable: false, reason: 'INVOICE_CLOSED' });
  });

  it('thứ tự kiểm: đã tiêm thắng đã hoàn', () => {
    expect(evaluateVaccinationRefund({ invoiceStatus: 'PAID', itemStatus: 'ADMINISTERED', lineNet: 100, refundedAmount: 100 })).toEqual({ refundable: false, reason: 'ADMINISTERED' });
  });
});

describe('methodsCoveringRefund', () => {
  it('chỉ giữ phương thức còn đủ tiền hoàn', () => {
    expect(
      methodsCoveringRefund(
        [
          { method: 'CASH', remaining: 500_000 },
          { method: 'WALLET', remaining: 100_000 },
          { method: 'TRANSFER', remaining: 0 },
        ],
        320_000,
      ),
    ).toEqual(['CASH']);
  });

  it('thu hỗn hợp, không phương thức nào đủ → rỗng (chỉ còn tự chia)', () => {
    expect(
      methodsCoveringRefund(
        [
          { method: 'CASH', remaining: 200_000 },
          { method: 'WALLET', remaining: 200_000 },
        ],
        320_000,
      ),
    ).toEqual([]);
  });
});
