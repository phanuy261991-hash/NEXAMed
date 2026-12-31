import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  cancelMaternityPackChangeRequestSchema,
  cancelMaternityPackRequestSchema,
  createMaternityPackRequestSchema,
  listMaternityPacksQuerySchema,
  maternityPackChangePreviewRequestSchema,
  maternityPackChangeRequestSchema,
  openMaternityEpisodeRequestSchema,
  patientMaternityPackQuerySchema,
  refundMaternityPackRequestSchema,
  releaseMaternityUsageRequestSchema,
  updateMaternityPackRequestSchema,
} from '@nexamed/shared';
import { requireBranchId } from '../../common/branch-context';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { extractRequestMeta } from '../../common/request-meta';
import { RequirePermission } from '../../common/require-permission.decorator';
import { MaternityPackChangeService } from './maternity-pack-change.service';
import { MaternityPackExportService } from './maternity-pack-export.service';
import { MaternityPackRefundService } from './maternity-pack-refund.service';
import { MaternityPackSaleService, type MaternityActor } from './maternity-pack-sale.service';
import { MaternityPackUsageService } from './maternity-pack-usage.service';

const EXCEL_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const actorOf = (req: Request): MaternityActor => ({ tenantId: req.user!.tenantId, branchId: requireBranchId(req.user!), userId: req.user!.userId, meta: extractRequestMeta(req) });

/** Gói thai sản đã bán (docs/DECISIONS.md #369). Xem: `maternity_pack.read`; bán, đổi, chuyển thu lẻ: `maternity_pack.sell`; huỷ gói đã thu: `invoice.refund`. */
@Controller('maternity-packs')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class MaternityPackController {
  constructor(
    private readonly sales: MaternityPackSaleService,
    private readonly changes: MaternityPackChangeService,
    private readonly refunds: MaternityPackRefundService,
    private readonly usages: MaternityPackUsageService,
    private readonly exports: MaternityPackExportService,
  ) {}

  @Get()
  @RequirePermission('maternity_pack', 'read')
  list(@Query() query: unknown, @Req() req: Request) {
    return this.sales.list(actorOf(req), listMaternityPacksQuerySchema.parse(query));
  }

  @Get('export')
  @RequirePermission('maternity_pack', 'read')
  async export(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const filter = listMaternityPacksQuerySchema.parse(query);
    const buffer = await this.exports.export(actorOf(req), filter);
    res.setHeader('Content-Type', EXCEL_CONTENT_TYPE);
    res.setHeader('Content-Disposition', `attachment; filename="goi-thai-san-${filter.tab.toLowerCase()}.xlsx"`);
    res.send(buffer);
  }

  @Get('context/:patientId')
  @RequirePermission('maternity_pack', 'sell')
  context(@Param('patientId', ParseUUIDPipe) patientId: string, @Req() req: Request) {
    return this.sales.context(actorOf(req), patientId);
  }

  @Post('context/:patientId/episode')
  @RequirePermission('maternity_pack', 'sell')
  @HttpCode(200)
  openEpisode(@Param('patientId', ParseUUIDPipe) patientId: string, @Body() body: unknown, @Req() req: Request) {
    return this.sales.openEpisode(actorOf(req), patientId, openMaternityEpisodeRequestSchema.parse(body));
  }

  @Get('patient/:patientId')
  @RequirePermission('maternity_pack', 'read')
  forPatient(@Param('patientId', ParseUUIDPipe) patientId: string, @Query() query: unknown, @Req() req: Request) {
    return this.sales.forPatient(actorOf(req), patientId, patientMaternityPackQuerySchema.parse(query).encounterId);
  }

  @Post('usages/:usageId/charge')
  @RequirePermission('maternity_pack', 'sell')
  @HttpCode(200)
  charge(@Param('usageId', ParseUUIDPipe) usageId: string, @Body() body: unknown, @Req() req: Request) {
    return this.usages.charge(actorOf(req), usageId, releaseMaternityUsageRequestSchema.parse(body));
  }

  @Post('usages/:usageId/release')
  @RequirePermission('maternity_pack', 'sell')
  @HttpCode(200)
  release(@Param('usageId', ParseUUIDPipe) usageId: string, @Body() body: unknown, @Req() req: Request) {
    return this.usages.returnUsage(actorOf(req), usageId, releaseMaternityUsageRequestSchema.parse(body));
  }

  @Post()
  @RequirePermission('maternity_pack', 'sell')
  @HttpCode(200)
  create(@Body() body: unknown, @Req() req: Request) {
    return this.sales.create(actorOf(req), createMaternityPackRequestSchema.parse(body));
  }

  @Get(':id')
  @RequirePermission('maternity_pack', 'read')
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.sales.get(actorOf(req), id);
  }

  @Put(':id')
  @RequirePermission('maternity_pack', 'sell')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.sales.update(actorOf(req), id, updateMaternityPackRequestSchema.parse(body));
  }

  @Post(':id/cancel')
  @RequirePermission('maternity_pack', 'sell')
  @HttpCode(200)
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.sales.cancel(actorOf(req), id, cancelMaternityPackRequestSchema.parse(body));
  }

  @Post(':id/change-preview')
  @RequirePermission('maternity_pack', 'sell')
  @HttpCode(200)
  previewChange(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.changes.preview(actorOf(req), id, maternityPackChangePreviewRequestSchema.parse(body));
  }

  @Post(':id/changes')
  @RequirePermission('maternity_pack', 'sell')
  @HttpCode(200)
  change(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.changes.change(actorOf(req), id, maternityPackChangeRequestSchema.parse(body));
  }

  @Post(':id/changes/cancel')
  @RequirePermission('maternity_pack', 'sell')
  @HttpCode(200)
  cancelChange(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.changes.cancel(actorOf(req), id, cancelMaternityPackChangeRequestSchema.parse(body));
  }

  @Get(':id/refund-preview')
  @RequirePermission('invoice', 'refund')
  previewRefund(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.refunds.preview(actorOf(req), id);
  }

  @Post(':id/refund')
  @RequirePermission('invoice', 'refund')
  @HttpCode(200)
  refund(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.refunds.refund(actorOf(req), id, refundMaternityPackRequestSchema.parse(body));
  }
}
