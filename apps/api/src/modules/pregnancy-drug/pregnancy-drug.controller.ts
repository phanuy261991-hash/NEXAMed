import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { approvePregnancyDrugRulesRequestSchema, createPregnancyDrugRuleRequestSchema, pregnancyDrugVersionQuerySchema, updatePregnancyDrugRuleRequestSchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { requireBranchId } from '../../common/branch-context';
import { PregnancyDrugService } from './pregnancy-drug.service';

/** Danh mục "Thuốc cho thai phụ" (docs/DECISIONS.md #364), dùng chung quyền với Tương tác thuốc: xem `drug_interaction.read`, ghi và duyệt `drug_interaction.manage`. */
@Controller('pregnancy-drug-rules')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class PregnancyDrugController {
  constructor(private readonly service: PregnancyDrugService) {}

  @Get()
  @RequirePermission('drug_interaction', 'read')
  list(@Req() req: Request) {
    return this.service.list(req.user!.tenantId);
  }

  @Get('reviewers')
  @RequirePermission('drug_interaction', 'manage')
  reviewers(@Req() req: Request) {
    return this.service.reviewers(req.user!.tenantId, requireBranchId(req.user!));
  }

  @Post('approve')
  @RequirePermission('drug_interaction', 'manage')
  @HttpCode(200)
  approve(@Body() body: unknown, @Req() req: Request) {
    const dto = approvePregnancyDrugRulesRequestSchema.parse(body);
    return this.service.approve(req.user!.tenantId, requireBranchId(req.user!), req.user!.userId, dto, extractRequestMeta(req));
  }

  @Post()
  @RequirePermission('drug_interaction', 'manage')
  @HttpCode(200)
  create(@Body() body: unknown, @Req() req: Request) {
    const dto = createPregnancyDrugRuleRequestSchema.parse(body);
    return this.service.create(req.user!.tenantId, req.user!.userId, dto, extractRequestMeta(req));
  }

  @Patch(':id')
  @RequirePermission('drug_interaction', 'manage')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = updatePregnancyDrugRuleRequestSchema.parse(body);
    return this.service.update(req.user!.tenantId, req.user!.userId, id, dto, extractRequestMeta(req));
  }

  @Delete(':id')
  @RequirePermission('drug_interaction', 'manage')
  @HttpCode(200)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown, @Req() req: Request) {
    const { version } = pregnancyDrugVersionQuerySchema.parse(query);
    await this.service.remove(req.user!.tenantId, req.user!.userId, id, version, extractRequestMeta(req));
    return { ok: true };
  }
}
