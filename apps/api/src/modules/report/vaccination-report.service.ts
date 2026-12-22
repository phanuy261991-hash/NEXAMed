import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import {
  DOCTOR_DIRECTORY_PORT,
  addDaysToDateString,
  completeAgeGroups,
  diffDateStrings,
  getVietnamDateString,
  isValidDateString,
  notGivenMoney,
  previousComparablePeriod,
  roundPercent,
  stripVietnameseDiacritics,
  summarizeDosesByBranch,
  summarizeDosesByVaccine,
  summarizeDoseTotals,
  vietnamDateRangeHalfOpenUtc,
  type DoctorDirectoryPort,
} from '@nexamed/core';
import {
  REVENUE_MAX_RANGE_DAYS,
  VACCINATION_DUE_SOON_DAYS,
  VACCINATION_REPORT_LIST_LIMIT,
  type ReportScopeSelection,
  type VaccinationDoseReport,
  type VaccinationNotGivenReason,
  type VaccinationNotGivenReport,
  type VaccinationPackReport,
  type VaccinationPacksQuery,
  type VaccinationRegisterExportQuery,
  type VaccinationRegisterQuery,
  type VaccinationRegisterResponse,
  type VaccinationRegisterRow,
  type VaccinationReportQuery,
  type VaccinationReportVaccines,
} from '@nexamed/shared';
import { ReportBranchScopeService, type ReportBranchScope } from '../../common/report-branch-scope.service';
import { decodeReportCursor, encodeReportCursor, type ReportCursor } from '../../common/report-cursor';
import { buildReportExportContext, writeReportExportAudit } from '../../common/report-export-support';
import { REPORT_EXPORT_ROW_LIMIT } from '../../common/report-table-excel';
import type { RequestMeta } from '../../common/request-meta';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { ClinicProfileService } from '../clinic/clinic-profile.service';
import { VaccinationReportRepository, type VaccinationPeriod } from './vaccination-report.repository';

interface Actor {
  tenantId: string;
  userId: string;
  branchId: string | null;
}

/** Thứ tự hiển thị lý do không tiêm (docs/DECISIONS.md #344). */
const NOT_GIVEN_REASON_ORDER: VaccinationNotGivenReason[] = ['FEVER', 'POSTPONED', 'REFUSED', 'OTHER'];

/**
 * Trang báo cáo "Tiêm chủng" (docs/DECISIONS.md #344). Quyền `vaccination_report.read` + gói "Tiêm chủng" bật. Phạm vi chi nhánh từ `ReportBranchScopeService` (#235: `all`/`pick` cần
 * `company_report.read`, id lạ → 404). Một request = MỘT transaction: phạm vi, tên phòng khám và người xuất đọc TRƯỚC khi mở transaction (#264).
 */
