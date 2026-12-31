import { Injectable } from '@nestjs/common';
import { computeMaternityRefund, ConcurrentModificationError, MaternityPackConflictError, MaternityPackInvalidError, MaternityPackStateError, maternityServiceKey } from '@nexamed/core';
import type { MaternityPackDetail, MaternityPackRefundPreview, RefundMaternityPackRequest } from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { InvoiceRefundService } from '../billing/invoice-refund.service';
import { InvoiceRepository } from '../billing/invoice.repository';
import { MaternityPackChangeService } from './maternity-pack-change.service';
import { planOf, usedByItem } from './maternity-pack-detail';
import { MaternityPackSaleService, type MaternityActor } from './maternity-pack-sale.service';
import { MaternityPackRepository, type MaternityPackRow } from './maternity-pack.repository';

const WALLET = 'WALLET';

function previewOf(pack: MaternityPackRow): MaternityPackRefundPreview {
  const used = usedByItem(pack);
  const plan = planOf(pack);
  const result = computeMaternityRefund(plan.total, plan.items.map((i, n) => ({ quantity: i.quantity, used: used[n]!, packPrice: i.packPrice })));
  const lines = new Map<string, MaternityPackRefundPreview['lines'][number]>();
  plan.items.forEach((item, n) => {
    if (used[n] === 0) return;
    const key = `${maternityServiceKey(item)}#${item.packPrice}`;
    const line = lines.get(key) ?? { name: item.name, used: 0, listPrice: item.listPrice, packPrice: item.packPrice, amount: 0 };
    line.used += used[n]!;
    line.amount += used[n]! * item.packPrice;
    lines.set(key, line);
  });
  return { lines: [...lines.values()], paidAmount: plan.total, usedAmount: result.used, refundAmount: result.refund };
}

/**
 * Huỷ gói đã thu và hoàn phần chưa dùng (docs/DECISIONS.md #369): phần đã dùng tính theo giá trong gói, tiền hoàn rải lần lượt qua phiếu gói rồi các phiếu thu thêm. Chỉ ở chi nhánh
 * bán. Hoàn 0 đồng vẫn đóng được gói, khi đó không sinh phiếu hoàn.
 */
@Injectable()
export class MaternityPackRefundService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly packs: MaternityPackRepository,
    private readonly sales: MaternityPackSaleService,
    private readonly changes: MaternityPackChangeService,
    private readonly invoices: InvoiceRepository,
    private readonly refunds: InvoiceRefundService,
  ) {}

  preview(actor: MaternityActor, id: string): Promise<MaternityPackRefundPreview> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => previewOf(await this.requirePaid(await this.sales.lockAtBranch(tx, actor, id))));
  }

  async refund(actor: MaternityActor, id: string, dto: RefundMaternityPackRequest): Promise<MaternityPackDetail> {
    const { tenantId, branchId, userId, meta } = actor;
    // Ca thu ngân và phương thức đọc qua port nên lấy TRƯỚC transaction.
    const ctx = await this.refunds.resolveRefundContext(tenantId, branchId, userId);
    if (dto.method !== WALLET && !ctx.paymentMethods.some((m) => m.code === dto.method)) throw new MaternityPackInvalidError('Cách trả tiền không hợp lệ. Chọn lại.');
    return this.sales.write(actor, async (tx, settings) => {
      const pack = this.requirePaid(await this.sales.lockAtBranch(tx, actor, id));
      if (pack.version !== dto.version) throw new ConcurrentModificationError();
      const preview = previewOf(pack);
      if (preview.refundAmount !== dto.expectedAmount) throw new MaternityPackConflictError('Người bệnh vừa dùng hoặc được trả thêm lượt nên số tiền hoàn đã đổi. Xem lại số mới rồi xác nhận.');
      if (pack.changes[0]) await this.changes.cancelPending(tx, tenantId, pack.changes[0].id, userId, 'PACK_REFUND');

      const reason = dto.note ? `${dto.reason}. ${dto.note}`.slice(0, 500) : dto.reason;
      let left = preview.refundAmount;
      for (const invoiceId of left > 0 ? await this.invoices.listPaidMaternityInvoiceIds(tx, tenantId, branchId, id) : []) {
        if (left === 0) break;
        await this.invoices.lockForRefund(tx, tenantId, invoiceId);
        const invoice = (await this.invoices.findByIdWithLines(tx, tenantId, branchId, invoiceId))!;
        const amount = Math.min(left, this.refunds.remainingRefundable(invoice));
        if (amount <= 0) continue;
        await this.refunds.refundServiceLinesInTx(tx, ctx, invoice, [{ invoiceLineId: invoice.lines[0]!.id, quantity: 1, amount }], reason, meta, {
          method: dto.method,
          anyMethod: true,
          walletNote: 'Hoàn tiền gói thai sản',
          auditAction: 'invoice.maternity_pack_refunded',
        });
        left -= amount;
      }
      if (left > 0) throw new MaternityPackStateError();
      const count = await this.packs.patch(tx, tenantId, id, pack.version, 'PAID', userId, {
        status: 'REFUNDED',
        refundedAt: new Date(),
        refundedBy: userId,
        usedAmount: BigInt(preview.usedAmount),
        refundAmount: BigInt(preview.refundAmount),
        refundMethod: preview.refundAmount > 0 ? dto.method : null,
        refundReason: dto.reason,
        refundNote: dto.note || null,
      });
      if (count === 0) throw new MaternityPackStateError();
      await this.sales.audit(tx, actor, 'maternity_pack.refunded', id, { status: 'REFUNDED', usedAmount: preview.usedAmount, refundAmount: preview.refundAmount, method: dto.method, reason: dto.reason }, { status: 'PAID' });
      return this.sales.view(tx, actor, (await this.packs.findById(tx, tenantId, id))!, settings);
    });
  }

  private requirePaid(pack: MaternityPackRow): MaternityPackRow {
    if (pack.status !== 'PAID') throw new MaternityPackStateError();
    return pack;
  }
}
