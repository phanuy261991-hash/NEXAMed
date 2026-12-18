import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { administerVaccinationRequestSchema, notGivenVaccinationRequestSchema, startVaccinationSessionRequestSchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { requireBranchId } from '../../common/branch-context';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { VaccinationQueueService } from './vaccination-queue.service';

const administerQuerySchema = z.object({ warehouseId: z.string().uuid().optional() });

/**
 * Hàng đợi tiêm + Ghi mũi tiêm (docs/DECISIONS.md #341 lát 4b). Quyền `vaccination.administer`, gói Tiêm chủng phải bật. Mọi thứ theo chi nhánh đang làm việc
 * (mũi / lượt khám / kho / bàn của chi nhánh khác → 404). `@RequirePermission`/`@RequireModulePack` gắn TỪNG route.
 */
@Controller('vaccination-queue')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class VaccinationQueueController {
  constructor(private readonly service: VaccinationQueueService) {}

  private ctx(req: Request) {
    const { userId, tenantId } = req.user!;
    return { tenantId, branchId: requireBranchId(req.user!), actorId: userId, dataScope: req.dataScope! };
  }

  @Get()
  @RequirePermission('vaccination', 'administer')
  @RequireModulePack('vaccination')
  getQueue(@Req() req: Request) {
    return this.service.getQueue(this.ctx(req));
  }

  /** Phòng tiêm + bàn của chi nhánh, bàn đang trực hôm nay của mình (mockup B). */
  @Get('stations')
  @RequirePermission('vaccination', 'administer')
  @RequireModulePack('vaccination')
  getStations(@Req() req: Request) {
    return this.service.getStations(this.ctx(req));
  }

  @Post('session')
  @RequirePermission('vaccination', 'administer')
  @RequireModulePack('vaccination')
  @HttpCode(200)
  startSession(@Body() body: unknown, @Req() req: Request) {
    const dto = startVaccinationSessionRequestSchema.parse(body);
    return this.service.startSession(this.ctx(req), dto, extractRequestMeta(req));
  }

  /** "Gọi vào" / "Tiêm": nhận ca của bệnh nhân về bàn mình. */
  @Post('encounters/:encounterId/claim')
  @RequirePermission('vaccination', 'administer')
  @RequireModulePack('vaccination')
  @HttpCode(200)
  claim(@Param('encounterId', ParseUUIDPipe) encounterId: string, @Req() req: Request) {
    return this.service.claim(this.ctx(req), encounterId);
  }

  /** "Trả lại hàng đợi". */
  @Post('encounters/:encounterId/release')
  @RequirePermission('vaccination', 'administer')
  @RequireModulePack('vaccination')
  @HttpCode(200)
  release(@Param('encounterId', ParseUUIDPipe) encounterId: string, @Req() req: Request) {
    return this.service.release(this.ctx(req), encounterId);
  }

  /** Dữ liệu hộp "Ghi mũi tiêm" (mockup 2): lô FEFO của đúng sản phẩm ở kho đang chọn. */
  @Get('items/:itemId/administer')
  @RequirePermission('vaccination', 'administer')
  @RequireModulePack('vaccination')
  getAdminister(@Param('itemId', ParseUUIDPipe) itemId: string, @Query() query: unknown, @Req() req: Request) {
    const q = administerQuerySchema.parse(query);
    return this.service.getAdminister(this.ctx(req), itemId, q.warehouseId);
  }

  @Post('items/:itemId/administer')
  @RequirePermission('vaccination', 'administer')
  @RequireModulePack('vaccination')
  @HttpCode(200)
  administer(@Param('itemId', ParseUUIDPipe) itemId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = administerVaccinationRequestSchema.parse(body);
    return this.service.administer(this.ctx(req), itemId, dto, extractRequestMeta(req));
  }

  @Post('items/:itemId/not-given')
  @RequirePermission('vaccination', 'administer')
  @RequireModulePack('vaccination')
  @HttpCode(200)
  notGiven(@Param('itemId', ParseUUIDPipe) itemId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = notGivenVaccinationRequestSchema.parse(body);
    return this.service.notGiven(this.ctx(req), itemId, dto, extractRequestMeta(req));
  }
}
