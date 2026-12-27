import type { PrescriptionKind } from '@nexamed/shared';
import { findLongTermDisease } from './long-term-diseases';
import { isCancerIcd10 } from './narcotic-course';

/**
 * Kiểm đơn theo Thông tư 26/2025/TT-BYT trước khi ký (docs/product/prescription-tt26-plan.md, Đợt 1). Hàm THUẦN: không đọc đồng hồ, không gọi CSDL; dùng chung cho đơn nháp, ký và đính chính.
 * Trả ĐỦ mọi mục thiếu trong một lần. `blocking` = phải sửa mới ký được; còn lại chỉ nhắc.
 */
export type PrescriptionComplianceCode =
  | 'RESIDENCE_MISSING'
  | 'CHILD_WEIGHT_MISSING'
  | 'CHILD_ESCORT_MISSING'
  | 'TREATMENT_TERM_MISSING'
  | 'LONG_TERM_NOT_CANCER'
  | 'NARCOTIC_DISABLED'
  | 'NARCOTIC_PRESCRIBER_NOT_LISTED'
  | 'NARCOTIC_COMMITMENT_MISSING'
  | 'STABLE_NOT_CONFIRMED'
  | 'DURATION_MISSING'
  | 'DURATION_EXCEEDED'
  | 'ROUTE_MISSING'
  | 'USAGE_TIMING_MISSING'
  | 'LICENSE_MISSING';

/** Đơn "N", "H" điều trị bệnh cấp tính hay cần chữa trị dài ngày: bác sĩ chọn cho từng đơn. */
export type PrescriptionTreatmentTerm = 'ACUTE' | 'LONG_TERM';

export interface PrescriptionComplianceLine {
  itemId: string;
  drugName: string;
  kind: PrescriptionKind;
  /** Số ngày dùng; dòng "Khi cần" là số ngày dùng tối đa. */
  durationDays: number | null;
  hasRoute: boolean;
  hasUsageTiming: boolean;
  /** Dòng "Khi cần": câu dặn thay cho thời điểm dùng. */
  asNeeded: boolean;
}

/** Điều kiện của phòng khám, người kê và người bệnh để ký đơn “N” (docs/product/prescription-tt26-plan.md mục 4, điểm 16 đến 18). */
export interface PrescriptionNarcoticConditions {
  enabled: boolean;
  signerListed: boolean;
  hasCommitment: boolean;
}

export interface PrescriptionComplianceInput {
  hasResidence: boolean;
  ageMonths: number;
  /** Cân nặng đo ở chính lượt khám này. */
  weightGram: number | null;
  escortName: string | null;
  icd10Codes: readonly string[];
  /** Bác sĩ xác nhận bệnh đang ổn định, kê trên 30 ngày (Điều 6 khoản 8b). */
  stableConfirmed: boolean;
  termN: PrescriptionTreatmentTerm | null;
  termH: PrescriptionTreatmentTerm | null;
  /** Số chứng chỉ hoặc giấy phép hành nghề của người ký. */
  licenseNo: string | null;
  /** Điều kiện của đơn “N”; `null` = nơi gọi chưa kiểm các điều kiện này. */
  narcotic: PrescriptionNarcoticConditions | null;
  lines: readonly PrescriptionComplianceLine[];
}

export interface PrescriptionComplianceIssue {
  code: PrescriptionComplianceCode;
  blocking: boolean;
  message: string;
  itemId: string | null;
  /** Thuốc của dòng có lỗi; `null` với lỗi không gắn dòng nào. */
  drugName: string | null;
  /** Mức tối đa để giao diện đặt nhanh; chỉ có ở `DURATION_EXCEEDED`. */
  maxDays: number | null;
  /** Loại đơn liên quan; chỉ có ở các mục riêng của đơn "N", "H". */
  kind: 'N' | 'H' | null;
}

export const CHILD_AGE_MONTHS_LIMIT = 72;
export const MAX_DAYS_DEFAULT = 30;
export const MAX_DAYS_LONG_TERM_DISEASE = 90;
const MAX_DAYS_CONTROLLED: Record<'N' | 'H', Record<PrescriptionTreatmentTerm, number>> = {
  N: { ACUTE: 7, LONG_TERM: 30 },
  H: { ACUTE: 10, LONG_TERM: 30 },
};

const pad = (n: number): string => String(n).padStart(2, '0');

/** Hồ sơ đủ để ghi nơi cư trú trên đơn: có phường/xã hoặc số nhà, đường. Chỉ có tên tỉnh thì chưa đủ. */
export function hasPrescriptionResidence(address: { street?: string; neighborhood?: string; ward?: string; province?: string } | null): boolean {
  return [address?.street, address?.neighborhood, address?.ward].some((part) => (part?.trim() ?? '') !== '');
}

