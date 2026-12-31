import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AbortionRecordConflictError, ConcurrentModificationError, PatientAlreadyMergedError, getVietnamDateString } from '@nexamed/core';
import type { MergePatientsRequest, MergePatientsResponse } from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { PatientRepository } from './patient.repository';
import { PatientAllergenRepository } from './patient-allergen.repository';
import { PatientConditionRepository } from './patient-condition.repository';
import { PatientFamilyHistoryRepository, type FamilyHistoryRowInput } from './patient-family-history.repository';
import { PatientBirthHistoryRepository } from './patient-birth-history.repository';
import { PatientObgynHistoryRepository } from './patient-obgyn-history.repository';
import { PatientImmunizationProfileRepository } from './patient-immunization-profile.repository';
import { PatientInsuranceCardRepository } from './patient-insurance-card.repository';
import { EncounterRepository } from '../encounter/encounter.repository';
import { AbortionRecordRepository } from '../abortion-record/abortion-record.repository';
import { CervicalScreeningRepository } from '../gyn-care/cervical-screening.repository';
import { ContraceptiveRepository } from '../gyn-care/contraceptive.repository';
import { GynFollowUpRepository } from '../gyn-care/gyn-follow-up.repository';
import { ProcedureRecordRepository } from '../gyn-care/procedure-record.repository';
import { CareEpisodeRepository } from '../care-episode/care-episode.repository';
import { PatientExternalMedicationRepository } from '../encounter/patient-external-medication.repository';
import { PatientDocumentRepository } from '../patient-document/patient-document.repository';
import { InvoiceRepository } from '../billing/invoice.repository';
import { MaternityPackRepository } from '../maternity-pack/maternity-pack.repository';
import { VaccinePackRepository } from '../vaccine/vaccine-pack.repository';
import { VaccinationRecordRepository } from '../vaccine/vaccination-record.repository';
import { PatientWalletRepository } from '../patient-wallet/patient-wallet.repository';

/**
 * Gộp hồ sơ trùng (S5-06, PAT-04) — module điều phối riêng (`patient-merge.module.ts`), không
 * gộp chung vào `PatientService` vì đây là use case khác hẳn CRUD hồ sơ, chạm nhiều bảng thuộc
 * cả `patient` lẫn `encounter`. Chuyển `encounter` + 3 bảng tiền sử có cấu trúc (đã hỏi và chốt
 * với chủ dự án), về sau thêm thẻ BHYT, tiền sử sinh, thuốc ngoài, Hình ảnh & Tài liệu, hoá đơn
 * "Gói tiêm" + gói đã bán (#341), ví tạm ứng (`mergeWallet`) sang hồ sơ đích — KHÔNG đụng field nào khác (địa chỉ/SĐT/ghi chú...) của
 * hồ sơ đích, KHÔNG đụng `appointment.patientId`.
 */
