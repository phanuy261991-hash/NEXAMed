import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { planVaccinePackDates, VaccinePackStateError, vaccinePackExpiresOn, type VaccinePackScheduleItem } from '@nexamed/core';
import type { DoseAgeBound, VaccineIntervalUnit } from '@nexamed/shared';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { VaccinePackRepository } from './vaccine-pack.repository';

/** Cột DATE ↔ `YYYY-MM-DD` (Prisma đọc/ghi DATE dưới dạng nửa đêm UTC). */
const toDateOnly = (date: Date): string => date.toISOString().slice(0, 10);
const fromDateOnly = (date: string): Date => new Date(`${date}T00:00:00.000Z`);

/**
 * Trạng thái gói theo tiền của hoá đơn "Gói tiêm" (docs/DECISIONS.md #341 lát 3b) — Thu ngân gọi qua `VaccinePackBillingPort` trong CÙNG transaction thu/huỷ
 * thu/hoàn. Gói không ở đúng trạng thái → `VaccinePackStateError` (409), cả thao tác tiền lùi theo.
 */
@Injectable()
export class VaccinePackPaymentService {
  constructor(private readonly repository: VaccinePackRepository) {}

  /** Thu đủ: gói "Đã thanh toán", hạn dùng = ngày thu + số tháng của gói, ngày dự kiến từng mũi tính lại từ ngày thu (giữ ngày chỉnh tay còn hợp lệ). */
  async onPaid(tx: Prisma.TransactionClient, tenantId: string, packId: string, paidAt: Date, paidOn: string, actorId: string): Promise<void> {
    const pack = await this.repository.findForActivation(tx, tenantId, packId);
    if (!pack?.patient || pack.status !== 'PENDING_PAYMENT') throw new VaccinePackStateError();

    const rules = await this.repository.findDoseRules(tx, tenantId, [...new Set(pack.items.map((i) => i.vaccineId))]);
    const ruleOf = new Map(rules.map((r) => [`${r.vaccineId}#${r.doseNo}`, r]));
    const scheduleItems: VaccinePackScheduleItem[] = pack.items.map((item) => {
      const rule = ruleOf.get(`${item.vaccineId}#${item.doseNo}`);
      return {
        key: item.id,
        vaccineId: item.vaccineId,
        doseNo: item.doseNo,
        minAge: rule ? { value: rule.minAgeValue, unit: rule.minAgeUnit as DoseAgeBound['unit'] } : null,
        minInterval: rule?.minIntervalValue != null && rule.minIntervalUnit != null ? { value: rule.minIntervalValue, unit: rule.minIntervalUnit as VaccineIntervalUnit } : null,
        manualDate: item.plannedDateIsManual && item.plannedDate ? toDateOnly(item.plannedDate) : null,
      };
    });
    const planned = planVaccinePackDates({ dob: toDateOnly(pack.patient.dob), startDate: paidOn, items: scheduleItems });
    const expiresOn = vaccinePackExpiresOn(paidOn, pack.validityMonths);

    if ((await this.repository.markPaid(tx, tenantId, packId, paidAt, fromDateOnly(expiresOn), actorId)) === 0) throw new VaccinePackStateError();
    await this.repository.setPlannedDates(
      tx,
      tenantId,
      packId,
      [...planned].map(([id, p]) => ({ id, plannedDate: fromDateOnly(p.date), isManual: p.isManual })),
      actorId,
    );
    await writeAuditLog(tx, tenantId, { actorId, action: 'vaccine_pack.paid', entityType: 'vaccine_pack', entityId: packId, afterJson: { status: 'PAID', expiresOn } });
  }

  /** Thu nhầm: gói về "Chờ thanh toán". */
  async onPaymentReverted(tx: Prisma.TransactionClient, tenantId: string, packId: string, actorId: string): Promise<void> {
    if ((await this.repository.revertToPending(tx, tenantId, packId, actorId)) === 0) throw new VaccinePackStateError();
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'vaccine_pack.payment_reverted',
      entityType: 'vaccine_pack',
      entityId: packId,
      beforeJson: { status: 'PAID' },
      afterJson: { status: 'PENDING_PAYMENT' },
    });
  }

  /** Hoàn tiền: gói "Đã hoàn tiền". Chặn khi đã tiêm mũi nào sẽ thêm cùng lát ghi nhận mũi tiêm (chưa có dữ liệu mũi đã tiêm). */
  async onRefunded(tx: Prisma.TransactionClient, tenantId: string, packId: string, actorId: string): Promise<void> {
    if ((await this.repository.markRefunded(tx, tenantId, packId, actorId)) === 0) throw new VaccinePackStateError();
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'vaccine_pack.refunded',
      entityType: 'vaccine_pack',
      entityId: packId,
      beforeJson: { status: 'PAID' },
      afterJson: { status: 'REFUNDED' },
    });
  }
}
