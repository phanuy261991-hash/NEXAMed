import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { saveImmunizationProfileRequestSchema } from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { extractRequestMeta } from '../../common/request-meta';
import { RequirePermission } from '../../common/require-permission.decorator';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { ImmunizationProfileService } from './immunization-profile.service';

/** Thông tin tiêm chủng quốc gia ở hồ sơ bệnh nhân (docs/DECISIONS.md #353). Ghi: người sửa hồ sơ, hoặc người ghi mũi tiêm (điều dưỡng bổ sung ngay ở hộp Ghi mũi tiêm). */
@Controller('patients/:patientId/immunization-profile')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class ImmunizationProfileController {
  constructor(private readonly service: ImmunizationProfileService) {}

  @Get()
  @RequirePermission('patient', 'read', { entityIdParam: 'patientId' })
  @RequireModulePack('vaccination')
  @AuditView('patient', { paramName: 'patientId' })
  @UseInterceptors(AuditViewInterceptor)
  get(@Param('patientId', ParseUUIDPipe) patientId: string, @Req() req: Request) {
    return this.service.get(req.user!.tenantId, patientId);
  }

  @Put()
  @RequirePermission('patient', 'update', { entityIdParam: 'patientId', alsoAccept: [{ module: 'vaccination', action: 'record' }] })
  @RequireModulePack('vaccination')
  save(@Param('patientId', ParseUUIDPipe) patientId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = saveImmunizationProfileRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.service.save(tenantId, userId, patientId, dto, extractRequestMeta(req));
  }
}
