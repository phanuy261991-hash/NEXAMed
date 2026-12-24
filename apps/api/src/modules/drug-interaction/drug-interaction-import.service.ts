import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { normalizeImportName, suggestClosestNames } from '@nexamed/core';
import {
  CATALOG_IMPORT_EXAMPLE_PREFIX,
  createDrugInteractionRequestSchema,
  DRUG_INTERACTION_GROUP_SUFFIX,
  DRUG_INTERACTION_IMPORT_MAX_ROWS,
  DRUG_INTERACTION_LABEL_MAX,
  DRUG_INTERACTION_SIDE_MAX_ITEMS,
  DRUG_INTERACTION_TEXT_MAX,
  type CatalogImportCommitResponse,
  type CatalogImportRowError,
  type CreateDrugInteractionRequest,
  type DrugInteractionImportPreviewResponse,
  type DrugInteractionImportRow,
  type ImportInspectResponse,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { cellText, collapseSpaces, IMPORT_TRANSACTION_TIMEOUT_MS, inspectImportFile, loadWorkbook, readSheetRows, type ImportRecord } from '../../common/excel-import/excel-import';
import { ReferenceCatalogRepository } from '../reference-catalog/reference-catalog.repository';
import { DrugInteractionRepository } from './drug-interaction.repository';
import { DrugInteractionService } from './drug-interaction.service';
import { COLUMN, INTERACTION_COLUMNS, SEVERITY_LABELS, SHEET_CATALOG, SHEET_GUIDE, SHEET_INTERACTIONS } from './drug-interaction-import.columns';
import { buildInteractionExportWorkbook, buildInteractionImportTemplate } from './drug-interaction-import.workbook';

type Severity = keyof typeof SEVERITY_LABELS;
const SEVERITY_BY_NAME = new Map<string, Severity>((Object.entries(SEVERITY_LABELS) as [Severity, string][]).map(([key, label]) => [normalizeImportName(label), key]));
const GROUP_SUFFIX_PATTERN = new RegExp(`\\s*${DRUG_INTERACTION_GROUP_SUFFIX.replace(/[()]/g, '\\$&')}\\s*$`, 'i');

interface CatalogIndex {
  /** Tên (hoặc tên khác) đã chuẩn hoá → tên chính của hoạt chất. */
  ingredientByName: Map<string, string>;
  /** Tên (hoặc tên khác) đã chuẩn hoá → nhóm dị ứng chéo. */
  groupByName: Map<string, { code: string; name: string }>;
  /** Chữ (tên hoặc tên khác) → cách hiện khi gợi ý ("Tên chính" hoặc "Tên nhóm (nhóm)"), để báo "Gần giống" khi gõ sai. */
  suggestions: { text: string; display: string; isGroup: boolean }[];
  /** Số lần còn được tính gợi ý trong một lần đọc file — file toàn tên sai không làm chậm cả request. */
  suggestionBudget: number;
}

interface ParsedSide {
  label: string;
  names: string[];
  groupCodes: string[];
  /** Các mục người dùng gõ (bỏ hậu tố "(nhóm)", không lặp) và tên chính tương ứng — để biết chữ gõ có khác tên chính không. */
  typedItems: string[];
  labels: string[];
}

/** Cặp ĐÃ CÓ trong hệ thống mà một dòng trong file trùng. */
interface ExistingPair {
  labelA: string;
  labelB: string;
  tier: 'BYT' | 'CLINIC';
  isActive: boolean;
}

interface Draft {
  rowNumber: number;
  a: string;
  b: string;
  /** Tên chính đã khớp danh mục (chỉ có khi cả hai bên tra được) và chữ gõ nếu khác tên chính. */
  resolved?: { a: string; b: string; aInput?: string; bInput?: string };
  matched?: ExistingPair;
  severity: Severity | null;
  existing: boolean;
  errors: CatalogImportRowError[];
  parsed?: CreateDrugInteractionRequest;
}

interface Analysis {
  drafts: Draft[];
  exampleRowCount: number;
}

/** Số mục lạ được tính "Gần giống" trong một lần đọc file. */
const SUGGESTION_BUDGET = 150;

const EMPTY_MAPPING = { items: [], options: {}, canCreate: false, pendingCount: 0 };

const isExample = (a: string): boolean => a.toLowerCase().startsWith(CATALOG_IMPORT_EXAMPLE_PREFIX.toLowerCase());

/** Khoá một bên của cặp: tên hoạt chất + mã nhóm đã chuẩn hoá, sắp xếp — hai bên giống nhau về nội dung có cùng khoá bất kể thứ tự gõ. */
function sideKey(names: readonly string[], groupCodes: readonly string[]): string {
  return `${names.map(normalizeImportName).sort().join('|')}#${[...groupCodes].sort().join('|')}`;
}

function pairKey(a: string, b: string): string {
  return [a, b].sort().join('||');
}

/**
 * Nhập/Xuất Excel "Tương tác thuốc" (docs/DECISIONS.md #338) — khuôn `TechnicalServiceImportService` (#276): `preview` chỉ đọc + đối chiếu, `commit` đọc lại ĐÚNG file rồi ghi trong MỘT transaction
 * (hoặc nhập đủ hoặc không nhập gì), ghi qua `DrugInteractionService.createInTx` nên cùng kiểm tra và nhật ký với form "Thêm cặp". Chỉ tạo cặp tầng phòng khám; cặp đã có (kể cả cặp Bộ Y tế, cặp đã tắt)
 * bị bỏ qua. Hoạt chất/nhóm tra theo TÊN trong danh mục hiện có, không tự tạo mới. Dữ liệu chung cả công ty (không theo chi nhánh).
 */
@Injectable()
export class DrugInteractionImportService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: DrugInteractionRepository,
    private readonly interactionService: DrugInteractionService,
    private readonly referenceCatalogRepository: ReferenceCatalogRepository,
  ) {}

  async buildTemplate(tenantId: string): Promise<Buffer> {
    const build = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const ingredients = await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'ACTIVE_INGREDIENT', false);
      const groups = await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'CROSS_ALLERGY_GROUP', false);
      return () => buildInteractionImportTemplate({ ingredients: ingredients.map((i) => i.name), groups: groups.map((g) => `${g.name} ${DRUG_INTERACTION_GROUP_SUFFIX}`) });
    }, { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS });
    return build();
  }

  /** Xuất MỌI cặp (cả Bộ Y tế, cả cặp đã tắt) cùng định dạng file mẫu; ghi nhật ký. */
  async buildExport(tenantId: string, actorId: string, meta: RequestMeta): Promise<Buffer> {
    const build = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rows = await this.repository.list(tx, tenantId);
      const groups = await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'CROSS_ALLERGY_GROUP', true);
      const groupName = new Map(groups.map((g) => [g.code, g.name]));
      const sideText = (names: readonly string[], groupCodes: readonly string[]): string => [...names, ...groupCodes.map((c) => `${groupName.get(c) ?? c} ${DRUG_INTERACTION_GROUP_SUFFIX}`)].join('; ');
      const records: ImportRecord[] = rows.map((r) => ({
        a: sideText(r.sideANames, r.sideAGroupCodes),
        b: sideText(r.sideBNames, r.sideBGroupCodes),
        severity: SEVERITY_LABELS[r.severity as Severity],
        management: r.management ?? '',
        '__Nguồn': r.tier === 'BYT' ? 'Bộ Y tế' : 'Phòng khám tự thêm',
        '__Trạng thái': r.isActive ? 'Đang dùng' : 'Đã tắt',
      }));
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'drug_interaction.exported',
        entityType: 'drug_interaction',
        entityId: tenantId,
        afterJson: { count: rows.length },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return () => buildInteractionExportWorkbook(records);
    }, { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS });
    return build();
  }

  /** Bước 1 của hộp thoại nhập: liệt kê sheet + nhận diện cột (chỉ đọc file, không chạm CSDL). */
  inspect(fileBuffer: Buffer, sheetName?: string): Promise<ImportInspectResponse> {
    return inspectImportFile(fileBuffer, { selectable: true, main: { name: SHEET_INTERACTIONS, columns: INTERACTION_COLUMNS }, ignoredSheets: [SHEET_GUIDE, SHEET_CATALOG], selected: sheetName });
  }

  preview(tenantId: string, fileBuffer: Buffer, sheetName?: string): Promise<DrugInteractionImportPreviewResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => this.toPreview(await this.analyze(tx, tenantId, fileBuffer, sheetName)), { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS });
  }

  commit(tenantId: string, actorId: string, fileBuffer: Buffer, meta: RequestMeta, sheetName?: string): Promise<CatalogImportCommitResponse> {
    return this.unitOfWork.runInTenantScope(
      tenantId,
      async (tx) => {
        const analysis = await this.analyze(tx, tenantId, fileBuffer, sheetName);
        const preview = this.toPreview(analysis);
        const valid = analysis.drafts.filter((d) => d.parsed);
        for (const draft of valid) await this.interactionService.createInTx(tx, tenantId, actorId, draft.parsed!, meta);
        const result: CatalogImportCommitResponse = { createdCount: valid.length, duplicateCount: preview.duplicateRows.length, errorCount: preview.errorRows.length, newCatalogItemCount: 0 };
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'drug_interaction.imported',
          entityType: 'drug_interaction',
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

  private toPreview(analysis: Analysis): DrugInteractionImportPreviewResponse {
    const severityOf = (d: Draft): Severity => d.severity ?? 'CAUTION';
    const validRow = (d: Draft): DrugInteractionImportRow => ({
      rowNumber: d.rowNumber,
      a: d.resolved?.a ?? d.a,
      b: d.resolved?.b ?? d.b,
      ...(d.resolved?.aInput !== undefined ? { aInput: d.resolved.aInput } : {}),
      ...(d.resolved?.bInput !== undefined ? { bInput: d.resolved.bInput } : {}),
      severity: severityOf(d),
    });
    const existingRow = (d: Draft): DrugInteractionImportRow => ({
      rowNumber: d.rowNumber,
      a: d.matched?.labelA ?? d.a,
      b: d.matched?.labelB ?? d.b,
      ...(d.matched ? { matchedTier: d.matched.tier, matchedActive: d.matched.isActive } : {}),
      severity: severityOf(d),
    });
    return {
      validRows: analysis.drafts.filter((d) => d.parsed).map(validRow),
      duplicateRows: analysis.drafts.filter((d) => d.existing).map(existingRow),
      errorRows: analysis.drafts.flatMap((d) => d.errors).sort((x, y) => x.rowNumber - y.rowNumber),
      newCatalogItems: [],
      mapping: EMPTY_MAPPING,
      exampleRowCount: analysis.exampleRowCount,
    };
  }

  private async loadCatalog(tx: Prisma.TransactionClient, tenantId: string): Promise<CatalogIndex> {
    const index: CatalogIndex = { ingredientByName: new Map(), groupByName: new Map(), suggestions: [], suggestionBudget: SUGGESTION_BUDGET };
    for (const i of await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'ACTIVE_INGREDIENT', false)) {
      for (const n of [i.name, ...i.altNames]) {
        if (!index.ingredientByName.has(normalizeImportName(n))) index.ingredientByName.set(normalizeImportName(n), i.name);
        index.suggestions.push({ text: n, display: i.name, isGroup: false });
      }
    }
    for (const g of await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'CROSS_ALLERGY_GROUP', false)) {
      for (const n of [g.name, ...g.altNames]) {
        if (!index.groupByName.has(normalizeImportName(n))) index.groupByName.set(normalizeImportName(n), { code: g.code, name: g.name });
        index.suggestions.push({ text: n, display: `${g.name} ${DRUG_INTERACTION_GROUP_SUFFIX}`, isGroup: true });
      }
    }
    return index;
  }

  /** Lý do báo lỗi của một bên, kèm "Gần giống: …" cho các mục lạ (chỉ tính khi thật sự báo lỗi, không tính cho dòng cuối cùng là "Đã có sẵn"). */
  private reasonWithHints(side: { reason: string; unknown?: string[] }, catalog: CatalogIndex): string {
    const hints = (side.unknown ?? []).flatMap((item) => {
      const near = this.suggestFor(item, catalog);
      return near.length > 0 ? [`"${item}" → ${near.map((n) => `"${n}"`).join(', ')}`] : [];
    });
    return hints.length > 0 ? `${side.reason} Gần giống: ${hints.join('; ')}.` : side.reason;
  }

  /** "Gần giống" cho một mục không tra được: tối đa 3 tên chính trong danh mục (nhóm hiện kèm "(nhóm)"). Chỉ gợi ý, không tự thay. */
  private suggestFor(item: string, catalog: CatalogIndex): string[] {
    if (catalog.suggestionBudget <= 0) return [];
    catalog.suggestionBudget--;
    const isGroupMark = GROUP_SUFFIX_PATTERN.test(item);
    const pool = catalog.suggestions.filter((c) => !isGroupMark || c.isGroup);
    const displayByText = new Map(pool.map((c) => [c.text, c.display]));
    return [...new Set(suggestClosestNames(item.replace(GROUP_SUFFIX_PATTERN, ''), pool.map((c) => c.text), 6).map((t) => displayByText.get(t)!))].slice(0, 3);
  }

  /** Đọc một ô "Bên thứ nhất/hai": nhiều mục ngăn bằng `;`, hậu tố "(nhóm)" = nhóm dị ứng chéo. Trả lý do (không ném) để báo đúng cột. */
  private parseSide(raw: string, catalog: CatalogIndex): { side: ParsedSide } | { reason: string; unknown?: string[] } {
    const items = [...new Set(raw.split(/[;\n]/).map(collapseSpaces).filter((t) => t !== ''))];
    if (items.length === 0) return { reason: 'bắt buộc, không được để trống.' };
    if (items.length > DRUG_INTERACTION_SIDE_MAX_ITEMS) return { reason: `tối đa ${DRUG_INTERACTION_SIDE_MAX_ITEMS} mục mỗi bên (hiện ${items.length}).` };
    const names: string[] = [];
    const groupCodes: string[] = [];
    const labels: string[] = [];
    const unknown: string[] = [];
    for (const item of items) {
      const isGroupMark = GROUP_SUFFIX_PATTERN.test(item);
      const key = normalizeImportName(item.replace(GROUP_SUFFIX_PATTERN, ''));
      const ingredient = isGroupMark ? undefined : catalog.ingredientByName.get(key);
      const group = ingredient === undefined ? catalog.groupByName.get(key) : undefined;
      if (ingredient !== undefined) {
        if (!names.includes(ingredient)) names.push(ingredient);
        labels.push(ingredient);
      } else if (group !== undefined) {
        if (!groupCodes.includes(group.code)) groupCodes.push(group.code);
        labels.push(group.name);
      } else {
        unknown.push(item);
      }
    }
    if (unknown.length > 0) {
      return { reason: `không có hoạt chất hoặc nhóm "${unknown.join('", "')}" trong danh mục — gõ đúng tên ở sheet "${SHEET_CATALOG}" (nhóm viết kèm "${DRUG_INTERACTION_GROUP_SUFFIX}"); hoạt chất/nhóm không tự tạo từ file.`, unknown };
    }
    const label = [...new Set(labels)].join(', ');
    if (label.length > DRUG_INTERACTION_LABEL_MAX) return { reason: `quá dài — tối đa ${DRUG_INTERACTION_LABEL_MAX} ký tự tên các mục gộp lại (hiện ${label.length}); chia thành nhiều cặp.` };
    return { side: { label, names, groupCodes, typedItems: [...new Set(items.map((i) => i.replace(GROUP_SUFFIX_PATTERN, '')))], labels: [...new Set(labels)] } };
  }

  /**
   * Khoá một bên khi có mục KHÔNG tra được trong danh mục: tên giữ nguyên chữ gõ. Chỉ để nhận ra cặp ĐÃ CÓ — cặp Bộ Y tế có thể ghi tên hoạt chất chưa nằm trong danh mục hoạt chất của công ty
   * (xuất ra rồi nhập lại phải vào "Đã có sẵn", không phải lỗi). Mục viết kèm "(nhóm)" mà không tra được thì không thể khớp cặp nào → `null`.
   */
  private looseSideKey(raw: string, catalog: CatalogIndex): string | null {
    const names: string[] = [];
    const groupCodes: string[] = [];
    for (const item of raw.split(/[;\n]/).map(collapseSpaces).filter((t) => t !== '')) {
      const isGroupMark = GROUP_SUFFIX_PATTERN.test(item);
      const key = normalizeImportName(item.replace(GROUP_SUFFIX_PATTERN, ''));
      const group = catalog.groupByName.get(key);
      if (isGroupMark) {
        if (group === undefined) return null;
        groupCodes.push(group.code);
      } else if (group !== undefined && !catalog.ingredientByName.has(key)) groupCodes.push(group.code);
      else names.push(item); // giữ nguyên chữ gõ (không đổi tên đồng nghĩa về tên chính) — cặp Bộ Y tế lưu đúng danh sách tên gốc
    }
    return names.length + groupCodes.length === 0 ? null : sideKey([...new Set(names)], [...new Set(groupCodes)]);
  }

  /** Đọc + đối chiếu toàn file (CHỈ đọc DB). `preview` và `commit` dùng chung nên 2 bước luôn cho cùng kết quả. */
  private async analyze(tx: Prisma.TransactionClient, tenantId: string, fileBuffer: Buffer, sheetName: string | undefined): Promise<Analysis> {
    const workbook = await loadWorkbook(fileBuffer);
    const sheet = workbook.getWorksheet(sheetName ?? SHEET_INTERACTIONS) ?? workbook.getWorksheet(SHEET_INTERACTIONS) ?? workbook.worksheets[0];
    const sheetLabel = sheet?.name ?? SHEET_INTERACTIONS;
    const rows = readSheetRows(sheet, sheetLabel, INTERACTION_COLUMNS, DRUG_INTERACTION_IMPORT_MAX_ROWS + 1_000);
    const realRows = rows.filter((r) => !isExample(cellText(r.cells.a)));
    if (realRows.length > DRUG_INTERACTION_IMPORT_MAX_ROWS) {
      throw new BadRequestException(`File có ${realRows.length.toLocaleString('vi-VN')} cặp — tối đa ${DRUG_INTERACTION_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} cặp mỗi lần nhập, hãy chia nhỏ file.`);
    }

    const catalog = await this.loadCatalog(tx, tenantId);
    const existingByKey = new Map<string, ExistingPair>();
    for (const r of await this.repository.list(tx, tenantId)) {
      existingByKey.set(pairKey(sideKey(r.sideANames, r.sideAGroupCodes), sideKey(r.sideBNames, r.sideBGroupCodes)), { labelA: r.sideALabel, labelB: r.sideBLabel, tier: r.tier === 'BYT' ? 'BYT' : 'CLINIC', isActive: r.isActive });
    }
    const firstRowByKey = new Map<string, number>();
    const drafts: Draft[] = [];

    for (const r of realRows) {
      const c = r.cells;
      const draft: Draft = { rowNumber: r.rowNumber, a: collapseSpaces(cellText(c.a)), b: collapseSpaces(cellText(c.b)), severity: null, existing: false, errors: [] };
      drafts.push(draft);
      const fail = (column: string, reason: string, value: string): void => {
        draft.errors.push({ sheet: sheetLabel, rowNumber: r.rowNumber, name: `${draft.a || '(trống)'} + ${draft.b || '(trống)'}`, reason, column, value });
      };

      const sideA = this.parseSide(cellText(c.a), catalog);
      const sideB = this.parseSide(cellText(c.b), catalog);
      // Có bên không tra được trong danh mục: nếu chữ gõ trùng đúng một cặp ĐÃ CÓ (vd. cặp Bộ Y tế ghi tên ngoài danh mục) thì là "Đã có sẵn", không báo lỗi tên.
      const unresolved = 'reason' in sideA || 'reason' in sideB;
      const looseA = unresolved ? this.looseSideKey(cellText(c.a), catalog) : null;
      const looseB = unresolved ? this.looseSideKey(cellText(c.b), catalog) : null;
      const looseKey = looseA !== null && looseB !== null && looseA !== looseB ? pairKey(looseA, looseB) : null;
      const matchesExisting = looseKey !== null && existingByKey.has(looseKey);
      if (!matchesExisting) {
        if ('reason' in sideA) fail(COLUMN.a, this.reasonWithHints(sideA, catalog), cellText(c.a));
        if ('reason' in sideB) fail(COLUMN.b, this.reasonWithHints(sideB, catalog), cellText(c.b));
      }

      const severityText = cellText(c.severity);
      const severity = SEVERITY_BY_NAME.get(normalizeImportName(severityText));
      if (severity === undefined) fail(COLUMN.severity, severityText === '' ? `bắt buộc — chọn "${SEVERITY_LABELS.CONTRAINDICATED}" hoặc "${SEVERITY_LABELS.CAUTION}".` : `phải là "${SEVERITY_LABELS.CONTRAINDICATED}" hoặc "${SEVERITY_LABELS.CAUTION}".`, severityText);
      else draft.severity = severity;

      const management = cellText(c.management);
      if (management.length > DRUG_INTERACTION_TEXT_MAX) fail(COLUMN.management, `tối đa ${DRUG_INTERACTION_TEXT_MAX.toLocaleString('vi-VN')} ký tự (hiện ${management.length.toLocaleString('vi-VN')}).`, management.slice(0, 60));

      if (draft.errors.length > 0) continue;
      let key: string;
      if (matchesExisting && looseKey !== null) key = looseKey;
      else {
        if ('reason' in sideA || 'reason' in sideB) continue;
        const keyA = sideKey(sideA.side.names, sideA.side.groupCodes);
        const keyB = sideKey(sideB.side.names, sideB.side.groupCodes);
        if (keyA === keyB) {
          fail(COLUMN.b, 'hai bên của cặp phải khác nhau.', cellText(c.b));
          continue;
        }
        key = pairKey(keyA, keyB);
      }
      const matched = existingByKey.get(key);
      if (matched !== undefined) {
        draft.existing = true;
        draft.matched = matched;
        continue;
      }
      const firstRow = firstRowByKey.get(key);
      if (firstRow !== undefined) {
        fail(COLUMN.a, `cặp bị lặp trong file (cùng hai bên với dòng ${firstRow}) — xoá một dòng.`, cellText(c.a));
        continue;
      }
      firstRowByKey.set(key, r.rowNumber);

      if ('reason' in sideA || 'reason' in sideB) continue; // chỉ để thu hẹp kiểu: bên không tra được chỉ tới đây khi khớp cặp đã có, đã `continue` ở trên
      const toSide = ({ label, names, groupCodes }: ParsedSide) => ({ label, names, groupCodes });
      const parsed = createDrugInteractionRequestSchema.safeParse({ a: toSide(sideA.side), b: toSide(sideB.side), severity: draft.severity, ...(management !== '' ? { management } : {}) });
      if (!parsed.success) {
        fail(COLUMN.a, 'giá trị không hợp lệ — kiểm tra lại theo hướng dẫn ở sheet "Hướng dẫn".', cellText(c.a));
        continue;
      }
      draft.parsed = parsed.data;
      // Bảng "Hợp lệ" hiện TÊN CHÍNH đã khớp danh mục; chữ gõ trong file chỉ kèm theo khi khác tên chính.
      const typedIfDifferent = (side: ParsedSide, typedRaw: string): string | undefined => (side.typedItems.join('|') === side.labels.join('|') ? undefined : collapseSpaces(typedRaw));
      draft.resolved = { a: sideA.side.label, b: sideB.side.label, aInput: typedIfDifferent(sideA.side, cellText(c.a)), bInput: typedIfDifferent(sideB.side, cellText(c.b)) };
    }
    return { drafts, exampleRowCount: rows.length - realRows.length };
  }
}
