import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  IMPORT_CONTROL_TYPE_LABELS,
  IMPORT_ITEM_TYPE_LABELS,
  IMPORT_NO_LABEL,
  IMPORT_YES_LABEL,
  IMPORT_DOSE_AGE_UNIT_LABELS,
  IMPORT_DOSE_MODE_LABELS,
  IMPORT_DOSE_RULE_KIND_LABELS,
  IMPORT_DOSE_STEP_LABELS,
  DrugDoseRuleInvalidError,
  maxDataScope,
  parseImportControlType,
  parseImportDoseAgeUnit,
  parseImportDoseMode,
  parseImportDoseRuleKind,
  parseImportDoseStep,
  parseImportInteger,
  parseImportItemType,
  parseImportStrength,
  parseImportSupplyUsageNature,
  parseImportYesNo,
  IMPORT_SUPPLY_USAGE_NATURE_LABELS,
} from '@nexamed/core';
import {
  createDrugRequestSchema,
  doseStrengthSchema,
  drugDosePresetInputSchema,
  drugDoseRuleInputSchema,
  isDoseOnDrugGrid,
  MAX_DRUG_DOSE_RULES,
  DRUG_IMPORT_EXAMPLE_CODE_PREFIX,
  DRUG_IMPORT_MAX_ROWS,
  MAX_DRUG_DOSE_PRESETS,
  type CreateDrugRequest,
  type DrugImportCommitResponse,
  type DrugImportPreviewResponse,
  type DrugImportRowError,
  type DrugDosePresetInput,
  type DrugDoseRuleInput,
  type DrugImportDoseUpdateRow,
  type DrugImportValidRow,
  type DrugIngredientInput,
  type DrugUnitInput,
  type ImportInspectResponse,
  type ImportMappingChoice,
  type ImportMappingView,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findScopesForUserPermission } from '../../infrastructure/persistence/permission-lookup.helper';
import type { RequestMeta } from '../../common/request-meta';
import { CatalogNameResolver, createNewCatalogItems, neededNewItems, replaceTemporaryCode, type NewCatalogItem } from '../../common/excel-import/catalog-name-resolver';
import { cellText, collapseSpaces, IMPORT_TRANSACTION_TIMEOUT_MS, inspectImportFile, loadWorkbook, readSheetRows, type Cell } from '../../common/excel-import/excel-import';
import { ImportAliasService } from '../import-alias/import-alias.service';
import { ReferenceCatalogService } from '../reference-catalog/reference-catalog.service';
import { DrugRepository } from './drug.repository';
import { assertDoseRulesValid, DrugService } from './drug.service';
import { toDoseRuleItem } from './drug-dose-rule.repository';
import {
  DOSE_PRESET_COLUMNS,
  DOSE_RULE_COLUMNS,
  SHEET_DOSE_PRESETS,
  SHEET_DOSE_RULES,
  INGREDIENT_COLUMNS,
  ITEM_COLUMNS,
  SHEET_INGREDIENTS,
  SHEET_ITEMS,
  SHEET_UNITS,
  UNIT_COLUMNS,
  type ImportColumn,
  type ImportRecord,
} from './drug-import.columns';
import {
  buildDrugExportWorkbook,
  buildDrugImportTemplate,
  DRUG_IMPORT_CATEGORIES,
  DRUG_IMPORT_CATEGORY_LABELS,
  type DrugImportCategory,
} from './drug-import.workbook';

const SHEET_ORDER: Record<string, number> = { [SHEET_ITEMS]: 0, [SHEET_INGREDIENTS]: 1, [SHEET_UNITS]: 2, [SHEET_DOSE_PRESETS]: 3, [SHEET_DOSE_RULES]: 4 };

interface ItemDraft {
  rowNumber: number;
  code: string;
  name: string;
  itemType: 'MEDICINE' | 'SUPPLY' | null;
  /** Mã đã có trong hệ thống — bỏ qua toàn bộ (không đối chiếu thêm). */
  existing: boolean;
  errors: DrugImportRowError[];
  ingredients: DrugIngredientInput[];
  units: DrugUnitInput[];
  /** "Liều mẫu" của thuốc (sheet "Liều mẫu", #306 GĐ7). */
  dosePresets: DrugDosePresetInput[];
  /** Giá riêng từng bậc quy đổi (cùng thứ tự `units`) — dùng kiểm "điền đủ hoặc để trống hết". */
  unitPrices: (number | null)[];
  ingredientRowCount: number;
  unitRowCount: number;
  dosePresetRowCount: number;
  /** Hàm lượng/bước liều đọc từ 3 cột cuối sheet 1 (#335) — `undefined` = ô trống (thuốc mới: mặc định; thuốc có sẵn: giữ nguyên). Hàm lượng ở đơn vị đời thường (mg, số đơn vị liều). */
  doseControl: { strengthMg?: number; strengthPer?: number; step?: 0.25 | 0.5 | 0.1 };
  /** "Quy tắc liều" của thuốc (sheet "Quy tắc liều", #335) + số dòng của từng quy tắc trong file (để báo lỗi đúng dòng). */
  doseRules: DrugDoseRuleInput[];
  doseRuleRows: number[];
  /** Số dòng quy tắc trong file của mã này (kể cả dòng lỗi/của thuốc có sẵn) — cho màn xem trước. */
  doseRuleRowCount: number;
  /** Thuốc có sẵn mà file mang dữ liệu kiểm soát liều: phần sẽ cập nhật khi commit (chỉ đặt khi không có lỗi). */
  doseUpdate?: { id: string; strengthMg?: number; strengthPer?: number; step?: 0.25 | 0.5 | 0.1; rules?: DrugDoseRuleInput[] };
  /** Khoá danh mục chưa có mà mặt hàng này tham chiếu — chỉ tạo mới nếu mặt hàng hợp lệ. */
  newKeys: Set<string>;
  baseUnitCode: string | undefined;
  fields: Record<string, unknown>;
  parsed?: CreateDrugRequest;
}

interface Analysis {
  drafts: ItemDraft[];
  looseErrors: DrugImportRowError[];
  newItems: ReadonlyMap<string, NewCatalogItem<DrugImportCategory>>;
  /** Bước "Ghép tên" (#306 GĐ3) và các lựa chọn "mục có sẵn" cần nhớ cho lần nhập sau. */
  mapping: ImportMappingView;
  aliasesToRemember: { key: string; label: string; code: string }[];
  exampleRowCount: number;
}

const text = cellText;
const collapse = collapseSpaces;

/** Lý do bộ quy tắc không hợp lệ (chồng khoảng tuổi/cân nặng, thiếu hàm lượng) hoặc `null` — cùng kiểm với form thuốc (`assertDoseRulesValid`). */
function doseRuleProblem(rules: DrugDoseRuleInput[], strengthMg: number | null): string | null {
  if (rules.length === 0) return null;
  try {
    assertDoseRulesValid(rules.map((r, i) => ({ ...r, id: String(i) })), strengthMg);
    return null;
  } catch (error) {
    if (error instanceof DrugDoseRuleInvalidError) return error.message;
    throw error;
  }
}

