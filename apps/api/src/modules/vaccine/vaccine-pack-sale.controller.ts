import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import {
  cancelVaccinePackRequestSchema,
  createVaccinePackRequestSchema,
  listVaccinePacksQuerySchema,
  rescheduleVaccinePackDosePreviewQuerySchema,
  rescheduleVaccinePackDoseRequestSchema,
  updateVaccinePackRequestSchema,
  vaccinePackOtherDosesQuerySchema,
} from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { requireBranchId } from '../../common/branch-context';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { VaccinePackPatientService } from './vaccine-pack-patient.service';
import { VaccinePackSaleService } from './vaccine-pack-sale.service';

/**
 * Bán gói tiêm (docs/DECISIONS.md #341 lát 3b mục 5a, gói "Tiêm chủng"). Quyền RIÊNG `vaccine_pack.sell` cho MỌI route (lễ tân bán gói nhưng không có `vaccine_catalog.read`,
 * nên route `catalog` tự trả gói mẫu đang dùng + sản phẩm kèm giá). Gói theo CHI NHÁNH bán (`requireBranchId`); cảnh báo trùng đọc theo hồ sơ (dùng chung cả công ty).
 * `@RequirePermission`/`@RequireModulePack` gắn TỪNG route: guard chỉ đọc metadata của hàm — gắn ở class thì `PermissionGuard` cho qua không kiểm.
 */
@Controller('vaccine-packs')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class VaccinePackSaleController {
  constructor(
    private readonly service: VaccinePackSaleService,
    private readonly patientPacks: VaccinePackPatientService,
  ) {}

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

  // ---------- "Gói tiêm đã mua" ở hồ sơ bệnh nhân (mục 5b, mockup I) ----------

  /** Gói của người bệnh ở MỌI chi nhánh (chờ thu / đã thu / đã hoàn); tiền chi nhánh không được gán thì che. */
  @RequirePermission('vaccine_pack', 'read')
  @RequireModulePack('vaccination')
  @Get('patient/:patientId')
  async listForPatient(@Param('patientId', ParseUUIDPipe) patientId: string, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.patientPacks.listForPatient(tenantId, userId, patientId);
  }

  /** Xem trước "Đổi ngày": lý do chặn hoặc các mũi sẽ đổi. */
  @RequirePermission('vaccine_pack', 'sell')
  @RequireModulePack('vaccination')
  @Get(':id/items/:itemId/reschedule-preview')
  async previewReschedule(@Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string, @Query() query: unknown, @Req() req: Request) {
    const dto = rescheduleVaccinePackDosePreviewQuerySchema.parse(query);
    return this.patientPacks.previewReschedule(req.user!.tenantId, requireBranchId(req.user!), id, itemId, dto.plannedDate);
  }

  /** "Đổi ngày" một mũi của gói đã thu (bắt buộc lý do; mũi sau vi phạm khoảng cách tự lùi). */
  @RequirePermission('vaccine_pack', 'sell')
  @RequireModulePack('vaccination')
  @Post(':id/items/:itemId/reschedule')
  @HttpCode(200)
  async reschedule(@Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = rescheduleVaccinePackDoseRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.patientPacks.reschedule(tenantId, requireBranchId(req.user!), userId, id, itemId, dto, extractRequestMeta(req));
  }
}
