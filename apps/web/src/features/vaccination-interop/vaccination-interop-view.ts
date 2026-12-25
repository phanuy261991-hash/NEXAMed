import type { ImmunizationParent, ImmunizationPlace, ImmunizationProfileResponse, SaveImmunizationProfileRequest, VaccinationInteropMissing, VaccinationSubmissionRow, VaccinationSubmissionStatus } from '@nexamed/shared';
import { formatClockTime, formatDateTimeVn, toVnDateAndTime } from '../../shared/format/time';
import type { StatusBadgeTone } from '../../shared/ui/StatusBadge';

/** Danh sách gửi và biểu mẫu thông tin tiêm chủng quốc gia (docs/DECISIONS.md #353). Hàm thuần, không phụ thuộc React. */

export const VACCINATION_SUBMISSION_LABEL: Record<VaccinationSubmissionStatus, string> = { NEEDS_INFO: 'Cần bổ sung', PENDING: 'Chờ gửi', FAILED: 'Lỗi', SENT: 'Đã gửi', AMENDED: 'Đính chính' };
export const VACCINATION_SUBMISSION_TONE: Record<VaccinationSubmissionStatus, StatusBadgeTone> = { NEEDS_INFO: 'warning', PENDING: 'info', FAILED: 'danger', SENT: 'success', AMENDED: 'neutral' };

/** Giờ nếu là hôm nay, ngày và giờ nếu khác ngày. */
export function shortTime(iso: string, now: Date = new Date()): string {
  return toVnDateAndTime(iso).date === toVnDateAndTime(now).date ? formatClockTime(iso) : formatDateTimeVn(iso);
}

/** Dòng nhỏ dưới nhãn trạng thái. */
export function submissionNote(row: Pick<VaccinationSubmissionRow, 'status' | 'missing' | 'attempts' | 'nextAttemptAt' | 'sentAt'>, sendEnabled: boolean, now: Date = new Date()): string | null {
  if (row.status === 'NEEDS_INFO') return `thiếu ${row.missing.length} mục`;
  if (row.status === 'SENT' && row.sentAt) return shortTime(row.sentAt, now);
  if (row.status === 'FAILED') return `thử ${row.attempts} lần`;
  if (row.status === 'PENDING' && sendEnabled && row.nextAttemptAt && new Date(row.nextAttemptAt).getTime() > now.getTime()) return `thử lại lúc ${shortTime(row.nextAttemptAt, now)}`;
  return null;
}

/** Có mục bổ sung được ở hồ sơ bệnh nhân; không thì chỉ còn mục nhập ở danh mục Vắc-xin. */
export const needsPatientInfo = (missing: readonly VaccinationInteropMissing[]) => missing.some((m) => m.scope === 'PATIENT');

