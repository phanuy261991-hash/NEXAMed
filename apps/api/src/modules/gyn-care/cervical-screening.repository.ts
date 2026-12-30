import { Injectable } from '@nestjs/common';
import type { CervicalScreening, Prisma } from '@prisma/client';
import type { ScreeningAction, ScreeningResult } from '@nexamed/shared';
import { toDate } from './gyn-care-actor';

const DETAIL = { orderItem: { select: { name: true, order: { select: { orderNo: true } } } } } satisfies Prisma.CervicalScreeningInclude;
export type ScreeningRow = Prisma.CervicalScreeningGetPayload<{ include: typeof DETAIL }>;

export interface ScreeningFromOrderItem {
  branchId: string;
  patientId: string;
  encounterId: string;
  orderItemId: string;
  source: 'RESULT' | 'PROCEDURE';
  performedOn: string;
  /** `null` = kết quả không còn phân loại, gỡ khỏi dòng thời gian. */
  result: ScreeningResult | null;
  awaitingHistology: boolean;
  /** Việc tiếp theo bác sĩ đã chọn ngay trên phiếu điều trị. */
  next?: { action: ScreeningAction; dueOn: string };
}
export interface ExternalScreeningData {
  performedOn: string;
  place: string;
  result: ScreeningResult;
  note: string;
  documentIds: string[];
}

const NO_NEXT = { nextAction: null, nextDueOn: null, nextReason: null, confirmedAt: null, confirmedBy: null };
const resultColumns = (r: ScreeningResult) => ({ method: r.method, outcome: r.outcome, hpvTypes: [...r.hpvTypes].sort() });
const externalColumns = (d: ExternalScreeningData) => ({ ...resultColumns(d.result), performedOn: toDate(d.performedOn), externalPlace: d.place, note: d.note || null, documentIds: d.documentIds });

/** Chỗ DUY NHẤT gọi Prisma cho `cervical_screening` (gói Sản phụ khoa S7, docs/DECISIONS.md #368). Dữ liệu đi theo người bệnh nên đọc mọi chi nhánh; `branch_id` là nơi ghi. */
@Injectable()
export class CervicalScreeningRepository {
  /** Mới nhất trước. */
  listForPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<ScreeningRow[]> {
    return tx.cervicalScreening.findMany({ where: { tenantId, patientId, deletedAt: null }, orderBy: [{ performedOn: 'desc' }, { id: 'desc' }], include: DETAIL });
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<CervicalScreening | null> {
    return tx.cervicalScreening.findFirst({ where: { tenantId, id, deletedAt: null } });
  }

  /** Thêm, sửa hoặc gỡ lần tầm soát của một dòng chỉ định. Kết quả đổi thì việc tiếp theo đã xác nhận không còn đúng nên bỏ. */
  async syncFromOrderItem(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: ScreeningFromOrderItem): Promise<void> {
    const current = await tx.cervicalScreening.findFirst({ where: { tenantId, orderItemId: data.orderItemId, deletedAt: null } });
    if (!data.result) {
      if (current) await this.softDelete(tx, tenantId, current.id, current.version, actorId, 'Kết quả đính chính không còn phân loại tầm soát');
      return;
    }
    const columns = { ...resultColumns(data.result), awaitingHistology: data.awaitingHistology, performedOn: toDate(data.performedOn) };
    const next = data.next ? { nextAction: data.next.action, nextDueOn: toDate(data.next.dueOn), nextReason: null, confirmedAt: new Date(), confirmedBy: actorId } : null;
    if (!current) {
      const { branchId, patientId, encounterId, orderItemId, source } = data;
      await tx.cervicalScreening.create({ data: { tenantId, branchId, patientId, encounterId, orderItemId, source, ...columns, ...next, createdBy: actorId, updatedBy: actorId } });
      return;
    }
    const sameResult = current.method === columns.method && current.outcome === columns.outcome && current.awaitingHistology === columns.awaitingHistology && current.hpvTypes.join() === columns.hpvTypes.join();
    if (sameResult && !next && current.performedOn.getTime() === columns.performedOn.getTime()) return;
    await tx.cervicalScreening.updateMany({
      where: { tenantId, id: current.id, version: current.version, deletedAt: null },
      data: { ...columns, ...(next ?? (sameResult ? {} : NO_NEXT)), updatedBy: actorId, version: { increment: 1 } },
    });
  }

  async createExternal(tx: Prisma.TransactionClient, tenantId: string, branchId: string, patientId: string, actorId: string, data: ExternalScreeningData): Promise<string> {
    const row = await tx.cervicalScreening.create({ data: { tenantId, branchId, patientId, source: 'EXTERNAL', ...externalColumns(data), createdBy: actorId, updatedBy: actorId }, select: { id: true } });
    return row.id;
  }

  /** Các hàm ghi dưới đây trả số dòng đã đổi; 0 = lệch phiên bản. */
  async updateExternal(tx: Prisma.TransactionClient, tenantId: string, id: string, version: number, actorId: string, data: ExternalScreeningData, clearNext: boolean): Promise<number> {
    return this.update(tx, tenantId, id, version, actorId, { ...externalColumns(data), ...(clearNext ? NO_NEXT : {}) });
  }

  async confirm(tx: Prisma.TransactionClient, tenantId: string, id: string, version: number, actorId: string, next: { action: ScreeningAction; dueOn: string | null; reason: string }): Promise<number> {
    return this.update(tx, tenantId, id, version, actorId, { nextAction: next.action, nextDueOn: next.dueOn && toDate(next.dueOn), nextReason: next.reason || null, confirmedAt: new Date(), confirmedBy: actorId });
  }

  async softDelete(tx: Prisma.TransactionClient, tenantId: string, id: string, version: number, actorId: string, reason: string): Promise<number> {
    return this.update(tx, tenantId, id, version, actorId, { deletedAt: new Date(), deletedReason: reason });
  }

  /** Gộp hồ sơ (PAT-04). */
  async moveAll(tx: Prisma.TransactionClient, tenantId: string, fromPatientId: string, toPatientId: string, actorId: string): Promise<void> {
    await tx.cervicalScreening.updateMany({ where: { tenantId, patientId: fromPatientId }, data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } } });
  }

  private async update(tx: Prisma.TransactionClient, tenantId: string, id: string, version: number, actorId: string, data: Prisma.CervicalScreeningUncheckedUpdateManyInput): Promise<number> {
    const r = await tx.cervicalScreening.updateMany({ where: { tenantId, id, version, deletedAt: null }, data: { ...data, updatedBy: actorId, version: { increment: 1 } } });
    return r.count;
  }
}
