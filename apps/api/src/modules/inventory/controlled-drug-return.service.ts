import { BadRequestException, Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  allocateReturn,
  ConcurrentModificationError,
  ControlledDrugReturnAlreadyDestroyedError,
  ControlledDrugReturnExceedsDispensedError,
  DOCTOR_DIRECTORY_PORT,
  getVietnamDateString,
  stripVietnameseDiacritics,
  vietnamDayEndUtc,
  vietnamDayStartUtc,
  type DoctorDirectoryPort,
} from '@nexamed/core';
import type {
  ControlledDrugReturnDetail,
  ControlledDrugReturnStatus,
  ControlledDrugReturnSummary,
  CreateControlledDrugReturnRequest,
  DestroyControlledDrugReturnRequest,
  ListControlledDrugReturnsQuery,
  ListControlledDrugReturnsResponse,
  ListReturnablePrescriptionsQuery,
  ListReturnablePrescriptionsResponse,
  ReturnableControlType,
  ReturnablePrescriptionDetail,
} from '@nexamed/shared';
import type { Prisma } from '@prisma/client';
import { REPORT_EXPORT_ROW_LIMIT } from '../../common/report-table-excel';
import type { ReportExportContext } from '../../common/report-export-support';
import type { RequestMeta } from '../../common/request-meta';
import { encryptPii, tryDecryptPii } from '../../infrastructure/crypto/pii-encryption';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { BusinessCodeService } from '../clinic/business-code.service';
import { ClinicProfileService } from '../clinic/clinic-profile.service';
import { composeDrugNames, loadIngredientCatalog, type IngredientCatalog } from '../encounter/prescription.repository';
import { ControlledDrugReturnRepository, type ControlledDrugReturnRow, type ReturnIssueLine, type ReturnPrescription, type SearchText } from './controlled-drug-return.repository';

export interface ReturnActor {
  tenantId: string;
  branchId: string;
  userId: string;
}

const PICKER_LIMIT = 50;
/** Số phiếu xuất gần nhất đem xét cho ô chọn đơn; đơn cũ hơn thì gõ tìm. */
const PICKER_SCAN = 200;
const CLOCK_SKEW_MS = 5 * 60_000;
const MINUTE_MS = 60_000;

const lotKey = (line: { drugId: string; batchId: string | null }) => `${line.drugId}:${line.batchId ?? ''}`;
const isoDate = (date: Date | null | undefined) => date?.toISOString().slice(0, 10) ?? null;
const searchText = (q: string | undefined): SearchText | undefined => (q ? { raw: q, normalized: stripVietnameseDiacritics(q) } : undefined);

function groupBy<T>(rows: readonly T[], keyOf: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) groups.set(keyOf(row), [...(groups.get(keyOf(row)) ?? []), row]);
  return groups;
}

interface NameCatalog {
  ingredients: IngredientCatalog;
  dosageForms: Map<string, string>;
  units: Map<string, string>;
}

