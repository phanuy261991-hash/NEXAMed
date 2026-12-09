import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

export interface GrowthPatientRow {
  dob: Date;
  gender: string | null;
  gestationalAgeWeeks: number | null;
}

export interface GrowthMeasurementRow {
  vitalSignId: string;
  encounterId: string;
  encounterNo: string | null;
  branchId: string;
  branchName: string;
  measuredAt: Date;
  weightGram: number | null;
  heightMm: number | null;
  headCircumferenceMm: number | null;
}

/**
 * Đọc dữ liệu cho biểu đồ tăng trưởng WHO (gói Nhi N2, docs/DECISIONS.md #332) — chỗ DUY NHẤT gọi Prisma cho module này, CHỈ ĐỌC. Dữ liệu đi theo BỆNH NHÂN (chung cả công ty): lọc `tenantId`,
 * không lọc chi nhánh; mỗi số đo mang tên chi nhánh của lượt khám (sinh hiệu kế thừa chi nhánh qua `encounter`).
 */
@Injectable()
export class GrowthRepository {
  /** Hồ sơ cần cho việc tính (ngày sinh, giới tính, tuổi thai từ Tiền sử sinh); null = bệnh nhân không có trong công ty. */
  async findPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<GrowthPatientRow | null> {
    const patient = await tx.patient.findFirst({ where: { tenantId, id: patientId, deletedAt: null }, select: { dob: true, gender: true } });
    if (!patient) return null;
    const birth = await tx.patientBirthHistory.findFirst({ where: { tenantId, patientId, deletedAt: null }, select: { gestationalAgeWeeks: true } });
    return { dob: patient.dob, gender: patient.gender, gestationalAgeWeeks: birth?.gestationalAgeWeeks ?? null };
  }

  /** Số đo có ít nhất một chỉ số (cân nặng, chiều cao hoặc vòng đầu) qua mọi lượt khám CÒN HIỆU LỰC (bỏ lượt huỷ/không đến), mọi chi nhánh, mới nhất trước. */
  async listMeasurements(tx: Prisma.TransactionClient, tenantId: string, patientId: string, limit: number): Promise<GrowthMeasurementRow[]> {
    const rows = await tx.vitalSign.findMany({
      where: {
        tenantId,
        deletedAt: null,
        OR: [{ weightGram: { not: null } }, { heightMm: { not: null } }, { headCircumferenceMm: { not: null } }],
        encounter: { tenantId, patientId, deletedAt: null, status: { notIn: ['CANCELLED', 'NO_SHOW'] } },
      },
      orderBy: { measuredAt: 'desc' },
      take: limit,
      select: {
        id: true,
        measuredAt: true,
        weightGram: true,
        heightMm: true,
        headCircumferenceMm: true,
        encounter: { select: { id: true, encounterNo: true, branchId: true, branch: { select: { name: true } } } },
      },
    });
    return rows.map((r) => ({
      vitalSignId: r.id,
      encounterId: r.encounter.id,
      encounterNo: r.encounter.encounterNo,
      branchId: r.encounter.branchId,
      branchName: r.encounter.branch.name,
      measuredAt: r.measuredAt,
      weightGram: r.weightGram,
      heightMm: r.heightMm,
      headCircumferenceMm: r.headCircumferenceMm,
    }));
  }
}
