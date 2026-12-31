import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

/** Chỗ DUY NHẤT gọi Prisma cho `restricted_icd10_code` (docs/DECISIONS.md #373). */
@Injectable()
export class RestrictedDiagnosisRepository {
  async list(tx: Prisma.TransactionClient, tenantId: string): Promise<{ id: string; code: string; name: string }[]> {
    const rows = await tx.restrictedIcd10Code.findMany({ where: { tenantId, deletedAt: null }, include: { icd10: { select: { nameVi: true } } }, orderBy: { icd10Code: 'asc' } });
    return rows.map((r) => ({ id: r.id, code: r.icd10Code, name: r.icd10.nameVi }));
  }

  async codes(tx: Prisma.TransactionClient, tenantId: string): Promise<string[]> {
    return (await tx.restrictedIcd10Code.findMany({ where: { tenantId, deletedAt: null }, select: { icd10Code: true } })).map((r) => r.icd10Code);
  }

  async namesOf(tx: Prisma.TransactionClient, codes: readonly string[]): Promise<Map<string, string>> {
    const rows = await tx.icd10Catalog.findMany({ where: { code: { in: [...codes] } }, select: { code: true, nameVi: true } });
    return new Map(rows.map((r) => [r.code, r.nameVi]));
  }

  async create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, icd10Code: string): Promise<string> {
    return (await tx.restrictedIcd10Code.create({ data: { tenantId, icd10Code, createdBy: actorId, updatedBy: actorId }, select: { id: true } })).id;
  }

  /** Trả mã vừa bỏ; `null` = không có dòng này trong công ty. */
  async remove(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string): Promise<string | null> {
    const row = await tx.restrictedIcd10Code.findFirst({ where: { tenantId, id, deletedAt: null } });
    if (!row) return null;
    const { count } = await tx.restrictedIcd10Code.updateMany({
      where: { tenantId, id, version: row.version, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'removed', updatedBy: actorId, version: { increment: 1 } },
    });
    return count === 1 ? row.icd10Code : null;
  }
}
