import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ControlledDrugReturnStatus, ReturnableControlType } from '@nexamed/shared';

export const RETURNABLE_CONTROL_TYPES: ReturnableControlType[] = ['NARCOTIC', 'PSYCHOTROPIC', 'PRECURSOR'];

const PATIENT_SELECT = { select: { id: true, fullName: true, patientCode: true } } satisfies Prisma.PatientDefaultArgs;

/** Mã đơn và người bệnh của một đơn thuốc. */
const PRESCRIPTION_SELECT = {
  id: true,
  prescriptionNo: true,
  documents: { where: { deletedAt: null }, select: { kind: true, nationalCode: true } },
  encounter: { select: { patient: PATIENT_SELECT } },
} satisfies Prisma.PrescriptionSelect;

/** Dòng đã cấp kèm đủ dữ liệu để ghi tên thuốc, lô, hạn dùng. */
const ISSUE_LINE_SELECT = {
  id: true,
  drugId: true,
  batchId: true,
  quantity: true,
  drug: {
    select: {
      name: true,
      concentration: true,
      isTraditional: true,
      controlType: true,
      dosageForm: true,
      packagingSpec: true,
      baseUnitCode: true,
      ingredients: { where: { deletedAt: null }, select: { activeIngredientCode: true, strengthValue: true, strengthUnitCode: true } },
    },
  },
  batch: { select: { batchNo: true, expiryDate: true } },
  prescriptionItem: { select: { printName: true } },
} satisfies Prisma.StockIssueLineSelect;

const RETURN_INCLUDE = {
  prescription: { select: PRESCRIPTION_SELECT },
  lines: { where: { deletedAt: null }, orderBy: { id: 'asc' as const }, include: { stockIssueLine: { select: ISSUE_LINE_SELECT } } },
} satisfies Prisma.ControlledDrugReturnInclude;

export type ReturnIssueLine = Prisma.StockIssueLineGetPayload<{ select: typeof ISSUE_LINE_SELECT }>;
export type ReturnPrescription = Prisma.PrescriptionGetPayload<{ select: typeof PRESCRIPTION_SELECT }>;
export type ControlledDrugReturnRow = Prisma.ControlledDrugReturnGetPayload<{ include: typeof RETURN_INCLUDE }>;

export interface SearchText {
  raw: string;
  /** Không dấu, chữ thường, để khớp `patient.search_key`. */
  normalized: string;
}

export interface ListReturnsFilter {
  branchId: string;
  status?: ControlledDrugReturnStatus;
  from?: Date;
  to?: Date;
  q?: SearchText;
  cursor?: string;
  take: number;
}

export type CreateReturnData = Omit<Prisma.ControlledDrugReturnUncheckedCreateInput, 'tenantId' | 'createdBy' | 'updatedBy' | 'lines'>;
export type CreateReturnLineData = Omit<Prisma.ControlledDrugReturnLineCreateManyInput, 'tenantId' | 'returnId' | 'createdBy' | 'updatedBy'>;

const contains = (value: string) => ({ contains: value, mode: 'insensitive' as const });

function prescriptionMatches(q: SearchText): Prisma.PrescriptionWhereInput[] {
  return [
    { prescriptionNo: contains(q.raw) },
    { documents: { some: { deletedAt: null, nationalCode: contains(q.raw) } } },
    { encounter: { patient: { OR: [{ patientCode: contains(q.raw) }, { searchKey: { contains: q.normalized } }] } } },
  ];
}

/** Chỗ DUY NHẤT gọi Prisma cho `controlled_drug_return`/`controlled_drug_return_line` (docs/DECISIONS.md #356). */
@Injectable()
export class ControlledDrugReturnRepository {
  /** Khoá các dòng đã cấp tới hết transaction: nhận lại, huỷ phiếu xuất và hoàn tiền nhập kho cùng một dòng thuốc phải lần lượt. */
  async lockIssueLines(tx: Prisma.TransactionClient, tenantId: string, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await tx.$queryRaw`SELECT id FROM stock_issue_line WHERE tenant_id = ${tenantId}::uuid AND id IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`;
  }

  /** Số đã nộp lại của từng dòng đã cấp. */
  async sumReturned(tx: Prisma.TransactionClient, tenantId: string, issueLineIds: string[]): Promise<Map<string, number>> {
    if (issueLineIds.length === 0) return new Map();
    const rows = await tx.controlledDrugReturnLine.groupBy({
      by: ['stockIssueLineId'],
      where: { tenantId, deletedAt: null, stockIssueLineId: { in: issueLineIds }, return: { deletedAt: null } },
      _sum: { quantity: true },
    });
    return new Map(rows.map((r) => [r.stockIssueLineId, r._sum.quantity ?? 0]));
  }

  /** Số đã hoàn tiền và nhập lại kho của từng dòng đã cấp. */
  async sumRestocked(tx: Prisma.TransactionClient, tenantId: string, issueLineIds: string[]): Promise<Map<string, number>> {
    if (issueLineIds.length === 0) return new Map();
    const rows = await tx.invoiceRefundLine.findMany({
      where: { tenantId, deletedAt: null, restocked: true, invoiceLine: { sourceStockIssueLineId: { in: issueLineIds } } },
      select: { quantity: true, invoiceLine: { select: { sourceStockIssueLineId: true } } },
    });
    const result = new Map<string, number>();
    for (const { quantity, invoiceLine } of rows) result.set(invoiceLine.sourceStockIssueLineId!, (result.get(invoiceLine.sourceStockIssueLineId!) ?? 0) + quantity);
    return result;
  }

