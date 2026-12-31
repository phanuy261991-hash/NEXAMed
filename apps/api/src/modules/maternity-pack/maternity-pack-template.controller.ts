import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { createMaternityPackTemplateRequestSchema, deleteMaternityPackTemplateRequestSchema, updateMaternityPackTemplateRequestSchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { extractRequestMeta } from '../../common/request-meta';
import { RequirePermission } from '../../common/require-permission.decorator';
import { MaternityPackTemplateService } from './maternity-pack-template.service';

/** Gói thai sản mẫu, dùng chung cả công ty (docs/DECISIONS.md #369). Sửa bằng quyền quản lý danh mục. */
@Controller('maternity-pack-templates')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class MaternityPackTemplateController {
  constructor(private readonly service: MaternityPackTemplateService) {}

  @Get()
  @RequirePermission('maternity_pack', 'read')
  list(@Req() req: Request) {
    return this.service.list(req.user!.tenantId);
  }

  @Post()
  @RequirePermission('reference_catalog', 'manage')
  @HttpCode(200)
  create(@Body() body: unknown, @Req() req: Request) {
    return this.service.create(req.user!.tenantId, req.user!.userId, createMaternityPackTemplateRequestSchema.parse(body), extractRequestMeta(req));
  }

  @Put(':id')
  @RequirePermission('reference_catalog', 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.update(req.user!.tenantId, req.user!.userId, id, updateMaternityPackTemplateRequestSchema.parse(body), extractRequestMeta(req));
  }

  @Delete(':id')
  @RequirePermission('reference_catalog', 'manage')
  @HttpCode(200)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown, @Req() req: Request) {
    await this.service.remove(req.user!.tenantId, req.user!.userId, id, deleteMaternityPackTemplateRequestSchema.parse(query).version, extractRequestMeta(req));
    return { ok: true };
  }
}
