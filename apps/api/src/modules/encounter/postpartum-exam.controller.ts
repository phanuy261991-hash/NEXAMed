import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { amendPostpartumExamRequestSchema, createPostpartumContactRequestSchema, listPostpartumFollowUpsQuerySchema, savePostpartumExamRequestSchema, savePostpartumScreeningRequestSchema } from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { requireBranchId } from '../../common/branch-context';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { PostpartumExamService } from './postpartum-exam.service';
import { PostpartumFollowUpService } from './postpartum-follow-up.service';

const actorOf = (req: Request) => ({ tenantId: req.user!.tenantId, branchId: requireBranchId(req.user!), userId: req.user!.userId, dataScope: req.dataScope!, meta: extractRequestMeta(req) });

/** Khám sau sinh (gói Sản phụ khoa S9, docs/DECISIONS.md #370): phiếu, sàng lọc trầm cảm và tab "Sau sinh" của trang Theo dõi thai kỳ. */
@Controller()
@UseGuards(JwtAuthGuard, PermissionGuard)
export class PostpartumExamController {
  constructor(
    private readonly service: PostpartumExamService,
    private readonly followUps: PostpartumFollowUpService,
  ) {}

  @Get('encounters/:id/postpartum-exam')
  @RequirePermission('antenatal_exam', 'read', { entityIdParam: 'id' })
  @AuditView('encounter', { paramName: 'id' })
  @UseInterceptors(AuditViewInterceptor)
  get(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: Request) {
    return this.service.get(actorOf(req), id);
  }

  @Put('encounters/:id/postpartum-exam')
  @RequirePermission('antenatal_exam', 'update', { entityIdParam: 'id' })
  @HttpCode(200)
  save(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.save(actorOf(req), id, savePostpartumExamRequestSchema.parse(body));
  }

  @Post('encounters/:id/postpartum-exam/amend')
  @RequirePermission('antenatal_exam', 'update', { entityIdParam: 'id' })
  @HttpCode(200)
  amend(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.amend(actorOf(req), id, amendPostpartumExamRequestSchema.parse(body));
  }

  @Put('encounters/:id/postpartum-screening')
  @RequirePermission('postpartum_screening', 'record', { entityIdParam: 'id' })
  @HttpCode(200)
  saveScreening(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.saveScreening(actorOf(req), id, savePostpartumScreeningRequestSchema.parse(body));
  }

  @Get('patients/:patientId/care-episodes/:id/postpartum-visits')
  @RequirePermission('antenatal_exam', 'read', { entityIdParam: 'patientId' })
  @AuditView('patient', { paramName: 'patientId' })
  @UseInterceptors(AuditViewInterceptor)
  listVisits(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Param('id', new ParseUUIDPipe()) id: string, @Req() req: Request) {
    return this.service.listVisits(actorOf(req), patientId, id);
  }

  @Get('postpartum-follow-ups')
  @RequirePermission('pregnancy_follow_up', 'read')
  listFollowUps(@Query() query: unknown, @Req() req: Request) {
    return this.followUps.list(actorOf(req), listPostpartumFollowUpsQuerySchema.parse(query));
  }

  @Get('postpartum-follow-ups/:id/contacts')
  @RequirePermission('pregnancy_follow_up', 'read')
  listContacts(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: Request) {
    return this.followUps.listContacts(actorOf(req), id);
  }

  @Post('postpartum-follow-ups/:id/contacts')
  @RequirePermission('pregnancy_follow_up', 'contact')
  addContact(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.followUps.addContact(actorOf(req), id, createPostpartumContactRequestSchema.parse(body));
  }
}
