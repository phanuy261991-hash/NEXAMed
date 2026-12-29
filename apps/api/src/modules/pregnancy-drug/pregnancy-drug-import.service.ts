import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { normalizeImportName } from '@nexamed/core';
import {
  CATALOG_IMPORT_EXAMPLE_PREFIX,
  createPregnancyDrugRuleRequestSchema,
  DRUG_INTERACTION_GROUP_SUFFIX,
  DRUG_INTERACTION_IMPORT_MAX_ROWS,
  DRUG_INTERACTION_TEXT_MAX,
  type CatalogImportCommitResponse,
  type CatalogImportRowError,
  type CreatePregnancyDrugRuleRequest,
  type ImportInspectResponse,
  type PregnancyDrugImportPreviewResponse,
  type PregnancyDrugImportRow,
  type PregnancyDrugTier,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { cellText, collapseSpaces, IMPORT_TRANSACTION_TIMEOUT_MS, inspectImportFile, loadWorkbook, readSheetRows, type ImportRecord } from '../../common/excel-import/excel-import';
import { ReferenceCatalogRepository } from '../reference-catalog/reference-catalog.repository';
import { IMPORT_CATALOG_SHEET, loadIngredientCatalog, parseIngredientTarget, reasonWithHints } from '../reference-catalog/ingredient-target-import';
import { PregnancyDrugRepository } from './pregnancy-drug.repository';
import { PregnancyDrugService, pregnancyRuleKey } from './pregnancy-drug.service';
import { columnLabel, LEVEL_KEYS, LEVEL_LABELS, RULE_COLUMNS, SHEET_GUIDE, SHEET_RULES } from './pregnancy-drug-import.columns';
import { buildPregnancyDrugExport, buildPregnancyDrugTemplate } from './pregnancy-drug-import.workbook';

type Level = keyof typeof LEVEL_LABELS;
type Levels = Record<(typeof LEVEL_KEYS)[number], Level | null>;
const LEVEL_BY_NAME = new Map((Object.entries(LEVEL_LABELS) as [Level, string][]).map(([key, label]) => [normalizeImportName(label), key]));

interface Analysis {
  valid: { row: PregnancyDrugImportRow; dto: CreatePregnancyDrugRuleRequest }[];
  existing: PregnancyDrugImportRow[];
  errors: CatalogImportRowError[];
  exampleRowCount: number;
}

/**
 * Nhập, xuất Excel "Thuốc cho thai phụ" (docs/DECISIONS.md #364), cùng khuôn với Tương tác thuốc (#338): `preview` chỉ đọc, `commit` đọc lại đúng file rồi ghi trong MỘT transaction.
 * Chỉ thêm quy tắc phòng khám; hoạt chất, nhóm đã có quy tắc thì bỏ qua.
 */
@Injectable()
export class PregnancyDrugImportService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: PregnancyDrugRepository,
    private readonly service: PregnancyDrugService,
    private readonly referenceCatalogRepository: ReferenceCatalogRepository,
  ) {}

  async buildTemplate(tenantId: string): Promise<Buffer> {
    const names = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({
      ingredients: (await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'ACTIVE_INGREDIENT', false)).map((i) => i.name),
      groups: (await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'CROSS_ALLERGY_GROUP', false)).map((g) => `${g.name} ${DRUG_INTERACTION_GROUP_SUFFIX}`),
    }));
    return buildPregnancyDrugTemplate(names);
  }

  /** Xuất mọi quy tắc, kể cả quy tắc mặc định chờ duyệt; ghi nhật ký. */
  async buildExport(tenantId: string, actorId: string, meta: RequestMeta): Promise<Buffer> {
    const records = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rows = await this.repository.list(tx, tenantId);
      const groupName = new Map((await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'CROSS_ALLERGY_GROUP', true)).map((g) => [g.code, g.name]));
      const levelText = (level: string | null): string => (level === null ? '' : LEVEL_LABELS[level as Level]);
      await writeAuditLog(tx, tenantId, { actorId, action: 'pregnancy_drug_rule.exported', entityType: 'pregnancy_drug_rule', entityId: tenantId, afterJson: { count: rows.length }, ip: meta.ip, userAgent: meta.userAgent });
      return rows.map(
        (r): ImportRecord => ({
          target: [...r.names, ...r.groupCodes.map((c) => `${groupName.get(c) ?? c} ${DRUG_INTERACTION_GROUP_SUFFIX}`)].join('; '),
          ...Object.fromEntries(LEVEL_KEYS.map((k) => [k, levelText(r[k])])),
          reason: r.reason ?? '',
          alternative: r.alternative ?? '',
          source: r.source,
          '__Loại': r.tier === 'DEFAULT' ? 'Mặc định' : 'Phòng khám',
          '__Trạng thái': r.tier === 'DEFAULT' && r.approvedAt === null ? 'Chờ duyệt' : 'Đang áp dụng',
        }),
      );
    });
    return buildPregnancyDrugExport(records);
  }

  inspect(fileBuffer: Buffer, sheetName?: string): Promise<ImportInspectResponse> {
    return inspectImportFile(fileBuffer, { selectable: true, main: { name: SHEET_RULES, columns: RULE_COLUMNS }, ignoredSheets: [SHEET_GUIDE, IMPORT_CATALOG_SHEET], selected: sheetName });
  }

  preview(tenantId: string, fileBuffer: Buffer, sheetName?: string): Promise<PregnancyDrugImportPreviewResponse> {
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
        await writeAuditLog(tx, tenantId, { actorId, action: 'pregnancy_drug_rule.imported', entityType: 'pregnancy_drug_rule', entityId: tenantId, afterJson: result, ip: meta.ip, userAgent: meta.userAgent });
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
    const rows = readSheetRows(sheet, sheetLabel, RULE_COLUMNS, DRUG_INTERACTION_IMPORT_MAX_ROWS + 1_000);
    const realRows = rows.filter((r) => !cellText(r.cells.target).toLowerCase().startsWith(CATALOG_IMPORT_EXAMPLE_PREFIX.toLowerCase()));
    if (realRows.length > DRUG_INTERACTION_IMPORT_MAX_ROWS) {
      throw new BadRequestException(`File có ${realRows.length.toLocaleString('vi-VN')} dòng, tối đa ${DRUG_INTERACTION_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} dòng mỗi lần nhập. Hãy chia nhỏ file.`);
    }
    const catalog = await loadIngredientCatalog(tx, tenantId, this.referenceCatalogRepository);
    const tierByKey = new Map<string, PregnancyDrugTier>((await this.repository.list(tx, tenantId)).map((r) => [pregnancyRuleKey(r), r.tier as PregnancyDrugTier]));
    const firstRowByKey = new Map<string, number>();
    const result: Analysis = { valid: [], existing: [], errors: [], exampleRowCount: rows.length - realRows.length };

    for (const { rowNumber, cells } of realRows) {
      const text = (key: string): string => cellText(cells[key]);
      const typed = collapseSpaces(text('target'));
      const errors: CatalogImportRowError[] = [];
      const fail = (key: string, reason: string): void => {
        errors.push({ sheet: sheetLabel, rowNumber, name: typed || '(trống)', reason, column: columnLabel(key), value: text(key).slice(0, 60) });
      };

      const target = parseIngredientTarget(text('target'), catalog);
      if ('reason' in target) fail('target', reasonWithHints(target, catalog));
      const levels = Object.fromEntries(
        LEVEL_KEYS.map((key) => {
          const level = LEVEL_BY_NAME.get(normalizeImportName(text(key)));
          if (level === undefined && text(key) !== '') fail(key, `phải là "${LEVEL_LABELS.CONTRAINDICATED}", "${LEVEL_LABELS.CAUTION}" hoặc để trống.`);
          return [key, level ?? null];
        }),
      ) as Levels;
      if (LEVEL_KEYS.every((key) => text(key) === '')) fail('trimester1', 'cần khai mức cho ít nhất một giai đoạn.');
      if (text('source') === '') fail('source', 'bắt buộc, không được để trống.');
      for (const key of ['reason', 'alternative', 'source']) if (text(key).length > DRUG_INTERACTION_TEXT_MAX) fail(key, `tối đa ${DRUG_INTERACTION_TEXT_MAX.toLocaleString('vi-VN')} ký tự.`);

      if (!('reason' in target)) {
        const key = pregnancyRuleKey(target.side);
        const row: PregnancyDrugImportRow = { rowNumber, label: target.side.label, ...levels };
        const matchedTier = tierByKey.get(key);
        const firstRow = firstRowByKey.get(key);
        if (matchedTier !== undefined) {
          result.existing.push({ ...row, matchedTier });
          continue;
        }
        if (firstRow !== undefined) fail('target', `bị lặp trong file (cùng hoạt chất với dòng ${firstRow}). Xoá một dòng.`);
        else firstRowByKey.set(key, rowNumber);
        if (errors.length === 0) {
          const { label, names, groupCodes } = target.side;
          const parsed = createPregnancyDrugRuleRequestSchema.safeParse({ label, names, groupCodes, ...levels, reason: text('reason'), alternative: text('alternative'), source: text('source') });
          if (parsed.success) result.valid.push({ row, dto: parsed.data });
          else fail('target', 'giá trị không hợp lệ. Kiểm tra lại theo sheet "Hướng dẫn".');
        }
      }
      result.errors.push(...errors);
    }
    return result;
  }
}
