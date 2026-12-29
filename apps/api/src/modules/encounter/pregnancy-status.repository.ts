import { Injectable } from '@nestjs/common';
import type { EncounterPregnancyStatus, Prisma } from '@prisma/client';
import type { PregnancyStatusValue } from '@nexamed/shared';

export type PregnancyStatusRow = EncounterPregnancyStatus & { answeredByUser: { fullName: string; displayName: string | null } };

/** Chỗ DUY NHẤT gọi Prisma cho `encounter_pregnancy_status` (docs/DECISIONS.md #364). Mỗi lượt khám một dòng, chi nhánh theo lượt khám. */
@Injectable()
export class PregnancyStatusRepository {
  findForEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<PregnancyStatusRow | null> {
    return tx.encounterPregnancyStatus.findFirst({
      where: { tenantId, encounterId, deletedAt: null },
      include: { answeredByUser: { select: { fullName: true, displayName: true } } },
    });
  }

  /** Câu trả lời gần nhất ở lượt khám KHÁC của cùng người bệnh, tính cả chi nhánh khác: đi theo người bệnh như hồ sơ thai kỳ. */
  findPrevious(tx: Prisma.TransactionClient, tenantId: string, patientId: string, excludeEncounterId: string, since: Date): Promise<EncounterPregnancyStatus | null> {
    return tx.encounterPregnancyStatus.findFirst({
      where: { tenantId, deletedAt: null, encounterId: { not: excludeEncounterId }, answeredAt: { gte: since }, encounter: { patientId, deletedAt: null } },
      orderBy: [{ answeredAt: 'desc' }, { id: 'desc' }],
    });
  }

  /** Giới tính và ngày sinh, đủ để biết có thuộc diện hỏi không. */
  findPerson(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<{ gender: string; dob: Date } | null> {
    return tx.patient.findFirst({ where: { tenantId, id: patientId, deletedAt: null }, select: { gender: true, dob: true } });
  }

  /** Ghi hoặc đổi câu trả lời. Trả số dòng ghi được; 0 là người khác vừa đổi. */
  async save(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, actorId: string, data: { status: PregnancyStatusValue; dueDate: Date | null }): Promise<number> {
    const current = await tx.encounterPregnancyStatus.findFirst({ where: { tenantId, encounterId, deletedAt: null }, select: { id: true, version: true } });
    const content = { ...data, answeredAt: new Date(), answeredBy: actorId, updatedBy: actorId };
    if (current) {
      const result = await tx.encounterPregnancyStatus.updateMany({ where: { tenantId, id: current.id, version: current.version, deletedAt: null }, data: { ...content, version: { increment: 1 } } });
      return result.count;
    }
    const created = await tx.encounterPregnancyStatus.createMany({ data: [{ tenantId, encounterId, ...content, createdBy: actorId }], skipDuplicates: true });
    return created.count;
  }
}
