import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { amendVaccinationRecordRequestSchema, createExternalVaccinationRequestSchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { requireBranchId } from '../../common/branch-context';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { VaccinationBookService } from './vaccination-book.service';
import { VaccinationWatchService } from './vaccination-watch.service';

/**
 * Sổ tiêm ở hồ sơ bệnh nhân (docs/DECISIONS.md #341 lát 4c, mockup 1/5/M). Sổ theo BỆNH NHÂN, chung cả công ty: xem / in lại phiếu xác nhận cần `patient.read`; ghi mũi
 * tiêm nơi khác và đính chính cần `vaccination.record`. Gói Tiêm chủng phải bật. `@RequirePermission`/`@RequireModulePack` gắn TỪNG route.
 */
@Controller('vaccination-records')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class VaccinationRecordController {
  constructor(
    private readonly book: VaccinationBookService,
    private readonly watch: VaccinationWatchService,
  ) {}

  private ctx(req: Request) {
    const { userId, tenantId } = req.user!;
    return { tenantId, branchId: requireBranchId(req.user!), actorId: userId };
  }

  @Get('patient/:patientId')
  @RequirePermission('patient', 'read')
  @RequireModulePack('vaccination')
  getBook(@Param('patientId', ParseUUIDPipe) patientId: string, @Req() req: Request) {
    return this.book.getBook(this.ctx(req), patientId);
  }

  /** "Ghi mũi đã tiêm nơi khác". */
  @Post('patient/:patientId')
  @RequirePermission('vaccination', 'record')
  @RequireModulePack('vaccination')
  @HttpCode(200)
  createExternal(@Param('patientId', ParseUUIDPipe) patientId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = createExternalVaccinationRequestSchema.parse(body);
    return this.book.createExternal(this.ctx(req), patientId, dto, extractRequestMeta(req));
  }

  @Post(':recordId/amend')
  @RequirePermission('vaccination', 'record')
  @RequireModulePack('vaccination')
  @HttpCode(200)
  amend(@Param('recordId', ParseUUIDPipe) recordId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = amendVaccinationRecordRequestSchema.parse(body);
    return this.book.amend(this.ctx(req), recordId, dto, extractRequestMeta(req));
  }

  /** In lại phiếu xác nhận sau tiêm. */
  @Get(':recordId/confirmation')
  @RequirePermission('patient', 'read')
  @RequireModulePack('vaccination')
  getConfirmation(@Param('recordId', ParseUUIDPipe) recordId: string, @Req() req: Request) {
    return this.watch.getConfirmation(req.user!.tenantId, recordId);
  }
}
