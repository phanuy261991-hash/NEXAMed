import { Injectable } from '@nestjs/common';
import type { Prisma, ProcedureObservation, ProcedureRecord } from '@prisma/client';
import { procedureInputSchema, type ProcedureForm, type ProcedureInput, type ProcedureObservationInput, type SignedProcedure } from '@nexamed/shared';

/** Phiếu kèm những gì phải giữ nguyên như lúc ký: tên người làm, tên loại, câu chữ nguy cơ và dặn dò. */
export type ProcedureContent = ProcedureInput & { doctorName: string; typeName: string; riskText: string; adviceText: string };
interface RecordData {
  branchId: string;
  patientId: string;
  encounterId: string;
  orderItemId: string;
  form: ProcedureForm;
  content: ProcedureContent;
  performedOn: Date | null;
  signedAt?: Date;
  signedBy?: string;
  supersedesId?: string;
  amendmentReason?: string;
}
const json = (content: ProcedureContent) => content as unknown as Prisma.InputJsonObject;

/** Chỗ DUY NHẤT gọi Prisma cho `procedure_record`, `procedure_observation` (gói Sản phụ khoa S7, docs/DECISIONS.md #368). */
@Injectable()
export class ProcedureRecordRepository {
  listActive(tx: Prisma.TransactionClient, tenantId: string, orderItemIds: string[]): Promise<ProcedureRecord[]> {
    if (orderItemIds.length === 0) return Promise.resolve([]);
    return tx.procedureRecord.findMany({ where: { tenantId, orderItemId: { in: orderItemIds }, deletedAt: null } });
  }

  /** Thủ thuật đã ký của người bệnh ở mọi chi nhánh, mới nhất trước. */
  listSignedForPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string) {
    return tx.procedureRecord.findMany({
      where: { tenantId, patientId, signedAt: { not: null }, deletedAt: null },
      select: { orderItemId: true, encounterId: true, form: true, performedOn: true, orderItem: { select: { name: true } } },
      orderBy: [{ performedOn: 'desc' }, { id: 'desc' }],
    });
  }

  /** Phiếu đã ký của nhiều lượt khám cho bệnh án in, theo thứ tự làm. */
  async listSignedForEncounters(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]): Promise<(SignedProcedure & { encounterId: string })[]> {
    const rows = await tx.procedureRecord.findMany({
      where: { tenantId, encounterId: { in: encounterIds }, signedAt: { not: null }, deletedAt: null },
      select: { encounterId: true, form: true, content: true, orderItem: { select: { name: true } } },
      orderBy: [{ performedOn: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => {
      const { typeName, doctorName } = r.content as unknown as ProcedureContent;
      return { encounterId: r.encounterId, form: r.form as ProcedureForm, serviceName: r.orderItem.name, typeName, doctorName, data: procedureInputSchema.parse(r.content) };
    });
  }

  async create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, { content, ...data }: RecordData): Promise<string> {
    return (await tx.procedureRecord.create({ data: { tenantId, ...data, content: json(content), createdBy: actorId, updatedBy: actorId }, select: { id: true } })).id;
  }

  /** Chỉ sửa được khi chưa ký; trả số dòng đã đổi (0 = lệch phiên bản hoặc đã ký). */
  async updateDraft(tx: Prisma.TransactionClient, tenantId: string, id: string, version: number, actorId: string, { content, ...data }: Pick<RecordData, 'content' | 'performedOn' | 'signedAt' | 'signedBy'>): Promise<number> {
    const r = await tx.procedureRecord.updateMany({ where: { tenantId, id, version, signedAt: null, deletedAt: null }, data: { ...data, content: json(content), updatedBy: actorId, version: { increment: 1 } } });
    return r.count;
  }

  /** Đính chính: bản cũ xoá mềm, bản mới trỏ về bản cũ. `null` khi lệch phiên bản. */
  async amend(tx: Prisma.TransactionClient, tenantId: string, oldId: string, version: number, actorId: string, data: RecordData): Promise<string | null> {
    const closed = await tx.procedureRecord.updateMany({
      where: { tenantId, id: oldId, version, deletedAt: null, signedAt: { not: null } },
      data: { deletedAt: new Date(), deletedReason: 'amended', updatedBy: actorId, version: { increment: 1 } },
    });
    return closed.count === 0 ? null : this.create(tx, tenantId, actorId, { ...data, supersedesId: oldId });
  }

  listObservations(tx: Prisma.TransactionClient, tenantId: string, orderItemId: string): Promise<ProcedureObservation[]> {
    return tx.procedureObservation.findMany({ where: { tenantId, orderItemId, deletedAt: null }, orderBy: [{ observedAt: 'asc' }, { id: 'asc' }] });
  }

  async addObservation(tx: Prisma.TransactionClient, tenantId: string, orderItemId: string, actorId: string, { observedAt, ...data }: ProcedureObservationInput): Promise<void> {
    await tx.procedureObservation.create({ data: { tenantId, orderItemId, ...data, observedAt: new Date(observedAt), createdBy: actorId, updatedBy: actorId } });
  }

  /** Gộp hồ sơ (PAT-04). */
  async moveAll(tx: Prisma.TransactionClient, tenantId: string, fromPatientId: string, toPatientId: string, actorId: string): Promise<void> {
    await tx.procedureRecord.updateMany({ where: { tenantId, patientId: fromPatientId }, data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } } });
  }
}
