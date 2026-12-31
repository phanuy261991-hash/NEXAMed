import { Controller, Get, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { obgynPeriodQuerySchema, obgynPregnancyListQuerySchema, obgynSnapshotQuerySchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import type { ReportBranchScope } from '../../common/report-branch-scope.service';
import type { ReportExportContext } from '../../common/report-export-support';
import { REPORT_EXPORT_ROW_LIMIT } from '../../common/report-table-excel';
import { extractRequestMeta } from '../../common/request-meta';
import { RequirePermission } from '../../common/require-permission.decorator';
import { buildObgynGynecologyExcel, buildObgynOverdueExcel, buildObgynPacksExcel, buildObgynPregnanciesExcel, buildObgynPregnancyListExcel, buildObgynQualityExcel } from './obgyn-report-export';
import { ObgynReportService } from './obgyn-report.service';

const EXCEL_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Trang báo cáo "Sản phụ khoa" (docs/DECISIONS.md #370): mỗi báo cáo một route xem và một route `…/export`. Quyền `obgyn_report.read`; `packs` kiểm THÊM `revenue_report.read` trong service. */
@Controller('reports/obgyn')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class ObgynReportController {
  constructor(private readonly service: ObgynReportService) {}

  @Get('pregnancies')
  @RequirePermission('obgyn_report', 'read')
  async pregnancies(@Query() query: unknown, @Req() req: Request) {
    return (await this.service.getPregnancies(req.user!, obgynSnapshotQuerySchema.parse(query))).report;
  }

  @Get('pregnancies/export')
  @RequirePermission('obgyn_report', 'read')
  async pregnanciesExport(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const dto = obgynSnapshotQuerySchema.parse(query);
    await this.exportReport(req, res, 'pregnancies', 'thai-phu', (now) => this.service.getPregnancies(req.user!, dto, now), buildObgynPregnanciesExcel);
  }

  @Get('pregnancies/list')
  @RequirePermission('obgyn_report', 'read')
  async pregnancyList(@Query() query: unknown, @Req() req: Request) {
    return (await this.service.listPregnancies(req.user!, obgynPregnancyListQuerySchema.parse(query))).report;
  }

  @Get('pregnancies/list/export')
  @RequirePermission('obgyn_report', 'read')
  async pregnancyListExport(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const dto = obgynPregnancyListQuerySchema.parse(query);
    await this.exportReport(req, res, 'pregnancy_list', 'danh-sach-thai-phu', (now) => this.service.listPregnancies(req.user!, dto, now, REPORT_EXPORT_ROW_LIMIT), (r, ctx) => buildObgynPregnancyListExcel(r, dto, ctx));
  }

  @Get('quality')
  @RequirePermission('obgyn_report', 'read')
  async quality(@Query() query: unknown, @Req() req: Request) {
    return (await this.service.getQuality(req.user!, obgynPeriodQuerySchema.parse(query))).report;
  }

  @Get('quality/export')
  @RequirePermission('obgyn_report', 'read')
  async qualityExport(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const dto = obgynPeriodQuerySchema.parse(query);
    await this.exportReport(req, res, 'quality', 'chat-luong-theo-doi-thai', (now) => this.service.getQuality(req.user!, dto, now), buildObgynQualityExcel);
  }

  @Get('gynecology')
  @RequirePermission('obgyn_report', 'read')
  async gynecology(@Query() query: unknown, @Req() req: Request) {
    return (await this.service.getGynecology(req.user!, obgynPeriodQuerySchema.parse(query))).report;
  }

  @Get('gynecology/export')
  @RequirePermission('obgyn_report', 'read')
  async gynecologyExport(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const dto = obgynPeriodQuerySchema.parse(query);
    await this.exportReport(req, res, 'gynecology', 'phu-khoa', (now) => this.service.getGynecology(req.user!, dto, now), buildObgynGynecologyExcel);
  }

  @Get('gynecology/overdue')
  @RequirePermission('obgyn_report', 'read')
  async overdue(@Query() query: unknown, @Req() req: Request) {
    return (await this.service.listOverdueScreenings(req.user!, obgynSnapshotQuerySchema.parse(query))).report;
  }

  @Get('gynecology/overdue/export')
  @RequirePermission('obgyn_report', 'read')
  async overdueExport(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const dto = obgynSnapshotQuerySchema.parse(query);
    await this.exportReport(req, res, 'screening_overdue', 'qua-han-tam-soat', (now) => this.service.listOverdueScreenings(req.user!, dto, now, REPORT_EXPORT_ROW_LIMIT), buildObgynOverdueExcel);
  }

  @Get('packs')
  @RequirePermission('obgyn_report', 'read')
  async packs(@Query() query: unknown, @Req() req: Request) {
    return (await this.service.getPacks(req.user!, obgynPeriodQuerySchema.parse(query))).report;
  }

  @Get('packs/export')
  @RequirePermission('obgyn_report', 'read')
  async packsExport(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const dto = obgynPeriodQuerySchema.parse(query);
    await this.exportReport(req, res, 'packs', 'goi-thai-san', (now) => this.service.getPacks(req.user!, dto, now), buildObgynPacksExcel);
  }

  private async exportReport<T extends { from: string; to: string }>(
    req: Request,
    res: Response,
    reportName: string,
    fileStem: string,
    load: (now: Date) => Promise<{ report: T; scope: ReportBranchScope }>,
    build: (report: T, ctx: ReportExportContext) => Promise<Buffer>,
  ): Promise<void> {
    const now = new Date();
    const { report, scope } = await load(now);
    const buffer = await build(report, await this.service.exportContext(req.user!, scope, now));
    const items = (report as { items?: unknown[] }).items;
    await this.service.recordExportAudit(req.user!, reportName, report, scope.branchIds, extractRequestMeta(req), items ? { rowCount: items.length } : {});
    res.setHeader('Content-Type', EXCEL_CONTENT_TYPE);
    res.setHeader('Content-Disposition', `attachment; filename="${fileStem}-${report.from === report.to ? report.to : `${report.from}-${report.to}`}.xlsx"`);
    res.send(buffer);
  }
}
