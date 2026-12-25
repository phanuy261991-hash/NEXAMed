import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import {
  buildImmunizationPayload,
  decideAfterAttempt,
  IMMUNIZATION_GATEWAY_PORT,
  INTEROP_NOT_READY_RECHECK_MINUTES,
  INTEROP_SEND_LEASE_MINUTES,
  missingImmunizationDose,
  missingImmunizationSubject,
  stripVietnameseDiacritics,
  SYSTEM_ACTOR_ID,
  VaccinationInteropSendDisabledError,
  VaccinationSubmissionNotSendableError,
  vietnamDayRange,
  type ImmunizationDoseInput,
  type ImmunizationGatewayPort,
  type ImmunizationSubjectInput,
} from '@nexamed/core';
import type {
  ListVaccinationSubmissionsQuery,
  ListVaccinationSubmissionsResponse,
  VaccinationInteropMissing,
  VaccinationInteropSettings,
  VaccinationSubmissionActionResponse,
  VaccinationSubmissionRow,
  VaccinationSubmissionStatus,
} from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { PrismaService } from '../../infrastructure/persistence/prisma.service';
import { readEnabledModulePacks } from '../../infrastructure/persistence/tenant-module.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { PatientImmunizationProfileRepository } from '../patient/patient-immunization-profile.repository';
import { PatientRepository } from '../patient/patient.repository';
import { toDoseInput, toSubjectInput } from './immunization-input';
import { VaccinationInteropRepository } from './vaccination-interop.repository';
import { immunizationEndpoint, VaccinationInteropService } from './vaccination-interop.service';
import { VaccinationSubmissionRepository, type SubmissionFilter, type SubmissionOutcome, type SubmissionRow } from './vaccination-submission.repository';

type Outcome = VaccinationSubmissionActionResponse['outcome'];
interface ProcessResult {
  outcome: Outcome;
  message: string;
  /** Lượt chạy nền không gửi tiếp: `BRANCH` = tài khoản của chi nhánh, `TENANT` = mất kết nối. */
  stop?: 'BRANCH' | 'TENANT';
}

/** Giới hạn mỗi lượt chạy nền của một công ty. */
const MAX_PER_RUN = 200;
const MAX_RUN_MS = 45_000;

/**
 * Hàng gửi mũi tiêm lên hệ thống tiêm chủng quốc gia (docs/DECISIONS.md #353): xếp hàng khi ký mũi, danh sách, "Gửi ngay"/"Gửi lại", bộ gửi nền.
 * Gói dữ liệu dựng lại mỗi lần gửi, không lưu. KHÔNG gọi hệ thống quốc gia trong transaction: giữ dòng → gọi → ghi kết quả. Từ chối dữ liệu thì dừng chờ người dùng; mất kết nối thì thử lại
 * giãn dần, không giới hạn số lần; thiếu dữ liệu hoặc chưa có tài khoản thì giữ "Chờ gửi" và không tính là lần thử.
 */
@Injectable()
export class VaccinationSubmissionService {
  private readonly logger = new Logger(VaccinationSubmissionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: VaccinationSubmissionRepository,
    private readonly settingsRepository: VaccinationInteropRepository,
    private readonly patients: PatientRepository,
    private readonly profiles: PatientImmunizationProfileRepository,
    private readonly interop: VaccinationInteropService,
    private readonly configService: ConfigService,
    @Inject(IMMUNIZATION_GATEWAY_PORT) private readonly gateway: ImmunizationGatewayPort,
  ) {}

  // ---------- Gọi từ luồng tiêm, trong transaction của nơi gọi ----------

