import type { DataScope, UserRole } from '@nexamed/shared';

/**
 * Nguồn sự thật của danh mục permission và ma trận phân quyền mặc định cho 5 vai trò hệ
 * thống — xem .claude/docs/security-audit.md mục "Ma trận mặc định seed cho 5 vai trò hệ
 * thống". Sửa ma trận thì sửa ở đây, KHÔNG sửa trực tiếp dữ liệu trong DB.
 *
 * Đặt ở packages/core vì đây là quy tắc nghiệp vụ thuần (không phụ thuộc Prisma/NestJS) —
 * dùng bởi seed script, guard kiểm quyền, và sau này có thể dùng lại ở web để hiển thị.
 */

export interface PermissionDefinition {
  module: string;
  action: string;
  description: string;
}

export const PERMISSIONS: readonly PermissionDefinition[] = [
  { module: 'patient', action: 'read', description: 'Xem hồ sơ hành chính bệnh nhân' },
  { module: 'patient', action: 'create', description: 'Tạo hồ sơ bệnh nhân' },
  { module: 'patient', action: 'update', description: 'Sửa hồ sơ bệnh nhân' },
  { module: 'patient', action: 'merge', description: 'Gộp hồ sơ bệnh nhân trùng' },
  // Xuất bệnh án PDF (S6-06, ADM-05) — TÁCH khỏi `patient.read` (global cho cả 4 vai trò lâm sàng,
  // chỉ xem KPI/tiền sử tóm tắt): bản PDF gồm TRỌN VẸN nội dung đã ký (SOAP/chẩn đoán/đơn thuốc
  // mọi lượt khám), nhạy cảm hơn hẳn — cùng tiền lệ tách quyền hẹp `invoice.refund`/`cash_voucher.report`.
  { module: 'patient', action: 'export_medical_record', description: 'Xuất bệnh án PDF (toàn bộ lượt khám)' },
  { module: 'appointment', action: 'read', description: 'Xem lịch hẹn' },
  { module: 'appointment', action: 'create', description: 'Tạo lịch hẹn' },
  { module: 'appointment', action: 'update', description: 'Sửa lịch hẹn' },
  { module: 'appointment', action: 'cancel', description: 'Huỷ lịch hẹn' },
  { module: 'encounter', action: 'read', description: 'Xem lượt khám và tiền sử' },
  // Tách khỏi `encounter.read` (docs/DECISIONS.md #223): `encounter.read` mở danh sách tiếp nhận/hàng đợi (lễ tân cũng có); xem NỘI DUNG lâm sàng của lượt khám
  // (chẩn đoán, ghi chú khám, đơn thuốc, kết quả) — màn khám, hộp "Chi tiết đợt khám", tab "Lịch sử khám chữa bệnh" ở hồ sơ bệnh nhân — cần quyền này.
  { module: 'encounter', action: 'read_clinical', description: 'Xem nội dung lâm sàng của lượt khám (chẩn đoán, ghi chú khám, đơn thuốc, kết quả)' },
  // 3 permission mới (Sprint 3, Tiếp nhận) — vá lỗ hổng ma trận seed từ S1-04b (chỉ có
  // encounter.read, chưa tính actor nào thực sự tạo/chuyển trạng thái encounter). Xem
  // docs/DECISIONS.md (entry Tiếp nhận) — receptionist check-in tạo encounter, bác sĩ chuyển
  // CHECKED_IN→IN_CONSULTATION, "bỏ về" (CHECKED_IN→CANCELLED) mirror appointment.cancel.
  { module: 'encounter', action: 'create', description: 'Tạo lượt khám (check-in)' },
  { module: 'encounter', action: 'update', description: 'Chuyển trạng thái lượt khám (bắt đầu khám)' },
  { module: 'encounter', action: 'cancel', description: 'Huỷ lượt khám ("bỏ về")' },
  // "Trung tâm Điều phối Tiếp nhận" — TÁCH khỏi encounter.update có chủ đích: encounter.update
  // đang personal cho doctor (Nhận ca/Trả về hàng chờ), mở rộng nó cho lễ tân sẽ vô tình cấp thêm
  // quyền không liên quan. Cùng tiền lệ tách quyền hẹp đã làm với invoice.refund/cash_voucher.report.
  { module: 'encounter', action: 'reassign', description: 'Đổi bác sĩ/Khoa phụ trách lượt khám (chỉ khi chưa vào khám)' },
  { module: 'vital_sign', action: 'create', description: 'Ghi sinh hiệu' },
  { module: 'diagnosis', action: 'create', description: 'Ghi chẩn đoán' },
  // Ký hồ sơ khám (Sprint 5, S5-02/03) — dùng làm quyền cho "Đính chính chẩn đoán" (mirror
  // `prescription.sign` tái dùng cho cả sign lẫn amend). Bản thân việc KÝ là side-effect của
  // "Hoàn tất khám" (`encounter.update`), không cần kiểm riêng — permission này chỉ gác đúng lúc
  // sửa hồ sơ ĐÃ KÝ. `clinical_note.sign` đã seed sẵn từ trước (dòng dưới), diagnosis thiếu nên
  // thêm ở đây cho đối xứng.
  { module: 'diagnosis', action: 'sign', description: 'Đính chính chẩn đoán đã ký' },
  { module: 'clinical_note', action: 'create', description: 'Ghi chú SOAP' },
  { module: 'clinical_note', action: 'sign', description: 'Ký ghi chú khám' },
  { module: 'prescription', action: 'create', description: 'Kê đơn thuốc' },
  { module: 'prescription', action: 'sign', description: 'Ký đơn thuốc' },
  { module: 'prescription', action: 'print', description: 'In đơn thuốc' },
  // "Chi nhánh" (docs/DECISIONS.md #231) — danh sách/thêm/sửa/ngưng chi nhánh của công ty và gán chi nhánh cho tài khoản; mặc định CHỈ clinic_admin.
  { module: 'branch', action: 'read', description: 'Xem danh sách chi nhánh' },
  { module: 'branch', action: 'manage', description: 'Thêm/sửa/ngưng chi nhánh' },
  // "Báo cáo toàn công ty" (Đợt 3 chi nhánh, docs/DECISIONS.md #235) — gộp Báo cáo dòng tiền / Sổ quỹ / Nhập-Xuất-Tồn của MỌI chi nhánh (kể cả chi nhánh chưa được gán). Chỉ mở rộng PHẠM VI;
  // vẫn phải có quyền xem của chính báo cáo đó (cash_voucher.report/read, stock_receipt.report). Mặc định CHỈ clinic_admin.
  { module: 'company_report', action: 'read', description: 'Xem báo cáo toàn công ty (gộp mọi chi nhánh)' },
  // Trang Tổng quan theo vai trò (docs/DECISIONS.md #279) — mỗi vai trò một quyền riêng để tài khoản tuỳ biến chọn được ai xem trang nào. `owner` = Tổng quan của chủ phòng khám (tiền, lượt khám, cảnh báo); mặc định CHỈ clinic_admin.
  { module: 'dashboard', action: 'owner', description: 'Xem Trang Tổng quan của chủ phòng khám (doanh thu, lượt khám, cảnh báo)' },
  // `cashier` = Tổng quan của thu ngân (phiếu chờ thu, tiền thu trong ngày theo phương thức/giờ). Mặc định lễ tân (thu ngân chính, PRD 4.7) có — #283.
  { module: 'dashboard', action: 'cashier', description: 'Xem Trang Tổng quan của thu ngân (phiếu chờ thu, tiền thu trong ngày)' },
  // `reception` = Tổng quan của lễ tân (lịch hẹn, hàng đợi, hẹn tái khám, bác sĩ nghỉ) — #284. Không có số tiền.
  { module: 'dashboard', action: 'reception', description: 'Xem Trang Tổng quan của lễ tân (lịch hẹn, hàng đợi, hẹn tái khám)' },
  { module: 'dashboard', action: 'doctor', description: 'Xem Trang Tổng quan của bác sĩ (lượt khám của mình, hàng chờ, kết quả mới, hẹn tái khám)' },
  // "Báo cáo ngày" (#287): tờ chốt ngày một hoặc nhiều chi nhánh. Gộp từ hai chi nhánh trở lên cần THÊM company_report.read. Mặc định CHỈ clinic_admin.
  { module: 'daily_report', action: 'read', description: 'Xem và xuất Báo cáo ngày' },
  // Nhóm báo cáo "Khám bệnh và vận hành" (#287): sổ khám bệnh, giờ cao điểm, thời gian chờ, huỷ và không đến, tái khám, nguồn đặt lịch. Gộp nhiều chi nhánh cần THÊM company_report.read. Mặc định CHỈ clinic_admin (chủ dự án chốt 05/11/2026).
  // Trang báo cáo "Bác sĩ" (#287): hiệu suất theo bác sĩ, cơ cấu kê đơn và chỉ định, giờ làm việc và lượt khám. Gộp nhiều chi nhánh cần THÊM company_report.read. Mặc định CHỈ clinic_admin (bác sĩ không xem trang này, chủ dự án chốt 05/11/2026).
  { module: 'doctor_report', action: 'read', description: 'Xem và xuất báo cáo Bác sĩ (hiệu suất theo bác sĩ, cơ cấu kê đơn và chỉ định, giờ làm việc và lượt khám)' },
  // Trang báo cáo "Doanh thu" (#287): theo kỳ, theo nhóm và dịch vụ, theo phương thức, phiếu chưa thu, theo thu ngân và chốt ca. Gộp nhiều chi nhánh cần THÊM company_report.read. Mặc định CHỈ clinic_admin.
  { module: 'revenue_report', action: 'read', description: 'Xem và xuất báo cáo Doanh thu (theo kỳ, theo nhóm và dịch vụ, theo phương thức, phiếu chưa thu, theo thu ngân và chốt ca)' },
  // Trang báo cáo "Thuốc và vật tư" (#287): đã phát, lãi gộp (có giá vốn), kiểm soát đặc biệt. 4 tab kho còn lại giữ quyền kho cũ. Gộp nhiều chi nhánh cần THÊM company_report.read. Mặc định CHỈ clinic_admin.
  { module: 'clinical_report', action: 'read', description: 'Xem và xuất báo cáo Chuyên môn (cơ cấu chẩn đoán ICD-10, cận lâm sàng)' },
  { module: 'obgyn_report', action: 'read', description: 'Xem và xuất báo cáo Sản phụ khoa (tab Gói thai sản cần thêm quyền báo cáo Doanh thu)' },
  { module: 'vaccination_report', action: 'read', description: 'Xem và xuất báo cáo Tiêm chủng (mũi đã tiêm, sổ tiêm, không tiêm và phản ứng, gói và mũi đến hạn)' },
  { module: 'quality_report', action: 'read', description: 'Xem và xuất báo cáo Chất lượng và tuân thủ (lượt khám chưa hoàn tất, liên thông đơn thuốc)' },
  { module: 'patient_report', action: 'read', description: 'Xem và xuất báo cáo Bệnh nhân (mới và cũ, tuổi giới địa bàn, bệnh nhân không quay lại)' },
  { module: 'pharmacy_report', action: 'read', description: 'Xem và xuất báo cáo Thuốc và vật tư (đã phát, lãi gộp, kiểm soát đặc biệt)' },
  { module: 'operations_report', action: 'read', description: 'Xem và xuất báo cáo Khám bệnh và vận hành (sổ khám bệnh, giờ cao điểm, thời gian chờ, huỷ và không đến, tái khám, nguồn đặt lịch)' },
  // Trang "Hẹn tái khám" (#285): `read` xem danh sách (lễ tân/quản trị toàn bộ, bác sĩ chỉ hẹn của lượt khám do mình khám — vì `encounter.read` của bác sĩ là global nên cần quyền riêng); `remind` ghi lần nhắc.
  // Tab "Hình ảnh & Tài liệu" của hồ sơ bệnh nhân (#299). Hai nhóm quyền độc lập: `patient_document` cho tệp LÂM SÀNG (kết quả cận lâm sàng, ảnh lâm sàng, loại khác),
  // `patient_contract` cho HỢP ĐỒNG VÀ GIẤY TỜ dịch vụ (lễ tân/thu ngân tải được hợp đồng nhưng không xem ảnh lâm sàng). Sửa tên/ghi chú/chuyển thư mục dùng quyền `upload` của nhóm.
  { module: 'patient_document', action: 'read', description: 'Xem hình ảnh và tài liệu lâm sàng của bệnh nhân (kết quả cận lâm sàng, ảnh lâm sàng, loại khác)' },
  { module: 'patient_document', action: 'upload', description: 'Tải lên, sửa thông tin và xếp thư mục cho hình ảnh, tài liệu lâm sàng' },
  { module: 'patient_document', action: 'delete', description: 'Xoá hình ảnh, tài liệu lâm sàng của bệnh nhân' },
  // Tiền sử sinh (gói Nhi N1, #330) — quyền RIÊNG để lễ tân nhập trước cho bác sĩ mà không phải mở quyền xem dữ liệu lâm sàng khác. `update` = thêm và sửa.
  { module: 'patient_birth_history', action: 'read', description: 'Xem tiền sử sinh của bệnh nhân (tuổi thai, cách sinh, cân nặng và chiều dài lúc sinh, Apgar)' },
  { module: 'patient_birth_history', action: 'update', description: 'Ghi và sửa tiền sử sinh của bệnh nhân (chỉ ở chi nhánh loại Nhi khoa)' },
  // Hồ sơ quản lý dài hạn (gói Sản phụ khoa S0, #359): bác sĩ và quản trị. Người chỉ có `patient.read` thấy nhãn "Đang có hồ sơ thai kỳ", không thấy tên, ghi chú, danh sách lượt khám.
  { module: 'care_episode', action: 'read', description: 'Xem hồ sơ thai kỳ của bệnh nhân (tên, ghi chú, các lượt khám đã gắn)' },
  { module: 'care_episode', action: 'manage', description: 'Mở, đóng, mở lại hồ sơ thai kỳ; gắn và gỡ lượt khám' },
  // Tiền sử và phiếu khám sản phụ khoa (gói Sản phụ khoa S1, #360). `restricted_info.read` KHÔNG cấp sẵn cho vai trò nào, kể cả quản trị: bác sĩ có lượt khám với người bệnh tự xem được, người khác mở khẩn có lý do.
  { module: 'patient_obgyn_history', action: 'read', description: 'Xem tiền sử sản phụ khoa của bệnh nhân (phần hạn chế bị che)' },
  { module: 'patient_obgyn_history', action: 'update', description: 'Ghi và sửa tiền sử sản phụ khoa của bệnh nhân (chỉ ở chi nhánh loại Sản phụ khoa)' },
  { module: 'gynecological_exam', action: 'read', description: 'Xem phiếu khám phụ khoa của lượt khám' },
  { module: 'gynecological_exam', action: 'update', description: 'Ghi và đính chính phiếu khám phụ khoa của lượt khám' },
  // Hồ sơ phá thai (S6, #367): xem không có quyền riêng, theo `restricted_info` (bác sĩ có lượt khám, người được cấp, mở khẩn). Quản trị không ghi được.
  { module: 'abortion_record', action: 'update', description: 'Ghi và ký hồ sơ phá thai: tuổi thai, phương pháp, cam kết, thực hiện, kết quả' },
  { module: 'abortion_record', action: 'support', description: 'Ghi phần tư vấn và theo dõi sau thủ thuật của hồ sơ phá thai' },
  // Phụ khoa ngoài thai kỳ (S7, #368): tầm soát cổ tử cung, tránh thai, thủ thuật. Phiếu thủ thuật tách quyền ghi vì chỉ bác sĩ ký; `support` để điều dưỡng ghi mũi tiêm và theo dõi.
  { module: 'gyn_care', action: 'read', description: 'Xem kết quả tầm soát cổ tử cung, biện pháp tránh thai và phiếu thủ thuật' },
  { module: 'gyn_care', action: 'update', description: 'Xác nhận việc tiếp theo sau tầm soát, ghi kết quả và biện pháp nơi khác' },
  { module: 'gyn_care', action: 'support', description: 'Ghi mũi tiêm tránh thai và theo dõi sau thủ thuật' },
  { module: 'procedure_record', action: 'update', description: 'Ghi, ký và đính chính phiếu thủ thuật' },
  // Trang "Theo dõi phụ khoa": người không có `gyn_care.read` (lễ tân) chỉ thấy ngày cần hẹn.
  { module: 'gyn_follow_up', action: 'read', description: 'Xem danh sách theo dõi phụ khoa (người đến hạn, cuộc gọi)' },
  { module: 'gyn_follow_up', action: 'contact', description: 'Ghi cuộc gọi ở trang Theo dõi phụ khoa' },
  { module: 'antenatal_exam', action: 'read', description: 'Xem phiếu khám thai, phiếu khám sau sinh và diễn biến thai kỳ' },
  { module: 'antenatal_exam', action: 'update', description: 'Ghi và đính chính phiếu khám thai, phiếu khám sau sinh của lượt khám' },
  // Trang "Theo dõi thai kỳ" (#362): quyền riêng để lễ tân gọi hẹn mà không phải mở quyền xem hồ sơ thai kỳ.
  // Khám sau sinh (S9, #370): phiếu dùng quyền phiếu khám thai; phần sàng lọc trầm cảm là thông tin hạn chế nên người ghi chỉ xem lại được khi lượt chưa hoàn tất.
  { module: 'postpartum_screening', action: 'record', description: 'Ghi sàng lọc trầm cảm sau sinh (hai câu hỏi và thang EPDS)' },
  { module: 'pregnancy_follow_up', action: 'read', description: 'Xem danh sách theo dõi thai kỳ (tuổi thai, việc cần hẹn, cuộc gọi)' },
  { module: 'pregnancy_follow_up', action: 'contact', description: 'Ghi cuộc gọi cho thai phụ ở trang Theo dõi thai kỳ' },
  // Sổ khám thai (#362): xem, in và xuất Excel chung một quyền.
  { module: 'antenatal_register', action: 'read', description: 'Xem, in và xuất Excel Sổ khám thai của chi nhánh (kết quả HIV, giang mai bị che)' },
  { module: 'restricted_info', action: 'read', description: 'Xem thông tin hạn chế của mọi bệnh nhân (phá thai, bệnh lây qua đường tình dục, HIV)' },
  // Thuốc bệnh nhân đang dùng (#338) — dùng để kiểm tương tác khi kê đơn. `read` = xem (đơn đã ký còn trong số ngày dùng + thuốc ngoài phòng khám); `manage` = thêm thuốc ngoài phòng khám và Ngừng dùng.
  { module: 'patient_external_medication', action: 'read', description: 'Xem thuốc bệnh nhân đang dùng (từ đơn đã ký của phòng khám và thuốc ngoài phòng khám)' },
  { module: 'patient_external_medication', action: 'manage', description: 'Thêm thuốc bệnh nhân đang dùng ngoài phòng khám và bấm Ngừng dùng' },
  { module: 'patient_contract', action: 'read', description: 'Xem hợp đồng và giấy tờ dịch vụ của bệnh nhân' },
  { module: 'patient_contract', action: 'upload', description: 'Tải lên, sửa thông tin và xếp thư mục cho hợp đồng, giấy tờ dịch vụ' },
  { module: 'patient_contract', action: 'delete', description: 'Xoá hợp đồng, giấy tờ dịch vụ của bệnh nhân' },
  { module: 'follow_up', action: 'read', description: 'Xem danh sách Hẹn tái khám' },
  { module: 'follow_up', action: 'remind', description: 'Ghi lần nhắc hẹn tái khám (đã gọi, không nghe máy...)' },
  // Chi phí vật tư theo dịch vụ (#297 GĐ4): `read` xem vật tư/thuốc đã ghi (tên + số lượng, KHÔNG giá vốn); `record` người thực hiện dịch vụ ghi tiêu hao; `reverse` đảo phiếu + hoàn kho; `norm` khai định mức trong form dịch vụ; `report` xem giá vốn + báo cáo (chỉ quản lý).
  { module: 'service_consumption', action: 'read', description: 'Xem vật tư và thuốc đã ghi tiêu hao theo dịch vụ (không kèm giá vốn)' },
  { module: 'service_consumption', action: 'record', description: 'Ghi vật tư và thuốc tiêu hao cho dịch vụ đã thực hiện' },
  { module: 'service_consumption', action: 'reverse', description: 'Đảo phiếu tiêu hao và hoàn kho' },
  { module: 'service_consumption', action: 'norm', description: 'Khai định mức vật tư tiêu hao của dịch vụ' },
  { module: 'service_consumption', action: 'report', description: 'Xem giá vốn tiêu hao và báo cáo Chi phí vật tư theo dịch vụ' },
  { module: 'clinic_config', action: 'read', description: 'Xem cấu hình phòng khám' },
  { module: 'clinic_config', action: 'update', description: 'Sửa cấu hình phòng khám' },
  { module: 'user_account', action: 'read', description: 'Xem tài khoản người dùng' },
  { module: 'user_account', action: 'manage', description: 'Tạo/sửa/khoá tài khoản, gán vai trò' },
  // Mở khoá tài khoản bị khoá do đăng nhập sai (docs/DECISIONS.md #239) — tách khỏi `manage` để cấp riêng cho người trực chi nhánh. Chỉ mở khoá được tài khoản có chung ít nhất một chi nhánh với người thao tác. Mặc định clinic_admin/system_admin.
  { module: 'user_account', action: 'unlock', description: 'Mở khoá tài khoản bị khoá do đăng nhập sai' },
  { module: 'role_permission', action: 'read', description: 'Xem danh sách vai trò (để chọn vai trò khi thêm/sửa tài khoản)' },
  { module: 'role_permission', action: 'manage', description: 'Cấu hình ma trận phân quyền' },
  { module: 'audit_log', action: 'read', description: 'Xem nhật ký hoạt động' },
  { module: 'reference_catalog', action: 'read', description: 'Xem danh mục dùng chung (dân tộc, quốc tịch...)' },
  { module: 'reference_catalog', action: 'manage', description: 'Thêm/sửa/ẩn mục trong danh mục dùng chung' },
  // Danh mục "Dị nguyên" (docs/DECISIONS.md #069) — permission RIÊNG, không tái dùng
  // reference_catalog.* dù cùng bản chất "danh mục dùng chung toàn hệ thống": Dị nguyên nằm ở
  // trang "Danh mục Chuyên môn" (lâm sàng), reference_catalog nằm ở "Danh mục hành chính" — tách
  // permission theo đúng khu vực trang, cùng lý do icd10_catalog không tái dùng reference_catalog.*.
  { module: 'allergen_catalog', action: 'read', description: 'Xem danh mục Dị nguyên' },
  // `create` tách riêng khỏi `manage` (Sprint 5) — cho phép lễ tân/điều dưỡng/bác sĩ tự thêm dị
  // nguyên mới NGAY lúc nhập Tiền sử (không phải chờ clinic_admin), nhưng KHÔNG cho sửa/ẩn mục đã
  // có (vẫn chỉ clinic_admin qua `manage`, tránh sửa/xoá nhầm dữ liệu dùng chung toàn hệ thống).
  { module: 'allergen_catalog', action: 'create', description: 'Tạo dị nguyên mới (không sửa/ẩn)' },
  { module: 'allergen_catalog', action: 'manage', description: 'Thêm/sửa/ẩn Nhóm dị nguyên và Dị nguyên' },
  // Tương tác thuốc (docs/DECISIONS.md #338): `read` xem danh mục cặp tương tác (bác sĩ/điều dưỡng); `manage` thêm/sửa/xoá cặp phòng khám tự thêm và tạm tắt/bật lại cặp Bộ Y tế kèm lý do (clinic_admin).
  { module: 'drug_interaction', action: 'read', description: 'Xem danh mục tương tác thuốc' },
  { module: 'drug_interaction', action: 'manage', description: 'Thêm/sửa/xoá cặp tương tác của phòng khám, tạm tắt/bật lại cặp Bộ Y tế' },
  // Danh mục vắc-xin + lịch tiêm (docs/DECISIONS.md #341, gói "Tiêm chủng"): `read` xem danh mục (bác sĩ/điều dưỡng); `manage` thêm/sửa vắc-xin và lịch mũi (quản trị phòng khám).
  { module: 'vaccine_catalog', action: 'read', description: 'Xem danh mục vắc-xin và lịch tiêm' },
  { module: 'vaccine_catalog', action: 'manage', description: 'Thêm/sửa vắc-xin và lịch mũi tiêm' },
  // "Bán gói tiêm" (#341 lát 3b): tư vấn, lưu nháp, chốt gói chuyển Thu ngân, sửa/huỷ gói chưa thu. Quyền RIÊNG, không dựa `vaccine_catalog.*`
  // (lễ tân bán gói nhưng không xem danh mục vắc-xin) — các API của màn bán tự trả gói mẫu/sản phẩm cần cho việc bán. Thu tiền vẫn là `invoice.*`.
  { module: 'vaccine_pack', action: 'sell', description: 'Bán gói tiêm (tư vấn, chốt gói, sửa và huỷ gói chưa thu tiền)' },
  // "Gói tiêm đã mua" ở hồ sơ bệnh nhân (#341 lát 3b mục 5b, chủ dự án chốt 16/12/2026): XEM gói (mũi, lịch, giá); đổi ngày mũi vẫn cần `vaccine_pack.sell`.
  { module: 'vaccine_pack', action: 'read', description: 'Xem gói tiêm đã mua trong hồ sơ bệnh nhân' },
  // Gói thai sản trả trước (#369): `read` xem gói và số lượt còn lại; `sell` tư vấn, bán, đổi gói, chuyển một lượt sang thu lẻ. Thu tiền là `invoice.*`, huỷ và hoàn là `invoice.refund`.
  { module: 'maternity_pack', action: 'read', description: 'Xem gói thai sản và số lượt còn lại' },
  { module: 'maternity_pack', action: 'sell', description: 'Bán và đổi gói thai sản, chuyển lượt trong gói sang thu lẻ' },
  // "Thực hiện tiêm" (#341 lát 4b, chủ dự án chốt 17/12/2026): chọn phòng/bàn tiêm, xem Hàng đợi tiêm, nhận ca, ghi mũi (chọn lô, trừ kho), "Không tiêm được".
  { module: 'vaccination', action: 'administer', description: 'Thực hiện tiêm (hàng đợi tiêm, ghi mũi tiêm, không tiêm được)' },
  // "Ghi sổ tiêm" (#341 lát 4c, chủ dự án chốt 18/12/2026): ghi mũi đã tiêm nơi khác và đính chính sổ tiêm (có lý do). Xem sổ chỉ cần `patient.read`.
  // "Kế hoạch vắc-xin" (#345, chủ dự án chốt 22/12/2026): hai quyền riêng, mặc định CHỈ clinic_admin. Tạo đơn đặt hàng vẫn theo `purchase_order.create`.
  { module: 'vaccine_plan', action: 'read', description: 'Xem kế hoạch vắc-xin (nhu cầu, tồn kho, bảng dự toán đã lập)' },
  { module: 'vaccine_plan', action: 'estimate', description: 'Lập dự toán vắc-xin (lập, sửa bảng dự toán)' },
  { module: 'vaccination', action: 'record', description: 'Ghi sổ tiêm (mũi tiêm nơi khác, đính chính sổ tiêm)' },
  // Danh mục thuốc (Sprint 4, S4-03) — theo tenant (khác allergen_catalog/reference_catalog toàn hệ
  // thống). `drug.read` mở cho mọi vai trò lâm sàng (bác sĩ tìm thuốc lúc kê đơn). `create`/`update`
  // tách riêng (docs/DECISIONS.md #156, chủ dự án yêu cầu — trước gộp `manage`, cột "Thêm"/"Sửa" ở
  // trang Vai trò & Phân quyền luôn trống) — dùng chung cho cả `drug`/`supplier`/`warehouse` (cùng
  // module `drug`, #146/#148), hiện chỉ `clinic_admin` có cả hai (`global`).
  { module: 'drug', action: 'read', description: 'Xem danh mục thuốc' },
  { module: 'drug', action: 'create', description: 'Thêm thuốc/vật tư/kho mới' },
  { module: 'drug', action: 'update', description: 'Sửa/ẩn thuốc/vật tư/kho' },
  // Nhà cung cấp + Đối tác xét nghiệm (#291) — TÁCH khỏi `drug.*` (trước dùng chung quyền kho thuốc): xem nhà cung cấp không nhất thiết phải gắn với kho. `read` mở cho mọi vai trò đang có `drug.read`;
  // `create`/`update` chỉ clinic_admin. Vai trò tuỳ biến đang có `drug.*` được cấp tương ứng MỘT LẦN lúc API khởi động (`migrateSupplierPermissions`).
  { module: 'supplier', action: 'read', description: 'Xem nhà cung cấp và đối tác xét nghiệm' },
  { module: 'supplier', action: 'create', description: 'Thêm nhà cung cấp/đối tác xét nghiệm' },
  { module: 'supplier', action: 'update', description: 'Sửa/ngưng nhà cung cấp/đối tác xét nghiệm' },
  // "Gửi mẫu đối tác" (#291): hàng đợi gửi mẫu cho đối tác xét nghiệm. `read` xem hàng đợi; `send` gửi mẫu đi / ghi đối tác không nhận; `receive` nhận kết quả PDF (giai đoạn sau). Duyệt kết quả dùng `lab_result.approve`.
  { module: 'lab_partner', action: 'read', description: 'Xem hàng đợi Gửi mẫu đối tác' },
  { module: 'lab_partner', action: 'send', description: 'Gửi mẫu cho đối tác, ghi đối tác không nhận mẫu' },
  { module: 'lab_partner', action: 'receive', description: 'Nhận kết quả từ đối tác xét nghiệm' },
  // Kho Thuốc GĐ5 (trải nghiệm kê đơn) — "Đơn thuốc mẫu" dùng CHUNG toàn tenant. `read` mở cho mọi
  // vai trò lâm sàng (chọn mẫu lúc kê đơn); `manage` (thêm/sửa/xoá mẫu) chỉ bác sĩ/clinic_admin —
  // điều dưỡng không tự quyết định phác đồ/liều dùng mẫu.
  { module: 'prescription_template', action: 'read', description: 'Xem đơn thuốc mẫu' },
  { module: 'prescription_template', action: 'manage', description: 'Thêm/sửa/ẩn đơn thuốc mẫu' },
  // Điều trị & Hẹn tái khám (docs/DECISIONS.md #222) — "Mẫu lời dặn" dùng CHUNG toàn tenant, đúng khuôn prescription_template: `read` bác sĩ/điều dưỡng/clinic_admin (chọn mẫu lúc soạn lời dặn), `manage` chỉ bác sĩ/clinic_admin.
  { module: 'advice_template', action: 'read', description: 'Xem mẫu lời dặn' },
  { module: 'advice_template', action: 'manage', description: 'Thêm/sửa/ẩn mẫu lời dặn' },
  // Cận lâm sàng GĐ1 (docs/DECISIONS.md #212) — Danh mục dịch vụ kỹ thuật + Chỉ số xét nghiệm (cùng 1 trang).
  // `read` mở cho mọi vai trò lâm sàng (chọn dịch vụ lúc chỉ định, xem khoảng tham chiếu); `create`/`update`
  // chỉ clinic_admin, đúng khuôn `drug` (#156).
  { module: 'technical_service', action: 'read', description: 'Xem danh mục dịch vụ kỹ thuật và chỉ số xét nghiệm' },
  { module: 'technical_service', action: 'create', description: 'Thêm dịch vụ kỹ thuật/chỉ số xét nghiệm' },
  { module: 'technical_service', action: 'update', description: 'Sửa/ẩn dịch vụ kỹ thuật/chỉ số xét nghiệm' },
  // "Mẫu kết quả" dùng chung toàn tenant (đúng khuôn `prescription_template`): `read` mọi vai trò lâm sàng
  // (chèn mẫu lúc nhập kết quả), `manage` bác sĩ/clinic_admin.
  { module: 'result_template', action: 'read', description: 'Xem mẫu kết quả cận lâm sàng' },
  { module: 'result_template', action: 'manage', description: 'Thêm/sửa/ẩn mẫu kết quả cận lâm sàng' },
  // Cận lâm sàng GĐ2 (docs/DECISIONS.md #212) — Gói dịch vụ + Bảng giá có thời hạn. `read` mở cho mọi vai trò cần
  // tra giá lúc tiếp nhận/chỉ định/phát thuốc (cũng là quyền của endpoint "Tra thử giá"); `create`/`update`
  // chỉ clinic_admin (đổi bảng giá là đổi tiền thật tại quầy), đúng khuôn `technical_service`.
  { module: 'service_package', action: 'read', description: 'Xem gói dịch vụ' },
  { module: 'service_package', action: 'create', description: 'Thêm gói dịch vụ' },
  { module: 'service_package', action: 'update', description: 'Sửa/ngừng gói dịch vụ' },
  { module: 'price_list', action: 'read', description: 'Xem bảng giá và tra giá áp dụng' },
  { module: 'price_list', action: 'create', description: 'Tạo bảng giá có thời hạn' },
  { module: 'price_list', action: 'update', description: 'Sửa/ngừng bảng giá có thời hạn' },
  // Cận lâm sàng GĐ3 (docs/DECISIONS.md #212) — Chỉ định cận lâm sàng của bác sĩ. `create` gồm thêm/bớt dòng, đổi số lượng, chỉ định ra ngoài và
  // in phiếu — bác sĩ chỉ với lượt khám của mình (personal); `read` mở cho lễ tân/điều dưỡng (thu tiền, theo dõi).
  { module: 'clinical_order', action: 'read', description: 'Xem phiếu chỉ định cận lâm sàng' },
  { module: 'clinical_order', action: 'create', description: 'Chỉ định/sửa/in phiếu chỉ định cận lâm sàng' },
  // Cận lâm sàng GĐ4 (#212, #215) — Hàng đợi & kết quả, TÁCH 2 NHÓM theo menu: `lab_result` (Xét nghiệm) và `imaging_result` (Chẩn đoán hình ảnh + Thăm dò chức năng).
  // Có `read` của nhóm nào thì thấy menu của nhóm đó. `read` xem hàng đợi/kết quả; `enter` lấy mẫu/gọi vào phòng + nhập kết quả (kỹ thuật viên, điều dưỡng);
  // `approve` duyệt & trả kết quả (bản ký) — chỉ bác sĩ/clinic_admin mặc định, tách khỏi `enter` để kỹ thuật viên không tự ký kết quả.
  { module: 'lab_result', action: 'read', description: 'Xem hàng đợi và kết quả xét nghiệm' },
  { module: 'lab_result', action: 'enter', description: 'Lấy mẫu, nhập và gửi duyệt kết quả xét nghiệm' },
  { module: 'lab_result', action: 'approve', description: 'Duyệt và trả kết quả xét nghiệm (ký)' },
  { module: 'imaging_result', action: 'read', description: 'Xem hàng đợi và kết quả chẩn đoán hình ảnh, thăm dò chức năng' },
  { module: 'imaging_result', action: 'enter', description: 'Gọi vào phòng, nhập và gửi duyệt kết quả chẩn đoán hình ảnh, thăm dò chức năng' },
  { module: 'imaging_result', action: 'approve', description: 'Duyệt và trả kết quả chẩn đoán hình ảnh, thăm dò chức năng (ký)' },
  // Cấu hình sao lưu dữ liệu (#217) — cấu hình của CẢ MÁY CHỦ on-premise: chỉ quản trị hệ thống + quản lý phòng khám bản cài tại chỗ (máy không có container sao lưu thì mục này ẩn).
  { module: 'system_backup', action: 'read', description: 'Xem cấu hình và trạng thái sao lưu dữ liệu' },
  { module: 'system_backup', action: 'manage', description: 'Sửa cấu hình sao lưu dữ liệu và bấm "Sao lưu ngay"' },
  // Cập nhật phần mềm (docs/DECISIONS.md #236, bước 2) — XEM và KIỂM TRA bản mới; cùng nhóm quyền với sao lưu (cấu hình của cả máy chủ). `apply` (áp dụng cập nhật) thêm khi làm bộ cập nhật thật.
  { module: 'software_update', action: 'read', description: 'Xem trạng thái và kiểm tra cập nhật phần mềm' },
  // Thu ngân cơ bản (Sprint 5/6, BIL-01→04) — không có `invoice.create` riêng: phiếu thu luôn tạo
  // tự động kèm `encounter.create` (check-in/tiếp nhận trực tiếp), không có endpoint tạo riêng.
  { module: 'invoice', action: 'read', description: 'Xem phiếu thu' },
  { module: 'invoice', action: 'update', description: 'Đánh dấu đã thu/chưa thu, chọn phương thức thanh toán' },
  { module: 'invoice', action: 'print', description: 'In phiếu thu' },
  // #085 — TÁCH khỏi `invoice.update` có chủ đích: "thu tiền vào" và "trả tiền ra khỏi két" là 2
  // mức nhạy cảm khác hẳn nhau. Mặc định CHỈ `clinic_admin` có (lễ tân KHÔNG) — chủ phòng khám tự
  // cấp thêm cho lễ tân qua màn "Vai trò & Phân quyền" nếu tin tưởng/quy mô nhỏ.
  { module: 'invoice', action: 'refund', description: 'Hoàn tiền phiếu thu của lượt khám đã huỷ' },
  // Hoàn tiền MỘT PHẦN theo dòng thuốc (docs/DECISIONS.md #203) — khách trả lại thuốc, lượt khám vẫn
  // bình thường. Quyền RIÊNG (chủ dự án chốt): lễ tân/thu ngân có sẵn mặc định, KHÁC `invoice.refund`
  // (hoàn toàn phần cho lượt khám đã huỷ, chỉ clinic_admin).
  { module: 'invoice', action: 'refund_drug', description: 'Hoàn tiền từng dòng thuốc (khách trả thuốc)' },
  // "Khách không làm dịch vụ" (docs/DECISIONS.md #280) — bác sĩ đã chỉ định dịch vụ kỹ thuật nhưng ra
  // quầy khách không muốn làm. Quyền HẸP, mặc định cấp lễ tân + clinic_admin, đúng tiền lệ
  // `invoice.refund_drug` ngay trên: việc này phát sinh ở QUẦY nên người đứng quầy phải tự làm được.
  // CỐ Ý KHÔNG cấp `clinical_order.create` cho lễ tân thay vì tạo quyền này — quyền đó còn cho phép
  // THÊM chỉ định, là hành vi lâm sàng, không phải việc của quầy. Máy chủ tự chọn nhánh theo trạng
  // thái phiếu (chưa thu → gỡ dòng; đã thu → hoàn tiền) nên một quyền phủ cả hai nhánh là đủ.
  { module: 'invoice', action: 'cancel_service', description: 'Bỏ dịch vụ kỹ thuật khách không làm (gỡ khỏi phiếu hoặc hoàn tiền) và hoàn tiền mũi tiêm lẻ không tiêm được' },
  // "Tạm nghỉ / Đóng ca" của bác sĩ — RBAC chỉ gác "ai được PHÉP THỬ" (giống mọi permission khác);
  // bác sĩ tự thao tác cho chính mình luôn qua được (scope personal). Lễ tân/clinic_admin thao tác
  // hộ CÒN CẦN THÊM 2 công tắc `ClinicSettings.allowEmergencyEndShift`/`allowReceptionistEndShift`
  // (kiểm trong service, không phải ở đây) — RBAC không phân biệt được ĐANG BẬT/TẮT cấu hình.
  { module: 'doctor_availability', action: 'update', description: 'Đổi trạng thái sẵn sàng nhận bệnh (Tạm nghỉ/Đóng ca) của bác sĩ' },
  // "Đăng ký ca làm việc" (Giai đoạn 2 của #101) — MỌI nhân viên tự đăng ký ca cho chính mình
  // (`create`=personal), tự xoá được TRONG ĐÚNG NGÀY ĐĂNG KÝ (điều kiện thời gian kiểm ở tầng
  // Service, không phải RBAC — cùng lý do 2 công tắc `doctor_availability` không nằm ở đây). Không
  // có action "update" (PATCH) — đổi ca = xoá rồi đăng ký lại, đơn giản hơn PATCH nhiều trường.
  // `create`/`read`/`delete` scope `global` (mặc định CHỈ clinic_admin) là NGƯỜI QUẢN LÝ tạo/xem/
  // xoá HỘ toàn bộ nhân viên, không giới hạn thời gian. Đây là ca ĐẦU TIÊN trong dự án một
  // permission có scope khác nhau THEO VAI TRÒ cho CÙNG action (`create`: personal cho 4 vai trò
  // thường, global cho clinic_admin) — không có tiền lệ tương tự trước đó.
  { module: 'work_shift_assignment', action: 'create', description: 'Đăng ký ca làm việc (cho chính mình, hoặc hộ người khác nếu có quyền quản lý)' },
  { module: 'work_shift_assignment', action: 'read', description: 'Xem lịch làm việc đã đăng ký' },
  { module: 'work_shift_assignment', action: 'delete', description: 'Xoá ca làm việc đã đăng ký (của người khác, hoặc quá hạn tự xoá)' },
  // "Khoá bảng ca" theo tháng (2026-09-03) — đặc quyền mở rộng (action ngoài read/create/update nên
  // tự rơi vào cột "Đặc quyền mở rộng" ở màn Vai trò & Phân quyền, không cần sửa gì thêm ở web).
  // Mặc định CHỈ clinic_admin/system_admin có (xem DEFAULT_ROLE_PERMISSIONS) — tenant tự cấp thêm
  // cho vai trò tuỳ biến khác (ví dụ "Hành chính nhân sự") nếu cần đối chiếu/sửa lại sau khi chốt
  // tháng, phục vụ nghiệp vụ chấm công/tính lương (v2, chưa xây — đây chỉ chuẩn bị nền).
  { module: 'work_shift_assignment', action: 'unlock', description: 'Sửa/xoá lịch làm việc dù tháng đã khoá (chốt bảng ca)' },
  // "Đơn xin nghỉ" (#224) — nghỉ là bản ghi RIÊNG trên ca đã đăng ký (ca giữ nguyên). `read`/`create`
  // personal cho vai trò đăng ký ca được (xem/xin nghỉ cho CHÍNH MÌNH), global cho clinic_admin xem cả
  // phòng khám. `approve` (duyệt/từ chối/huỷ đơn đã duyệt) và `file_on_behalf` (ghi nghỉ hộ, duyệt
  // luôn) mặc định CHỈ clinic_admin, tenant cấp thêm cho vai trò tuỳ biến nếu cần.
  // "Duyệt đăng ký ca theo tháng" (#225) — duyệt/trả lại bảng đăng ký tháng của từng nhân viên; mặc định CHỈ clinic_admin.
  { module: 'work_shift_assignment', action: 'approve', description: 'Duyệt hoặc trả lại bảng đăng ký ca theo tháng của nhân viên' },
  // "Đổi ca" (#225) — đổi 2 ca cho nhau giữa 2 nhân viên; chỉ người nhận xác nhận. `read` personal = yêu cầu liên quan mình, global = lịch sử cả phòng khám (quản lý chỉ xem).
  { module: 'shift_swap', action: 'read', description: 'Xem yêu cầu đổi ca (của mình hoặc lịch sử cả phòng khám)' },
  { module: 'shift_swap', action: 'create', description: 'Gửi, xác nhận, từ chối, huỷ yêu cầu đổi ca của chính mình' },
  { module: 'leave_request', action: 'read', description: 'Xem đơn xin nghỉ (của mình hoặc toàn phòng khám)' },
  { module: 'leave_request', action: 'create', description: 'Xin nghỉ trên ca đã đăng ký (cho chính mình), rút đơn chưa duyệt' },
  { module: 'leave_request', action: 'approve', description: 'Duyệt/từ chối đơn xin nghỉ, huỷ đơn nghỉ đã duyệt' },
  { module: 'leave_request', action: 'file_on_behalf', description: 'Ghi nghỉ hộ nhân viên (duyệt luôn)' },
  // Vá lỗ hổng thật (cùng dạng #030/#064 "lễ tân không có quyền đọc module khác"): `GET
  // /work-shifts` (danh mục MẪU ca) trước đây chỉ gắn `clinic_config.read` — MỌI nhân viên tự
  // đăng ký ca (`work_shift_assignment.create=personal` ở trên) nhưng KHÔNG xem được chính danh
  // mục mẫu ca để chọn, vì `clinic_config.read` mặc định chỉ `clinic_admin` có. Tách quyền đọc
  // RIÊNG, tối thiểu (không lộ gì nhạy cảm hơn tên/giờ/màu ca) — global cho mọi vai trò cần tự
  // đăng ký ca. `POST`/`PATCH /work-shifts` (thêm/sửa mẫu ca) GIỮ NGUYÊN `clinic_config.update`,
  // chỉ clinic_admin quản lý danh mục.
  { module: 'work_shift', action: 'read', description: 'Xem danh mục mẫu ca làm việc' },
  // "Chốt ca" (đối soát tiền mặt/két, ngoài kế hoạch, mockup duyệt 2026-09-03) — KHÔNG liên quan
  // `work_shift`/`work_shift_assignment` ở trên (đăng ký ca làm việc nhân viên, #101) dù tên gần
  // giống nhau: đây là phiên làm việc CỦA KÉT TIỀN MẶT (mở/đóng/đối soát), một khái niệm hoàn
  // toàn khác. `create` dùng chung cho cả mở lẫn chốt ca (không tách riêng, cùng tinh thần
  // `encounter.create` dùng chung check-in/tiếp nhận trực tiếp).
  { module: 'cashier_shift', action: 'create', description: 'Mở ca / Chốt ca (đối soát tiền mặt)' },
  { module: 'cashier_shift', action: 'read', description: 'Xem ca đang mở và lịch sử phiếu chốt ca' },
  // Duyệt phiếu / Xử lý chênh lệch / Mở khoá sửa sau khi chốt — nhóm hành động của Quản lý, mặc
  // định CHỈ clinic_admin (đúng tinh thần `invoice.refund`).
  { module: 'cashier_shift', action: 'manage', description: 'Duyệt phiếu, xử lý chênh lệch, mở khoá sửa phiếu chốt ca' },
  // "Thu chi tại quầy" (Sổ quỹ & Thu chi GĐ1, mockup Artifact duyệt trước khi code) — `cash_account`
  // (Quỹ) tách `read`/`manage` đúng khuôn `reference_catalog`: mọi vai trò lập phiếu cần đọc danh
  // sách quỹ để chọn, chỉ clinic_admin quản lý (thêm/sửa/ẩn quỹ).
  { module: 'cash_account', action: 'read', description: 'Xem danh sách Quỹ (tiền mặt/ngân hàng)' },
  { module: 'cash_account', action: 'manage', description: 'Thêm/sửa/ẩn Quỹ' },
  // `cash_voucher.update` mặc định `personal` cho receptionist (chỉ sửa/huỷ phiếu do CHÍNH mình
  // lập, kiểm ở Service — cùng khuôn `work_shift_assignment`/`cashier_shift`, RBAC chỉ gác "được
  // thử"), `global` cho clinic_admin (sửa/huỷ phiếu của bất kỳ ai).
  { module: 'cash_voucher', action: 'create', description: 'Lập phiếu thu/chi ngoài dịch vụ khám' },
  { module: 'cash_voucher', action: 'read', description: 'Xem danh sách/chi tiết phiếu thu/chi' },
  { module: 'cash_voucher', action: 'update', description: 'Sửa/huỷ phiếu thu/chi' },
  // Duyệt/Từ chối phiếu chờ duyệt — chỉ có ý nghĩa khi tenant bật công tắc
  // `cashVoucherApprovalEnabled` (mặc định TẮT); mặc định CHỈ clinic_admin, đúng tinh thần
  // `cashier_shift.manage`/`invoice.refund`.
  { module: 'cash_voucher', action: 'approve', description: 'Duyệt/Từ chối phiếu thu/chi đang chờ duyệt' },
  // "Sổ quỹ & Thu chi" GĐ2 — Sổ quỹ (tra cứu vận hành hằng ngày) dùng LẠI `cash_voucher.read`
  // (receptionist+clinic_admin). Báo cáo dòng tiền (tổng hợp toàn phòng khám + xuất Excel) là báo
  // cáo quản trị — permission RIÊNG, mặc định CHỈ clinic_admin, đúng tinh thần `cashier_shift.manage`.
  { module: 'cash_voucher', action: 'report', description: 'Xem Sổ quỹ tổng hợp + Báo cáo dòng tiền' },
  // "Ví tạm ứng" — nạp tiền là hành động thường ngày của thu ngân/lễ tân (cùng khuôn `cash_voucher.
  // create`); hoàn tiền + khoá ví ("Tất toán") là hành động của Quản lý, mặc định CHỈ clinic_admin,
  // đúng tinh thần `invoice.refund`/`cashier_shift.manage`. Xem số dư/lịch sử dùng chung
  // `patient.read` có sẵn (không thêm permission đọc riêng — chốt qua AskUserQuestion).
  { module: 'patient_wallet', action: 'topup', description: 'Nạp tiền vào ví tạm ứng của bệnh nhân' },
  { module: 'patient_wallet', action: 'settle', description: 'Hoàn tiền & khoá ví tạm ứng (Tất toán)' },
  // Kho Thuốc & Vật tư y tế — Giai đoạn 2 (Nhập kho & tồn theo lô, docs/DECISIONS.md #146, kế hoạch
  // kỹ thuật precious-humming-goblet.md). TÁCH khỏi `drug.create`/`drug.update` (vận hành kho hằng
  // ngày khác sửa danh mục thuốc — đúng tinh thần tách `stock_receipt`/`drug` của tài liệu tham
  // khảo "người lập khác người duyệt"). `read` dùng chung cho cả 3 màn (Phiếu nhập kho/Tồn kho/Thẻ
  // kho), `approve` gác Duyệt/Từ chối/Huỷ phiếu đã duyệt — quyền "Trưởng kho", mặc định CHỈ
  // clinic_admin (đúng tinh thần `invoice.refund`/`cashier_shift.manage`).
  { module: 'stock_receipt', action: 'create', description: 'Tạo/sửa Nháp phiếu nhập kho' },
  { module: 'stock_receipt', action: 'read', description: 'Xem phiếu nhập kho, Tồn kho, Thẻ kho' },
  { module: 'stock_receipt', action: 'approve', description: 'Duyệt/Từ chối/Huỷ phiếu nhập kho' },
  // Kho Thuốc GĐ4, "Báo cáo Nhập-Xuất-Tồn" (docs/DECISIONS.md #170) — TÁCH riêng khỏi
  // `stock_receipt.read`, mặc định CHỈ clinic_admin (chốt qua AskUserQuestion lúc duyệt mockup, đúng
  // tinh thần `cash_voucher.report` của Sổ quỹ — báo cáo tổng hợp toàn phòng khám).
  { module: 'stock_receipt', action: 'report', description: 'Xem Báo cáo Nhập-Xuất-Tồn' },
  // Kho Thuốc & Vật tư y tế — Giai đoạn 3 (Xuất kho theo đơn + FEFO + tiền thuốc, docs/DECISIONS.md
  // #163). "Huỷ phiếu xuất" (RETAIL_SALE) dùng chung `create`, đúng tinh thần "ai lập được thì tự
  // sửa lỗi được" của `stock_receipt` phòng khám nhỏ.
  { module: 'stock_issue', action: 'create', description: 'Phát thuốc theo đơn / Huỷ phiếu xuất kho / Tạo-sửa Nháp phiếu xuất mở rộng' },
  { module: 'stock_issue', action: 'read', description: 'Xem phiếu xuất kho, trạng thái đã phát/còn lại của đơn thuốc' },
  // Kho Thuốc GĐ4, "Phiếu xuất kho mở rộng" (docs/DECISIONS.md #170) — Duyệt/Từ chối cho 3 loại
  // Nháp→Duyệt lập tay (Xuất dùng nội bộ/Xuất trả NCC/Xuất huỷ), mặc định CHỈ clinic_admin, đúng
  // tinh thần `stock_receipt.approve`/`stock_count.approve` — quyền "Trưởng kho".
  { module: 'stock_issue', action: 'approve', description: 'Duyệt/Từ chối phiếu xuất kho mở rộng (Xuất dùng nội bộ/Trả NCC/Xuất huỷ)' },
  // Thuốc “N”, “H” người bệnh nộp lại (Thông tư 26/2025, docs/DECISIONS.md #356): sổ riêng ngoài tồn kho. Ghi đã huỷ mặc định CHỈ clinic_admin.
  { module: 'controlled_drug_return', action: 'read', description: 'Xem sổ thuốc gây nghiện, hướng thần, tiền chất nhận lại' },
  { module: 'controlled_drug_return', action: 'create', description: 'Nhận lại thuốc người bệnh nộp lại, in biên bản' },
  { module: 'controlled_drug_return', action: 'destroy', description: 'Ghi đã huỷ thuốc nhận lại' },
  // Kho Thuốc & Vật tư y tế — Giai đoạn 4 (Kiểm kê/Điều chuyển/Mở rộng Nhập-Xuất kho/Báo cáo N-X-T,
  // docs/DECISIONS.md #170). "Kiểm kê" — cùng khuôn Nháp→Duyệt/Từ chối của `stock_receipt`
  // (`approve` gác Duyệt/Từ chối, quyền "Trưởng kho" — mặc định CHỈ clinic_admin).
  { module: 'stock_count', action: 'create', description: 'Tạo/sửa Nháp phiếu kiểm kê' },
  { module: 'stock_count', action: 'read', description: 'Xem phiếu kiểm kê' },
  { module: 'stock_count', action: 'approve', description: 'Duyệt/Từ chối phiếu kiểm kê' },
  // Kho Thuốc & Vật tư y tế — Giai đoạn 4, phần "Điều chuyển kho" (docs/DECISIONS.md #170). Dùng
  // CHUNG 1 quyền `approve` cho cả 2 bước (Duyệt xuất tại kho NGUỒN / Xác nhận nhận hàng tại kho
  // ĐÍCH) — kiểm đúng kho của từng bước ở tầng Service khi scope=`department` (mục 0 kế hoạch kỹ
  // thuật), đơn giản hơn tách permission riêng theo bước cho phòng khám nhỏ.
  { module: 'stock_transfer', action: 'create', description: 'Tạo/sửa Nháp phiếu điều chuyển kho' },
  { module: 'stock_transfer', action: 'read', description: 'Xem phiếu điều chuyển kho' },
  { module: 'stock_transfer', action: 'approve', description: 'Duyệt xuất / Xác nhận nhận hàng / Từ chối phiếu điều chuyển kho' },
  // Yêu cầu cấp hàng theo cấp (docs/DECISIONS.md #298) — `create` cho bên xin (lập/sửa/huỷ/thêm/rút dòng), `approve` cho kho cấp (Tiếp nhận/Từ chối/Chuyển thành phiếu điều chuyển/Xin phần thiếu).
  { module: 'stock_request', action: 'create', description: 'Lập/sửa/huỷ phiếu yêu cầu cấp hàng, thêm hoặc rút mặt hàng' },
  { module: 'stock_request', action: 'read', description: 'Xem phiếu yêu cầu cấp hàng' },
  { module: 'stock_request', action: 'approve', description: 'Tiếp nhận / Từ chối / Cấp hàng (chuyển thành phiếu điều chuyển) phiếu yêu cầu cấp hàng' },
  // Đơn đặt hàng NCC (docs/DECISIONS.md #298 giai đoạn 2) — `create` lập/sửa/gửi duyệt/gửi NCC/huỷ/đóng đơn, `approve` duyệt hoặc từ chối đơn (chi nhánh chính khi đơn cần chi nhánh chính duyệt). Mặc định chỉ clinic_admin.
  { module: 'purchase_order', action: 'create', description: 'Lập/sửa/gửi duyệt/gửi nhà cung cấp/huỷ/đóng đơn đặt hàng NCC' },
  { module: 'purchase_order', action: 'read', description: 'Xem đơn đặt hàng NCC' },
  { module: 'purchase_order', action: 'approve', description: 'Duyệt / Từ chối đơn đặt hàng NCC' },
  // "Công nợ nhà cung cấp" (docs/DECISIONS.md #180/#182, mở rộng phạm vi v1) — mặc định CHỈ
  // `clinic_admin` có đủ 5 quyền (chốt qua AskUserQuestion 24/09/2026, #182), vai trò khác CHƯA
  // được cấp gì, tự mở rộng sau qua "Vai trò & Phân quyền" nếu tenant cần (thận trọng với dữ liệu
  // tiền, đúng tinh thần `invoice.refund`/`cashier_shift.manage`).
  { module: 'supplier_debt', action: 'read', description: 'Xem công nợ, Sổ công nợ, trang chi tiết nhà cung cấp' },
  { module: 'supplier_debt', action: 'pay', description: 'Lập Thanh toán công nợ / Thu tiền NCC hoàn lại / Khai nợ đầu kỳ' },
  { module: 'supplier_debt', action: 'adjust', description: 'Lập Phiếu điều chỉnh công nợ / Đề nghị huỷ chứng từ' },
  { module: 'supplier_debt', action: 'approve', description: 'Duyệt/Từ chối Phiếu điều chỉnh công nợ và Đề nghị huỷ' },
  // Phần E "Đối chiếu & chốt công nợ theo kỳ" (#182) — mở khoá kỳ đã chốt, đúng khuôn
  // `work_shift_assignment.unlock` (#110) nhưng KHÔNG tái dùng permission đó (module khác).
  { module: 'supplier_debt', action: 'unlock', description: 'Mở khoá kỳ công nợ nhà cung cấp đã chốt' },
] as const;

