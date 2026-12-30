import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { createPregnancyContactRequestSchema, exportGynFollowUpsQuerySchema, listGynFollowUpsQuerySchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { gynActorOf } from './gyn-care-actor';
import { GynFollowUpService } from './gyn-follow-up.service';

const EXCEL_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Trang "Theo dõi phụ khoa" (docs/DECISIONS.md #368). Lễ tân cũng vào được; phần che bớt do service quyết định. */
@Controller('gyn-follow-ups')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class GynFollowUpController {
  constructor(private readonly service: GynFollowUpService) {}

  @Get()
  @RequirePermission('gyn_follow_up', 'read')
  list(@Query() query: unknown, @Req() req: Request) {
    return this.service.list(gynActorOf(req), listGynFollowUpsQuerySchema.parse(query));
  }

  @Get('export')
  @RequirePermission('gyn_follow_up', 'read')
  async export(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const filter = exportGynFollowUpsQuerySchema.parse(query);
    const buffer = await this.service.exportExcel(gynActorOf(req), filter);
    res.setHeader('Content-Type', EXCEL_CONTENT_TYPE);
    res.setHeader('Content-Disposition', `attachment; filename="theo-doi-phu-khoa-${filter.tab}.xlsx"`);
    res.send(buffer);
  }

  @Get(':patientId/contacts')
  @RequirePermission('gyn_follow_up', 'read')
  listContacts(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Req() req: Request) {
    return this.service.listContacts(gynActorOf(req), patientId);
  }

  @Post(':patientId/contacts')
  @RequirePermission('gyn_follow_up', 'contact')
  @HttpCode(200)
  addContact(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Body() body: unknown, @Req() req: Request) {
    return this.service.addContact(gynActorOf(req), patientId, createPregnancyContactRequestSchema.parse(body));
  }
}
