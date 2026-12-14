import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { createVaccinePackTemplateRequestSchema, updateVaccinePackTemplateRequestSchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { VaccinePackTemplateService } from './vaccine-pack-template.service';

/**
 * Gói tiêm MẪU (docs/DECISIONS.md #341 lát 3a, gói "Tiêm chủng"). Dữ liệu CHUNG cả công ty nên không gắn chi nhánh. Quyền dùng lại danh mục vắc-xin
 * (chủ dự án chốt 14/12/2026): `vaccine_catalog.read` xem, `vaccine_catalog.manage` thêm/sửa. Gói tắt → 409 `MODULE_NOT_ENABLED`.
 */
@Controller('vaccine-pack-templates')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class VaccinePackTemplateController {
  constructor(private readonly service: VaccinePackTemplateService) {}

  @Get()
  @RequirePermission('vaccine_catalog', 'read')
  @RequireModulePack('vaccination')
  async list(@Req() req: Request) {
    return this.service.list(req.user!.tenantId);
  }

  @Post()
  @RequirePermission('vaccine_catalog', 'manage')
  @RequireModulePack('vaccination')
  @HttpCode(200)
  async create(@Body() body: unknown, @Req() req: Request) {
    const dto = createVaccinePackTemplateRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.service.create(tenantId, userId, dto, extractRequestMeta(req));
  }

  /** Lưu cả gói: thông tin + TOÀN BỘ các mũi (bulk-replace); bắt buộc kèm `version` hiện có. */
  @Put(':id')
  @RequirePermission('vaccine_catalog', 'manage')
  @RequireModulePack('vaccination')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = updateVaccinePackTemplateRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.service.update(tenantId, userId, id, dto, extractRequestMeta(req));
  }
}
