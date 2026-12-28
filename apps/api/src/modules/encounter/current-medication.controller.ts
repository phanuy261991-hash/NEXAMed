import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { createExternalMedicationRequestSchema, stopExternalMedicationRequestSchema } from '@nexamed/shared';
import { z } from 'zod';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { CurrentMedicationService } from './current-medication.service';

const optionsQuerySchema = z.object({ q: z.string().trim().max(100).default('') });

/**
 * Thuốc bệnh nhân đang dùng (docs/DECISIONS.md #338). Quyền RIÊNG `patient_external_medication` (xem / quản lý), `entityIdParam: 'patientId'` để break-glass áp dụng đúng hồ sơ.
 * Dữ liệu đi theo bệnh nhân: không lọc chi nhánh (đơn đã ký ở chi nhánh khác vẫn hiện — chỉ tên thuốc/ngày, không có tiền).
 */
@Controller('patients/:patientId')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class CurrentMedicationController {
  constructor(private readonly service: CurrentMedicationService) {}

  @Get('current-medications')
  @RequirePermission('patient_external_medication', 'read', { entityIdParam: 'patientId' })
  @AuditView('patient', { paramName: 'patientId' })
  @UseInterceptors(AuditViewInterceptor)
  async list(@Param('patientId', ParseUUIDPipe) patientId: string, @Req() req: Request) {
    const { tenantId, userId } = req.user!;
    return this.service.list(tenantId, userId, patientId);
  }

  @Get('external-medications/options')
  @RequirePermission('patient_external_medication', 'manage', { entityIdParam: 'patientId' })
  async options(@Param('patientId', ParseUUIDPipe) patientId: string, @Query() query: unknown, @Req() req: Request) {
    const { q } = optionsQuerySchema.parse(query);
    return this.service.options(req.user!.tenantId, patientId, q);
  }

  @Post('external-medications')
  @RequirePermission('patient_external_medication', 'manage', { entityIdParam: 'patientId' })
  async create(@Param('patientId', ParseUUIDPipe) patientId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = createExternalMedicationRequestSchema.parse(body);
    const { tenantId, userId } = req.user!;
    return this.service.create(tenantId, userId, patientId, dto, extractRequestMeta(req));
  }

  @Post('external-medications/:id/stop')
  @HttpCode(200)
  @RequirePermission('patient_external_medication', 'manage', { entityIdParam: 'patientId' })
  async stop(@Param('patientId', ParseUUIDPipe) patientId: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = stopExternalMedicationRequestSchema.parse(body);
    const { tenantId, userId } = req.user!;
    await this.service.stop(tenantId, userId, patientId, id, dto, extractRequestMeta(req));
    return { id };
  }
}
