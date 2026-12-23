import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  allocateInvoiceDueToLines,
  ConcurrentModificationError,
  evaluateVaccinationRefund,
  VaccinationRefundBlockedError,
  type VaccinationRefundItemStatus,
} from '@nexamed/core';
import {
  VACCINATION_REFUND_BLOCKED_LABELS,
  type Invoice as InvoiceDto,
  type VaccinationNotGivenReason,
  type VaccinationRefundPreview,
  type VaccinationRefundRequest,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import type { RequestMeta } from '../../common/request-meta';
import { InvoiceRefundService } from '../billing/invoice-refund.service';
import { InvoiceRepository, type InvoiceWithLines } from '../billing/invoice.repository';
import { toInvoiceResponse } from '../billing/invoice.service';

/** Một dòng tiền mũi tiêm lẻ của hoá đơn, kèm tiền thật và trạng thái mũi. */
interface VaccinationLine {
  lineId: string;
  orderItemId: string;
  name: string;
  quantity: number;
  lineNet: number;
  refunded: number;
  itemStatus: VaccinationRefundItemStatus;
  notGivenReason: VaccinationNotGivenReason | null;
}

/**
 * Hoàn tiền mũi tiêm lẻ "Không tiêm" ở Thu ngân (docs/DECISIONS.md #341 lát 4d, mockup E). Đặt ở module `vaccine` (sở hữu dòng chỉ định tiêm), dùng nguyên liệu tính tiền của
 * `billing` (`InvoiceRefundService`) — cùng khuôn "Khách không làm dịch vụ" (#280) nhưng thu ngân CHỌN nơi hoàn về ("Hoàn về").
 *
 * Quyền hẹp `invoice.cancel_service` (ở controller). Hoá đơn thuộc chi nhánh đang làm việc (chi nhánh khác → 404). Dòng chỉ hoàn trọn một lần: dòng tiêm lẻ là một mũi.
 * Quy tắc giao dịch (CLAUDE.md, #264): ca/két thu ngân là port tự mở transaction → đọc TRƯỚC khi mở transaction chính.
 */
@Injectable()
export class VaccinationRefundService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly invoiceRepository: InvoiceRepository,
    private readonly invoiceRefundService: InvoiceRefundService,
  ) {}

  /** Mở hộp thoại: các dòng tiêm lẻ của hoá đơn + dòng nào hoàn được / vì sao không + các phương thức "Hoàn về". Chỉ đọc. */
  async preview(tenantId: string, branchId: string, encounterId: string, invoiceId: string): Promise<VaccinationRefundPreview> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const { invoice, lines } = await this.load(tx, tenantId, branchId, encounterId, invoiceId);
      const methods = this.invoiceRefundService.refundableByMethod(invoice).filter((m) => m.remaining > 0);
      return {
        invoiceId: invoice.id,
        invoiceNo: invoice.invoiceNo,
        invoiceStatus: invoice.status,
        invoiceVersion: invoice.version,
        patientName: invoice.patient.fullName,
        encounterDate: invoice.encounter?.checkedInAt.toISOString() ?? null,
        paidAmount: invoice.activePayments.reduce((sum, p) => sum + Number(p.amount), 0) - Number(invoice.refundedTotal),
        lines: lines.map((l) => {
          const verdict = evaluateVaccinationRefund({ invoiceStatus: invoice.status, itemStatus: l.itemStatus, lineNet: l.lineNet, refundedAmount: l.refunded });
          return {
            orderItemId: l.orderItemId,
            name: l.name,
            amount: verdict.refundable ? verdict.amount : Math.max(0, l.lineNet - l.refunded),
            itemStatus: l.itemStatus,
            notGivenReason: l.notGivenReason,
            refundable: verdict.refundable,
            blockedReason: verdict.refundable ? null : verdict.reason,
            blockedLabel: verdict.refundable ? null : VACCINATION_REFUND_BLOCKED_LABELS[verdict.reason],
          };
        }),
        methods,
      };
    });
  }

  async refund(tenantId: string, branchId: string, actorId: string, encounterId: string, dto: VaccinationRefundRequest, meta: RequestMeta): Promise<InvoiceDto> {
    // Port tự mở transaction → đọc TRƯỚC transaction chính (CLAUDE.md, #264).
    const ctx = await this.invoiceRefundService.resolveRefundContext(tenantId, branchId, actorId);

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      // Xếp hàng mọi thao tác hoàn trên CÙNG một hoá đơn trước khi đọc — cùng khuôn hoàn thuốc (#203).
      await this.invoiceRepository.lockForRefund(tx, tenantId, dto.invoiceId);
      const { invoice, lines } = await this.load(tx, tenantId, branchId, encounterId, dto.invoiceId);
      // Phiên bản cũ → 409 ngay, trước mọi kiểm tra khác (cùng khuôn refundItems).
      if (invoice.version !== dto.invoiceVersion) throw new ConcurrentModificationError();

      const byId = new Map(lines.map((l) => [l.orderItemId, l]));
      const selected: { line: VaccinationLine; amount: number }[] = [];
      for (const id of new Set(dto.orderItemIds)) {
        const line = byId.get(id);
        if (!line) throw new BadRequestException('Mũi tiêm không thuộc hoá đơn này.');
        const verdict = evaluateVaccinationRefund({ invoiceStatus: invoice.status, itemStatus: line.itemStatus, lineNet: line.lineNet, refundedAmount: line.refunded });
        if (!verdict.refundable) {
          const label = VACCINATION_REFUND_BLOCKED_LABELS[verdict.reason];
          throw new VaccinationRefundBlockedError(`"${line.name}" không hoàn được: ${label.charAt(0).toLowerCase()}${label.slice(1)}.`);
        }
        selected.push({ line, amount: verdict.amount });
      }

      const itemNames = `Không tiêm được: ${selected.map((s) => s.line.name).join(', ')}`;
      // Lý do thu ngân nhập phải còn nguyên khi danh sách mũi dài → cắt phần tên mũi, không cắt lý do.
      const reason = dto.reason ? `${itemNames.slice(0, 500 - dto.reason.length - 2)}. ${dto.reason}` : itemNames.slice(0, 500);
      await this.invoiceRefundService.refundServiceLinesInTx(
        tx,
        ctx,
        invoice,
        selected.map((s) => ({ invoiceLineId: s.line.lineId, quantity: s.line.quantity, amount: s.amount })),
        reason,
        meta,
        { method: dto.method, walletNote: 'Hoàn tiền mũi tiêm không thực hiện', auditAction: 'invoice.vaccination_refunded' },
      );

      const updated = await this.invoiceRepository.findByIdWithLines(tx, tenantId, branchId, invoice.id);
      return toInvoiceResponse(updated!);
    });
  }

  // ---------------------------------------------------------------------------------------------

  /** Hoá đơn + các dòng tiêm lẻ của nó. Hoá đơn không thuộc lượt khám trên URL / chi nhánh khác → 404 (không lộ tồn tại). */
  private async load(tx: Prisma.TransactionClient, tenantId: string, branchId: string, encounterId: string, invoiceId: string): Promise<{ invoice: InvoiceWithLines; lines: VaccinationLine[] }> {
    const invoice = await this.invoiceRepository.findByIdWithLines(tx, tenantId, branchId, invoiceId);
    if (!invoice || invoice.encounterId !== encounterId) throw new NotFoundException();

    const nets = allocateInvoiceDueToLines({
      totalAmount: Number(invoice.totalAmount),
      discountType: invoice.discountType,
      discountValue: invoice.discountValue !== null ? Number(invoice.discountValue) : null,
      lines: invoice.lines.map((l) => ({ lineTotal: Number(l.lineTotal), discountType: l.discountType, discountValue: l.discountValue !== null ? Number(l.discountValue) : null })),
    });
    const refundedByLine = new Map<string, number>();
    for (const refund of invoice.refunds) {
      for (const rl of refund.lines) refundedByLine.set(rl.invoiceLineId, (refundedByLine.get(rl.invoiceLineId) ?? 0) + Number(rl.amount));
    }

    const lines: VaccinationLine[] = [];
    invoice.lines.forEach((line, index) => {
      if (line.sourceVaccinationOrderItemId === null || line.sourceVaccinationOrderItem === null) return;
      lines.push({
        lineId: line.id,
        orderItemId: line.sourceVaccinationOrderItemId,
        name: line.examTypeName,
        quantity: line.quantity,
        lineNet: nets[index] ?? 0,
        refunded: refundedByLine.get(line.id) ?? 0,
        itemStatus: line.sourceVaccinationOrderItem.status as VaccinationRefundItemStatus,
        notGivenReason: line.sourceVaccinationOrderItem.notGivenReason as VaccinationNotGivenReason | null,
      });
    });
    return { invoice, lines };
  }
}
