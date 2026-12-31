import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { addRestrictedIcd10RequestSchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { extractRequestMeta } from '../../common/request-meta';
import { RequirePermission } from '../../common/require-permission.decorator';
import { RestrictedDiagnosisService, type DiagnosisViewer } from './restricted-diagnosis.service';

const viewerOf = (req: Request): DiagnosisViewer => ({ tenantId: req.user!.tenantId, userId: req.user!.userId, meta: extractRequestMeta(req) });

/** Danh mục "Mã bệnh hạn chế xem" (docs/DECISIONS.md #373), chung cả công ty. */
@Controller('restricted-icd10-codes')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class RestrictedDiagnosisController {
  constructor(private readonly service: RestrictedDiagnosisService) {}

  @Get()
  @RequirePermission('reference_catalog', 'read')
  list(@Req() req: Request) {
    return this.service.list(req.user!.tenantId);
  }

  @Post()
  @RequirePermission('reference_catalog', 'manage')
  add(@Body() body: unknown, @Req() req: Request) {
    return this.service.add(viewerOf(req), addRestrictedIcd10RequestSchema.parse(body).code);
  }

  @Delete(':id')
  @RequirePermission('reference_catalog', 'manage')
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    return this.service.remove(viewerOf(req), id);
  }
}
