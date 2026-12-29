import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

const ENTRY = {
  vitalSigns: { where: { deletedAt: null }, orderBy: { measuredAt: 'desc' }, take: 1 },
  antenatalExams: { where: { deletedAt: null }, take: 1 },
  doctor: { select: { fullName: true } },
  patient: { include: { conditions: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' }, include: { icd10: { select: { nameVi: true } } } } } },
  careEpisode: { include: { datings: { where: { deletedAt: null, method: 'LMP', referenceOn: { not: null } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1 } } },
} satisfies Prisma.EncounterInclude;
export type AntenatalRegisterEntry = Prisma.EncounterGetPayload<{ include: typeof ENTRY }>;

/** Truy vấn của Sổ khám thai (docs/DECISIONS.md #362). Sổ theo CHI NHÁNH: chỉ lượt đã hoàn tất, gắn hồ sơ thai kỳ và có phiếu khám thai ở chi nhánh đang làm việc. */
@Injectable()
export class AntenatalRegisterRepository {
  listEntries(tx: Prisma.TransactionClient, filter: { tenantId: string; branchId: string; startUtc: Date; endUtc: Date; doctorIds?: string[] }, take: number): Promise<AntenatalRegisterEntry[]> {
    const { tenantId, branchId, startUtc, endUtc, doctorIds } = filter;
    return tx.encounter.findMany({
      where: {
        tenantId,
        branchId,
        status: 'COMPLETED',
        deletedAt: null,
        checkedInAt: { gte: startUtc, lt: endUtc },
        careEpisode: { is: { kind: 'PREGNANCY', deletedAt: null } },
        antenatalExams: { some: { deletedAt: null } },
        ...(doctorIds ? { AND: doctorIds.map((doctorId) => ({ doctorId })) } : {}),
      },
      include: ENTRY,
      orderBy: [{ checkedInAt: 'asc' }, { id: 'asc' }],
      take,
    });
  }

  /** Dịch vụ có chỉ số khai "Dùng cho sổ khám thai", kể cả chỉ số nay đã gỡ khỏi dịch vụ (kết quả cũ vẫn thuộc sổ). */
  async listLabServiceIds(tx: Prisma.TransactionClient, tenantId: string): Promise<string[]> {
    const rows = await tx.technicalServiceIndicator.findMany({ where: { tenantId, indicator: { is: { antenatalUse: { not: null } } } }, select: { technicalServiceId: true }, distinct: ['technicalServiceId'] });
    return rows.map((r) => r.technicalServiceId);
  }

  /** Chiều cao đo gần nhất của từng người bệnh, dùng khi lượt không đo. */
  async findLatestHeights(tx: Prisma.TransactionClient, tenantId: string, patientIds: string[]): Promise<Map<string, number>> {
    if (patientIds.length === 0) return new Map();
    const rows = await tx.$queryRaw<{ patientId: string; heightMm: number }[]>`
      SELECT DISTINCT ON (e.patient_id) e.patient_id AS "patientId", v.height_mm::int AS "heightMm"
        FROM vital_sign v JOIN encounter e ON e.tenant_id = v.tenant_id AND e.id = v.encounter_id
       WHERE v.tenant_id = ${tenantId}::uuid AND v.deleted_at IS NULL AND v.height_mm > 0 AND e.patient_id = ANY(${patientIds}::uuid[])
       ORDER BY e.patient_id, v.measured_at DESC`;
    return new Map(rows.map((r) => [r.patientId, r.heightMm]));
  }
}
