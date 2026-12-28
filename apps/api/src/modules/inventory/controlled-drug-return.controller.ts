import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  createControlledDrugReturnRequestSchema,
  destroyControlledDrugReturnRequestSchema,
  listControlledDrugReturnsQuerySchema,
  listReturnablePrescriptionsQuerySchema,
} from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { requireBranchId } from '../../common/branch-context';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { extractRequestMeta } from '../../common/request-meta';
import { RequirePermission } from '../../common/require-permission.decorator';
import { buildControlledDrugReturnExcel } from './controlled-drug-return-export';
import { ControlledDrugReturnService, type ReturnActor } from './controlled-drug-return.service';

const actorOf = (req: Request): ReturnActor => ({ tenantId: req.user!.tenantId, branchId: requireBranchId(req.user!), userId: req.user!.userId });

/** "Thuốc nhận lại" (Thông tư 26/2025, docs/DECISIONS.md #356), theo chi nhánh đang làm việc. Route tĩnh đặt TRƯỚC `:id`. */
@Controller('inventory/controlled-returns')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class ControlledDrugReturnController {
  constructor(private readonly service: ControlledDrugReturnService) {}

  @Get()
  @RequirePermission('controlled_drug_return', 'read')
  list(@Query() query: unknown, @Req() req: Request) {
    return this.service.list(actorOf(req), listControlledDrugReturnsQuerySchema.parse(query));
  }

  @Get('export')
  @RequirePermission('controlled_drug_return', 'read')
  async exportList(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const { items, from, to, context } = await this.service.listForExport(actorOf(req), listControlledDrugReturnsQuerySchema.parse(query), extractRequestMeta(req));
    const buffer = await buildControlledDrugReturnExcel(items, from, to, context);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="thuoc-nhan-lai-${from}-${to}.xlsx"`);
    res.send(buffer);
  }

  @Get('prescriptions')
  @RequirePermission('controlled_drug_return', 'create')
  listPrescriptions(@Query() query: unknown, @Req() req: Request) {
    return this.service.listReturnablePrescriptions(actorOf(req), listReturnablePrescriptionsQuerySchema.parse(query));
  }

  @Get('prescriptions/:prescriptionId')
  @RequirePermission('controlled_drug_return', 'create')
  getPrescription(@Param('prescriptionId', ParseUUIDPipe) prescriptionId: string, @Req() req: Request) {
    return this.service.getReturnablePrescription(actorOf(req), prescriptionId);
  }

  /** Có họ tên và số giấy tờ của người nộp lại nên ghi vết xem. */
  @Get(':id')
  @RequirePermission('controlled_drug_return', 'read')
  @AuditView('controlled_drug_return')
  @UseInterceptors(AuditViewInterceptor)
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.service.getById(actorOf(req), id);
  }

  @Post()
  @RequirePermission('controlled_drug_return', 'create')
  @HttpCode(200)
  create(@Body() body: unknown, @Req() req: Request) {
    return this.service.create(actorOf(req), createControlledDrugReturnRequestSchema.parse(body), extractRequestMeta(req));
  }

  @Post(':id/destroy')
  @RequirePermission('controlled_drug_return', 'destroy')
  @HttpCode(200)
  destroy(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.destroy(actorOf(req), id, destroyControlledDrugReturnRequestSchema.parse(body), extractRequestMeta(req));
  }
}
