import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import { amendGynecologicalExamRequestSchema, saveGynecologicalExamRequestSchema } from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { requireBranchId } from '../../common/branch-context';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { GynecologicalExamService } from './gynecological-exam.service';

const actorOf = (req: Request) => ({ tenantId: req.user!.tenantId, branchId: requireBranchId(req.user!), userId: req.user!.userId, dataScope: req.dataScope!, meta: extractRequestMeta(req) });

/** Phiếu khám phụ khoa của lượt khám (gói Sản phụ khoa S1, docs/DECISIONS.md #360): `PUT` lúc đang khám, `POST amend` sau khi đã hoàn tất. */
@Controller('encounters/:id/gynecological-exam')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class GynecologicalExamController {
  constructor(private readonly service: GynecologicalExamService) {}

  @Get()
  @RequirePermission('gynecological_exam', 'read', { entityIdParam: 'id' })
  @AuditView('encounter', { paramName: 'id' })
  @UseInterceptors(AuditViewInterceptor)
  get(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: Request) {
    return this.service.get(actorOf(req), id);
  }

  @Put()
  @RequirePermission('gynecological_exam', 'update', { entityIdParam: 'id' })
  @HttpCode(200)
  save(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.save(actorOf(req), id, saveGynecologicalExamRequestSchema.parse(body));
  }

  @Post('amend')
  @RequirePermission('gynecological_exam', 'update', { entityIdParam: 'id' })
  @HttpCode(200)
  amend(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.amend(actorOf(req), id, amendGynecologicalExamRequestSchema.parse(body));
  }
}
