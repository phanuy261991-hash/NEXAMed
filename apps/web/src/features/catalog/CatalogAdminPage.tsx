import { useState } from 'react';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { ConfigScreenShell, type ConfigScreenPill } from '../../shared/ui/ConfigScreenShell';
import { ReferenceCatalogPane } from '../reference-catalog/ReferenceCatalogPane';
import { GeoPane } from '../geo/GeoPane';
import { useCompanyHasSpecialty } from '../branch/specialty-capabilities';

/**
 * Mỗi danh mục là một pill riêng (chế độ "pill phẳng" của `ConfigScreenShell`, không có `items` —
 * xem `docs/DECISIONS.md` #045, thay thế bản gộp chung 1 pill "Danh mục dùng chung" của #039/#040).
 * Không dựng pill "Sắp có" cho tính năng chưa xây (.claude/docs/ui-guidelines.md mục 10) — thêm
 * pill mới ở đây khi có module thật đứng sau. Cấu hình phòng khám ở trang riêng "Cấu hình hệ
 * thống" (`ClinicConfigPage`, docs/DECISIONS.md #040), không thuộc trang này.
 */
const PILLS: ConfigScreenPill[] = [
  { key: 'ethnicity', label: 'Dân tộc' },
  { key: 'ward', label: 'Phường/Xã' },
  { key: 'province', label: 'Tỉnh/Thành' },
  { key: 'nationality', label: 'Quốc tịch' },
  { key: 'occupation', label: 'Nghề nghiệp' },
  { key: 'patient-source', label: 'Nguồn khách hàng' },
  // Thiết kế lại "Tiếp nhận bệnh nhân" (mockup đã duyệt) — tái dùng reference_catalog, cùng lý do PATIENT_SOURCE/EXAM_TYPE ở trên.
  { key: 'reception-type', label: 'Loại tiếp nhận' },
  { key: 'exam-form', label: 'Hình thức khám' },
  { key: 'priority-reason', label: 'Lý do ưu tiên' },
  { key: 'price-type', label: 'Loại giá dịch vụ' },
  { key: 'unit', label: 'Đơn vị tính' },
  { key: 'payment-method', label: 'Hình thức thanh toán' },
  // Chuẩn bị cho chức năng "Thu chi tại quầy"/Sổ quỹ sắp làm (chủ dự án yêu cầu trực tiếp
  // 2026-09-05) — CHỈ danh mục, chức năng thu chi thật chưa xây.
  { key: 'income-expense-type', label: 'Loại thu chi' },
  // Liên thông đơn thuốc quốc gia GĐ3 (docs/DECISIONS.md #242, mockup 8b) — danh mục Hình thức điều trị (mã số của Bộ Y tế).
  { key: 'treatment-form', label: 'Hình thức điều trị' },
  // "Khách không làm dịch vụ" (docs/DECISIONS.md #280) — lý do thu ngân chọn khi bỏ một dịch vụ kỹ thuật bác sĩ đã chỉ định.
  { key: 'service-decline-reason', label: 'Lý do không làm dịch vụ' },
  // Gói Nhi N1 (#331) — chỉ hiện khi công ty có chi nhánh loại Nhi (xem `BIRTH_PILL_KEY`).
  { key: 'birth-delivery-method', label: 'Cách sinh' },
  // Loại lịch hẹn (N-HT, #339) — dùng cho MỌI công ty (không chỉ Nhi).
  { key: 'appointment-type', label: 'Loại lịch hẹn' },
];
/** Mục chỉ có nghĩa với loại phòng khám Nhi: ẩn khi công ty không có chi nhánh nào bật Nhi khoa. */
const BIRTH_PILL_KEY = 'birth-delivery-method';
const FIRST_PILL = PILLS[0]!;

