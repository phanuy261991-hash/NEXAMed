import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import {
  DOCTOR_DIRECTORY_PORT,
  PARACLINICAL_RESULTS_READER_PORT,
  REFERENCE_CATALOG_READER_PORT,
  dateOfGestation,
  diffDateStrings,
  getVietnamDateString,
  inPregnancyList,
  isValidDateString,
  summarizeMaternityPacks,
  summarizeMilestones,
  summarizePregnancies,
  vietnamDayStartUtc,
  type DoctorDirectoryPort,
  type MilestoneMark,
  type ParaclinicalResultsReaderPort,
  type ReferenceCatalogReaderPort,
} from '@nexamed/core';
import {
  OBGYN_REPORT_LIST_LIMIT,
  POSTPARTUM_MAX_DAYS,
  REVENUE_MAX_RANGE_DAYS,
  SCREENING_METHODS,
  gestationalDaysOn,
  isScreeningAbnormal,
  obgynProcedureKindSchema,
  type ObgynGynecologyReport,
  type ObgynPackReport,
  type ObgynPeriodQuery,
  type ObgynPregnancyList,
  type ObgynPregnancyListQuery,
  type ObgynPregnancyReport,
  type ObgynQualityReport,
  type ObgynScreeningOverdueList,
  type ReportScopeSelection,
} from '@nexamed/shared';
import { ReportBranchScopeService, type ReportBranchScope } from '../../common/report-branch-scope.service';
import { buildReportExportContext, writeReportExportAudit } from '../../common/report-export-support';
import type { RequestMeta } from '../../common/request-meta';
import { readAntenatalSchedule } from '../../infrastructure/persistence/antenatal-schedule.helper';
import { findAllPermissionsForUser } from '../../infrastructure/persistence/permission-lookup.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { ClinicProfileService } from '../clinic/clinic-profile.service';
import { ObgynReportRepository } from './obgyn-report.repository';

interface Actor {
  tenantId: string;
  userId: string;
  branchId: string | null;
}
type Loaded<T> = Promise<{ report: T; scope: ReportBranchScope }>;

/** Thủ thuật luôn hiện dù chưa có lần nào; "Tháo que" và "Thủ thuật khác" chỉ hiện khi có. */
const ALWAYS_LISTED = new Set(['IUD_INSERT', 'IUD_REMOVE', 'IMPLANT_INSERT', 'COLPOSCOPY', 'CERVICAL_TREATMENT', 'INJECTION']);

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return groups;
}

/**
 * Trang báo cáo "Sản phụ khoa" (docs/DECISIONS.md #370). Phạm vi chi nhánh từ `ReportBranchScopeService` (#235: `all`/`pick` cần `company_report.read`, id lạ → 404). Mọi cổng đọc TRƯỚC hoặc
 * SAU transaction (#264).
 */
