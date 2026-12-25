import { Injectable } from '@nestjs/common';
import type { PatientImmunizationProfile, Prisma } from '@prisma/client';

export type ImmunizationProfileData = Pick<
  Prisma.PatientImmunizationProfileUncheckedCreateInput,
  | 'permanentAddress'
  | 'hometown'
  | 'birthPlace'
  | 'birthRegistrationPlace'
  | 'fatherName'
  | 'fatherBirthYear'
  | 'fatherNationalIdEnc'
  | 'motherName'
  | 'motherBirthYear'
  | 'motherNationalIdEnc'
>;

/** Thông tin tiêm chủng quốc gia của bệnh nhân (docs/DECISIONS.md #353), chung cả công ty, mỗi bệnh nhân tối đa một dòng chưa xoá. Chỗ DUY NHẤT gọi Prisma cho bảng này. */
@Injectable()
export class PatientImmunizationProfileRepository {
  findByPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<PatientImmunizationProfile | null> {
    return tx.patientImmunizationProfile.findFirst({ where: { tenantId, patientId, deletedAt: null } });
  }

  async create(tx: Prisma.TransactionClient, tenantId: string, patientId: string, actorId: string, data: ImmunizationProfileData): Promise<void> {
    await tx.patientImmunizationProfile.create({ data: { ...data, tenantId, patientId, createdBy: actorId, updatedBy: actorId } });
  }

  async updateIfVersionMatches(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, data: ImmunizationProfileData): Promise<number> {
    const r = await tx.patientImmunizationProfile.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null },
      data: { ...data, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Gộp hồ sơ: chuyển sang hồ sơ đích CHỈ khi đích chưa có. */
  async moveIfTargetEmpty(tx: Prisma.TransactionClient, tenantId: string, fromPatientId: string, toPatientId: string, actorId: string): Promise<boolean> {
    if (await this.findByPatient(tx, tenantId, toPatientId)) return false;
    const r = await tx.patientImmunizationProfile.updateMany({
      where: { tenantId, patientId: fromPatientId, deletedAt: null },
      data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count > 0;
  }
}