@Injectable()
export class PatientMergeService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly patientRepository: PatientRepository,
    private readonly patientAllergenRepository: PatientAllergenRepository,
    private readonly patientConditionRepository: PatientConditionRepository,
    private readonly patientFamilyHistoryRepository: PatientFamilyHistoryRepository,
    private readonly insuranceCardRepository: PatientInsuranceCardRepository,
    private readonly birthHistoryRepository: PatientBirthHistoryRepository,
    private readonly obgynHistoryRepository: PatientObgynHistoryRepository,
    private readonly immunizationProfileRepository: PatientImmunizationProfileRepository,
    private readonly encounterRepository: EncounterRepository,
    private readonly careEpisodeRepository: CareEpisodeRepository,
    private readonly abortionRecordRepository: AbortionRecordRepository,
    private readonly screeningRepository: CervicalScreeningRepository,
    private readonly contraceptiveRepository: ContraceptiveRepository,
    private readonly procedureRepository: ProcedureRecordRepository,
    private readonly gynFollowUpRepository: GynFollowUpRepository,
    private readonly externalMedicationRepository: PatientExternalMedicationRepository,
    private readonly documentRepository: PatientDocumentRepository,
    private readonly invoiceRepository: InvoiceRepository,
    private readonly vaccinePackRepository: VaccinePackRepository,
    private readonly maternityPackRepository: MaternityPackRepository,
    private readonly vaccinationRecordRepository: VaccinationRecordRepository,
    private readonly walletRepository: PatientWalletRepository,
  ) {}

  async mergePatients(tenantId: string, actorId: string, dto: MergePatientsRequest, meta: RequestMeta): Promise<MergePatientsResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const [source, target] = await Promise.all([
        this.patientRepository.findById(tx, tenantId, dto.sourceId),
        this.patientRepository.findById(tx, tenantId, dto.targetId),
      ]);
      if (!source || !target) {
        throw new NotFoundException();
      }
      if (source.mergedIntoId !== null || target.mergedIntoId !== null) {
        throw new PatientAlreadyMergedError();
      }
      const walletOutcome = await this.mergeWallet(tx, tenantId, actorId, source, target, meta);

      // Hoá đơn CÓ lượt khám đi theo lượt khám (FK 4 cột ON UPDATE CASCADE); hoá đơn "Gói tiêm" (không lượt khám) và gói đã bán chuyển riêng (#341) —
      // gói đi theo người bệnh, mọi chi nhánh bán, mọi trạng thái (tiền vẫn thuộc chi nhánh đã thu).
      // Hồ sơ dài hạn (#359) chuyển TRƯỚC: lượt khám đang gắn đi theo hồ sơ (khoá ngoại 3 cột), các lượt còn lại chuyển ở bước sau.
      const movedCareEpisodes = await this.careEpisodeRepository.moveAll(tx, tenantId, dto.sourceId, dto.targetId, actorId, new Date(getVietnamDateString()));
      const movedEncounterCount = movedCareEpisodes.encounters + (await this.encounterRepository.reassignPatientId(tx, tenantId, dto.sourceId, dto.targetId, actorId));
      // Hồ sơ hạn chế (#367): câu báo không nêu tên hồ sơ vì người gộp thường không được xem.
      if (!(await this.abortionRecordRepository.moveAll(tx, tenantId, dto.sourceId, dto.targetId, actorId))) {
        throw new AbortionRecordConflictError('Cả hai hồ sơ đều có thông tin hạn chế đang theo dõi. Nhờ bác sĩ điều trị kết thúc một bên rồi gộp lại.');
      }
      // Phụ khoa (#368): cả bốn bảng đi theo người bệnh, kể cả bản đã đính chính.
      for (const repository of [this.screeningRepository, this.contraceptiveRepository, this.procedureRepository, this.gynFollowUpRepository]) {
        await repository.moveAll(tx, tenantId, dto.sourceId, dto.targetId, actorId);
      }
      const movedPackInvoiceCount = await this.invoiceRepository.moveInvoicesWithoutEncounter(tx, tenantId, dto.sourceId, dto.targetId, actorId);
      const movedVaccinePackCount = await this.vaccinePackRepository.moveAll(tx, tenantId, dto.sourceId, dto.targetId, actorId);
      // Gói thai sản (#369): gói gắn thai kỳ đã đi theo hồ sơ thai kỳ ở trên, còn gói nháp chưa gắn thì chuyển ở đây.
      const movedMaternityPackCount = await this.maternityPackRepository.moveAll(tx, tenantId, dto.sourceId, dto.targetId, actorId);
      // Sổ tiêm (#341 lát 4c): mũi tại phòng khám đi theo lượt khám (FK 4 cột); mũi tiêm nơi khác không có lượt khám nên chuyển riêng.
      const movedExternalVaccinationCount = await this.vaccinationRecordRepository.moveExternal(tx, tenantId, dto.sourceId, dto.targetId, actorId);

      const [sourceAllergens, targetAllergens] = await Promise.all([
        this.patientAllergenRepository.listForPatient(tx, tenantId, dto.sourceId),
        this.patientAllergenRepository.listForPatient(tx, tenantId, dto.targetId),
      ]);
      const mergedAllergenIds = Array.from(new Set([...targetAllergens.map((a) => a.allergenId), ...sourceAllergens.map((a) => a.allergenId)]));

      const [sourceConditions, targetConditions] = await Promise.all([
        this.patientConditionRepository.listForPatient(tx, tenantId, dto.sourceId),
        this.patientConditionRepository.listForPatient(tx, tenantId, dto.targetId),
      ]);
      const mergedConditionCodes = Array.from(new Set([...targetConditions.map((c) => c.icd10Code), ...sourceConditions.map((c) => c.icd10Code)]));

      const [sourceFamilyHistory, targetFamilyHistory] = await Promise.all([
        this.patientFamilyHistoryRepository.listForPatient(tx, tenantId, dto.sourceId),
        this.patientFamilyHistoryRepository.listForPatient(tx, tenantId, dto.targetId),
      ]);
      const mergedFamilyHistoryRows = mergeFamilyHistory(targetFamilyHistory, sourceFamilyHistory);

      await Promise.all([
        this.patientAllergenRepository.replaceForPatient(tx, tenantId, dto.targetId, actorId, mergedAllergenIds),
        this.patientAllergenRepository.replaceForPatient(tx, tenantId, dto.sourceId, actorId, []),
        this.patientConditionRepository.replaceForPatient(tx, tenantId, dto.targetId, actorId, mergedConditionCodes),
        this.patientConditionRepository.replaceForPatient(tx, tenantId, dto.sourceId, actorId, []),
        this.patientFamilyHistoryRepository.replaceForPatient(tx, tenantId, dto.targetId, actorId, mergedFamilyHistoryRows),
        this.patientFamilyHistoryRepository.replaceForPatient(tx, tenantId, dto.sourceId, actorId, []),
      ]);

      // Thẻ BHYT (S2-04, #243) — chuyển MỌI thẻ của hồ sơ nguồn sang hồ sơ đích (không mất thẻ; trùng số chỉ là cảnh báo mềm).
      const movedInsuranceCardCount = await this.insuranceCardRepository.moveAll(tx, tenantId, dto.sourceId, dto.targetId, actorId);

      // Tiền sử sinh (gói Nhi N1, #330) — mỗi bệnh nhân một dòng: chuyển sang hồ sơ đích CHỈ khi đích chưa có (đã có thì giữ của đích, bản nguồn vẫn nằm ở hồ sơ nguồn).
      const movedBirthHistory = await this.birthHistoryRepository.moveIfTargetEmpty(tx, tenantId, dto.sourceId, dto.targetId, actorId);

      // Tiền sử sản phụ khoa (#360) — cùng luật: đích đã có thì giữ của đích.
      const movedObgynHistory = await this.obgynHistoryRepository.moveIfTargetEmpty(tx, tenantId, dto.sourceId, dto.targetId, actorId);

      // Thông tin tiêm chủng quốc gia (#353) — cùng luật với tiền sử sinh: đích đã có thì giữ của đích.
      const movedImmunizationProfile = await this.immunizationProfileRepository.moveIfTargetEmpty(tx, tenantId, dto.sourceId, dto.targetId, actorId);

      // Thuốc đang dùng ngoài phòng khám (#338) — chuyển MỌI dòng sang hồ sơ đích: không để mất thuốc người bệnh đang dùng (kiểm tương tác khi kê đơn dựa vào đây).
      const movedExternalMedicationCount = await this.externalMedicationRepository.moveAll(tx, tenantId, dto.sourceId, dto.targetId, actorId);

      // Hình ảnh & Tài liệu (#299) — chuyển MỌI tệp và thư mục tự tạo sang hồ sơ đích (tab là nơi tổng hợp duy nhất, không để tệp mồ côi ở hồ sơ đã gộp).
      const movedDocumentCount = await this.documentRepository.moveAll(tx, tenantId, dto.sourceId, dto.targetId, actorId);

      const updatedCount = await this.patientRepository.updateIfVersionMatches(tx, tenantId, dto.sourceId, source.version, actorId, {
        mergedIntoId: dto.targetId,
      });
      if (updatedCount === 0) {
        throw new ConcurrentModificationError();
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'patient.merged',
        entityType: 'patient',
        entityId: dto.sourceId,
        afterJson: {
          mergedIntoId: dto.targetId,
          movedEncounterCount,
          movedCareEpisodeCount: movedCareEpisodes.episodes,
          closedCareEpisodeCount: movedCareEpisodes.closedOnMerge,
          movedPackInvoiceCount,
          movedVaccinePackCount,
          movedMaternityPackCount,
          movedExternalVaccinationCount,
          wallet: walletOutcome,
          movedInsuranceCardCount,
          movedDocumentCount,
          movedBirthHistory,
          movedObgynHistory,
          movedImmunizationProfile,
          movedExternalMedicationCount,
        },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return { sourceId: dto.sourceId, targetId: dto.targetId, movedEncounterCount };
    });
  }

  /**
   * Ví tạm ứng (chung cả công ty, 1 ví/bệnh nhân; docs/DECISIONS.md #342, #343): nguồn không có ví → bỏ qua; đích chưa có ví → chuyển
   * nguyên ví nguồn (số dư + lịch sử, không sinh phiếu tiền); cả hai có ví mà ví nguồn còn tiền → CHUYỂN SỐ DƯ sang ví đích (dòng
   * TRANSFER_OUT/TRANSFER_IN, không đụng két), ví đích đang khoá thì tự mở lại, ví nguồn về 0 và khoá; ví nguồn hết tiền → để lại hồ sơ
   * nguồn làm lịch sử. Mọi nhánh có ví nguồn đều khoá phiên bản ví để lượt nạp/trừ song song không lọt vào.
   */
  private async mergeWallet(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    source: { id: string; patientCode: string },
    target: { id: string; patientCode: string },
    meta: RequestMeta,
  ): Promise<{ outcome: 'NONE' | 'MOVED' | 'KEPT_ON_SOURCE' | 'TRANSFERRED'; transferredAmount?: string; targetReopened?: boolean }> {
    const [sourceWallet, targetWallet] = await Promise.all([
      this.walletRepository.findByPatientId(tx, tenantId, source.id),
      this.walletRepository.findByPatientId(tx, tenantId, target.id),
    ]);
    if (!sourceWallet) return { outcome: 'NONE' };
    const audit = (walletId: string, action: string, afterJson: Prisma.InputJsonObject) =>
      writeAuditLog(tx, tenantId, { actorId, action, entityType: 'patient_wallet', entityId: walletId, afterJson, ip: meta.ip, userAgent: meta.userAgent });

    if (!targetWallet || sourceWallet.balance <= 0n) {
      const count = await this.walletRepository.lockForMerge(tx, tenantId, sourceWallet.id, sourceWallet.version, actorId, targetWallet ? null : target.id);
      if (count === 0) {
        throw new ConcurrentModificationError();
      }
      if (targetWallet) return { outcome: 'KEPT_ON_SOURCE' };
      await audit(sourceWallet.id, 'patient_wallet.merge_moved', { fromPatientCode: source.patientCode, balance: sourceWallet.balance.toString() });
      return { outcome: 'MOVED' };
    }

    const amount = sourceWallet.balance;
    const targetReopened = targetWallet.status !== 'ACTIVE';
    const targetBalance = targetWallet.balance + amount;
    const sourceCount = await this.walletRepository.updateBalance(tx, tenantId, sourceWallet.id, sourceWallet.version, actorId, 0n, sourceWallet.status === 'ACTIVE' ? { closedAt: new Date() } : undefined);
    const targetCount = await this.walletRepository.updateBalance(tx, tenantId, targetWallet.id, targetWallet.version, actorId, targetBalance, targetReopened ? 'REOPEN' : undefined);
    if (sourceCount === 0 || targetCount === 0) {
      throw new ConcurrentModificationError();
    }
    await this.walletRepository.createTransaction(tx, tenantId, actorId, { walletId: sourceWallet.id, type: 'TRANSFER_OUT', amount, balanceAfter: 0n, transferWalletId: targetWallet.id });
    await this.walletRepository.createTransaction(tx, tenantId, actorId, { walletId: targetWallet.id, type: 'TRANSFER_IN', amount, balanceAfter: targetBalance, transferWalletId: sourceWallet.id });
    await audit(sourceWallet.id, 'patient_wallet.merge_transfer_out', { amount: amount.toString(), toPatientCode: target.patientCode });
    if (targetReopened) {
      await audit(targetWallet.id, 'patient_wallet.reopened', { status: 'ACTIVE', reason: 'MERGE', closedAt: targetWallet.closedAt?.toISOString() ?? null });
    }
    await audit(targetWallet.id, 'patient_wallet.merge_transfer_in', { amount: amount.toString(), fromPatientCode: source.patientCode });
    return { outcome: 'TRANSFERRED', transferredAmount: amount.toString(), targetReopened };
  }
}

interface FamilyHistoryRow {
  relation: FamilyHistoryRowInput['relation'];
  icd10Code: string;
  ageOfOnsetYears: number | null;
}

/** Union theo cặp `(relation, icd10Code)` — ưu tiên `ageOfOnsetYears` của dòng đã có ở hồ sơ đích khi trùng. */
function mergeFamilyHistory(target: FamilyHistoryRow[], source: FamilyHistoryRow[]): FamilyHistoryRowInput[] {
  const key = (r: FamilyHistoryRow) => `${r.relation}:${r.icd10Code}`;
  const map = new Map<string, FamilyHistoryRowInput>();
  for (const row of target) {
    map.set(key(row), { relation: row.relation, icd10Code: row.icd10Code, ageOfOnsetYears: row.ageOfOnsetYears ?? undefined });
  }
  for (const row of source) {
    if (!map.has(key(row))) {
      map.set(key(row), { relation: row.relation, icd10Code: row.icd10Code, ageOfOnsetYears: row.ageOfOnsetYears ?? undefined });
    }
  }
  return Array.from(map.values());
}
