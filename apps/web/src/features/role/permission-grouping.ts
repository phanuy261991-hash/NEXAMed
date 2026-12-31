import type { RolePermissionEntry } from '@nexamed/shared';

/**
 * Nhãn tiếng Việt cho từng `module` trong danh mục `permission` (packages/core/src/rbac/
 * permissions.ts) — thuần trình bày, module lạ (thêm sau này, chưa kịp cập nhật nhãn) vẫn hiển
 * thị được bằng chính tên module thô (xem `moduleLabel`), không vỡ giao diện.
 */
export const MODULE_LABELS: Record<string, string> = {
  patient: 'Bệnh nhân',
  appointment: 'Lịch hẹn',
  encounter: 'Lượt khám',
  vital_sign: 'Sinh hiệu',
  diagnosis: 'Chẩn đoán',
  clinical_note: 'Ghi chú SOAP',
  prescription: 'Đơn thuốc',
  // Kho Thuốc GĐ5 (docs/DECISIONS.md #190, 2026-09-26) — module `prescription_template` ("Đơn thuốc
  // mẫu") thêm permission nhưng quên thêm nhãn ở đây, đúng lỗ hổng lặp lại nhiều lần đã ghi chú ở
  // dưới (#105/#122/#136/#158) — chủ dự án phát hiện lúc xem trang Vai trò & Phân quyền.
  prescription_template: 'Đơn thuốc mẫu',
  advice_template: 'Mẫu lời dặn',
  clinic_config: 'Cấu hình phòng khám',
  user_account: 'Tài khoản người dùng',
  role_permission: 'Phân quyền',
  audit_log: 'Nhật ký hoạt động',
  reference_catalog: 'Danh mục dùng chung',
  // 4 module đã có permission từ trước nhưng chưa từng thêm nhãn ở đây (bug thật, chủ dự án phát
  // hiện lúc xem trang Vai trò & Phân quyền — tên module thô hiện ra thay vì tiếng Việt, đúng cơ
  // chế fallback `moduleLabel()` mô tả ở trên).
  allergen_catalog: 'Danh mục Dị nguyên',
  drug: 'Danh mục Thuốc, Vật tư & Kho',
  // Tương tác thuốc (#338) — nhãn thêm NGAY lúc tạo quyền; `permission-grouping.spec.ts` chặn nếu thiếu.
  drug_interaction: 'Tương tác thuốc',
  vaccine_catalog: 'Danh mục vắc-xin',
  // "Bán gói tiêm" (#341 lát 3b) — nhãn thêm NGAY lúc tạo quyền.
  vaccine_pack: 'Gói tiêm',
  // Lát 4c thêm `vaccination.record` (Ghi sổ tiêm) vào cùng module.
  vaccination: 'Thực hiện tiêm và sổ tiêm',
  // Quyền nhà cung cấp tách khỏi kho thuốc (#291) — nhãn thêm NGAY lúc tạo quyền; `permission-grouping.spec.ts` chặn nếu thiếu.
  supplier: 'Nhà cung cấp & Đối tác xét nghiệm',
  // "Gửi mẫu đối tác" (#291) — nhãn thêm NGAY lúc tạo quyền.
  lab_partner: 'Gửi mẫu đối tác',
  invoice: 'Phiếu thu',
  doctor_availability: 'Tạm nghỉ / Đóng ca',
  work_shift_assignment: 'Đăng ký ca làm việc',
  work_shift: 'Danh mục Ca làm việc',
  // "Đơn xin nghỉ" (#224) — module mới, nhãn thêm ngay lúc tạo permission để trang Vai trò & Phân quyền
  // không hiện tên module thô.
  leave_request: 'Đơn xin nghỉ',
  branch: 'Chi nhánh',
  // Đợt 3 chi nhánh (#235) — nhãn thêm NGAY lúc tạo quyền; `permission-grouping.spec.ts` chặn nếu thiếu.
  company_report: 'Báo cáo toàn công ty',
  // Trang Tổng quan theo vai trò (#279) — nhãn thêm NGAY lúc tạo quyền.
  dashboard: 'Trang Tổng quan',
  // Trang "Hẹn tái khám" (#285) — nhãn thêm NGAY lúc tạo quyền.
  follow_up: 'Hẹn tái khám',
  // Tab Hình ảnh & Tài liệu của hồ sơ bệnh nhân (#299) — nhãn thêm NGAY lúc tạo quyền.
  patient_document: 'Hình ảnh và tài liệu lâm sàng',
  patient_contract: 'Hợp đồng và giấy tờ của bệnh nhân',
  // Gói Nhi khoa N1 (#330) — nhãn thêm NGAY lúc tạo quyền.
  patient_birth_history: 'Tiền sử sinh',
  care_episode: 'Hồ sơ thai kỳ',
  patient_obgyn_history: 'Tiền sử sản phụ khoa',
  gynecological_exam: 'Phiếu khám phụ khoa',
  gyn_care: 'Tầm soát, tránh thai, thủ thuật',
  maternity_pack: 'Gói thai sản',
  procedure_record: 'Phiếu thủ thuật',
  gyn_follow_up: 'Theo dõi phụ khoa',
  antenatal_exam: 'Phiếu khám thai, sau sinh',
  postpartum_screening: 'Sàng lọc tâm lý sau sinh',
  pregnancy_follow_up: 'Theo dõi thai kỳ',
  antenatal_register: 'Sổ khám thai',
  restricted_info: 'Thông tin hạn chế',
  abortion_record: 'Hồ sơ phá thai',
  // Thuốc bệnh nhân đang dùng (#338) — nhãn thêm NGAY lúc tạo quyền.
  patient_external_medication: 'Thuốc bệnh nhân đang dùng',
  // Chi phí vật tư theo dịch vụ (#297 GĐ4) — nhãn thêm NGAY lúc tạo quyền.
  service_consumption: 'Chi phí vật tư theo dịch vụ',
  daily_report: 'Báo cáo ngày',
  operations_report: 'Báo cáo Khám bệnh và vận hành',
  revenue_report: 'Báo cáo Doanh thu',
  doctor_report: 'Báo cáo Bác sĩ',
  clinical_report: 'Báo cáo Chuyên môn',
  vaccination_report: 'Báo cáo Tiêm chủng',
  obgyn_report: 'Báo cáo Sản phụ khoa',
  // Kế hoạch vắc-xin (#345) — nhãn thêm NGAY lúc tạo quyền.
  vaccine_plan: 'Kế hoạch vắc-xin',
  quality_report: 'Báo cáo Chất lượng và tuân thủ',
  patient_report: 'Báo cáo Bệnh nhân',
  pharmacy_report: 'Báo cáo Thuốc và vật tư',
  // Cập nhật phần mềm (#236, bước 2) — nhãn thêm NGAY lúc tạo quyền (`permission-grouping.spec.ts` chặn nếu thiếu).
  software_update: 'Cập nhật phần mềm',
  shift_swap: 'Đổi ca',
  cashier_shift: 'Chốt ca',
  // "Thu chi tại quầy" GĐ1 (2026-09-05) — cùng lỗ hổng đã ghi chú ở trên: module mới thêm permission
  // nhưng quên thêm nhãn ở đây, chủ dự án phát hiện qua ảnh chụp trang Vai trò & Phân quyền.
  cash_account: 'Quỹ',
  cash_voucher: 'Phiếu thu/chi',
  // "Ví tạm ứng" (docs/DECISIONS.md #136, 2026-09-09) — cùng lỗ hổng lặp lại: module mới thêm
  // permission nhưng quên thêm nhãn ở đây, chủ dự án phát hiện lúc xem trang Vai trò & Phân quyền.
  patient_wallet: 'Ví tạm ứng',
  // Kho Thuốc GĐ2 (docs/DECISIONS.md #146) — thêm nhãn NGAY từ đầu, tránh lặp lại đúng lỗ hổng đã
  // ghi chú nhiều lần ở trên (#105/#122/#136/#158).
  stock_receipt: 'Phiếu nhập kho',
  // Kho Thuốc GĐ3 (docs/DECISIONS.md #163) — thêm nhãn NGAY từ đầu, tránh lặp lại lỗ hổng đã ghi
  // chú nhiều lần ở trên.
  stock_issue: 'Phiếu xuất kho',
  controlled_drug_return: 'Thuốc nhận lại',
  // Kho Thuốc GĐ4, phần "Kiểm kê" (docs/DECISIONS.md #170) — thêm nhãn NGAY từ đầu, tránh lặp lại
  // lỗ hổng đã ghi chú nhiều lần ở trên.
  stock_count: 'Kiểm kê kho',
  // Kho Thuốc GĐ4, phần "Điều chuyển kho" (docs/DECISIONS.md #170) — thêm nhãn NGAY từ đầu.
  stock_transfer: 'Điều chuyển kho',
  // Yêu cầu cấp hàng (docs/DECISIONS.md #298) — thêm nhãn NGAY từ đầu.
  stock_request: 'Yêu cầu cấp hàng',
  // Đơn đặt hàng NCC (docs/DECISIONS.md #298 giai đoạn 2) — thêm nhãn NGAY từ đầu.
  purchase_order: 'Đơn đặt hàng NCC',
  // "Công nợ nhà cung cấp" (docs/DECISIONS.md #180/#182) — thêm nhãn NGAY từ đầu, tránh lặp lại lỗ
  // hổng đã ghi chú nhiều lần ở trên.
  supplier_debt: 'Công nợ nhà cung cấp',
  // Cận lâm sàng tách 2 menu (docs/DECISIONS.md #215) — thêm nhãn NGAY từ đầu: có quyền Xem của nhóm nào thì thấy menu của nhóm đó.
  lab_result: 'Kết quả xét nghiệm',
  imaging_result: 'Kết quả CĐHA & Thăm dò chức năng',
  // Cấu hình sao lưu dữ liệu (docs/DECISIONS.md #217) — thêm nhãn NGAY từ đầu.
  system_backup: 'Sao lưu dữ liệu',
  // Cận lâm sàng GĐ1–GĐ4 (docs/DECISIONS.md #212/#214) — 6 module này từng bị bỏ sót nhãn (chủ dự án phát hiện qua ảnh chụp trang Vai trò & Phân quyền, 13/10/2026,
  // sau nhiều lần nhắc). Từ nay `permission-grouping.spec.ts` chặn: module nào có trong danh mục quyền ở packages/core mà thiếu nhãn ở đây thì test đỏ.
  technical_service: 'Dịch vụ kỹ thuật & Chỉ số xét nghiệm',
  result_template: 'Mẫu kết quả cận lâm sàng',
  service_package: 'Gói dịch vụ',
  price_list: 'Bảng giá',
  clinical_order: 'Chỉ định cận lâm sàng',
  paraclinical_result: 'Kết quả cận lâm sàng',
};

