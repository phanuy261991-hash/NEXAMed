import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Put, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { saveObgynHistoryRequestSchema } from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { requireBranchId } from '../../common/branch-context';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { PatientObgynHistoryService } from './patient-obgyn-history.service';

const actorOf = (req: Request) => ({ tenantId: req.user!.tenantId, userId: req.user!.userId, branchId: requireBranchId(req.user!), meta: extractRequestMeta(req) });

/**
 * Tiền sử sản phụ khoa (gói Sản phụ khoa S1, docs/DECISIONS.md #360). Phần hạn chế KHÔNG dùng `PermissionGuard`: người có quyền xem tiền sử vẫn gọi được, service bỏ phần hạn chế
 * nếu người đó không được xem. Mở khẩn phần hạn chế là `POST /break-glass` với `entityType = restricted_info`, `entityId` = bệnh nhân.
 */
@Controller('patients/:patientId/obgyn-history')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class PatientObgynHistoryController {
  constructor(private readonly service: PatientObgynHistoryService) {}

  @Get()
  @RequirePermission('patient_obgyn_history', 'read', { entityIdParam: 'patientId' })
  @AuditView('patient', { paramName: 'patientId' })
  @UseInterceptors(AuditViewInterceptor)
  get(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Req() req: Request) {
    return this.service.getForPatient(actorOf(req), patientId);
  }

  @Put()
  @RequirePermission('patient_obgyn_history', 'update', { entityIdParam: 'patientId' })
  @HttpCode(200)
  save(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.save(actorOf(req), patientId, saveObgynHistoryRequestSchema.parse(body));
  }
}