export function evaluatePrescriptionCompliance(input: PrescriptionComplianceInput): PrescriptionComplianceIssue[] {
  const issues: PrescriptionComplianceIssue[] = [];
  const add = (code: PrescriptionComplianceCode, message: string, extra: Partial<PrescriptionComplianceIssue> = {}) =>
    issues.push({ code, message, blocking: true, itemId: null, drugName: null, maxDays: null, kind: null, ...extra });

  if (!input.hasResidence) add('RESIDENCE_MISSING', 'Hồ sơ chưa có nơi cư trú.');
  if (input.ageMonths < CHILD_AGE_MONTHS_LIMIT) {
    if (input.weightGram === null) add('CHILD_WEIGHT_MISSING', 'Chưa có cân nặng. Trẻ dưới 72 tháng phải ghi trên đơn.');
    if ((input.escortName?.trim() ?? '') === '') add('CHILD_ESCORT_MISSING', 'Chưa có người đưa trẻ đến khám. Trẻ dưới 72 tháng phải ghi trên đơn.');
  }
  for (const kind of ['N', 'H'] as const) {
    const term = kind === 'N' ? input.termN : input.termH;
    if (term === null && input.lines.some((l) => l.kind === kind)) {
      add('TREATMENT_TERM_MISSING', `Đơn “${kind}” chưa chọn điều trị cấp tính hay dài ngày.`, { kind });
    }
  }

  const narcoticLine = input.lines.find((l) => l.kind === 'N');
  const hasCancer = input.icd10Codes.some(isCancerIcd10);
  if (narcoticLine) {
    const atLine = { kind: 'N' as const, itemId: narcoticLine.itemId, drugName: narcoticLine.drugName };
    if (input.termN === 'LONG_TERM' && !hasCancer) add('LONG_TERM_NOT_CANCER', 'Đơn “N” dài ngày chỉ dành cho người bệnh ung thư.', { kind: 'N' });
    if (input.narcotic !== null) {
      if (!input.narcotic.enabled) add('NARCOTIC_DISABLED', 'Phòng khám chưa bật kê đơn “N”.', atLine);
      else if (!input.narcotic.signerListed) add('NARCOTIC_PRESCRIBER_NOT_LISTED', 'Bạn chưa có trong danh sách người được kê đơn “N”.', atLine);
      if (!input.narcotic.hasCommitment) add('NARCOTIC_COMMITMENT_MISSING', 'Chưa có cam kết sử dụng thuốc gây nghiện.', { kind: 'N', drugName: input.lines.filter((l) => l.kind === 'N').map((l) => l.drugName).join(', ') });
    }
  }

  const longTermAllowed = input.icd10Codes.some((code) => findLongTermDisease(code) !== null);
  let needsStable = false;
  for (const line of input.lines) {
    const at = { itemId: line.itemId, drugName: line.drugName };
    if (!line.hasRoute) add('ROUTE_MISSING', `${line.drugName}: chưa chọn đường dùng.`, at);
    if (!line.asNeeded && !line.hasUsageTiming) add('USAGE_TIMING_MISSING', `${line.drugName}: chưa chọn thời điểm dùng.`, at);
    // Thông tư chỉ áp dụng cho thuốc hoá dược, sinh phẩm (Điều 1): đơn "Y" không bị giới hạn số ngày.
    if (line.kind === 'Y') continue;
    if (line.durationDays === null) {
      add('DURATION_MISSING', `${line.drugName}: chưa có số ngày dùng tối đa.`, at);
      continue;
    }
    if (line.kind === 'N' || line.kind === 'H') {
      const chosen = line.kind === 'N' ? input.termN : input.termH;
      // Đơn “N” của người bệnh không ung thư chỉ có mức cấp tính. Còn lại, chưa chọn thì chỉ báo khi vượt cả mức dài ngày, để không đoán thay bác sĩ.
      const term = line.kind === 'N' && !hasCancer ? 'ACUTE' : (chosen ?? 'LONG_TERM');
      const maxDays = MAX_DAYS_CONTROLLED[line.kind][term];
      if (line.durationDays > maxDays) {
        add('DURATION_EXCEEDED', `${line.drugName}: đơn “${line.kind}” ${term === 'ACUTE' ? 'điều trị cấp tính' : 'điều trị dài ngày'} chỉ được kê tối đa ${pad(maxDays)} ngày.`, { ...at, maxDays, kind: line.kind });
      }
      continue;
    }
    const maxDays = longTermAllowed ? MAX_DAYS_LONG_TERM_DISEASE : MAX_DAYS_DEFAULT;
    if (line.durationDays > maxDays) {
      add('DURATION_EXCEEDED', `${line.drugName}: chẩn đoán này chỉ được kê tối đa ${maxDays} ngày.`, { ...at, maxDays });
    } else if (line.durationDays > MAX_DAYS_DEFAULT) {
      needsStable = true;
    }
  }
  if (needsStable && !input.stableConfirmed) add('STABLE_NOT_CONFIRMED', 'Kê trên 30 ngày phải xác nhận bệnh đang ổn định.');
  if ((input.licenseNo?.trim() ?? '') === '') add('LICENSE_MISSING', 'Tài khoản của bạn chưa có số giấy phép hành nghề.', { blocking: false });
  return issues;
}
