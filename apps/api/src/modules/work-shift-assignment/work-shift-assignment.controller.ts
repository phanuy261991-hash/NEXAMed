import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, Post, Query, Req, Res, UseGuards, UseInterceptors, UploadedFile } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import {
  bulkCreateWorkShiftAssignmentRequestSchema,
  copyWorkShiftAssignmentsRequestSchema,
  createWorkShiftAssignmentRequestSchema,
  deleteWorkShiftAssignmentRequestSchema,
  listWorkShiftAssignmentsQuerySchema,
  workShiftAssignmentMonthLockStatusQuerySchema,
  workShiftAssignmentMonthSchema,
} from '@nexamed/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { requireBranchId } from '../../common/branch-context';
import { parseImportDecisions } from '../../common/excel-import/import-decisions';
import { parseImportMappings } from '../../common/excel-import/import-mappings';
import { WorkShiftAssignmentService } from './work-shift-assignment.service';
import { WorkShiftAssignmentImportService } from './work-shift-assignment-import.service';
import { MAX_IMPORT_FILE_SIZE_BYTES } from '../../common/excel-import/excel-import';

const EXCEL_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const monthQuerySchema = z.object({ month: workShiftAssignmentMonthSchema });
/** Tham số riêng của nhập lịch (gửi kèm form): `month` người dùng đã xác nhận, `defaultMonth` = tháng đang xem (dự phòng khi không đoán được từ file). */
const importFormBodySchema = z.object({ month: workShiftAssignmentMonthSchema.optional(), defaultMonth: workShiftAssignmentMonthSchema.optional(), sheet: z.string().max(200).optional() });

/** Chặn Nhập/Xuất Excel ngoài "Lịch làm việc nhân viên" — đúng phạm vi đã chốt (chỉ scope
 * `global`, tức chỉ `clinic_admin` mặc định). `RequirePermission` không phân biệt được scope
 * personal/global (không có khái niệm "chỉ global" trong guard), nên kiểm tay ở đây. */
function assertGlobalScope(req: Request): void {
  if (req.dataScope !== 'global') {
    throw new ForbiddenException({ code: 'PERMISSION_SCOPE_DENIED', message: 'Chỉ áp dụng cho tài khoản quản lý toàn bộ lịch làm việc nhân viên.' });
  }
}

