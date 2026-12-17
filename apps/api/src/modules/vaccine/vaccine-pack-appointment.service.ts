import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  VACCINE_APPOINTMENT_BOOKING_PORT,
  getVietnamDateString,
  vietnamDayRange,
  vietnamDayStartUtc,
  type VaccineAppointmentBookingPort,
  type VaccineAppointmentSyncPort,
} from '@nexamed/core';
import type { VaccineAppointmentDosesResponse } from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { VaccinePackRepository } from './vaccine-pack.repository';
import { doseCountsOf, fromDateOnly, toDateOnly } from './vaccine-pack-detail';

/**
 * Lịch hẹn Tiêm chủng cả ngày tự đặt từ gói (docs/DECISIONS.md #341 lát lịch hẹn). Mỗi bệnh nhân mỗi ngày MỘT lịch ở chi nhánh bán gói, gom mọi mũi có ngày dự kiến hôm đó
 * (kể cả mũi của gói khác) — tiếp nhận một lần. Mọi hàm (trừ `backfill`) chạy trong transaction của người gọi; lịch tạo / gỡ qua `VaccineAppointmentBookingPort`.
 *
 * - Thu tiền gói (công tắc BẬT) / bật công tắc: `bookPack` — đặt cho mũi dự kiến từ hôm nay chưa có lịch còn "Đã đặt".
 * - Đổi ngày mũi (hồ sơ hoặc Dời lịch ở màn Lịch hẹn): `moveItems` — mũi đang có lịch chuyển sang lịch của ngày mới; lịch cũ hết mũi thì thành "Đã dời".
 * - Huỷ thu / hoàn gói: `releasePack` — gỡ mũi khỏi lịch; lịch hết mũi thì huỷ kèm lý do.
 */
