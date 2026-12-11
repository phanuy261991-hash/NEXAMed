import { BadRequestException, Body, Controller, Get, HttpCode, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { MAX_IMPORT_FILE_SIZE_BYTES } from '../../common/excel-import/excel-import';
import { extractRequestMeta } from '../../common/request-meta';
import { ActiveIngredientImportService } from './active-ingredient-import.service';

const EXCEL_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Nhập Excel "Hoạt chất" (docs/DECISIONS.md #338) — đường dẫn `reference-catalog/active-ingredient/...` (nhiều đoạn hơn `GET reference-catalog/:category`, không va chạm). Mọi thao tác cần
 * `reference_catalog.manage` (cùng quyền thêm hoạt chất). Danh mục chung cả công ty (không theo chi nhánh). File multipart nên không có trong OpenAPI (như nhập Excel các danh mục khác).
 */
@Controller('reference-catalog/active-ingredient')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class ActiveIngredientImportController {
  constructor(private readonly importService: ActiveIngredientImportService) {}

  @Get('import-template')
  @RequirePermission('reference_catalog', 'manage')
  async downloadTemplate(@Req() req: Request, @Res() res: Response): Promise<void> {
    const buffer = await this.importService.buildTemplate(req.user!.tenantId);
    res.setHeader('Content-Type', EXCEL_CONTENT_TYPE);
    res.setHeader('Content-Disposition', 'attachment; filename="mau-nhap-hoat-chat.xlsx"');
    res.send(buffer);
  }

  /** Bước 1: liệt kê sheet + nhận diện cột, KHÔNG chạm CSDL. */
  @Post('import/inspect')
  @RequirePermission('reference_catalog', 'manage')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES } }))
  inspectImport(@UploadedFile() file: Express.Multer.File | undefined, @Body('sheet') sheet?: string) {
    if (!file) throw new BadRequestException('Thiếu file Excel.');
    return this.importService.inspect(file.buffer, sheet);
  }

  /** Đọc + đối chiếu file, KHÔNG ghi gì. */
  @Post('import/preview')
  @RequirePermission('reference_catalog', 'manage')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES } }))
  previewImport(@UploadedFile() file: Express.Multer.File | undefined, @Req() req: Request, @Body('sheet') sheet?: string) {
    if (!file) throw new BadRequestException('Thiếu file Excel.');
    return this.importService.preview(req.user!.tenantId, file.buffer, sheet);
  }

  /** Đọc lại ĐÚNG file đã xem trước rồi ghi mọi hoạt chất hợp lệ trong MỘT transaction; trùng/lỗi luôn bị bỏ qua. */
  @Post('import/commit')
  @RequirePermission('reference_catalog', 'manage')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES } }))
  commitImport(@UploadedFile() file: Express.Multer.File | undefined, @Req() req: Request, @Body('sheet') sheet?: string) {
    if (!file) throw new BadRequestException('Thiếu file Excel.');
    const { userId, tenantId } = req.user!;
    return this.importService.commit(tenantId, userId, file.buffer, extractRequestMeta(req), sheet);
  }
}
