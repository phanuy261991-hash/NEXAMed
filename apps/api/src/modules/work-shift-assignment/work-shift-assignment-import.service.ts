import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import ExcelJS from 'exceljs';
import type { Prisma } from '@prisma/client';
import {
  CLINIC_CONFIG_READER_PORT,
  ConcurrentModificationError,
  columnLetter,
  daysInScheduleMonth,
  detectScheduleMonth,
  findScheduleHeader,
  getVietnamDateString,
  splitShiftTokens,
  type ClinicConfigReaderPort,
  type ScheduleGrid,
  type ScheduleHeader,
} from '@nexamed/core';
import type {
  ImportColumnInfo,
  ImportInspectResponse,
  ImportMappingChoice,
  ImportMappingView,
  ImportSheetInfo,
  ImportSuspectGroup,
  ImportWorkShiftAssignmentRowError,
  ImportWorkShiftAssignmentValidRow,
  ImportWorkShiftAssignmentsCommitResponse,
  ImportWorkShiftAssignmentsPreviewResponse,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { filterUserIdsInBranch } from '../../infrastructure/persistence/branch-membership.helper';
import type { RequestMeta } from '../../common/request-meta';
import { collapseSpaces, IMPORT_TRANSACTION_TIMEOUT_MS, loadWorkbook } from '../../common/excel-import/excel-import';
import { NamedItemResolver } from '../../common/excel-import/named-item-resolver';
import { IMPORT_ALIAS_DOMAIN_WORK_SHIFT, IMPORT_ALIAS_DOMAIN_WORK_STAFF, ImportAliasService } from '../import-alias/import-alias.service';
import { UserAccountRepository } from '../iam/user-account.repository';
import { WorkShiftService } from '../clinic/work-shift.service';
import { assertMonthWritable, canBypassMonthLock } from './month-lock.guard';
import { WorkShiftAssignmentRepository, type WorkShiftAssignmentRow } from './work-shift-assignment.repository';

const WEEKDAY_ABBR = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
/** Mã hoặc tên nhân viên bắt đầu bằng tiền tố này là DÒNG VÍ DỤ của file mẫu — bộ đọc bỏ qua (cùng quy ước `VD-` của các file mẫu nhập khác). */
const IMPORT_EXAMPLE_PREFIX = 'VD-';
const SHEET_SCHEDULE = 'Lịch làm việc';
const SHEET_GUIDE = 'Hướng dẫn';
const SHEET_SHIFTS = 'Danh mục ca';
const IGNORED_SHEETS: readonly string[] = [SHEET_GUIDE, SHEET_SHIFTS];
const MAX_IMPORT_ROWS = 1_000;

type Category = 'WORK_SHIFT' | 'STAFF';
const CATEGORY_ORDER: readonly Category[] = ['WORK_SHIFT', 'STAFF'];
const CATEGORY_LABELS: Record<Category, string> = { WORK_SHIFT: 'Ký hiệu ca trong ô lịch', STAFF: 'Nhân viên' };

const OPTION_KEEP = 'keep';
const OPTION_REPLACE = 'replace';
const OPTION_ADD = 'add';

/** Tham số riêng của nhập lịch: `month` người dùng đã xác nhận, `defaultMonth` = tháng đang xem trên lưới (dùng khi không đoán được từ file). */
export interface WorkScheduleImportParams {
  month?: string;
  defaultMonth?: string;
}

interface FileCell {
  id: number;
  rowNumber: number;
  address: string;
  userId: string;
  employeeName: string;
  workDate: string;
  shiftId: string;
  shiftName: string;
}

interface Analysis {
  month: string;
  sheet: string;
  exampleRowCount: number;
  errors: ImportWorkShiftAssignmentRowError[];
  mapping: ImportMappingView;
  suspectGroups: ImportSuspectGroup[];
  /** Ô hợp lệ không trùng lịch đã có (luôn nhập). */
  validCells: FileCell[];
  /** Ô sẽ ghi theo lựa chọn ở các nhóm trùng, và ca đang có sẽ bị thay. */
  chosenCells: FileCell[];
  replaced: WorkShiftAssignmentRow[];
  keptCount: number;
  itemAliases: { key: string; label: string; code: string }[];
  staffAliases: { key: string; label: string; code: string }[];
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function weekdayAbbrOf(month: string, day: number): string {
  const [year, m] = month.split('-').map(Number);
  return WEEKDAY_ABBR[new Date(Date.UTC(year ?? 1970, (m ?? 1) - 1, day)).getUTCDay()]!;
}

function cellToText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v === null || v === undefined) return '';
  return String(cell.text ?? '').trim();
}

