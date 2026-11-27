import { BadRequestException, Body, Controller, Get, HttpCode, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { parseImportMappings } from '../../common/excel-import/import-mappings';
import { parseImportDecisions } from '../../common/excel-import/import-decisions';
import { MAX_IMPORT_FILE_SIZE_BYTES } from '../../common/excel-import/excel-import';
import { extractRequestMeta } from '../../common/request-meta';
import { PatientImportService } from './patient-import.service';

const EXCEL_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Nhập Excel "Bệnh nhân" (docs/DECISIONS.md #308). Khai báo TRƯỚC `PatientController` trong `PatientModule.controllers` — `GET patients/import-template` phải khớp trước `GET patients/:id`, nếu không bị coi là
 * `id`. Mọi bước cần `patient.create` (cùng quyền thêm hồ sơ tay). Bệnh nhân dùng chung cả công ty (không theo chi nhánh).
 */
@Controller('patients')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class PatientImportController {
  constructor(private readonly importService: PatientImportService) {}

  /** Tải file mẫu (sheet nhập có dữ liệu ví dụ + hướng dẫn + danh mục hiện có) — trả thẳng binary, không qua envelope. */
  @Get('import-template')
  @RequirePermission('patient', 'create')
  async downloadTemplate(@Req() req: Request, @Res() res: Response): Promise<void> {
    const buffer = await this.importService.buildTemplate(req.user!.tenantId);
    res.setHeader('Content-Type', EXCEL_CONTENT_TYPE);
    res.setHeader('Content-Disposition', 'attachment; filename="mau-nhap-benh-nhan.xlsx"');
    res.send(buffer);
  }

  /** Bước 1 của hộp thoại nhập: liệt kê sheet + nhận diện cột (`sheet` = sheet đang chọn), KHÔNG chạm CSDL. */
  @Post('import/inspect')
  @RequirePermission('patient', 'create')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES } }))
  inspectImport(@UploadedFile() file: Express.Multer.File | undefined, @Body('sheet') sheet?: string) {
    if (!file) throw new BadRequestException('Thiếu file Excel.');
    return this.importService.inspect(file.buffer, sheet);
  }

  /** Đọc + đối chiếu file, KHÔNG ghi gì — trả hồ sơ hợp lệ, các nhóm nghi trùng cần chọn, lỗi từng dòng, danh mục sẽ tạo mới. */
  @Post('import/preview')
  @RequirePermission('patient', 'create')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES } }))
  async previewImport(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: Request,
    @Body('sheet') sheet?: string,
    @Body('mappings') mappings?: string,
    @Body('decisions') decisions?: string,
  ) {
    if (!file) throw new BadRequestException('Thiếu file Excel.');
    const { userId, tenantId } = req.user!;
    return this.importService.preview(tenantId, userId, file.buffer, sheet, parseImportMappings(mappings), parseImportDecisions(decisions));
  }

  /** Đọc lại ĐÚNG file đã xem trước rồi ghi các hồ sơ được chọn trong MỘT transaction; lỗi giữa chừng thì không nhập dòng nào. */
  @Post('import/commit')
  @RequirePermission('patient', 'create')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES } }))
  async commitImport(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: Request,
    @Body('sheet') sheet?: string,
    @Body('mappings') mappings?: string,
    @Body('decisions') decisions?: string,
  ) {
    if (!file) throw new BadRequestException('Thiếu file Excel.');
    const { userId, tenantId } = req.user!;
    return this.importService.commit(tenantId, userId, file.buffer, extractRequestMeta(req), sheet, parseImportMappings(mappings), parseImportDecisions(decisions));
  }
}
