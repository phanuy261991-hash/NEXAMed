import { BadRequestException, Body, Controller, Get, HttpCode, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { MAX_IMPORT_FILE_SIZE_BYTES } from '../../common/excel-import/excel-import';
import { extractRequestMeta } from '../../common/request-meta';
import { DrugInteractionImportService } from './drug-interaction-import.service';

const EXCEL_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Nhập/Xuất Excel "Tương tác thuốc" (docs/DECISIONS.md #338). Nhập cần `drug_interaction.manage` (cùng quyền thêm cặp); xuất cần `drug_interaction.read` và ghi nhật ký.
 * Dữ liệu chung cả công ty (không theo chi nhánh). File nhị phân/multipart nên không có trong OpenAPI (như nhập Excel các danh mục khác).
 */
@Controller('drug-interactions')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class DrugInteractionImportController {
  constructor(private readonly importService: DrugInteractionImportService) {}

  /** Tải file mẫu (sheet nhập có dòng ví dụ + hướng dẫn + danh mục hiện có) — trả thẳng binary, không qua envelope. */
  @Get('import-template')
  @RequirePermission('drug_interaction', 'manage')
  async downloadTemplate(@Req() req: Request, @Res() res: Response): Promise<void> {
    const buffer = await this.importService.buildTemplate(req.user!.tenantId);
    res.setHeader('Content-Type', EXCEL_CONTENT_TYPE);
    res.setHeader('Content-Disposition', 'attachment; filename="mau-nhap-tuong-tac-thuoc.xlsx"');
    res.send(buffer);
  }

  /** Xuất toàn bộ cặp (cả Bộ Y tế, cả cặp đã tắt) — cùng định dạng file mẫu nên nhập lại được (cặp đã có vào nhóm "Đã có sẵn"). */
  @Get('export')
  @RequirePermission('drug_interaction', 'read')
  async exportExcel(@Req() req: Request, @Res() res: Response): Promise<void> {
    const { userId, tenantId } = req.user!;
    const buffer = await this.importService.buildExport(tenantId, userId, extractRequestMeta(req));
    res.setHeader('Content-Type', EXCEL_CONTENT_TYPE);
    res.setHeader('Content-Disposition', 'attachment; filename="danh-muc-tuong-tac-thuoc.xlsx"');
    res.send(buffer);
  }

  /** Bước 1: liệt kê sheet + nhận diện cột, KHÔNG chạm CSDL. */
  @Post('import/inspect')
  @RequirePermission('drug_interaction', 'manage')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES } }))
  inspectImport(@UploadedFile() file: Express.Multer.File | undefined, @Body('sheet') sheet?: string) {
    if (!file) throw new BadRequestException('Thiếu file Excel.');
    return this.importService.inspect(file.buffer, sheet);
  }

  /** Đọc + đối chiếu file, KHÔNG ghi gì — trả các nhóm (hợp lệ/đã có sẵn/lỗi từng dòng) để người dùng xem trước và sửa file. */
  @Post('import/preview')
  @RequirePermission('drug_interaction', 'manage')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES } }))
  previewImport(@UploadedFile() file: Express.Multer.File | undefined, @Req() req: Request, @Body('sheet') sheet?: string) {
    if (!file) throw new BadRequestException('Thiếu file Excel.');
    return this.importService.preview(req.user!.tenantId, file.buffer, sheet);
  }

  /** Đọc lại ĐÚNG file đã xem trước rồi ghi mọi cặp hợp lệ trong MỘT transaction; trùng/lỗi luôn bị bỏ qua. */
  @Post('import/commit')
  @RequirePermission('drug_interaction', 'manage')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES } }))
  commitImport(@UploadedFile() file: Express.Multer.File | undefined, @Req() req: Request, @Body('sheet') sheet?: string) {
    if (!file) throw new BadRequestException('Thiếu file Excel.');
    const { userId, tenantId } = req.user!;
    return this.importService.commit(tenantId, userId, file.buffer, extractRequestMeta(req), sheet);
  }
}