function formatDdMm(workDate: string): string {
  return `${workDate.slice(8, 10)}/${workDate.slice(5, 7)}`;
}

function isMonthParam(value: string | undefined): value is string {
  return value !== undefined && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** Lưới chữ của `rows` dòng đầu một sheet — đầu vào của hàm tìm tiêu đề ở `@nexamed/core`. */
function headGrid(sheet: ExcelJS.Worksheet, rows: number): ScheduleGrid {
  const grid: string[][] = [];
  for (let r = 1; r <= Math.min(rows, sheet.rowCount); r++) {
    const row: string[] = [];
    const cells = sheet.getRow(r);
    for (let c = 1; c <= Math.max(cells.cellCount, 1); c++) row.push(cellToText(cells.getCell(c)));
    grid.push(row);
  }
  return grid;
}

/**
 * Nhập/Xuất Excel "Lịch làm việc nhân viên" (chỉ scope `global`, controller đã kiểm). File dạng BẢNG NGANG theo THÁNG: mỗi dòng một nhân viên (cột Mã nhân viên và/hoặc Họ tên), mỗi cột một ngày
 * (tiêu đề "1", "1 (T2)"...), ô giao = mã hoặc ký hiệu ca. Cột được nhận theo TÊN, không theo vị trí. `preview` chỉ đọc + đối chiếu; `commit` đọc lại ĐÚNG file rồi ghi trong MỘT giao dịch (docs/DECISIONS.md
 * #306 GĐ6): ký hiệu ca/nhân viên chưa khớp vào bước "Ghép tên" (nhớ cho tháng sau), ngày đã có ca khác người nhập chọn giữ / thay / cộng thêm, không tự ghi đè.
 */
@Injectable()
export class WorkShiftAssignmentImportService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly userAccountRepository: UserAccountRepository,
    private readonly workShiftService: WorkShiftService,
    private readonly repository: WorkShiftAssignmentRepository,
    private readonly importAliasService: ImportAliasService,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfigReader: ClinicConfigReaderPort,
  ) {}

  async buildTemplate(tenantId: string, month: string): Promise<Buffer> {
    const dayCount = daysInScheduleMonth(month);
    const { items: workShifts } = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.workShiftService.listInTransaction(tx, tenantId));
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(SHEET_SCHEDULE);

    const headerRow = ['Mã nhân viên', 'Họ tên', ...Array.from({ length: dayCount }, (_, i) => `${i + 1} (${weekdayAbbrOf(month, i + 1)})`)];
    sheet.addRow([`Tháng ${month.slice(5)}/${month.slice(0, 4)}`]);
    sheet.getRow(1).font = { bold: true };
    sheet.addRow(headerRow);
    sheet.getRow(2).font = { bold: true };
    sheet.getColumn(1).width = 18;
    sheet.getColumn(2).width = 26;
    for (let i = 3; i <= headerRow.length; i++) sheet.getColumn(i).width = 9;
    for (let i = 1; i <= headerRow.length; i++) sheet.getColumn(i).numFmt = '@';

    // Mã hoặc tên nhân viên bắt đầu bằng `VD-` là DÒNG VÍ DỤ: bộ đọc tự bỏ qua (cùng quy ước các file mẫu nhập khác). `CA00001` là dạng mã ca thật của hệ thống.
    const exampleRow = [`${IMPORT_EXAMPLE_PREFIX}NV0001`, `${IMPORT_EXAMPLE_PREFIX}Nhân viên mẫu`, ...Array.from({ length: dayCount }, (_, i) => (i === 0 ? 'CA00001' : i === 1 ? 'CA00001,CA00002' : ''))];
    sheet.addRow(exampleRow);
    sheet.getRow(3).font = { italic: true, color: { argb: 'FF94A3B8' } };

    const shiftSheet = workbook.addWorksheet(SHEET_SHIFTS);
    shiftSheet.columns = [{ width: 14 }, { width: 30 }, { width: 16 }];
    shiftSheet.addRow(['Mã ca', 'Tên ca', 'Giờ làm']).font = { bold: true };
    for (const s of workShifts.filter((x) => x.isActive)) shiftSheet.addRow([s.code, s.name, `${s.startTime} - ${s.endTime}`]);

    const noteSheet = workbook.addWorksheet(SHEET_GUIDE);
    noteSheet.columns = [{ width: 95 }];
    noteSheet.addRows([
      ['Mỗi dòng ở sheet "Lịch làm việc" là 1 nhân viên; mỗi cột ngày (1, 2, 3...) là 1 ngày trong tháng. Cột được nhận theo TÊN tiêu đề, không cần đúng vị trí; có thể thêm cột khác (ví dụ "Tổng công"), hệ thống bỏ qua.'],
      ['Nhân viên: ghi Mã nhân viên HOẶC Họ tên (có cả hai thì dùng Mã). Họ tên gõ chưa đúng hẳn thì ở bước "Ghép tên" bạn chọn tài khoản tương ứng, hệ thống nhớ cho lần sau.'],
      ['Ô lịch: gõ Mã ca hoặc Tên ca (xem sheet "Danh mục ca"). Ký hiệu tự đặt (S, C, T...) cũng được, bước "Ghép tên" cho chọn ca tương ứng và nhớ cho các tháng sau. Để trống nếu không có ca hôm đó.'],
      ['1 ngày có nhiều ca thì gõ nhiều mã/ký hiệu cách nhau bằng dấu phẩy, ví dụ: CA00001,CA00002'],
      ['Mã nhân viên: lấy ở trang Danh mục Tổ chức và Nhân sự → Quản lý tài khoản. Mã ca: lấy ở sheet "Danh mục ca" hoặc Cấu hình hệ thống → Cấu hình phòng khám → Ca làm việc.'],
      [`File này soạn sẵn cho tháng ${month} (${dayCount} ngày). Hệ thống đoán tháng từ tên sheet hoặc dòng ghi chú phía trên tiêu đề; nếu đoán sai bạn đổi tháng ở bước 1 của hộp nhập.`],
      ['Ngày nhân viên đã có ca khác trong hệ thống: bước xem trước cho chọn giữ lịch đang có, thay bằng ca trong file, hoặc cộng thêm. Ngày đã qua và tháng đã khoá bảng ca không sửa được (trừ người có quyền mở khoá).'],
      [`Dòng ví dụ (mã hoặc tên nhân viên bắt đầu bằng ${IMPORT_EXAMPLE_PREFIX}, chữ nghiêng xám) được hệ thống TỰ BỎ QUA — có thể giữ hoặc xoá, nhưng đừng đặt mã nhân viên thật bắt đầu bằng ${IMPORT_EXAMPLE_PREFIX}.`],
    ]);

    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  async buildExport(tenantId: string, branchId: string, month: string): Promise<Buffer> {
    const build = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const dayCount = daysInScheduleMonth(month);
      const from = `${month}-01`;
      const to = `${month}-${pad2(dayCount)}`;
      const rows = await this.repository.list(tx, tenantId, branchId, { from, to });
      const users = await this.userAccountRepository.list(tx, tenantId, { take: 1000 });
      const userById = new Map(users.map((u) => [u.id, u]));

      const byUserDay = new Map<string, string[]>();
      for (const row of rows) {
        const day = row.workDate.getUTCDate();
        const key = `${row.userId}|${day}`;
        const list = byUserDay.get(key) ?? [];
        list.push(row.workShift.code);
        byUserDay.set(key, list);
      }
      const userIdsWithData = [...new Set(rows.map((r) => r.userId))];

      return async () => {
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet(SHEET_SCHEDULE);
        const headerRow = ['Mã nhân viên', 'Họ tên', ...Array.from({ length: dayCount }, (_, i) => `${i + 1} (${weekdayAbbrOf(month, i + 1)})`)];
        sheet.addRow([`Tháng ${month.slice(5)}/${month.slice(0, 4)}`]);
        sheet.getRow(1).font = { bold: true };
        sheet.addRow(headerRow);
        sheet.getRow(2).font = { bold: true };
        sheet.getColumn(1).width = 18;
        sheet.getColumn(2).width = 26;
        for (let i = 3; i <= headerRow.length; i++) sheet.getColumn(i).width = 9;
        for (let i = 1; i <= headerRow.length; i++) sheet.getColumn(i).numFmt = '@';

        for (const userId of userIdsWithData) {
          const user = userById.get(userId);
          sheet.addRow([user?.employeeCode ?? '', user?.displayName ?? user?.fullName ?? userId, ...Array.from({ length: dayCount }, (_, i) => (byUserDay.get(`${userId}|${i + 1}`) ?? []).join(','))]);
        }

        return Buffer.from(await workbook.xlsx.writeBuffer());
      };
    }, { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS });
    return build();
  }

  /** Bước 1 của hộp nhập: liệt kê sheet (mỗi sheet là một tháng), nhận diện cột của sheet đang xem và đoán tháng. Chỉ đọc file, không chạm CSDL. */
  async inspect(fileBuffer: Buffer, sheetName: string | undefined, params: WorkScheduleImportParams): Promise<ImportInspectResponse> {
    const workbook = await loadWorkbook(fileBuffer);
    const listed = workbook.worksheets.filter((w) => !IGNORED_SHEETS.includes(w.name));
    const headers = new Map<string, ScheduleHeader | null>();
    const sheets: ImportSheetInfo[] = listed.map((w) => {
      const header = findScheduleHeader(headGrid(w, 10));
      headers.set(w.name, header);
      if (!header) return { name: w.name, rowCount: 0, usable: false, note: 'Không thấy dòng tiêu đề có cột Mã nhân viên hoặc Họ tên và các cột ngày (1, 2, 3...), sheet này không nhập được.' };
      return { name: w.name, rowCount: this.collectRows(w, header).length, usable: true };
    });
    const pick = sheets.find((s) => s.name === sheetName && s.usable) ?? sheets.find((s) => s.usable) ?? sheets.find((s) => s.name === sheetName) ?? sheets[0];
    const required = ['Mã nhân viên hoặc Họ tên', 'Các cột ngày (1, 2, 3...)'];
    const worksheet = pick ? listed.find((w) => w.name === pick.name) : undefined;
    const header = pick ? (headers.get(pick.name) ?? null) : null;

    const hints: Record<string, string> = {};
    const columns: ImportColumnInfo[] = [];
    if (worksheet && header) {
      const detected = detectScheduleMonth([worksheet.name, ...headGrid(worksheet, header.row - 1).flat()], params.defaultMonth ?? null);
      const month = isMonthParam(params.month) ? params.month : (detected ?? (isMonthParam(params.defaultMonth) ? params.defaultMonth : null));
      if (month) hints.month = month;
      const headerCells = headGrid(worksheet, header.row)[header.row - 1] ?? [];
      const target = 'Nhân viên (tìm theo mã NV hoặc họ tên)';
      if (header.codeCol) columns.push({ header: headerCells[header.codeCol - 1] ?? 'Mã nhân viên', target, required: false });
      if (header.nameCol) columns.push({ header: headerCells[header.nameCol - 1] ?? 'Họ tên', target, required: false });
      const first = header.dayCols[0]!;
      const last = header.dayCols[header.dayCols.length - 1]!;
      columns.push({
        header: header.dayCols.length === 1 ? (headerCells[first.col - 1] ?? '') : `${headerCells[first.col - 1] ?? ''} … ${headerCells[last.col - 1] ?? ''}`,
        target: `Ngày ${first.day} … ${last.day}${month ? ` của tháng ${month.slice(5)}/${month.slice(0, 4)}` : ''} (${header.dayCols.length} cột ngày)`,
        required: false,
      });
      for (const o of header.otherHeaders) columns.push({ header: o.text, target: null, required: false });
    }
    return { selectable: true, sheets, sheet: pick?.name ?? null, columns, missing: header ? [] : required, required, hints };
  }

  async preview(tenantId: string, branchId: string, actorId: string, params: WorkScheduleImportParams, fileBuffer: Buffer, sheetName: string | undefined, mappings: ReadonlyMap<string, ImportMappingChoice>, decisions: ReadonlyMap<string, string>): Promise<ImportWorkShiftAssignmentsPreviewResponse> {
    return this.unitOfWork.runInTenantScope(
      tenantId,
      async (tx) => {
        const a = await this.analyze(tx, tenantId, branchId, actorId, params, fileBuffer, sheetName, mappings, decisions);
        return {
          month: a.month,
          validRows: a.validCells.map(toValidRow),
          errorRows: a.errors,
          suspectGroups: a.suspectGroups,
          exampleRowCount: a.exampleRowCount,
          mapping: a.mapping,
        };
      },
      { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS },
    );
  }

  async commit(
    tenantId: string,
    branchId: string,
    actorId: string,
    params: WorkScheduleImportParams,
    fileBuffer: Buffer,
    sheetName: string | undefined,
    mappings: ReadonlyMap<string, ImportMappingChoice>,
    decisions: ReadonlyMap<string, string>,
    meta: RequestMeta,
  ): Promise<ImportWorkShiftAssignmentsCommitResponse> {
    // Ân hạn khoá bảng ca lấy TRƯỚC transaction (port cấu hình tự mở transaction, docs/DECISIONS.md #296).
    const graceDays = await this.clinicConfigReader.getWorkShiftAssignmentLockGraceDays(tenantId);
    return this.unitOfWork.runInTenantScope(
      tenantId,
      async (tx) => {
        const month = this.requireMonth(params);
        // "Khoá bảng ca" theo tháng — nhập luôn ghi theo ĐÚNG 1 tháng: chặn TOÀN BỘ commit nếu tháng đã khoá và actor không có quyền mở khoá.
        await assertMonthWritable(tx, graceDays, tenantId, actorId, month);
        const a = await this.analyze(tx, tenantId, branchId, actorId, params, fileBuffer, sheetName, mappings, decisions);
        if (a.mapping.pendingCount > 0) throw new BadRequestException('Còn tên chưa ghép — đóng hộp nhập rồi chọn lại từ đầu.');

        // Thay ca: xoá mềm ca đang có TRƯỚC, rồi mới tạo ca trong file (chỉ mục duy nhất theo nhân viên + ngày + ca bỏ qua dòng đã xoá).
        for (const row of a.replaced) {
          const count = await this.repository.softDelete(tx, tenantId, row.id, row.version, actorId, 'Nhập Excel: thay bằng lịch trong file');
          if (count === 0) throw new ConcurrentModificationError();
          await writeAuditLog(tx, tenantId, {
            actorId,
            action: 'work_shift_assignment.deleted',
            entityType: 'work_shift_assignment',
            entityId: row.id,
            beforeJson: { userId: row.userId, workShiftId: row.workShiftId, workDate: row.workDate.toISOString().slice(0, 10) },
            ip: meta.ip,
            userAgent: meta.userAgent,
          });
        }
        const toCreate = [...a.validCells, ...a.chosenCells];
        const createdCount = await this.repository.createManySkipDuplicates(
          tx,
          toCreate.map((c) => ({ tenantId, branchId, userId: c.userId, workShiftId: c.shiftId, workDate: new Date(`${c.workDate}T00:00:00.000Z`), createdBy: actorId, updatedBy: actorId })),
        );

        await this.importAliasService.saveAliases(tx, tenantId, actorId, IMPORT_ALIAS_DOMAIN_WORK_SHIFT, a.itemAliases);
        await this.importAliasService.saveAliases(tx, tenantId, actorId, IMPORT_ALIAS_DOMAIN_WORK_STAFF, a.staffAliases);
        const result: ImportWorkShiftAssignmentsCommitResponse = { createdCount, replacedCount: a.replaced.length, keptCount: a.keptCount, errorCount: a.errors.length };
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'work_shift_assignment.imported',
          entityType: 'work_shift_assignment',
          entityId: tenantId,
          afterJson: { month, ...result, rememberedMappingCount: a.itemAliases.length + a.staffAliases.length },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
        return result;
      },
      { timeoutMs: IMPORT_TRANSACTION_TIMEOUT_MS },
    );
  }

  private requireMonth(params: WorkScheduleImportParams): string {
    if (!isMonthParam(params.month)) throw new BadRequestException('Chưa chọn tháng của lịch — chọn tháng ở bước 1 của hộp nhập.');
    return params.month;
  }

  /** Các dòng dữ liệu có nhân viên (mã/tên) hoặc có ô lịch; bỏ dòng trống hoàn toàn. */
  private collectRows(sheet: ExcelJS.Worksheet, header: ScheduleHeader): { rowNumber: number; row: ExcelJS.Row }[] {
    const rows: { rowNumber: number; row: ExcelJS.Row }[] = [];
    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber <= header.row) return;
      const hasId = (header.codeCol && cellToText(row.getCell(header.codeCol)) !== '') || (header.nameCol && cellToText(row.getCell(header.nameCol)) !== '');
      if (hasId || header.dayCols.some((d) => cellToText(row.getCell(d.col)) !== '')) rows.push({ rowNumber, row });
    });
    return rows;
  }

  /** Đọc + đối chiếu toàn file (CHỈ đọc DB). `preview` và `commit` dùng chung nên 2 bước luôn cho cùng kết quả. */
  private async analyze(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    actorId: string,
    params: WorkScheduleImportParams,
    fileBuffer: Buffer,
    sheetName: string | undefined,
    mappings: ReadonlyMap<string, ImportMappingChoice>,
    decisions: ReadonlyMap<string, string>,
  ): Promise<Analysis> {
    const month = this.requireMonth(params);
    const dayCount = daysInScheduleMonth(month);
    const workbook = await loadWorkbook(fileBuffer);
    const listed = workbook.worksheets.filter((w) => !IGNORED_SHEETS.includes(w.name));
    const candidates = sheetName ? listed.filter((w) => w.name === sheetName) : listed;
    const sheet = candidates.find((w) => findScheduleHeader(headGrid(w, 10))) ?? undefined;
    const header = sheet ? findScheduleHeader(headGrid(sheet, 10)) : null;
    if (!sheet || !header) {
      throw new BadRequestException('Không thấy bảng lịch trong file: cần dòng tiêu đề có cột Mã nhân viên hoặc Họ tên và các cột ngày (1, 2, 3...). Hãy dùng file mẫu.');
    }
    const dataRows = this.collectRows(sheet, header);
    if (dataRows.length > MAX_IMPORT_ROWS) {
      throw new BadRequestException(`Sheet "${sheet.name}" có ${dataRows.length.toLocaleString('vi-VN')} dòng — tối đa ${MAX_IMPORT_ROWS.toLocaleString('vi-VN')} nhân viên mỗi lần nhập, hãy chia nhỏ file.`);
    }

    const errors: ImportWorkShiftAssignmentRowError[] = [];
    const headerCells = headGrid(sheet, header.row)[header.row - 1] ?? [];
    const dayLabel = (col: number, day: number) => `${columnLetter(col)} (ngày ${day})`;

    // ---- Danh mục để ghép: ca đang dùng, nhân viên của chi nhánh ----
    const { items: workShifts } = await this.workShiftService.listInTransaction(tx, tenantId);
    const shiftItems = new Map<Category, { code: string; name: string; label: string; aliases: string[] }[]>([
      ['WORK_SHIFT', workShifts.filter((s) => s.isActive).map((s) => ({ code: s.id, name: s.name, label: `${s.name} (${s.code})`, aliases: [s.code] }))],
    ]);
    const staff = await this.userAccountRepository.listActiveInBranch(tx, tenantId, branchId);
    const staffById = new Map(staff.map((u) => [u.id, u]));
    const staffItems = new Map<Category, { code: string; name: string; label: string; aliases: string[] }[]>([
      ['STAFF', staff.map((u) => ({ code: u.id, name: u.displayName ?? u.fullName, label: `${u.fullName} (${u.employeeCode ?? u.username})`, aliases: [u.fullName] }))],
    ]);
    const shiftResolver = new NamedItemResolver<Category>(shiftItems, CATEGORY_LABELS, { aliases: await this.importAliasService.aliasesOf(tx, tenantId, IMPORT_ALIAS_DOMAIN_WORK_SHIFT), choices: mappings });
    const staffResolver = new NamedItemResolver<Category>(staffItems, CATEGORY_LABELS, { aliases: await this.importAliasService.aliasesOf(tx, tenantId, IMPORT_ALIAS_DOMAIN_WORK_STAFF), choices: mappings });

    // Mã nhân viên → tài khoản (chỉ người được làm việc ở chi nhánh đang chọn, #231: mã của chi nhánh khác báo như mã không tồn tại).
    const codes = [...new Set(dataRows.map(({ row }) => (header.codeCol ? cellToText(row.getCell(header.codeCol)) : '')).filter((c) => c !== '' && !c.toLowerCase().startsWith(IMPORT_EXAMPLE_PREFIX.toLowerCase())))];
    const usersByCode = await this.userAccountRepository.findActiveByEmployeeCodes(tx, tenantId, codes);
    const inBranch = await filterUserIdsInBranch(tx, tenantId, branchId, usersByCode.map((u) => u.id));
    const userByCode = new Map(usersByCode.filter((u) => inBranch.has(u.id)).map((u) => [u.employeeCode!, u]));

    const today = getVietnamDateString();
    const canBypass = await canBypassMonthLock(tx, tenantId, actorId);

    // ---- Lượt 1: từng dòng nhân viên → từng ô lịch ----
    const cells: FileCell[] = [];
    const seen = new Map<string, string>();
    let exampleRowCount = 0;
    let nextId = 1;
    for (const { rowNumber, row } of dataRows) {
      const code = header.codeCol ? cellToText(row.getCell(header.codeCol)) : '';
      const name = header.nameCol ? collapseSpaces(cellToText(row.getCell(header.nameCol))) : '';
      if (code.toLowerCase().startsWith(IMPORT_EXAMPLE_PREFIX.toLowerCase()) || name.toLowerCase().startsWith(IMPORT_EXAMPLE_PREFIX.toLowerCase())) {
        exampleRowCount += 1;
        continue;
      }
      const dayCells = header.dayCols.map((d) => ({ ...d, raw: cellToText(row.getCell(d.col)) })).filter((d) => d.raw !== '');
      const idCol = code !== '' || !header.nameCol ? header.codeCol! : header.nameCol;
      const idAddress = `${columnLetter(idCol)}${rowNumber}`;
      const idColumn = `${columnLetter(idCol)} (${headerCells[idCol - 1] ?? 'Nhân viên'})`;
      if (code === '' && name === '') {
        errors.push({ sheet: sheet.name, rowNumber, column: idColumn, value: '', reason: `ô ${idAddress}: thiếu Mã nhân viên và Họ tên — điền một trong hai.` });
        continue;
      }
      if (dayCells.length === 0) continue; // nhân viên không có ca nào trong tháng: không ghép tên, không báo gì

      // Nhân viên: mã (nếu có) thắng, không có thì ghép theo tên.
      let userId: string | null = null;
      let employeeName = '';
      if (code !== '') {
        const user = userByCode.get(code);
        if (!user) {
          errors.push({ sheet: sheet.name, rowNumber, column: idColumn, value: code, reason: `ô ${idAddress}: mã nhân viên "${code}" không tồn tại, đã nghỉ việc hoặc không thuộc chi nhánh này.` });
          continue;
        }
        userId = user.id;
        employeeName = user.displayName ?? user.fullName;
      } else {
        // Mỗi ô lịch tính một lượt vào "Số ô" của bước Ghép tên; lỗi chỉ báo MỘT lần cho cả dòng.
        const outcomes = dayCells.map(() => staffResolver.resolve('STAFF', name));
        const first = outcomes[0]!;
        if (first.status === 'skip') continue;
        if (first.status === 'pending') {
          errors.push({ sheet: sheet.name, rowNumber, column: idColumn, value: name, reason: `ô ${idAddress}: ${first.reason}` });
          continue;
        }
        userId = first.code;
        employeeName = staffById.get(first.code)?.displayName ?? staffById.get(first.code)?.fullName ?? name;
      }

      for (const dc of dayCells) {
        const address = `${columnLetter(dc.col)}${rowNumber}`;
        const column = dayLabel(dc.col, dc.day);
        if (dc.day > dayCount) {
          errors.push({ sheet: sheet.name, rowNumber, column, value: dc.raw, reason: `ô ${address}: tháng ${month.slice(5)}/${month.slice(0, 4)} chỉ có ${dayCount} ngày — xoá ô này hoặc đổi tháng ở bước 1.` });
          continue;
        }
        const workDate = `${month}-${pad2(dc.day)}`;
        for (const token of splitShiftTokens(dc.raw)) {
          const resolved = shiftResolver.resolve('WORK_SHIFT', token);
          if (resolved.status === 'skip') continue;
          if (resolved.status === 'pending') {
            errors.push({ sheet: sheet.name, rowNumber, column, value: token, reason: `ô ${address}: ký hiệu "${token}" ${resolved.reason.includes('cùng tên') ? 'trùng tên nhiều ca' : 'không khớp ca nào'} — chọn ca tương ứng ở bước "Ghép tên".` });
            continue;
          }
          if (workDate < today && !canBypass) {
            errors.push({ sheet: sheet.name, rowNumber, column, value: token, reason: `ô ${address}: ngày ${formatDdMm(workDate)} đã qua, không sửa được lịch (chỉ người có quyền mở khoá bảng ca sửa được).` });
            continue;
          }
          const key = `${userId}|${workDate}|${resolved.code}`;
          const firstAddress = seen.get(key);
          if (firstAddress) {
            errors.push({ sheet: sheet.name, rowNumber, column, value: token, reason: `ô ${address}: trùng ô ${firstAddress} (cùng nhân viên, ngày và ca) — xoá một ô.` });
            continue;
          }
          seen.set(key, address);
          cells.push({ id: nextId++, rowNumber, address, userId, employeeName, workDate, shiftId: resolved.code, shiftName: workShifts.find((s) => s.id === resolved.code)?.name ?? token });
        }
      }
    }

    // ---- Lượt 2: đối chiếu với lịch đang có (theo nhân viên + ngày) ----
    const existing = cells.length > 0 ? await this.repository.list(tx, tenantId, branchId, { from: `${month}-01`, to: `${month}-${pad2(dayCount)}` }) : [];
    const existingByKey = new Map<string, WorkShiftAssignmentRow[]>();
    for (const e of existing) {
      const key = `${e.userId}|${e.workDate.toISOString().slice(0, 10)}`;
      existingByKey.set(key, [...(existingByKey.get(key) ?? []), e]);
    }
    const groupsByKey = new Map<string, FileCell[]>();
    for (const c of cells) groupsByKey.set(`${c.userId}|${c.workDate}`, [...(groupsByKey.get(`${c.userId}|${c.workDate}`) ?? []), c]);

    const validCells: FileCell[] = [];
    const chosenCells: FileCell[] = [];
    const replaced: WorkShiftAssignmentRow[] = [];
    const suspectGroups: ImportSuspectGroup[] = [];
    let keptCount = 0;
    for (const [key, fileCells] of groupsByKey) {
      const current = existingByKey.get(key) ?? [];
      if (current.length === 0) {
        validCells.push(...fileCells);
        continue;
      }
      const currentShiftIds = new Set(current.map((e) => e.workShiftId));
      const same = fileCells.every((c) => currentShiftIds.has(c.shiftId));
      const who = fileCells[0]!;
      const itemsOf = [
        ...current.map((e) => ({ label: 'Đang có trong hệ thống', title: e.workShift.name, lines: [] as string[], existing: true })),
        ...fileCells.map((c) => ({ label: `Trong file · ô ${c.address}`, title: c.shiftName, lines: [] as string[], existing: false })),
      ];
      const options = same
        ? [{ id: OPTION_KEEP, label: 'Giữ lịch đang có (giống nhau, không đổi)', createRows: [] as number[] }]
        : [
            { id: OPTION_KEEP, label: 'Giữ lịch đang có', createRows: [] as number[] },
            { id: OPTION_REPLACE, label: 'Thay bằng ca trong file', createRows: fileCells.map((c) => c.id) },
            { id: OPTION_ADD, label: 'Cộng thêm (làm cả hai ca)', createRows: fileCells.filter((c) => !currentShiftIds.has(c.shiftId)).map((c) => c.id) },
          ];
      suspectGroups.push({ key, title: `Nhân viên ${who.employeeName} · ngày ${formatDdMm(who.workDate)} đã có ca`, items: itemsOf, options, defaultOptionId: OPTION_KEEP });

      const choice = same ? OPTION_KEEP : (options.find((o) => o.id === decisions.get(key))?.id ?? OPTION_KEEP);
      if (choice === OPTION_REPLACE) {
        replaced.push(...current);
        chosenCells.push(...fileCells);
      } else if (choice === OPTION_ADD) {
        const addIds = new Set(options.find((o) => o.id === OPTION_ADD)!.createRows);
        chosenCells.push(...fileCells.filter((c) => addIds.has(c.id)));
        keptCount += fileCells.length - addIds.size;
      } else {
        keptCount += fileCells.length;
      }
    }

    errors.sort((x, y) => x.rowNumber - y.rowNumber);
    suspectGroups.sort((x, y) => x.title.localeCompare(y.title, 'vi') || x.key.localeCompare(y.key));
    const shiftMapping = shiftResolver.mappingItems(CATEGORY_ORDER);
    const staffMapping = staffResolver.mappingItems(CATEGORY_ORDER);
    const items = [...shiftMapping.items, ...staffMapping.items];
    const mapping: ImportMappingView = {
      items,
      options: { ...shiftMapping.options, ...staffMapping.options },
      canCreate: false,
      canSkip: true,
      rowLabel: 'Số ô',
      pendingCount: items.filter((i) => i.choice === null).length,
    };
    return {
      month,
      sheet: sheet.name,
      exampleRowCount,
      errors,
      mapping,
      suspectGroups,
      validCells,
      chosenCells,
      replaced,
      keptCount,
      itemAliases: shiftResolver.aliasesToRemember(),
      staffAliases: staffResolver.aliasesToRemember(),
    };
  }
}

function toValidRow(c: FileCell): ImportWorkShiftAssignmentValidRow {
  return { rowNumber: c.rowNumber, employeeName: c.employeeName, workDate: c.workDate, workShiftName: c.shiftName };
}
