import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

export interface BirthHistoryRow {
  id: string;
  patientId: string;
  gestationalAgeWeeks: number | null;
  deliveryMethod: string | null;
  birthWeightGram: number | null;
  birthLengthMm: number | null;
  birthHeadCircumferenceMm: number | null;
  apgar1: number | null;
  apgar5: number | null;
  note: string | null;
  updatedAt: Date;
  version: number;
}

/** Giá trị đã chuẩn hoá để ghi: khoá có mặt = đặt giá trị (kể cả `null` = xoá), khoá vắng = giữ nguyên. */
export type BirthHistoryData = Partial<Omit<BirthHistoryRow, 'id' | 'patientId' | 'updatedAt' | 'version'>>;

/**
 * Tiền sử sinh (gói Nhi N1, docs/DECISIONS.md #330) — chỗ DUY NHẤT gọi Prisma cho bảng `patient_birth_history`. Dữ liệu theo BỆNH NHÂN nên dùng chung
 * cả công ty: chỉ lọc `tenantId`, không có chi nhánh. Mỗi bệnh nhân tối đa một dòng chưa xoá (unique một phần ở CSDL).
 */
@Injectable()
export class PatientBirthHistoryRepository {
  findByPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<BirthHistoryRow | null> {
    return tx.patientBirthHistory.findFirst({ where: { tenantId, patientId, deletedAt: null } });
  }

  create(tx: Prisma.TransactionClient, tenantId: string, patientId: string, actorId: string, data: BirthHistoryData): Promise<BirthHistoryRow> {
    return tx.patientBirthHistory.create({ data: { tenantId, patientId, ...data, createdBy: actorId, updatedBy: actorId } });
  }

  /** `updateMany` + kiểm `count` để có `version = ?` trong cùng WHERE (optimistic locking). */
  async updateIfVersionMatches(
    tx: Prisma.TransactionClient,
    tenantId: string,
    patientId: string,
    id: string,
    expectedVersion: number,
    actorId: string,
    data: BirthHistoryData,
  ): Promise<number> {
    const result = await tx.patientBirthHistory.updateMany({
      where: { tenantId, patientId, id, version: expectedVersion, deletedAt: null },
      data: { ...data, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Gộp hồ sơ (PAT-04): chuyển tiền sử sinh của hồ sơ nguồn sang hồ sơ đích CHỈ khi đích chưa có (mỗi bệnh nhân một dòng). Trả `true` nếu đã chuyển. */
  async moveIfTargetEmpty(tx: Prisma.TransactionClient, tenantId: string, fromPatientId: string, toPatientId: string, actorId: string): Promise<boolean> {
    const targetHas = await this.findByPatient(tx, tenantId, toPatientId);
    if (targetHas) return false;
    const result = await tx.patientBirthHistory.updateMany({
      where: { tenantId, patientId: fromPatientId, deletedAt: null },
      data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count > 0;
  }

  /** Loại phòng khám của chi nhánh (cùng cách `EncounterRepository.create` đóng dấu chuyên khoa). Không có chi nhánh → danh sách rỗng. */
  async findEnabledSpecialties(tx: Prisma.TransactionClient, tenantId: string, branchId: string): Promise<string[]> {
    const branch = await tx.branch.findFirst({ where: { tenantId, id: branchId }, select: { enabledSpecialties: true } });
    return branch?.enabledSpecialties ?? [];
  }
}
