import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import {
  attachCareEpisodeEncountersRequestSchema,
  closeCareEpisodeRequestSchema,
  createBirthEpisodeRequestSchema,
  detachCareEpisodeEncounterRequestSchema,
  openCareEpisodeRequestSchema,
  registerInfantRequestSchema,
  reopenCareEpisodeRequestSchema,
  savePregnancyRiskRequestSchema,
  updatePregnancyEpisodeRequestSchema,
} from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { requireBranchId } from '../../common/branch-context';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { CareEpisodeService } from './care-episode.service';

const actorOf = (req: Request) => ({ tenantId: req.user!.tenantId, userId: req.user!.userId, branchId: requireBranchId(req.user!), meta: extractRequestMeta(req) });

/** Hồ sơ quản lý dài hạn của bệnh nhân (gói Sản phụ khoa S0, S2, docs/DECISIONS.md #359, #361). `care_episode.read` xem, `care_episode.manage` mở, cập nhật, kết thúc, gắn, gỡ, tạo hồ sơ bé. */
@Controller('patients/:patientId')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class CareEpisodeController {
  constructor(private readonly service: CareEpisodeService) {}

  /** Tuổi thai và mức nguy cơ cho lễ tân, điều dưỡng: không có tên hồ sơ, ngày dự sinh, lý do nguy cơ, ghi chú, lượt khám. */
  @Get('care-episode-flags')
  @RequirePermission('patient', 'read', { entityIdParam: 'patientId' })
  flags(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Req() req: Request) {
    return this.service.flags(req.user!.tenantId, patientId);
  }

  @Get('care-episodes')
  @RequirePermission('care_episode', 'read', { entityIdParam: 'patientId' })
  @AuditView('patient', { paramName: 'patientId' })
  @UseInterceptors(AuditViewInterceptor)
  list(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Req() req: Request) {
    return this.service.list(actorOf(req), patientId);
  }

  @Post('care-episodes')
  @RequirePermission('care_episode', 'manage', { entityIdParam: 'patientId' })
  open(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.open(actorOf(req), patientId, openCareEpisodeRequestSchema.parse(body));
  }

  /** Người sinh nơi khác (#370): tạo hồ sơ đã sinh và gắn lượt khám sau sinh. */
  @Post('care-episodes/birth')
  @RequirePermission('care_episode', 'manage', { entityIdParam: 'patientId' })
  recordBirth(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.recordBirth(actorOf(req), patientId, createBirthEpisodeRequestSchema.parse(body));
  }

  @Post('care-episodes/:id/pregnancy')
  @RequirePermission('care_episode', 'manage', { entityIdParam: 'patientId' })
  @HttpCode(200)
  updatePregnancy(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.updatePregnancy(actorOf(req), patientId, id, updatePregnancyEpisodeRequestSchema.parse(body));
  }

  @Post('care-episodes/:id/risk')
  @RequirePermission('care_episode', 'manage', { entityIdParam: 'patientId' })
  @HttpCode(200)
  saveRisk(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.saveRisk(actorOf(req), patientId, id, savePregnancyRiskRequestSchema.parse(body));
  }

  /** Tạo hồ sơ bệnh nhân cho một bé của lần sinh. Dùng `care_episode.manage`, không đòi thêm `patient.create` (#361). */
  @Post('care-episodes/:id/infants/:infantId/patient')
  @RequirePermission('care_episode', 'manage', { entityIdParam: 'patientId' })
  registerInfant(
    @Param('patientId', new ParseUUIDPipe()) patientId: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Param('infantId', new ParseUUIDPipe()) infantId: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    return this.service.registerInfant(actorOf(req), patientId, id, infantId, registerInfantRequestSchema.parse(body));
  }

  @Post('care-episodes/:id/close')
  @RequirePermission('care_episode', 'manage', { entityIdParam: 'patientId' })
  @HttpCode(200)
  close(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.close(actorOf(req), patientId, id, closeCareEpisodeRequestSchema.parse(body));
  }

  @Post('care-episodes/:id/reopen')
  @RequirePermission('care_episode', 'manage', { entityIdParam: 'patientId' })
  @HttpCode(200)
  reopen(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.reopen(actorOf(req), patientId, id, reopenCareEpisodeRequestSchema.parse(body));
  }

  @Post('care-episodes/:id/attach')
  @RequirePermission('care_episode', 'manage', { entityIdParam: 'patientId' })
  @HttpCode(200)
  attach(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.attach(actorOf(req), patientId, id, attachCareEpisodeEncountersRequestSchema.parse(body));
  }

  @Post('care-episodes/:id/detach')
  @RequirePermission('care_episode', 'manage', { entityIdParam: 'patientId' })
  @HttpCode(200)
  detach(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.detach(actorOf(req), patientId, id, detachCareEpisodeEncounterRequestSchema.parse(body).encounterId);
  }
}