  /** Biên bản đầu tiên đã nhận lại thuốc của các dòng này. */
  findReturnNoByIssueLines(tx: Prisma.TransactionClient, tenantId: string, issueLineIds: string[]) {
    return tx.controlledDrugReturn.findFirst({
      where: { tenantId, deletedAt: null, lines: { some: { deletedAt: null, stockIssueLineId: { in: issueLineIds } } } },
      orderBy: { id: 'asc' },
      select: { returnNo: true },
    });
  }

  /** Lượt khám của chi nhánh đã cấp thuốc phải nhận lại, lần cấp gần nhất trước. */
  async listEncountersWithControlledIssues(tx: Prisma.TransactionClient, tenantId: string, branchId: string, q: SearchText | undefined, take: number): Promise<string[]> {
    const rows = await tx.stockIssue.findMany({
      where: {
        tenantId,
        deletedAt: null,
        status: 'POSTED',
        lines: { some: { deletedAt: null, drug: { controlType: { in: RETURNABLE_CONTROL_TYPES } } } },
        // Mã đơn có thể nằm ở bản đơn trước hoặc sau đính chính nên khớp qua lượt khám.
        prescription: { encounter: { branchId, ...(q ? { prescriptions: { some: { OR: prescriptionMatches(q) } } } : {}) } },
      },
      select: { prescription: { select: { encounterId: true } } },
      orderBy: { occurredAt: 'desc' },
      take,
    });
    return [...new Set(rows.map((r) => r.prescription!.encounterId))];
  }

  findEncounterOfPrescription(tx: Prisma.TransactionClient, tenantId: string, branchId: string, prescriptionId: string) {
    return tx.prescription.findFirst({ where: { tenantId, id: prescriptionId, signedAt: { not: null }, encounter: { branchId } }, select: { encounterId: true } });
  }

  /** Bản đơn đang hiệu lực của từng lượt khám. */
  async findActivePrescriptions(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]): Promise<Map<string, ReturnPrescription>> {
    const rows = await tx.prescription.findMany({
      where: { tenantId, encounterId: { in: encounterIds }, signedAt: { not: null }, deletedAt: null },
      select: { ...PRESCRIPTION_SELECT, encounterId: true },
    });
    return new Map(rows.map((r) => [r.encounterId, r]));
  }

  /** Thuốc phải nhận lại đã cấp trong các lượt khám, gồm cả phiếu xuất của bản đơn trước đính chính. */
  async listIssuedLines(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]) {
    const rows = await tx.stockIssueLine.findMany({
      where: {
        tenantId,
        deletedAt: null,
        drug: { controlType: { in: RETURNABLE_CONTROL_TYPES } },
        issue: { status: 'POSTED', deletedAt: null, prescription: { encounterId: { in: encounterIds } } },
      },
      select: { ...ISSUE_LINE_SELECT, issue: { select: { occurredAt: true, prescription: { select: { encounterId: true } } } } },
      orderBy: { id: 'asc' },
    });
    return rows.map(({ issue, ...line }) => ({ ...line, issuedAt: issue.occurredAt, encounterId: issue.prescription!.encounterId }));
  }

  async create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: CreateReturnData, lines: CreateReturnLineData[]): Promise<string> {
    const audit = { tenantId, createdBy: actorId, updatedBy: actorId };
    const { id } = await tx.controlledDrugReturn.create({ data: { ...data, ...audit }, select: { id: true } });
    await tx.controlledDrugReturnLine.createMany({ data: lines.map((line) => ({ ...line, ...audit, returnId: id })) });
    return id;
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string): Promise<ControlledDrugReturnRow | null> {
    return tx.controlledDrugReturn.findFirst({ where: { tenantId, branchId, id, deletedAt: null }, include: RETURN_INCLUDE });
  }

  list(tx: Prisma.TransactionClient, tenantId: string, filter: ListReturnsFilter): Promise<ControlledDrugReturnRow[]> {
    return tx.controlledDrugReturn.findMany({
      where: {
        tenantId,
        branchId: filter.branchId,
        deletedAt: null,
        status: filter.status,
        receivedAt: filter.from || filter.to ? { gte: filter.from, lte: filter.to } : undefined,
        OR: filter.q ? [{ returnNo: contains(filter.q.raw) }, { prescription: { OR: prescriptionMatches(filter.q) } }] : undefined,
      },
      include: RETURN_INCLUDE,
      orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
      take: filter.take,
      ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}),
    });
  }

  async markDestroyed(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, destroyedAt: Date, note: string | null): Promise<number> {
    const { count } = await tx.controlledDrugReturn.updateMany({
      where: { tenantId, id, version: expectedVersion, status: 'PENDING_DESTRUCTION', deletedAt: null },
      data: { status: 'DESTROYED', destroyedAt, destroyedBy: actorId, destructionNote: note, updatedBy: actorId, version: { increment: 1 } },
    });
    return count;
  }

  async catalogNames(tx: Prisma.TransactionClient, tenantId: string, category: 'DOSAGE_FORM' | 'UNIT', codes: string[]): Promise<Map<string, string>> {
    if (codes.length === 0) return new Map();
    const rows = await tx.referenceCatalog.findMany({ where: { tenantId, category, code: { in: codes } }, select: { code: true, name: true } });
    return new Map(rows.map((r) => [r.code, r.name]));
  }
}
