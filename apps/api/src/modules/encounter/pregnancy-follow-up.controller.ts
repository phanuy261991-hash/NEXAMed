import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { createPregnancyContactRequestSchema, listPregnancyFollowUpsQuerySchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { PregnancyFollowUpService } from './pregnancy-follow-up.service';

const viewerOf = (req: Request) => ({ tenantId: req.user!.tenantId, userId: req.user!.userId, branchId: req.user!.branchId });

/** Trang "Theo dõi thai kỳ" và nhật ký cuộc gọi (gói Sản phụ khoa S3, docs/DECISIONS.md #362). */
@Controller('pregnancy-follow-ups')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class PregnancyFollowUpController {
  constructor(private readonly service: PregnancyFollowUpService) {}

  @Get()
  @RequirePermission('pregnancy_follow_up', 'read')
  list(@Query() query: unknown, @Req() req: Request) {
    return this.service.list(viewerOf(req), listPregnancyFollowUpsQuerySchema.parse(query));
  }

  @Get(':id/contacts')
  @RequirePermission('pregnancy_follow_up', 'read')
  listContacts(@Param('id', new ParseUUIDPipe()) id: string, @Req() req: Request) {
    return this.service.listContacts(viewerOf(req), id);
  }

  @Post(':id/contacts')
  @RequirePermission('pregnancy_follow_up', 'contact')
  addContact(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.addContact({ ...viewerOf(req), meta: extractRequestMeta(req) }, id, createPregnancyContactRequestSchema.parse(body));
  }
}
