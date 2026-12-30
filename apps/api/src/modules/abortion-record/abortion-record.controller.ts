import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import {
  amendAbortionRecordRequestSchema,
  cancelAbortionRecordRequestSchema,
  createAbortionContactRequestSchema,
  listAbortionFollowUpsQuerySchema,
  saveAbortionRecordRequestSchema,
  saveAbortionSupportRequestSchema,
  signAbortionRecordRequestSchema,
} from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { requireBranchId } from '../../common/branch-context';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { AbortionRecordService } from './abortion-record.service';

const actorOf = (req: Request) => ({ tenantId: req.user!.tenantId, branchId: requireBranchId(req.user!), userId: req.user!.userId, meta: extractRequestMeta(req) });

/** Hồ sơ phá thai (gói Sản phụ khoa S6, docs/DECISIONS.md #367). Quyền ở đây chỉ là cửa ngoài; ai thấy được gì do service quyết định theo thông tin hạn chế. */
@Controller()
@UseGuards(JwtAuthGuard, PermissionGuard)
export class AbortionRecordController {
  constructor(private readonly service: AbortionRecordService) {}

  @Get('encounters/:id/abortion-record')
  @RequirePermission('patient_obgyn_history', 'read')
  @AuditView('encounter', { paramName: 'id' })
  @UseInterceptors(AuditViewInterceptor)
  get(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: Request) {
    return this.service.getForEncounter(actorOf(req), id);
  }

  @Put('encounters/:id/abortion-record')
  @RequirePermission('abortion_record', 'update')
  save(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.save(actorOf(req), id, saveAbortionRecordRequestSchema.parse(body));
  }

  @Put('encounters/:id/abortion-record/support')
  @RequirePermission('abortion_record', 'support')
  saveSupport(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.saveSupport(actorOf(req), id, saveAbortionSupportRequestSchema.parse(body));
  }

  @Post('encounters/:id/abortion-record/sign')
  @RequirePermission('abortion_record', 'update')
  @HttpCode(200)
  sign(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.signOff(actorOf(req), id, signAbortionRecordRequestSchema.parse(body));
  }

  @Post('encounters/:id/abortion-record/amend')
  @RequirePermission('abortion_record', 'update')
  @HttpCode(200)
  amend(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.amend(actorOf(req), id, amendAbortionRecordRequestSchema.parse(body));
  }

  @Post('encounters/:id/abortion-record/cancel')
  @RequirePermission('abortion_record', 'update')
  @HttpCode(200)
  cancel(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.cancel(actorOf(req), id, cancelAbortionRecordRequestSchema.parse(body));
  }

  @Get('patients/:patientId/abortion-records')
  @RequirePermission('patient_obgyn_history', 'read')
  listForPatient(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Req() req: Request) {
    return this.service.listForPatient(actorOf(req), patientId);
  }

  @Get('abortion-follow-ups')
  @RequirePermission('pregnancy_follow_up', 'read')
  listFollowUps(@Query() query: unknown, @Req() req: Request) {
    return this.service.listFollowUps(actorOf(req), listAbortionFollowUpsQuerySchema.parse(query));
  }

  @Get('abortion-follow-ups/:id/contacts')
  @RequirePermission('pregnancy_follow_up', 'read')
  listContacts(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: Request) {
    return this.service.listContacts(actorOf(req), id);
  }

  @Post('abortion-follow-ups/:id/contacts')
  @RequirePermission('pregnancy_follow_up', 'contact')
  addContact(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.addContact(actorOf(req), id, createAbortionContactRequestSchema.parse(body));
  }
}
