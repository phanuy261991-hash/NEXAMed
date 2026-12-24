import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import ExcelJS from 'exceljs';
import { getVietnamDateString, stripVietnameseDiacritics } from '@nexamed/core';
import {
  PRICE_LIST_IMPORT_EXAMPLE_CODE_PREFIX,
  PRICE_LIST_IMPORT_MAX_ROWS,
  type ImportInspectResponse,
  type ImportMappingChoice,
  type ImportMappingView,
  type PriceableItem,
  type PriceListImportCommitResponse,
  type PriceListImportError,
  type PriceListImportPreviewResponse,
  type PriceListImportRow,
  type PriceListItemKind,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { CatalogNameResolver, type CatalogRow } from '../../common/excel-import/catalog-name-resolver';
import { NamedItemResolver } from '../../common/excel-import/named-item-resolver';
import { cellText, collapseSpaces, IMPORT_TRANSACTION_TIMEOUT_MS, inspectImportFile, loadWorkbook, readSheetRows, type Cell, type ImportColumnBase } from '../../common/excel-import/excel-import';
import { IMPORT_ALIAS_DOMAIN_PRICE_ITEM, ImportAliasService } from '../import-alias/import-alias.service';
import { DrugRepository } from '../drug/drug.repository';
import { ReferenceCatalogRepository } from '../reference-catalog/reference-catalog.repository';
import { TechnicalServiceRepository } from '../technical-service/technical-service.repository';
import { PriceableCatalogService } from './priceable-catalog.service';
import { ServicePackageRepository } from './service-package.repository';

const SHEET_ITEMS = 'Mặt hàng';
const SHEET_GUIDE = 'Hướng dẫn';
const SHEET_CATALOG = 'Danh mục hiện có';

const KIND_LABELS: Record<PriceListItemKind, string> = {
  EXAM_TYPE: 'Dịch vụ khám',
  TECHNICAL_SERVICE: 'Dịch vụ kỹ thuật',
  PACKAGE: 'Gói dịch vụ',
  DRUG: 'Thuốc',
  MEDICAL_SUPPLY: 'Vật tư y tế',
};
const KIND_ORDER = Object.keys(KIND_LABELS) as PriceListItemKind[];
const SCOPE_CATEGORY_ORDER = ['PRICE_TYPE', 'UNIT'] as const;
type ScopeCategory = (typeof SCOPE_CATEGORY_ORDER)[number];
const SCOPE_LABELS: Record<ScopeCategory, string> = { PRICE_TYPE: 'Loại giá dịch vụ', UNIT: 'Đơn vị' };

const MODE_PERCENT = 'Giảm %';
const MODE_NEW_PRICE = 'Giá mới';
const MODE_PERCENT_NAMES = [MODE_PERCENT, 'Giảm', '%', 'Giảm giá', 'Phần trăm'];
const MODE_NEW_PRICE_NAMES = [MODE_NEW_PRICE, 'Giá', 'Giá bán', 'Đặt giá'];

/** Cột của sheet "Mặt hàng" theo thứ tự trong file mẫu; bộ đọc chung nhận cột theo TÊN nên file nhập không cần đúng thứ tự. Mã HOẶC Tên mặt hàng: kiểm theo từng dòng. */
const COLUMNS = [
  { key: 'kind', header: 'Loại mặt hàng', required: true, width: 22 },
  { key: 'code', header: 'Mã mặt hàng', required: false, width: 22 },
  { key: 'name', header: 'Tên mặt hàng', required: false, width: 34 },
  { key: 'scope', header: 'Loại giá / Đơn vị', required: false, width: 24 },
  { key: 'mode', header: 'Cách tính', required: true, width: 16 },
  { key: 'value', header: 'Giá trị', required: true, width: 16 },
] as const;
type ColumnKey = (typeof COLUMNS)[number]['key'];
const COLUMN_LABEL = Object.fromEntries(COLUMNS.map((c) => [c.key, c.header])) as Record<ColumnKey, string>;

const READER_COLUMNS: ImportColumnBase[] = COLUMNS.map((c) => ({ key: c.key, label: c.header, width: c.width, guide: '', requirement: c.required ? 'required' : undefined }));

const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
const EXAMPLE_FONT: Partial<ExcelJS.Font> = { italic: true, color: { argb: 'FF94A3B8' } };

const norm = (v: string): string => stripVietnameseDiacritics(v).replace(/\s+/g, ' ').trim().toLowerCase();
const headerText = (c: (typeof COLUMNS)[number]): string => (c.required ? `${c.header} (*)` : c.header);

const KIND_BY_NAME = new Map<string, PriceListItemKind>([
  ...(Object.entries(KIND_LABELS) as [PriceListItemKind, string][]).map(([kind, label]) => [norm(label), kind] as const),
  [norm('Vật tư'), 'MEDICAL_SUPPLY'],
  [norm('Dịch vụ kỹ thuật (cận lâm sàng)'), 'TECHNICAL_SERVICE'],
]);
const MODE_BY_NAME = new Map<string, 'PERCENT_OFF' | 'NEW_PRICE'>([
  ...MODE_PERCENT_NAMES.map((n) => [norm(n), 'PERCENT_OFF'] as const),
  ...MODE_NEW_PRICE_NAMES.map((n) => [norm(n), 'NEW_PRICE'] as const),
]);

/** "50", "1.500.000", "1,500,000", 50 → số nguyên; sai định dạng → null. */
function parseWholeNumber(raw: Cell): number | null {
  if (raw === null) return null;
  if (typeof raw === 'number') return Number.isInteger(raw) && raw >= 0 ? raw : null;
  const digits = raw.replace(/[.,\s]/g, '');
  return /^\d+$/.test(digits) ? Number(digits) : null;
}

interface Analysis {
  rows: PriceListImportRow[];
  errors: PriceListImportError[];
  skippedCount: number;
  exampleRowCount: number;
  mapping: ImportMappingView;
  itemAliasesToRemember: { key: string; label: string; code: string }[];
  scopeAliasesToRemember: { key: string; label: string; code: string }[];
}

interface Pending {
  rowNumber: number;
  kind: PriceListItemKind;
  /** Mã đã tra được (từ cột Mã, hoặc từ tên đã ghép). */
  code: string;
  mode: 'PERCENT_OFF' | 'NEW_PRICE';
  value: number;
  scopeText: string;
  raw: Record<ColumnKey, Cell>;
}

/** Dữ liệu sheet "Danh mục hiện có" của file mẫu: dòng [loại, mã, tên] và tên Loại giá, Đơn vị. */
interface TemplateCatalog {
  lines: [string, string, string][];
  priceTypes: string[];
  units: string[];
}

/**
 * Nhập Excel vào bảng giá (docs/DECISIONS.md #212, #306 GĐ5). KHÔNG ghi giá/bảng giá nào: `preview` chỉ đọc file, đối chiếu mặt hàng/Loại giá/Đơn vị với danh mục và trả dòng hợp lệ + lỗi từng dòng
 * + bước "Ghép tên" (tên mặt hàng, Loại giá, Đơn vị chưa khớp). `commit` đọc lại ĐÚNG file, nhớ các lựa chọn ghép tên (`import_alias`) rồi trả dòng hợp lệ; web gộp vào danh sách ĐANG SOẠN
 * (file thắng dòng đã có của cùng mặt hàng) — người dùng vẫn phải bấm "Lưu bảng giá", nên mọi quy tắc lưu (không trùng phạm vi, đơn vị thuộc chuỗi quy đổi...) vẫn do `PriceListService.validateLines` kiểm lần cuối.
 */
@Injectable()
export class PriceListImportService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly catalog: PriceableCatalogService,
    private readonly referenceCatalogRepository: ReferenceCatalogRepository,
    private readonly technicalServiceRepository: TechnicalServiceRepository,
    private readonly servicePackageRepository: ServicePackageRepository,
    private readonly drugRepository: DrugRepository,
    private readonly importAliasService: ImportAliasService,
  ) {}

  /** File mẫu: sheet nhập có 2 dòng ví dụ (mã/tên "VD-…" tự bị bỏ qua), sheet Hướng dẫn, sheet Danh mục hiện có để tra mã. */
  async buildTemplate(tenantId: string): Promise<Buffer> {
    const catalog = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.loadCatalog(tx, tenantId), { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS });
    const workbook = new ExcelJS.Workbook();

    const sheet = workbook.addWorksheet(SHEET_ITEMS, { views: [{ state: 'frozen', ySplit: 1 }] });
    COLUMNS.forEach((c, i) => {
      const col = sheet.getColumn(i + 1);
      col.width = c.width;
      col.numFmt = '@';
    });
    const header = sheet.addRow(COLUMNS.map(headerText));
    header.font = { bold: true };
    header.alignment = { vertical: 'middle', wrapText: true };
    header.eachCell((cell) => {
      cell.fill = HEADER_FILL;
    });
    const examples = [
      [KIND_LABELS.EXAM_TYPE, `${PRICE_LIST_IMPORT_EXAMPLE_CODE_PREFIX}KHAM01`, '', 'Mọi loại giá', MODE_PERCENT, '20'],
      [KIND_LABELS.DRUG, '', `${PRICE_LIST_IMPORT_EXAMPLE_CODE_PREFIX}Paracetamol 500mg`, 'Viên', MODE_NEW_PRICE, '2500'],
    ];
    for (const e of examples) sheet.addRow(e).font = EXAMPLE_FONT;
    for (let r = 2; r <= PRICE_LIST_IMPORT_MAX_ROWS + 1; r++) {
      sheet.getCell(r, 1).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${Object.values(KIND_LABELS).join(',')}"`], showErrorMessage: false };
      sheet.getCell(r, 5).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${MODE_PERCENT},${MODE_NEW_PRICE}"`], showErrorMessage: false };
    }

    const guide = workbook.addWorksheet(SHEET_GUIDE);
    guide.getColumn(1).width = 26;
    guide.getColumn(2).width = 100;
    const guideRows: [string, string][] = [
      ['Mục đích', 'Thêm số lượng lớn mặt hàng vào bảng giá. Sau khi nhập, các dòng được đưa vào danh sách đang soạn — kiểm tra lại rồi bấm "Lưu bảng giá".'],
      ['Loại mặt hàng (*)', `Một trong: ${Object.values(KIND_LABELS).join(', ')}.`],
      ['Mã mặt hàng / Tên mặt hàng', 'Ghi MỘT trong hai (có cả hai thì dùng Mã). Mã đúng như trong danh mục (xem sheet "Danh mục hiện có"), không phân biệt hoa/thường. Ghi Tên chưa đúng hẳn tên trong danh mục thì ở bước "Ghép tên" bạn chọn mặt hàng tương ứng, hệ thống nhớ cho lần sau. Mã hoặc tên bắt đầu bằng "VD-" là dòng ví dụ, tự bị bỏ qua.'],
      ['Loại giá / Đơn vị', 'Dịch vụ khám: tên Loại giá dịch vụ (VD "Dịch vụ"); dịch vụ kỹ thuật: để trống (chỉ có một giá gốc); thuốc/vật tư: tên Đơn vị (VD "Hộp", "Viên"); gói dịch vụ: để trống. "Giảm %" có thể để trống (áp mọi Loại giá/mọi bậc đơn vị). "Giá mới" bắt buộc khi mặt hàng có nhiều Loại giá/bậc đơn vị; chỉ có một mức thì có thể để trống.'],
      ['Cách tính (*)', `"${MODE_PERCENT}" hoặc "${MODE_NEW_PRICE}".`],
      ['Giá trị (*)', `${MODE_PERCENT}: số nguyên từ 1 đến 100. ${MODE_NEW_PRICE}: số tiền đồng (VD 150000 hoặc 150.000).`],
      ['Mặt hàng đã có trong bảng', 'File THẮNG: dòng của mặt hàng đó trong danh sách đang soạn được thay bằng dòng trong file.'],
      ['Giới hạn', `Tối đa ${PRICE_LIST_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} dòng mỗi lần nhập, file .xlsx dưới 5 MB.`],
    ];
    guide.addRow(['Mục', 'Giải thích']).font = { bold: true };
    for (const row of guideRows) guide.addRow(row);
    guide.eachRow((row) => {
      row.alignment = { vertical: 'top', wrapText: true };
    });

    this.addCatalogSheet(workbook, catalog);
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  private async loadCatalog(tx: Prisma.TransactionClient, tenantId: string): Promise<TemplateCatalog> {
    const lines: [string, string, string][] = [];
    for (const row of await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'EXAM_TYPE', false)) lines.push([KIND_LABELS.EXAM_TYPE, row.code, row.name]);
    for (const row of await this.technicalServiceRepository.list(tx, tenantId, { includeInactive: false })) lines.push([KIND_LABELS.TECHNICAL_SERVICE, row.code, row.name]);
    for (const row of await this.servicePackageRepository.list(tx, tenantId, { includeInactive: false })) lines.push([KIND_LABELS.PACKAGE, row.code, row.name]);
    for (const row of await this.drugRepository.list(tx, tenantId, { includeInactive: false })) lines.push([row.itemType === 'SUPPLY' ? KIND_LABELS.MEDICAL_SUPPLY : KIND_LABELS.DRUG, row.code, row.name]);
    const priceTypes = (await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'PRICE_TYPE', false)).map((r) => r.name);
    const units = (await this.referenceCatalogRepository.listByCategory(tx, tenantId, 'UNIT', false)).map((r) => r.name);
    return { lines, priceTypes, units };
  }

  private addCatalogSheet(workbook: ExcelJS.Workbook, { lines, priceTypes, units }: TemplateCatalog): void {
    const sheet = workbook.addWorksheet(SHEET_CATALOG, { views: [{ state: 'frozen', ySplit: 1 }] });
    [14, 22, 50, 4, 24, 24].forEach((w, i) => {
      sheet.getColumn(i + 1).width = w;
    });
    sheet.addRow(['Loại', 'Mã', 'Tên', '', 'Loại giá dịch vụ', 'Đơn vị']).font = { bold: true };

    const total = Math.max(lines.length, priceTypes.length, units.length);
    for (let i = 0; i < total; i++) {
      const line = lines[i];
      sheet.addRow([line?.[0] ?? '', line?.[1] ?? '', line?.[2] ?? '', '', priceTypes[i] ?? '', units[i] ?? '']);
    }
  }

  /** Bước 1 của hộp thoại nhập: nhận diện cột của sheet "Mặt hàng" (chỉ đọc file, không chạm CSDL). */
  inspect(fileBuffer: Buffer): Promise<ImportInspectResponse> {
    return inspectImportFile(fileBuffer, { selectable: false, main: { name: SHEET_ITEMS, columns: READER_COLUMNS }, ignoredSheets: [SHEET_GUIDE, SHEET_CATALOG] });
  }

  preview(tenantId: string, fileBuffer: Buffer, mappings: ReadonlyMap<string, ImportMappingChoice> = new Map()): Promise<PriceListImportPreviewResponse> {
    return this.unitOfWork.runInTenantScope(
      tenantId,
      async (tx) => {
        const a = await this.analyze(tx, tenantId, fileBuffer, mappings);
        return { validRows: a.rows, errorRows: a.errors, skippedCount: a.skippedCount, exampleRowCount: a.exampleRowCount, mapping: a.mapping };
      },
      { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS },
    );
  }

  /** Đọc lại ĐÚNG file, nhớ các lựa chọn ghép tên rồi trả dòng hợp lệ. KHÔNG ghi giá/bảng giá nào. Còn tên chưa ghép → 400 (xem trước đã chặn, đây là lớp phòng thủ). */
  commit(tenantId: string, actorId: string, fileBuffer: Buffer, meta: RequestMeta, mappings: ReadonlyMap<string, ImportMappingChoice> = new Map()): Promise<PriceListImportCommitResponse> {
    return this.unitOfWork.runInTenantScope(
      tenantId,
      async (tx) => {
        const a = await this.analyze(tx, tenantId, fileBuffer, mappings);
        if (a.mapping.pendingCount > 0) throw new BadRequestException('Còn tên chưa ghép — đóng hộp nhập rồi chọn lại từ đầu.');
        await this.importAliasService.saveAliases(tx, tenantId, actorId, IMPORT_ALIAS_DOMAIN_PRICE_ITEM, a.itemAliasesToRemember);
        await this.importAliasService.saveCatalogAliases(tx, tenantId, actorId, a.scopeAliasesToRemember);
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'price_list.items_imported',
          entityType: 'price_list',
          entityId: tenantId,
          afterJson: { validCount: a.rows.length, errorCount: a.errors.length, skippedCount: a.skippedCount, rememberedMappingCount: a.itemAliasesToRemember.length + a.scopeAliasesToRemember.length },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
        return { validRows: a.rows, errorCount: a.errors.length, skippedCount: a.skippedCount };
      },
      { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS },
    );
  }

  /** Đọc + đối chiếu toàn file (CHỈ đọc DB). `preview` và `commit` dùng chung nên 2 bước luôn cho cùng kết quả. */
  private async analyze(tx: Prisma.TransactionClient, tenantId: string, fileBuffer: Buffer, mappings: ReadonlyMap<string, ImportMappingChoice>): Promise<Analysis> {
    const workbook = await loadWorkbook(fileBuffer);
    const sheet = workbook.getWorksheet(SHEET_ITEMS) ?? workbook.worksheets[0];
    if (!sheet) throw new BadRequestException('File không có sheet nào.');
    const sheetName = sheet.name;

    const raw = readSheetRows(sheet, SHEET_ITEMS, READER_COLUMNS, PRICE_LIST_IMPORT_MAX_ROWS + 1_000);
    const isExample = (cells: Record<string, Cell>) => [cells.code, cells.name].some((c) => typeof c === 'string' && c.toLowerCase().startsWith(PRICE_LIST_IMPORT_EXAMPLE_CODE_PREFIX.toLowerCase()));
    const real = raw.filter((r) => !isExample(r.cells));
    if (real.length > PRICE_LIST_IMPORT_MAX_ROWS) {
      throw new BadRequestException(`File có ${real.length.toLocaleString('vi-VN')} dòng — tối đa ${PRICE_LIST_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} dòng mỗi lần nhập, hãy chia nhỏ file.`);
    }

    const errors: PriceListImportError[] = [];
    let skippedCount = 0;

    const itemNames = await this.catalog.listActiveNames(tx, tenantId, KIND_ORDER);
    const itemResolver = new NamedItemResolver<PriceListItemKind>(itemNames, KIND_LABELS, {
      aliases: await this.importAliasService.aliasesOf(tx, tenantId, IMPORT_ALIAS_DOMAIN_PRICE_ITEM),
      choices: mappings,
      hint: ', hoặc ghi Mã mặt hàng',
    });

    const scopeRows = new Map<ScopeCategory, Awaited<ReturnType<ReferenceCatalogRepository['listByCategory']>>>();
    for (const category of SCOPE_CATEGORY_ORDER) scopeRows.set(category, await this.referenceCatalogRepository.listByCategory(tx, tenantId, category, true));
    const scopeCatalogRows: CatalogRow[] = SCOPE_CATEGORY_ORDER.flatMap((category) => scopeRows.get(category)!.map((r) => ({ category, code: r.code, name: r.name, isActive: r.isActive })));
    const scopeResolver = new CatalogNameResolver<ScopeCategory>(scopeCatalogRows, false, SCOPE_LABELS, { aliases: await this.importAliasService.catalogAliases(tx, tenantId), choices: mappings });
    const scopeByName = (category: ScopeCategory) => new Map(scopeRows.get(category)!.flatMap((r) => [[norm(r.name), r.code] as const, [norm(r.code), r.code] as const]));
    const scopeLookup = { PRICE_TYPE: scopeByName('PRICE_TYPE'), UNIT: scopeByName('UNIT') };

    // ---- Lượt 1: kiểm từng dòng, ghép tên mặt hàng → mã ----
    const pending: Pending[] = [];
    for (const r of real) {
      const c = r.cells;
      const fail = (column: ColumnKey, reason: string) => errors.push({ sheet: sheetName, rowNumber: r.rowNumber, reason, column: COLUMN_LABEL[column], value: cellText(c[column]) });

      const kind = typeof c.kind === 'string' ? KIND_BY_NAME.get(norm(c.kind)) : undefined;
      if (c.kind === null) {
        fail('kind', `bắt buộc — chọn một trong: ${Object.values(KIND_LABELS).join(', ')}.`);
        continue;
      }
      if (!kind) {
        fail('kind', `"${cellText(c.kind)}" không hợp lệ — chọn một trong: ${Object.values(KIND_LABELS).join(', ')}.`);
        continue;
      }

      const codeText = cellText(c.code);
      const nameText = collapseSpaces(cellText(c.name));
      if (codeText === '' && nameText === '') {
        fail('code', 'thiếu Mã mặt hàng và Tên mặt hàng — ghi một trong hai.');
        continue;
      }

      const modeKey = typeof c.mode === 'string' ? norm(c.mode) : '';
      const mode = MODE_BY_NAME.get(modeKey) ?? null;
      if (!mode) {
        fail('mode', `phải là "${MODE_PERCENT}" hoặc "${MODE_NEW_PRICE}".`);
        continue;
      }
      const value = parseWholeNumber(c.value ?? null);
      if (value === null) {
        fail('value', 'phải là số nguyên không âm, ví dụ 20 hoặc 150000.');
        continue;
      }
      if (mode === 'PERCENT_OFF' && (value < 1 || value > 100)) {
        fail('value', `"${MODE_PERCENT}" phải là số nguyên từ 1 đến 100.`);
        continue;
      }

      let code = codeText;
      if (code === '') {
        const resolved = itemResolver.resolve(kind, nameText);
        if (resolved.status === 'skip') {
          skippedCount += 1;
          continue;
        }
        if (resolved.status === 'pending') {
          fail('name', resolved.reason);
          continue;
        }
        code = resolved.code;
      }
      pending.push({ rowNumber: r.rowNumber, kind, code, mode, value, scopeText: c.scope === null ? '' : String(c.scope).trim(), raw: c as Record<ColumnKey, Cell> });
    }

    // ---- Lượt 2: tra mặt hàng theo mã một lượt, rồi kiểm Loại giá/Đơn vị ----
    const items = await this.catalog.findByCodes(tx, tenantId, getVietnamDateString(), pending.map((p) => ({ kind: p.kind, code: p.code })));
    const rows: PriceListImportRow[] = [];
    const seen = new Set<string>();
    for (const p of pending) {
      const fail = (column: ColumnKey, reason: string) => errors.push({ sheet: sheetName, rowNumber: p.rowNumber, reason, column: COLUMN_LABEL[column], value: cellText(p.raw[column]) });
      const item: PriceableItem | undefined = items.get(`${p.kind}:${p.code.trim().toLowerCase()}`);
      if (!item) {
        fail(cellText(p.raw.code) !== '' ? 'code' : 'name', `không tìm thấy mã "${p.code}" trong danh mục ${KIND_LABELS[p.kind].toLowerCase()} đang dùng — xem sheet "Danh mục hiện có".`);
        continue;
      }

      const isService = p.kind === 'EXAM_TYPE' || p.kind === 'TECHNICAL_SERVICE';
      const isStock = p.kind === 'DRUG' || p.kind === 'MEDICAL_SUPPLY';
      let priceTypeCode: string | null = null;
      let unitCode: string | null = null;
      const scopeText = p.scopeText;
      if (p.kind !== 'PACKAGE' && scopeText !== '' && norm(scopeText) !== norm('Mọi loại giá') && norm(scopeText) !== norm('Mọi bậc')) {
        const category: ScopeCategory = isService ? 'PRICE_TYPE' : 'UNIT';
        // Tên/mã trong danh mục (kể cả mục đã ẩn) trước; không có thì khớp thẳng mã Loại giá/Đơn vị mà chính mặt hàng này đang dùng (dữ liệu cũ có mã không nằm trong danh mục); còn lại mới ghép tên.
        const ownCodes = item.scopes.map((sc) => (isService ? sc.priceTypeCode : sc.unitCode)).filter((x): x is string => x !== null);
        let found = scopeLookup[category].get(norm(scopeText)) ?? ownCodes.find((x) => norm(x) === norm(scopeText));
        if (found === undefined) {
          const resolved = scopeResolver.resolve(category, scopeText);
          if (resolved.ok) found = resolved.code;
          else if (resolved.skipped) {
            skippedCount += 1;
            continue;
          } else {
            fail('scope', `${resolved.reason}`);
            continue;
          }
        }
        if (isService) priceTypeCode = found;
        else unitCode = found;
      }
      if (p.mode === 'NEW_PRICE' && p.kind !== 'PACKAGE') {
        // "Giá mới" bắt buộc chỉ định đúng mức; mặt hàng chỉ có MỘT mức thì tự điền để khỏi bắt gõ.
        const levels = isService ? [...new Set(item.scopes.map((s) => s.priceTypeCode).filter((x): x is string => x !== null))] : [...new Set(item.scopes.map((s) => s.unitCode).filter((x): x is string => x !== null))];
        if (isService && priceTypeCode === null) {
          if (levels.length === 1) priceTypeCode = levels[0]!;
          else {
            fail('scope', '"Giá mới" cần chọn Loại giá dịch vụ (mặt hàng có nhiều hoặc chưa có mức giá).');
            continue;
          }
        }
        if (isStock && unitCode === null) {
          if (levels.length === 1) unitCode = levels[0]!;
          else {
            fail('scope', '"Giá mới" cần chọn Đơn vị (mặt hàng có nhiều bậc đơn vị).');
            continue;
          }
        }
      }
      if (p.mode === 'PERCENT_OFF') unitCode = null; // "Giảm %" áp mọi bậc đơn vị

      // Trùng mặt hàng kiểm SAU các lỗi riêng của dòng (giá trị/đơn vị...) để thông báo đúng nguyên nhân chính.
      const dupKey = `${p.kind}:${item.ref}`;
      if (seen.has(dupKey)) {
        fail(cellText(p.raw.code) !== '' ? 'code' : 'name', `mặt hàng "${item.code}" đã xuất hiện ở dòng trên của file — xoá một dòng.`);
        continue;
      }
      seen.add(dupKey);
      rows.push({ rowNumber: p.rowNumber, item, priceTypeCode, unitCode, mode: p.mode, value: p.value });
    }

    errors.sort((a, b) => a.rowNumber - b.rowNumber);
    const itemMapping = itemResolver.mappingItems(KIND_ORDER);
    const scopeMapping = scopeResolver.mappingView(SCOPE_CATEGORY_ORDER);
    const mapping: ImportMappingView = {
      items: [...itemMapping.items, ...scopeMapping.items],
      options: { ...itemMapping.options, ...scopeMapping.options },
      canCreate: false,
      canSkip: true,
      pendingCount: itemMapping.items.filter((i) => i.choice === null).length + scopeMapping.pendingCount,
    };
    return {
      rows,
      errors,
      skippedCount,
      exampleRowCount: raw.length - real.length,
      mapping,
      itemAliasesToRemember: itemResolver.aliasesToRemember(),
      scopeAliasesToRemember: scopeResolver.aliasesToRemember(),
    };
  }
}