export function moduleLabel(module: string): string {
  return MODULE_LABELS[module] ?? module;
}

/**
 * Nhóm nhiều module liên quan lại dưới một tiêu đề chung — đúng bố cục mockup đã duyệt (ADM-07):
 * mockup gộp ví dụ "Lượt khám"/"Sinh hiệu"/"Chẩn đoán" dưới tiêu đề "Tiếp nhận & Lượt khám" thay
 * vì liệt kê phẳng 12 module rời rạc. Chỉ hiện tiêu đề nhóm khi nhóm có TỪ 2 module trở lên (xem
 * `groupPermissionsBySection`) — nhóm 1 module thì tiêu đề sẽ trùng nghĩa với chính tên hàng bên
 * dưới, không có giá trị thông tin thêm.
 */
const SECTIONS: { label: string; modules: string[] }[] = [
  { label: 'Quản lý bệnh nhân', modules: ['patient', 'patient_birth_history', 'care_episode', 'patient_obgyn_history', 'gynecological_exam', 'gyn_care', 'procedure_record', 'maternity_pack', 'gyn_follow_up', 'antenatal_exam', 'postpartum_screening', 'pregnancy_follow_up', 'antenatal_register', 'obgyn_report', 'restricted_info', 'abortion_record', 'patient_external_medication', 'patient_document', 'patient_contract'] },
  { label: 'Đặt lịch hẹn', modules: ['appointment', 'follow_up'] },
  { label: 'Tiếp nhận & Lượt khám', modules: ['encounter', 'vital_sign', 'diagnosis'] },
  { label: 'Khám bệnh & Kê đơn', modules: ['clinical_note', 'prescription', 'prescription_template', 'advice_template'] },
  { label: 'Cấu hình & Quản trị', modules: ['clinic_config', 'user_account', 'role_permission', 'audit_log', 'system_backup', 'software_update'] },
  { label: 'Danh mục dùng chung', modules: ['reference_catalog'] },
  { label: 'Tiêm chủng', modules: ['vaccine_catalog', 'vaccine_pack', 'vaccination', 'vaccine_plan', 'vaccination_report'] },
  {
    label: 'Cận lâm sàng',
    modules: ['technical_service', 'result_template', 'service_package', 'price_list', 'clinical_order', 'paraclinical_result', 'lab_result', 'imaging_result'],
  },
];

