import { Controller, Get, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { vaccinationPacksQuerySchema, vaccinationRegisterExportQuerySchema, vaccinationRegisterQuerySchema, vaccinationReportQuerySchema } from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import type { ReportBranchScope } from '../../common/report-branch-scope.service';
import type { ReportExportContext } from '../../common/report-export-support';
import { extractRequestMeta } from '../../common/request-meta';
import { RequirePermission } from '../../common/require-permission.decorator';
import { RequireModulePack } from '../tenant-module/module-pack.decorator';
import { buildVaccinationDosesExcel, buildVaccinationNotGivenExcel, buildVaccinationPacksExcel, buildVaccinationRegisterExcel } from './vaccination-report-export';
import { VaccinationReportService } from './vaccination-report.service';

const EXCEL_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Trang báo cáo "Tiêm chủng" (docs/DECISIONS.md #344): 4 báo cáo, mỗi báo cáo một route xem và một route `…/export` (Excel). Quyền `vaccination_report.read` (mặc định chỉ quản lý phòng khám), gói
 * "Tiêm chủng" phải bật. Gộp từ hai chi nhánh trở lên cần THÊM `company_report.read` (kiểm trong service). Route cố định, không có route tham số.
 */
@Controller('reports/vaccination')
// Decorator chạy từ dưới lên: `JwtAuthGuard` phải ở DƯỚI để có `req.user` trước khi kiểm gói.
@RequireModulePack('vaccination')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class VaccinationReportController {
  constructor(private readonly service: VaccinationReportService) {}

  private async exportReport<T extends { from: string; to: string }>(
    req: Request,
    res: Response,
    reportName: string,
    fileStem: string,
    load: (now: Date) => Promise<{ report: T; scope: ReportBranchScope; extra?: Record<string, unknown> }>,
    build: (report: T, ctx: ReportExportContext) => Promise<Buffer>,
  ): Promise<void> {
    const now = new Date();
    const { report, scope, extra } = await load(now);
    const ctx = await this.service.exportContext(req.user!, scope, now);
    const buffer = await build(report, ctx);
    await this.service.recordExportAudit(req.user!, reportName, report, scope.branchIds, extractRequestMeta(req), extra);
    res.setHeader('Content-Type', EXCEL_CONTENT_TYPE);
    res.setHeader('Content-Disposition', `attachment; filename="${fileStem}-${report.from}-${report.to}.xlsx"`);
    res.send(buffer);
  }

  /** Danh sách vắc-xin cho ô lọc — người chỉ có quyền xem báo cáo không cần thêm quyền danh mục vắc-xin. */
  @Get('vaccines')
  @RequirePermission('vaccination_report', 'read')
  async vaccines(@Req() req: Request) {
    return this.service.listVaccines(req.user!.tenantId);
  }

  @Get('doses')
  @RequirePermission('vaccination_report', 'read')
  async doses(@Query() query: unknown, @Req() req: Request) {
    return (await this.service.getDoses(req.user!, vaccinationReportQuerySchema.parse(query))).report;
  }

  @Get('doses/export')
  @RequirePermission('vaccination_report', 'read')
  async dosesExport(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const dto = vaccinationReportQuerySchema.parse(query);
    await this.exportReport(req, res, 'doses', 'mui-da-tiem', (now) => this.service.getDoses(req.user!, dto, now), buildVaccinationDosesExcel);
  }

  @Get('register')
  @RequirePermission('vaccination_report', 'read')
  async register(@Query() query: unknown, @Req() req: Request) {
    return this.service.listRegister(req.user!, vaccinationRegisterQuerySchema.parse(query));
  }

  @Get('register/export')
  @RequirePermission('vaccination_report', 'read')
  async registerExport(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const dto = vaccinationRegisterExportQuerySchema.parse(query);
    await this.exportReport(
      req,
      res,
      'register',
      'so-tiem-chung',
      async () => {
        const { rows, total, scope } = await this.service.loadRegisterForExport(req.user!, dto);
        return { report: { from: dto.from, to: dto.to, rows, total, multiBranch: scope.branchIds.length > 1 }, scope, extra: { rowCount: rows.length } };
      },
      (r, ctx) => buildVaccinationRegisterExcel(r.rows, r.total, r.multiBranch, r.from, r.to, ctx),
    );
  }

  @Get('not-given')
  @RequirePermission('vaccination_report', 'read')
  async notGiven(@Query() query: unknown, @Req() req: Request) {
    return (await this.service.getNotGiven(req.user!, vaccinationReportQuerySchema.parse(query))).report;
  }

  @Get('not-given/export')
  @RequirePermission('vaccination_report', 'read')
  async notGivenExport(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const dto = vaccinationReportQuerySchema.parse(query);
    await this.exportReport(req, res, 'not_given', 'khong-tiem-va-phan-ung', (now) => this.service.getNotGiven(req.user!, dto, now), buildVaccinationNotGivenExcel);
  }

  @Get('packs')
  @RequirePermission('vaccination_report', 'read')
  async packs(@Query() query: unknown, @Req() req: Request) {
    return (await this.service.getPacks(req.user!, vaccinationPacksQuerySchema.parse(query))).report;
  }

  @Get('packs/export')
  @RequirePermission('vaccination_report', 'read')
  async packsExport(@Query() query: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const dto = vaccinationPacksQuerySchema.parse(query);
    await this.exportReport(req, res, 'packs', 'goi-va-mui-den-han', (now) => this.service.getPacks(req.user!, dto, now), buildVaccinationPacksExcel);
  }
}
