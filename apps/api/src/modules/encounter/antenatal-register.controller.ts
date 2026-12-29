import { Controller, Get, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { antenatalRegisterQuerySchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { requireBranchId } from '../../common/branch-context';
import { extractRequestMeta } from '../../common/request-meta';
import { AntenatalRegisterService } from './antenatal-register.service';

const EXCEL_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const viewerOf = (req: Request) => ({ tenantId: req.user!.tenantId, userId: req.user!.userId, branchId: requireBranchId(req.user!), dataScope: req.dataScope! });

/** Sổ khám thai, mẫu A3/CSYT (gói Sản phụ khoa S3, docs/DECISIONS.md #362). */
@Controller('antenatal-register')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class AntenatalRegisterController {
  constructor(private readonly service: AntenatalRegisterService) {}

  @Get()
  @RequirePermission('antenatal_register', 'read')
  list(@Query() query: unknown, @Req() req: Request) {
    return this.service.list(viewerOf(req), antenatalRegisterQuerySchema.parse(query));
  }

  @Get('export')
  @RequirePermission('antenatal_register', 'read')
  async export(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const filter = antenatalRegisterQuerySchema.parse(query);
    const buffer = await this.service.exportExcel(viewerOf(req), filter, extractRequestMeta(req));
    res.setHeader('Content-Type', EXCEL_CONTENT_TYPE);
    res.setHeader('Content-Disposition', `attachment; filename="so-kham-thai-${filter.from}-${filter.to}.xlsx"`);
    res.send(buffer);
  }
}
