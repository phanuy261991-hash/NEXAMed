import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { MaternityPackConflictError, MaternityPackStateError } from '@nexamed/core';
import type { PatientMaternityPack, ReleaseMaternityUsageRequest } from '@nexamed/shared';
import { InvoiceRepository, type InvoiceLineToCreate } from '../billing/invoice.repository';
import { ClinicalOrderRepository } from '../clinical-order/clinical-order.repository';
import { MaternityPackSaleService, type MaternityActor } from './maternity-pack-sale.service';
import { MaternityPackRepository, type MaternityUsageRow } from './maternity-pack.repository';

type Tx = Prisma.TransactionClient;
const OPEN_ENCOUNTER = ['CHECKED_IN', 'IN_CONSULTATION'];

/** Chuyển một dòng đã tính vào gói sang thu lẻ, hoặc trả lượt khi người bệnh không làm (docs/DECISIONS.md #369). Làm ở chi nhánh đang khám; tiền thu lẻ thuộc chi nhánh đó. */
@Injectable()
export class MaternityPackUsageService {
  constructor(
    private readonly packs: MaternityPackRepository,
    private readonly sales: MaternityPackSaleService,
    private readonly invoices: InvoiceRepository,
    private readonly orders: ClinicalOrderRepository,
  ) {}

  charge(actor: MaternityActor, usageId: string, dto: ReleaseMaternityUsageRequest): Promise<PatientMaternityPack> {
    return this.release(actor, usageId, dto.reason, 'CHARGED', async (tx, usage) => {
      const { tenantId, branchId, userId } = actor;
      if (usage.serviceItem) {
        const item = usage.serviceItem;
        // Lượt khám toàn dịch vụ trong gói thì chưa có hoá đơn khám.
        if (!(await this.invoices.findByEncounterId(tx, tenantId, branchId, usage.encounterId))) {
          await this.invoices.createFromServiceItems(tx, tenantId, userId, usage.encounterId, [item]);
          return;
        }
        if (item.examTypePrice === null || item.examTypePrice === 0n) return;
        await this.attach(tx, actor, usage.encounterId, { sourceServiceItemId: item.id, examTypeCode: item.examTypeCode, examTypeName: item.examTypeName, unitPrice: item.examTypePrice, quantity: item.quantity, lineTotal: item.examTypePrice * BigInt(item.quantity) });
        return;
      }
      const item = usage.orderItem!;
      if (item.status === 'CANCELLED') throw new MaternityPackStateError();
      if (item.unitPrice === null) return;
      await this.attach(tx, actor, usage.encounterId, { sourceOrderItemId: item.id, examTypeCode: item.code ?? '', examTypeName: item.name, unitPrice: item.unitPrice, quantity: item.quantity, lineTotal: item.unitPrice * BigInt(item.quantity) });
    });
  }

  /** Trả lượt: chỉ dòng chỉ định chưa làm, dòng đó chuyển thành "khách không làm". */
  returnUsage(actor: MaternityActor, usageId: string, dto: ReleaseMaternityUsageRequest): Promise<PatientMaternityPack> {
    return this.release(actor, usageId, dto.reason, 'RETURNED', async (tx, usage) => {
      if (!usage.orderItem) throw new MaternityPackConflictError('Dịch vụ khám không trả lượt riêng được. Huỷ lượt khám thì lượt tự trả về gói.');
      const count = await this.orders.markDeclined(tx, actor.tenantId, [usage.orderItem.id], { reasonCode: null, note: dto.reason, actorId: actor.userId, at: new Date() });
      if (count === 0) throw new MaternityPackConflictError('Dịch vụ này đã lấy mẫu hoặc đã làm nên không trả lượt được.');
    });
  }

  private async release(actor: MaternityActor, usageId: string, reason: string, kind: 'CHARGED' | 'RETURNED', apply: (tx: Tx, usage: MaternityUsageRow) => Promise<void>): Promise<PatientMaternityPack> {
    const { tenantId, branchId, userId } = actor;
    const usage = await this.sales.write(actor, async (tx) => {
      const found = await this.packs.findUsage(tx, tenantId, usageId);
      if (!found || found.encounter.branchId !== branchId) throw new NotFoundException('Không tìm thấy lượt gói thai sản này.');
      await this.packs.lock(tx, tenantId, found.packId);
      // Đọc lại dưới khoá: người khác có thể vừa trả lượt hoặc huỷ gói.
      const current = (await this.packs.findUsage(tx, tenantId, usageId))!;
      if (current.releasedAt || current.pack.status !== 'PAID') throw new MaternityPackStateError();
      if (!OPEN_ENCOUNTER.includes(current.encounter.status)) throw new ForbiddenException({ code: 'ENCOUNTER_CLOSED', message: 'Lượt khám đã kết thúc nên không đổi cách thanh toán được nữa.' });
      const held = await this.packs.listHeldOfSources(tx, tenantId, [(current.sourceServiceItemId ?? current.sourceOrderItemId)!]);
      await this.packs.releaseUsages(tx, tenantId, held.map((u) => u.id), userId, kind, reason);
      await apply(tx, current);
      await this.sales.audit(tx, actor, kind === 'CHARGED' ? 'maternity_pack.usage_charged' : 'maternity_pack.usage_released', current.packId, { encounterId: current.encounterId, count: held.length, reason });
      return current;
    });
    return this.sales.forPatient(actor, usage.pack.patientId, usage.encounterId);
  }

  private attach(tx: Tx, actor: MaternityActor, encounterId: string, line: InvoiceLineToCreate): Promise<void> {
    return this.invoices.attachEncounterLines(tx, actor.tenantId, actor.branchId, actor.userId, encounterId, [line]);
  }
}