/** "Số định danh cá nhân, dân tộc, nơi sinh": bỏ phần hướng dẫn trong ngoặc, viết thường chữ đầu từ mục thứ hai. */
export function joinMissing(missing: readonly VaccinationInteropMissing[]): string {
  return missing
    .map((m) => m.message.replace(/ \(.*$/, ''))
    .map((label, i) => (i === 0 ? label : label.charAt(0).toLowerCase() + label.slice(1)))
    .join(', ');
}

// ---------- Biểu mẫu "Thông tin tiêm chủng quốc gia" ----------

export const PLACE_KEYS = ['permanent', 'hometown', 'birth', 'birthRegistration'] as const;
export type PlaceKey = (typeof PLACE_KEYS)[number];
export const PLACE_LABEL: Record<'current' | PlaceKey, string> = { current: 'Nơi ở hiện tại', permanent: 'Nơi thường trú', hometown: 'Quê quán', birth: 'Nơi sinh', birthRegistration: 'Nơi khai sinh' };
export const PLACE_MISSING_CODE: Record<'current' | PlaceKey, string> = {
  current: 'CURRENT_ADDRESS',
  permanent: 'PERMANENT_ADDRESS',
  hometown: 'HOMETOWN',
  birth: 'BIRTH_PLACE',
  birthRegistration: 'BIRTH_REGISTRATION',
};

export interface PlaceForm {
  sameAsCurrent: boolean;
  province: string;
  ward: string;
  detail: string;
}
export interface ParentForm {
  fullName: string;
  birthYear: string;
  nationalId: string;
}
export type ImmunizationForm = Record<PlaceKey, PlaceForm> & { nationalId: string; ethnicity: string; nationality: string; father: ParentForm; mother: ParentForm };

const placeToForm = (p: ImmunizationPlace): PlaceForm => ({ sameAsCurrent: p.sameAsCurrent, province: p.provinceCode ?? '', ward: p.wardCode ?? '', detail: p.detail ?? '' });
const parentToForm = (p: ImmunizationParent): ParentForm => ({ fullName: p.fullName ?? '', birthYear: p.birthYear ? String(p.birthYear) : '', nationalId: p.nationalId ?? '' });
const orNull = (v: string) => v.trim() || null;

export function profileToForm(p: ImmunizationProfileResponse): ImmunizationForm {
  return {
    nationalId: p.nationalId ?? '',
    ethnicity: p.ethnicity ?? '',
    nationality: p.nationality ?? '',
    permanent: placeToForm(p.permanent),
    hometown: placeToForm(p.hometown),
    birth: placeToForm(p.birth),
    birthRegistration: placeToForm(p.birthRegistration),
    father: parentToForm(p.father),
    mother: parentToForm(p.mother),
  };
}

const placeToRequest = (p: PlaceForm): ImmunizationPlace =>
  p.sameAsCurrent ? { sameAsCurrent: true, provinceCode: null, wardCode: null, detail: null } : { sameAsCurrent: false, provinceCode: orNull(p.province), wardCode: orNull(p.ward), detail: orNull(p.detail) };
const parentToRequest = (p: ParentForm): ImmunizationParent => ({ fullName: orNull(p.fullName), birthYear: p.birthYear.trim() ? Number(p.birthYear) : null, nationalId: orNull(p.nationalId) });

export function formToRequest(f: ImmunizationForm, versions: Pick<ImmunizationProfileResponse, 'patientVersion' | 'profileVersion'>): SaveImmunizationProfileRequest {
  return {
    patientVersion: versions.patientVersion,
    profileVersion: versions.profileVersion,
    nationalId: orNull(f.nationalId),
    ethnicity: orNull(f.ethnicity),
    nationality: orNull(f.nationality),
    permanent: placeToRequest(f.permanent),
    hometown: placeToRequest(f.hometown),
    birth: placeToRequest(f.birth),
    birthRegistration: placeToRequest(f.birthRegistration),
    father: parentToRequest(f.father),
    mother: parentToRequest(f.mother),
  };
}

export type ImmunizationFormErrors = Partial<Record<'nationalId' | 'fatherYear' | 'fatherId' | 'motherYear' | 'motherId', string>>;

/** Chỉ kiểm định dạng: ô bắt buộc để trống vẫn lưu được, mũi tiêm nằm chờ cho tới khi đủ. */
export function validateImmunizationForm(f: ImmunizationForm, currentYear: number): ImmunizationFormErrors {
  const errors: ImmunizationFormErrors = {};
  const id = f.nationalId.trim();
  if (id && !/^[A-Za-z0-9]{9,12}$/.test(id)) errors.nationalId = 'Số định danh gồm 9 đến 12 ký tự.';
  const year = (v: string) => (v.trim() && !(/^\d{4}$/.test(v.trim()) && Number(v) >= 1900 && Number(v) <= currentYear) ? 'Năm sinh chưa đúng.' : undefined);
  const parentId = (v: string) => (v.trim() && !/^[A-Za-z0-9]{9,15}$/.test(v.trim()) ? 'Số định danh gồm 9 đến 15 ký tự.' : undefined);
  const put = (key: keyof ImmunizationFormErrors, message: string | undefined) => {
    if (message) errors[key] = message;
  };
  put('fatherYear', year(f.father.birthYear));
  put('fatherId', parentId(f.father.nationalId));
  put('motherYear', year(f.mother.birthYear));
  put('motherId', parentId(f.mother.nationalId));
  return errors;
}
