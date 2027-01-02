import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  ConcurrentModificationError,
  countByMaternityService,
  getVietnamDateString,
  MaternityPackConflictError,
  MaternityPackStateError,
  maternityServiceKey,
  planMaternityItemChange,
  planMaternityPackSwitch,
  type MaternityChangeResult,
  type MaternityPackPlan,
} from '@nexamed/core';
import type { CancelMaternityPackChangeRequest, MaternityPackChangePreview, MaternityPackChangePreviewRequest, MaternityPackChangeRequest, MaternityPackChangeResponse, MaternityPackDetail } from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { InvoiceRepository } from '../billing/invoice.repository';
import { MaternityCatalogService } from './maternity-catalog.service';
import { planOf, stageOf, usedByItem } from './maternity-pack-detail';
import { MaternityPackPaymentService } from './maternity-pack-payment.service';
import { MaternityPackSaleService, type MaternityActor } from './maternity-pack-sale.service';
import { MaternityPackRepository, type MaternityPackRow } from './maternity-pack.repository';

type Tx = Prisma.TransactionClient;

/** Đổi gói và đổi lượt chưa dùng (docs/DECISIONS.md #369): đắt hơn thì tạo phiếu thu thêm, thu xong mới áp; rẻ hơn hoặc bằng thì áp ngay và giữ nguyên giá gói. */
@Injectable()
export class MaternityPackChangeService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly packs: MaternityPackRepository,
    private readonly sales: MaternityPackSaleService,
    private readonly catalog: MaternityCatalogService,
    private readonly payments: MaternityPackPaymentService,
    private readonly invoices: InvoiceRepository,
  ) {}

  preview(actor: MaternityActor, id: string, dto: MaternityPackChangePreviewRequest): Promise<MaternityPackChangePreview> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const pack = await this.requireChangeable(tx, actor, id);
      const result = await this.plan(tx, actor.tenantId, pack, dto);
      if (!result.ok) return { blockedReason: result.reason, newAmount: 0, oldAmount: 0, chargeAmount: 0, rows: [] };
      return { blockedReason: null, newAmount: result.newAmount, oldAmount: result.oldAmount, chargeAmount: result.charge, rows: this.compare(pack, result.plan) };
    });
  }

  change(actor: MaternityActor, id: string, dto: MaternityPackChangeRequest): Promise<MaternityPackChangeResponse> {
    const { tenantId, userId } = actor;
    return this.sales.write(actor, async (tx, settings) => {
      const pack = await this.requireChangeable(tx, actor, id);
      if (pack.version !== dto.version) throw new ConcurrentModificationError();
      const result = await this.plan(tx, tenantId, pack, dto);
      if (!result.ok) throw new MaternityPackConflictError(result.reason);
      const from = dto.kind === 'ITEM' ? pack.items.find((i) => i.id === dto.itemId)!.name : pack.name;
      const to = dto.kind === 'ITEM' ? result.plan.items.find((i) => maternityServiceKey(i) === maternityServiceKey(dto.to))!.name : result.plan.name;
      const summary = dto.kind === 'ITEM' ? `Đổi ${dto.quantity} lượt ${from} sang ${to}` : `Đổi ${from} sang ${to}`;
      const pays = result.charge > 0;
      const changeId = await this.packs.createChange(tx, tenantId, userId, { packId: id, kind: dto.kind, summary, charge: result.charge, plan: result.plan, before: pays ? null : planOf(pack), reason: dto.reason });
      const invoice = pays ? await this.invoices.createMaternityPackInvoice(tx, tenantId, userId, { packId: id, changeId, branchId: pack.branchId, patientId: pack.patientId, packNo: pack.packNo, name: `Thu thêm: ${summary}`, amount: BigInt(result.charge) }) : null;
      if (pays) {
        if ((await this.packs.patch(tx, tenantId, id, pack.version, 'PAID', userId, {})) === 0) throw new MaternityPackStateError();
      } else await this.payments.applyPlan(tx, tenantId, pack, result.plan, userId, 'Gói mới không đủ số lượt đã dùng.');
      await this.sales.audit(tx, actor, pays ? 'maternity_pack.change_requested' : 'maternity_pack.changed', id, { changeId, summary, chargeAmount: result.charge, reason: dto.reason });
      return { pack: await this.sales.view(tx, actor, (await this.packs.findById(tx, tenantId, id))!, settings), invoiceId: invoice?.id ?? null };
    });
  }

  /** Bỏ lần đổi đang chờ thu thêm: phiếu thu thêm huỷ theo, gói giữ nguyên. */
  cancel(actor: MaternityActor, id: string, dto: CancelMaternityPackChangeRequest): Promise<MaternityPackDetail> {
    const { tenantId, userId } = actor;
    return this.sales.write(actor, async (tx, settings) => {
      const pack = await this.sales.lockAtBranch(tx, actor, id);
      const change = pack.changes[0];
      if (pack.status !== 'PAID' || !change) throw new MaternityPackStateError();
      if ((await this.packs.patch(tx, tenantId, id, dto.version, 'PAID', userId, {})) === 0) throw new ConcurrentModificationError();
      await this.cancelPending(tx, tenantId, change.id, userId, 'MANUAL');
      await this.sales.audit(tx, actor, 'maternity_pack.change_cancelled', id, { changeId: change.id, reason: dto.reason });
      return this.sales.view(tx, actor, (await this.packs.findById(tx, tenantId, id))!, settings);
    });
  }

  async cancelPending(tx: Tx, tenantId: string, changeId: string, actorId: string, source: 'MANUAL' | 'PACK_REFUND'): Promise<void> {
    if ((await this.packs.patchChange(tx, tenantId, changeId, 'PENDING_PAYMENT', actorId, { status: 'CANCELLED', cancelledAt: new Date(), cancelledBy: actorId, cancelSource: source })) === 0) throw new MaternityPackStateError();
    if ((await this.invoices.cancelMaternityPackInvoice(tx, tenantId, actorId, { changeId })) === 0) throw new MaternityPackStateError();
  }

  private async requireChangeable(tx: Tx, actor: MaternityActor, id: string): Promise<MaternityPackRow> {
    const pack = await this.sales.lockAtBranch(tx, actor, id);
    if (stageOf(pack, getVietnamDateString()) !== 'ACTIVE') throw new MaternityPackStateError();
    if (pack.changes.length > 0) throw new MaternityPackConflictError('Gói đang có một lần đổi chờ thu thêm. Thu hoặc huỷ lần đổi đó trước.');
    return pack;
  }

  private async plan(tx: Tx, tenantId: string, pack: MaternityPackRow, dto: MaternityPackChangePreviewRequest): Promise<MaternityChangeResult> {
    const current = planOf(pack);
    const used = usedByItem(pack);
    if (dto.kind === 'ITEM') {
      const service = (await this.catalog.load(tx, tenantId, [dto.to])).get(maternityServiceKey(dto.to));
      if (!service?.isActive) return { ok: false, reason: 'Dịch vụ này đã ngừng dùng hoặc thuộc gói chức năng chưa bật, chọn dịch vụ khác.' };
      return planMaternityItemChange(current, used, pack.items.findIndex((i) => i.id === dto.itemId), dto.quantity, service);
    }
    if (dto.templateId === pack.templateId && !pack.isCustomized) return { ok: false, reason: 'Người bệnh đang dùng đúng gói này.' };
    const next = await this.sales.compute(tx, tenantId, await this.sales.requireTemplate(tx, tenantId, dto.templateId, true), { extraDiscountPercent: 0 }, true);
    // `strict` ở trên bảo đảm mọi dòng đã có giá.
    return planMaternityPackSwitch(current, used, next as MaternityPackPlan);
  }

  private compare(pack: MaternityPackRow, plan: MaternityPackPlan): MaternityPackChangePreview['rows'] {
    const current = planOf(pack);
    const usedCounts = usedByItem(pack);
    const before = countByMaternityService(current.items, (i) => current.items[i]!.quantity);
    const after = countByMaternityService(plan.items, (i) => plan.items[i]!.quantity);
    const used = countByMaternityService(current.items, (i) => usedCounts[i]!);
    const names = new Map([...current.items, ...plan.items].map((i) => [maternityServiceKey(i), i.name]));
    return [...names].map(([key, name]) => ({ name, used: used.get(key) ?? 0, before: before.get(key) ?? 0, after: after.get(key) ?? 0, remaining: (after.get(key) ?? 0) - (used.get(key) ?? 0) }));
  }
}
