import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  getVietnamDateString,
  VaccinationOrderDraftPendingError,
  VaccinationOrderItemInvalidError,
  type VaccinationOrderEncounterInput,
  type VaccinationOrderEncounterPort,
} from '@nexamed/core';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { InvoiceRepository, type InvoiceLineToCreate } from '../billing/invoice.repository';
import { PricingService } from '../pricing/pricing.service';
import { VaccinationOrderRepository, type VaccinationOrderRow } from './vaccination-order.repository';

const ENCOUNTER_CANCELLED_REASON = 'Huỷ lượt khám';

/**
 * Ký chỉ định tiêm + móc vào vòng đời lượt khám (#341 lát 4a, chủ dự án chốt 17/12/2026: ký và Hoàn tất khám là 2 bước). Chỉ dùng `tx` được truyền, không mở transaction
 * riêng — `EncounterService` gọi qua `VACCINATION_ORDER_ENCOUNTER_PORT` trong transaction Hoàn tất/Huỷ khám. Không phụ thuộc module lượt khám (tránh vòng phụ thuộc).
 */
@Injectable()
export class VaccinationOrderSignerService implements VaccinationOrderEncounterPort {
  constructor(
    private readonly repository: VaccinationOrderRepository,
    private readonly invoices: InvoiceRepository,
    private readonly pricing: PricingService,
  ) {}

  /**
   * Ký phiếu nháp: kiểm lại mũi gói, chốt đơn giá tiêm lẻ (giá hôm nay), ghi dòng tiền vào Thu ngân NGAY (hoá đơn khám UNPAID → cộng vào; không thì hoá đơn "Tiêm chủng"
   * UNPAID của lượt khám; không có nữa → tạo mới). Mũi trong gói 0 đ, không dòng tiền. Nơi gọi đã khoá lượt khám và kiểm phiên bản.
   */
  async sign(tx: Prisma.TransactionClient, input: VaccinationOrderEncounterInput, order: VaccinationOrderRow, meta: RequestMeta): Promise<void> {
    const { tenantId, branchId, encounterId, actorId } = input;
    const items = order.items.filter((i) => i.status === 'ORDERED');
    if (items.length === 0) throw new VaccinationOrderItemInvalidError('Phiếu chưa có mũi nào để ký.');
    for (const item of items) {
      const pack = item.packItem?.pack;
      if (item.kind === 'PACK' && (!pack || (pack.status !== 'PAID' && pack.status !== 'PENDING_PAYMENT'))) {
        throw new VaccinationOrderItemInvalidError(`${item.vaccine.name} mũi ${item.doseNo}: gói ${pack?.packNo ?? ''} không còn dùng được — bỏ mũi này rồi ký lại.`);
      }
    }

    const singles = items.filter((i) => i.kind === 'SINGLE');
    const prices = await this.pricing.resolveDrugBaseUnitPricesWithin(tx, tenantId, getVietnamDateString(), singles.map((i) => i.drugId));
    const lines: InvoiceLineToCreate[] = [];
    for (const item of singles) {
      const price = prices.get(item.drugId) ?? null;
      if (price === null) throw new VaccinationOrderItemInvalidError(`${item.drug.name} chưa có giá bán — nhập giá ở Bảng giá rồi ký lại.`);
      await this.repository.setUnitPrice(tx, tenantId, item.id, BigInt(price), actorId);
      lines.push({
        sourceVaccinationOrderItemId: item.id,
        examTypeCode: item.drug.code,
        examTypeName: `${item.drug.name} · mũi ${item.doseNo}`,
        unitPrice: BigInt(price),
        quantity: 1,
        lineTotal: BigInt(price),
      });
    }

    if ((await this.repository.markSigned(tx, tenantId, order.id, new Date(), actorId, actorId)) === 0) throw new VaccinationOrderItemInvalidError('Phiếu vừa được ký ở nơi khác. Tải lại.');
    if (lines.length > 0) await this.attachInvoiceLines(tx, tenantId, branchId, actorId, encounterId, lines);

    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'vaccination_order.signed',
      entityType: 'vaccination_order',
      entityId: order.id,
      afterJson: {
        orderNo: order.orderNo,
        encounterId,
        items: items.map((i) => ({ id: i.id, kind: i.kind, vaccineId: i.vaccineId, doseNo: i.doseNo, drugId: i.drugId, packItemId: i.packItemId, unitPrice: i.kind === 'SINGLE' ? (prices.get(i.drugId) ?? null) : 0 })),
      },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  async assertNoPendingDraft(txUnknown: unknown, input: VaccinationOrderEncounterInput): Promise<void> {
    const tx = txUnknown as Prisma.TransactionClient;
    await this.repository.lockEncounter(tx, input.tenantId, input.encounterId);
    const draft = await this.repository.findDraft(tx, input.tenantId, input.encounterId);
    if (!draft) return;
    if (draft.items.some((i) => i.status === 'ORDERED')) throw new VaccinationOrderDraftPendingError();
    await this.repository.discardDraft(tx, input.tenantId, input.encounterId, input.actorId, 'EMPTY');
  }

  async releaseForCancelledEncounter(txUnknown: unknown, input: VaccinationOrderEncounterInput): Promise<void> {
    const tx = txUnknown as Prisma.TransactionClient;
    const { tenantId, encounterId, actorId } = input;
    await this.repository.lockEncounter(tx, tenantId, encounterId);
    await this.repository.discardDraft(tx, tenantId, encounterId, actorId, 'ENCOUNTER_CANCELLED');
    const signed = (await this.repository.listByEncounter(tx, tenantId, encounterId)).filter((o) => o.status === 'SIGNED');
    const ordered = signed.flatMap((o) => o.items.filter((i) => i.status === 'ORDERED'));
    if (ordered.length === 0) return;
    // Hoá đơn chưa thu đã được Huỷ khám đóng trước đó; dòng nằm trên hoá đơn ĐÃ THU giữ nguyên chờ hoàn tiền.
    const paidItemIds = new Set(
      (await this.invoices.findLinesByVaccinationItems(tx, tenantId, ordered.map((i) => i.id)))
        .filter((l) => l.invoice.status !== 'UNPAID' && l.invoice.status !== 'CANCELLED')
        .map((l) => l.sourceVaccinationOrderItemId),
    );
    const now = new Date();
    for (const item of ordered) {
      if (paidItemIds.has(item.id)) continue;
      await this.repository.cancelItem(tx, tenantId, item.id, actorId, ENCOUNTER_CANCELLED_REASON, now);
    }
  }

  /** Cùng khuôn tiền chỉ định CLS: hoá đơn khám UNPAID → hoá đơn "Tiêm chủng" UNPAID → tạo mới; thử lại 1 lần khi version lệch. */
  private async attachInvoiceLines(tx: Prisma.TransactionClient, tenantId: string, branchId: string, actorId: string, encounterId: string, lines: InvoiceLineToCreate[]): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const service = await this.invoices.findByEncounterId(tx, tenantId, branchId, encounterId);
      const target = service && service.status === 'UNPAID' ? service : await this.invoices.findOpenVaccinationInvoiceForEncounter(tx, tenantId, encounterId);
      if (!target) break;
      if ((await this.invoices.appendLines(tx, tenantId, target.id, target.version, actorId, lines)) > 0) return;
    }
    await this.invoices.createInvoiceWithLines(tx, tenantId, actorId, encounterId, 'VACCINATION', lines);
  }
}