/** Cột của sheet "Quy tắc liều" ứng với đường dẫn lỗi của `drugDoseRuleInputSchema` — để báo lỗi đúng ô. */
const DOSE_RULE_ISSUE_COLUMN: Record<string, string> = {
  label: 'label',
  ageFrom: 'ageFrom',
  ageTo: 'ageTo',
  weightFromKg: 'weightFrom',
  weightToKg: 'weightTo',
  kind: 'kind',
  doseLow: 'doseLow',
  doseHigh: 'doseHigh',
  dosesPerDayMin: 'dosesPerDayMin',
  dosesPerDayMax: 'dosesPerDayMax',
  minIntervalHours: 'minIntervalHours',
  maxPerDoseMg: 'maxPerDoseMg',
  maxPerDay: 'maxPerDay',
};

function isExampleCode(code: string): boolean {
  return code.toLowerCase().startsWith(DRUG_IMPORT_EXAMPLE_CODE_PREFIX.toLowerCase());
}

/**
 * Nhập/Xuất Excel "Thuốc & Vật tư y tế" (docs/DECISIONS.md #210) — khuôn `WorkShiftAssignmentImportService`:
 * `preview` chỉ đọc + đối chiếu, `commit` đọc lại ĐÚNG file rồi ghi trong MỘT transaction (hoặc nhập đủ
 * hoặc không nhập gì). Quy tắc kiểm hợp lệ KHÔNG viết lại — dùng thẳng `createDrugRequestSchema` (cùng
 * form "Thêm mặt hàng"); phần riêng của nhập file chỉ là đọc ô, đối chiếu TÊN → mã danh mục, và gom
 * dòng con (hoạt chất/quy đổi) theo Mã thuốc. Tên danh mục chưa có thì tự tạo mới lúc commit (cần quyền
 * `reference_catalog.manage`; thiếu quyền → dòng đó là lỗi, không tạo gì).
 */