/** Nhận lại thuốc gây nghiện, hướng thần, tiền chất (Thông tư 26/2025, docs/DECISIONS.md #356). Sổ riêng của chi nhánh: không ghi thẻ kho, không đổi tồn. */
@Injectable()
export class ControlledDrugReturnService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: ControlledDrugReturnRepository,
    private readonly businessCodeService: BusinessCodeService,
    private readonly clinicProfileService: ClinicProfileService,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
    private readonly configService: ConfigService,
  ) {}

  listReturnablePrescriptions(actor: ReturnActor, query: ListReturnablePrescriptionsQuery): Promise<ListReturnablePrescriptionsResponse> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const encounterIds = await this.repository.listEncountersWithControlledIssues(tx, actor.tenantId, actor.branchId, searchText(query.q), PICKER_SCAN);
      const lines = groupBy(await this.loadIssuedLines(tx, actor.tenantId, encounterIds), (l) => l.encounterId);
      const prescriptions = await this.repository.findActivePrescriptions(tx, actor.tenantId, encounterIds);
      const items = encounterIds.flatMap((id) => {
        const own = lines.get(id) ?? [];
        const prescription = prescriptions.get(id);
        return prescription && own.some((l) => l.returnable > 0) ? [this.prescriptionDto(prescription, own)] : [];
      });
      return { items: items.slice(0, PICKER_LIMIT) };
    });
  }

  getReturnablePrescription(actor: ReturnActor, prescriptionId: string): Promise<ReturnablePrescriptionDetail> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const { prescription, lines } = await this.loadPrescription(tx, actor, prescriptionId);
      const names = await this.loadNames(tx, actor.tenantId, lines);
      return {
        ...this.prescriptionDto(prescription, lines),
        firstIssuedAt: this.firstIssuedAt(lines).toISOString(),
        lines: [...groupBy(lines, lotKey).values()].map((lots) => ({
          ...this.drugDto(lots[0]!, names),
          dispensedQuantity: lots.reduce((sum, l) => sum + l.dispensed, 0),
          returnableQuantity: lots.reduce((sum, l) => sum + l.returnable, 0),
        })),
      };
    });
  }

  async create(actor: ReturnActor, dto: CreateControlledDrugReturnRequest, meta: RequestMeta): Promise<ControlledDrugReturnDetail> {
    const receivedAt = new Date(dto.receivedAt);
    if (receivedAt.getTime() > Date.now() + CLOCK_SKEW_MS) throw new BadRequestException('Giờ giao nhận không được sau thời điểm hiện tại.');

    const id = await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const before = await this.loadPrescription(tx, actor, dto.prescriptionId);
      await this.repository.lockIssueLines(tx, actor.tenantId, before.lines.map((l) => l.id));
      // Đọc lại sau khi khoá: người khác có thể vừa nhận lại, huỷ phiếu xuất hoặc hoàn tiền đúng các dòng này.
      const { prescription, lines } = await this.loadPrescription(tx, actor, dto.prescriptionId);
      if (receivedAt.getTime() < Math.floor(this.firstIssuedAt(lines).getTime() / MINUTE_MS) * MINUTE_MS) {
        throw new UnprocessableEntityException('Giờ giao nhận phải sau lần cấp thuốc đầu tiên của đơn này.');
      }

      const lots = groupBy(lines, lotKey);
      const allocated = dto.lines.flatMap((line) => {
        const own = lots.get(lotKey(line));
        if (!own) throw new UnprocessableEntityException('Có thuốc không phải do phòng khám cấp theo đơn này.');
        const parts = allocateReturn(own.map((l) => ({ stockIssueLineId: l.id, issuedAt: l.issuedAt, returnable: l.returnable })), line.quantity);
        if (!parts) {
          const left = own.reduce((sum, l) => sum + l.returnable, 0);
          throw new ControlledDrugReturnExceedsDispensedError(`"${own[0]!.drug.name}" chỉ còn nộp lại được ${left}, tính theo số phòng khám đã cấp.`);
        }
        return parts.map((p) => ({ ...p, controlType: own[0]!.drug.controlType, conditionNote: line.conditionNote }));
      });

      const createdId = await this.repository.create(
        tx,
        actor.tenantId,
        actor.userId,
        {
          branchId: actor.branchId,
          returnNo: await this.businessCodeService.generate(tx, actor.tenantId, actor.userId, 'CONTROLLED_DRUG_RETURN', receivedAt),
          prescriptionId: prescription.id,
          reason: dto.reason,
          returnerType: dto.returnerType,
          returnerName: dto.returnerName,
          returnerIdNoEnc: encryptPii(dto.returnerIdNo, this.encryptionKey()),
          returnerAddress: dto.returnerAddress || null,
          receivedAt,
          receivedBy: actor.userId,
          receivedPlace: dto.receivedPlace || null,
        },
        allocated,
      );
      await this.audit(tx, actor, 'controlled_drug_return.created', createdId, { prescriptionId: prescription.id, reason: dto.reason, lines: allocated.map(({ stockIssueLineId, quantity }) => ({ stockIssueLineId, quantity })) }, meta);
      return createdId;
    });
    return this.getById(actor, id);
  }

  async getById(actor: ReturnActor, id: string): Promise<ControlledDrugReturnDetail> {
    const { row, names } = await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const found = await this.repository.findById(tx, actor.tenantId, actor.branchId, id);
      if (!found) throw new NotFoundException();
      return { row: found, names: await this.loadNames(tx, actor.tenantId, found.lines.map((l) => l.stockIssueLine)) };
    });
    const users = await this.userNames(actor.tenantId, [row]);
    return {
      ...this.summaryDto(row, names, users),
      reason: row.reason as ControlledDrugReturnDetail['reason'],
      returnerType: row.returnerType as ControlledDrugReturnDetail['returnerType'],
      returnerIdNo: tryDecryptPii(Buffer.from(row.returnerIdNoEnc), this.encryptionKey()),
      returnerAddress: row.returnerAddress,
      receivedByName: users.get(row.receivedBy) ?? null,
      receivedPlace: row.receivedPlace,
    };
  }

  async list(actor: ReturnActor, query: ListControlledDrugReturnsQuery): Promise<ListControlledDrugReturnsResponse> {
    const items = await this.loadList(actor, query, query.limit + 1);
    const page = items.slice(0, query.limit);
    return { items: page, nextCursor: items.length > query.limit ? page.at(-1)!.id : null };
  }

  async destroy(actor: ReturnActor, id: string, dto: DestroyControlledDrugReturnRequest, meta: RequestMeta): Promise<ControlledDrugReturnDetail> {
    await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const existing = await this.repository.findById(tx, actor.tenantId, actor.branchId, id);
      if (!existing) throw new NotFoundException();
      if (existing.status === 'DESTROYED') throw new ControlledDrugReturnAlreadyDestroyedError();
      const count = await this.repository.markDestroyed(tx, actor.tenantId, id, dto.version, actor.userId, new Date(), dto.note || null);
      if (count === 0) throw new ConcurrentModificationError();
      await this.audit(tx, actor, 'controlled_drug_return.destroyed', id, { status: 'DESTROYED' }, meta);
    });
    return this.getById(actor, id);
  }

  /** Dữ liệu bản Excel của danh sách theo bộ lọc, ghi nhật ký xuất. */
  async listForExport(actor: ReturnActor, query: ListControlledDrugReturnsQuery, meta: RequestMeta): Promise<{ items: ControlledDrugReturnSummary[]; from: string; to: string; context: ReportExportContext }> {
    const exportedAt = new Date();
    const items = await this.loadList(actor, { ...query, cursor: undefined }, REPORT_EXPORT_ROW_LIMIT);
    const header = await this.clinicProfileService.getPrintHeader(actor.tenantId, actor.branchId);
    const users = await this.doctorDirectory.getUserFullNames(actor.tenantId, [actor.userId]);
    const today = getVietnamDateString(exportedAt);
    const oldest = items.at(-1);
    const from = query.from ?? (oldest ? getVietnamDateString(new Date(oldest.receivedAt)) : (query.to ?? today));
    const to = query.to ?? (from > today ? from : today);
    // Không ghi từ khoá tìm vì có thể là tên người bệnh.
    await this.unitOfWork.runInTenantScope(actor.tenantId, (tx) =>
      this.audit(tx, actor, 'controlled_drug_return.exported', actor.tenantId, { from, to, branchId: actor.branchId, status: query.status ?? null }, meta, 'controlled_drug_return_export'),
    );
    return { items, from, to, context: { clinicName: header.name, branchName: header.branchName ?? null, scopeLabel: null, exportedByName: users.get(actor.userId) ?? 'Không rõ', exportedAt } };
  }

  private async loadList(actor: ReturnActor, query: ListControlledDrugReturnsQuery, take: number): Promise<ControlledDrugReturnSummary[]> {
    const { rows, names } = await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const found = await this.repository.list(tx, actor.tenantId, {
        branchId: actor.branchId,
        status: query.status,
        from: query.from ? vietnamDayStartUtc(query.from) : undefined,
        to: query.to ? vietnamDayEndUtc(query.to) : undefined,
        q: searchText(query.q),
        cursor: query.cursor,
        take,
      });
      return { rows: found, names: await this.loadNames(tx, actor.tenantId, found.flatMap((r) => r.lines.map((l) => l.stockIssueLine))) };
    });
    const users = await this.userNames(actor.tenantId, rows);
    return rows.map((row) => this.summaryDto(row, names, users));
  }

  private async loadPrescription(tx: Prisma.TransactionClient, actor: ReturnActor, prescriptionId: string) {
    const encounter = await this.repository.findEncounterOfPrescription(tx, actor.tenantId, actor.branchId, prescriptionId);
    if (!encounter) throw new NotFoundException();
    const prescription = (await this.repository.findActivePrescriptions(tx, actor.tenantId, [encounter.encounterId])).get(encounter.encounterId);
    const lines = await this.loadIssuedLines(tx, actor.tenantId, [encounter.encounterId]);
    if (!prescription || lines.length === 0) throw new NotFoundException();
    return { prescription, lines };
  }

  private async loadIssuedLines(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]) {
    const lines = await this.repository.listIssuedLines(tx, tenantId, encounterIds);
    const ids = lines.map((l) => l.id);
    const restocked = await this.repository.sumRestocked(tx, tenantId, ids);
    const returned = await this.repository.sumReturned(tx, tenantId, ids);
    return lines.map((line) => {
      const dispensed = line.quantity - (restocked.get(line.id) ?? 0);
      return { ...line, dispensed, returnable: Math.max(0, dispensed - (returned.get(line.id) ?? 0)) };
    });
  }

  private firstIssuedAt(lines: { issuedAt: Date }[]): Date {
    return new Date(Math.min(...lines.map((l) => l.issuedAt.getTime())));
  }

  private async loadNames(tx: Prisma.TransactionClient, tenantId: string, lines: ReturnIssueLine[]): Promise<NameCatalog> {
    const codes = (pick: (drug: ReturnIssueLine['drug']) => string | null) => [...new Set(lines.flatMap((l) => pick(l.drug) ?? []))];
    return {
      ingredients: await loadIngredientCatalog(tx, tenantId, lines.map((l) => l.drug)),
      dosageForms: await this.repository.catalogNames(tx, tenantId, 'DOSAGE_FORM', codes((d) => d.dosageForm)),
      units: await this.repository.catalogNames(tx, tenantId, 'UNIT', codes((d) => d.baseUnitCode)),
    };
  }

  private userNames(tenantId: string, rows: ControlledDrugReturnRow[]): Promise<Map<string, string>> {
    const ids = new Set(rows.flatMap((r) => [r.receivedBy, ...(r.destroyedBy ? [r.destroyedBy] : [])]));
    return ids.size === 0 ? Promise.resolve(new Map()) : this.doctorDirectory.getUserFullNames(tenantId, [...ids]);
  }

  private prescriptionDto(prescription: ReturnPrescription, lines: { drug: { controlType: string } }[]) {
    const { patient } = prescription.encounter;
    const codeOf = (kind: string) => prescription.documents.find((d) => d.kind === kind)?.nationalCode;
    const code = (lines.some((l) => l.drug.controlType === 'NARCOTIC') ? codeOf('N') : undefined) ?? codeOf('H') ?? codeOf('N') ?? prescription.documents[0]?.nationalCode ?? prescription.prescriptionNo;
    return { prescriptionId: prescription.id, prescriptionCode: code, patientId: patient.id, patientName: patient.fullName, patientCode: patient.patientCode };
  }

  private drugDto(line: ReturnIssueLine, names: NameCatalog) {
    const { drug, batch } = line;
    return {
      drugId: line.drugId,
      batchId: line.batchId,
      drugName: line.prescriptionItem?.printName ?? composeDrugNames(drug, names.ingredients).composedName,
      dosageForm: drug.dosageForm ? (names.dosageForms.get(drug.dosageForm) ?? drug.dosageForm) : null,
      packagingSpec: drug.packagingSpec,
      unitName: drug.baseUnitCode ? (names.units.get(drug.baseUnitCode) ?? drug.baseUnitCode) : null,
      controlType: drug.controlType as ReturnableControlType,
      batchNo: batch?.batchNo ?? null,
      expiryDate: isoDate(batch?.expiryDate),
    };
  }

  private summaryDto(row: ControlledDrugReturnRow, names: NameCatalog, users: Map<string, string>): ControlledDrugReturnSummary {
    // Một dòng nộp lại có thể đã chia vào nhiều lần cấp: gộp lại như lúc nhập.
    const lines = [...groupBy(row.lines, (l) => lotKey(l.stockIssueLine)).values()].map((parts) => ({
      ...this.drugDto(parts[0]!.stockIssueLine, names),
      controlType: parts[0]!.controlType as ReturnableControlType,
      quantity: parts.reduce((sum, p) => sum + p.quantity, 0),
      conditionNote: parts[0]!.conditionNote,
    }));
    return {
      ...this.prescriptionDto(row.prescription, row.lines.map((l) => ({ drug: { controlType: l.controlType } }))),
      id: row.id,
      returnNo: row.returnNo,
      receivedAt: row.receivedAt.toISOString(),
      returnerName: row.returnerName,
      status: row.status as ControlledDrugReturnStatus,
      destroyedAt: row.destroyedAt?.toISOString() ?? null,
      destroyedByName: row.destroyedBy ? (users.get(row.destroyedBy) ?? null) : null,
      destructionNote: row.destructionNote,
      version: row.version,
      lines,
    };
  }

  private encryptionKey(): string {
    return this.configService.getOrThrow<string>('ENCRYPTION_KEY');
  }

  private async audit(tx: Prisma.TransactionClient, actor: ReturnActor, action: string, entityId: string, afterJson: Prisma.InputJsonObject, meta: RequestMeta, entityType = 'controlled_drug_return'): Promise<void> {
    await writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action, entityType, entityId, afterJson, ip: meta.ip, userAgent: meta.userAgent });
  }
}
