import { Body, Controller, Get, HttpCode, Param, Put, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { saveBirthHistoryRequestSchema } from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { requireBranchId } from '../../common/branch-context';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { PatientBirthHistoryService } from './patient-birth-history.service';

/**
 * Tiền sử sinh của bệnh nhân (gói Nhi N1, docs/DECISIONS.md #330). Quyền RIÊNG `patient_birth_history` (mặc định lễ tân + bác sĩ), tách khỏi quyền xem dữ liệu
 * lâm sàng khác; `entityIdParam: 'patientId'` để break-glass áp dụng đúng hồ sơ.
 */
@Controller('patients/:patientId/birth-history')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class PatientBirthHistoryController {
  constructor(private readonly birthHistoryService: PatientBirthHistoryService) {}

  @Get()
  @RequirePermission('patient_birth_history', 'read', { entityIdParam: 'patientId' })
  @AuditView('patient', { paramName: 'patientId' })
  @UseInterceptors(AuditViewInterceptor)
  async get(@Param('patientId') patientId: string, @Req() req: Request) {
    const { tenantId, branchId } = req.user!;
    return this.birthHistoryService.getForPatient(tenantId, patientId, branchId);
  }

  /** Tạo mới (không `version`) hoặc sửa (`version` của bản đang xem). */
  @Put()
  @RequirePermission('patient_birth_history', 'update', { entityIdParam: 'patientId' })
  @HttpCode(200)
  async save(@Param('patientId') patientId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = saveBirthHistoryRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.birthHistoryService.save(tenantId, userId, patientId, requireBranchId(req.user!), dto, extractRequestMeta(req));
  }
}
