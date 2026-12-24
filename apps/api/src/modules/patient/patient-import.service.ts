import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import {
  ENCRYPTION_KEY_GUARD_PORT,
  getVietnamDateString,
  maxDataScope,
  normalizeImportName,
  parseImportDate,
  parseImportGender,
  parseImportNationalId,
  parseImportPhone,
  patientIdentityKey,
  type EncryptionKeyGuardPort,
} from '@nexamed/core';
import {
  createPatientFieldsSchema,
  createPatientRequestSchema,
  PATIENT_IMPORT_EXAMPLE_PREFIX,
  PATIENT_IMPORT_MAX_ROWS,
  type CreatePatientRequest,
  type ImportInspectResponse,
  type ImportMappingChoice,
  type ImportMappingView,
  type ImportSuspectGroup,
  type PatientGender,
  type PatientImportCodeMapEntry,
  type PatientImportCommitResponse,
  type PatientImportPreviewResponse,
  type PatientImportRow,
  type PatientImportRowError,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findScopesForUserPermission } from '../../infrastructure/persistence/permission-lookup.helper';
import { hashForLookup } from '../../infrastructure/crypto/pii-encryption';
import type { RequestMeta } from '../../common/request-meta';
import { CatalogNameResolver, createNewCatalogItems, neededNewItems, replaceTemporaryCode, type NewCatalogItem } from '../../common/excel-import/catalog-name-resolver';
import { cellText, collapseSpaces, IMPORT_TRANSACTION_TIMEOUT_MS, inspectImportFile, loadWorkbook, readSheetRows, type Cell } from '../../common/excel-import/excel-import';
import { ImportAliasService } from '../import-alias/import-alias.service';
import { ReferenceCatalogService } from '../reference-catalog/reference-catalog.service';
import { PatientRepository } from './patient.repository';
import { PatientService } from './patient.service';
import { COLUMN, PATIENT_COLUMNS, SHEET_CATALOG, SHEET_GUIDE, SHEET_PATIENTS } from './patient-import.columns';
import { buildPatientImportTemplate, PATIENT_IMPORT_CATEGORIES, PATIENT_IMPORT_CATEGORY_LABELS, type PatientImportCategory } from './patient-import.workbook';

const MAX_NAME_LENGTH = 200;
const MAX_LEGACY_CODE_LENGTH = 50;
const MAX_ADDRESS_PART_LENGTH = 255;

/** Trường của yêu cầu tạo hồ sơ → cột trong file, để lỗi do schema chung vẫn chỉ đúng cột cần sửa. */
const COLUMN_BY_FIELD: Record<string, string> = {
  fullName: COLUMN.fullName,
  dob: COLUMN.dob,
  gender: COLUMN.gender,
  phone: COLUMN.phone,
  nationalId: COLUMN.nationalId,
  address: COLUMN.address,
  ethnicity: COLUMN.ethnicity,
  nationality: COLUMN.nationality,
  occupation: COLUMN.occupation,
};

const GENDER_LABELS: Record<PatientGender, string> = { male: 'Nam', female: 'Nữ', other: 'Khác' };

interface PatientDraft {
  rowNumber: number;
  fullName: string;
  dob: string | null;
  gender: PatientGender | null;
  phone: string | null;
  nationalId: string | null;
  legacyCode: string | null;
  address: string | null;
  errors: PatientImportRowError[];
  /** Khoá danh mục chưa có mà dòng này tham chiếu — chỉ tạo mới nếu dòng được nhập. */
  newKeys: Set<string>;
  parsed?: CreatePatientRequest;
}

interface SuspectGroupInternal {
  kind: 'EXISTING' | 'IN_FILE';
  group: ImportSuspectGroup;
  /** Mọi dòng trong file thuộc nhóm. */
  rowNumbers: number[];
}

interface Analysis {
  drafts: PatientDraft[];
  suspects: SuspectGroupInternal[];
  /** Dòng hợp lệ và KHÔNG nghi trùng — luôn được nhập. */
  cleanDrafts: PatientDraft[];
  newItems: ReadonlyMap<string, NewCatalogItem<PatientImportCategory>>;
  mapping: ImportMappingView;
  aliasesToRemember: { key: string; label: string; code: string }[];
  exampleRowCount: number;
}

