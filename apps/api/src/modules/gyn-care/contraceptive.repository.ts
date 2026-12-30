import { Injectable } from '@nestjs/common';
import type { ContraceptiveType, ContraceptiveUse, Prisma } from '@prisma/client';
import type { ContraceptiveGroup } from '@nexamed/shared';
import { toDate } from './gyn-care-actor';

type AuditColumns = 'id' | 'tenantId' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'deletedReason' | 'version' | 'createdBy' | 'updatedBy';
type UseColumns = Omit<ContraceptiveUse, AuditColumns | 'injection' | 'endedById'>;
export type ContraceptiveUseData = Pick<UseColumns, 'branchId' | 'patientId' | 'typeCode' | 'typeName' | 'startedOn'> & Partial<UseColumns> & { injection?: Prisma.InputJsonObject };
type TypeData = Pick<ContraceptiveType, 'name' | 'methodGroup' | 'months' | 'lateDays' | 'isActive'>;

/** Chỗ DUY NHẤT gọi Prisma cho `contraceptive_type`, `contraceptive_use` (gói Sản phụ khoa S7, docs/DECISIONS.md #368). Loại chung cả công ty; biện pháp đi theo người bệnh, `branch_id` là nơi ghi. */
@Injectable()
export class ContraceptiveRepository {
  // ---- loại phòng khám thêm ----

  listTypes(tx: Prisma.TransactionClient, tenantId: string): Promise<ContraceptiveType[]> {
    return tx.contraceptiveType.findMany({ where: { tenantId, deletedAt: null }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  }

  async createType(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: TypeData): Promise<string> {
    return (await tx.contraceptiveType.create({ data: { tenantId, ...data, createdBy: actorId, updatedBy: actorId }, select: { id: true } })).id;
  }

  async updateType(tx: Prisma.TransactionClient, tenantId: string, id: string, version: number, actorId: string, data: TypeData): Promise<number> {
    return (await tx.contraceptiveType.updateMany({ where: { tenantId, id, version, deletedAt: null }, data: { ...data, updatedBy: actorId, version: { increment: 1 } } })).count;
  }

  async findType(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<ContraceptiveType | null> {
    return tx.contraceptiveType.findFirst({ where: { tenantId, id, deletedAt: null } });
  }

  // ---- biện pháp của người bệnh ----

  /** Mới nhất trước. */
  listUses(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<ContraceptiveUse[]> {
    return tx.contraceptiveUse.findMany({ where: { tenantId, patientId, deletedAt: null }, orderBy: [{ startedOn: 'desc' }, { id: 'desc' }] });
  }

  findUse(tx: Prisma.TransactionClient, tenantId: string, filter: { id: string } | { orderItemId: string }): Promise<ContraceptiveUse | null> {
    return tx.contraceptiveUse.findFirst({ where: { tenantId, ...filter, deletedAt: null } });
  }

  async createUse(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: ContraceptiveUseData): Promise<string> {
    return (await tx.contraceptiveUse.create({ data: { tenantId, ...data, createdBy: actorId, updatedBy: actorId }, select: { id: true } })).id;
  }

  /** Trả số dòng đã đổi; 0 = lệch phiên bản. */
  async updateUse(tx: Prisma.TransactionClient, tenantId: string, id: string, version: number, actorId: string, data: Prisma.ContraceptiveUseUncheckedUpdateManyInput): Promise<number> {
    return (await tx.contraceptiveUse.updateMany({ where: { tenantId, id, version, deletedAt: null }, data: { ...data, updatedBy: actorId, version: { increment: 1 } } })).count;
  }

  /** Khép các biện pháp đang dùng (một nhóm, hoặc tất cả). `endedById`: dòng chỉ định hoặc mũi tiêm làm việc đó. */
  async closeOpen(tx: Prisma.TransactionClient, tenantId: string, patientId: string, actorId: string, end: { on: string; reason: string; endedById: string; group?: ContraceptiveGroup }): Promise<void> {
    await tx.contraceptiveUse.updateMany({
      where: { tenantId, patientId, endedOn: null, deletedAt: null, startedOn: { lte: toDate(end.on) }, id: { not: end.endedById }, ...(end.group ? { methodGroup: end.group } : {}) },
      data: { endedOn: toDate(end.on), endReason: end.reason, endedById: end.endedById, updatedBy: actorId, version: { increment: 1 } },
    });
  }

  /** Đổi ngày, lý do hoặc người khép của các biện pháp do `endedById` khép; `endedOn` rỗng = dùng tiếp. */
  async relinkClosed(tx: Prisma.TransactionClient, tenantId: string, endedById: string, actorId: string, end: { endedOn: Date | null; endReason: string | null; endedById: string | null }): Promise<void> {
    await tx.contraceptiveUse.updateMany({ where: { tenantId, endedById, deletedAt: null }, data: { ...end, updatedBy: actorId, version: { increment: 1 } } });
  }

  /** Gộp hồ sơ (PAT-04). Hai bên cùng đang dùng thì giữ cả hai, bác sĩ ngừng bên không đúng. */
  async moveAll(tx: Prisma.TransactionClient, tenantId: string, fromPatientId: string, toPatientId: string, actorId: string): Promise<void> {
    await tx.contraceptiveUse.updateMany({ where: { tenantId, patientId: fromPatientId }, data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } } });
  }
}
