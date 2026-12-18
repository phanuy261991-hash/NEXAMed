import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  CLINIC_CONFIG_READER_PORT,
  planVaccinePackDates,
  VaccinePackChangeLockedError,
  VaccinePackStateError,
  vaccinePackExpiresOn,
  vaccinePackPaidUnitPrice,
  type ClinicConfigReaderPort,
  type VaccinePackScheduleItem,
} from '@nexamed/core';
import type { DoseAgeBound, VaccineIntervalUnit } from '@nexamed/shared';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { VaccinePackRepository } from './vaccine-pack.repository';
import { VaccinePackAppointmentService } from './vaccine-pack-appointment.service';

/** Lý do huỷ lịch hẹn tự đặt khi gói thôi hiệu lực (#341 lát lịch hẹn). */
const APPOINTMENT_CANCEL_REVERTED = 'Gói tiêm về chờ thanh toán (thu nhầm)';
const APPOINTMENT_CANCEL_REFUNDED = 'Gói tiêm đã hoàn tiền';

/** Cột DATE ↔ `YYYY-MM-DD` (Prisma đọc/ghi DATE dưới dạng nửa đêm UTC). */
const toDateOnly = (date: Date): string => date.toISOString().slice(0, 10);
const fromDateOnly = (date: string): Date => new Date(`${date}T00:00:00.000Z`);

/**
 * Trạng thái gói theo tiền của hoá đơn "Gói tiêm" (docs/DECISIONS.md #341 lát 3b) — Thu ngân gọi qua `VaccinePackBillingPort` trong CÙNG transaction thu/huỷ
 * thu/hoàn. Gói không ở đúng trạng thái → `VaccinePackStateError` (409), cả thao tác tiền lùi theo.
 */
