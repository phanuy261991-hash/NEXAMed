import { Injectable } from '@nestjs/common';
import type { AbortionRecord, Prisma } from '@prisma/client';
import { effectiveDataScope, type AbortionContent } from '@nexamed/shared';

export type AbortionRecordRow = AbortionRecord & { careEpisode: { title: string } | null; branch: { name: string } };
type AuditColumns = 'id' | 'tenantId' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'deletedReason' | 'version' | 'createdBy' | 'updatedBy';
export type AbortionRecordData = Omit<AbortionRecord, AuditColumns | 'content'> & { content: AbortionContent };

const DETAIL = { careEpisode: { select: { title: true } }, branch: { select: { name: true } } } satisfies Prisma.AbortionRecordInclude;
const jsonContent = <T extends { content?: AbortionContent }>(data: T) => ({ ...data, ...(data.content ? { content: data.content as unknown as Prisma.InputJsonObject } : {}) });

/** Chỗ DUY NHẤT gọi Prisma cho `abortion_record` và `abortion_record_contact` (gói Sản phụ khoa S6, docs/DECISIONS.md #367). Theo chi nhánh; riêng `listForPatient` đọc mọi chi nhánh vì đi theo người bệnh. */
@Injectable()
export class AbortionRecordRepository {
  /** Hồ sơ mà lượt khám này mở, hoặc lượt này là lần khám lại gần nhất. Hồ sơ đã dừng không tính. */
  findForEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<AbortionRecordRow | null> {
    return tx.abortionRecord.findFirst({
      where: { tenantId, deletedAt: null, status: { not: 'CANCELLED' }, OR: [{ encounterId }, { lastEncounterId: encounterId }] },
      orderBy: { createdAt: 'desc' },
      include: DETAIL,
    });
  }

  findOpenForPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<AbortionRecordRow | null> {
    return tx.abortionRecord.findFirst({ where: { tenantId, patientId, status: 'OPEN', deletedAt: null }, include: DETAIL });
  }

  findOpenInBranch(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string): Promise<AbortionRecordRow | null> {
    return tx.abortionRecord.findFirst({ where: { tenantId, branchId, id, status: 'OPEN', deletedAt: null }, include: DETAIL });
  }

  listForPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<AbortionRecordRow[]> {
    return tx.abortionRecord.findMany({ where: { tenantId, patientId, deletedAt: null }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: DETAIL });
  }

