import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { rescheduleVaccineAppointmentRequestSchema, rescheduleVaccinePackDosePreviewQuerySchema, vaccineAppointmentDosesQuerySchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { requireBranchId } from '../../common/branch-context';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { VaccinePackAppointmentService } from './vaccine-pack-appointment.service';
import { VaccinePackPatientService } from './vaccine-pack-patient.service';

/**
 * Lịch hẹn Tiêm chủng cả ngày (docs/DECISIONS.md #341 lát lịch hẹn, mockup T1–T4): mũi của lịch trong ngày (màn Lịch hẹn, quyền `appointment.read`) và "Dời lịch tiêm"
 * (= đổi ngày mọi mũi của lịch, quyền `vaccine_pack.sell`). Lịch theo CHI NHÁNH (`requireBranchId`; lịch của chi nhánh khác → 404).
 */
@Controller('vaccine-pack-appointments')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class VaccinePackAppointmentController {
  constructor(
    private readonly appointments: VaccinePackAppointmentService,
    private readonly patientPacks: VaccinePackPatientService,
  ) {}

  @RequirePermission('appointment', 'read')
  @RequireModulePack('vaccination')
  @Get()
  async listDoses(@Query() query: unknown, @Req() req: Request) {
    const dto = vaccineAppointmentDosesQuerySchema.parse(query);
    return this.appointments.listDoses(req.user!.tenantId, requireBranchId(req.user!), dto.date);
  }

  @RequirePermission('vaccine_pack', 'sell')
  @RequireModulePack('vaccination')
  @Get(':appointmentId/reschedule-preview')
  async previewReschedule(@Param('appointmentId', ParseUUIDPipe) appointmentId: string, @Query() query: unknown, @Req() req: Request) {
    const dto = rescheduleVaccinePackDosePreviewQuerySchema.parse(query);
    return this.patientPacks.previewAppointmentReschedule(req.user!.tenantId, requireBranchId(req.user!), appointmentId, dto.plannedDate);
  }

  @RequirePermission('vaccine_pack', 'sell')
  @RequireModulePack('vaccination')
  @Post(':appointmentId/reschedule')
  @HttpCode(200)
  async reschedule(@Param('appointmentId', ParseUUIDPipe) appointmentId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = rescheduleVaccineAppointmentRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.patientPacks.rescheduleAppointment(tenantId, requireBranchId(req.user!), userId, appointmentId, dto, extractRequestMeta(req));
  }
}
