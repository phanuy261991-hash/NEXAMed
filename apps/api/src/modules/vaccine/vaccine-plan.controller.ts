import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  createVaccineEstimateRequestSchema,
  createVaccinePlanOrdersRequestSchema,
  listVaccineEstimatesQuerySchema,
  updateVaccineEstimateRequestSchema,
  vaccineAvailabilityQuerySchema,
  vaccinePlanQuerySchema,
} from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { extractRequestMeta } from '../../common/request-meta';
import { RequirePermission } from '../../common/require-permission.decorator';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { buildVaccineEstimateExcel, buildVaccinePlanExcel } from './vaccine-plan-export';
import { VaccinePlanService } from './vaccine-plan.service';

/**
 * "Kế hoạch vắc-xin" (docs/DECISIONS.md #345, gói "Tiêm chủng"). Xem = `vaccine_plan.read`, lập/sửa dự toán = `vaccine_plan.estimate`, tạo đơn = `purchase_order.create` (quyền sẵn có của Đơn đặt hàng NCC).
 * Hai route `availability/*` phục vụ cảnh báo thiếu hàng ở Bán gói tiêm và Chỉ định tiêm nên theo quyền của chính hai màn đó.
 */
@Controller('vaccine-plan')
// Decorator chạy từ dưới lên: `JwtAuthGuard` phải ở DƯỚI để có `req.user` trước khi kiểm gói.
@RequireModulePack('vaccination')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class VaccinePlanController {
  constructor(private readonly service: VaccinePlanService) {}

  private sendExcel(res: Response, buffer: Buffer, fileName: string): void {
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}.xlsx"`);
    res.send(buffer);
  }

  @Get()
  @RequirePermission('vaccine_plan', 'read')
  async plan(@Query() query: unknown, @Req() req: Request) {
    return (await this.service.getPlan(req.user!, vaccinePlanQuerySchema.parse(query))).plan;
  }

  @Get('export')
  @RequirePermission('vaccine_plan', 'read')
  async exportPlan(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const now = new Date();
    const { plan } = await this.service.getPlan(req.user!, vaccinePlanQuerySchema.parse(query), now);
    const buffer = await buildVaccinePlanExcel(plan, await this.service.exportContext(req.user!, plan.branchId, now));
    await this.service.recordExport(req.user!, 'vaccine_plan.exported', req.user!.tenantId, { from: plan.from, to: plan.to, branchId: plan.branchId }, extractRequestMeta(req));
    this.sendExcel(res, buffer, `nhu-cau-vac-xin-${plan.from}-${plan.to}`);
  }

  @Get('products/:drugId')
  @RequirePermission('vaccine_plan', 'read')
  detail(@Param('drugId', ParseUUIDPipe) drugId: string, @Query() query: unknown, @Req() req: Request) {
    return this.service.getDetail(req.user!, drugId, vaccinePlanQuerySchema.parse(query));
  }

  @Post('orders')
  @RequirePermission('purchase_order', 'create')
  @HttpCode(200)
  createOrders(@Body() body: unknown, @Req() req: Request) {
    return this.service.createOrders(req.user!, req.dataScope!, createVaccinePlanOrdersRequestSchema.parse(body), extractRequestMeta(req));
  }

  @Get('availability/pack-sale')
  @RequirePermission('vaccine_pack', 'sell')
  availabilityForSale(@Query() query: unknown, @Req() req: Request) {
    return this.service.getAvailability(req.user!, vaccineAvailabilityQuerySchema.parse(query).drugIds);
  }

  @Get('availability/order')
  @RequirePermission('clinical_order', 'create')
  availabilityForOrder(@Query() query: unknown, @Req() req: Request) {
    return this.service.getAvailability(req.user!, vaccineAvailabilityQuerySchema.parse(query).drugIds);
  }

  @Get('estimates')
  @RequirePermission('vaccine_plan', 'read')
  listEstimates(@Query() query: unknown, @Req() req: Request) {
    return this.service.listEstimates(req.user!, listVaccineEstimatesQuerySchema.parse(query));
  }

  @Post('estimates')
  @RequirePermission('vaccine_plan', 'estimate')
  @HttpCode(200)
  createEstimate(@Body() body: unknown, @Req() req: Request) {
    return this.service.createEstimate(req.user!, createVaccineEstimateRequestSchema.parse(body), extractRequestMeta(req));
  }

  @Get('estimates/:id')
  @RequirePermission('vaccine_plan', 'read')
  getEstimate(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.service.getEstimate(req.user!, id);
  }

  @Put('estimates/:id')
  @RequirePermission('vaccine_plan', 'estimate')
  updateEstimate(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.updateEstimate(req.user!, id, updateVaccineEstimateRequestSchema.parse(body), extractRequestMeta(req));
  }

  @Get('estimates/:id/export')
  @RequirePermission('vaccine_plan', 'read')
  async exportEstimate(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    const estimate = await this.service.getEstimate(req.user!, id);
    const buffer = await buildVaccineEstimateExcel(estimate, await this.service.exportContext(req.user!, estimate.branchId, new Date()));
    await this.service.recordExport(req.user!, 'vaccine_estimate.exported', id, { estimateNo: estimate.estimateNo }, extractRequestMeta(req));
    this.sendExcel(res, buffer, `du-toan-vac-xin-${estimate.from}-${estimate.to}`);
  }
}