function isExampleName(name: string): boolean {
  return name.toLowerCase().startsWith(PATIENT_IMPORT_EXAMPLE_PREFIX.toLowerCase());
}

/** `1985-03-12` → `12/03/1985`. */
function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Nhập Excel "Bệnh nhân" (docs/DECISIONS.md #308) — khuôn `TechnicalServiceImportService` (#276): `preview` chỉ đọc + đối chiếu, `commit` đọc lại ĐÚNG file rồi ghi trong MỘT transaction. Quy tắc dữ
 * liệu KHÔNG viết lại: dùng thẳng `createPatientRequestSchema` (luật "từ 18 tuổi bắt buộc CCCD" chỉ áp khi công tắc của phòng khám BẬT, #313) và `PatientService.createInTx` (cùng form thêm hồ sơ: cấp mã, mã hoá CCCD, nhật ký). Mã bệnh nhân luôn do
 * hệ thống cấp; mã trong sổ cũ lưu ở `legacy_code`. Hệ thống KHÔNG tự xoá hay gộp hồ sơ: nghi trùng (hồ sơ đã có / hai dòng giống nhau trong file) do người nhập chọn, mặc định bỏ qua hồ sơ đã có và
 * nhập cả hai dòng trùng trong file. Số CCCD đã thuộc hồ sơ khác (hoặc lặp trong file) thì không thể tạo thêm. Bệnh nhân dùng chung cả công ty nên không gắn chi nhánh.
 */
@Injectable()
export class PatientImportService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly patientService: PatientService,
    private readonly patientRepository: PatientRepository,
    private readonly referenceCatalogService: ReferenceCatalogService,
    private readonly importAliasService: ImportAliasService,
    private readonly configService: ConfigService,
    @Inject(ENCRYPTION_KEY_GUARD_PORT) private readonly encryptionKeyGuard: EncryptionKeyGuardPort,
  ) {}

  async buildTemplate(tenantId: string): Promise<Buffer> {
    const build = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rows = await this.referenceCatalogService.listAllForImport(tx, tenantId, [...PATIENT_IMPORT_CATEGORIES]);
      const names = { ETHNICITY: [], NATIONALITY: [], OCCUPATION: [] } as Record<PatientImportCategory, string[]>;
      for (const r of rows) {
        if (r.isActive) names[r.category as PatientImportCategory].push(r.name);
      }
      return () => buildPatientImportTemplate(names);
    }, { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS });
    return build();
  }

  /** Bước 1 của hộp thoại nhập: liệt kê sheet + nhận diện cột (chỉ đọc file, không chạm CSDL). */
  inspect(fileBuffer: Buffer, sheetName?: string): Promise<ImportInspectResponse> {
    return inspectImportFile(fileBuffer, { selectable: true, main: { name: SHEET_PATIENTS, columns: PATIENT_COLUMNS }, ignoredSheets: [SHEET_GUIDE, SHEET_CATALOG], selected: sheetName });
  }

  async preview(
    tenantId: string,
    actorId: string,
    fileBuffer: Buffer,
    sheetName?: string,
    mappings: ReadonlyMap<string, ImportMappingChoice> = new Map(),
    decisions: ReadonlyMap<string, string> = new Map(),
  ): Promise<PatientImportPreviewResponse> {
    const encryptionKey = this.configService.getOrThrow<string>('ENCRYPTION_KEY');
    const requireAdultNationalId = await this.patientService.isAdultNationalIdRequired(tenantId);
    return this.unitOfWork.runInTenantScope(
      tenantId,
      async (tx) => {
        const analysis = await this.analyze(tx, tenantId, actorId, fileBuffer, sheetName, mappings, encryptionKey, requireAdultNationalId);
        return this.toPreview(analysis, this.resolveDecisions(analysis, decisions));
      },
      { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS },
    );
  }

  async commit(
    tenantId: string,
    actorId: string,
    fileBuffer: Buffer,
    meta: RequestMeta,
    sheetName?: string,
    mappings: ReadonlyMap<string, ImportMappingChoice> = new Map(),
    decisions: ReadonlyMap<string, string> = new Map(),
  ): Promise<PatientImportCommitResponse> {
    const encryptionKey = this.configService.getOrThrow<string>('ENCRYPTION_KEY');
    // Khoá mã hoá không khớp dữ liệu thì không ghi CCCD mới (#262) — kiểm TRƯỚC khi mở transaction (một request = một transaction, #264).
    if (await this.fileHasNationalIds(fileBuffer, sheetName)) await this.encryptionKeyGuard.assertWritable(tenantId);
    const requireAdultNationalId = await this.patientService.isAdultNationalIdRequired(tenantId);

    return this.unitOfWork.runInTenantScope(
      tenantId,
      async (tx) => {
        const analysis = await this.analyze(tx, tenantId, actorId, fileBuffer, sheetName, mappings, encryptionKey, requireAdultNationalId);
        const chosen = this.resolveDecisions(analysis, decisions);
        const createRows = this.rowsToCreate(analysis, chosen);
        const preview = this.toPreview(analysis, chosen);

        // Tạo trước các mục danh mục chưa có (mã tự sinh) rồi thay mã tạm trong từng hồ sơ.
        const newCodes = await createNewCatalogItems(this.referenceCatalogService, tx, tenantId, actorId, preview.newCatalogItems as NewCatalogItem<PatientImportCategory>[], meta);
        const fix = (code: string | undefined): string | undefined => (code === undefined ? undefined : replaceTemporaryCode(code, newCodes));

        const codeMap: PatientImportCodeMapEntry[] = [];
        for (const draft of analysis.drafts) {
          if (!draft.parsed || !createRows.has(draft.rowNumber)) continue;
          const dto = draft.parsed;
          const created = await this.patientService.createInTx(
            tx,
            tenantId,
            actorId,
            { ...dto, ethnicity: fix(dto.ethnicity), nationality: fix(dto.nationality), occupation: fix(dto.occupation) },
            meta,
            encryptionKey,
            { legacyCode: draft.legacyCode },
          );
          codeMap.push({ rowNumber: draft.rowNumber, legacyCode: draft.legacyCode, patientCode: created.patientCode, fullName: draft.fullName });
        }

        // Nhớ các tên đã được người dùng ghép với mục có sẵn để lần nhập sau tự ghép.
        await this.importAliasService.saveCatalogAliases(tx, tenantId, actorId, analysis.aliasesToRemember);

        const skipped = this.countSkipped(analysis, createRows);
        const result: PatientImportCommitResponse = {
          createdCount: codeMap.length,
          duplicateCount: skipped.existing,
          skippedByChoiceCount: skipped.byChoice,
          errorCount: preview.errorRows.length,
          newCatalogItemCount: preview.newCatalogItems.length,
          firstPatientCode: codeMap[0]?.patientCode ?? null,
          lastPatientCode: codeMap[codeMap.length - 1]?.patientCode ?? null,
          codeMap,
        };
        // Nhật ký chỉ ghi số liệu, KHÔNG ghi họ tên/CCCD/số điện thoại (không log PII).
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'patient.imported',
          entityType: 'patient',
          entityId: tenantId,
          afterJson: {
            createdCount: result.createdCount,
            duplicateCount: result.duplicateCount,
            skippedByChoiceCount: result.skippedByChoiceCount,
            errorCount: result.errorCount,
            rememberedMappingCount: analysis.aliasesToRemember.length,
          },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
        return result;
      },
      { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS },
    );
  }

  /** File có ít nhất một ô CCCD/CMND không trống? (đọc file, không chạm CSDL) — để biết có cần kiểm khoá mã hoá trước khi ghi. */
  private async fileHasNationalIds(fileBuffer: Buffer, sheetName: string | undefined): Promise<boolean> {
    const workbook = await loadWorkbook(fileBuffer);
    const sheet = workbook.getWorksheet(sheetName ?? SHEET_PATIENTS) ?? workbook.getWorksheet(SHEET_PATIENTS) ?? workbook.worksheets[0];
    const rows = readSheetRows(sheet, sheet?.name ?? SHEET_PATIENTS, PATIENT_COLUMNS, PATIENT_IMPORT_MAX_ROWS + 1_000);
    return rows.some((r) => cellText(r.cells.nationalId) !== '');
  }

  /** Lựa chọn thực tế của từng nhóm: người nhập đã chọn thì dùng (phải là phương án có thật), chưa chọn thì dùng mặc định. Khoá nhóm không còn trong file thì bỏ qua. */
  private resolveDecisions(analysis: Analysis, decisions: ReadonlyMap<string, string>): Map<string, string> {
    const chosen = new Map<string, string>();
    for (const { group } of analysis.suspects) {
      const wanted = decisions.get(group.key);
      if (wanted !== undefined && !group.options.some((o) => o.id === wanted)) {
        throw new BadRequestException('Lựa chọn xử lý nghi trùng không còn hợp lệ với file này — xem trước lại rồi chọn lại.');
      }
      chosen.set(group.key, wanted ?? group.defaultOptionId);
    }
    return chosen;
  }

  /** Số dòng của file sẽ được nhập: dòng sạch + dòng được chọn trong từng nhóm nghi trùng. */
  private rowsToCreate(analysis: Analysis, chosen: ReadonlyMap<string, string>): Set<number> {
    const rows = new Set(analysis.cleanDrafts.map((d) => d.rowNumber));
    for (const { group } of analysis.suspects) {
      const option = group.options.find((o) => o.id === chosen.get(group.key)) ?? group.options[0]!;
      for (const row of option.createRows) rows.add(row);
    }
    return rows;
  }

  private countSkipped(analysis: Analysis, createRows: ReadonlySet<number>): { existing: number; byChoice: number } {
    let existing = 0;
    let byChoice = 0;
    for (const s of analysis.suspects) {
      const skipped = s.rowNumbers.filter((r) => !createRows.has(r)).length;
      if (s.kind === 'EXISTING') existing += skipped;
      else byChoice += skipped;
    }
    return { existing, byChoice };
  }

  private toPreview(analysis: Analysis, chosen: ReadonlyMap<string, string>): PatientImportPreviewResponse {
    const toRow = (d: PatientDraft): PatientImportRow => ({
      rowNumber: d.rowNumber,
      fullName: d.fullName,
      dob: d.dob ?? '',
      gender: d.gender ?? 'other',
      phone: d.phone ?? '',
      legacyCode: d.legacyCode,
    });
    const createRows = this.rowsToCreate(analysis, chosen);

    // Chỉ tạo mới danh mục mà hồ sơ SẼ ĐƯỢC NHẬP tham chiếu (hồ sơ lỗi hay bị bỏ qua không để lại rác trong danh mục dùng chung).
    const neededKeys = new Set<string>();
    for (const d of analysis.drafts) if (d.parsed && createRows.has(d.rowNumber)) for (const k of d.newKeys) neededKeys.add(k);

    return {
      validRows: analysis.cleanDrafts.map(toRow),
      duplicateRows: [],
      suspectGroups: analysis.suspects.map((s) => s.group),
      errorRows: analysis.drafts.flatMap((d) => d.errors).sort((a, b) => a.rowNumber - b.rowNumber),
      newCatalogItems: neededNewItems(analysis.newItems, neededKeys, PATIENT_IMPORT_CATEGORIES),
      mapping: analysis.mapping,
      exampleRowCount: analysis.exampleRowCount,
    };
  }

  /** Đọc + đối chiếu toàn file (CHỈ đọc DB). `preview` và `commit` dùng chung nên 2 bước luôn cho cùng kết quả. */
  private async analyze(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    fileBuffer: Buffer,
    sheetName: string | undefined,
    mappings: ReadonlyMap<string, ImportMappingChoice>,
    encryptionKey: string,
    requireAdultNationalId: boolean,
  ): Promise<Analysis> {
    const workbook = await loadWorkbook(fileBuffer);
    const sheet = workbook.getWorksheet(sheetName ?? SHEET_PATIENTS) ?? workbook.getWorksheet(SHEET_PATIENTS) ?? workbook.worksheets[0];
    const sheetLabel = sheet?.name ?? SHEET_PATIENTS;
    const rows = readSheetRows(sheet, sheetLabel, PATIENT_COLUMNS, PATIENT_IMPORT_MAX_ROWS + 1_000);
    const realRows = rows.filter((r) => !isExampleName(cellText(r.cells.fullName)));
    if (realRows.length > PATIENT_IMPORT_MAX_ROWS) {
      throw new BadRequestException(`File có ${realRows.length.toLocaleString('vi-VN')} bệnh nhân — tối đa ${PATIENT_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} bệnh nhân mỗi lần nhập, hãy chia nhỏ file.`);
    }

    const canCreateCatalog = maxDataScope(await findScopesForUserPermission(tx, tenantId, actorId, 'reference_catalog', 'manage')) !== 'none';
    const catalogRows = await this.referenceCatalogService.listAllForImport(tx, tenantId, [...PATIENT_IMPORT_CATEGORIES]);
    const aliases = await this.importAliasService.catalogAliases(tx, tenantId);
    const resolver = new CatalogNameResolver<PatientImportCategory>(catalogRows, canCreateCatalog, PATIENT_IMPORT_CATEGORY_LABELS, { aliases, choices: mappings });
    const today = getVietnamDateString();

    const drafts: PatientDraft[] = [];
    const firstRowByNationalId = new Map<string, number>();
    const exampleRowCount = rows.length - realRows.length;

    for (const r of realRows) {
      const c = r.cells;
      const draft: PatientDraft = {
        rowNumber: r.rowNumber,
        fullName: collapseSpaces(cellText(c.fullName)),
        dob: null,
        gender: null,
        phone: null,
        nationalId: null,
        legacyCode: null,
        address: null,
        errors: [],
        newKeys: new Set(),
      };
      drafts.push(draft);
      const fail = (column: string, message: string): void => {
        const key = Object.entries(COLUMN).find(([, label]) => label === column)?.[0];
        draft.errors.push({ sheet: sheetLabel, rowNumber: r.rowNumber, name: draft.fullName || '(trống)', reason: message, column, value: key ? cellText(c[key]) : '' });
      };

      // ---- Họ tên, ngày sinh, giới tính, số điện thoại (bắt buộc) ----
      if (draft.fullName === '') fail(COLUMN.fullName, 'thiếu họ và tên.');
      else if (draft.fullName.length > MAX_NAME_LENGTH) fail(COLUMN.fullName, `tối đa ${MAX_NAME_LENGTH} ký tự (hiện ${draft.fullName.length}).`);

      const dob = parseImportDate(c.dob);
      if (!dob.ok) fail(COLUMN.dob, 'không phải ngày hợp lệ. Nhập đủ ngày/tháng/năm dạng dd/mm/yyyy (ví dụ 12/03/1985); chỉ có năm hoặc năm 2 chữ số là không đủ.');
      else if (dob.value === null) fail(COLUMN.dob, 'thiếu ngày sinh.');
      else if (dob.value > today) fail(COLUMN.dob, 'ngày sinh ở tương lai.');
      else draft.dob = dob.value;

      const gender = parseImportGender(c.gender);
      if (!gender.ok) fail(COLUMN.gender, 'giới tính phải là Nam, Nữ hoặc Khác.');
      else if (gender.value === null) fail(COLUMN.gender, 'thiếu giới tính — chọn Nam, Nữ hoặc Khác.');
      else draft.gender = gender.value;

      const phone = parseImportPhone(c.phone);
      if (!phone.ok) fail(COLUMN.phone, 'số điện thoại phải gồm 8 đến 15 chữ số, không có chữ cái hay ký tự lạ (ví dụ 0912345678).');
      else if (phone.value === null) fail(COLUMN.phone, 'thiếu số điện thoại.');
      else draft.phone = phone.value;

      // ---- CCCD/CMND: định dạng + không lặp trong file (mỗi số chỉ thuộc một hồ sơ) ----
      const nationalId = parseImportNationalId(c.nationalId);
      if (!nationalId.ok) fail(COLUMN.nationalId, 'số CCCD phải đủ 12 chữ số (hoặc CMND cũ 9 chữ số), chỉ gồm chữ số.');
      else if (nationalId.value !== null) {
        const firstRow = firstRowByNationalId.get(nationalId.value);
        if (firstRow !== undefined) fail(COLUMN.nationalId, `số CCCD/CMND trùng với dòng ${firstRow} trong file — mỗi hồ sơ có số riêng, hãy sửa hoặc xoá một dòng.`);
        else {
          firstRowByNationalId.set(nationalId.value, r.rowNumber);
          draft.nationalId = nationalId.value;
        }
      }

      // ---- Mã hồ sơ cũ + địa chỉ (chữ tự do) ----
      const legacyCode = collapseSpaces(cellText(c.legacyCode));
      if (legacyCode.length > MAX_LEGACY_CODE_LENGTH) fail(COLUMN.legacyCode, `tối đa ${MAX_LEGACY_CODE_LENGTH} ký tự (hiện ${legacyCode.length}).`);
      else if (legacyCode !== '') draft.legacyCode = legacyCode;

      const addressParts: Record<'street' | 'ward' | 'province', string> = {
        street: collapseSpaces(cellText(c.address)),
        ward: collapseSpaces(cellText(c.ward)),
        province: collapseSpaces(cellText(c.province)),
      };
      const addressColumns = { street: COLUMN.address, ward: COLUMN.ward, province: COLUMN.province } as const;
      for (const [part, text] of Object.entries(addressParts) as [keyof typeof addressParts, string][]) {
        if (text.length > MAX_ADDRESS_PART_LENGTH) fail(addressColumns[part], `tối đa ${MAX_ADDRESS_PART_LENGTH} ký tự (hiện ${text.length}).`);
      }
      draft.address = addressParts.street || null;

      // ---- Danh mục dùng chung: Dân tộc / Quốc tịch / Nghề nghiệp (tra theo TÊN, chưa khớp → bước "Ghép tên") ----
      const resolveCatalog = (category: PatientImportCategory, raw: Cell | undefined, column: string): string | undefined => {
        if (cellText(raw) === '') return undefined;
        const result = resolver.resolve(category, cellText(raw));
        if (!result.ok) {
          fail(column, result.reason);
          return undefined;
        }
        if (result.newKey !== null) draft.newKeys.add(result.newKey);
        return result.code;
      };
      const ethnicity = resolveCatalog('ETHNICITY', c.ethnicity, COLUMN.ethnicity);
      const nationality = resolveCatalog('NATIONALITY', c.nationality, COLUMN.nationality);
      const occupation = resolveCatalog('OCCUPATION', c.occupation, COLUMN.occupation);

      if (draft.errors.length > 0 || draft.dob === null || draft.gender === null || draft.phone === null) continue;

      // ---- Schema chung (cùng form thêm hồ sơ; "từ 18 tuổi bắt buộc CCCD" chỉ khi công tắc BẬT, #313) ----
      const address = Object.fromEntries(Object.entries(addressParts).filter(([, text]) => text !== ''));
      const parsed = (requireAdultNationalId ? createPatientRequestSchema : createPatientFieldsSchema).safeParse({
        fullName: draft.fullName,
        dob: draft.dob,
        gender: draft.gender,
        phone: draft.phone,
        ...(draft.nationalId !== null ? { nationalId: draft.nationalId } : {}),
        ...(Object.keys(address).length > 0 ? { address } : {}),
        ...(ethnicity !== undefined ? { ethnicity } : {}),
        ...(nationality !== undefined ? { nationality } : {}),
        ...(occupation !== undefined ? { occupation } : {}),
      });
      if (!parsed.success) {
        const reported = new Set<string>();
        for (const issue of parsed.error.issues) {
          const column = COLUMN_BY_FIELD[String(issue.path[0])] ?? 'không xác định';
          if (reported.has(column)) continue;
          reported.add(column);
          fail(column, column === COLUMN.nationalId ? issue.message : 'giá trị không hợp lệ — kiểm tra lại theo hướng dẫn ở sheet "Hướng dẫn".');
        }
        continue;
      }
      draft.parsed = parsed.data;
    }

    const valid = drafts.filter((d) => d.parsed);
    const existingGroups = await this.findExistingSuspects(tx, tenantId, valid, encryptionKey);
    const inExisting = new Set(existingGroups.flatMap((g) => g.rowNumbers));
    const fileGroups = this.findInFileSuspects(valid.filter((d) => !inExisting.has(d.rowNumber)));
    const inFile = new Set(fileGroups.flatMap((g) => g.rowNumbers));
    const suspects = [...existingGroups, ...fileGroups].sort((a, b) => Math.min(...a.rowNumbers) - Math.min(...b.rowNumbers));
    const cleanDrafts = valid.filter((d) => !inExisting.has(d.rowNumber) && !inFile.has(d.rowNumber));

    return {
      drafts,
      suspects,
      cleanDrafts,
      newItems: resolver.newItems,
      mapping: resolver.mappingView(PATIENT_IMPORT_CATEGORIES),
      aliasesToRemember: resolver.aliasesToRemember(),
      exampleRowCount,
    };
  }

  private fileSideItem(d: PatientDraft): ImportSuspectGroup['items'][number] {
    const lines = [[formatDate(d.dob!), GENDER_LABELS[d.gender!], d.phone!].join(' · ')];
    if (d.legacyCode) lines.push(`Mã hồ sơ cũ: ${d.legacyCode}`);
    if (d.address) lines.push(`Địa chỉ: ${d.address}`);
    return { label: `Dòng ${d.rowNumber} trong file`, title: d.fullName, lines, existing: false };
  }

  /** Dòng của file đã có hồ sơ trong hệ thống (ưu tiên: cùng CCCD > cùng Mã hồ sơ cũ > cùng họ tên + ngày sinh). Mỗi dòng một nhóm. */
  private async findExistingSuspects(tx: Prisma.TransactionClient, tenantId: string, valid: PatientDraft[], encryptionKey: string): Promise<SuspectGroupInternal[]> {
    if (valid.length === 0) return [];
    const hashOf = new Map<number, string>();
    for (const d of valid) if (d.nationalId) hashOf.set(d.rowNumber, hashForLookup(d.nationalId, encryptionKey));
    const unique = <T>(values: T[]): T[] => [...new Set(values)];
    const found = await this.patientRepository.findPossibleDuplicatesForImport(tx, tenantId, {
      searchKeys: unique(valid.map((d) => normalizeImportName(d.fullName))),
      nationalIdHashes: unique([...hashOf.values()]),
      legacyCodes: unique(valid.flatMap((d) => (d.legacyCode ? [d.legacyCode] : []))),
    });
    if (found.length === 0) return [];

    const byHash = new Map<string, typeof found>();
    const byLegacy = new Map<string, typeof found>();
    const byIdentity = new Map<string, typeof found>();
    const push = (map: Map<string, typeof found>, key: string | null, patient: (typeof found)[number]): void => {
      if (key) map.set(key, [...(map.get(key) ?? []), patient]);
    };
    for (const p of found) {
      push(byHash, p.nationalIdHash, p);
      push(byLegacy, p.legacyCode, p);
      push(byIdentity, p.searchKey ? `${p.searchKey}|${dateOnly(p.dob)}` : null, p);
    }

    const matches: { draft: PatientDraft; reason: 'NATIONAL_ID' | 'LEGACY' | 'IDENTITY'; patients: typeof found }[] = [];
    for (const d of valid) {
      const hash = hashOf.get(d.rowNumber);
      const hashHits = hash ? (byHash.get(hash) ?? []) : [];
      const legacyHits = d.legacyCode ? (byLegacy.get(d.legacyCode) ?? []) : [];
      const identityHits = byIdentity.get(`${normalizeImportName(d.fullName)}|${d.dob}`) ?? [];
      if (hashHits.length > 0) matches.push({ draft: d, reason: 'NATIONAL_ID', patients: hashHits });
      else if (legacyHits.length > 0) matches.push({ draft: d, reason: 'LEGACY', patients: legacyHits });
      else if (identityHits.length > 0) matches.push({ draft: d, reason: 'IDENTITY', patients: identityHits });
    }
    if (matches.length === 0) return [];

    const lastVisit = await this.patientRepository.lastVisitByPatient(tx, tenantId, unique(matches.map((m) => m.patients[0]!.id)));
    return matches.map(({ draft, reason, patients }) => {
      const existing = patients[0]!;
      const samePhone = existing.phone === draft.phone;
      const why =
        reason === 'NATIONAL_ID' ? 'cùng số CCCD/CMND' : reason === 'LEGACY' ? 'cùng Mã hồ sơ cũ' : `cùng họ tên, ngày sinh${samePhone ? ', số điện thoại' : ''}`;
      const existingLines = [[formatDate(dateOnly(existing.dob)), GENDER_LABELS[existing.gender as PatientGender] ?? 'Khác', existing.phone].join(' · ')];
      const visited = lastVisit.get(existing.id);
      if (visited) existingLines.push(`Khám lần cuối ${formatDate(getVietnamDateString(visited))}`);
      if (patients.length > 1) existingLines.push(`Còn ${patients.length - 1} hồ sơ khác cùng thông tin`);
      // Số CCCD đã thuộc hồ sơ khác thì KHÔNG thể tạo hồ sơ thứ hai (ràng buộc duy nhất) — chỉ có phương án bỏ qua.
      const canCreate = reason !== 'NATIONAL_ID';
      const group: ImportSuspectGroup = {
        key: `existing:${draft.rowNumber}`,
        title: `Đã có hồ sơ trong hệ thống: ${why}${canCreate ? '' : ' (không thể tạo hồ sơ thứ hai)'}`,
        items: [this.fileSideItem(draft), { label: `Hồ sơ có sẵn ${existing.patientCode}`, title: existing.fullName, lines: existingLines, existing: true }],
        options: [{ id: 'skip', label: 'Bỏ qua, giữ hồ sơ có sẵn', createRows: [] }, ...(canCreate ? [{ id: 'create', label: 'Vẫn tạo hồ sơ mới', createRows: [draft.rowNumber] }] : [])],
        defaultOptionId: 'skip',
      };
      return { kind: 'EXISTING' as const, group, rowNumbers: [draft.rowNumber] };
    });
  }

  /** Các dòng trong file giống nhau (cùng họ tên + ngày sinh, hoặc cùng Mã hồ sơ cũ) — gom thành nhóm bằng union-find, mỗi nhóm một lần hỏi. */
  private findInFileSuspects(drafts: PatientDraft[]): SuspectGroupInternal[] {
    const parent = drafts.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
    const union = (a: number, b: number): void => {
      parent[find(a)] = find(b);
    };
    const seen = new Map<string, number>();
    drafts.forEach((d, i) => {
      const keys = [`i|${patientIdentityKey(d.fullName, d.dob!)}`, ...(d.legacyCode ? [`l|${d.legacyCode}`] : [])];
      for (const key of keys) {
        const earlier = seen.get(key);
        if (earlier === undefined) seen.set(key, i);
        else union(earlier, i);
      }
    });

    const members = new Map<number, number[]>();
    drafts.forEach((_, i) => members.set(find(i), [...(members.get(find(i)) ?? []), i]));
    const groups: SuspectGroupInternal[] = [];
    for (const indices of members.values()) {
      if (indices.length < 2) continue;
      const rowDrafts = indices.map((i) => drafts[i]!).sort((a, b) => a.rowNumber - b.rowNumber);
      const rowNumbers = rowDrafts.map((d) => d.rowNumber);
      // Lý do: xét lại trên chính các dòng của nhóm (khoá chung có thể đã bị gộp qua dòng thứ ba).
      const sameIdentity = new Set(rowDrafts.map((d) => patientIdentityKey(d.fullName, d.dob!))).size < rowDrafts.length;
      const sameLegacy = new Set(rowDrafts.flatMap((d) => (d.legacyCode ? [d.legacyCode] : []))).size < rowDrafts.filter((d) => d.legacyCode).length;
      const why = [sameIdentity ? 'họ tên, ngày sinh' : null, sameLegacy ? 'Mã hồ sơ cũ' : null].filter(Boolean).join(', cùng ');
      const first = rowNumbers[0]!;
      groups.push({
        kind: 'IN_FILE',
        rowNumbers,
        group: {
          key: `file:${first}`,
          title: `${rowNumbers.length === 2 ? 'Hai' : rowNumbers.length} dòng trong file giống nhau: cùng ${why || 'thông tin'}`,
          items: rowDrafts.map((d) => this.fileSideItem(d)),
          options: [
            { id: 'all', label: rowNumbers.length === 2 ? 'Nhập cả hai' : 'Nhập tất cả', createRows: rowNumbers },
            ...rowNumbers.map((n) => ({ id: `only:${n}`, label: `Chỉ nhập dòng ${n}`, createRows: [n] })),
          ],
          defaultOptionId: 'all',
        },
      });
    }
    return groups;
  }
}
