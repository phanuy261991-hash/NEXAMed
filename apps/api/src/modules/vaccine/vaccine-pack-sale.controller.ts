import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import {
  cancelVaccinePackRequestSchema,
  createVaccinePackRequestSchema,
  listVaccinePacksQuerySchema,
  updateVaccinePackRequestSchema,
  vaccinePackOtherDosesQuerySchema,
} from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { requireBranchId } from '../../common/branch-context';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { VaccinePackSaleService } from './vaccine-pack-sale.service';

/**
 * Bán gói tiêm (docs/DECISIONS.md #341 lát 3b mục 5a, gói "Tiêm chủng"). Quyền RIÊNG `vaccine_pack.sell` cho MỌI route (lễ tân bán gói nhưng không có `vaccine_catalog.read`,
 * nên route `catalog` tự trả gói mẫu đang dùng + sản phẩm kèm giá). Gói theo CHI NHÁNH bán (`requireBranchId`); cảnh báo trùng đọc theo hồ sơ (dùng chung cả công ty).
 * `@RequirePermission`/`@RequireModulePack` gắn TỪNG route: guard chỉ đọc metadata của hàm — gắn ở class thì `PermissionGuard` cho qua không kiểm.
 */
@Controller('vaccine-packs')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class VaccinePackSaleController {
  constructor(private readonly service: VaccinePackSaleService) {}

  @RequirePermission('vaccine_pack', 'sell')
  @RequireModulePack('vaccination')
  @Get('catalog')
  async catalog(@Req() req: Request) {
    return this.service.catalog(req.user!.tenantId);
  }

  @RequirePermission('vaccine_pack', 'sell')
  @RequireModulePack('vaccination')
  @Get('other-doses')
  async otherDoses(@Query() query: unknown, @Req() req: Request) {
    const dto = vaccinePackOtherDosesQuerySchema.parse(query);
    return this.service.otherDoses(req.user!.tenantId, dto.patientId, dto.excludePackId);
  }

  @RequirePermission('vaccine_pack', 'sell')
  @RequireModulePack('vaccination')
  @Get()
  async list(@Query() query: unknown, @Req() req: Request) {
    const dto = listVaccinePacksQuerySchema.parse(query);
    return this.service.list(req.user!.tenantId, requireBranchId(req.user!), dto);
  }

  @RequirePermission('vaccine_pack', 'sell')
  @RequireModulePack('vaccination')
  @Get(':id')
  async get(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.service.get(req.user!.tenantId, requireBranchId(req.user!), id);
  }

  /** Lưu nháp (`confirm=false`) hoặc "Chốt gói & chuyển Thu ngân" (`confirm=true`). */
  @RequirePermission('vaccine_pack', 'sell')
  @RequireModulePack('vaccination')
  @Post()
  @HttpCode(200)
  async create(@Body() body: unknown, @Req() req: Request) {
    const dto = createVaccinePackRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.service.create(tenantId, requireBranchId(req.user!), userId, dto, extractRequestMeta(req));
  }

  /** Sửa nháp / gói chờ thu — bulk-replace các mũi, bắt buộc `version`. */
  @RequirePermission('vaccine_pack', 'sell')
  @RequireModulePack('vaccination')
  @Put(':id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = updateVaccinePackRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.service.update(tenantId, requireBranchId(req.user!), userId, id, dto, extractRequestMeta(req));
  }

  @RequirePermission('vaccine_pack', 'sell')
  @RequireModulePack('vaccination')
  @Post(':id/cancel')
  @HttpCode(200)
  async cancel(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = cancelVaccinePackRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.service.cancel(tenantId, requireBranchId(req.user!), userId, id, dto, extractRequestMeta(req));
  }
}
