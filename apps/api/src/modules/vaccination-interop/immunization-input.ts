import type { Patient, PatientImmunizationProfile } from '@prisma/client';
import { getVietnamDateString, parentRoleOf, type ImmunizationAddress, type ImmunizationDoseInput, type ImmunizationSubjectInput } from '@nexamed/core';
import { EMPTY_IMMUNIZATION_PLACE, immunizationPlaceSchema, type ImmunizationParent, type ImmunizationPlace, type PatientAddress } from '@nexamed/shared';
import { tryDecryptPii } from '../../infrastructure/crypto/pii-encryption';

const text = (v: string | null | undefined) => v?.trim() || null;

export function readPlace(json: unknown): ImmunizationPlace {
  const parsed = immunizationPlaceSchema.safeParse(json);
  return parsed.success ? parsed.data : EMPTY_IMMUNIZATION_PLACE;
}

/** Nơi ở hiện tại theo địa chỉ hồ sơ (mã danh mục tỉnh, xã). */
export function currentAddress(patient: Pick<Patient, 'addressJson'>): ImmunizationAddress {
  const a = (patient.addressJson as PatientAddress | null) ?? {};
  return { provinceCode: a.province ?? null, wardCode: a.ward ?? null, detail: text([a.street, a.neighborhood].filter(Boolean).join(', ')) };
}

const decrypt = (value: Uint8Array | null, key: string) => (value ? tryDecryptPii(Buffer.from(value), key) : null);
const NOBODY: ImmunizationParent = { fullName: null, birthYear: null, nationalId: null };

/** Bố, mẹ: theo khối tiêm chủng đã lưu; chưa lưu lần nào thì lấy sẵn tên người thân ở hồ sơ. */
export function parentsOf(patient: Patient, profile: PatientImmunizationProfile | null, key: string): { father: ImmunizationParent; mother: ImmunizationParent } {
  if (profile) {
    return {
      father: { fullName: profile.fatherName, birthYear: profile.fatherBirthYear, nationalId: decrypt(profile.fatherNationalIdEnc, key) },
      mother: { fullName: profile.motherName, birthYear: profile.motherBirthYear, nationalId: decrypt(profile.motherNationalIdEnc, key) },
    };
  }
  const role = parentRoleOf(patient.relativeRelationship);
  const relative = { ...NOBODY, fullName: text(patient.relativeFullName) };
  return { father: role === 'father' ? relative : NOBODY, mother: role === 'mother' ? relative : NOBODY };
}

/** Dữ liệu bệnh nhân để kiểm thiếu và dựng gói gửi, luôn lấy từ hồ sơ hiện tại. */
export function toSubjectInput(patient: Patient, profile: PatientImmunizationProfile | null, key: string): ImmunizationSubjectInput {
  const current = currentAddress(patient);
  const place = (json: unknown): ImmunizationAddress => {
    const p = readPlace(json);
    return p.sameAsCurrent ? current : p;
  };
  return {
    nationalId: decrypt(patient.nationalIdEnc, key),
    fullName: patient.fullName,
    dob: patient.dob.toISOString().slice(0, 10),
    gender: patient.gender,
    ethnicity: patient.ethnicity,
    nationality: patient.nationality,
    current,
    permanent: place(profile?.permanentAddress),
    hometown: place(profile?.hometown),
    birth: place(profile?.birthPlace),
    birthRegistration: place(profile?.birthRegistrationPlace),
    ...parentsOf(patient, profile, key),
    guardianName: parentRoleOf(patient.relativeRelationship) ? null : text(patient.relativeFullName),
  };
}

const REACTION_LABELS: Record<string, string> = { MILD: 'Phản ứng nhẹ', SEVERE: 'Phản ứng nặng' };

export interface DoseSource {
  doseNo: number;
  administeredAt: Date;
  batchNo: string | null;
  productName: string | null;
  vaccine: { name: string; interopName: string | null; interopAntigen: string | null };
  observation: { reaction: string; reactionNote: string | null } | null;
}

export function toDoseInput(d: DoseSource): ImmunizationDoseInput {
  const reaction = d.observation && REACTION_LABELS[d.observation.reaction];
  return {
    interopName: d.vaccine.interopName,
    productName: d.productName,
    vaccineName: d.vaccine.name,
    antigen: d.vaccine.interopAntigen,
    administeredDate: getVietnamDateString(d.administeredAt),
    doseNo: d.doseNo,
    batchNo: d.batchNo,
    reaction: reaction ? [reaction, text(d.observation?.reactionNote)].filter(Boolean).join(': ') : null,
  };
}