@Injectable()
export class VaccinePackPaymentService {
  constructor(
    private readonly repository: VaccinePackRepository,
    private readonly appointments: VaccinePackAppointmentService,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfig: ClinicConfigReaderPort,
  ) {}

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
    // "Tự đặt lịch hẹn thật" (#341 lát lịch hẹn): đặt lịch cả ngày cho từng ngày tiêm, cùng transaction với tiền.
    if (await this.clinicConfig.getVaccineAutoAppointmentInTx(tx, tenantId)) await this.appointments.bookPack(tx, tenantId, packId, actorId);
  }

  /** Thu nhầm: gói về "Chờ thanh toán". Gói đã có lần đổi sản phẩm (chưa huỷ) thì chặn — huỷ đổi / hoàn cả gói trước. */
  async onPaymentReverted(tx: Prisma.TransactionClient, tenantId: string, packId: string, actorId: string): Promise<void> {
    if ((await this.repository.countAdministeredItems(tx, tenantId, packId)) > 0) throw new VaccinePackChangeLockedError('HAS_ADMINISTERED');
    if ((await this.repository.countActiveChanges(tx, tenantId, packId)) > 0) throw new VaccinePackChangeLockedError('PACK_HAS_CHANGES');
    if ((await this.repository.revertToPending(tx, tenantId, packId, actorId)) === 0) throw new VaccinePackStateError();
    await this.appointments.releasePack(tx, tenantId, packId, APPOINTMENT_CANCEL_REVERTED, actorId);
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'vaccine_pack.payment_reverted',
      entityType: 'vaccine_pack',
      entityId: packId,
      beforeJson: { status: 'PAID' },
      afterJson: { status: 'PENDING_PAYMENT' },
    });
  }

  /**
   * Hoàn tiền: gói "Đã hoàn tiền"; lần đổi đã thu thêm → "Đã hoàn" (Thu ngân hoàn phiếu thu thêm cùng lúc), lần đổi chờ thu → huỷ. Gói đã tiêm mũi nào thì
   * chặn (#341 lát 4b) — hoàn phần chưa tiêm làm ở lát hoàn tiền.
   */
  async onRefunded(tx: Prisma.TransactionClient, tenantId: string, packId: string, actorId: string, reason: string): Promise<void> {
    if ((await this.repository.countAdministeredItems(tx, tenantId, packId)) > 0) throw new VaccinePackChangeLockedError('HAS_ADMINISTERED');
    if ((await this.repository.markRefunded(tx, tenantId, packId, actorId)) === 0) throw new VaccinePackStateError();
    const refundedChanges = await this.repository.markChargedChangesRefunded(tx, tenantId, packId, actorId);
    const cancelledChanges = await this.repository.cancelPendingChanges(tx, tenantId, { packId }, { source: 'PACK_REFUND', by: actorId, reason, at: new Date() }, actorId);
    await this.appointments.releasePack(tx, tenantId, packId, APPOINTMENT_CANCEL_REFUNDED, actorId);
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'vaccine_pack.refunded',
      entityType: 'vaccine_pack',
      entityId: packId,
      beforeJson: { status: 'PAID' },
      afterJson: { status: 'REFUNDED', refundedChanges, cancelledChanges },
    });
  }

  /** Thu xong phiếu thu thêm (mục 5c): mũi đổi sang sản phẩm mới, đơn giá ghi = giá đã trả cho mũi. */
  async onChangesPaid(tx: Prisma.TransactionClient, tenantId: string, changeIds: readonly string[], paidAt: Date, actorId: string): Promise<void> {
    const changes = await this.repository.findChangesByIds(tx, tenantId, changeIds);
    if (changes.length !== changeIds.length || changes.some((c) => c.status !== 'PENDING_PAYMENT' || c.pack.status !== 'PAID')) throw new VaccinePackStateError();
    for (const c of changes) {
      const unitPrice = BigInt(vaccinePackPaidUnitPrice(Number(c.fromUnitPrice), Number(c.toUnitPrice)));
      if ((await this.repository.applyItemProduct(tx, tenantId, c.itemId, c.fromDrugId, c.toDrugId, unitPrice, actorId)) === 0) throw new VaccinePackStateError();
      if ((await this.repository.markChangeApplied(tx, tenantId, c.id, paidAt, actorId)) === 0) throw new VaccinePackStateError();
    }
    for (const packId of new Set(changes.map((c) => c.packId))) {
      await this.repository.bumpVersion(tx, tenantId, packId, actorId);
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'vaccine_pack.product_changed',
        entityType: 'vaccine_pack',
        entityId: packId,
        afterJson: { changes: changes.filter((c) => c.packId === packId).map((c) => ({ changeId: c.id, itemId: c.itemId, fromDrugId: c.fromDrugId, toDrugId: c.toDrugId })), paid: true },
      });
    }
  }

  /** Thu nhầm phiếu thu thêm: mũi về sản phẩm + đơn giá cũ, lần đổi về "Chờ thu thêm". Mũi đã đổi tiếp sau lần này thì chặn. */
  async onChangesPaymentReverted(tx: Prisma.TransactionClient, tenantId: string, changeIds: readonly string[], actorId: string): Promise<void> {
    const changes = await this.repository.findChangesByIds(tx, tenantId, changeIds);
    if (changes.length !== changeIds.length || changes.some((c) => c.status !== 'APPLIED' || c.pack.status !== 'PAID')) throw new VaccinePackStateError();
    for (const c of changes) {
      if ((await this.repository.countLaterChanges(tx, tenantId, c.itemId, c.createdAt, changeIds)) > 0) throw new VaccinePackChangeLockedError('LATER_CHANGE');
      if ((await this.repository.applyItemProduct(tx, tenantId, c.itemId, c.toDrugId, c.fromDrugId, c.fromUnitPrice, actorId)) === 0) throw new VaccinePackStateError();
      if ((await this.repository.revertChangeToPending(tx, tenantId, c.id, actorId)) === 0) throw new VaccinePackStateError();
    }
    for (const packId of new Set(changes.map((c) => c.packId))) {
      await this.repository.bumpVersion(tx, tenantId, packId, actorId);
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'vaccine_pack.product_change_reverted',
        entityType: 'vaccine_pack',
        entityId: packId,
        afterJson: { changes: changes.filter((c) => c.packId === packId).map((c) => ({ changeId: c.id, itemId: c.itemId, drugId: c.fromDrugId })) },
      });
    }
  }
}
