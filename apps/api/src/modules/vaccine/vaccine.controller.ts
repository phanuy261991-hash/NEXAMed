import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { createVaccineRequestSchema, linkVaccineProductRequestSchema, replaceVaccineDosesRequestSchema, updateVaccineRequestSchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { VaccineService } from './vaccine.service';

/**
 * Danh mục vắc-xin + lịch mũi (docs/DECISIONS.md #341, gói "Tiêm chủng"). Dữ liệu CHUNG cả công ty nên không gắn chi nhánh. `vaccine_catalog.read` cho bác sĩ/điều dưỡng/quản trị,
 * `vaccine_catalog.manage` chỉ quản trị phòng khám. Công ty chưa bật gói → 409 `MODULE_NOT_ENABLED` (guard gói đặt cấp route để chạy SAU `JwtAuthGuard` + `PermissionGuard` của controller).
 */
@Controller('vaccines')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class VaccineController {
  constructor(private readonly vaccineService: VaccineService) {}

  @Get()
  @RequirePermission('vaccine_catalog', 'read')
  @RequireModulePack('vaccination')
  async list(@Req() req: Request) {
    return this.vaccineService.list(req.user!.tenantId);
  }

  @Post()
  @RequirePermission('vaccine_catalog', 'manage')
  @RequireModulePack('vaccination')
  @HttpCode(200)
  async create(@Body() body: unknown, @Req() req: Request) {
    const dto = createVaccineRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.vaccineService.create(tenantId, userId, dto, extractRequestMeta(req));
  }

  @Patch(':id')
  @RequirePermission('vaccine_catalog', 'manage')
  @RequireModulePack('vaccination')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = updateVaccineRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.vaccineService.update(tenantId, userId, id, dto, extractRequestMeta(req));
  }

  /** Thay TOÀN BỘ lịch mũi của vắc-xin (gửi mảng rỗng = xoá hết lịch). */
  @Put(':id/doses')
  @RequirePermission('vaccine_catalog', 'manage')
  @RequireModulePack('vaccination')
  async replaceDoses(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = replaceVaccineDosesRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.vaccineService.replaceDoses(tenantId, userId, id, dto, extractRequestMeta(req));
  }

  /** Nối một mặt hàng kho loại Vắc-xin vào vắc-xin. */
  @Post(':id/products')
  @RequirePermission('vaccine_catalog', 'manage')
  @RequireModulePack('vaccination')
  @HttpCode(200)
  async linkProduct(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = linkVaccineProductRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.vaccineService.linkProduct(tenantId, userId, id, dto, extractRequestMeta(req));
  }

  /** Gỡ mặt hàng khỏi vắc-xin. */
  @Delete(':id/products/:drugId')
  @RequirePermission('vaccine_catalog', 'manage')
  @RequireModulePack('vaccination')
  async unlinkProduct(@Param('id', ParseUUIDPipe) id: string, @Param('drugId', ParseUUIDPipe) drugId: string, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.vaccineService.unlinkProduct(tenantId, userId, id, drugId, extractRequestMeta(req));
  }
}
