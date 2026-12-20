import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { vaccinationRefundPreviewQuerySchema, vaccinationRefundRequestSchema } from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { requireBranchId } from '../../common/branch-context';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { VaccinationRefundService } from './vaccination-refund.service';

/**
 * Hoàn tiền mũi tiêm lẻ "Không tiêm" ở quầy thu ngân (docs/DECISIONS.md #341 lát 4d). Cùng tiền tố `billing/invoices/:encounterId` với các route hoá đơn khác; dùng chung quyền
 * HẸP `invoice.cancel_service` với "Khách không làm dịch vụ" (chủ dự án chốt 19/12/2026). Chỉ chạy khi công ty bật gói "Tiêm chủng". `@RequirePermission`/`@RequireModulePack` gắn TỪNG route.
 */
@Controller('billing/invoices/:encounterId/vaccination-refund')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class VaccinationRefundController {
  constructor(private readonly service: VaccinationRefundService) {}

  /** Mở hộp thoại: mũi tiêm lẻ của hoá đơn + dòng nào hoàn được. Hiện tên vắc-xin của bệnh nhân nên ghi nhật ký "xem". */
  @Get()
  @RequirePermission('invoice', 'cancel_service', { entityIdParam: 'encounterId' })
  @RequireModulePack('vaccination')
  @AuditView('vaccination_order', { paramName: 'encounterId' })
  @UseInterceptors(AuditViewInterceptor)
  preview(@Param('encounterId', ParseUUIDPipe) encounterId: string, @Query() query: unknown, @Req() req: Request) {
    const { invoiceId } = vaccinationRefundPreviewQuerySchema.parse(query);
    return this.service.preview(req.user!.tenantId, requireBranchId(req.user!), encounterId, invoiceId);
  }

  @Post()
  @HttpCode(200)
  @RequirePermission('invoice', 'cancel_service', { entityIdParam: 'encounterId' })
  @RequireModulePack('vaccination')
  refund(@Param('encounterId', ParseUUIDPipe) encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = vaccinationRefundRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.service.refund(tenantId, requireBranchId(req.user!), userId, encounterId, dto, extractRequestMeta(req));
  }
}
