import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { listVaccinationSubmissionsQuerySchema, saveVaccinationInteropAccountRequestSchema, updateVaccinationInteropSettingsRequestSchema } from '@nexamed/shared';
import { requireBranchId } from '../../common/branch-context';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { extractRequestMeta } from '../../common/request-meta';
import { RequirePermission } from '../../common/require-permission.decorator';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { VaccinationInteropService } from './vaccination-interop.service';
import { VaccinationSubmissionService } from './vaccination-submission.service';

/**
 * Liên thông tiêm chủng quốc gia (docs/DECISIONS.md #353). Cấu hình và tài khoản: `clinic_config`; danh sách mũi gửi: `vaccination.record`, chỉ mũi của chi nhánh đang làm việc.
 * `GET status` tự phục vụ: giao diện cần biết có hiện phần liên thông không.
 */
@Controller('vaccination-interop')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class VaccinationInteropController {
  constructor(
    private readonly interop: VaccinationInteropService,
    private readonly submissions: VaccinationSubmissionService,
  ) {}

  @Get('status')
  status(@Req() req: Request) {
    return this.interop.getStatus(req.user!.tenantId);
  }

  @Get('settings')
  @RequirePermission('clinic_config', 'read')
  @RequireModulePack('vaccination')
  getSettings(@Req() req: Request) {
    return this.interop.getSettings(req.user!.tenantId);
  }

  @Patch('settings')
  @RequirePermission('clinic_config', 'update')
  @RequireModulePack('vaccination')
  updateSettings(@Body() body: unknown, @Req() req: Request) {
    const dto = updateVaccinationInteropSettingsRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.interop.updateSettings(tenantId, userId, dto, extractRequestMeta(req));
  }

  @Get('accounts')
  @RequirePermission('clinic_config', 'read')
  @RequireModulePack('vaccination')
  listAccounts(@Req() req: Request) {
    return this.interop.listAccounts(req.user!.tenantId);
  }

  @Put('accounts/:branchId')
  @RequirePermission('clinic_config', 'update')
  @RequireModulePack('vaccination')
  saveAccount(@Param('branchId', ParseUUIDPipe) branchId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = saveVaccinationInteropAccountRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.interop.saveAccount(tenantId, userId, branchId, dto, extractRequestMeta(req));
  }

  @Post('accounts/:branchId/test')
  @HttpCode(200)
  @RequirePermission('clinic_config', 'update')
  @RequireModulePack('vaccination')
  testConnection(@Param('branchId', ParseUUIDPipe) branchId: string, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.interop.testConnection(tenantId, userId, branchId, extractRequestMeta(req));
  }

  @Get('submissions')
  @RequirePermission('vaccination', 'record')
  @RequireModulePack('vaccination')
  list(@Query() query: unknown, @Req() req: Request) {
    const dto = listVaccinationSubmissionsQuerySchema.parse(query);
    return this.submissions.list(req.user!.tenantId, requireBranchId(req.user!), dto);
  }

  /** "Gửi ngay" (đang chờ) và "Gửi lại" (bị từ chối). */
  @Post('submissions/:id/send')
  @HttpCode(200)
  @RequirePermission('vaccination', 'record')
  @RequireModulePack('vaccination')
  send(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.submissions.sendNow(tenantId, requireBranchId(req.user!), userId, id, extractRequestMeta(req));
  }
}
