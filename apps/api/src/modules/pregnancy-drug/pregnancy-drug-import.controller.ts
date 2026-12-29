import { BadRequestException, Body, Controller, Get, HttpCode, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { MAX_IMPORT_FILE_SIZE_BYTES } from '../../common/excel-import/excel-import';
import { extractRequestMeta } from '../../common/request-meta';
import { PregnancyDrugImportService } from './pregnancy-drug-import.service';

const EXCEL_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const upload = () => FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_FILE_SIZE_BYTES } });

function sendExcel(res: Response, buffer: Buffer, filename: string): void {
  res.setHeader('Content-Type', EXCEL_CONTENT_TYPE);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
}

function requireFile(file: Express.Multer.File | undefined): Buffer {
  if (!file) throw new BadRequestException('Thiếu file Excel.');
  return file.buffer;
}

/** Nhập, xuất Excel "Thuốc cho thai phụ" (docs/DECISIONS.md #364). */
@Controller('pregnancy-drug-rules')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class PregnancyDrugImportController {
  constructor(private readonly importService: PregnancyDrugImportService) {}

  @Get('import-template')
  @RequirePermission('drug_interaction', 'manage')
  async template(@Req() req: Request, @Res() res: Response): Promise<void> {
    sendExcel(res, await this.importService.buildTemplate(req.user!.tenantId), 'mau-nhap-thuoc-cho-thai-phu.xlsx');
  }

  @Get('export')
  @RequirePermission('drug_interaction', 'read')
  async export(@Req() req: Request, @Res() res: Response): Promise<void> {
    sendExcel(res, await this.importService.buildExport(req.user!.tenantId, req.user!.userId, extractRequestMeta(req)), 'thuoc-cho-thai-phu.xlsx');
  }

  @Post('import/inspect')
  @RequirePermission('drug_interaction', 'manage')
  @HttpCode(200)
  @UseInterceptors(upload())
  inspect(@UploadedFile() file: Express.Multer.File | undefined, @Body('sheet') sheet?: string) {
    return this.importService.inspect(requireFile(file), sheet);
  }

  @Post('import/preview')
  @RequirePermission('drug_interaction', 'manage')
  @HttpCode(200)
  @UseInterceptors(upload())
  preview(@UploadedFile() file: Express.Multer.File | undefined, @Req() req: Request, @Body('sheet') sheet?: string) {
    return this.importService.preview(req.user!.tenantId, requireFile(file), sheet);
  }

  @Post('import/commit')
  @RequirePermission('drug_interaction', 'manage')
  @HttpCode(200)
  @UseInterceptors(upload())
  commit(@UploadedFile() file: Express.Multer.File | undefined, @Req() req: Request, @Body('sheet') sheet?: string) {
    return this.importService.commit(req.user!.tenantId, req.user!.userId, requireFile(file), extractRequestMeta(req), sheet);
  }
}