export interface ModuleGroup {
  module: string;
  label: string;
  /** `action==='read'` — cột "Xem". `undefined` nếu module này không có quyền đọc. */
  read?: RolePermissionEntry;
  /** `action==='create'` — cột "Thêm". */
  create?: RolePermissionEntry;
  /** `action==='update'` — cột "Sửa". */
  update?: RolePermissionEntry;
  /** Mọi action khác (merge/cancel/sign/print/manage...) — cột "Đặc quyền mở rộng". */
  special: RolePermissionEntry[];
}

export interface PermissionSection {
  /** `null` nếu module này không thuộc nhóm nào định nghĩa sẵn (permission mới thêm sau, chưa kịp xếp) — không có tiêu đề, hiện thẳng module. */
  sectionLabel: string | null;
  groups: ModuleGroup[];
}

function toModuleGroup(module: string, entries: RolePermissionEntry[]): ModuleGroup {
  return {
    module,
    label: moduleLabel(module),
    read: entries.find((e) => e.action === 'read'),
    create: entries.find((e) => e.action === 'create'),
    update: entries.find((e) => e.action === 'update'),
    special: entries.filter((e) => !['read', 'create', 'update'].includes(e.action)),
  };
}

/**
 * Gộp danh sách quyền phẳng (module.action) thành các nhóm theo `SECTIONS`, tách 3 action chuẩn
 * (read/create/update) vào 3 cột CRUD trong mỗi hàng module, còn lại vào "Đặc quyền mở rộng" —
 * theo bố cục đã duyệt (ADM-07). Không có action "delete" nào trong danh mục hiện tại (hệ thống
 * không xoá cứng dữ liệu nghiệp vụ, xem CLAUDE.md) nên cột đó luôn trống ở tầng hiển thị
 * (`RoleMatrixTable.tsx`), không xuất hiện ở đây.
 */
