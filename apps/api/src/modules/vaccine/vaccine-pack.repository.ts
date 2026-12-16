import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

/** Gói đã bán + mũi + ngày sinh người tiêm — đủ để kích hoạt gói lúc thu tiền (tính lại ngày dự kiến, hạn dùng). */
export interface VaccinePackForActivation {
  id: string;
  status: string;
  validityMonths: number;
  patient: { dob: Date } | null;
  items: { id: string; vaccineId: string; doseNo: number; plannedDate: Date | null; plannedDateIsManual: boolean }[];
}

/** Luật mũi theo lịch (tuổi tối thiểu, khoảng cách tối thiểu so với mũi trước). */
export interface VaccineDoseRuleRow {
  vaccineId: string;
  doseNo: number;
  minAgeValue: number;
  minAgeUnit: string;
  minIntervalValue: number | null;
  minIntervalUnit: string | null;
}

/**
 * Chỗ DUY NHẤT gọi Prisma cho bảng `vaccine_pack`/`vaccine_pack_item` (gói tiêm đã bán, docs/DECISIONS.md #341 lát 3b). Mọi hàm chạy trong transaction của nơi gọi,
 * lọc `tenant_id`; chuyển trạng thái kèm điều kiện trạng thái hiện tại (trả số dòng, 0 = gói đã đổi trạng thái).
 */
@Injectable()
export class VaccinePackRepository {
  findForActivation(tx: Prisma.TransactionClient, tenantId: string, packId: string): Promise<VaccinePackForActivation | null> {
    return tx.vaccinePack.findFirst({
      where: { tenantId, id: packId, deletedAt: null },
      select: {
        id: true,
        status: true,
        validityMonths: true,
        patient: { select: { dob: true } },
        items: {
          where: { deletedAt: null },
          orderBy: { sortOrder: 'asc' },
          select: { id: true, vaccineId: true, doseNo: true, plannedDate: true, plannedDateIsManual: true },
        },
      },
    });
  }

  findDoseRules(tx: Prisma.TransactionClient, tenantId: string, vaccineIds: string[]): Promise<VaccineDoseRuleRow[]> {
    if (vaccineIds.length === 0) return Promise.resolve([]);
    return tx.vaccineDose.findMany({
      where: { tenantId, vaccineId: { in: vaccineIds }, deletedAt: null },
      select: { vaccineId: true, doseNo: true, minAgeValue: true, minAgeUnit: true, minIntervalValue: true, minIntervalUnit: true },
    });
  }

  /** "Chờ thanh toán" → "Đã thanh toán" + ngày thu + hạn dùng. */
  async markPaid(tx: Prisma.TransactionClient, tenantId: string, packId: string, paidAt: Date, expiresOn: Date, actorId: string): Promise<number> {
    const r = await tx.vaccinePack.updateMany({
      where: { tenantId, id: packId, status: 'PENDING_PAYMENT', deletedAt: null },
      data: { status: 'PAID', paidAt, expiresOn, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Thu nhầm → về "Chờ thanh toán", bỏ ngày thu + hạn dùng (ràng buộc `vaccine_pack_paid_check`). */
  async revertToPending(tx: Prisma.TransactionClient, tenantId: string, packId: string, actorId: string): Promise<number> {
    const r = await tx.vaccinePack.updateMany({
      where: { tenantId, id: packId, status: 'PAID', deletedAt: null },
      data: { status: 'PENDING_PAYMENT', paidAt: null, expiresOn: null, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Hoàn tiền → "Đã hoàn tiền" (giữ ngày thu + hạn dùng để tra cứu). */
  async markRefunded(tx: Prisma.TransactionClient, tenantId: string, packId: string, actorId: string): Promise<number> {
    const r = await tx.vaccinePack.updateMany({
      where: { tenantId, id: packId, status: 'PAID', deletedAt: null },
      data: { status: 'REFUNDED', updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Gộp hồ sơ: chuyển MỌI gói của hồ sơ nguồn (mọi trạng thái, mọi chi nhánh bán) sang hồ sơ đích — gói đi theo người bệnh. */
  async moveAll(tx: Prisma.TransactionClient, tenantId: string, fromPatientId: string, toPatientId: string, actorId: string): Promise<number> {
    const r = await tx.vaccinePack.updateMany({
      where: { tenantId, patientId: fromPatientId, deletedAt: null },
      data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Ghi ngày dự kiến từng mũi (tính lại lúc thu). */
  async setPlannedDates(tx: Prisma.TransactionClient, tenantId: string, packId: string, dates: { id: string; plannedDate: Date; isManual: boolean }[], actorId: string): Promise<void> {
    for (const d of dates) {
      await tx.vaccinePackItem.updateMany({
        where: { tenantId, packId, id: d.id, deletedAt: null },
        data: { plannedDate: d.plannedDate, plannedDateIsManual: d.isManual, updatedBy: actorId, version: { increment: 1 } },
      });
    }
  }
}
