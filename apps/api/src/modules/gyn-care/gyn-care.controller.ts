import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request } from 'express';
import {
  amendProcedureRequestSchema,
  confirmScreeningStepRequestSchema,
  createInjectionRequestSchema,
  gynCareQuerySchema,
  gynSupplyOptionsQuerySchema,
  procedureObservationInputSchema,
  saveContraceptiveTypeRequestSchema,
  saveExternalContraceptiveRequestSchema,
  saveExternalScreeningRequestSchema,
  saveProcedureRequestSchema,
  stopContraceptiveRequestSchema,
  voidGynCareEntryRequestSchema,
} from '@nexamed/shared';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { gynActorOf } from './gyn-care-actor';
import { GynCareService } from './gyn-care.service';
import { ProcedureRecordService } from './procedure-record.service';

const Id = (name = 'id') => Param(name, new ParseUUIDPipe());

/** Tầm soát cổ tử cung, tránh thai, phiếu thủ thuật (gói Sản phụ khoa S7, docs/DECISIONS.md #368). */
@Controller()
@UseGuards(JwtAuthGuard, PermissionGuard)
export class GynCareController {
  constructor(
    private readonly service: GynCareService,
    private readonly procedures: ProcedureRecordService,
  ) {}

  @Get('patients/:id/gyn-care')
  @RequirePermission('gyn_care', 'read')
  @AuditView('patient', { paramName: 'id' })
  @UseInterceptors(AuditViewInterceptor)
  get(@Id() id: string, @Query() query: unknown, @Req() req: Request) {
    return this.service.get(gynActorOf(req), id, gynCareQuerySchema.parse(query).encounterId);
  }

  @Get('patients/:id/gyn-due')
  @RequirePermission('gyn_follow_up', 'read')
  getDue(@Id() id: string, @Req() req: Request) {
    return this.service.getDue(gynActorOf(req), id);
  }

  // ---- tầm soát ----

  @Post('patients/:id/cervical-screenings')
  @RequirePermission('gyn_care', 'update')
  createScreening(@Id() id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.createExternalScreening(gynActorOf(req), id, saveExternalScreeningRequestSchema.parse(body));
  }

  @Put('cervical-screenings/:id')
  @RequirePermission('gyn_care', 'update')
  updateScreening(@Id() id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.updateExternalScreening(gynActorOf(req), id, saveExternalScreeningRequestSchema.parse(body));
  }

  @Put('cervical-screenings/:id/next-step')
  @RequirePermission('gyn_care', 'update')
  confirmStep(@Id() id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.confirmStep(gynActorOf(req), id, confirmScreeningStepRequestSchema.parse(body));
  }

  @Post('cervical-screenings/:id/void')
  @RequirePermission('gyn_care', 'update')
  @HttpCode(200)
  voidScreening(@Id() id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.voidScreening(gynActorOf(req), id, voidGynCareEntryRequestSchema.parse(body));
  }

  // ---- tránh thai ----

  @Post('patients/:id/contraceptive-uses')
  @RequirePermission('gyn_care', 'update')
  createUse(@Id() id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.createExternalUse(gynActorOf(req), id, saveExternalContraceptiveRequestSchema.parse(body));
  }

  @Post('patients/:id/contraceptive-injections')
  @RequirePermission('gyn_care', 'support')
  recordInjection(@Id() id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.recordInjection(gynActorOf(req), id, createInjectionRequestSchema.parse(body));
  }

  @Post('contraceptive-uses/:id/stop')
  @RequirePermission('gyn_care', 'update')
  @HttpCode(200)
  stopUse(@Id() id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.stopUse(gynActorOf(req), id, stopContraceptiveRequestSchema.parse(body));
  }

  @Post('contraceptive-uses/:id/void')
  @RequirePermission('gyn_care', 'update')
  @HttpCode(200)
  voidUse(@Id() id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.voidUse(gynActorOf(req), id, voidGynCareEntryRequestSchema.parse(body));
  }

  @Get('gyn-supplies')
  @RequirePermission('gyn_care', 'support')
  searchSupplies(@Query() query: unknown, @Req() req: Request) {
    return this.service.searchSupplies(gynActorOf(req), gynSupplyOptionsQuerySchema.parse(query).q);
  }

  @Get('contraceptive-types')
  @RequirePermission('reference_catalog', 'read')
  listTypes(@Req() req: Request) {
    return this.service.listTypes(req.user!.tenantId);
  }

  @Post('contraceptive-types')
  @RequirePermission('reference_catalog', 'manage')
  createType(@Body() body: unknown, @Req() req: Request) {
    return this.service.saveType(gynActorOf(req), null, saveContraceptiveTypeRequestSchema.parse(body));
  }

  @Put('contraceptive-types/:id')
  @RequirePermission('reference_catalog', 'manage')
  updateType(@Id() id: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.saveType(gynActorOf(req), id, saveContraceptiveTypeRequestSchema.parse(body));
  }

  // ---- phiếu thủ thuật ----

  @Get('procedures/:id')
  @RequirePermission('gyn_care', 'read')
  @AuditView('clinical_order_item', { paramName: 'id' })
  @UseInterceptors(AuditViewInterceptor)
  getProcedure(@Id() id: string, @Req() req: Request) {
    return this.procedures.get(gynActorOf(req), id);
  }

  @Put('procedures/:id')
  @RequirePermission('procedure_record', 'update')
  saveProcedure(@Id() id: string, @Body() body: unknown, @Req() req: Request) {
    return this.procedures.save(gynActorOf(req), id, saveProcedureRequestSchema.parse(body));
  }

  @Post('procedures/:id/sign')
  @RequirePermission('procedure_record', 'update')
  @HttpCode(200)
  signProcedure(@Id() id: string, @Body() body: unknown, @Req() req: Request) {
    return this.procedures.sign(gynActorOf(req), id, saveProcedureRequestSchema.parse(body));
  }

  @Post('procedures/:id/amend')
  @RequirePermission('procedure_record', 'update')
  @HttpCode(200)
  amendProcedure(@Id() id: string, @Body() body: unknown, @Req() req: Request) {
    return this.procedures.amend(gynActorOf(req), id, amendProcedureRequestSchema.parse(body));
  }

  @Post('procedures/:id/observations')
  @RequirePermission('gyn_care', 'support')
  addObservation(@Id() id: string, @Body() body: unknown, @Req() req: Request) {
    return this.procedures.addObservation(gynActorOf(req), id, procedureObservationInputSchema.parse(body));
  }
}
