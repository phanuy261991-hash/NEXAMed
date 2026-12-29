import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { UltrasoundKind } from '@nexamed/shared';

const WITH_SERVICE = { service: { select: { name: true, serviceKind: true } } } as const;
export type ResultTemplateRow = Prisma.ResultTemplateGetPayload<{ include: typeof WITH_SERVICE }>;

export interface CreateResultTemplateData {
  technicalServiceId: string | null;
  measureKind: UltrasoundKind | null;
  name: string;
  descriptionText: string | null;
  conclusionText: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export type UpdateResultTemplateData = Partial<CreateResultTemplateData>;

/** Chỗ DUY NHẤT gọi Prisma cho `result_template` (Cận lâm sàng GĐ1, docs/DECISIONS.md #212). */
@Injectable()
export class ResultTemplateRepository {
  create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: CreateResultTemplateData): Promise<ResultTemplateRow> {
    return tx.resultTemplate.create({ include: WITH_SERVICE, data: { tenantId, ...data, createdBy: actorId, updatedBy: actorId } });
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<ResultTemplateRow | null> {
    return tx.resultTemplate.findFirst({ where: { tenantId, id, deletedAt: null }, include: WITH_SERVICE });
  }

  /** Không phân trang — mẫu dùng chung, vài chục đến vài trăm dòng/phòng khám (cùng khuôn `PrescriptionTemplateRepository`). */
  list(tx: Prisma.TransactionClient, tenantId: string, filter: { technicalServiceId?: string; includeInactive: boolean }): Promise<ResultTemplateRow[]> {
    return tx.resultTemplate.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(filter.includeInactive ? {} : { isActive: true }),
        ...(filter.technicalServiceId ? { technicalServiceId: filter.technicalServiceId } : {}),
      },
      include: WITH_SERVICE,
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
  }

  /** Bộ ô số của các mẫu đang dùng, theo dịch vụ (#363). */
  async listMeasureKinds(tx: Prisma.TransactionClient, tenantId: string, technicalServiceIds: readonly string[]): Promise<Map<string, UltrasoundKind[]>> {
    const kinds = new Map<string, UltrasoundKind[]>();
    if (technicalServiceIds.length === 0) return kinds;
    const rows = await tx.resultTemplate.findMany({ where: { tenantId, deletedAt: null, isActive: true, technicalServiceId: { in: [...new Set(technicalServiceIds)] }, measureKind: { not: null } }, select: { technicalServiceId: true, measureKind: true } });
    for (const r of rows) kinds.set(r.technicalServiceId!, [...(kinds.get(r.technicalServiceId!) ?? []), r.measureKind as UltrasoundKind]);
    return kinds;
  }

  async listServiceIdsByKinds(tx: Prisma.TransactionClient, tenantId: string, kinds: UltrasoundKind[]): Promise<string[]> {
    const rows = await tx.resultTemplate.findMany({ where: { tenantId, deletedAt: null, isActive: true, technicalServiceId: { not: null }, measureKind: { in: kinds } }, select: { technicalServiceId: true }, distinct: ['technicalServiceId'] });
    return rows.map((r) => r.technicalServiceId!);
  }

  /** Công ty có chi nhánh bật Sản phụ khoa mà chưa từng có mẫu nào có ô số (kể cả mẫu đã ẩn). */
  async needsMeasureTemplates(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    if (await tx.resultTemplate.findFirst({ where: { tenantId, measureKind: { not: null } }, select: { id: true } })) return false;
    return (await tx.branch.findFirst({ where: { tenantId, deletedAt: null, enabledSpecialties: { has: 'obstetric' } }, select: { id: true } })) !== null;
  }

  /** Nạp một lần: khoá theo công ty rồi kiểm lại, hai người mở màn cùng lúc không sinh hai bộ. */
  async seedMeasureTemplates(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: CreateResultTemplateData[]): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:result-template-seed`}, 0))`;
    if (!(await this.needsMeasureTemplates(tx, tenantId))) return;
    await tx.resultTemplate.createMany({ data: data.map((d) => ({ tenantId, ...d, createdBy: actorId, updatedBy: actorId })) });
  }

  async updateIfVersionMatches(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
    expectedVersion: number,
    actorId: string,
    data: UpdateResultTemplateData,
  ): Promise<number> {
    const result = await tx.resultTemplate.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null },
      data: { ...data, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Bỏ cờ mặc định của MỌI mẫu khác cùng dịch vụ (partial unique cho phép tối đa 1 mặc định/dịch vụ). */
  async clearDefaultExcept(tx: Prisma.TransactionClient, tenantId: string, technicalServiceId: string, exceptId: string | null, actorId: string): Promise<void> {
    await tx.resultTemplate.updateMany({
      where: { tenantId, technicalServiceId, isDefault: true, deletedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) },
      data: { isDefault: false, updatedBy: actorId, version: { increment: 1 } },
    });
  }
}
