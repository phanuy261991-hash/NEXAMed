import type { PrescriptionCompliance, PrescriptionComplianceIssueDto, PrescriptionTreatmentTermValue } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';

/** Phần hiển thị của kiểm đơn theo Thông tư 26/2025 (máy chủ tính, web chỉ diễn đạt và dẫn tới chỗ sửa). */

/** Chỗ sửa của một mục thiếu: mở hộp bổ sung, tới dòng thuốc, tới ô chọn ngay trong đơn, mở hộp cam kết, hay đổi thẳng đơn “N” sang cấp tính. */
export type ComplianceTarget = 'INFO' | 'LINE' | 'OPTION' | 'COMMITMENT' | 'SET_ACUTE';

export interface ComplianceRow {
  key: string;
  title: string;
  reason: string;
  target: ComplianceTarget;
  issue: PrescriptionComplianceIssueDto;
}

export const ACTION_LABEL: Record<ComplianceTarget, string> = { INFO: 'Nhập ngay', LINE: 'Tới dòng thuốc', OPTION: 'Chọn ngay', COMMITMENT: 'Lập cam kết', SET_ACUTE: 'Đổi sang Cấp tính' };

const pad = (n: number): string => String(n).padStart(2, '0');

export const TREATMENT_TERM_LABEL: Record<PrescriptionTreatmentTermValue, string> = { ACUTE: 'Cấp tính', LONG_TERM: 'Dài ngày' };
/** Khớp `MAX_DAYS_CONTROLLED` ở packages/core (web không import core); chỉ để viết câu "đúng giới hạn", máy chủ mới là nơi kiểm. */
export const TERM_MAX_DAYS: Record<'N' | 'H', Record<PrescriptionTreatmentTermValue, number>> = { N: { ACUTE: 7, LONG_TERM: 30 }, H: { ACUTE: 10, LONG_TERM: 30 } };

export function toComplianceRow(issue: PrescriptionComplianceIssueDto): ComplianceRow {
  const row = (title: string, reason: string, target: ComplianceTarget): ComplianceRow => ({ key: `${issue.code}:${issue.itemId ?? issue.kind ?? ''}`, title, reason, target, issue });
  switch (issue.code) {
    case 'RESIDENCE_MISSING':
      return row('Nơi cư trú', 'hồ sơ chưa có địa chỉ', 'INFO');
    case 'CHILD_WEIGHT_MISSING':
      return row('Cân nặng', 'trẻ dưới 72 tháng phải ghi trên đơn', 'INFO');
    case 'CHILD_ESCORT_MISSING':
      return row('Người đưa trẻ đến khám', 'trẻ dưới 72 tháng phải ghi trên đơn', 'INFO');
    case 'TREATMENT_TERM_MISSING':
      return row(`Đơn “${issue.kind ?? ''}”`, 'chưa chọn Cấp tính hay Dài ngày', 'OPTION');
    case 'LONG_TERM_NOT_CANCER':
      return row('Đơn “N”', `“Dài ngày” chỉ dùng cho người bệnh ung thư. Bệnh khác chọn “Cấp tính”, tối đa ${pad(TERM_MAX_DAYS.N.ACUTE)} ngày`, 'SET_ACUTE');
    case 'NARCOTIC_DISABLED':
      return row(issue.drugName ?? 'Đơn “N”', 'phòng khám chưa bật kê đơn thuốc gây nghiện. Bỏ thuốc này hoặc nhờ quản trị bật', 'LINE');
    case 'NARCOTIC_PRESCRIBER_NOT_LISTED':
      return row(issue.drugName ?? 'Đơn “N”', 'tài khoản của bạn chưa được phép kê thuốc gây nghiện', 'LINE');
    case 'NARCOTIC_COMMITMENT_MISSING':
      return row('Cam kết sử dụng thuốc gây nghiện', 'chưa có bản đã ký', 'COMMITMENT');
    case 'STABLE_NOT_CONFIRMED':
      return row('Bệnh đang ổn định', 'kê trên 30 ngày phải đánh dấu', 'OPTION');
    case 'DURATION_MISSING':
      return row(issue.drugName ?? 'Thuốc', 'chưa có số ngày dùng tối đa', 'LINE');
    case 'DURATION_EXCEEDED':
      return row(issue.drugName ?? 'Thuốc', `chỉ được kê tối đa ${pad(issue.maxDays ?? 0)} ngày`, 'LINE');
    case 'ROUTE_MISSING':
      return row(issue.drugName ?? 'Thuốc', 'chưa chọn đường dùng', 'LINE');
    case 'USAGE_TIMING_MISSING':
      return row(issue.drugName ?? 'Thuốc', 'chưa chọn thời điểm dùng', 'LINE');
    case 'LICENSE_MISSING':
      return row('Số giấy phép hành nghề', 'chưa khai', 'OPTION');
  }
}

export function blockingRows(issues: readonly PrescriptionComplianceIssueDto[]): ComplianceRow[] {
  return issues.filter((i) => i.blocking).map(toComplianceRow);
}

const BLOCKED_CODES: readonly PrescriptionComplianceIssueDto['code'][] = ['NARCOTIC_DISABLED', 'NARCOTIC_PRESCRIBER_NOT_LISTED'];
const WRONG_CODES: readonly PrescriptionComplianceIssueDto['code'][] = ['LONG_TERM_NOT_CANCER', 'DURATION_EXCEEDED'];

