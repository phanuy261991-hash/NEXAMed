import { z } from 'zod';

/**
 * Phạm vi dữ liệu (Data Scope) — xem .claude/docs/security-audit.md.
 * Khớp 1-1 với enum DataScope trong apps/api/prisma/schema.prisma.
 * Không có mức "branch" ở v1 — xem docs/DECISIONS.md #013.
 * `created` (docs/DECISIONS.md #323): CHỈ dùng cho `appointment.read/update/cancel` — chỉ xem chi tiết lịch hẹn do chính mình tạo,
 * lịch người khác tạo chỉ hiện ô bận. Có hiệu lực khi công tắc `appointmentCreatorScopeEnabled` BẬT; TẮT thì coi như `global`.
 */
export const DATA_SCOPES = ['none', 'created', 'personal', 'department', 'global'] as const;

export const dataScopeSchema = z.enum(DATA_SCOPES);

export type DataScope = z.infer<typeof dataScopeSchema>;

const PERSONAL = ['personal'] as const;
const CREATED_OR_PERSONAL = ['created', 'personal'] as const;
const DEPARTMENT = ['department'] as const;

/**
 * Phạm vi HẸP có lọc dữ liệu thật của từng quyền (docs/DECISIONS.md #355). Quyền không có ở đây chỉ bật/tắt (`none`/`global`).
 * Thêm phạm vi cho một quyền = mọi route của quyền đó phải áp `req.dataScope` (`data-scope-coverage.spec.ts` kiểm).
 */
const NARROW_SCOPES_BY_PERMISSION: Readonly<Record<string, readonly DataScope[]>> = {
  'appointment.read': CREATED_OR_PERSONAL,
  'appointment.create': PERSONAL,
  'appointment.update': CREATED_OR_PERSONAL,
  'appointment.cancel': CREATED_OR_PERSONAL,
  'follow_up.read': PERSONAL,
  'follow_up.remind': PERSONAL,
  'encounter.create': PERSONAL,
  'encounter.read': PERSONAL,
  'encounter.read_clinical': PERSONAL,
  'encounter.update': PERSONAL,
  'encounter.cancel': PERSONAL,
  'encounter.reassign': PERSONAL,
  'patient.export_medical_record': PERSONAL,
  'vital_sign.create': PERSONAL,
  'diagnosis.create': PERSONAL,
  'diagnosis.sign': PERSONAL,
  'clinical_note.create': PERSONAL,
  'clinical_note.sign': PERSONAL,
  'gynecological_exam.update': PERSONAL,
  'antenatal_exam.update': PERSONAL,
  'antenatal_register.read': PERSONAL,
  'prescription.create': PERSONAL,
  'prescription.sign': PERSONAL,
  'prescription.print': PERSONAL,
  'clinical_order.read': PERSONAL,
  'clinical_order.create': PERSONAL,
  'doctor_availability.update': PERSONAL,
  'work_shift_assignment.create': PERSONAL,
  'work_shift_assignment.read': PERSONAL,
  'work_shift_assignment.delete': PERSONAL,
  'leave_request.read': PERSONAL,
  'shift_swap.read': PERSONAL,
  'cashier_shift.create': PERSONAL,
  'cashier_shift.read': PERSONAL,
  'cash_voucher.read': PERSONAL,
  'cash_voucher.update': PERSONAL,
  'lab_result.read': DEPARTMENT,
  'lab_result.enter': DEPARTMENT,
  'lab_result.approve': DEPARTMENT,
  'imaging_result.read': DEPARTMENT,
  'imaging_result.enter': DEPARTMENT,
  'imaging_result.approve': DEPARTMENT,
  'vaccination.administer': DEPARTMENT,
  'service_consumption.read': DEPARTMENT,
  'service_consumption.record': DEPARTMENT,
  'service_consumption.reverse': DEPARTMENT,
  'stock_receipt.read': DEPARTMENT,
  'stock_receipt.create': DEPARTMENT,
  'stock_receipt.approve': DEPARTMENT,
  'stock_issue.read': DEPARTMENT,
  'stock_issue.create': DEPARTMENT,
  'stock_issue.approve': DEPARTMENT,
  'stock_count.read': DEPARTMENT,
  'stock_count.create': DEPARTMENT,
  'stock_count.approve': DEPARTMENT,
  'stock_transfer.read': DEPARTMENT,
  'stock_transfer.create': DEPARTMENT,
  'stock_transfer.approve': DEPARTMENT,
  'stock_request.read': DEPARTMENT,
  'stock_request.create': DEPARTMENT,
  'stock_request.approve': DEPARTMENT,
  'purchase_order.read': DEPARTMENT,
  'purchase_order.create': DEPARTMENT,
  'purchase_order.approve': DEPARTMENT,
};

/** Quyền "vượt khoá" chỉ có hiệu lực ở mức `global`: phạm vi hẹp còn sót trong DB nghĩa là KHÔNG có quyền, không được nới thành `global`. */
const GLOBAL_ONLY_PERMISSION_KEYS: ReadonlySet<string> = new Set(['work_shift_assignment.unlock', 'supplier_debt.unlock']);

/** Các phạm vi chọn được cho một quyền, theo thứ tự hẹp → rộng. */
export function supportedDataScopes(permissionKey: string): DataScope[] {
  return ['none', ...(NARROW_SCOPES_BY_PERMISSION[permissionKey] ?? []), 'global'];
}

/** Phạm vi THẬT SỰ áp dụng của một dòng phân quyền: mức không có tác dụng với quyền đó (dữ liệu lưu từ trước #355) được coi là `global`. */
export function effectiveDataScope(permissionKey: string, scope: DataScope): DataScope {
  if (supportedDataScopes(permissionKey).includes(scope)) return scope;
  return GLOBAL_ONLY_PERMISSION_KEYS.has(permissionKey) ? 'none' : 'global';
}
