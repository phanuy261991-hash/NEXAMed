import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { completeVaccinationObservationRequestSchema, getVaccinationWatchQuerySchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { requireBranchId } from '../../common/branch-context';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { VaccinationWatchService } from './vaccination-watch.service';

/**
 * Theo dõi sau tiêm (docs/DECISIONS.md #341 lát 4c, mockup D). Quyền `vaccination.administer`, gói Tiêm chủng phải bật, theo chi nhánh đang làm việc (mũi / phòng của chi
 * nhánh khác → 404). `roomId` bỏ trống = phòng đang trực (chưa trực thì tất cả), `ALL` = tất cả phòng tiêm. `@RequirePermission`/`@RequireModulePack` gắn TỪNG route.
 */
@Controller('vaccination-watch')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class VaccinationWatchController {
  constructor(private readonly service: VaccinationWatchService) {}

  private ctx(req: Request) {
    const { userId, tenantId } = req.user!;
    return { tenantId, branchId: requireBranchId(req.user!), actorId: userId };
  }

  @Get()
  @RequirePermission('vaccination', 'administer')
  @RequireModulePack('vaccination')
  getWatch(@Query() query: unknown, @Req() req: Request) {
    const q = getVaccinationWatchQuerySchema.parse(query);
    return this.service.getWatch(this.ctx(req), q.roomId);
  }

  /** "Hoàn thành tiêm": ghi kết quả theo dõi + cấp số phiếu xác nhận; trả danh sách mới và dữ liệu phiếu để in ngay. */
  @Post('records/:recordId/complete')
  @RequirePermission('vaccination', 'administer')
  @RequireModulePack('vaccination')
  @HttpCode(200)
  complete(@Param('recordId', ParseUUIDPipe) recordId: string, @Body() body: unknown, @Query() query: unknown, @Req() req: Request) {
    const dto = completeVaccinationObservationRequestSchema.parse(body);
    const q = getVaccinationWatchQuerySchema.parse(query);
    return this.service.complete(this.ctx(req), recordId, dto, q.roomId, extractRequestMeta(req));
  }
}
