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
  VaccineIntervalUnit,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { VaccinePackRepository, type VaccineDoseRuleRow, type VaccinePackSaleRow } from './vaccine-pack.repository';
import { doseCountsOf, fromDateOnly, toDateOnly, toPatientVaccinePack } from './vaccine-pack-detail';

/** `YYYY-MM-DD` → `dd/MM/yyyy` cho câu báo lỗi. */
const vnDate = (date: string) => date.split('-').reverse().join('/');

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
      const plan = await this.plan(tx, tenantId, branchId, packId, itemId, plannedDate);
      return { blockedReason: plan.blockedReason, changes: plan.changes };
    });
  }

  async reschedule(tenantId: string, branchId: string, actorId: string, packId: string, itemId: string, dto: RescheduleVaccinePackDoseRequest, meta: RequestMeta): Promise<PatientVaccinePack> {
    const { vaccinePackHoldDays } = await this.vaccinationSettings(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const plan = await this.plan(tx, tenantId, branchId, packId, itemId, dto.plannedDate);
      if (plan.blockedReason !== null) throw new BadRequestException(plan.blockedReason);
      if (plan.changes.length === 0) throw new BadRequestException('Ngày mới trùng ngày dự kiến đang ghi.');
      if (plan.row.version !== dto.version) throw new ConcurrentModificationError();
      if ((await this.packs.bumpPaidVersion(tx, tenantId, branchId, packId, dto.version, actorId)) === 0) throw new ConcurrentModificationError();
      await this.packs.setPlannedDates(
        tx,
        tenantId,
        packId,
        plan.raw.map((c) => ({ id: c.key, plannedDate: fromDateOnly(c.to), isManual: c.isManual })),
        actorId,
      );
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'vaccine_pack.dose_rescheduled',
        entityType: 'vaccine_pack',
        entityId: packId,
        beforeJson: { items: plan.raw.map((c) => ({ itemId: c.key, plannedDate: c.from })) },
        afterJson: { items: plan.raw.map((c) => ({ itemId: c.key, plannedDate: c.to, isManual: c.isManual })), reason: dto.reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return this.loadPatientPack(tx, tenantId, branchId, packId, vaccinePackHoldDays);
    });
  }

  // ---------- nội bộ ----------

  /** Kiểm gói/mũi rồi tính các mũi đổi ngày bằng luật thuần ở core. */
  private async plan(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    packId: string,
    itemId: string,
    plannedDate: string,
  ): Promise<{ row: VaccinePackSaleRow; blockedReason: string | null; raw: VaccinePackDateChange[]; changes: RescheduleVaccinePackDosePreview['changes'] }> {
    const row = await this.packs.findSaleDetail(tx, tenantId, branchId, packId);
    if (!row) throw new NotFoundException('Không tìm thấy gói tiêm này ở chi nhánh đang làm việc.');
    const target = row.items.find((i) => i.id === itemId);
    if (!target) throw new NotFoundException('Không tìm thấy mũi này trong gói.');
    if (row.status !== 'PAID') throw new VaccinePackStateError();
    const today = getVietnamDateString();
    const expiresOn = row.expiresOn ? toDateOnly(row.expiresOn) : null;
    const blocked = (reason: string) => ({ row, blockedReason: reason, raw: [], changes: [] });
    if (expiresOn && expiresOn < today) return blocked(`Gói đã hết hạn dùng từ ${vnDate(expiresOn)}, không đổi ngày được.`);
    if (!row.patient) throw new VaccinePackStateError();

    const rules = await this.packs.findDoseRules(tx, tenantId, [...new Set(row.items.map((i) => i.vaccineId))]);
    const ruleOf = new Map<string, VaccineDoseRuleRow>(rules.map((r) => [`${r.vaccineId}#${r.doseNo}`, r]));
    const items: VaccinePackRescheduleItem[] = row.items.map((item) => {
      const rule = ruleOf.get(`${item.vaccineId}#${item.doseNo}`);
      return {
        key: item.id,
        vaccineId: item.vaccineId,
        doseNo: item.doseNo,
        minAge: rule ? { value: rule.minAgeValue, unit: rule.minAgeUnit as DoseAgeBound['unit'] } : null,
        minInterval: rule?.minIntervalValue != null && rule.minIntervalUnit != null ? { value: rule.minIntervalValue, unit: rule.minIntervalUnit as VaccineIntervalUnit } : null,
        date: item.plannedDate ? toDateOnly(item.plannedDate) : today,
        isManual: item.plannedDateIsManual,
      };
    });
    const result = rescheduleVaccinePackDose({ dob: toDateOnly(row.patient.dob), today, expiresOn, items, targetKey: itemId, newDate: plannedDate });
    const doseCounts = doseCountsOf(rules);
    const label = (id: string) => {
      const item = row.items.find((i) => i.id === id);
      return item ? `${item.vaccine.name} mũi ${item.doseNo}/${doseCounts.get(item.vaccineId) ?? item.doseNo}` : '';
    };
    if (!result.ok) {
      return blocked(
        result.reason === 'TOO_EARLY'
          ? `Mũi này sớm nhất ngày ${vnDate(result.earliest)} (theo tuổi tối thiểu, khoảng cách với mũi trước và hôm nay).`
          : `${label(result.key)} sẽ rơi vào ${vnDate(result.date)}, sau hạn dùng gói (${vnDate(expiresOn ?? result.date)}).`,
      );
    }
    return {
      row,
      blockedReason: null,
      raw: result.changes,
      changes: result.changes.map((c) => {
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
