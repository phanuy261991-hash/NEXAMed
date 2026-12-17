import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { VaccinePackBillingPort } from '@nexamed/core';
import { VaccinePackPaymentService } from '../../modules/vaccine/vaccine-pack-payment.service';
/**
 * Adapter thật cho `VaccinePackBillingPort` — chạy trong ĐÚNG transaction của Thu ngân (`tx` truyền vào, không tự mở transaction), nên tiền và trạng thái gói là
 * một khối nguyên tử. Đăng ký ở `VaccinePackBillingModule` (`@Global()`).
 */
@Injectable()
export class VaccinePackBillingAdapter implements VaccinePackBillingPort {
  constructor(private readonly payments: VaccinePackPaymentService) {}
  onPaid(tx: unknown, tenantId: string, packId: string, paidAt: Date, paidOn: string, actorId: string): Promise<void> {
    return this.payments.onPaid(tx as Prisma.TransactionClient, tenantId, packId, paidAt, paidOn, actorId);
  }
  onPaymentReverted(tx: unknown, tenantId: string, packId: string, actorId: string): Promise<void> {
    return this.payments.onPaymentReverted(tx as Prisma.TransactionClient, tenantId, packId, actorId);
  }
  onRefunded(tx: unknown, tenantId: string, packId: string, actorId: string, reason: string): Promise<void> {
    return this.payments.onRefunded(tx as Prisma.TransactionClient, tenantId, packId, actorId, reason);
  }
  onChangesPaid(tx: unknown, tenantId: string, changeIds: readonly string[], paidAt: Date, actorId: string): Promise<void> {
    return this.payments.onChangesPaid(tx as Prisma.TransactionClient, tenantId, changeIds, paidAt, actorId);
  }
  onChangesPaymentReverted(tx: unknown, tenantId: string, changeIds: readonly string[], actorId: string): Promise<void> {
    return this.payments.onChangesPaymentReverted(tx as Prisma.TransactionClient, tenantId, changeIds, actorId);
  }
}