@Injectable()
export class DrugImportService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly drugRepository: DrugRepository,
    private readonly drugService: DrugService,
    private readonly referenceCatalogService: ReferenceCatalogService,
    private readonly importAliasService: ImportAliasService,
  ) {}

  async buildTemplate(tenantId: string): Promise<Buffer> {
    const build = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rows = await this.referenceCatalogService.listAllForImport(tx, tenantId, [...DRUG_IMPORT_CATEGORIES]);
      const names = Object.fromEntries(DRUG_IMPORT_CATEGORIES.map((c) => [c, [] as string[]])) as Record<DrugImportCategory, string[]>;
      for (const r of rows) {
        if (r.isActive) names[r.category as DrugImportCategory].push(r.name);
      }
      return () => buildDrugImportTemplate(names);
    }, { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS });
    return build();
  }

  async buildExport(tenantId: string, actorId: string, meta: RequestMeta): Promise<Buffer> {
    const build = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const drugs = await this.drugRepository.list(tx, tenantId, { includeInactive: true, itemType: ['MEDICINE', 'SUPPLY'] }); // vắc-xin có bản xuất riêng, không nằm trong mẫu nhập thuốc/vật tư
      const catalogRows = await this.referenceCatalogService.listAllForImport(tx, tenantId, [...DRUG_IMPORT_CATEGORIES]);
      const nameByCode = new Map(catalogRows.map((r) => [`${r.category}|${r.code}`, r.name]));
      const nameOf = (category: DrugImportCategory, code: string | null): string => (code ? (nameByCode.get(`${category}|${code}`) ?? code) : '');
      const yesNo = (v: boolean): string => (v ? IMPORT_YES_LABEL : IMPORT_NO_LABEL);

      const items: ImportRecord[] = [];
      const ingredients: ImportRecord[] = [];
      const units: ImportRecord[] = [];
      const dosePresets: ImportRecord[] = [];
      const doseRules: ImportRecord[] = [];
      for (const d of drugs) {
        const medicine = d.itemType === 'MEDICINE';
        items.push({
          code: d.code,
          name: d.name,
          itemType: IMPORT_ITEM_TYPE_LABELS[d.itemType === 'SUPPLY' ? 'SUPPLY' : 'MEDICINE'],
          baseUnit: nameOf('UNIT', d.baseUnitCode),
          price: d.defaultSellPrice === null ? '' : Number(d.defaultSellPrice),
          manufacturer: nameOf('MANUFACTURER', d.manufacturerCode),
          isBatchManaged: yesNo(d.isBatchManaged),
          internalUseOnly: yesNo(d.internalUseOnly),
          drugGroup: medicine ? nameOf('DRUG_GROUP', d.drugGroupCode) : '',
          supplyGroup: medicine ? '' : nameOf('SUPPLY_GROUP', d.drugGroupCode),
          supplyUsageNature: !medicine && d.supplyUsageNature ? IMPORT_SUPPLY_USAGE_NATURE_LABELS[d.supplyUsageNature] : '',
          route: nameOf('DRUG_ROUTE', d.routeCode),
          registrationNumber: d.registrationNumber ?? '',
          dosageForm: nameOf('DOSAGE_FORM', d.dosageForm),
          country: nameOf('COUNTRY_OF_ORIGIN', d.countryOfOrigin),
          controlType: medicine ? IMPORT_CONTROL_TYPE_LABELS[d.controlType] : '',
          isPrescriptionOnly: medicine ? yesNo(d.isPrescriptionOnly) : '',
          isTraditional: medicine ? yesNo(d.isTraditional) : '',
          isSplittable: medicine ? yesNo(d.isSplittable) : '',
          doseMode: medicine ? IMPORT_DOSE_MODE_LABELS[d.doseMode] : '',
          doseUnit: medicine ? nameOf('UNIT', d.doseUnitCode) : '',
          dosePerBaseUnit: medicine && d.dosePerBaseUnit !== null ? Number(d.dosePerBaseUnit) : '',
          nationalCode: d.nationalCode ?? '',
          barcode: d.barcode ?? '',
          shortcutCode: d.shortcutCode ?? '',
          packagingSpec: d.packagingSpec ?? '',
          storageCondition: nameOf('STORAGE_CONDITION', d.storageConditions),
          storageLocation: nameOf('STORAGE_LOCATION', d.storageLocation),
          defaultDosage: d.defaultDosage ?? '',
          usageInstruction: d.usageInstruction ?? '',
          contraindications: d.contraindications ?? '',
          minStockAlert: d.minStockAlert ?? '',
          maxStockAlert: d.maxStockAlert ?? '',
          doseStrengthMg: medicine && d.doseStrengthMg !== null ? d.doseStrengthMg / 1000 : '',
          doseStrengthPer: medicine && d.doseStrengthPer !== null ? d.doseStrengthPer / 1000 : '',
          doseStep: medicine ? (IMPORT_DOSE_STEP_LABELS[String(d.doseStepMilli / 1000) as keyof typeof IMPORT_DOSE_STEP_LABELS] ?? '') : '',
          // Cột phụ cuối sheet 1 — `addDataSheet` đọc khoá `__<tiêu đề>`; bộ đọc nhập bỏ qua cột này.
          '__Trạng thái': d.isActive ? 'Đang dùng' : 'Đã ẩn',
        });
        for (const ing of d.ingredients) {
          ingredients.push({
            code: d.code,
            ingredient: nameOf('ACTIVE_INGREDIENT', ing.activeIngredientCode),
            strength: ing.strengthValue / 1000,
            strengthUnit: nameOf('UNIT', ing.strengthUnitCode),
          });
        }
        for (const p of d.dosePresets) {
          dosePresets.push({ code: d.code, name: p.name, morning: Number(p.doseMorning) || '', noon: Number(p.doseNoon) || '', afternoon: Number(p.doseAfternoon) || '', evening: Number(p.doseEvening) || '' });
        }
        for (const row of d.doseRules) {
          const r = toDoseRuleItem(row);
          doseRules.push({
            code: d.code,
            label: r.label,
            ageFrom: r.ageFrom?.value ?? '',
            ageFromUnit: r.ageFrom ? IMPORT_DOSE_AGE_UNIT_LABELS[r.ageFrom.unit] : '',
            ageTo: r.ageTo?.value ?? '',
            ageToUnit: r.ageTo ? IMPORT_DOSE_AGE_UNIT_LABELS[r.ageTo.unit] : '',
            weightFrom: r.weightFromKg ?? '',
            weightTo: r.weightToKg ?? '',
            kind: IMPORT_DOSE_RULE_KIND_LABELS[r.kind],
            doseLow: r.doseLow ?? '',
            doseHigh: r.doseHigh ?? '',
            dosesPerDayMin: r.dosesPerDayMin ?? '',
            dosesPerDayMax: r.dosesPerDayMax ?? '',
            minIntervalHours: r.minIntervalHours ?? '',
            maxPerDoseMg: r.maxPerDoseMg ?? '',
            maxPerDay: r.maxPerDay ?? '',
          });
        }
        for (const u of d.units) {
          units.push({ code: d.code, unit: nameOf('UNIT', u.unitCode), factor: u.factorToUnitBelow, price: u.sellPrice === null ? '' : Number(u.sellPrice) });
        }
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'drug.exported',
        entityType: 'drug',
        entityId: tenantId,
        afterJson: { count: drugs.length },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return () => buildDrugExportWorkbook(items, ingredients, units, dosePresets, doseRules);
    }, { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS });
    return build();
  }

  /** Bước 1 của hộp thoại nhập: liệt kê sheet + nhận diện cột (chỉ đọc file, không chạm CSDL). */
  inspect(fileBuffer: Buffer): Promise<ImportInspectResponse> {
    return inspectImportFile(fileBuffer, {
      selectable: false,
      main: { name: SHEET_ITEMS, columns: ITEM_COLUMNS },
      companions: [
        { name: SHEET_INGREDIENTS, columns: INGREDIENT_COLUMNS },
        { name: SHEET_UNITS, columns: UNIT_COLUMNS },
        { name: SHEET_DOSE_PRESETS, columns: DOSE_PRESET_COLUMNS },
        { name: SHEET_DOSE_RULES, columns: DOSE_RULE_COLUMNS },
      ],
    });
  }

  async preview(tenantId: string, actorId: string, fileBuffer: Buffer, mappings: ReadonlyMap<string, ImportMappingChoice> = new Map()): Promise<DrugImportPreviewResponse> {
    return this.unitOfWork.runInTenantScope(
      tenantId,
      async (tx) => {
        const analysis = await this.analyze(tx, tenantId, actorId, fileBuffer, mappings);
        return this.toPreview(analysis);
      },
      { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS },
    );
  }

  async commit(tenantId: string, actorId: string, fileBuffer: Buffer, meta: RequestMeta, mappings: ReadonlyMap<string, ImportMappingChoice> = new Map()): Promise<DrugImportCommitResponse> {
    return this.unitOfWork.runInTenantScope(
      tenantId,
      async (tx) => {
        const analysis = await this.analyze(tx, tenantId, actorId, fileBuffer, mappings);
        const preview = this.toPreview(analysis);
        const valid = analysis.drafts.filter((d) => d.parsed);

        // Tạo trước các mục danh mục chưa có (mã tự sinh) rồi thay mã tạm trong từng mặt hàng.
        const newCodes = await createNewCatalogItems(this.referenceCatalogService, tx, tenantId, actorId, preview.newCatalogItems, meta);
        const fixCode = (c: string): string => replaceTemporaryCode(c, newCodes);
        const fixOptional = (c: string | undefined): string | undefined => (c === undefined ? undefined : fixCode(c));

        for (const draft of valid) {
          const dto = draft.parsed!;
          await this.drugService.createInTx(
            tx,
            tenantId,
            actorId,
            {
              ...dto,
              baseUnitCode: fixCode(dto.baseUnitCode),
              manufacturerCode: fixCode(dto.manufacturerCode),
              drugGroupCode: fixOptional(dto.drugGroupCode),
              routeCode: fixOptional(dto.routeCode),
              dosageForm: fixOptional(dto.dosageForm),
              countryOfOrigin: fixOptional(dto.countryOfOrigin),
              storageConditions: fixOptional(dto.storageConditions),
              storageLocation: fixOptional(dto.storageLocation),
              doseUnitCode: dto.doseUnitCode == null ? dto.doseUnitCode : fixCode(dto.doseUnitCode),
              ingredients: dto.ingredients.map((i) => ({ ...i, activeIngredientCode: fixCode(i.activeIngredientCode), strengthUnitCode: fixCode(i.strengthUnitCode) })),
              units: dto.units.map((u) => ({ ...u, unitCode: fixCode(u.unitCode) })),
            },
            meta,
          );
        }

        // Thuốc có sẵn mà file mang hàm lượng/bước liều/quy tắc liều: chỉ thay phần kiểm soát liều (#335).
        const doseUpdates = analysis.drafts.filter((d) => d.doseUpdate);
        for (const draft of doseUpdates) {
          const u = draft.doseUpdate!;
          await this.drugService.applyDoseControlInTx(tx, tenantId, actorId, u.id, { doseStrengthMg: u.strengthMg, doseStrengthPer: u.strengthPer, doseStep: u.step, doseRules: u.rules }, meta);
        }

        // Nhớ các tên đã được người dùng ghép với mục có sẵn để lần nhập sau tự ghép.
        await this.importAliasService.saveCatalogAliases(tx, tenantId, actorId, analysis.aliasesToRemember);

        const result: DrugImportCommitResponse = {
          createdCount: valid.length,
          duplicateCount: preview.duplicateRows.length,
          doseUpdatedCount: doseUpdates.length,
          errorCount: preview.errorRows.length,
          newCatalogItemCount: preview.newCatalogItems.length,
        };
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'drug.imported',
          entityType: 'drug',
          entityId: tenantId,
          afterJson: { ...result, rememberedMappingCount: analysis.aliasesToRemember.length },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
        return result;
      },
      { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS },
    );
  }

  private toPreview(analysis: Analysis): DrugImportPreviewResponse {
    const toRow = (d: ItemDraft): DrugImportValidRow => ({
      rowNumber: d.rowNumber,
      code: d.code,
      name: d.name,
      itemType: d.itemType ?? 'MEDICINE',
      ingredientCount: d.ingredientRowCount,
      unitCount: d.unitRowCount,
      doseRuleCount: d.existing ? d.doseRuleRowCount : d.doseRules.length,
    });
    const valid = analysis.drafts.filter((d) => d.parsed);
    const duplicates = analysis.drafts.filter((d) => d.existing);
    const doseUpdateRows: DrugImportDoseUpdateRow[] = analysis.drafts
      .filter((d) => d.doseUpdate)
      .map((d) => ({ rowNumber: d.rowNumber, code: d.code, name: d.name, doseRuleCount: d.doseUpdate!.rules?.length ?? 0 }));

    // Chỉ tạo mới danh mục mà mặt hàng HỢP LỆ tham chiếu (mặt hàng lỗi không để lại rác trong danh mục dùng chung).
    const neededKeys = new Set<string>();
    for (const d of valid) for (const k of d.newKeys) neededKeys.add(k);
    const newCatalogItems = neededNewItems(analysis.newItems, neededKeys, DRUG_IMPORT_CATEGORIES);

    const errorRows = [...analysis.looseErrors, ...analysis.drafts.flatMap((d) => d.errors)].sort(
      (a, b) => (SHEET_ORDER[a.sheet] ?? 9) - (SHEET_ORDER[b.sheet] ?? 9) || a.rowNumber - b.rowNumber,
    );

    return {
      validRows: valid.map(toRow),
      duplicateRows: duplicates.map(toRow),
      doseUpdateRows,
      errorRows,
      newCatalogItems,
      mapping: analysis.mapping,
      exampleRowCount: analysis.exampleRowCount,
    };
  }

  /** Đọc + đối chiếu toàn file (CHỈ đọc DB). `preview` và `commit` dùng chung nên 2 bước luôn cho cùng kết quả. */
  private async analyze(tx: Prisma.TransactionClient, tenantId: string, actorId: string, fileBuffer: Buffer, mappings: ReadonlyMap<string, ImportMappingChoice>): Promise<Analysis> {
    const workbook = await loadWorkbook(fileBuffer);
    const itemSheet = workbook.getWorksheet(SHEET_ITEMS) ?? workbook.worksheets[0];
    const itemRows = readSheetRows(itemSheet, SHEET_ITEMS, ITEM_COLUMNS, DRUG_IMPORT_MAX_ROWS + 1_000);
    const ingredientRows = readSheetRows(workbook.getWorksheet(SHEET_INGREDIENTS), SHEET_INGREDIENTS, INGREDIENT_COLUMNS, DRUG_IMPORT_MAX_ROWS * 10);
    const unitRows = readSheetRows(workbook.getWorksheet(SHEET_UNITS), SHEET_UNITS, UNIT_COLUMNS, DRUG_IMPORT_MAX_ROWS * 10);
    const dosePresetRows = readSheetRows(workbook.getWorksheet(SHEET_DOSE_PRESETS), SHEET_DOSE_PRESETS, DOSE_PRESET_COLUMNS, DRUG_IMPORT_MAX_ROWS * 10);
    const doseRuleRows = readSheetRows(workbook.getWorksheet(SHEET_DOSE_RULES), SHEET_DOSE_RULES, DOSE_RULE_COLUMNS, DRUG_IMPORT_MAX_ROWS * 10);

    const realItemRows = itemRows.filter((r) => !isExampleCode(text(r.cells.code)));
    if (realItemRows.length > DRUG_IMPORT_MAX_ROWS) {
      throw new BadRequestException(`File có ${realItemRows.length.toLocaleString('vi-VN')} mặt hàng — tối đa ${DRUG_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} mặt hàng mỗi lần nhập, hãy chia nhỏ file.`);
    }

    const canCreateCatalog = maxDataScope(await findScopesForUserPermission(tx, tenantId, actorId, 'reference_catalog', 'manage')) !== 'none';
    // Cập nhật phần kiểm soát liều của thuốc CÓ SẴN là sửa thuốc → cần `drug.update` như form thuốc (nhập thuốc mới vẫn chỉ cần `drug.create`, #336).
    const canUpdateDrug = maxDataScope(await findScopesForUserPermission(tx, tenantId, actorId, 'drug', 'update')) !== 'none';

    const catalogRows = await this.referenceCatalogService.listAllForImport(tx, tenantId, [...DRUG_IMPORT_CATEGORIES]);
    const aliases = await this.importAliasService.catalogAliases(tx, tenantId);
    const resolver = new CatalogNameResolver<DrugImportCategory>(catalogRows, canCreateCatalog, DRUG_IMPORT_CATEGORY_LABELS, { aliases, choices: mappings });

    const existingDrugs = await this.drugRepository.listCodesAndShortcuts(tx, tenantId);
    const existingCodes = new Set(existingDrugs.map((d) => d.code));
    const existingBasics = new Map((await this.drugRepository.listDoseControlBasics(tx, tenantId)).map((d) => [d.code, d]));
    const existingShortcuts = new Set(existingDrugs.map((d) => d.shortcutCode).filter((s): s is string => !!s));

    const looseErrors: DrugImportRowError[] = [];
    let exampleRowCount = itemRows.length - realItemRows.length;
    const drafts: ItemDraft[] = [];
    const byCode = new Map<string, ItemDraft>();

    const err = (draft: ItemDraft | null, sheet: string, rowNumber: number, code: string, reason: string, where?: { column: string; value: string }): void => {
      (draft ? draft.errors : looseErrors).push({ sheet, rowNumber, code: code || '(trống)', reason, ...where });
    };
    /** Cột lỗi + giá trị gốc ở ô đó, tra theo khoá cột của sheet. */
    const at = (columns: ImportColumn[], key: string, cells: Record<string, Cell>): { column: string; value: string } => ({
      column: columns.find((c) => c.key === key)?.label ?? key,
      value: text(cells[key]),
    });

    /** Tên → mã danh mục. Trả `undefined` (và ghi lỗi) khi tên đang bị ẩn hoặc chưa có mà không có quyền tạo. */
    const resolve = (draft: ItemDraft, category: DrugImportCategory, raw: Cell | undefined, sheet: string, rowNumber: number): string | undefined => {
      const result = resolver.resolve(category, text(raw));
      if (!result.ok) {
        err(draft, sheet, rowNumber, draft.code, result.reason, { column: DRUG_IMPORT_CATEGORY_LABELS[category], value: text(raw) });
        return undefined;
      }
      if (result.newKey !== null) draft.newKeys.add(result.newKey);
      return result.code;
    };

    const requiredCatalog = (draft: ItemDraft, category: DrugImportCategory, raw: Cell | undefined, columnLabel: string, sheet: string, rowNumber: number): string | undefined => {
      if (text(raw) === '') {
        err(draft, sheet, rowNumber, draft.code, `Thiếu ${columnLabel}.`, { column: columnLabel, value: '' });
        return undefined;
      }
      return resolve(draft, category, raw, sheet, rowNumber);
    };

    /** 3 cột cuối sheet 1 (#335): hàm lượng tính liều, số đơn vị liều tương ứng, bước liều. Ô trống = không đặt (thuốc mới dùng mặc định, thuốc có sẵn giữ nguyên). */
    const parseDoseControl = (c: Record<string, Cell>, itemErr: (reason: string, key?: string) => void): ItemDraft['doseControl'] => {
      const mg = parseImportStrength(c.doseStrengthMg);
      const per = parseImportStrength(c.doseStrengthPer);
      const step = parseImportDoseStep(c.doseStep);
      const valid = (v: typeof mg): boolean => v.ok && (v.value === null || doseStrengthSchema.safeParse(v.value / 1000).success);
      const mgOk = valid(mg);
      const perOk = valid(per);
      if (!mgOk) itemErr('"Hàm lượng tính liều mg" phải là số dương (tối đa 3 chữ số thập phân).', 'doseStrengthMg');
      if (!perOk) itemErr('"Hàm lượng trong mỗi" phải là số dương (tối đa 3 chữ số thập phân).', 'doseStrengthPer');
      const out: ItemDraft['doseControl'] = {};
      if (mgOk && perOk) {
        const mgValue = mg.ok ? mg.value : null;
        const perValue = per.ok ? per.value : null;
        if ((mgValue === null) !== (perValue === null)) itemErr('"Hàm lượng tính liều mg" và "Hàm lượng trong mỗi" phải điền cùng nhau.', mgValue === null ? 'doseStrengthMg' : 'doseStrengthPer');
        else if (mgValue !== null && perValue !== null) {
          out.strengthMg = mgValue / 1000;
          out.strengthPer = perValue / 1000;
        }
      }
      if (!step.ok) itemErr('"Bước liều" phải là ¼, ½ hoặc 0,1.', 'doseStep');
      else if (step.value !== null) out.step = step.value;
      return out;
    };

    // ---- Sheet 1: mặt hàng ----
    for (const r of itemRows) {
      const code = text(r.cells.code);
      if (isExampleCode(code)) continue;
      const draft: ItemDraft = {
        rowNumber: r.rowNumber,
        code,
        name: text(r.cells.name),
        itemType: null,
        existing: false,
        errors: [],
        ingredients: [],
        units: [],
        dosePresets: [],
        unitPrices: [],
        ingredientRowCount: 0,
        unitRowCount: 0,
        dosePresetRowCount: 0,
        doseControl: {},
        doseRules: [],
        doseRuleRows: [],
        doseRuleRowCount: 0,
        newKeys: new Set(),
        baseUnitCode: undefined,
        fields: {},
      };
      drafts.push(draft);
      const itemErr = (reason: string, key?: string): void => err(draft, SHEET_ITEMS, r.rowNumber, code, reason, key ? at(ITEM_COLUMNS, key, r.cells) : undefined);

      if (code === '') {
        itemErr('Thiếu Mã.', 'code');
        continue;
      }
      const dup = byCode.get(code);
      if (dup) {
        itemErr(`Mã bị lặp trong file (đã có ở dòng ${dup.rowNumber}).`, 'code');
        continue;
      }
      byCode.set(code, draft);

      const type = parseImportItemType(r.cells.itemType);
      if (!type.ok) itemErr('Loại phải là "Thuốc" hoặc "Vật tư".', 'itemType');
      else if (type.value === null) itemErr('Thiếu Loại (Thuốc hoặc Vật tư).', 'itemType');
      else draft.itemType = type.value;

      if (existingCodes.has(code)) {
        draft.existing = true;
        draft.errors = [];
        // Thuốc có sẵn bị bỏ qua hoàn toàn, TRỪ phần kiểm soát liều (#335): ô trống = giữ nguyên.
        if (draft.itemType === 'MEDICINE') draft.doseControl = parseDoseControl(r.cells, itemErr);
        continue;
      }
      if (draft.name === '') itemErr('Thiếu Tên.', 'name');
      if (draft.itemType === null) continue;
      const medicine = draft.itemType === 'MEDICINE';
      const c = r.cells;

      const baseUnit = requiredCatalog(draft, 'UNIT', c.baseUnit, 'Đơn vị cơ sở', SHEET_ITEMS, r.rowNumber);
      draft.baseUnitCode = baseUnit;
      const manufacturer = requiredCatalog(draft, 'MANUFACTURER', c.manufacturer, 'Hãng sản xuất', SHEET_ITEMS, r.rowNumber);

      const internal = parseImportYesNo(c.internalUseOnly);
      if (!internal.ok) itemErr('"Chỉ dùng nội bộ" phải là Có hoặc Không.', 'internalUseOnly');
      const internalUseOnly = internal.ok ? (internal.value ?? false) : false;

      const price = parseImportInteger(c.price);
      if (!price.ok) itemErr('Giá bán phải là số nguyên không âm (đồng).', 'price');
      else if (price.value === null && !internalUseOnly) itemErr('Thiếu Giá bán (hoặc đặt "Chỉ dùng nội bộ" = Có).', 'price');

      const batch = parseImportYesNo(c.isBatchManaged);
      if (!batch.ok) itemErr('"Quản lý theo lô" phải là Có hoặc Không.', 'isBatchManaged');
      const minAlert = parseImportInteger(c.minStockAlert);
      if (!minAlert.ok) itemErr('Tồn tối thiểu phải là số nguyên không âm.', 'minStockAlert');
      const maxAlert = parseImportInteger(c.maxStockAlert);
      if (!maxAlert.ok) itemErr('Tồn tối đa phải là số nguyên không âm.', 'maxStockAlert');

      const optionalText = (v: Cell | undefined): string | undefined => (text(v) === '' ? undefined : text(v));
      const shortcut = optionalText(c.shortcutCode)?.toLowerCase();
      if (shortcut !== undefined && shortcut.length > 20) itemErr('Gõ tắt tối đa 20 ký tự.', 'shortcutCode');

      const fields: Record<string, unknown> = {
        code,
        name: draft.name,
        itemType: draft.itemType,
        isBatchManaged: batch.ok ? (batch.value ?? true) : true,
        internalUseOnly,
        baseUnitCode: baseUnit,
        defaultSellPrice: price.ok ? (price.value ?? undefined) : undefined,
        manufacturerCode: manufacturer,
        nationalCode: optionalText(c.nationalCode),
        packagingSpec: optionalText(c.packagingSpec),
        shortcutCode: shortcut,
        minStockAlert: minAlert.ok ? (minAlert.value ?? undefined) : undefined,
        maxStockAlert: maxAlert.ok ? (maxAlert.value ?? undefined) : undefined,
        registrationNumber: optionalText(c.registrationNumber),
        barcode: optionalText(c.barcode),
      };
      const optionalCatalog = (category: DrugImportCategory, v: Cell | undefined): string | undefined => (text(v) === '' ? undefined : resolve(draft, category, v, SHEET_ITEMS, r.rowNumber));
      // Cột dùng chung cả Thuốc lẫn Vật tư (tuỳ chọn): nước sản xuất, bảo quản, vị trí (#297).
      Object.assign(fields, {
        countryOfOrigin: optionalCatalog('COUNTRY_OF_ORIGIN', c.country),
        storageConditions: optionalCatalog('STORAGE_CONDITION', c.storageCondition),
        storageLocation: optionalCatalog('STORAGE_LOCATION', c.storageLocation),
      });

      if (!medicine) {
        const nature = parseImportSupplyUsageNature(c.supplyUsageNature);
        if (!nature.ok) itemErr('"Tính chất sử dụng" phải là Dùng 1 lần hoặc Tái sử dụng.', 'supplyUsageNature');
        Object.assign(fields, {
          drugGroupCode: requiredCatalog(draft, 'SUPPLY_GROUP', c.supplyGroup, 'Phân nhóm VTYT', SHEET_ITEMS, r.rowNumber),
          // Để trống → giữ "chưa phân loại" (null), KHÔNG tự điền "Dùng 1 lần" (chủ dự án chốt 12/11/2026, #297 bổ sung 4).
          supplyUsageNature: nature.ok ? nature.value : null,
        });
      }

      if (medicine) {
        draft.doseControl = parseDoseControl(c, itemErr);
        const control = parseImportControlType(c.controlType);
        if (!control.ok) itemErr('Phân loại kiểm soát phải là Thường, Độc, Gây nghiện, Hướng thần hoặc Tiền chất.', 'controlType');
        const rx = parseImportYesNo(c.isPrescriptionOnly);
        if (!rx.ok) itemErr('"Chỉ bán theo đơn" phải là Có hoặc Không.', 'isPrescriptionOnly');
        const traditional = parseImportYesNo(c.isTraditional);
        if (!traditional.ok) itemErr('"Đông y" phải là Có hoặc Không.', 'isTraditional');
        const splittable = parseImportYesNo(c.isSplittable);
        if (!splittable.ok) itemErr('"Cho phép chia nhỏ" phải là Có hoặc Không.', 'isSplittable');
        const doseMode = parseImportDoseMode(c.doseMode);
        if (!doseMode.ok) itemErr('"Cách kê liều" phải là Theo buổi hoặc Khi cần.', 'doseMode');
        // Mỗi đơn vị cơ sở chứa: số thật (bội của ¼) — bộ đọc hàm lượng trả số ×1000, chia lại. Đơn vị liều và dung tích phải đi cùng nhau (schema chung kiểm).
        const perUnit = parseImportStrength(c.dosePerBaseUnit);
        if (!perUnit.ok) itemErr('"Mỗi đơn vị cơ sở chứa" phải là số dương (ví dụ 60 hoặc 2,5).', 'dosePerBaseUnit');
        Object.assign(fields, {
          controlType: control.ok ? (control.value ?? 'NORMAL') : 'NORMAL',
          isPrescriptionOnly: rx.ok ? (rx.value ?? true) : true,
          isTraditional: traditional.ok ? (traditional.value ?? false) : false,
          isSplittable: splittable.ok ? (splittable.value ?? true) : true,
          doseMode: doseMode.ok ? (doseMode.value ?? 'SCHEDULED') : 'SCHEDULED',
          doseUnitCode: optionalCatalog('UNIT', c.doseUnit),
          dosePerBaseUnit: perUnit.ok && perUnit.value !== null ? perUnit.value / 1000 : undefined,
          drugGroupCode: optionalCatalog('DRUG_GROUP', c.drugGroup),
          routeCode: optionalCatalog('DRUG_ROUTE', c.route),
          dosageForm: optionalCatalog('DOSAGE_FORM', c.dosageForm),
          defaultDosage: optionalText(c.defaultDosage),
          usageInstruction: optionalText(c.usageInstruction),
          contraindications: optionalText(c.contraindications),
          doseStrengthMg: draft.doseControl.strengthMg,
          doseStrengthPer: draft.doseControl.strengthPer,
          doseStep: draft.doseControl.step,
        });
      }
      draft.fields = fields;
    }

    // ---- Sheet 2/3: dòng con theo Mã thuốc ----
    const childParent = (rowCode: string, sheet: string, rowNumber: number): ItemDraft | null | undefined => {
      const where = { column: 'Mã thuốc', value: rowCode };
      if (rowCode === '') {
        err(null, sheet, rowNumber, '', 'Thiếu Mã thuốc.', where);
        return undefined;
      }
      const parent = byCode.get(rowCode);
      if (!parent) {
        err(
          null,
          sheet,
          rowNumber,
          rowCode,
          existingCodes.has(rowCode)
            ? 'Mã thuốc này đã có sẵn trong hệ thống — hoạt chất/quy đổi chỉ nhập kèm mặt hàng mới (sửa trực tiếp ở Danh mục).'
            : `Mã thuốc không có ở sheet "${SHEET_ITEMS}".`,
          where,
        );
        return undefined;
      }
      // Mặt hàng đã có sẵn (bỏ qua) hoặc lỗi loại → không xử lý dòng con (lỗi gốc đã báo ở sheet 1).
      return parent.existing || parent.itemType === null ? null : parent;
    };

    for (const r of ingredientRows) {
      const code = text(r.cells.code);
      if (isExampleCode(code)) {
        exampleRowCount++;
        continue;
      }
      const target = childParent(code, SHEET_INGREDIENTS, r.rowNumber);
      if (target === undefined) continue;
      if (target === null) {
        // Mặt hàng đã có sẵn/lỗi loại: chỉ đếm dòng con cho màn xem trước, không xử lý.
        const skipped = byCode.get(code);
        if (skipped) skipped.ingredientRowCount++;
        continue;
      }
      target.ingredientRowCount++;
      const e = (reason: string, key?: string): void => err(target, SHEET_INGREDIENTS, r.rowNumber, code, reason, key ? at(INGREDIENT_COLUMNS, key, r.cells) : undefined);
      if (target.itemType === 'SUPPLY') {
        e('Vật tư y tế không có hoạt chất/hàm lượng.', 'ingredient');
        continue;
      }
      const ingredient = requiredCatalog(target, 'ACTIVE_INGREDIENT', r.cells.ingredient, 'Hoạt chất', SHEET_INGREDIENTS, r.rowNumber);
      const strength = parseImportStrength(r.cells.strength);
      if (!strength.ok) e('Hàm lượng phải là số không âm (tối đa 3 chữ số thập phân).', 'strength');
      else if (strength.value === null) e('Thiếu Hàm lượng.', 'strength');
      const strengthUnit = requiredCatalog(target, 'UNIT', r.cells.strengthUnit, 'Đơn vị hàm lượng', SHEET_INGREDIENTS, r.rowNumber);
      if (ingredient !== undefined && strength.ok && strength.value !== null && strengthUnit !== undefined) {
        if (target.ingredients.some((i) => i.activeIngredientCode === ingredient)) {
          e(`Hoạt chất "${collapse(text(r.cells.ingredient))}" bị lặp ở cùng mã thuốc.`, 'ingredient');
        } else {
          target.ingredients.push({ activeIngredientCode: ingredient, strengthValue: strength.value, strengthUnitCode: strengthUnit });
        }
      }
    }

    for (const r of unitRows) {
      const code = text(r.cells.code);
      if (isExampleCode(code)) {
        exampleRowCount++;
        continue;
      }
      const parent = childParent(code, SHEET_UNITS, r.rowNumber);
      if (parent === undefined) continue;
      if (parent === null) {
        const dup = byCode.get(code);
        if (dup) dup.unitRowCount++;
        continue;
      }
      parent.unitRowCount++;
      const e = (reason: string, key?: string): void => err(parent, SHEET_UNITS, r.rowNumber, code, reason, key ? at(UNIT_COLUMNS, key, r.cells) : undefined);
      const unit = requiredCatalog(parent, 'UNIT', r.cells.unit, 'Đơn vị lớn hơn', SHEET_UNITS, r.rowNumber);
      const factor = parseImportInteger(r.cells.factor);
      if (!factor.ok || (factor.value !== null && factor.value < 1)) e('Quy đổi phải là số nguyên dương.', 'factor');
      else if (factor.value === null) e('Thiếu Quy đổi ra đơn vị ngay bên dưới.', 'factor');
      const price = parseImportInteger(r.cells.price);
      if (!price.ok) e('Giá bán phải là số nguyên không âm (đồng).', 'price');
      if (unit !== undefined && factor.ok && factor.value !== null && factor.value >= 1 && price.ok) {
        if (unit === parent.baseUnitCode) {
          e('Đơn vị lớn hơn không được trùng đơn vị cơ sở.', 'unit');
        } else if (parent.units.some((u) => u.unitCode === unit)) {
          e(`Đơn vị "${collapse(text(r.cells.unit))}" bị lặp ở cùng mã thuốc.`, 'unit');
        } else {
          parent.units.push({ unitCode: unit, sortOrder: parent.units.length, factorToUnitBelow: factor.value, sellPrice: price.value });
          parent.unitPrices.push(price.value);
        }
      }
    }

    for (const r of dosePresetRows) {
      const code = text(r.cells.code);
      if (isExampleCode(code)) {
        exampleRowCount++;
        continue;
      }
      const parent = childParent(code, SHEET_DOSE_PRESETS, r.rowNumber);
      if (parent === undefined) continue;
      if (parent === null) {
        const skipped = byCode.get(code);
        if (skipped) skipped.dosePresetRowCount++;
        continue;
      }
      parent.dosePresetRowCount++;
      const e = (reason: string, key?: string): void => err(parent, SHEET_DOSE_PRESETS, r.rowNumber, code, reason, key ? at(DOSE_PRESET_COLUMNS, key, r.cells) : undefined);
      if (parent.itemType === 'SUPPLY') {
        e('Vật tư y tế không có liều mẫu.', 'name');
        continue;
      }
      const doses: Record<string, number> = {};
      let doseOk = true;
      for (const [key, field] of [['morning', 'doseMorning'], ['noon', 'doseNoon'], ['afternoon', 'doseAfternoon'], ['evening', 'doseEvening']] as const) {
        const dose = parseImportStrength(r.cells[key]);
        // Lưới 1/20 của schema nhận cả 0,1; ở đây theo đúng "Bước liều" của thuốc (mặc định ¼, #335).
        if (!dose.ok || !isDoseOnDrugGrid((dose.value ?? 0) / 1000, parent.doseControl.step ?? 0.25)) {
          e('Liều phải là số không âm, bội của ¼ (0,25 / 0,5 / 1 / 1,5...), hoặc bội của 0,1 khi thuốc có Bước liều 0,1.', key);
          doseOk = false;
        } else doses[field] = (dose.value ?? 0) / 1000;
      }
      if (!doseOk) continue;
      const parsed = drugDosePresetInputSchema.safeParse({ name: collapse(text(r.cells.name)), ...doses });
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const key = ({ name: 'name', doseMorning: 'morning', doseNoon: 'noon', doseAfternoon: 'afternoon', doseEvening: 'evening' } as Record<string, string>)[String(issue.path[0])] ?? 'name';
          e(issue.message, key);
        }
        continue;
      }
      if (parent.dosePresets.some((p) => p.name.toLocaleLowerCase('vi-VN') === parsed.data.name.toLocaleLowerCase('vi-VN'))) {
        e(`Tên nhóm "${parsed.data.name}" bị lặp ở cùng mã thuốc.`, 'name');
      } else if (parent.dosePresets.length >= MAX_DRUG_DOSE_PRESETS) {
        e(`Mỗi thuốc tối đa ${MAX_DRUG_DOSE_PRESETS} nhóm liều mẫu.`, 'name');
      } else {
        parent.dosePresets.push(parsed.data);
      }
    }

    /** Một dòng sheet "Quy tắc liều" → quy tắc hợp lệ, hoặc `null` (đã ghi lỗi đúng ô). */
    const parseDoseRuleRow = (c: Record<string, Cell>, e: (reason: string, key?: string) => void): DrugDoseRuleInput | null => {
      let bad = false;
      const fail = (reason: string, key: string): undefined => {
        e(reason, key);
        bad = true;
        return undefined;
      };
      const age = (valueKey: string, unitKey: string): { value: number; unit: 'DAY' | 'MONTH' | 'YEAR' } | null | undefined => {
        const v = parseImportInteger(c[valueKey]);
        const u = parseImportDoseAgeUnit(c[unitKey]);
        if (!v.ok) return fail('Tuổi phải là số nguyên không âm.', valueKey);
        if (!u.ok) return fail('Đơn vị tuổi phải là ngày, tháng hoặc tuổi.', unitKey);
        if (v.value === null && u.value === null) return null;
        if (v.value === null) return fail('Thiếu số tuổi (đã có đơn vị).', valueKey);
        if (u.value === null) return fail('Thiếu đơn vị tuổi (ngày, tháng hoặc tuổi).', unitKey);
        return { value: v.value, unit: u.value };
      };
      const amount = (key: string, label: string): number | null | undefined => {
        const v = parseImportStrength(c[key]);
        if (!v.ok) return fail(`${label} phải là số (tối đa 3 chữ số thập phân).`, key);
        return v.value === null ? null : v.value / 1000;
      };
      const count = (key: string, label: string): number | null | undefined => {
        const v = parseImportInteger(c[key]);
        if (!v.ok) return fail(`${label} phải là số nguyên không âm.`, key);
        return v.value;
      };
      const kind = parseImportDoseRuleKind(c.kind);
      if (!kind.ok) fail('Kiểu liều phải là mg/kg/ngày, mg/kg/lần, Cố định mỗi lần hoặc Không dùng.', 'kind');
      else if (kind.value === null) fail('Thiếu Kiểu liều.', 'kind');
      const candidate = {
        label: collapse(text(c.label)),
        ageFrom: age('ageFrom', 'ageFromUnit'),
        ageTo: age('ageTo', 'ageToUnit'),
        weightFromKg: amount('weightFrom', 'Cân nặng từ'),
        weightToKg: amount('weightTo', 'Cân nặng đến'),
        kind: kind.ok ? kind.value : null,
        doseLow: amount('doseLow', 'Liều thấp'),
        doseHigh: amount('doseHigh', 'Liều cao'),
        dosesPerDayMin: count('dosesPerDayMin', 'Số lần ngày tối thiểu'),
        dosesPerDayMax: count('dosesPerDayMax', 'Số lần ngày tối đa'),
        minIntervalHours: count('minIntervalHours', 'Cách nhau tối thiểu'),
        maxPerDoseMg: amount('maxPerDoseMg', 'Trần mỗi lần'),
        maxPerDay: amount('maxPerDay', 'Trần mỗi ngày'),
      };
      if (bad) return null;
      const parsed = drugDoseRuleInputSchema.safeParse(candidate);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) e(issue.message, DOSE_RULE_ISSUE_COLUMN[String(issue.path[0])] ?? 'kind');
        return null;
      }
      return parsed.data;
    };

    for (const r of doseRuleRows) {
      const code = text(r.cells.code);
      if (isExampleCode(code)) {
        exampleRowCount++;
        continue;
      }
      const where = { column: 'Mã thuốc', value: code };
      if (code === '') {
        err(null, SHEET_DOSE_RULES, r.rowNumber, '', 'Thiếu Mã thuốc.', where);
        continue;
      }
      const parent = byCode.get(code);
      if (!parent) {
        err(
          null,
          SHEET_DOSE_RULES,
          r.rowNumber,
          code,
          existingCodes.has(code) ? `Mã thuốc này đã có trong hệ thống nhưng không có ở sheet "${SHEET_ITEMS}" — thêm một dòng của thuốc vào sheet đó để cập nhật quy tắc liều.` : `Mã thuốc không có ở sheet "${SHEET_ITEMS}".`,
          where,
        );
        continue;
      }
      // Loại sai/thiếu: lỗi gốc đã báo ở sheet 1.
      if (parent.itemType === null) continue;
      parent.doseRuleRowCount++;
      const e = (reason: string, key?: string): void => err(parent, SHEET_DOSE_RULES, r.rowNumber, code, reason, key ? at(DOSE_RULE_COLUMNS, key, r.cells) : undefined);
      if (parent.itemType === 'SUPPLY') {
        e('Vật tư y tế không có quy tắc liều.', 'kind');
        continue;
      }
      const rule = parseDoseRuleRow(r.cells, e);
      if (!rule) continue;
      if (parent.doseRules.length >= MAX_DRUG_DOSE_RULES) {
        e(`Mỗi thuốc tối đa ${MAX_DRUG_DOSE_RULES} quy tắc liều.`, 'kind');
        continue;
      }
      parent.doseRules.push(rule);
      parent.doseRuleRows.push(r.rowNumber);
    }

    // ---- Kiểm tra cuối từng mặt hàng: giá bậc nhất quán, gõ tắt không trùng, rồi schema chung ----
    const seenShortcuts = new Map<string, number>();
    for (const draft of drafts) {
      if (draft.existing || draft.itemType === null || draft.errors.length > 0) continue;
      const e = (sheet: string, reason: string, where?: { column: string; value: string }): void => err(draft, sheet, draft.rowNumber, draft.code, reason, where);

      const priced = draft.unitPrices.filter((p) => p !== null).length;
      if (priced > 0 && priced < draft.unitPrices.length) {
        e(SHEET_UNITS, 'Giá bán các bậc quy đổi phải điền đủ cho tất cả các bậc của mã này hoặc để trống hết.', { column: 'Giá bán', value: '' });
      }
      const shortcut = draft.fields.shortcutCode as string | undefined;
      if (shortcut !== undefined) {
        const firstRow = seenShortcuts.get(shortcut);
        const where = { column: 'Gõ tắt', value: shortcut };
        if (existingShortcuts.has(shortcut)) e(SHEET_ITEMS, `Gõ tắt "${shortcut}" đã được mặt hàng khác trong hệ thống dùng.`, where);
        else if (firstRow !== undefined) e(SHEET_ITEMS, `Gõ tắt "${shortcut}" trùng với mặt hàng ở dòng ${firstRow} trong file.`, where);
      }
      if (draft.errors.length > 0) continue;

      const parsed = createDrugRequestSchema.safeParse({
        ...draft.fields,
        unitPricingEnabled: draft.unitPrices.length > 0 && priced === draft.unitPrices.length,
        ingredients: draft.ingredients,
        units: draft.units,
        dosePresets: draft.dosePresets,
        doseRules: draft.doseRules,
      });
      if (!parsed.success) {
        for (const issue of parsed.error.issues) e(SHEET_ITEMS, issue.message);
        continue;
      }
      const ruleProblem = doseRuleProblem(draft.doseRules, draft.doseControl.strengthMg ?? null);
      if (ruleProblem) {
        err(draft, SHEET_DOSE_RULES, draft.doseRuleRows[0] ?? draft.rowNumber, draft.code, ruleProblem);
        continue;
      }
      draft.parsed = parsed.data;
      if (shortcut !== undefined) seenShortcuts.set(shortcut, draft.rowNumber);
    }

    // ---- Thuốc ĐÃ CÓ: chỉ phần kiểm soát liều được cập nhật (#335); ô trống giữ nguyên, có dòng quy tắc thì thay cả bộ ----
    for (const draft of drafts) {
      const basics = existingBasics.get(draft.code);
      if (!draft.existing || draft.itemType !== 'MEDICINE' || draft.errors.length > 0 || !basics || basics.itemType !== 'MEDICINE') continue;
      const dc = draft.doseControl;
      const hasRules = draft.doseRules.length > 0;
      if (dc.strengthMg === undefined && dc.step === undefined && !hasRules) continue;
      if (!canUpdateDrug) {
        err(draft, SHEET_ITEMS, draft.rowNumber, draft.code, 'Thuốc đã có trong hệ thống: cập nhật hàm lượng, bước liều và quy tắc liều cần quyền sửa thuốc, tài khoản của bạn không có. Xoá các ô này (và dòng của thuốc ở sheet "Quy tắc liều") khỏi file hoặc nhờ quản trị viên nhập.');
        continue;
      }
      const nextStrengthMg = dc.strengthMg ?? (basics.doseStrengthMg === null ? null : basics.doseStrengthMg / 1000);
      const ruleProblem = doseRuleProblem(draft.doseRules, nextStrengthMg);
      if (ruleProblem) {
        err(draft, SHEET_DOSE_RULES, draft.doseRuleRows[0] ?? draft.rowNumber, draft.code, ruleProblem);
        continue;
      }
      draft.doseUpdate = { id: basics.id, strengthMg: dc.strengthMg, strengthPer: dc.strengthPer, step: dc.step, rules: hasRules ? draft.doseRules : undefined };
    }

    return { drafts, looseErrors, newItems: resolver.newItems, mapping: resolver.mappingView(DRUG_IMPORT_CATEGORIES), aliasesToRemember: resolver.aliasesToRemember(), exampleRowCount };
  }
}