  async create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: AbortionRecordData): Promise<void> {
    await tx.abortionRecord.create({ data: { ...jsonContent(data), tenantId, createdBy: actorId, updatedBy: actorId } as Prisma.AbortionRecordUncheckedCreateInput });
  }

  /** Chỉ sửa được khi chưa ký; trả số dòng đã đổi (0 = lệch phiên bản hoặc đã ký). */
  async updateOpen(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, data: Partial<AbortionRecordData>): Promise<number> {
    const result = await tx.abortionRecord.updateMany({
      where: { tenantId, id, version: expectedVersion, signedAt: null, deletedAt: null },
      data: { ...jsonContent(data), updatedBy: actorId, version: { increment: 1 } } as Prisma.AbortionRecordUncheckedUpdateManyInput,
    });
    return result.count;
  }

  /** Đính chính: bản cũ xoá mềm, bản mới trỏ về bản cũ. `false` khi lệch phiên bản. */
  async amend(tx: Prisma.TransactionClient, tenantId: string, old: AbortionRecord, expectedVersion: number, actorId: string, data: AbortionRecordData): Promise<boolean> {
    const closed = await tx.abortionRecord.updateMany({
      where: { tenantId, id: old.id, version: expectedVersion, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'amended', updatedBy: actorId, version: { increment: 1 } },
    });
    if (closed.count === 0) return false;
    await this.create(tx, tenantId, actorId, data);
    return true;
  }

  /** Gộp hồ sơ (PAT-04). Mỗi người bệnh một hồ sơ đang mở: cả hai cùng mở thì trả `false`, người gộp phải kết thúc một bên trước. */
  async moveAll(tx: Prisma.TransactionClient, tenantId: string, fromPatientId: string, toPatientId: string, actorId: string): Promise<boolean> {
    const open = await tx.abortionRecord.count({ where: { tenantId, patientId: { in: [fromPatientId, toPatientId] }, status: 'OPEN', deletedAt: null } });
    if (open > 1) return false;
    await tx.abortionRecord.updateMany({ where: { tenantId, patientId: fromPatientId }, data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } } });
    return true;
  }

  async isBranchEnabled(tx: Prisma.TransactionClient, tenantId: string, branchId: string): Promise<boolean> {
    return (await tx.branch.findFirst({ where: { tenantId, id: branchId, deletedAt: null }, select: { abortionCareEnabled: true } }))?.abortionCareEnabled ?? false;
  }

  /** Người ghi được hồ sơ ở chi nhánh; `doctor` = có quyền ghi phần của bác sĩ. */
  async listStaff(tx: Prisma.TransactionClient, tenantId: string, branchId: string, currentUserId: string): Promise<{ id: string; name: string; doctor: boolean }[]> {
    const users = await tx.userAccount.findMany({
      where: {
        tenantId,
        isActive: true,
        deletedAt: null,
        OR: [{ id: currentUserId }, { branches: { some: { branchId, deletedAt: null } } }],
        userRoles: { some: { deletedAt: null, role: { deletedAt: null, rolePermissions: { some: { deletedAt: null, permission: { module: 'abortion_record' } } } } } },
      },
      select: {
        id: true,
        fullName: true,
        displayName: true,
        userRoles: { where: { deletedAt: null, role: { deletedAt: null } }, select: { role: { select: { rolePermissions: { where: { deletedAt: null, permission: { module: 'abortion_record' } }, select: { dataScope: true, permission: { select: { action: true } } } } } } } },
      },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    });
    return users.flatMap((u) => {
      const actions = u.userRoles.flatMap((r) => r.role.rolePermissions).filter((p) => effectiveDataScope(`abortion_record.${p.permission.action}`, p.dataScope) !== 'none').map((p) => p.permission.action);
      return actions.length === 0 ? [] : [{ id: u.id, name: u.displayName ?? u.fullName, doctor: actions.includes('update') }];
    });
  }

  async findUserName(tx: Prisma.TransactionClient, tenantId: string, userId: string): Promise<string> {
    const user = await tx.userAccount.findFirst({ where: { tenantId, id: userId }, select: { displayName: true, fullName: true } });
    return user ? (user.displayName ?? user.fullName) : '';
  }

  /** Ảnh giấy cam kết: chỉ tệp hạn chế xem của đúng người bệnh, còn hiệu lực. */
  findConsentDocuments(tx: Prisma.TransactionClient, tenantId: string, patientId: string, ids: readonly string[]) {
    return tx.patientDocument.findMany({
      where: { tenantId, patientId, id: { in: [...ids] }, restricted: true, deletedAt: null },
      select: { id: true, displayName: true, uploadedAt: true, storageKey: true },
      orderBy: [{ uploadedAt: 'asc' }, { id: 'asc' }],
    });
  }

  /** Đã thực hiện, chưa kết thúc: phải khám lại. */
  listAwaitingReview(tx: Prisma.TransactionClient, tenantId: string, branchId: string) {
    return tx.abortionRecord.findMany({
      where: { tenantId, branchId, status: 'OPEN', performedOn: { not: null }, deletedAt: null },
      include: {
        patient: { select: { patientCode: true, fullName: true, phone: true } },
        contacts: { where: { deletedAt: null }, orderBy: [{ contactedAt: 'desc' }, { id: 'desc' }], take: 1 },
      },
      orderBy: [{ followUpOn: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
    });
  }

  listContacts(tx: Prisma.TransactionClient, tenantId: string, recordId: string) {
    return tx.abortionRecordContact.findMany({ where: { tenantId, abortionRecordId: recordId, deletedAt: null }, orderBy: [{ contactedAt: 'desc' }, { id: 'desc' }] });
  }

  async addContact(tx: Prisma.TransactionClient, tenantId: string, recordId: string, actorId: string, data: { result: string; callBackOn: string | null; note: string | null }): Promise<void> {
    await tx.abortionRecordContact.create({
      data: { tenantId, abortionRecordId: recordId, result: data.result, callBackOn: data.callBackOn ? new Date(data.callBackOn) : null, note: data.note || null, createdBy: actorId, updatedBy: actorId },
    });
  }

  async findUserNames(tx: Prisma.TransactionClient, tenantId: string, ids: readonly string[]): Promise<Map<string, string>> {
    const users = await tx.userAccount.findMany({ where: { tenantId, id: { in: [...new Set(ids)] } }, select: { id: true, displayName: true, fullName: true } });
    return new Map(users.map((u) => [u.id, u.displayName ?? u.fullName]));
  }
}
