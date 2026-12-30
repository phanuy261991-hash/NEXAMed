import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { describeRuleAge, ingredientSetKey, normalizeImportName } from '@nexamed/core';
import {
  CATALOG_IMPORT_EXAMPLE_PREFIX,
  createIngredientDoseRuleRequestSchema,
  INGREDIENT_DOSE_IMPORT_MAX_ROWS,
  type CatalogImportCommitResponse,
  type CatalogImportRowError,
  type CreateIngredientDoseRuleRequest,
  type ImportInspectResponse,
  type IngredientDoseImportPreviewResponse,
  type IngredientDoseImportRow,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { doseRuleFieldsOf } from '../../common/dose-rule-columns';
import type { RequestMeta } from '../../common/request-meta';
import { DOSE_RULE_ISSUE_COLUMN, doseRuleRecord, readDoseRuleCells } from '../../common/excel-import/dose-rule-cells';
import { cellText, collapseSpaces, IMPORT_TRANSACTION_TIMEOUT_MS, inspectImportFile, loadWorkbook, readSheetRows, type ImportRecord } from '../../common/excel-import/excel-import';
import { ReferenceCatalogRepository } from '../reference-catalog/reference-catalog.repository';
import { IMPORT_CATALOG_SHEET, loadIngredientCatalog, parseIngredientTarget, reasonWithHints, type IngredientCatalogIndex } from '../reference-catalog/ingredient-target-import';
import { IngredientDoseRepository } from './ingredient-dose.repository';
import { findOverlap, IngredientDoseService, toIngredientDoseItem } from './ingredient-dose.service';
import { columnLabel, RULE_COLUMNS, SHEET_GUIDE, SHEET_RULES } from './ingredient-dose-import.columns';
import { buildIngredientDoseExport, buildIngredientDoseTemplate } from './ingredient-dose-import.workbook';

interface Analysis {
  valid: { row: IngredientDoseImportRow; dto: CreateIngredientDoseRuleRequest }[];
  existing: IngredientDoseImportRow[];
  errors: CatalogImportRowError[];
  exampleRowCount: number;
}

const ISSUE_COLUMN: Record<string, string> = { ...DOSE_RULE_ISSUE_COLUMN, names: 'names', basisName: 'basis', source: 'source' };

/** Cùng hoạt chất, tuổi và cân nặng là cùng một quy tắc: bỏ qua, không ghi đè. */
const spanKey = (r: Pick<CreateIngredientDoseRuleRequest, 'names' | 'ageFrom' | 'ageTo' | 'weightFromKg' | 'weightToKg'>): string =>
  JSON.stringify([ingredientSetKey(r.names), r.ageFrom && [r.ageFrom.value, r.ageFrom.unit], [r.ageTo.value, r.ageTo.unit], r.weightFromKg, r.weightToKg]);

/** Nhập, xuất Excel "Liều trẻ em" (docs/DECISIONS.md #366): `preview` chỉ đọc, `commit` đọc lại đúng file rồi ghi trong MỘT transaction. Chỉ thêm quy tắc phòng khám. */
@Injectable()
export class IngredientDoseImportService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: IngredientDoseRepository,
    private readonly service: IngredientDoseService,
    private readonly referenceCatalogRepository: ReferenceCatalogRepository,
  ) {}

  async buildTemplate(tenantId: string): Promise<Buffer> {
    const items = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.referenceCatalogRepository.listByCategory(tx, tenantId, 'ACTIVE_INGREDIENT', false));
    return buildIngredientDoseTemplate(items.map((i) => i.name));
  }

  /** Xuất mọi quy tắc, kể cả quy tắc mặc định chờ duyệt; ghi nhật ký. */
  async buildExport(tenantId: string, actorId: string, meta: RequestMeta): Promise<Buffer> {
    const records = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rows = await this.repository.list(tx, tenantId);
      await writeAuditLog(tx, tenantId, { actorId, action: 'ingredient_dose_rule.exported', entityType: 'ingredient_dose_rule', entityId: tenantId, afterJson: { count: rows.length }, ip: meta.ip, userAgent: meta.userAgent });
      return rows.map(
        (r): ImportRecord => ({
          ...doseRuleRecord(doseRuleFieldsOf(r)),
          names: r.names.join('; '),
          basis: r.names.length > 1 ? r.basisName : '',
          source: r.source,
          '__Loại': r.tier === 'DEFAULT' ? 'Mặc định' : 'Phòng khám',
          '__Trạng thái': r.tier === 'DEFAULT' && r.approvedAt === null ? 'Chờ duyệt' : 'Đang áp dụng',
        }),
      );
    });
    return buildIngredientDoseExport(records);
  }

  inspect(fileBuffer: Buffer, sheetName?: string): Promise<ImportInspectResponse> {
    return inspectImportFile(fileBuffer, { selectable: true, main: { name: SHEET_RULES, columns: RULE_COLUMNS }, ignoredSheets: [SHEET_GUIDE, IMPORT_CATALOG_SHEET], selected: sheetName });
  }

  preview(tenantId: string, fileBuffer: Buffer, sheetName?: string): Promise<IngredientDoseImportPreviewResponse> {
    return this.unitOfWork.runInTenantScope(
      tenantId,
      async (tx) => {
        const { valid, existing, errors, exampleRowCount } = await this.analyze(tx, tenantId, fileBuffer, sheetName);
        return { validRows: valid.map((v) => v.row), duplicateRows: existing, errorRows: errors, newCatalogItems: [], mapping: { items: [], options: {}, canCreate: false, pendingCount: 0 }, exampleRowCount };
      },
      { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS },
    );
  }

  commit(tenantId: string, actorId: string, fileBuffer: Buffer, meta: RequestMeta, sheetName?: string): Promise<CatalogImportCommitResponse> {
    return this.unitOfWork.runInTenantScope(
      tenantId,
      async (tx) => {
        const { valid, existing, errors } = await this.analyze(tx, tenantId, fileBuffer, sheetName);
        for (const { dto } of valid) await this.service.createInTx(tx, tenantId, actorId, dto, meta);
        const result: CatalogImportCommitResponse = { createdCount: valid.length, duplicateCount: existing.length, errorCount: errors.length, newCatalogItemCount: 0 };
        await writeAuditLog(tx, tenantId, { actorId, action: 'ingredient_dose_rule.imported', entityType: 'ingredient_dose_rule', entityId: tenantId, afterJson: result, ip: meta.ip, userAgent: meta.userAgent });
        return result;
      },
      { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS },
    );
  }

  /** Đọc và đối chiếu toàn file, chỉ đọc CSDL. */
  private async analyze(tx: Prisma.TransactionClient, tenantId: string, fileBuffer: Buffer, sheetName: string | undefined): Promise<Analysis> {
    const workbook = await loadWorkbook(fileBuffer);
    const sheet = workbook.getWorksheet(sheetName ?? SHEET_RULES) ?? workbook.getWorksheet(SHEET_RULES) ?? workbook.worksheets[0];
    const sheetLabel = sheet?.name ?? SHEET_RULES;
    const rows = readSheetRows(sheet, sheetLabel, RULE_COLUMNS, INGREDIENT_DOSE_IMPORT_MAX_ROWS + 1_000);
    const realRows = rows.filter((r) => !cellText(r.cells.names).toLowerCase().startsWith(CATALOG_IMPORT_EXAMPLE_PREFIX.toLowerCase()));
    if (realRows.length > INGREDIENT_DOSE_IMPORT_MAX_ROWS) {
      throw new BadRequestException(`File có ${realRows.length.toLocaleString('vi-VN')} dòng, tối đa ${INGREDIENT_DOSE_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} dòng mỗi lần nhập. Hãy chia nhỏ file.`);
    }
    const catalog = await loadIngredientCatalog(tx, tenantId, this.referenceCatalogRepository);
    const current = (await this.repository.list(tx, tenantId)).map(toIngredientDoseItem);
    const tierBySpan = new Map(current.map((r) => [spanKey(r), r.tier]));
    const clinicBySet = new Map<string, typeof current>();
    for (const r of current.filter((c) => c.tier === 'CLINIC')) clinicBySet.set(ingredientSetKey(r.names), [...(clinicBySet.get(ingredientSetKey(r.names)) ?? []), r]);
    const inFile = new Map<string, (CreateIngredientDoseRuleRequest & { id: string; rowNumber: number })[]>();
    const result: Analysis = { valid: [], existing: [], errors: [], exampleRowCount: rows.length - realRows.length };

    for (const { rowNumber, cells } of realRows) {
      const text = (key: string): string => cellText(cells[key]);
      const typed = collapseSpaces(text('names'));
      const fail = (key: string, reason: string): void => {
        result.errors.push({ sheet: sheetLabel, rowNumber, name: typed || '(trống)', reason, column: columnLabel(key), value: text(key).slice(0, 60) });
      };

      const target = this.readTarget(text('names'), text('basis'), catalog, fail);
      const fields = readDoseRuleCells(cells, (reason, key) => fail(key, reason));
      if (target === null || fields === null) continue;
      if (fields.ageTo === null) {
        fail('ageTo', 'bắt buộc, tối đa 16 tuổi.');
        continue;
      }
      const parsed = createIngredientDoseRuleRequestSchema.safeParse({ ...fields, ...target, source: text('source') });
      if (!parsed.success) {
        for (const issue of parsed.error.issues) fail(ISSUE_COLUMN[String(issue.path[0])] ?? 'names', issue.message);
        continue;
      }
      const dto = parsed.data;
      const { names, basisName, ageFrom, ageTo, kind, doseLow, doseHigh, dosesPerDayMax } = dto;
      const row: IngredientDoseImportRow = { rowNumber, rule: { names, basisName, ageFrom, ageTo, kind, doseLow, doseHigh, dosesPerDayMax } };
      const matchedTier = tierBySpan.get(spanKey(dto));
      if (matchedTier !== undefined) {
        result.existing.push({ ...row, matchedTier });
        continue;
      }
      const setKey = ingredientSetKey(names);
      const fileRules = inFile.get(setKey) ?? [];
      const clashInFile = findOverlap(dto, fileRules);
      const clash = findOverlap(dto, clinicBySet.get(setKey) ?? []);
      if (clashInFile) fail('ageFrom', `Chồng khoảng tuổi với dòng ${clashInFile.rowNumber}.`);
      else if (clash) fail('ageFrom', `Chồng khoảng tuổi với quy tắc phòng khám đang có (${describeRuleAge(clash)}).`);
      else {
        inFile.set(setKey, [...fileRules, { ...dto, id: String(rowNumber), rowNumber }]);
        result.valid.push({ row, dto });
      }
    }
    return result;
  }

  /** Ô hoạt chất và ô "Tính liều theo"; `null` là đã báo lỗi. Quy tắc liều không nhận nhóm hoạt chất. */
  private readTarget(rawNames: string, rawBasis: string, catalog: IngredientCatalogIndex, fail: (key: string, reason: string) => void): { names: string[]; basisName: string } | null {
    const parsed = parseIngredientTarget(rawNames, catalog);
    if ('reason' in parsed) {
      fail('names', reasonWithHints(parsed, catalog));
      return null;
    }
    const { names, groupCodes } = parsed.side;
    if (groupCodes.length > 0) {
      fail('names', 'chỉ nhận hoạt chất, không nhận nhóm.');
      return null;
    }
    const basis = collapseSpaces(rawBasis);
    if (basis === '') {
      if (names.length === 1) return { names, basisName: names[0]! };
      fail('basis', 'thuốc phối hợp cần chọn hoạt chất dùng để tính liều.');
      return null;
    }
    const basisName = catalog.ingredientByName.get(normalizeImportName(basis));
    if (basisName === undefined || !names.includes(basisName)) {
      fail('basis', 'phải là một trong các hoạt chất ở cột "Hoạt chất".');
      return null;
    }
    return { names, basisName };
  }
}