@Injectable()
export class VaccinePackAppointmentService implements VaccineAppointmentSyncPort {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly packs: VaccinePackRepository,
    @Inject(VACCINE_APPOINTMENT_BOOKING_PORT) private readonly booking: VaccineAppointmentBookingPort,
  ) {}

  /** Đặt lịch cho mũi dự kiến từ hôm nay của gói đã thu. Trả số lịch mới tạo. */
  async bookPack(tx: Prisma.TransactionClient, tenantId: string, packId: string, actorId: string): Promise<number> {
    const pack = await this.packs.findForAppointments(tx, tenantId, packId);
    if (!pack?.patient || pack.status !== 'PAID') return 0;
    const today = getVietnamDateString();
    const byDate = new Map<string, string[]>();
    for (const item of pack.items) {
      if (!item.plannedDate || item.appointment?.status === 'SCHEDULED') continue;
      const date = toDateOnly(item.plannedDate);
      if (date < today) continue;
      byDate.set(date, [...(byDate.get(date) ?? []), item.id]);
    }
    let created = 0;
    for (const [date, itemIds] of byDate) {
      const { id, isNew } = await this.findOrCreateDay(tx, tenantId, pack.branchId, pack.patient, date, actorId);
      if (isNew) created += 1;
      await this.packs.setItemsAppointment(tx, tenantId, itemIds, id, actorId);
    }
    return created;
  }

  /** Sau khi đổi ngày dự kiến: mũi đang có lịch còn "Đã đặt" chuyển sang lịch của ngày mới (ngày đã qua thì chỉ gỡ). Trả id lịch của ngày mới của mũi đầu tiên. */
  async moveItems(tx: Prisma.TransactionClient, tenantId: string, packId: string, changes: readonly { itemId: string; to: string }[], actorId: string): Promise<string | null> {
    const pack = await this.packs.findForAppointments(tx, tenantId, packId);
    if (!pack?.patient) return null;
    const today = getVietnamDateString();
    const oldIds = new Set<string>();
    let firstNewId: string | null = null;
    for (const change of changes) {
      const item = pack.items.find((i) => i.id === change.itemId);
      if (!item?.appointmentId || item.appointment?.status !== 'SCHEDULED') continue;
      oldIds.add(item.appointmentId);
      let newId: string | null = null;
      if (change.to >= today) newId = (await this.findOrCreateDay(tx, tenantId, pack.branchId, pack.patient, change.to, actorId)).id;
      await this.packs.setItemsAppointment(tx, tenantId, [item.id], newId, actorId);
      firstNewId ??= newId;
    }
    for (const id of oldIds) {
      if ((await this.packs.countItemsOnAppointment(tx, tenantId, id)) === 0) await this.booking.retire(tx, tenantId, id, 'RESCHEDULED', null, actorId);
    }
    return firstNewId;
  }

  /** Gói huỷ thu / hoàn tiền: gỡ mọi mũi khỏi lịch còn "Đã đặt"; lịch hết mũi thì huỷ với lý do. */
  async releasePack(tx: Prisma.TransactionClient, tenantId: string, packId: string, reason: string, actorId: string): Promise<void> {
    const pack = await this.packs.findForAppointments(tx, tenantId, packId);
    if (!pack) return;
    const linked = pack.items.filter((i) => i.appointmentId && i.appointment?.status === 'SCHEDULED');
    if (linked.length === 0) return;
    await this.packs.setItemsAppointment(
      tx,
      tenantId,
      linked.map((i) => i.id),
      null,
      actorId,
    );
    for (const id of new Set(linked.map((i) => i.appointmentId as string))) {
      if ((await this.packs.countItemsOnAppointment(tx, tenantId, id)) === 0) await this.booking.retire(tx, tenantId, id, 'CANCELLED', reason, actorId);
    }
  }

  /** `VaccineAppointmentSyncPort` — bật "Tự đặt lịch hẹn thật": đặt bù cho mọi gói đã thu còn hạn. Tự mở MỘT transaction. */
  backfill(tenantId: string, actorId: string): Promise<number> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const packIds = await this.packs.listPaidPackIdsWithUpcomingDoses(tx, tenantId, fromDateOnly(getVietnamDateString()));
      let created = 0;
      for (const packId of packIds) created += await this.bookPack(tx, tenantId, packId, actorId);
      return created;
    });
  }

  /** Mũi của các lịch cả ngày ở chi nhánh trong ngày `date` (dải "Tiêm chủng cả ngày" + panel chi tiết lịch). Quyền `appointment.read`. */
  listDoses(tenantId: string, branchId: string, date: string): Promise<VaccineAppointmentDosesResponse> {
    const { startUtc, endUtc } = vietnamDayRange(date);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rows = await this.packs.listAppointmentDoses(tx, tenantId, branchId, startUtc, endUtc);
      const doseCounts = doseCountsOf(await this.packs.findDoseRules(tx, tenantId, [...new Set(rows.map((r) => r.vaccineId))]));
      const byAppointment = new Map<string, VaccineAppointmentDosesResponse['items'][number]>();
      for (const row of rows) {
        if (!row.appointmentId || !row.pack.patientId || !row.pack.patient) continue;
        let entry = byAppointment.get(row.appointmentId);
        if (!entry) {
          entry = { appointmentId: row.appointmentId, patientId: row.pack.patientId, dob: toDateOnly(row.pack.patient.dob), doses: [] };
          byAppointment.set(row.appointmentId, entry);
        }
        entry.doses.push({
          itemId: row.id,
          packId: row.pack.id,
          packName: row.pack.name,
          vaccineName: row.vaccine.name,
          doseNo: row.doseNo,
          doseCount: doseCounts.get(row.vaccineId) ?? row.doseNo,
          productName: row.drug?.name ?? null,
        });
      }
      return { items: [...byAppointment.values()] };
    });
  }

  private async findOrCreateDay(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    patient: { id: string; fullName: string; phone: string },
    date: string,
    actorId: string,
  ): Promise<{ id: string; isNew: boolean }> {
    const existing = await this.packs.findPatientDayAppointmentId(tx, tenantId, branchId, patient.id, vietnamDayStartUtc(date));
    if (existing) return { id: existing, isNew: false };
    const id = await this.booking.createAllDay(tx, { tenantId, branchId, patientId: patient.id, fullName: patient.fullName, phone: patient.phone, date, actorId });
    return { id, isNew: true };
  }
}