export function groupPermissionsBySection(permissions: readonly RolePermissionEntry[]): PermissionSection[] {
  const byModule = new Map<string, RolePermissionEntry[]>();
  for (const p of permissions) {
    const list = byModule.get(p.module) ?? [];
    list.push(p);
    byModule.set(p.module, list);
  }

  const sections: PermissionSection[] = [];
  const seenModules = new Set<string>();

  for (const section of SECTIONS) {
    const groups: ModuleGroup[] = [];
    for (const module of section.modules) {
      const entries = byModule.get(module);
      if (!entries) continue;
      groups.push(toModuleGroup(module, entries));
      seenModules.add(module);
    }
    if (groups.length === 0) continue;
    sections.push({ sectionLabel: groups.length > 1 ? section.label : null, groups });
  }

  // Module có trong dữ liệu nhưng chưa kịp xếp vào SECTIONS ở trên (permission mới thêm sau) —
  // vẫn hiển thị, không âm thầm mất hàng, chỉ không có tiêu đề nhóm.
  const leftoverModules = [...byModule.keys()].filter((m) => !seenModules.has(m)).sort();
  for (const module of leftoverModules) {
    sections.push({ sectionLabel: null, groups: [toModuleGroup(module, byModule.get(module)!)] });
  }

  return sections;
}