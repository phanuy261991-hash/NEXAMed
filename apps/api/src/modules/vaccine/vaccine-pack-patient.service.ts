import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  BRANCH_DIRECTORY_PORT,
  CLINIC_CONFIG_READER_PORT,
  ConcurrentModificationError,
  getVietnamDateString,
  rescheduleVaccinePackDose,
  VaccinePackStateError,
  type BranchDirectoryPort,
  type ClinicConfigReaderPort,
  type VaccinePackDateChange,
  type VaccinePackRescheduleItem,
} from '@nexamed/core';
import type {
  DoseAgeBound,
  ListPatientVaccinePacksResponse,
  PatientVaccinePack,
  RescheduleVaccinePackDosePreview,
  RescheduleVaccinePackDoseRequest,
  RescheduleVaccineAppointmentRequest,
  RescheduleVaccineAppointmentResponse,
  VaccineIntervalUnit,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { VaccinePackRepository, type VaccineDoseRuleRow, type VaccinePackSaleRow } from './vaccine-pack.repository';
import { doseCountsOf, fromDateOnly, toDateOnly, toPatientVaccinePack } from './vaccine-pack-detail';
import { vnDate } from './vaccination-order.helpers';
import { VaccinePackAppointmentService } from './vaccine-pack-appointment.service';

type DosePlan = { row: VaccinePackSaleRow; blockedReason: string | null; raw: VaccinePackDateChange[]; changes: RescheduleVaccinePackDosePreview['changes'] };

/** `YYYY-MM-DD` → `dd/MM/yyyy` cho câu báo lỗi. */

/**
 * "Gói tiêm đã mua" ở hồ sơ bệnh nhân + "Đổi ngày" một mũi (docs/DECISIONS.md #341 lát 3b mục 5b, mockup I).
 * Xem: quyền `vaccine_pack.read`, gói của MỌI chi nhánh (đi theo người bệnh), tiền của chi nhánh người xem không được gán thì che.
 * Đổi ngày: quyền `vaccine_pack.sell`, chỉ gói ĐÃ THU còn hạn của chi nhánh đang làm việc (chi nhánh khác → 404); bắt buộc lý do, ghi nhật ký.
 * Một request = MỘT transaction: danh bạ chi nhánh (port tự mở transaction) đọc TRƯỚC.
 */
@Injectable()
export class VaccinePackPatientService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly packs: VaccinePackRepository,
    @Inject(BRANCH_DIRECTORY_PORT) private readonly branchDirectory: BranchDirectoryPort,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfig: ClinicConfigReaderPort,
    private readonly appointments: VaccinePackAppointmentService,
  ) {}

  /** Cấu hình Tiêm chủng (số ngày giữ, "Sắp đến") — port tự mở transaction nên người gọi đọc TRƯỚC khi mở transaction ghi. */
  vaccinationSettings(tenantId: string) {
    return this.clinicConfig.getVaccinationSettings(tenantId);
  }

  async listForPatient(tenantId: string, actorId: string, patientId: string): Promise<ListPatientVaccinePacksResponse> {
    const [assignedBranchIds, multiBranch, settings] = await Promise.all([
      this.branchDirectory.listAssignedBranchIds(tenantId, actorId),
      this.branchDirectory.isMultiBranch(tenantId),
      this.vaccinationSettings(tenantId),
    ]);
    const assigned = new Set(assignedBranchIds);
    const { rows, rules, names, latestWeightGram, changes } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rows = await this.packs.listForPatient(tx, tenantId, patientId);
      return {
        rows,
        changes: await this.packs.listChangesForPacks(tx, tenantId, rows.map((r) => r.id)),
        rules: await this.packs.findDoseRules(tx, tenantId, [...new Set(rows.flatMap((r) => r.items.map((i) => i.vaccineId)))]),
        names: await this.packs.findUserNames(tx, tenantId, rows.map((r) => r.createdBy)),
        latestWeightGram: rows.length > 0 ? await this.packs.findLatestWeightGram(tx, tenantId, patientId) : null,
      };
    });
    const doseCounts = doseCountsOf(rules);
    return {
      items: rows.map((row) =>
        toPatientVaccinePack(row, { doseCounts, sellerName: names.get(row.createdBy) ?? '', latestWeightGram, holdDays: settings.vaccinePackHoldDays }, changes, !assigned.has(row.branchId)),
      ),
      multiBranch,
      doseSoonDays: settings.vaccineDoseSoonDays,
    };
  }

  /** Xem trước "Đổi ngày": lý do chặn hoặc các mũi sẽ đổi (mũi đang đổi + mũi sau bị lùi). Không ghi gì. */
  async previewReschedule(tenantId: string, branchId: string, packId: string, itemId: string, plannedDate: string): Promise<RescheduleVaccinePackDosePreview> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const plan = await this.plan(tx, tenantId, branchId, packId, [itemId], plannedDate);
      return { blockedReason: plan.blockedReason, changes: plan.changes };
    });
  }

  async reschedule(tenantId: string, branchId: string, actorId: string, packId: string, itemId: string, dto: RescheduleVaccinePackDoseRequest, meta: RequestMeta): Promise<PatientVaccinePack> {
    const { vaccinePackHoldDays } = await this.vaccinationSettings(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const plan = await this.plan(tx, tenantId, branchId, packId, [itemId], dto.plannedDate);
      if (plan.blockedReason !== null) throw new BadRequestException(plan.blockedReason);
      if (plan.changes.length === 0) throw new BadRequestException('Ngày mới trùng ngày dự kiến đang ghi.');
      if (plan.row.version !== dto.version) throw new ConcurrentModificationError();
      await this.applyPlan(tx, tenantId, branchId, actorId, plan, dto.reason, meta);
      return this.loadPatientPack(tx, tenantId, branchId, packId, vaccinePackHoldDays);
    });
  }

  /**
   * "Dời lịch" một lịch Tiêm chủng tự đặt ở màn Lịch hẹn = đổi ngày dự kiến MỌI mũi trên lịch đó (mockup T4): cùng luật, cùng lý do bắt buộc, quyền `vaccine_pack.sell`.
   * Mũi của nhiều gói (cùng bệnh nhân) thì lập kế hoạch riêng từng gói; một gói bị chặn thì chặn cả lần dời.
   */
  async previewAppointmentReschedule(tenantId: string, branchId: string, appointmentId: string, plannedDate: string): Promise<RescheduleVaccinePackDosePreview> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const { plans } = await this.planAppointment(tx, tenantId, branchId, appointmentId, plannedDate);
      const blocked = plans.find((p) => p.blockedReason !== null);
      return { blockedReason: blocked?.blockedReason ?? null, changes: blocked ? [] : plans.flatMap((p) => p.changes) };
    });
  }

  async rescheduleAppointment(tenantId: string, branchId: string, actorId: string, appointmentId: string, dto: RescheduleVaccineAppointmentRequest, meta: RequestMeta): Promise<RescheduleVaccineAppointmentResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const { plans, version, itemIds } = await this.planAppointment(tx, tenantId, branchId, appointmentId, dto.plannedDate);
      if (version !== dto.version) throw new ConcurrentModificationError();
      const blocked = plans.find((p) => p.blockedReason !== null);
      if (blocked) throw new BadRequestException(blocked.blockedReason);
      if (plans.every((p) => p.changes.length === 0)) throw new BadRequestException('Ngày mới trùng ngày hẹn đang ghi.');
      let newAppointmentId: string | null = null;
      for (const plan of plans) {
        if (plan.changes.length === 0) continue;
        // Mũi trên lịch đang dời đi trước để id trả về là lịch của ngày mới.
        const ordered = [...plan.raw].sort((a, b) => Number(!itemIds.has(a.key)) - Number(!itemIds.has(b.key)));
        newAppointmentId ??= await this.applyPlan(tx, tenantId, branchId, actorId, { ...plan, raw: ordered }, dto.reason, meta);
      }
      return { appointmentId: newAppointmentId };
    });
  }

  /** Ghi ngày mới + chuyển lịch hẹn của mũi + nhật ký. Trả id lịch hẹn của ngày mới (mũi đầu tiên đang có lịch). */
  private async applyPlan(tx: Prisma.TransactionClient, tenantId: string, branchId: string, actorId: string, plan: DosePlan, reason: string, meta: RequestMeta): Promise<string | null> {
    const packId = plan.row.id;
    if ((await this.packs.bumpPaidVersion(tx, tenantId, branchId, packId, plan.row.version, actorId)) === 0) throw new ConcurrentModificationError();
    await this.packs.setPlannedDates(
      tx,
      tenantId,
      packId,
      plan.raw.map((c) => ({ id: c.key, plannedDate: fromDateOnly(c.to), isManual: c.isManual })),
      actorId,
    );
    const newAppointmentId = await this.appointments.moveItems(tx, tenantId, packId, plan.raw.map((c) => ({ itemId: c.key, to: c.to })), actorId);
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'vaccine_pack.dose_rescheduled',
      entityType: 'vaccine_pack',
      entityId: packId,
      beforeJson: { items: plan.raw.map((c) => ({ itemId: c.key, plannedDate: c.from })) },
      afterJson: { items: plan.raw.map((c) => ({ itemId: c.key, plannedDate: c.to, isManual: c.isManual })), reason },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return newAppointmentId;
  }

  /** Mũi trên lịch hẹn (chi nhánh đang làm việc, lịch còn "Đã đặt") → kế hoạch đổi ngày theo từng gói. */
  private async planAppointment(tx: Prisma.TransactionClient, tenantId: string, branchId: string, appointmentId: string, plannedDate: string) {
    const items = await this.packs.findItemsOnAppointment(tx, tenantId, branchId, appointmentId);
    if (items.length === 0) throw new NotFoundException('Không tìm thấy lịch tiêm này ở chi nhánh đang làm việc.');
    const appointment = items[0]!.appointment!;
    if (appointment.status !== 'SCHEDULED') throw new VaccinePackStateError();
    const byPack = new Map<string, string[]>();
    for (const item of items) byPack.set(item.packId, [...(byPack.get(item.packId) ?? []), item.id]);
    const plans: DosePlan[] = [];
    for (const [packId, itemIds] of byPack) plans.push(await this.plan(tx, tenantId, branchId, packId, itemIds, plannedDate));
    return { plans, version: appointment.version, itemIds: new Set(items.map((i) => i.id)) };
  }

  // ---------- nội bộ ----------

  /** Kiểm gói/mũi rồi tính các mũi đổi ngày bằng luật thuần ở core. Nhiều mũi (Dời lịch tiêm) thì tính lần lượt trên kết quả của mũi trước. */
  private async plan(tx: Prisma.TransactionClient, tenantId: string, branchId: string, packId: string, itemIds: readonly string[], plannedDate: string): Promise<DosePlan> {
    const row = await this.packs.findSaleDetail(tx, tenantId, branchId, packId);
    if (!row) throw new NotFoundException('Không tìm thấy gói tiêm này ở chi nhánh đang làm việc.');
    if (itemIds.some((id) => !row.items.some((i) => i.id === id))) throw new NotFoundException('Không tìm thấy mũi này trong gói.');
    if (row.status !== 'PAID') throw new VaccinePackStateError();
    const today = getVietnamDateString();
    const expiresOn = row.expiresOn ? toDateOnly(row.expiresOn) : null;
    const blocked = (reason: string) => ({ row, blockedReason: reason, raw: [], changes: [] });
    if (expiresOn && expiresOn < today) return blocked(`Gói đã hết hạn dùng từ ${vnDate(expiresOn)}, không đổi ngày được.`);
    if (!row.patient) throw new VaccinePackStateError();

    // Mũi đã tiêm (#341 lát 4b) không đổi ngày; mũi sau tính khoảng cách từ ngày tiêm thật.
    const administered = await this.packs.findAdministeredAt(tx, tenantId, row.items.map((i) => i.id));
    if (itemIds.some((id) => administered.has(id))) return blocked('Mũi này đã tiêm, không đổi ngày được.');
    const rules = await this.packs.findDoseRules(tx, tenantId, [...new Set(row.items.map((i) => i.vaccineId))]);
    const ruleOf = new Map<string, VaccineDoseRuleRow>(rules.map((r) => [`${r.vaccineId}#${r.doseNo}`, r]));
    let items: VaccinePackRescheduleItem[] = row.items.map((item) => {
      const givenAt = administered.get(item.id);
      const rule = ruleOf.get(`${item.vaccineId}#${item.doseNo}`);
      return {
        key: item.id,
        vaccineId: item.vaccineId,
        doseNo: item.doseNo,
        minAge: rule ? { value: rule.minAgeValue, unit: rule.minAgeUnit as DoseAgeBound['unit'] } : null,
        minInterval: rule?.minIntervalValue != null && rule.minIntervalUnit != null ? { value: rule.minIntervalValue, unit: rule.minIntervalUnit as VaccineIntervalUnit } : null,
        date: givenAt ? getVietnamDateString(givenAt) : item.plannedDate ? toDateOnly(item.plannedDate) : today,
        isManual: givenAt ? true : item.plannedDateIsManual,
      };
    });
    const doseCounts = doseCountsOf(rules);
    const label = (id: string) => {
      const item = row.items.find((i) => i.id === id);
      return item ? `${item.vaccine.name} mũi ${item.doseNo}/${doseCounts.get(item.vaccineId) ?? item.doseNo}` : '';
    };
    const merged = new Map<string, VaccinePackDateChange>();
    for (const targetKey of itemIds) {
      const result = rescheduleVaccinePackDose({ dob: toDateOnly(row.patient.dob), today, expiresOn, items, targetKey, newDate: plannedDate });
      if (!result.ok) {
        return blocked(
          result.reason === 'TOO_EARLY'
            ? `${itemIds.length > 1 ? label(targetKey) : 'Mũi này'} sớm nhất ngày ${vnDate(result.earliest)} (theo tuổi tối thiểu, khoảng cách với mũi trước và hôm nay).`
            : `${label(result.key)} sẽ rơi vào ${vnDate(result.date)}, sau hạn dùng gói (${vnDate(expiresOn ?? result.date)}).`,
        );
      }
      for (const c of result.changes) merged.set(c.key, { ...c, from: merged.get(c.key)?.from ?? c.from });
      const next = new Map(result.changes.map((c) => [c.key, c]));
      items = items.map((i) => (next.has(i.key) ? { ...i, date: next.get(i.key)!.to, isManual: next.get(i.key)!.isManual } : i));
    }
    const raw = [...merged.values()].filter((c) => c.from !== c.to);
    return {
      row,
      blockedReason: null,
      raw,
      changes: raw.map((c) => {
        const item = row.items.find((i) => i.id === c.key)!;
        return { itemId: c.key, vaccineName: item.vaccine.name, doseNo: item.doseNo, doseCount: doseCounts.get(item.vaccineId) ?? item.doseNo, from: c.from, to: c.to };
      }),
    };
  }

  /** Gói ĐANG LÀM VIỆC ở chi nhánh (vừa ghi) dựng lại cho tab hồ sơ — người ghi luôn được gán chi nhánh nên không che tiền. */
  async loadPatientPack(tx: Prisma.TransactionClient, tenantId: string, branchId: string, packId: string, holdDays: number): Promise<PatientVaccinePack> {
    const row = await this.packs.findSaleDetail(tx, tenantId, branchId, packId);
    if (!row) throw new NotFoundException('Không tìm thấy gói tiêm này ở chi nhánh đang làm việc.');
    const rules = await this.packs.findDoseRules(tx, tenantId, [...new Set(row.items.map((i) => i.vaccineId))]);
    const names = await this.packs.findUserNames(tx, tenantId, [row.createdBy]);
    const latestWeightGram = row.patientId ? await this.packs.findLatestWeightGram(tx, tenantId, row.patientId) : null;
    const changes = await this.packs.listChangesForPacks(tx, tenantId, [row.id]);
    return toPatientVaccinePack(row, { doseCounts: doseCountsOf(rules), sellerName: names.get(row.createdBy) ?? '', latestWeightGram, holdDays }, changes, false);
  }
}
