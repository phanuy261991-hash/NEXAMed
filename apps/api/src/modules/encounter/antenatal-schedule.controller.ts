import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { markAntenatalMilestoneRequestSchema, saveAntenatalScheduleRequestSchema } from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { AntenatalScheduleService } from './antenatal-schedule.service';

const actorOf = (req: Request) => ({ tenantId: req.user!.tenantId, userId: req.user!.userId, meta: extractRequestMeta(req) });

/** Danh mục mốc khám thai và mốc của từng thai kỳ (gói Sản phụ khoa S3, docs/DECISIONS.md #362). Dữ liệu chung cả công ty nên không lọc chi nhánh. */
@Controller()
@UseGuards(JwtAuthGuard, PermissionGuard)
export class AntenatalScheduleController {
  constructor(private readonly service: AntenatalScheduleService) {}

  @Get('antenatal-schedule')
  @RequirePermission('antenatal_exam', 'read')
  getSchedule(@Req() req: Request) {
    return this.service.getSchedule(req.user!.tenantId);
  }

  @Put('antenatal-schedule')
  @RequirePermission('reference_catalog', 'manage')
  saveSchedule(@Body() body: unknown, @Req() req: Request) {
    return this.service.saveSchedule(actorOf(req), saveAntenatalScheduleRequestSchema.parse(body));
  }

  @Get('patients/:patientId/care-episodes/:id/milestones')
  @RequirePermission('antenatal_exam', 'read', { entityIdParam: 'patientId' })
  @AuditView('patient', { paramName: 'patientId' })
  @UseInterceptors(AuditViewInterceptor)
  listMilestones(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Param('id', new ParseUUIDPipe()) id: string, @Req() req: Request) {
    return this.service.listMilestones(actorOf(req), patientId, id);
  }

  @Put('patients/:patientId/care-episodes/:id/milestones/:key')
  @RequirePermission('antenatal_exam', 'update', { entityIdParam: 'patientId' })
  mark(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Param('id', new ParseUUIDPipe()) id: string, @Param('key') key: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.mark(actorOf(req), patientId, id, key, markAntenatalMilestoneRequestSchema.parse(body));
  }
}
