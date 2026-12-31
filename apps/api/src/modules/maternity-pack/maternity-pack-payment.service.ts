import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { MaternityPackConflictError, MaternityPackStateError, relinkMaternityUsages, type MaternityPackPlan } from '@nexamed/core';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { planOf } from './maternity-pack-detail';
import { MaternityPackRepository, serviceOf, type MaternityPackRow } from './maternity-pack.repository';

type Tx = Prisma.TransactionClient;

/** Trạng thái gói theo tiền (docs/DECISIONS.md #369): Thu ngân gọi qua `MaternityPackPort` trong cùng transaction thu và huỷ thu; sai trạng thái thì cả thao tác tiền lùi theo. */
@Injectable()
export class MaternityPackPaymentService {
  constructor(private readonly repository: MaternityPackRepository) {}

  async onPaid(tx: Tx, tenantId: string, packId: string, paidAt: Date, actorId: string): Promise<void> {
    const pack = await this.requirePack(tx, tenantId, packId, 'PENDING_PAYMENT');
    if ((await this.repository.patch(tx, tenantId, packId, pack.version, 'PENDING_PAYMENT', actorId, { status: 'PAID', paidAt })) === 0) throw new MaternityPackStateError();
    await this.audit(tx, tenantId, actorId, 'maternity_pack.paid', packId, { status: 'PAID', totalAmount: Number(pack.totalAmount) });
  }

  /** Thu nhầm: gói về chờ thu, tính lại hạn giữ từ hôm nay. */
  async onPaymentReverted(tx: Tx, tenantId: string, packId: string, actorId: string): Promise<void> {
    const pack = await this.requirePack(tx, tenantId, packId, 'PAID');
    if (pack.usages.length > 0) throw new MaternityPackConflictError('Gói đã dùng lượt nên không huỷ thu được. Muốn trả tiền, dùng nút Huỷ gói ở màn Gói thai sản.');
    if (await this.repository.findLatestChange(tx, tenantId, packId)) throw new MaternityPackConflictError('Gói đã có lần đổi nên không huỷ thu được. Muốn trả tiền, dùng nút Huỷ gói ở màn Gói thai sản.');
    if ((await this.repository.patch(tx, tenantId, packId, pack.version, 'PAID', actorId, { status: 'PENDING_PAYMENT', paidAt: null, confirmedAt: new Date() })) === 0) throw new MaternityPackStateError();
    await this.audit(tx, tenantId, actorId, 'maternity_pack.payment_reverted', packId, { status: 'PENDING_PAYMENT' });
  }

  async onChangePaid(tx: Tx, tenantId: string, changeId: string, paidAt: Date, actorId: string): Promise<void> {
    const { pack, change } = await this.requireChange(tx, tenantId, changeId, 'PENDING_PAYMENT');
    const before = planOf(pack);
    await this.applyPlan(tx, tenantId, pack, change.planJson as unknown as MaternityPackPlan, actorId, 'Gói đã dùng thêm lượt nên không đổi được nữa. Huỷ lần đổi rồi làm lại.');
    if ((await this.repository.patchChange(tx, tenantId, changeId, 'PENDING_PAYMENT', actorId, { status: 'APPLIED', appliedAt: paidAt, beforeJson: before as unknown as Prisma.InputJsonValue })) === 0) throw new MaternityPackStateError();
    await this.audit(tx, tenantId, actorId, 'maternity_pack.changed', pack.id, { changeId, chargeAmount: Number(change.chargeAmount) });
  }

  async onChangePaymentReverted(tx: Tx, tenantId: string, changeId: string, actorId: string): Promise<void> {
    const { pack, change } = await this.requireChange(tx, tenantId, changeId, 'APPLIED');
    if ((await this.repository.findLatestChange(tx, tenantId, pack.id))?.id !== changeId) throw new MaternityPackConflictError('Gói đã đổi tiếp sau lần này nên không huỷ thu được.');
    await this.applyPlan(tx, tenantId, pack, change.beforeJson as unknown as MaternityPackPlan, actorId, 'Đã dùng lượt của dịch vụ mới đổi nên không huỷ thu được.');
    if ((await this.repository.patchChange(tx, tenantId, changeId, 'APPLIED', actorId, { status: 'PENDING_PAYMENT', appliedAt: null })) === 0) throw new MaternityPackStateError();
    await this.audit(tx, tenantId, actorId, 'maternity_pack.change_reverted', pack.id, { changeId });
  }

  /** Thay toàn bộ nội dung gói theo `plan` rồi nối lại các lượt đã dùng. `pack` phải vừa đọc dưới khoá. */
  async applyPlan(tx: Tx, tenantId: string, pack: MaternityPackRow, plan: MaternityPackPlan, actorId: string, blocked: string): Promise<void> {
    const links = relinkMaternityUsages(plan.items, pack.usages.map((u) => ({ ...serviceOf(u.item), fromWeek: u.item.fromWeek, postpartum: u.item.isPostpartum })));
    if (!links) throw new MaternityPackConflictError(blocked);
    const { count, itemIds } = await this.repository.savePlan(tx, tenantId, pack.id, pack.version, 'PAID', actorId, plan);
    if (count === 0) throw new MaternityPackStateError();
    await this.repository.moveUsages(tx, tenantId, actorId, links.map((index, n) => ({ usageId: pack.usages[n]!.id, itemId: itemIds[index]! })));
  }

  private async requirePack(tx: Tx, tenantId: string, packId: string, status: string): Promise<MaternityPackRow> {
    const pack = await this.repository.lock(tx, tenantId, packId);
    if (pack?.status !== status) throw new MaternityPackStateError();
    return pack;
  }

  private async requireChange(tx: Tx, tenantId: string, changeId: string, status: string) {
    const packId = (await this.repository.findChange(tx, tenantId, changeId))?.packId;
    if (!packId) throw new MaternityPackStateError();
    const pack = await this.requirePack(tx, tenantId, packId, 'PAID');
    const change = (await this.repository.findChange(tx, tenantId, changeId))!;
    if (change.status !== status) throw new MaternityPackStateError();
    return { pack, change };
  }

  private audit(tx: Tx, tenantId: string, actorId: string, action: string, packId: string, afterJson: Prisma.InputJsonValue): Promise<unknown> {
    return writeAuditLog(tx, tenantId, { actorId, action, entityType: 'maternity_pack', entityId: packId, afterJson });
  }
}