/** Động từ ở tiêu đề khung: bị chặn quyền thì "xử lý", chọn sai thì "sửa", thiếu thông tin thì "bổ sung"; lẫn nhiều loại thì "xử lý". */
export function complianceVerb(rows: readonly ComplianceRow[]): 'xử lý' | 'sửa' | 'bổ sung' {
  if (rows.some((r) => BLOCKED_CODES.includes(r.issue.code))) return 'xử lý';
  const wrong = rows.filter((r) => WRONG_CODES.includes(r.issue.code)).length;
  return wrong === 0 ? 'bổ sung' : wrong === rows.length ? 'sửa' : 'xử lý';
}

/** Câu cảnh báo ngay trong dòng thuốc vượt số ngày. */
export function durationExceededText(issue: PrescriptionComplianceIssueDto): string {
  const days = pad(issue.maxDays ?? 0);
  if (issue.kind !== null) return `${issue.maxDays === TERM_MAX_DAYS[issue.kind].ACUTE ? 'Bệnh cấp tính' : 'Điều trị dài ngày'}: tối đa ${days} ngày.`;
  return issue.maxDays === 90 ? 'Bệnh trong danh mục Bộ Y tế: tối đa 90 ngày.' : `Chẩn đoán này chỉ được kê tối đa ${days} ngày.`;
}

/** Lỗi ký/đính chính 422 `PRESCRIPTION_NOT_COMPLIANT` → danh sách mục thiếu; lỗi khác → `null`. */
export function complianceIssuesOf(err: unknown): PrescriptionComplianceIssueDto[] | null {
  if (!(err instanceof ApiError) || err.code !== 'PRESCRIPTION_NOT_COMPLIANT') return null;
  const issues = (err.details as { issues?: unknown } | undefined)?.issues;
  return Array.isArray(issues) && issues.length > 0 ? (issues as PrescriptionComplianceIssueDto[]) : null;
}

/** Lỗi số ngày của một dòng đang soạn. Mã dòng đổi sau mỗi lần lưu nháp nên so theo tên thuốc (cùng cách khung kiểm liều so theo thuốc). */
export function durationIssueOfLine(compliance: Pick<PrescriptionCompliance, 'issues'> | null, drugName: string): PrescriptionComplianceIssueDto | null {
  return compliance?.issues.find((i) => i.code === 'DURATION_EXCEEDED' && i.drugName === drugName) ?? null;
}

/** Dòng "Khi cần" chưa có số ngày dùng tối đa. */
export function durationMissingOfLine(issues: readonly PrescriptionComplianceIssueDto[] | undefined, drugName: string): boolean {
  return issues?.some((i) => i.code === 'DURATION_MISSING' && i.drugName === drugName) ?? false;
}

/** Dòng thuốc chưa có đường dùng. */
export function routeMissingOfLine(issues: readonly PrescriptionComplianceIssueDto[] | undefined, drugName: string): boolean {
  return issues?.some((i) => i.code === 'ROUTE_MISSING' && i.drugName === drugName) ?? false;
}

/** Ô cần sửa của một mục thiếu ở dòng thuốc, theo thứ tự ưu tiên (phần đuôi của id ô). */
export function lineFieldsToFix(code: PrescriptionComplianceIssueDto['code']): string[] {
  if (code === 'ROUTE_MISSING') return ['route'];
  if (code === 'USAGE_TIMING_MISSING') return ['timing'];
  return ['max-days', 'days'];
}

/** Cân nặng bác sĩ gõ theo kg ("12,5" hoặc "12.5") → gam; ngoài khoảng máy chủ nhận (0,5–300 kg) hoặc sai định dạng → `null`. */
export function parseWeightGram(text: string): number | null {
  const raw = text.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(raw)) return null;
  const gram = Math.round(Number(raw) * 1000);
  return gram >= 500 && gram <= 300_000 ? gram : null;
}

/** Thông tin theo Thông tư 26/2025 lưu cùng đơn. */
export interface PrescriptionLegalState {
  escortName: string | null;
  escortRelation: string | null;
  stableConfirmed: boolean;
  treatmentTermN: PrescriptionTreatmentTermValue | null;
  treatmentTermH: PrescriptionTreatmentTermValue | null;
}

/** Hộp "Sửa đơn": mục thiếu máy chủ vừa trả, trừ mục đã được bổ sung ngay trong hộp. */
export function openIssuesAfter(issues: readonly PrescriptionComplianceIssueDto[], legal: PrescriptionLegalState): PrescriptionComplianceIssueDto[] {
  return issues.filter((i) => {
    if (i.code === 'CHILD_ESCORT_MISSING') return !legal.escortName;
    if (i.code === 'STABLE_NOT_CONFIRMED') return !legal.stableConfirmed;
    if (i.code === 'TREATMENT_TERM_MISSING') return (i.kind === 'N' ? legal.treatmentTermN : legal.treatmentTermH) === null;
    if (i.code === 'LONG_TERM_NOT_CANCER') return legal.treatmentTermN === 'LONG_TERM';
    return true;
  });
}