export function permissionKey(p: Pick<PermissionDefinition, 'module' | 'action'>): string {
  return `${p.module}.${p.action}`;
}

/**
 * Ma trận mặc định — lý do `doctor.encounter.read = global` (không phải `personal` +
 * break-glass như ví dụ minh hoạ chung của ngành) xem giải thích trong security-audit.md:
 * PRD ENC-01 (P0) yêu cầu bác sĩ xem toàn bộ tiền sử ngay, kể cả lượt khám do bác sĩ khác
 * phụ trách — phòng khám 1-3 bác sĩ thường thay nhau khám cùng bệnh nhân.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, Partial<Record<string, DataScope>>> = {
  receptionist: {
    'patient_birth_history.read': 'global',
    'patient_birth_history.update': 'global',
    'patient.read': 'global',
    'patient.create': 'global',
    'patient.update': 'global',
    'appointment.read': 'global',
    'appointment.create': 'global',
    'appointment.update': 'global',
    'appointment.cancel': 'global',
    // Tiếp nhận (Sprint 3) — lễ tân check-in (tạo encounter) + xem hàng đợi. Trước đây
    // encounter.read = none (chưa từng chốt lễ tân xem lượt khám) — đổi vì hàng đợi Tiếp nhận
    // chính là danh sách encounter đang CHECKED_IN/IN_CONSULTATION, đây là công việc thường ngày
    // của lễ tân, không phải xem dữ liệu lâm sàng nhạy cảm (chẩn đoán/ghi chú SOAP vẫn ở module
    // encounter/khám bệnh riêng, chưa cấp quyền nào ở đây).
    'encounter.read': 'global',
    'encounter.create': 'global',
    'encounter.cancel': 'global',
    // "Trung tâm Điều phối Tiếp nhận" — lễ tân là actor chính đổi bác sĩ/Khoa phụ trách.
    'encounter.reassign': 'global',
    'reference_catalog.read': 'global',
    'allergen_catalog.read': 'global',
    'allergen_catalog.create': 'global',
    'drug.read': 'global',
    'supplier.read': 'global',
    'technical_service.read': 'global',
    'service_package.read': 'global',
    'price_list.read': 'global',
    'clinical_order.read': 'global',
    'lab_result.read': 'global',
    'imaging_result.read': 'global',
    // Thu ngân cơ bản — lễ tân là người thu tiền chính (PRD mục 4.7 "Là lễ tân...").
    'invoice.read': 'global',
    'invoice.update': 'global',
    'invoice.print': 'global',
    'invoice.refund_drug': 'global',
    'invoice.cancel_service': 'global',
    // "Tạm nghỉ / Đóng ca" hộ bác sĩ — chỉ thật sự dùng được khi phòng khám bật thêm
    // `allowReceptionistEndShift` (mặc định tắt), xem PERMISSIONS ở trên.
    'doctor_availability.update': 'global',
    // "Đăng ký ca làm việc" (Giai đoạn 2 #101) — tự đăng ký cho chính mình, chỉ xem/sửa/xoá của
    // riêng mình (không có 'read'/'update'/'delete' global — đó là quyền quản lý, mặc định chỉ
    // clinic_admin, xem bên dưới).
    'work_shift_assignment.create': 'personal',
    'work_shift_assignment.read': 'personal',
    'work_shift_assignment.delete': 'personal',
    'leave_request.read': 'personal',
    'leave_request.create': 'global',
    'shift_swap.read': 'personal',
    'shift_swap.create': 'global',
    'work_shift.read': 'global',
    // Chốt ca — lễ tân là thu ngân chính, chỉ mở/chốt/xem CA CỦA MÌNH (personal — hệ thống chỉ
    // 1 két dùng chung nên "của mình" nghĩa là ca đang OPEN do chính actor mở, xem
    // `CashierShiftService`), không xem lịch sử toàn phòng khám (đó là màn Quản lý, dưới đây).
    'cashier_shift.create': 'personal',
    'cashier_shift.read': 'personal',
    // Tổng quan thu ngân (#283) — lễ tân là thu ngân chính nên thấy bản này làm trang chủ; số liệu theo chi nhánh/ngày, không phải "của riêng mình" nên 'global'.
    'dashboard.cashier': 'global',
    'dashboard.reception': 'global',
    // Hình ảnh & Tài liệu (#299): lễ tân/thu ngân xử lý hợp đồng và giấy tờ, không xem ảnh lâm sàng.
    'patient_contract.read': 'global',
    'patient_contract.upload': 'global',
    'patient_contract.delete': 'global',
    'pregnancy_follow_up.read': 'global',
    'pregnancy_follow_up.contact': 'global',
    'gyn_follow_up.read': 'global',
    'gyn_follow_up.contact': 'global',
    // Hẹn tái khám (#285): lễ tân là người gọi nhắc.
    'follow_up.read': 'global',
    'follow_up.remind': 'global',
    'cash_account.read': 'global',
    'cash_voucher.create': 'global',
    'cash_voucher.read': 'global',
    'cash_voucher.update': 'personal',
    // "Ví tạm ứng" — lễ tân là người nạp tiền chính, cùng tinh thần `cash_voucher.create`.
    'patient_wallet.topup': 'global',
    // "Bán gói tiêm" (#341): mặc định Lễ tân, Bác sĩ, Quản trị phòng khám — KHÔNG cấp Điều dưỡng (chủ dự án chốt 14/12/2026).
    'vaccine_pack.sell': 'global',
    'maternity_pack.sell': 'global',
    // "Gói tiêm đã mua" (#341 mục 5b): mặc định Lễ tân, Bác sĩ, Điều dưỡng, Quản trị phòng khám.
    'vaccine_pack.read': 'global',
    'maternity_pack.read': 'global',
    // Kho Thuốc GĐ3 — lễ tân CHỈ xem (biết đã phát gì để giải thích hoá đơn), không tự phát thuốc.
    'stock_issue.read': 'global',
  },
  // Kỹ thuật viên (#215): chỉ làm việc ở đúng menu của mình, KHÔNG duyệt/ký kết quả. `result_template.read` để chèn mẫu lời nhận xét/kết luận.
  lab_technician: {
    'service_consumption.read': 'global',
    'service_consumption.record': 'global',
    'drug.read': 'global',
    'reference_catalog.read': 'global',
    'lab_result.read': 'global',
    'lab_result.enter': 'global',
    'lab_partner.read': 'global',
    'lab_partner.send': 'global',
    'lab_partner.receive': 'global',
    'result_template.read': 'global',
  },
  imaging_technician: {
    'service_consumption.read': 'global',
    'service_consumption.record': 'global',
    'drug.read': 'global',
    'reference_catalog.read': 'global',
    'imaging_result.read': 'global',
    'imaging_result.enter': 'global',
    'result_template.read': 'global',
  },
  nurse: {
    'postpartum_screening.record': 'global',
    'patient_obgyn_history.read': 'global',
    'patient_obgyn_history.update': 'global',
    'gynecological_exam.read': 'global',
    'antenatal_exam.read': 'global',
    'antenatal_register.read': 'global',
    'pregnancy_follow_up.read': 'global',
    'pregnancy_follow_up.contact': 'global',
    'gyn_care.read': 'global',
    'gyn_care.support': 'global',
    'gyn_follow_up.read': 'global',
    'gyn_follow_up.contact': 'global',
    'abortion_record.support': 'global',
    // "Thực hiện tiêm" (#341 lát 4b): mặc định Điều dưỡng + Quản trị phòng khám.
    'vaccination.administer': 'global',
    // "Ghi sổ tiêm" (#341 lát 4c): mặc định Bác sĩ, Điều dưỡng, Quản trị phòng khám.
    'vaccination.record': 'global',
    'patient_external_medication.read': 'global',
    'patient_external_medication.manage': 'global',
    // Hình ảnh & Tài liệu (#299): điều dưỡng xem và tải lên tệp lâm sàng.
    'patient_document.read': 'global',
    'patient_document.upload': 'global',
    'service_consumption.read': 'global',
    'service_consumption.record': 'global',
    'patient.read': 'global',
    // Đổi personal→global (Sprint 3, Tiếp nhận): "personal" theo .claude/docs/security-audit.md
    // nghĩa là chủ = encounter.doctor_id — điều dưỡng không phải bác sĩ nên scope này chưa từng
    // thật sự cho phép truy cập gì (luôn rỗng). Phòng khám 1-3 bác sĩ, điều dưỡng phục vụ mọi bác
    // sĩ — cùng lý do doctor.encounter.read=global đã chốt trước đó.
    'encounter.read': 'global',
    'encounter.read_clinical': 'global',
    // Chốt 2026-10-01 (docs/DECISIONS.md #209): "Bệnh nhân trong ngày" lấy danh sách bác sĩ/ngưỡng chờ lâu từ API lịch hẹn,
    // thiếu quyền này bộ lọc bác sĩ trống. Chỉ ĐỌC (không create/update/cancel); global vì điều dưỡng phục vụ mọi bác sĩ.
    'appointment.read': 'global',
    'vital_sign.create': 'global',
    'reference_catalog.read': 'global',
    'allergen_catalog.read': 'global',
    'allergen_catalog.create': 'global',
    'drug.read': 'global',
    'drug_interaction.read': 'global',
    'vaccine_catalog.read': 'global',
    'vaccine_pack.read': 'global',
    'maternity_pack.read': 'global',
    'supplier.read': 'global',
    'technical_service.read': 'global',
    'service_package.read': 'global',
    'price_list.read': 'global',
    'clinical_order.read': 'global',
    'lab_result.read': 'global',
    'imaging_result.read': 'global',
    'lab_result.enter': 'global',
    'lab_partner.read': 'global',
    'lab_partner.send': 'global',
    'lab_partner.receive': 'global',
    'imaging_result.enter': 'global',
    'result_template.read': 'global',
    // Kho Thuốc GĐ5 — điều dưỡng chỉ xem đơn thuốc mẫu, không tự thêm/sửa (bác sĩ/clinic_admin quyết định phác đồ).
    'prescription_template.read': 'global',
    'advice_template.read': 'global',
    // Kho Thuốc GĐ2 — điều dưỡng xem tồn kho (chuẩn bị cho GĐ5 kê đơn thấy tồn), không tạo/duyệt phiếu.
    'stock_receipt.read': 'global',
    // Kho Thuốc GĐ3 — điều dưỡng tự phát thuốc tại chỗ được (mô hình "không quầy riêng").
    'stock_issue.create': 'global',
    'stock_issue.read': 'global',
    'controlled_drug_return.read': 'global',
    'controlled_drug_return.create': 'global',
    // Kho Thuốc GĐ4 — điều dưỡng chỉ xem phiếu kiểm kê/điều chuyển, không tạo/duyệt.
    'stock_count.read': 'global',
    'stock_transfer.read': 'global',
    // Yêu cầu cấp hàng (#298) — nhân viên phòng ban lập yêu cầu xin kho chính; việc tiếp nhận/cấp là của kho cấp.
    'stock_request.create': 'global',
    'stock_request.read': 'global',
    'work_shift_assignment.create': 'personal',
    'work_shift_assignment.read': 'personal',
    'work_shift_assignment.delete': 'personal',
    'leave_request.read': 'personal',
    'leave_request.create': 'global',
    'shift_swap.read': 'personal',
    'shift_swap.create': 'global',
    'work_shift.read': 'global',
  },
  doctor: {
    'postpartum_screening.record': 'global',
    'obgyn_report.read': 'global',
    'patient_obgyn_history.read': 'global',
    'patient_obgyn_history.update': 'global',
    'gynecological_exam.read': 'global',
    'antenatal_exam.read': 'global',
    'antenatal_register.read': 'global',
    'pregnancy_follow_up.read': 'global',
    'pregnancy_follow_up.contact': 'global',
    'gyn_care.read': 'global',
    'gyn_care.update': 'global',
    'gyn_care.support': 'global',
    'procedure_record.update': 'global',
    'gyn_follow_up.read': 'global',
    'gyn_follow_up.contact': 'global',
    'gynecological_exam.update': 'personal',
    'antenatal_exam.update': 'personal',
    'abortion_record.update': 'global',
    'abortion_record.support': 'global',
    'care_episode.read': 'global',
    'care_episode.manage': 'global',
    'patient_external_medication.read': 'global',
    'patient_external_medication.manage': 'global',
    'patient_birth_history.read': 'global',
    'patient_birth_history.update': 'global',
    'service_consumption.read': 'global',
    'service_consumption.record': 'global',
    'patient.read': 'global',
    // Đổi từ chỉ đọc sang có sửa (global, cùng mức receptionist/clinic_admin — hệ thống chưa có
    // quyền theo từng trường riêng) — bác sĩ cập nhật "Tiền sử dị ứng" ngay trong màn khám cần ghi
    // thẳng lại `patient.allergyNote`, không chỉ lưu riêng cho lượt khám (yêu cầu chủ dự án
    // 2026-08-20, xem docs/DECISIONS.md).
    'patient.update': 'global',
    // Xuất bệnh án PDF (S6-06) — mặc định cấp cho doctor/clinic_admin (nội dung đã ký, sát nghĩa
    // "hồ sơ chuyên môn"), KHÔNG cấp mặc định cho nurse/receptionist (chỉ xem qua `patient.read`).
    'patient.export_medical_record': 'global',
    'appointment.read': 'personal',
    'appointment.create': 'personal',
    'appointment.update': 'personal',
    'appointment.cancel': 'personal',
    'encounter.read': 'global',
    'encounter.read_clinical': 'global',
    // Hình ảnh & Tài liệu (#299): bác sĩ xem, tải lên và xoá tệp lâm sàng.
    'patient_document.read': 'global',
    'patient_document.upload': 'global',
    'patient_document.delete': 'global',
    // Hẹn tái khám (#285): bác sĩ chỉ thấy hẹn của lượt khám do chính mình khám.
    'follow_up.read': 'personal',
    // Trang Tổng quan của bác sĩ (#286): máy chủ luôn lọc theo CHÍNH bác sĩ đăng nhập, nên phạm vi chỉ mang tính khai báo (cùng các Tổng quan khác).
    'dashboard.doctor': 'global',
    // Bắt đầu khám (CHECKED_IN→IN_CONSULTATION) chỉ cho lượt khám do chính bác sĩ phụ trách —
    // mirror appointment.update=personal đã có. "Bỏ về" mirror appointment.cancel=personal.
    'encounter.update': 'personal',
    'encounter.cancel': 'personal',
    'vital_sign.create': 'personal',
    'diagnosis.create': 'personal',
    'diagnosis.sign': 'personal',
    'clinical_note.create': 'personal',
    'clinical_note.sign': 'personal',
    'prescription.create': 'personal',
    'prescription.sign': 'personal',
    'prescription.print': 'personal',
    'reference_catalog.read': 'global',
    'allergen_catalog.read': 'global',
    'allergen_catalog.create': 'global',
    'drug.read': 'global',
    'drug_interaction.read': 'global',
    'vaccine_catalog.read': 'global',
    // "Bán gói tiêm" (#341): bác sĩ tư vấn và bán gói ngay khi khám; gói không gắn bác sĩ nên phạm vi 'global' (lọc theo chi nhánh ở máy chủ).
    'vaccine_pack.sell': 'global',
    'maternity_pack.sell': 'global',
    'vaccine_pack.read': 'global',
    'maternity_pack.read': 'global',
    'vaccination.record': 'global',
    'supplier.read': 'global',
    'technical_service.read': 'global',
    'service_package.read': 'global',
    'price_list.read': 'global',
    'clinical_order.read': 'global',
    'clinical_order.create': 'personal',
    'lab_result.read': 'global',
    'imaging_result.read': 'global',
    'lab_result.enter': 'global',
    'lab_partner.read': 'global',
    'lab_partner.send': 'global',
    'lab_partner.receive': 'global',
    'imaging_result.enter': 'global',
    'lab_result.approve': 'global',
    'imaging_result.approve': 'global',
    'result_template.read': 'global',
    'result_template.manage': 'global',
    // Kho Thuốc GĐ5 — bác sĩ tự lập/sửa/xoá đơn thuốc mẫu của mình lẫn của người khác (mẫu dùng
    // chung toàn tenant, không tách riêng theo bác sĩ ở v1).
    'prescription_template.read': 'global',
    'prescription_template.manage': 'global',
    'advice_template.read': 'global',
    'advice_template.manage': 'global',
    // Kho Thuốc GĐ2 — bác sĩ xem tồn kho (chuẩn bị cho GĐ5 kê đơn thấy tồn), không tạo/duyệt phiếu.
    'stock_receipt.read': 'global',
    // Kho Thuốc GĐ3 — bác sĩ tự phát thuốc tại chỗ được (mô hình "không quầy riêng").
    'stock_issue.create': 'global',
    'stock_issue.read': 'global',
    'controlled_drug_return.read': 'global',
    'controlled_drug_return.create': 'global',
    // Kho Thuốc GĐ4 — bác sĩ chỉ xem phiếu kiểm kê/điều chuyển, không tạo/duyệt.
    'stock_count.read': 'global',
    'stock_transfer.read': 'global',
    // Yêu cầu cấp hàng (#298) — bác sĩ lập yêu cầu xin kho chính cho phòng mình.
    'stock_request.create': 'global',
    'stock_request.read': 'global',
    // Tự thao tác "Tạm nghỉ / Đóng ca" cho chính mình — luôn cho phép (personal), không phụ thuộc
    // 2 công tắc cấu hình (2 công tắc đó chỉ gate nhánh "hộ" của receptionist/clinic_admin).
    'doctor_availability.update': 'personal',
    'work_shift_assignment.create': 'personal',
    'work_shift_assignment.read': 'personal',
    'work_shift_assignment.delete': 'personal',
    'leave_request.read': 'personal',
    'leave_request.create': 'global',
    'shift_swap.read': 'personal',
    'shift_swap.create': 'global',
    'work_shift.read': 'global',
  },
  clinic_admin: {
    // Không kèm `gyn_care.read`: quản trị chỉ thấy ngày cần hẹn như lễ tân (#376).
    'gyn_follow_up.read': 'global',
    'gyn_follow_up.contact': 'global',
    'patient_obgyn_history.read': 'global',
    'patient_obgyn_history.update': 'global',
    'gynecological_exam.read': 'global',
    'antenatal_exam.read': 'global',
    'antenatal_register.read': 'global',
    'pregnancy_follow_up.read': 'global',
    'pregnancy_follow_up.contact': 'global',
    'care_episode.read': 'global',
    'care_episode.manage': 'global',
    'patient_external_medication.read': 'global',
    'patient_external_medication.manage': 'global',
    'patient_birth_history.read': 'global',
    'patient_birth_history.update': 'global',
    'service_consumption.read': 'global',
    'service_consumption.record': 'global',
    'service_consumption.reverse': 'global',
    'service_consumption.norm': 'global',
    'service_consumption.report': 'global',
    'patient.read': 'global',
    'patient.create': 'global',
    'patient.update': 'global',
    'patient.merge': 'global',
    'patient.export_medical_record': 'global',
    'appointment.read': 'global',
    'appointment.create': 'global',
    'appointment.update': 'global',
    'appointment.cancel': 'global',
    // Cần global cho cả 3 để clinic_admin quản lý được toàn bộ Tiếp nhận, cùng mức appointment.*.
    'encounter.read': 'global',
    'encounter.read_clinical': 'global',
    'encounter.create': 'global',
    'encounter.cancel': 'global',
    // "Trung tâm Điều phối Tiếp nhận" — cùng mức lễ tân.
    'encounter.reassign': 'global',
    'branch.read': 'global',
    'branch.manage': 'global',
    'company_report.read': 'global',
    'dashboard.owner': 'global',
    'daily_report.read': 'global',
    'operations_report.read': 'global',
    'revenue_report.read': 'global',
    'doctor_report.read': 'global',
    'clinical_report.read': 'global',
    'vaccination_report.read': 'global',
    'obgyn_report.read': 'global',
    'vaccine_plan.read': 'global',
    'vaccine_plan.estimate': 'global',
    'quality_report.read': 'global',
    'patient_report.read': 'global',
    'pharmacy_report.read': 'global',
    // Hình ảnh & Tài liệu (#299): quản lý có cả hai nhóm quyền.
    'patient_document.read': 'global',
    'patient_document.upload': 'global',
    'patient_document.delete': 'global',
    'patient_contract.read': 'global',
    'patient_contract.upload': 'global',
    'patient_contract.delete': 'global',
    // Hẹn tái khám (#285).
    'follow_up.read': 'global',
    'follow_up.remind': 'global',
    'clinic_config.read': 'global',
    'clinic_config.update': 'global',
    'user_account.read': 'global',
    'user_account.manage': 'global',
    'user_account.unlock': 'global',
    'role_permission.read': 'global',
    'role_permission.manage': 'global',
    'audit_log.read': 'global',
    'reference_catalog.read': 'global',
    'reference_catalog.manage': 'global',
    'allergen_catalog.read': 'global',
    'allergen_catalog.create': 'global',
    'allergen_catalog.manage': 'global',
    'drug.read': 'global',
    'drug_interaction.read': 'global',
    'vaccine_catalog.read': 'global',
    'drug_interaction.manage': 'global',
    'vaccine_catalog.manage': 'global',
    'vaccine_pack.sell': 'global',
    'maternity_pack.sell': 'global',
    'vaccine_pack.read': 'global',
    'maternity_pack.read': 'global',
    'supplier.read': 'global',
    'technical_service.read': 'global',
    'service_package.read': 'global',
    'price_list.read': 'global',
    'clinical_order.read': 'global',
    'clinical_order.create': 'global',
    'lab_result.read': 'global',
    'imaging_result.read': 'global',
    'lab_result.enter': 'global',
    'lab_partner.read': 'global',
    'lab_partner.send': 'global',
    'lab_partner.receive': 'global',
    'imaging_result.enter': 'global',
    'lab_result.approve': 'global',
    'imaging_result.approve': 'global',
    'system_backup.read': 'global',
    'system_backup.manage': 'global',
    'software_update.read': 'global',
    'technical_service.create': 'global',
    'technical_service.update': 'global',
    'service_package.create': 'global',
    'service_package.update': 'global',
    'price_list.create': 'global',
    'price_list.update': 'global',
    'result_template.read': 'global',
    'result_template.manage': 'global',
    'drug.create': 'global',
    'drug.update': 'global',
    'supplier.create': 'global',
    'supplier.update': 'global',
    // Kho Thuốc GĐ5 — clinic_admin quản lý được đơn thuốc mẫu như bác sĩ.
    'prescription_template.read': 'global',
    'prescription_template.manage': 'global',
    'advice_template.read': 'global',
    'advice_template.manage': 'global',
    // Kho Thuốc GĐ2 — clinic_admin (phòng khám nhỏ 1-3 bác sĩ thường tự làm cả 2 vai "lập"+"duyệt")
    // có đủ cả 3: tạo Nháp, xem, Duyệt/Từ chối/Huỷ phiếu.
    'stock_receipt.create': 'global',
    'stock_receipt.read': 'global',
    'stock_receipt.approve': 'global',
    'stock_receipt.report': 'global',
    // Kho Thuốc GĐ3 — clinic_admin phát thuốc/huỷ phiếu xuất được như bác sĩ/điều dưỡng.
    'stock_issue.create': 'global',
    'stock_issue.read': 'global',
    // Kho Thuốc GĐ4, "Phiếu xuất kho mở rộng" — clinic_admin Duyệt/Từ chối được (quyền "Trưởng kho").
    'stock_issue.approve': 'global',
    'controlled_drug_return.read': 'global',
    'controlled_drug_return.create': 'global',
    'controlled_drug_return.destroy': 'global',
    // Kho Thuốc GĐ4 — clinic_admin có đủ cả 3: tạo Nháp, xem, Duyệt/Từ chối phiếu kiểm kê.
    'stock_count.create': 'global',
    'stock_count.read': 'global',
    'stock_count.approve': 'global',
    // Kho Thuốc GĐ4 — Điều chuyển kho: clinic_admin (phòng khám nhỏ thường tự làm cả kho nguồn lẫn
    // kho đích) có đủ cả 3: tạo Nháp, xem, Duyệt xuất/Xác nhận nhận hàng/Từ chối.
    'stock_transfer.create': 'global',
    'stock_transfer.read': 'global',
    'stock_transfer.approve': 'global',
    // Yêu cầu cấp hàng (#298) — clinic_admin có đủ cả 3 (phòng khám nhỏ tự làm cả hai phía).
    'stock_request.create': 'global',
    'stock_request.read': 'global',
    'stock_request.approve': 'global',
    // Đơn đặt hàng NCC (#298 giai đoạn 2) — chỉ clinic_admin lúc ra mắt, vai trò khác cấp qua "Vai trò & Phân quyền".
    'purchase_order.create': 'global',
    'purchase_order.read': 'global',
    'purchase_order.approve': 'global',
    // "Công nợ nhà cung cấp" (#180/#182) — CHỈ clinic_admin có đủ 5 quyền lúc ra mắt.
    'supplier_debt.read': 'global',
    'supplier_debt.pay': 'global',
    'supplier_debt.adjust': 'global',
    'supplier_debt.approve': 'global',
    'supplier_debt.unlock': 'global',
    // Thu ngân cơ bản — clinic_admin giám sát/xử lý được như lễ tân, cùng mức encounter.*.
    'invoice.read': 'global',
    'invoice.update': 'global',
    'invoice.print': 'global',
    // #085 — DUY NHẤT clinic_admin có sẵn quyền hoàn tiền (lễ tân không, xem comment ở
    // PERMISSION_CATALOG). Tenant đã cài sẵn tự được vá dòng này lúc API khởi động qua
    // `syncRolePermissionsForAllTenants()`, không cần thao tác tay.
    'invoice.refund': 'global',
    'invoice.refund_drug': 'global',
    'invoice.cancel_service': 'global',
    'doctor_availability.update': 'global',
    // Người quản lý — xem/tạo/xoá TOÀN BỘ lịch làm việc nhân viên, không giới hạn thời gian tự sửa
    // (khác `personal` của 4 vai trò còn lại). `create=global` (khác 4 vai trò kia) — bắt buộc để
    // màn "Lịch làm việc nhân viên" tạo ca HỘ bất kỳ nhân viên nào (`userId` trong body mới có tác
    // dụng ở scope `global`, xem `WorkShiftAssignmentService.create()`); vẫn tự đăng ký cho chính
    // mình bình thường khi bỏ trống `userId`. Không có action "update" (PATCH) thật nào trong API —
    // đổi ca = xoá rồi tạo lại (đơn giản hơn PATCH nhiều trường), permission `update` giữ lại trong
    // catalog chỉ để đối xứng CRUD, chưa gắn route nào.
    'work_shift_assignment.create': 'global',
    'work_shift_assignment.read': 'global',
    'work_shift_assignment.delete': 'global',
    'leave_request.read': 'global',
    'leave_request.create': 'global',
    'shift_swap.read': 'global',
    'shift_swap.create': 'global',
    'leave_request.approve': 'global',
    'leave_request.file_on_behalf': 'global',
    'work_shift_assignment.approve': 'global',
    // Mặc định clinic_admin mở khoá được lịch tháng đã chốt (đúng yêu cầu chủ dự án).
    'work_shift_assignment.unlock': 'global',
    'work_shift.read': 'global',
    // Chốt ca — clinic_admin vừa tự thao tác két được (personal, giống lễ tân) vừa xem/duyệt/xử lý
    // TOÀN BỘ lịch sử phiếu chốt ca (global) — màn "Danh sách phiếu chốt ca".
    'cashier_shift.create': 'personal',
    'cashier_shift.read': 'global',
    'cashier_shift.manage': 'global',
    'cash_account.read': 'global',
    'cash_account.manage': 'global',
    'cash_voucher.create': 'global',
    'cash_voucher.read': 'global',
    'cash_voucher.update': 'global',
    'cash_voucher.approve': 'global',
    'cash_voucher.report': 'global',
    // "Ví tạm ứng" — clinic_admin nạp được như lễ tân, cộng thêm hoàn tiền/khoá ví (DUY NHẤT vai
    // trò này, cùng tinh thần `invoice.refund`).
    'patient_wallet.topup': 'global',
    'patient_wallet.settle': 'global',
    'vaccination.administer': 'global',
    'vaccination.record': 'global',
  },
  system_admin: {
    'system_backup.read': 'global',
    'system_backup.manage': 'global',
    'software_update.read': 'global',
    'user_account.read': 'global',
    'user_account.manage': 'global',
    'user_account.unlock': 'global',
    // Thêm/sửa tài khoản cần chọn vai trò + danh mục nhân sự (Trạng thái làm việc, Học vị, Chức danh...) — chỉ quyền ĐỌC, không sửa ma trận phân quyền (#260).
    'role_permission.read': 'global',
    'reference_catalog.read': 'global',
    'audit_log.read': 'global',
    // Mặc định cũng có quyền mở khoá theo yêu cầu chủ dự án — chưa có
    // `work_shift_assignment.read/create/delete` nên hiện chưa dùng được ở UI (không phải bug: vai
    // trò này vốn không quản lý lịch làm việc, chỉ để sẵn nếu tenant tự cấp thêm CRUD sau).
    'work_shift_assignment.unlock': 'global',
  },
};