@Injectable()
export class ObgynReportService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: ObgynReportRepository,
    private readonly reportBranchScope: ReportBranchScopeService,
    private readonly clinicProfileService: ClinicProfileService,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
    @Inject(REFERENCE_CATALOG_READER_PORT) private readonly referenceCatalog: ReferenceCatalogReaderPort,
    @Inject(PARACLINICAL_RESULTS_READER_PORT) private readonly results: ParaclinicalResultsReaderPort,
  ) {}

  // ---- Thai phụ ----

  async getPregnancies(actor: Actor, query: ReportScopeSelection, now = new Date()): Loaded<ObgynPregnancyReport> {
    const { scope, today, rows } = await this.openPregnancies(actor, query, now);
    return { report: { ...header(scope, today, today, now), ...summarizePregnancies(rows, today) }, scope };
  }

  async listPregnancies(actor: Actor, query: ObgynPregnancyListQuery, now = new Date(), limit = OBGYN_REPORT_LIST_LIMIT): Loaded<ObgynPregnancyList> {
    const { scope, today, rows } = await this.openPregnancies(actor, query, now);
    const inside = rows.filter((r) => inPregnancyList(r, query.kind, query.month, today));
    const items = inside.slice(0, limit).map(({ id, branchId, dueDate, ...r }) => ({
      ...r,
      careEpisodeId: id,
      branchName: scope.names.get(branchId ?? '') ?? '',
      dueOn: dueDate,
      gestationalDays: dueDate === null ? null : gestationalDaysOn(dueDate, today),
      overdueDays: daysLate(r.plannedOn, today),
    }));
    return { report: { ...header(scope, today, today, now), items, total: inside.length }, scope };
  }

  private async openPregnancies(actor: Actor, query: ReportScopeSelection, now: Date) {
    const scope = await this.reportBranchScope.resolve(actor, query);
    const today = getVietnamDateString(now);
    const rows = await this.unitOfWork.runInTenantScope(actor.tenantId, (tx) => this.repository.listOpenPregnancies(tx, actor.tenantId, scope.branchIds, today));
    return { scope, today, rows };
  }

  // ---- Chất lượng theo dõi ----

  async getQuality(actor: Actor, query: ObgynPeriodQuery, now = new Date()): Loaded<ObgynQualityReport> {
    const scope = await this.resolvePeriod(actor, query);
    const { tenantId } = actor;
    const methods = await this.referenceCatalog.listByCategory(tenantId, 'BIRTH_DELIVERY_METHOD');
    const { ended, births, marks, milestones } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const ended = await this.repository.listEndedPregnancies(tx, tenantId, scope.branchIds, query.from, query.to, POSTPARTUM_MAX_DAYS);
      const births = ended.filter((e) => e.born);
      const { schedule } = await readAntenatalSchedule(tx, tenantId);
      return { ended, births, milestones: schedule.milestones.filter((m) => m.isActive), marks: await this.repository.listMilestoneMarks(tx, tenantId, births.map((b) => b.id)) };
    });
    const startOf = (b: (typeof births)[number]) => (b.dueDate === null ? b.openedOn : dateOfGestation(b.dueDate, 0));
    const signed =
      births.length === 0
        ? []
        : await this.results.listSignedByServices(tenantId, {
            patientIds: births.map((b) => b.patientId),
            technicalServiceIds: [...new Set(milestones.flatMap((m) => m.services.map((s) => s.technicalServiceId)))],
            since: vietnamDayStartUtc(births.map(startOf).sort()[0]!),
          });
    const resultsOf = groupBy(signed.map((r) => ({ patientId: r.patientId, technicalServiceId: r.technicalServiceId, signedOn: getVietnamDateString(r.signedAt) })), (r) => r.patientId);
    const marksOf = groupBy(marks, (m) => m.careEpisodeId);
    const done = summarizeMilestones(
      milestones,
      births.map((b) => ({
        dueDate: b.dueDate,
        deliveredOn: b.closedOn,
        results: (resultsOf.get(b.patientId) ?? []).filter((r) => r.signedOn >= startOf(b)),
        marks: new Map((marksOf.get(b.id) ?? []).map((m) => [m.milestoneKey, m as MilestoneMark])),
      })),
    );
    const countBy = (code: string | null) => births.filter((b) => b.deliveryMethod === code).length;
    const codes = [...new Set(['NORMAL', 'CESAREAN', ...births.map((b) => b.deliveryMethod)])];
    const report: ObgynQualityReport = {
      ...header(scope, query.from, query.to, now),
      summary: { ended: ended.length, births: births.length, fullMilestones: done.full, postpartumReturn: births.filter((b) => b.returned).length },
      milestones: done.milestones,
      deliveries: codes.map((code) => ({ code, name: code === null ? 'Chưa ghi cách sinh' : (methods.find((m) => m.code === code)?.name ?? code), count: countBy(code) })),
      preterm: births.filter((b) => b.preterm).length,
      lowBirthWeight: births.filter((b) => b.lowBirthWeight).length,
    };
    return { report, scope };
  }

  // ---- Phụ khoa ----

  async getGynecology(actor: Actor, query: ObgynPeriodQuery, now = new Date()): Loaded<ObgynGynecologyReport> {
    const scope = await this.resolvePeriod(actor, query);
    const { tenantId } = actor;
    const data = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({
      screenings: await this.repository.countScreenings(tx, tenantId, scope.branchIds, query.from, query.to),
      procedures: await this.repository.countProcedures(tx, tenantId, scope.branchIds, query.from, query.to),
      overdue: await this.repository.listOverdueScreenings(tx, tenantId, scope.branchIds, getVietnamDateString(now)),
    }));
    const sum = (rows: { count: number }[]) => rows.reduce((s, r) => s + r.count, 0);
    // Soi và điều trị cổ tử cung đếm ở cột thủ thuật.
    const screenings = SCREENING_METHODS.filter((m) => m !== 'COLPOSCOPY' && m !== 'TREATMENT').flatMap((method) => {
      const rows = data.screenings.filter((s) => s.method === method);
      return rows.length === 0 && method === 'HISTOLOGY' ? [] : [{ method, count: sum(rows), abnormal: sum(rows.filter(isScreeningAbnormal)) }];
    });
    const procedures = obgynProcedureKindSchema.options.flatMap((kind) => {
      const count = data.procedures.find((p) => p.kind === kind)?.count ?? 0;
      return count === 0 && !ALWAYS_LISTED.has(kind) ? [] : [{ kind, count }];
    });
    const report: ObgynGynecologyReport = {
      ...header(scope, query.from, query.to, now),
      summary: { screened: sum(screenings), abnormal: screenings.reduce((s, r) => s + r.abnormal, 0), overdue: data.overdue.length, procedures: sum(procedures.filter((p) => p.kind !== 'INJECTION')) },
      screenings,
      procedures,
    };
    return { report, scope };
  }

  async listOverdueScreenings(actor: Actor, query: ReportScopeSelection, now = new Date(), limit = OBGYN_REPORT_LIST_LIMIT): Loaded<ObgynScreeningOverdueList> {
    const scope = await this.reportBranchScope.resolve(actor, query);
    const today = getVietnamDateString(now);
    const rows = await this.unitOfWork.runInTenantScope(actor.tenantId, (tx) => this.repository.listOverdueScreenings(tx, actor.tenantId, scope.branchIds, today));
    const items = rows.slice(0, limit).map(({ branchId, ...r }) => ({ ...r, branchName: scope.names.get(branchId ?? '') ?? '', overdueDays: daysLate(r.dueOn, today) }));
    return { report: { ...header(scope, today, today, now), items, total: rows.length }, scope };
  }

  // ---- Gói thai sản ----

  async getPacks(actor: Actor, query: ObgynPeriodQuery, now = new Date()): Loaded<ObgynPackReport> {
    const { tenantId } = actor;
    const permissions = await this.unitOfWork.runInTenantScope(tenantId, (tx) => findAllPermissionsForUser(tx, tenantId, actor.userId));
    if (!('revenue_report.read' in permissions)) throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Bạn không có quyền xem số tiền của gói thai sản.' });
    const scope = await this.resolvePeriod(actor, query);
    const data = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const packs = await this.repository.listPacks(tx, tenantId, scope.branchIds, query.to);
      const ids = packs.map((p) => p.id);
      return { packs, items: groupBy(await this.repository.listPackItems(tx, tenantId, ids, query.to), (i) => i.packId), charges: groupBy(await this.repository.listPackCharges(tx, tenantId, ids), (c) => c.packId) };
    });
    const rows = data.packs.map(({ id, closedOn, delivered, ...p }) => ({
      ...p,
      refundAmount: Number(p.refundAmount ?? 0),
      totalAmount: Number(p.totalAmount),
      episode: delivered === null && closedOn === null ? null : { closedOn, delivered: delivered ?? false },
      items: (data.items.get(id) ?? []).map((i) => ({ quantity: i.quantity, used: i.used, packPrice: Number(i.packPrice ?? 0) })),
      charges: (data.charges.get(id) ?? []).map((c) => ({ on: c.on, amount: Number(c.amount) })),
    }));
    return { report: { ...header(scope, query.from, query.to, now), ...summarizeMaternityPacks(rows, query.from, query.to) }, scope };
  }

  // ---- Dùng chung ----

  private resolvePeriod(actor: Actor, query: ObgynPeriodQuery): Promise<ReportBranchScope> {
    if (!isValidDateString(query.from) || !isValidDateString(query.to)) throw new BadRequestException('Ngày không hợp lệ.');
    if (query.from > query.to) throw new BadRequestException('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.');
    const span = diffDateStrings(query.from, query.to);
    if (span === null || span + 1 > REVENUE_MAX_RANGE_DAYS) throw new BadRequestException(`Chỉ xem được tối đa ${REVENUE_MAX_RANGE_DAYS} ngày một lần.`);
    return this.reportBranchScope.resolve(actor, query);
  }

  async exportContext(actor: Actor, scope: ReportBranchScope, now: Date) {
    const [profile, names] = await Promise.all([this.clinicProfileService.getPrintHeader(actor.tenantId, actor.branchId), this.doctorDirectory.getUserFullNames(actor.tenantId, [actor.userId])]);
    return buildReportExportContext(profile.name, profile.branchName ?? null, scope, names.get(actor.userId) ?? 'Không rõ', now);
  }

  async recordExportAudit(actor: Actor, report: string, query: { from: string; to: string }, branchIds: string[], meta: RequestMeta, extra: Record<string, unknown> = {}): Promise<void> {
    await this.unitOfWork.runInTenantScope(actor.tenantId, (tx) => writeReportExportAudit(tx, actor, { action: 'obgyn_report.exported', entityType: 'obgyn_report_export' }, report, query, branchIds, meta, extra));
  }
}

const header = (scope: ReportBranchScope, from: string, to: string, now: Date) => ({ generatedAt: now.toISOString(), from, to, branchCount: scope.branchIds.length });
const daysLate = (on: string | null, today: string): number => (on === null ? 0 : Math.max(0, diffDateStrings(on, today) ?? 0));
