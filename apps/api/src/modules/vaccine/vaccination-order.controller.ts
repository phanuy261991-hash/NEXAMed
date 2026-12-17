import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { cancelVaccinationOrderItemRequestSchema, saveVaccinationOrderRequestSchema, signVaccinationOrderRequestSchema, vaccinationQuickPackRequestSchema } from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { requireBranchId } from '../../common/branch-context';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { VaccinationOrderService } from './vaccination-order.service';

/**
 * Chỉ định tiêm của một lượt khám (docs/DECISIONS.md #341 lát 4a). Quyền như chỉ định cận lâm sàng (`clinical_order` read/create — bác sĩ `personal` chỉ lượt khám của
 * mình); "Tạo gói nhanh" cần thêm quyền Bán gói tiêm (service kiểm). Lượt khám chi nhánh khác → 404. `@RequirePermission`/`@RequireModulePack` gắn TỪNG route.
 */
@Controller('encounters/:encounterId/vaccination-orders')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class VaccinationOrderController {
  constructor(private readonly service: VaccinationOrderService) {}

  private ctx(req: Request) {
    const { userId, tenantId } = req.user!;
    return { tenantId, branchId: requireBranchId(req.user!), actorId: userId, dataScope: req.dataScope! };
  }

  // Chỉ định tiêm là dữ liệu lâm sàng của lượt khám → ghi audit "xem". entityId = encounterId.
  @Get()
  @RequirePermission('clinical_order', 'read', { entityIdParam: 'encounterId' })
  @RequireModulePack('vaccination')
  @AuditView('vaccination_order', { paramName: 'encounterId' })
  @UseInterceptors(AuditViewInterceptor)
  get(@Param('encounterId', ParseUUIDPipe) encounterId: string, @Req() req: Request) {
    return this.service.get(this.ctx(req), encounterId);
  }

  /** "Lưu nháp": thay toàn bộ mũi của phiếu nháp (tạo phiếu nháp mới nếu chưa có — kể cả phiếu bổ sung sau phiếu đã ký). */
  @Put('draft')
  @RequirePermission('clinical_order', 'create', { entityIdParam: 'encounterId' })
  @RequireModulePack('vaccination')
  save(@Param('encounterId', ParseUUIDPipe) encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = saveVaccinationOrderRequestSchema.parse(body);
    return this.service.save(this.ctx(req), encounterId, dto, extractRequestMeta(req));
  }

  @Post('draft/sign')
  @RequirePermission('clinical_order', 'create', { entityIdParam: 'encounterId' })
  @RequireModulePack('vaccination')
  @HttpCode(200)
  sign(@Param('encounterId', ParseUUIDPipe) encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = signVaccinationOrderRequestSchema.parse(body);
    return this.service.sign(this.ctx(req), encounterId, dto, extractRequestMeta(req));
  }

  @Post('quick-pack')
  @RequirePermission('clinical_order', 'create', { entityIdParam: 'encounterId' })
  @RequireModulePack('vaccination')
  @HttpCode(200)
  quickPack(@Param('encounterId', ParseUUIDPipe) encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = vaccinationQuickPackRequestSchema.parse(body);
    return this.service.quickPack(this.ctx(req), encounterId, dto, extractRequestMeta(req));
  }

  @Post(':orderId/items/:itemId/cancel')
  @RequirePermission('clinical_order', 'create', { entityIdParam: 'encounterId' })
  @RequireModulePack('vaccination')
  @HttpCode(200)
  cancelItem(
    @Param('encounterId', ParseUUIDPipe) encounterId: string,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = cancelVaccinationOrderItemRequestSchema.parse(body);
    return this.service.cancelItem(this.ctx(req), encounterId, orderId, itemId, dto, extractRequestMeta(req));
  }

  /** Ghi audit in phiếu chỉ định tiêm (web tự dựng bản in từ dữ liệu đã tải). */
  @Post(':orderId/print')
  @RequirePermission('clinical_order', 'read', { entityIdParam: 'encounterId' })
  @RequireModulePack('vaccination')
  @HttpCode(200)
  async print(@Param('encounterId', ParseUUIDPipe) encounterId: string, @Param('orderId', ParseUUIDPipe) orderId: string, @Req() req: Request) {
    await this.service.recordPrint(this.ctx(req), encounterId, orderId, extractRequestMeta(req));
    return { ok: true };
  }
}