  /** Ký mũi tiêm tại phòng khám: xếp hàng gửi nếu đang bật liên thông. */
  async enqueueIfEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: { branchId: string; recordId: string; administeredAt: Date }): Promise<void> {
    if ((await this.settingsRepository.getSettings(tx, tenantId)).enabled) await this.repository.enqueue(tx, tenantId, actorId, data);
  }

  syncAfterAmend(tx: Prisma.TransactionClient, tenantId: string, actorId: string, oldRecordId: string, next: { recordId: string; administeredAt: Date }): Promise<void> {
    return this.repository.moveToAmendedRecord(tx, tenantId, actorId, oldRecordId, next);
  }

  /** Các mục còn thiếu để gửi một mũi sắp tiêm; `null` = không bật liên thông. */
  async missingForDose(
    tx: Prisma.TransactionClient,
    tenantId: string,
    patientId: string,
    dose: { vaccine: { name: string; interopName: string | null; interopAntigen: string | null }; doseNo: number; productName: string | null },
  ): Promise<VaccinationInteropMissing[] | null> {
    if (!(await this.settingsRepository.getSettings(tx, tenantId)).enabled) return null;
    const patient = await this.patients.findById(tx, tenantId, patientId);
    if (!patient) return null;
    const subject = toSubjectInput(patient, await this.profiles.findByPatient(tx, tenantId, patientId), this.encryptionKey());
    return [...missingImmunizationSubject(subject), ...missingImmunizationDose(toDoseInput({ ...dose, administeredAt: new Date(), batchNo: null, observation: null }))];
  }

  // ---------- Danh sách ----------

  async list(tenantId: string, branchId: string, query: ListVaccinationSubmissionsQuery): Promise<ListVaccinationSubmissionsResponse> {
    const filter: SubmissionFilter = {
      from: vietnamDayRange(query.dateFrom).startUtc,
      before: vietnamDayRange(query.dateTo).endUtc,
      search: query.search ? { raw: query.search, normalized: stripVietnameseDiacritics(query.search) } : undefined,
    };
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const settings = await this.settingsRepository.getSettings(tx, tenantId);
      const stored = await this.repository.countByStatus(tx, tenantId, branchId, filter);
      // "Thiếu thông tin" phụ thuộc dữ liệu hiện tại (có phần mã hoá) nên phải tính từng dòng đang chờ.
      const waiting = (await this.repository.list(tx, tenantId, branchId, filter, 'PENDING')).map((r) => this.toRow(r));
      const needsInfo = waiting.filter((r) => r.status === 'NEEDS_INFO').length;
      const count = (s: string) => stored.get(s) ?? 0;
      const counts = {
        ALL: [...stored.values()].reduce((a, b) => a + b, 0),
        NEEDS_INFO: needsInfo,
        PENDING: waiting.length - needsInfo,
        FAILED: count('FAILED'),
        SENT: count('SENT'),
        AMENDED: count('AMENDED'),
      };
      const { status } = query;
      const items =
        status === 'NEEDS_INFO' || status === 'PENDING'
          ? waiting.filter((r) => r.status === status).slice(0, query.limit)
          : (await this.repository.list(tx, tenantId, branchId, filter, status, query.limit)).map((r) => this.toRow(r));
      return { items, total: counts[status ?? 'ALL'], counts, sendEnabled: settings.enabled && settings.sendEnabled };
    });
  }

  private toRow(r: SubmissionRow): VaccinationSubmissionRow {
    const unsent = r.status === 'PENDING' || r.status === 'FAILED';
    const { subject, dose } = this.inputsOf(r);
    const missing = unsent ? [...missingImmunizationSubject(subject), ...missingImmunizationDose(dose)] : [];
    return {
      id: r.id,
      administeredAt: r.administeredAt.toISOString(),
      patient: { id: r.record.patient.id, fullName: r.record.patient.fullName, patientCode: r.record.patient.patientCode },
      vaccineName: dose.productName ?? dose.vaccineName,
      doseNo: r.record.doseNo,
      batchNo: r.record.batchNo,
      status: r.status === 'PENDING' && missing.length > 0 ? 'NEEDS_INFO' : (r.status as VaccinationSubmissionStatus),
      attempts: r.attempts,
      lastAttemptAt: r.lastAttemptAt?.toISOString() ?? null,
      nextAttemptAt: r.nextAttemptAt?.toISOString() ?? null,
      sentAt: r.sentAt?.toISOString() ?? null,
      errors: Array.isArray(r.errors) ? r.errors.filter((e): e is string => typeof e === 'string') : [],
      missing,
    };
  }

  private inputsOf(r: SubmissionRow): { subject: ImmunizationSubjectInput; dose: ImmunizationDoseInput } {
    const { immunizationProfiles, ...patient } = r.record.patient;
    return {
      subject: toSubjectInput(patient, immunizationProfiles[0] ?? null, this.encryptionKey()),
      dose: toDoseInput({
        doseNo: r.record.doseNo,
        administeredAt: r.record.administeredAt,
        batchNo: r.record.batchNo,
        productName: r.record.orderItem?.drug.name ?? null,
        vaccine: r.record.vaccine,
        observation: r.record.observations[0] ?? null,
      }),
    };
  }

  // ---------- "Gửi ngay" / "Gửi lại" ----------

  async sendNow(tenantId: string, branchId: string, actorId: string, id: string, meta: RequestMeta): Promise<VaccinationSubmissionActionResponse> {
    const { row, settings } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const found = await this.repository.findById(tx, tenantId, id, branchId);
      if (!found) throw new NotFoundException('Không tìm thấy mũi tiêm này ở chi nhánh đang làm việc.');
      const current = await this.settingsRepository.getSettings(tx, tenantId);
      if (!current.enabled || !current.sendEnabled) throw new VaccinationInteropSendDisabledError();
      if (found.status === 'SENT' || found.status === 'AMENDED') throw new VaccinationSubmissionNotSendableError('STATE');
      if (!(await this.repository.claimOne(tx, tenantId, branchId, id, INTEROP_SEND_LEASE_MINUTES))) throw new VaccinationSubmissionNotSendableError('BUSY');
      return { row: found, settings: current };
    });
    const result = await this.process(tenantId, actorId, row, settings);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'vaccination_interop.submission_retried',
        entityType: 'vaccination_submission',
        entityId: id,
        afterJson: { outcome: result.outcome },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      const after = await this.repository.findById(tx, tenantId, id, branchId);
      if (!after) throw new NotFoundException();
      return { row: this.toRow(after), outcome: result.outcome, message: result.message };
    });
  }

  // ---------- Bộ gửi nền ----------

  async runDueForAllTenants(): Promise<number> {
    const tenants = await this.prisma.tenant.findMany({ where: { deletedAt: null }, select: { id: true } });
    let processed = 0;
    for (const { id } of tenants) {
      try {
        processed += await this.runDueForTenant(id);
      } catch (err) {
        this.logger.error(`Bộ gửi mũi tiêm lỗi ở công ty ${id}: ${err instanceof Error ? err.name : 'không rõ'}`);
      }
    }
    return processed;
  }

  async runDueForTenant(tenantId: string): Promise<number> {
    const { settings, packOn } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({
      settings: await this.settingsRepository.getSettings(tx, tenantId),
      packOn: (await readEnabledModulePacks(tx, tenantId)).includes('vaccination'),
    }));
    if (!packOn || !settings.enabled || !settings.sendEnabled) return 0;
    const deadline = Date.now() + MAX_RUN_MS;
    const skipBranches: string[] = [];
    let processed = 0;
    while (processed < MAX_PER_RUN && Date.now() < deadline) {
      const row = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
        const id = await this.repository.claimNext(tx, tenantId, skipBranches, INTEROP_SEND_LEASE_MINUTES);
        return id ? this.repository.findById(tx, tenantId, id) : null;
      });
      if (!row) break;
      processed += 1;
      const { stop } = await this.process(tenantId, SYSTEM_ACTOR_ID, row, settings);
      if (stop === 'TENANT') break;
      if (stop === 'BRANCH') skipBranches.push(row.branchId);
    }
    return processed;
  }

  // ---------- Xử lý một mũi đã giữ ----------

  private async process(tenantId: string, actorId: string, row: SubmissionRow, settings: VaccinationInteropSettings): Promise<ProcessResult> {
    try {
      return await this.processUnsafe(tenantId, actorId, row, settings);
    } catch (err) {
      this.logger.error(`Gửi mũi tiêm ${row.id} lỗi hệ thống: ${err instanceof Error ? err.name : 'không rõ'}`);
      return this.hold(tenantId, actorId, row, 'NOT_READY', 'Lỗi hệ thống khi gửi mũi tiêm, sẽ thử lại sau.');
    }
  }

  private async processUnsafe(tenantId: string, actorId: string, row: SubmissionRow, settings: VaccinationInteropSettings): Promise<ProcessResult> {
    const { subject, dose } = this.inputsOf(row);
    const missing = missingImmunizationSubject(subject).length + missingImmunizationDose(dose).length;
    if (missing > 0) return this.hold(tenantId, actorId, row, 'NOT_READY', `Chưa gửi được vì thiếu ${missing} mục thông tin. Bổ sung rồi gửi lại.`, { errors: [] });

    let auth = await this.interop.ensureToken(tenantId, actorId, row.branchId, settings);
    if (auth.kind === 'ok') {
      const payload = buildImmunizationPayload(subject, dose, auth.facilityName);
      let call = await this.gateway.submitVaccination(immunizationEndpoint(settings), auth.token, payload);
      if (call.kind === 'unauthorized') {
        auth = await this.interop.ensureToken(tenantId, actorId, row.branchId, settings, true);
        if (auth.kind === 'ok') call = await this.gateway.submitVaccination(immunizationEndpoint(settings), auth.token, payload);
      }
      if (auth.kind === 'ok') {
        if (call.kind === 'unreachable') return this.afterUnreachable(tenantId, actorId, row, `Chưa kết nối được hệ thống tiêm chủng quốc gia: ${call.message}.`);
        const done = { attempts: row.attempts + 1, lastAttemptAt: new Date(), nextAttemptAt: null };
        if (call.kind === 'ok') {
          await this.finish(tenantId, actorId, row, { ...done, status: 'SENT', lastHttpStatus: 200, errors: [], sentAt: done.lastAttemptAt });
          return { outcome: 'SENT', message: 'Hệ thống tiêm chủng quốc gia đã nhận mũi tiêm.' };
        }
        const status = call.kind === 'rejected' ? call.status : 401;
        const errors = call.errors.length > 0 ? call.errors : [`Hệ thống tiêm chủng quốc gia từ chối mũi tiêm (mã ${status}).`];
        await this.finish(tenantId, actorId, row, { ...done, status: 'FAILED', lastHttpStatus: status, errors, sentAt: null });
        return { outcome: 'REJECTED', message: 'Hệ thống tiêm chủng quốc gia từ chối mũi tiêm. Xem lỗi, sửa thông tin rồi bấm "Gửi lại".' };
      }
    }
    if (auth.kind === 'wait') {
      return this.hold(tenantId, actorId, row, 'NOT_READY', 'Phiên đăng nhập hệ thống quốc gia vừa hết hiệu lực, chờ đủ 15 phút để đăng nhập lại.', { until: auth.until, stop: 'BRANCH' });
    }
    if (auth.outcome === 'UNREACHABLE') return this.afterUnreachable(tenantId, actorId, row, auth.message);
    // Thiếu tài khoản hoặc bị từ chối đăng nhập: lỗi của tài khoản chi nhánh, không phải của mũi tiêm.
    return this.hold(tenantId, actorId, row, 'NOT_CONFIGURED', auth.message, { stop: 'BRANCH' });
  }

  private async afterUnreachable(tenantId: string, actorId: string, row: SubmissionRow, message: string): Promise<ProcessResult> {
    const now = new Date();
    const attempts = row.attempts + 1;
    const decision = decideAfterAttempt('unreachable', attempts, Infinity, now);
    await this.finish(tenantId, actorId, row, {
      status: 'PENDING',
      attempts,
      lastAttemptAt: now,
      nextAttemptAt: decision.next === 'RETRY' ? decision.at : null,
      lastHttpStatus: null,
      errors: [message],
      sentAt: null,
    });
    return { outcome: 'UNREACHABLE', message, stop: 'TENANT' };
  }

  /** Giữ "Chờ gửi" và hẹn xem lại, không tính là lần thử. */
  private async hold(
    tenantId: string,
    actorId: string,
    row: SubmissionRow,
    outcome: Outcome,
    message: string,
    opts: { errors?: string[]; until?: Date; stop?: ProcessResult['stop'] } = {},
  ): Promise<ProcessResult> {
    await this.finish(tenantId, actorId, row, {
      status: 'PENDING',
      attempts: row.attempts,
      lastAttemptAt: row.lastAttemptAt,
      nextAttemptAt: opts.until ?? new Date(Date.now() + INTEROP_NOT_READY_RECHECK_MINUTES * 60_000),
      lastHttpStatus: row.lastHttpStatus,
      errors: opts.errors ?? [message],
      sentAt: null,
    });
    return { outcome, message, stop: opts.stop };
  }

  /** Ghi kết quả; đã gửi hoặc bị từ chối thì ghi nhật ký, không có dữ liệu bệnh nhân. */
  private finish(tenantId: string, actorId: string, row: SubmissionRow, outcome: SubmissionOutcome): Promise<void> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.repository.release(tx, tenantId, actorId, row, outcome);
      if (outcome.status === 'PENDING') return;
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: outcome.status === 'SENT' ? 'vaccination_interop.submission_sent' : 'vaccination_interop.submission_failed',
        entityType: 'vaccination_submission',
        entityId: row.id,
        afterJson: { recordId: row.recordId, attempts: outcome.attempts, httpStatus: outcome.lastHttpStatus },
      });
    });
  }

  private encryptionKey(): string {
    return this.configService.getOrThrow<string>('ENCRYPTION_KEY');
  }
}
