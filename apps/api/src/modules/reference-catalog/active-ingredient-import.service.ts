import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { normalizeImportName, suggestClosestNames } from '@nexamed/core';
import {
  ACTIVE_INGREDIENT_IMPORT_MAX_ROWS,
  atcCodeSchema,
  CATALOG_ALT_NAMES_MAX,
  CATALOG_IMPORT_EXAMPLE_PREFIX,
  createReferenceCatalogRequestSchema,
  type ActiveIngredientImportPreviewResponse,
  type ActiveIngredientImportRow,
  type CatalogImportCommitResponse,
  type CatalogImportRowError,
  type CreateReferenceCatalogRequest,
  type ImportInspectResponse,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { cellText, collapseSpaces, IMPORT_TRANSACTION_TIMEOUT_MS, inspectImportFile, loadWorkbook, readSheetRows } from '../../common/excel-import/excel-import';
import { ReferenceCatalogRepository } from './reference-catalog.repository';
import { ReferenceCatalogService } from './reference-catalog.service';
import { buildIngredientImportTemplate, COLUMN, INGREDIENT_COLUMNS, SHEET_CATALOG, SHEET_GUIDE, SHEET_INGREDIENTS } from './active-ingredient-import.workbook';

const MAX_NAME_LENGTH = 200;
const MAX_ALT_NAME_LENGTH = 120;
/** Số lần được tính "Gần giống" trong một lần đọc file — file toàn tên sai không làm chậm cả request. */
const SUGGESTION_BUDGET = 150;
const EMPTY_MAPPING = { items: [], options: {}, canCreate: false, pendingCount: 0 };

interface Draft {
  rowNumber: number;
  name: string;
  atcCode: string | null;
  groupName: string | null;
  existing: boolean;
  /** Hoạt chất đang có mà dòng này trùng (theo tên hoặc tên khác). */
  matched?: { name: string; isActive: boolean };
  errors: CatalogImportRowError[];
  parsed?: CreateReferenceCatalogRequest;
}

interface Analysis {
  drafts: Draft[];
  exampleRowCount: number;
}

const isExample = (name: string): boolean => name.toLowerCase().startsWith(CATALOG_IMPORT_EXAMPLE_PREFIX.toLowerCase());

/**
 * Nhập Excel "Hoạt chất" (docs/DECISIONS.md #338) — khuôn `TechnicalServiceImportService` (#276): `preview` chỉ đọc + đối chiếu, `commit` đọc lại ĐÚNG file rồi ghi trong MỘT transaction qua
 * `ReferenceCatalogService.createInTx` (cùng cấp mã HC…, kiểm tra và nhật ký với form "Thêm hoạt chất"). Hoạt chất đã có (trùng tên hoặc tên khác, kể cả đã ẩn) bị bỏ qua, không ghi đè;
 * nhóm dị ứng chéo tra theo TÊN, không tự tạo. Cần `reference_catalog.manage` (kiểm ở controller). Danh mục chung cả công ty.
 */
@Injectable()
export class ActiveIngredientImportService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly referenceCatalogService: ReferenceCatalogService,
    private readonly referenceCatalogRepository: ReferenceCatalogRepository,
  ) {}

  async buildTemplate(tenantId: string): Promise<Buffer> {
    const build = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const groups = await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'CROSS_ALLERGY_GROUP', false);
      return () => buildIngredientImportTemplate(groups.map((g) => g.name));
    }, { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS });
    return build();
  }

  /** Bước 1 của hộp thoại nhập: liệt kê sheet + nhận diện cột (chỉ đọc file, không chạm CSDL). */
  inspect(fileBuffer: Buffer, sheetName?: string): Promise<ImportInspectResponse> {
    return inspectImportFile(fileBuffer, { selectable: true, main: { name: SHEET_INGREDIENTS, columns: INGREDIENT_COLUMNS }, ignoredSheets: [SHEET_GUIDE, SHEET_CATALOG], selected: sheetName });
  }

  preview(tenantId: string, fileBuffer: Buffer, sheetName?: string): Promise<ActiveIngredientImportPreviewResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => this.toPreview(await this.analyze(tx, tenantId, fileBuffer, sheetName)), { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS });
  }

  commit(tenantId: string, actorId: string, fileBuffer: Buffer, meta: RequestMeta, sheetName?: string): Promise<CatalogImportCommitResponse> {
    return this.unitOfWork.runInTenantScope(
      tenantId,
      async (tx) => {
        const analysis = await this.analyze(tx, tenantId, fileBuffer, sheetName);
        const preview = this.toPreview(analysis);
        const valid = analysis.drafts.filter((d) => d.parsed);
        for (const draft of valid) await this.referenceCatalogService.createInTx(tx, tenantId, actorId, draft.parsed!, meta);
        const result: CatalogImportCommitResponse = { createdCount: valid.length, duplicateCount: preview.duplicateRows.length, errorCount: preview.errorRows.length, newCatalogItemCount: 0 };
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'active_ingredient.imported',
          entityType: 'reference_catalog',
          entityId: tenantId,
          afterJson: result,
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
        return result;
      },
      { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS },
    );
  }

  private toPreview(analysis: Analysis): ActiveIngredientImportPreviewResponse {
    const toRow = (d: Draft): ActiveIngredientImportRow => ({
      rowNumber: d.rowNumber,
      name: d.name,
      atcCode: d.atcCode,
      groupName: d.groupName,
      ...(d.matched ? { matchedName: d.matched.name, matchedActive: d.matched.isActive } : {}),
    });
    return {
      validRows: analysis.drafts.filter((d) => d.parsed).map(toRow),
      duplicateRows: analysis.drafts.filter((d) => d.existing).map(toRow),
      errorRows: analysis.drafts.flatMap((d) => d.errors).sort((x, y) => x.rowNumber - y.rowNumber),
      newCatalogItems: [],
      mapping: EMPTY_MAPPING,
      exampleRowCount: analysis.exampleRowCount,
    };
  }

  /** Đọc + đối chiếu toàn file (CHỈ đọc DB). `preview` và `commit` dùng chung nên 2 bước luôn cho cùng kết quả. */
  private async analyze(tx: Prisma.TransactionClient, tenantId: string, fileBuffer: Buffer, sheetName: string | undefined): Promise<Analysis> {
    const workbook = await loadWorkbook(fileBuffer);
    const sheet = workbook.getWorksheet(sheetName ?? SHEET_INGREDIENTS) ?? workbook.getWorksheet(SHEET_INGREDIENTS) ?? workbook.worksheets[0];
    const sheetLabel = sheet?.name ?? SHEET_INGREDIENTS;
    const rows = readSheetRows(sheet, sheetLabel, INGREDIENT_COLUMNS, ACTIVE_INGREDIENT_IMPORT_MAX_ROWS + 1_000);
    const realRows = rows.filter((r) => !isExample(cellText(r.cells.name)));
    if (realRows.length > ACTIVE_INGREDIENT_IMPORT_MAX_ROWS) {
      throw new BadRequestException(`File có ${realRows.length.toLocaleString('vi-VN')} hoạt chất — tối đa ${ACTIVE_INGREDIENT_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} hoạt chất mỗi lần nhập, hãy chia nhỏ file.`);
    }

    const groups = await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'CROSS_ALLERGY_GROUP', false);
    const groupByName = new Map<string, { code: string; name: string }>();
    for (const g of groups) for (const n of [g.name, ...g.altNames]) if (!groupByName.has(normalizeImportName(n))) groupByName.set(normalizeImportName(n), { code: g.code, name: g.name });
    const existingByName = new Map<string, { name: string; isActive: boolean }>();
    for (const i of await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'ACTIVE_INGREDIENT', true)) {
      for (const n of [i.name, ...i.altNames]) if (!existingByName.has(normalizeImportName(n))) existingByName.set(normalizeImportName(n), { name: i.name, isActive: i.isActive });
    }
    // Gợi ý "Gần giống" khi gõ sai tên nhóm: chữ (tên hoặc tên khác) → tên nhóm chính. Chỉ tính khi thật sự báo lỗi, tối đa SUGGESTION_BUDGET lần mỗi file.
    const groupTexts = groups.flatMap((g) => [g.name, ...g.altNames].map((text) => ({ text, name: g.name })));
    const groupNameByText = new Map(groupTexts.map((g) => [g.text, g.name]));
    let suggestionBudget = SUGGESTION_BUDGET;
    const suggestGroups = (typed: string): string => {
      if (suggestionBudget <= 0) return '';
      suggestionBudget--;
      const near = [...new Set(suggestClosestNames(typed, groupTexts.map((g) => g.text), 6).map((t) => groupNameByText.get(t)!))].slice(0, 3);
      return near.length > 0 ? ` Gần giống: ${near.map((n) => `"${n}"`).join(', ')}.` : '';
    };

    const firstRowByName = new Map<string, number>();
    const drafts: Draft[] = [];
    for (const r of realRows) {
      const c = r.cells;
      const draft: Draft = { rowNumber: r.rowNumber, name: collapseSpaces(cellText(c.name)), atcCode: null, groupName: null, existing: false, errors: [] };
      drafts.push(draft);
      const fail = (column: string, reason: string, value: string): void => {
        draft.errors.push({ sheet: sheetLabel, rowNumber: r.rowNumber, name: draft.name || '(trống)', reason, column, value });
      };

      if (draft.name === '') fail(COLUMN.name, 'bắt buộc, không được để trống.', '');
      else if (draft.name.length > MAX_NAME_LENGTH) fail(COLUMN.name, `tối đa ${MAX_NAME_LENGTH} ký tự (hiện ${draft.name.length}).`, draft.name.slice(0, 60));
      if (draft.errors.length > 0) continue;

      const key = normalizeImportName(draft.name);
      const firstRow = firstRowByName.get(key);
      if (firstRow !== undefined) {
        fail(COLUMN.name, `hoạt chất bị lặp trong file (cùng tên với dòng ${firstRow}) — xoá một dòng.`, draft.name);
        continue;
      }
      firstRowByName.set(key, r.rowNumber);
      const matched = existingByName.get(key);
      if (matched !== undefined) {
        draft.existing = true;
        draft.matched = matched;
        continue;
      }

      const atcText = cellText(c.atc);
      let atcCode: string | undefined;
      if (atcText !== '') {
        const atc = atcCodeSchema.safeParse(atcText);
        if (atc.success) atcCode = atc.data;
        else fail(COLUMN.atc, 'phải gồm 7 ký tự (1 chữ, 2 số, 2 chữ, 2 số), ví dụ J01CA04 — hoặc để trống.', atcText);
      }

      let groupCode: string | undefined;
      const groupText = collapseSpaces(cellText(c.group));
      if (groupText !== '') {
        const group = groupByName.get(normalizeImportName(groupText));
        if (group === undefined) fail(COLUMN.group, `không có nhóm dị ứng chéo "${groupText}" — gõ đúng tên nhóm đã có (xem sheet "${SHEET_CATALOG}") hoặc để trống; nhóm không tự tạo từ file.${suggestGroups(groupText)}`, groupText);
        else {
          groupCode = group.code;
          draft.groupName = group.name;
        }
      }

      const altNames = [...new Set(cellText(c.altNames).split(/[;,\n]/).map(collapseSpaces).filter((n) => n !== '' && normalizeImportName(n) !== key))];
      if (altNames.length > CATALOG_ALT_NAMES_MAX) fail(COLUMN.altNames, `tối đa ${CATALOG_ALT_NAMES_MAX} tên khác mỗi hoạt chất (hiện ${altNames.length}).`, cellText(c.altNames).slice(0, 60));
      else if (altNames.some((n) => n.length > MAX_ALT_NAME_LENGTH)) fail(COLUMN.altNames, `mỗi tên khác tối đa ${MAX_ALT_NAME_LENGTH} ký tự.`, cellText(c.altNames).slice(0, 60));
      else {
        const clash = altNames.find((n) => existingByName.has(normalizeImportName(n)));
        if (clash !== undefined) fail(COLUMN.altNames, `tên khác "${clash}" trùng một hoạt chất đã có trong hệ thống — bỏ tên này hoặc nhập vào hoạt chất có sẵn.`, clash);
      }

      if (draft.errors.length > 0) continue;
      draft.atcCode = atcCode ?? null;
      const bytCode = cellText(c.bytCode);
      const fullName = collapseSpaces(cellText(c.fullName));
      const parsed = createReferenceCatalogRequestSchema.safeParse({
        category: 'ACTIVE_INGREDIENT',
        name: draft.name,
        sortOrder: 0,
        ...(atcCode !== undefined ? { atcCode } : {}),
        ...(groupCode !== undefined ? { crossAllergyGroupCode: groupCode } : {}),
        ...(altNames.length > 0 ? { altNames } : {}),
        ...(bytCode !== '' ? { bytCode } : {}),
        ...(fullName !== '' ? { fullName } : {}),
      });
      if (!parsed.success) {
        fail(COLUMN.name, 'giá trị không hợp lệ — kiểm tra lại theo hướng dẫn ở sheet "Hướng dẫn".', draft.name);
        continue;
      }
      draft.parsed = parsed.data;
    }
    return { drafts, exampleRowCount: rows.length - realRows.length };
  }
}