/**
 * Trang "Danh mục dùng chung" (`/admin/catalog`, đổi tên từ "Danh mục hành chính" — chủ dự án
 * yêu cầu trực tiếp 2026-08-26, vì trang này không còn thuần hành chính từ khi có "Đơn vị tính")
 * — mỗi danh mục (`reference_catalog`: Dân tộc/Quốc tịch/Nguồn khách hàng/Đơn vị tính...; `geo`:
 * Tỉnh/Thành, Phường/Xã — chỉ đọc, #038) là một pill riêng. Dùng `ConfigScreenShell` ở chế độ pill
 * phẳng (không cột trái) — nội dung cột phải sát ngay thanh pill, không còn khoảng cột trái như
 * `ClinicConfigPage` (vẫn dùng chế độ có `items`).
 */
export function CatalogAdminPage() {
  const hasPediatric = useCompanyHasSpecialty('pediatric');
  const pills = hasPediatric ? PILLS : PILLS.filter((p) => p.key !== BIRTH_PILL_KEY);
  const [activePillKey, setActivePillKey] = useState(FIRST_PILL.key);
  const activePill = pills.find((p) => p.key === activePillKey) ?? FIRST_PILL;

  // Đoạn cuối breadcrumb phải đổi theo pill đang chọn — nếu không, đứng ở "Nguồn khách hàng" vẫn
  // hiện breadcrumb "Danh mục dùng chung" như đứng yên, sai vị trí thực tế đang xem.
  useBreadcrumb([
    { label: 'Quản trị' },
    { label: 'Danh mục dùng chung', to: '/admin/catalog' },
    { label: activePill.label },
  ]);

  return (
    <ConfigScreenShell
      pageLabel="Danh mục dùng chung"
      pills={pills}
      activePillKey={activePill.key}
      onSelectPill={setActivePillKey}
    >
      {activePill.key === 'ethnicity' && <ReferenceCatalogPane category="ETHNICITY" categoryLabel="Dân tộc" />}
      {activePill.key === 'nationality' && <ReferenceCatalogPane category="NATIONALITY" categoryLabel="Quốc tịch" />}
      {activePill.key === 'occupation' && <ReferenceCatalogPane category="OCCUPATION" categoryLabel="Nghề nghiệp" />}
      {activePill.key === 'patient-source' && <ReferenceCatalogPane category="PATIENT_SOURCE" categoryLabel="Nguồn khách hàng" />}
      {activePill.key === 'reception-type' && <ReferenceCatalogPane category="RECEPTION_TYPE" categoryLabel="Loại tiếp nhận" />}
      {activePill.key === 'exam-form' && <ReferenceCatalogPane category="EXAM_FORM" categoryLabel="Hình thức khám" />}
      {activePill.key === 'priority-reason' && <ReferenceCatalogPane category="PRIORITY_REASON" categoryLabel="Lý do ưu tiên" />}
      {activePill.key === 'price-type' && <ReferenceCatalogPane category="PRICE_TYPE" categoryLabel="Loại giá dịch vụ" />}
      {activePill.key === 'unit' && <ReferenceCatalogPane category="UNIT" categoryLabel="Đơn vị tính" />}
      {activePill.key === 'payment-method' && <ReferenceCatalogPane category="PAYMENT_METHOD" categoryLabel="Hình thức thanh toán" />}
      {activePill.key === 'income-expense-type' && <ReferenceCatalogPane category="INCOME_EXPENSE_TYPE" categoryLabel="Loại thu chi" />}
      {activePill.key === 'treatment-form' && <ReferenceCatalogPane category="TREATMENT_FORM" categoryLabel="Hình thức điều trị" />}
      {activePill.key === 'service-decline-reason' && <ReferenceCatalogPane category="SERVICE_DECLINE_REASON" categoryLabel="Lý do không làm dịch vụ" />}
      {activePill.key === 'appointment-type' && <ReferenceCatalogPane category="APPOINTMENT_TYPE" categoryLabel="Loại lịch hẹn" />}
      {activePill.key === BIRTH_PILL_KEY && <ReferenceCatalogPane category="BIRTH_DELIVERY_METHOD" categoryLabel="Cách sinh" />}
      {activePill.key === 'province' && <GeoPane mode="province" />}
      {activePill.key === 'ward' && <GeoPane mode="ward" />}
    </ConfigScreenShell>
  );
}