@Injectable()
export class VaccinationReportService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: VaccinationReportRepository,
    private readonly reportBranchScope: ReportBranchScopeService,
    private readonly clinicProfileService: ClinicProfileService,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
  ) {}

  private async resolve(actor: Actor, query: { from: string; to: string; vaccineId?: string } & ReportScopeSelection): Promise<{ period: VaccinationPeriod; scope: ReportBranchScope }> {
    if (!isValidDateString(query.from) || !isValidDateString(query.to)) throw new BadRequestException('Ngày không hợp lệ.');
    if (query.from > query.to) throw new BadRequestException('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.');
    const span = diffDateStrings(query.from, query.to);
    if (span === null || span + 1 > REVENUE_MAX_RANGE_DAYS) throw new BadRequestException(`Chỉ xem được tối đa ${REVENUE_MAX_RANGE_DAYS} ngày một lần.`);
    const scope = await this.reportBranchScope.resolve(actor, query);
    const range = vietnamDateRangeHalfOpenUtc(query.from, query.to);
    return { period: { tenantId: actor.tenantId, branchIds: scope.branchIds, start: range.startUtc, end: range.endUtc, vaccineId: query.vaccineId ?? null }, scope };
  }

  private header(scope: ReportBranchScope, query: { from: string; to: string }, now: Date) {
    return { generatedAt: now.toISOString(), from: query.from, to: query.to, branchCount: scope.branchIds.length };
  }

  async listVaccines(tenantId: string): Promise<VaccinationReportVaccines> {
    return { items: await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.repository.listVaccines(tx, tenantId)) };
  }

  // ---- Mũi đã tiêm ----

  async getDoses(actor: Actor, query: VaccinationReportQuery, now: Date = new Date()): Promise<{ report: VaccinationDoseReport; scope: ReportBranchScope }> {
    const { period, scope } = await this.resolve(actor, query);
    const before = previousComparablePeriod(query.from, query.to);
    const beforeRange = vietnamDateRangeHalfOpenUtc(before.from, before.to);
    const data = await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => ({
      counts: await this.repository.doseCounts(tx, period),
      totals: await this.repository.doseTotals(tx, period),
      previous: await this.repository.doseTotals(tx, { ...period, start: beforeRange.startUtc, end: beforeRange.endUtc }),
      ages: await this.repository.doseAgeGroups(tx, period),
    }));
    const report: VaccinationDoseReport = {
      ...this.header(scope, query, now),
      summary: summarizeDoseTotals(data.counts, data.totals.patients, data.previous.doses),
      byVaccine: summarizeDosesByVaccine(data.counts),
      byAge: completeAgeGroups(data.ages),
      byBranch: summarizeDosesByBranch(data.counts, scope.branchIds).map((b) => ({ ...b, branchName: scope.names.get(b.branchId) ?? '' })),
    };
    return { report, scope };
  }

  // ---- Sổ tiêm chi tiết ----

  private async loadRegister(actor: Actor, query: VaccinationRegisterExportQuery, cursor: ReportCursor | null, limit: number) {
    const { period, scope } = await this.resolve(actor, query);
    const q = query.q ? stripVietnameseDiacritics(query.q).toLowerCase().trim() : '';
    const filter = { ...period, kind: query.kind ?? null, searchNormalized: q === '' ? null : q };
    const { total, raw } = await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => ({
      total: await this.repository.countRegister(tx, filter),
      raw: await this.repository.listRegister(tx, filter, cursor, limit),
    }));
    const page = raw.slice(0, limit);
    const last = page[page.length - 1];
    const rows: VaccinationRegisterRow[] = page.map(({ atText: _atText, branchId, administeredAt, ...r }) => ({ ...r, administeredAt: administeredAt.toISOString(), branchName: scope.names.get(branchId) ?? '' }));
    return { rows, total, scope, nextCursor: raw.length > limit && last ? encodeReportCursor({ at: last.atText, id: last.recordId }) : null };
  }

  async listRegister(actor: Actor, query: VaccinationRegisterQuery, now: Date = new Date()): Promise<VaccinationRegisterResponse> {
    const { rows, total, scope, nextCursor } = await this.loadRegister(actor, query, query.cursor ? decodeReportCursor(query.cursor) : null, query.limit);
    return { items: rows, nextCursor, total, generatedAt: now.toISOString(), branchCount: scope.branchIds.length };
  }

  /** Dòng của bản Excel: đúng bộ lọc đang xem, tối đa `REPORT_EXPORT_ROW_LIMIT` dòng (mới nhất trước), kèm tổng số dòng khớp để ghi chú khi bị cắt. */
  async loadRegisterForExport(actor: Actor, query: VaccinationRegisterExportQuery): Promise<{ rows: VaccinationRegisterRow[]; total: number; scope: ReportBranchScope }> {
    return this.loadRegister(actor, query, null, REPORT_EXPORT_ROW_LIMIT);
  }

  // ---- Không tiêm và phản ứng ----

  async getNotGiven(actor: Actor, query: VaccinationReportQuery, now: Date = new Date()): Promise<{ report: VaccinationNotGivenReport; scope: ReportBranchScope }> {
    const { period, scope } = await this.resolve(actor, query);
    const data = await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const notGiven = await this.repository.listNotGiven(tx, period);
      return {
        notGiven,
        money: await this.repository.lineMoneyBySource(tx, actor.tenantId, 'DOSE', notGiven.filter((i) => i.kind === 'SINGLE').map((i) => i.orderItemId)),
        reactions: await this.repository.reactionCounts(tx, period),
        reactionItems: await this.repository.listReactions(tx, period, VACCINATION_REPORT_LIST_LIMIT),
      };
    });
    const branchName = (id: string) => scope.names.get(id) ?? '';
    const items = data.notGiven.map(({ branchId, ...i }) => {
      const m = notGivenMoney(i.kind, data.money.get(i.orderItemId) ?? null);
      return { ...i, money: m.state, amount: m.amount, branchName: branchName(branchId) };
    });
    const pending = items.filter((i) => i.money === 'PENDING');
    const administered = data.reactions.counts.reduce((s, r) => s + r.doses, 0);
    const reactionRows = ([null, 'NORMAL', 'MILD', 'SEVERE'] as const).map((reaction) => {
      const doses = data.reactions.counts.find((c) => c.reaction === reaction)?.doses ?? 0;
      return { reaction, doses, percent: roundPercent(doses, administered) };
    });
    const [watching, normal, mild, severe] = reactionRows as [(typeof reactionRows)[number], (typeof reactionRows)[number], (typeof reactionRows)[number], (typeof reactionRows)[number]];
    const report: VaccinationNotGivenReport = {
      ...this.header(scope, query, now),
      summary: {
        notGiven: items.length,
        notGivenPercent: roundPercent(items.length, items.length + administered),
        pendingRefundAmount: pending.reduce((s, i) => s + (i.amount ?? 0), 0),
        pendingRefundCount: pending.length,
        administered,
        mild: mild.doses,
        mildPercent: mild.percent,
        severe: severe.doses,
        severePercent: severe.percent,
        earlyLeave: data.reactions.earlyLeave,
      },
      reasons: NOT_GIVEN_REASON_ORDER.map((reason) => {
        const own = items.filter((i) => i.reason === reason);
        const pack = own.filter((i) => i.kind === 'PACK').length;
        return { reason, pack, single: own.length - pack, total: own.length };
      }),
      reactions: [normal, mild, severe, watching],
      notGivenItems: items.slice(0, VACCINATION_REPORT_LIST_LIMIT),
      reactionItems: data.reactionItems.map(({ branchId, ...r }) => ({ ...r, branchName: branchName(branchId) })),
    };
    return { report, scope };
  }

  // ---- Gói và mũi đến hạn ----

  async getPacks(actor: Actor, query: VaccinationPacksQuery, now: Date = new Date()): Promise<{ report: VaccinationPackReport; scope: ReportBranchScope }> {
    const { period, scope } = await this.resolve(actor, query);
    const today = getVietnamDateString(now);
    const dueUntil = addDaysToDateString(today, VACCINATION_DUE_SOON_DAYS)!;
    const data = await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const packs = await this.repository.listPaidPacks(tx, period);
      return {
        packs,
        money: await this.repository.lineMoneyBySource(tx, actor.tenantId, 'PACK', packs.map((p) => p.packId)),
        due: await this.repository.countDue(tx, actor.tenantId, scope.branchIds, today, dueUntil),
        dueItems: await this.repository.listDue(tx, actor.tenantId, scope.branchIds, today, dueUntil, query.due, VACCINATION_REPORT_LIST_LIMIT),
      };
    });
    const byName = new Map<string, VaccinationPackReport['packs'][number]>();
    for (const p of data.packs) {
      const row = byName.get(p.name) ?? { name: p.name, packs: 0, amount: 0, doses: 0, given: 0, remaining: 0 };
      row.packs += 1;
      // Tiền thật đã thu của gói (sau chiết khấu ở Thu ngân); gói không có hoá đơn (0 đồng) lấy tổng tiền của gói.
      row.amount += data.money.get(p.packId)?.lineNet ?? p.totalAmount;
      row.doses += p.doses;
      row.given += p.given;
      row.remaining += p.doses - p.given;
      byName.set(p.name, row);
    }
    const packs = [...byName.values()].sort((a, b) => b.packs - a.packs || a.name.localeCompare(b.name, 'vi'));
    const sum = (pick: (row: (typeof packs)[number]) => number) => packs.reduce((s, r) => s + pick(r), 0);
    const report: VaccinationPackReport = {
      ...this.header(scope, query, now),
      today,
      dueUntil,
      summary: { packs: sum((r) => r.packs), amount: sum((r) => r.amount), doses: sum((r) => r.doses), given: sum((r) => r.given), remaining: sum((r) => r.remaining), ...data.due },
      packs,
      dueTotal: query.due === 'OVERDUE' ? data.due.overdue : query.due === 'UPCOMING' ? data.due.upcoming : data.due.overdue + data.due.upcoming,
      dueItems: data.dueItems.map(({ branchId, ...d }) => ({ ...d, daysLeft: diffDateStrings(today, d.plannedDate) ?? 0, branchName: scope.names.get(branchId) ?? '' })),
    };
    return { report, scope };
  }

  // ---- Dùng chung cho xuất Excel ----

  async exportContext(actor: Actor, scope: ReportBranchScope, now: Date) {
    const [header, names] = await Promise.all([this.clinicProfileService.getPrintHeader(actor.tenantId, actor.branchId), this.doctorDirectory.getUserFullNames(actor.tenantId, [actor.userId])]);
    return buildReportExportContext(header.name, header.branchName ?? null, scope, names.get(actor.userId) ?? 'Không rõ', now);
  }

  async recordExportAudit(actor: Actor, report: string, query: { from: string; to: string }, resolvedBranchIds: string[], meta: RequestMeta, extra: Record<string, unknown> = {}): Promise<void> {
    await this.unitOfWork.runInTenantScope(actor.tenantId, (tx) =>
      writeReportExportAudit(tx, actor, { action: 'vaccination_report.exported', entityType: 'vaccination_report_export' }, report, query, resolvedBranchIds, meta, extra),
    );
  }
}
