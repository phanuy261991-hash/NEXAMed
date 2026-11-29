import type {
  BulkCreateWorkShiftAssignmentRequest,
  CopyWorkShiftAssignmentsRequest,
  CreateWorkShiftAssignmentRequest,
  ImportInspectResponse,
  ImportWorkShiftAssignmentsCommitResponse,
  ImportWorkShiftAssignmentsPreviewResponse,
  ListWorkShiftAssignmentsQuery,
  ListWorkShiftAssignmentsResponse,
  WorkShiftAssignmentBulkResult,
  WorkShiftAssignmentBusinessHoursResponse,
  WorkShiftAssignmentItem,
  WorkShiftAssignmentMonthLockStatusResponse,
} from '@nexamed/shared';
import { downloadFile, getApiClient, unwrap } from '../../shared/api/client';
import { uploadImportFile, type ImportInput } from '../../shared/api/import-file';

/** "Đăng ký ca làm việc" (Giai đoạn 2 của #101) — CRUD tối thiểu, đúng khuôn `clinic.api.ts`. */
export async function listWorkShiftAssignments(query: ListWorkShiftAssignmentsQuery): Promise<ListWorkShiftAssignmentsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/work-shift-assignments', { params: { query } })) as ListWorkShiftAssignmentsResponse;
}

export async function createWorkShiftAssignment(body: CreateWorkShiftAssignmentRequest): Promise<WorkShiftAssignmentItem> {
  return unwrap(await getApiClient().POST('/api/v1/work-shift-assignments', { body })) as WorkShiftAssignmentItem;
}

export async function bulkCreateWorkShiftAssignments(body: BulkCreateWorkShiftAssignmentRequest): Promise<WorkShiftAssignmentBulkResult> {
  return unwrap(await getApiClient().POST('/api/v1/work-shift-assignments/bulk', { body })) as WorkShiftAssignmentBulkResult;
}

export async function copyWorkShiftAssignments(body: CopyWorkShiftAssignmentsRequest): Promise<WorkShiftAssignmentBulkResult> {
  return unwrap(await getApiClient().POST('/api/v1/work-shift-assignments/copy', { body })) as WorkShiftAssignmentBulkResult;
}

export async function deleteWorkShiftAssignment(id: string, version: number): Promise<void> {
  await getApiClient().DELETE('/api/v1/work-shift-assignments/{id}', { params: { path: { id } }, body: { version } });
}

/** "Khoá bảng ca" theo tháng (2026-09-03) — tự-phục vụ, mọi nhân viên gọi được. */
export async function getWorkShiftAssignmentMonthLockStatus(month: string): Promise<WorkShiftAssignmentMonthLockStatusResponse> {
  return unwrap(
    await getApiClient().GET('/api/v1/work-shift-assignments/month-lock-status', { params: { query: { month } } }),
  ) as WorkShiftAssignmentMonthLockStatusResponse;
}

/** "Lịch làm việc của tôi" (lưới theo tuần) — giờ làm việc theo tuần, tự-phục vụ (không cần
 * `appointment.read`/`clinic_config.read`), dùng để hiện "Nghỉ" đúng ngày phòng khám đóng cửa. */
export async function getWorkShiftAssignmentBusinessHours(): Promise<WorkShiftAssignmentBusinessHoursResponse> {
  return unwrap(await getApiClient().GET('/api/v1/work-shift-assignments/business-hours', {})) as WorkShiftAssignmentBusinessHoursResponse;
}

/** Nhập/Xuất Excel — chỉ "Lịch làm việc nhân viên" (scope global), theo THÁNG (`YYYY-MM`), xem
 * `work-shift-assignment.ts` ở `packages/shared`. */
export async function downloadWorkShiftAssignmentTemplate(month: string): Promise<void> {
  await downloadFile(`/api/v1/work-shift-assignments/import-template?month=${month}`, `mau-lich-lam-viec-${month}.xlsx`);
}

export async function exportWorkShiftAssignments(month: string): Promise<void> {
  await downloadFile(`/api/v1/work-shift-assignments/export?month=${month}`, `lich-lam-viec-${month}.xlsx`);
}

/** Nhập nhiều bước (#306 GĐ6): `input.params` mang `month` (tháng người dùng đã xác nhận) và `defaultMonth`. */
export const inspectImportWorkShiftAssignments = ({ file, sheet, params }: ImportInput) => uploadImportFile<ImportInspectResponse>('/api/v1/work-shift-assignments/import/inspect', file, sheet, null, null, params);
export const previewImportWorkShiftAssignments = ({ file, sheet, mappings, decisions, params }: ImportInput) =>
  uploadImportFile<ImportWorkShiftAssignmentsPreviewResponse>('/api/v1/work-shift-assignments/import/preview', file, sheet, mappings, decisions, params);
export const commitImportWorkShiftAssignments = ({ file, sheet, mappings, decisions, params }: ImportInput) =>
  uploadImportFile<ImportWorkShiftAssignmentsCommitResponse>('/api/v1/work-shift-assignments/import/commit', file, sheet, mappings, decisions, params);
