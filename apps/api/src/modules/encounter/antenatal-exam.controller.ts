import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { amendAntenatalExamRequestSchema, saveAntenatalExamRequestSchema } from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { requireBranchId } from '../../common/branch-context';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { AntenatalExamService } from './antenatal-exam.service';

const actorOf = (req: Request) => ({ tenantId: req.user!.tenantId, branchId: requireBranchId(req.user!), userId: req.user!.userId, dataScope: req.dataScope!, meta: extractRequestMeta(req) });

/** Phiếu khám thai của lượt khám (gói Sản phụ khoa S3, docs/DECISIONS.md #362): `PUT` lúc đang khám, `POST amend` sau khi đã hoàn tất. */
@Controller()
@UseGuards(JwtAuthGuard, PermissionGuard)
export class AntenatalExamController {
  constructor(private readonly service: AntenatalExamService) {}

  @Get('encounters/:id/antenatal-exam')
  @RequirePermission('antenatal_exam', 'read', { entityIdParam: 'id' })
  @AuditView('encounter', { paramName: 'id' })
  @UseInterceptors(AuditViewInterceptor)
  get(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: Request) {
    return this.service.get(actorOf(req), id);
  }

  @Put('encounters/:id/antenatal-exam')
  @RequirePermission('antenatal_exam', 'update', { entityIdParam: 'id' })
  @HttpCode(200)
  save(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.save(actorOf(req), id, saveAntenatalExamRequestSchema.parse(body));
  }

  @Post('encounters/:id/antenatal-exam/amend')
  @RequirePermission('antenatal_exam', 'update', { entityIdParam: 'id' })
  @HttpCode(200)
  amend(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.amend(actorOf(req), id, amendAntenatalExamRequestSchema.parse(body));
  }

  /** Diễn biến thai kỳ: các lần khám của một hồ sơ, kể cả ở chi nhánh khác khi lượt đã hoàn tất. */
  @Get('patients/:patientId/care-episodes/:id/antenatal-visits')
  @RequirePermission('antenatal_exam', 'read', { entityIdParam: 'patientId' })
  @AuditView('patient', { paramName: 'patientId' })
  @UseInterceptors(AuditViewInterceptor)
  listVisits(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Param('id', new ParseUUIDPipe()) id: string, @Req() req: Request) {
    return this.service.listVisits(actorOf(req), patientId, id);
  }
}