/** "Đăng ký ca làm việc" — xem docstring `WorkShiftAssignmentService`. */
@Controller('work-shift-assignments')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class WorkShiftAssignmentController {
  constructor(
    private readonly service: WorkShiftAssignmentService,
    private readonly importService: WorkShiftAssignmentImportService,
  ) {}

  @Get()
  @RequirePermission('work_shift_assignment', 'read')
  async list(@Query() query: unknown, @Req() req: Request) {
    const dto = listWorkShiftAssignmentsQuerySchema.parse(query);
    const { userId, tenantId } = req.user!;
    return this.service.list(tenantId, requireBranchId(req.user!), userId, req.dataScope!, dto);
  }

  /** "Khoá bảng ca" theo tháng — tự-phục vụ, KHÔNG `@RequirePermission` (đúng khuôn
   * `allow-staff-self-schedule-enabled`): MỌI nhân viên cần biết tháng đang xem có bị khoá hay
   * không để ẩn/hiện đúng nút, không riêng ai có `work_shift_assignment.read`. */
  @Get('month-lock-status')
  async getMonthLockStatus(@Query() query: unknown, @Req() req: Request) {
    const { month } = workShiftAssignmentMonthLockStatusQuerySchema.parse(query);
    const { userId, tenantId } = req.user!;
    return this.service.getMonthLockStatus(tenantId, userId, month);
  }

  /** "Lịch làm việc của tôi" (lưới theo tuần) — tự-phục vụ, KHÔNG `@RequirePermission`, cùng lý do
   * `month-lock-status` ở trên: cần biết ngày nào phòng khám đóng cửa để hiện "Nghỉ", điều dưỡng tự
   * đăng ký ca không có `appointment.read` nên không dùng `GET /appointments/schedule-config`. */
  @Get('business-hours')
  async getBusinessHours(@Req() req: Request) {
    const { tenantId } = req.user!;
    return this.service.getBusinessHours(tenantId);
  }

  @Post()
  @RequirePermission('work_shift_assignment', 'create')
  @HttpCode(200)
  async create(@Body() body: unknown, @Req() req: Request) {
    const dto = createWorkShiftAssignmentRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.service.create(tenantId, requireBranchId(req.user!), userId, req.dataScope!, dto, extractRequestMeta(req));
  }

  /** "Áp dụng cho các ngày đã chọn" (bulk-apply nhiều ngày cùng 1 ca) — khai TRƯỚC route gốc không
   * cần thiết (khác `@Post()` không tham số, không xung đột thứ tự route). */
  @Post('bulk')
  @RequirePermission('work_shift_assignment', 'create')
  @HttpCode(200)
  async bulkCreate(@Body() body: unknown, @Req() req: Request) {
    const dto = bulkCreateWorkShiftAssignmentRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.service.bulkCreate(tenantId, requireBranchId(req.user!), userId, req.dataScope!, dto, extractRequestMeta(req));
  }

  /** "Sao chép tuần/tháng trước". */
  @Post('copy')
  @RequirePermission('work_shift_assignment', 'create')
  @HttpCode(200)
  async copy(@Body() body: unknown, @Req() req: Request) {
    const dto = copyWorkShiftAssignmentsRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.service.copy(tenantId, requireBranchId(req.user!), userId, req.dataScope!, dto, extractRequestMeta(req));
  }

  /** Tải file mẫu Excel đúng tháng đã chọn (chỉ "Lịch làm việc nhân viên") — trả thẳng binary,
   * không qua envelope `{data,meta}` (đúng khuôn `PublicFileController`). */
  @Get('import-template')
  @RequirePermission('work_shift_assignment', 'create')
  async downloadImportTemplate(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    assertGlobalScope(req);
    const dto = monthQuerySchema.parse(query);
    const buffer = await this.importService.buildTemplate(req.user!.tenantId, dto.month);
    res.setHeader('Content-Type', EXCEL_CONTENT_TYPE);
    res.setHeader('Content-Disposition', `attachment; filename="mau-lich-lam-viec-${dto.month}.xlsx"`);
    res.send(buffer);
  }

  /** Xuất Excel đúng tháng đang xem trên "Lịch làm việc nhân viên". */
  @Get('export')
  @RequirePermission('work_shift_assignment', 'read')
  async exportExcel(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    assertGlobalScope(req);
    const dto = monthQuerySchema.parse(query);
    const { userId, tenantId } = req.user!;
    const buffer = await this.importService.buildExport(tenantId, requireBranchId(req.user!), dto.month);
    await this.service.recordExportAudit(tenantId, userId, dto.month, extractRequestMeta(req));
    res.setHeader('Content-Type', EXCEL_CONTENT_TYPE);
    res.setHeader('Content-Disposition', `attachment; filename="lich-lam-viec-${dto.month}.xlsx"`);
    res.send(buffer);
  }

  /** Bước 1 của hộp nhập: liệt kê sheet (mỗi sheet một tháng), nhận diện cột, đoán tháng — KHÔNG chạm CSDL. */
  @Post('import/inspect')
  @RequirePermission('work_shift_assignment', 'create')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES } }))
  async inspectImport(@UploadedFile() file: Express.Multer.File | undefined, @Body() body: unknown, @Req() req: Request) {
    assertGlobalScope(req);
    if (!file) throw new BadRequestException('Thiếu file Excel.');
    const { sheet, month, defaultMonth } = importFormBodySchema.parse(body);
    return this.importService.inspect(file.buffer, sheet, { month, defaultMonth });
  }

  /** Đọc + đối chiếu file theo ĐÚNG tháng đã chọn, KHÔNG ghi gì — trả ô hợp lệ, ô lỗi, bước Ghép tên và các nhóm trùng lịch đã có để người dùng xem rồi mới "Xác nhận nhập". */
  @Post('import/preview')
  @RequirePermission('work_shift_assignment', 'create')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES } }))
  async previewImport(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: unknown,
    @Req() req: Request,
    @Body('mappings') mappings?: string,
    @Body('decisions') decisions?: string,
  ) {
    assertGlobalScope(req);
    if (!file) throw new BadRequestException('Thiếu file Excel.');
    const { sheet, month, defaultMonth } = importFormBodySchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.importService.preview(tenantId, requireBranchId(req.user!), userId, { month, defaultMonth }, file.buffer, sheet, parseImportMappings(mappings), parseImportDecisions(decisions));
  }

  /** Đọc lại ĐÚNG file + tháng + lựa chọn đã xem trước rồi ghi trong MỘT giao dịch: ô lỗi luôn bị bỏ qua, nhóm trùng lịch xử lý theo lựa chọn (mặc định giữ lịch đang có). */
  @Post('import/commit')
  @RequirePermission('work_shift_assignment', 'create')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES } }))
  async commitImport(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: unknown,
    @Req() req: Request,
    @Body('mappings') mappings?: string,
    @Body('decisions') decisions?: string,
  ) {
    assertGlobalScope(req);
    if (!file) throw new BadRequestException('Thiếu file Excel.');
    const { sheet, month, defaultMonth } = importFormBodySchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.importService.commit(
      tenantId,
      requireBranchId(req.user!),
      userId,
      { month, defaultMonth },
      file.buffer,
      sheet,
      parseImportMappings(mappings),
      parseImportDecisions(decisions),
      extractRequestMeta(req),
    );
  }

  @Delete(':id')
  @RequirePermission('work_shift_assignment', 'delete', { entityIdParam: 'id' })
  async remove(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = deleteWorkShiftAssignmentRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    await this.service.remove(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto.version, extractRequestMeta(req));
    return { success: true };
  }
}
