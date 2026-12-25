import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Patient, PatientImmunizationProfile, Prisma } from '@prisma/client';
import {
  ConcurrentModificationError,
  ENCRYPTION_KEY_GUARD_PORT,
  missingImmunizationSubject,
  PatientAlreadyMergedError,
  PatientDuplicateNationalIdError,
  VaccinationInteropDisabledError,
  type EncryptionKeyGuardPort,
} from '@nexamed/core';
import type { ImmunizationPlace, ImmunizationProfileResponse, SaveImmunizationProfileRequest } from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { encryptPii, hashForLookup, tryDecryptPii } from '../../infrastructure/crypto/pii-encryption';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { PatientImmunizationProfileRepository, type ImmunizationProfileData } from '../patient/patient-immunization-profile.repository';
import { PatientRepository, type UpdatePatientData } from '../patient/patient.repository';
import { isNationalIdHashConflict } from '../patient/patient.service';
import { currentAddress, parentsOf, readPlace, toSubjectInput } from './immunization-input';
import { VaccinationInteropRepository } from './vaccination-interop.repository';
import { VaccinationSubmissionRepository } from './vaccination-submission.repository';

/** Khối "Thông tin tiêm chủng quốc gia" ở hồ sơ bệnh nhân (docs/DECISIONS.md #353), chung cả công ty. Số định danh, dân tộc, quốc tịch ghi thẳng vào hồ sơ bệnh nhân, không giữ bản thứ hai. */
@Injectable()
export class ImmunizationProfileService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly settings: VaccinationInteropRepository,
    private readonly patients: PatientRepository,
    private readonly profiles: PatientImmunizationProfileRepository,
    private readonly submissions: VaccinationSubmissionRepository,
    private readonly configService: ConfigService,
    @Inject(ENCRYPTION_KEY_GUARD_PORT) private readonly encryptionKeyGuard: EncryptionKeyGuardPort,
  ) {}

  get(tenantId: string, patientId: string): Promise<ImmunizationProfileResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.load(tx, tenantId, patientId));
  }

  async save(tenantId: string, actorId: string, patientId: string, dto: SaveImmunizationProfileRequest, meta: RequestMeta): Promise<ImmunizationProfileResponse> {
    if (dto.nationalId || dto.father.nationalId || dto.mother.nationalId) await this.encryptionKeyGuard.assertWritable(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const patient = await this.requirePatient(tx, tenantId, patientId);
      if (patient.mergedIntoId !== null) throw new PatientAlreadyMergedError();

      const patch = this.patientPatch(patient, dto);
      if (Object.keys(patch).length > 0) {
        let count: number;
        try {
          count = await this.patients.updateIfVersionMatches(tx, tenantId, patientId, dto.patientVersion, actorId, patch);
        } catch (err) {
          if (isNationalIdHashConflict(err)) throw new PatientDuplicateNationalIdError();
          throw err;
        }
        if (count === 0) throw new ConcurrentModificationError();
      }

      const existing = await this.profiles.findByPatient(tx, tenantId, patientId);
      if ((existing?.version ?? null) !== dto.profileVersion) throw new ConcurrentModificationError();
      const data = this.profileData(dto, existing);
      if (existing) {
        if ((await this.profiles.updateIfVersionMatches(tx, tenantId, existing.id, existing.version, actorId, data)) === 0) throw new ConcurrentModificationError();
      } else {
        await this.profiles.create(tx, tenantId, patientId, actorId, data);
      }
      await this.submissions.wakePatient(tx, tenantId, actorId, patientId);
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'patient_immunization_profile.saved',
        entityType: 'patient',
        entityId: patientId,
        // Chỉ ghi tên trường của hồ sơ bệnh nhân đã đổi, không ghi giá trị.
        afterJson: { created: !existing, changedPatientFields: Object.keys(patch).filter((k) => k !== 'nationalIdHash') },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return this.load(tx, tenantId, patientId);
    });
  }

  /** Chỉ các ô khác hồ sơ hiện tại. Số định danh đang lưu mà không giải mã được thì để trống không có nghĩa là xoá. */
  private patientPatch(patient: Patient, dto: SaveImmunizationProfileRequest): UpdatePatientData {
    const key = this.encryptionKey();
    const patch: UpdatePatientData = {};
    if (dto.ethnicity !== patient.ethnicity) patch.ethnicity = dto.ethnicity;
    if (dto.nationality !== patient.nationality) patch.nationality = dto.nationality;
    if (dto.nationalId !== this.decrypt(patient.nationalIdEnc)) {
      patch.nationalIdEnc = dto.nationalId ? encryptPii(dto.nationalId, key) : null;
      patch.nationalIdHash = dto.nationalId ? hashForLookup(dto.nationalId, key) : null;
    }
    return patch;
  }

  private profileData(dto: SaveImmunizationProfileRequest, existing: PatientImmunizationProfile | null): ImmunizationProfileData {
    const place = (p: ImmunizationPlace): Prisma.InputJsonObject => (p.sameAsCurrent ? { sameAsCurrent: true, provinceCode: null, wardCode: null, detail: null } : { ...p, detail: p.detail || null });
    // Giữ nguyên bản mã hoá khi giá trị không đổi (gồm cả bản không giải mã được và người dùng để trống).
    const idEnc = (value: string | null, old: Uint8Array | null | undefined) => (old && this.decrypt(old) === value ? Buffer.from(old) : value ? encryptPii(value, this.encryptionKey()) : null);
    return {
      permanentAddress: place(dto.permanent),
      hometown: place(dto.hometown),
      birthPlace: place(dto.birth),
      birthRegistrationPlace: place(dto.birthRegistration),
      fatherName: dto.father.fullName || null,
      fatherBirthYear: dto.father.birthYear,
      fatherNationalIdEnc: idEnc(dto.father.nationalId, existing?.fatherNationalIdEnc),
      motherName: dto.mother.fullName || null,
      motherBirthYear: dto.mother.birthYear,
      motherNationalIdEnc: idEnc(dto.mother.nationalId, existing?.motherNationalIdEnc),
    };
  }

  private async load(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<ImmunizationProfileResponse> {
    const patient = await this.requirePatient(tx, tenantId, patientId);
    const profile = await this.profiles.findByPatient(tx, tenantId, patientId);
    const key = this.encryptionKey();
    return {
      patientId,
      patientVersion: patient.version,
      profileVersion: profile?.version ?? null,
      nationalId: this.decrypt(patient.nationalIdEnc),
      ethnicity: patient.ethnicity,
      nationality: patient.nationality,
      current: currentAddress(patient),
      permanent: readPlace(profile?.permanentAddress),
      hometown: readPlace(profile?.hometown),
      birth: readPlace(profile?.birthPlace),
      birthRegistration: readPlace(profile?.birthRegistrationPlace),
      ...parentsOf(patient, profile, key),
      missing: missingImmunizationSubject(toSubjectInput(patient, profile, key)),
    };
  }

  /** Bệnh nhân lạ hoặc của công ty khác → 404; công tắc liên thông tắt → 409. */
  private async requirePatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<Patient> {
    const patient = await this.patients.findById(tx, tenantId, patientId);
    if (!patient) throw new NotFoundException('Không tìm thấy bệnh nhân.');
    if (!(await this.settings.getSettings(tx, tenantId)).enabled) throw new VaccinationInteropDisabledError();
    return patient;
  }

  private decrypt(value: Uint8Array | null): string | null {
    return value ? tryDecryptPii(Buffer.from(value), this.encryptionKey()) : null;
  }

  private encryptionKey(): string {
    return this.configService.getOrThrow<string>('ENCRYPTION_KEY');
  }
}
