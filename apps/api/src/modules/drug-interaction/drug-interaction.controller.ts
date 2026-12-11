import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import {
  createDrugInteractionRequestSchema,
  disableDrugInteractionRequestSchema,
  drugInteractionVersionQuerySchema,
  updateDrugInteractionRequestSchema,
} from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { DrugInteractionService } from './drug-interaction.service';

/**
 * Danh mục "Tương tác thuốc" (docs/DECISIONS.md #338). Dữ liệu CHUNG cả công ty nên không gắn chi nhánh. `drug_interaction.read` cho bác sĩ/điều dưỡng/quản trị;
 * `drug_interaction.manage` chỉ quản trị phòng khám. Không gắn `entityIdParam`: break-glass không có ý nghĩa với danh mục không có chủ sở hữu.
 */
@Controller('drug-interactions')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class DrugInteractionController {
  constructor(private readonly drugInteractionService: DrugInteractionService) {}

  @Get()
  @RequirePermission('drug_interaction', 'read')
  async list(@Req() req: Request) {
    return this.drugInteractionService.list(req.user!.tenantId);
  }

  /** Thêm cặp của phòng khám (tầng CLINIC). */
  @Post()
  @RequirePermission('drug_interaction', 'manage')
  @HttpCode(200)
  async create(@Body() body: unknown, @Req() req: Request) {
    const dto = createDrugInteractionRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.drugInteractionService.create(tenantId, userId, dto, extractRequestMeta(req));
  }

  @Patch(':id')
  @RequirePermission('drug_interaction', 'manage')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = updateDrugInteractionRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.drugInteractionService.update(tenantId, userId, id, dto, extractRequestMeta(req));
  }

  /** Xoá MỀM cặp của phòng khám; cặp Bộ Y tế không xoá được (chỉ tạm tắt). */
  @Delete(':id')
  @RequirePermission('drug_interaction', 'manage')
  @HttpCode(200)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown, @Req() req: Request) {
    const { version } = drugInteractionVersionQuerySchema.parse(query);
    const { userId, tenantId } = req.user!;
    await this.drugInteractionService.remove(tenantId, userId, id, version, extractRequestMeta(req));
    return { ok: true };
  }

  @Post(':id/disable')
  @RequirePermission('drug_interaction', 'manage')
  @HttpCode(200)
  async disable(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = disableDrugInteractionRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.drugInteractionService.disable(tenantId, userId, id, dto, extractRequestMeta(req));
  }

  @Post(':id/enable')
  @RequirePermission('drug_interaction', 'manage')
  @HttpCode(200)
  async enable(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown, @Req() req: Request) {
    const { version } = drugInteractionVersionQuerySchema.parse(query);
    const { userId, tenantId } = req.user!;
    return this.drugInteractionService.enable(tenantId, userId, id, version, extractRequestMeta(req));
  }
}
