import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom';
import { lazyRoute } from '../shared/routing/lazy-route';
import { registerRouteTable } from '../shared/routing/route-prefetch';
import { ChangePasswordPage } from '../features/auth/ChangePasswordPage';
import { LoginPage } from '../features/auth/LoginPage';
import { RequireAuth } from '../features/auth/RequireAuth';
import { RequireAnyPermissionRoute, RequireDoctorQueueRoute, RequirePermissionRoute } from '../features/auth/RequirePermissionRoute';
import { ModulePackGate } from '../features/module-pack/ModulePackGate';
import { ADMIN_ANY_PERMISSIONS, ADMIN_ORG_PERMISSIONS, CLINICAL_CATALOG_PILL_PERMISSIONS, PARACLINICAL_LOOKUP_PERMISSIONS, DRUG_MANAGE_PERMISSIONS, PARACLINICAL_CATALOG_PERMISSIONS, PRICE_LIST_ADMIN_PERMISSIONS, SYSTEM_CONFIG_PERMISSIONS } from '../features/auth/admin-permissions';
import { ChooseBranchPage } from '../features/branch/ChooseBranchPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { AppShell } from '../shared/layout/AppShell';
import { RouteErrorScreen } from '../shared/ui/RouteErrorScreen';
import { NotFoundPage } from './NotFoundPage';

/**
 * Code-splitting theo route (`.claude/docs/coding-standards.md` mục Hiệu suất) — trước đây toàn
 * bộ app nằm trong MỘT chunk, mọi vai trò tải hết mọi màn hình ngay lần vào đầu tiên (đo thật:
 * 802 kB). Nay mỗi trang nghiệp vụ là một chunk riêng, chỉ tải khi điều hướng tới.
 *
 * **Cố ý GIỮ EAGER** (không lazy): `LoginPage` (màn hình đầu tiên của mọi phiên — lazy sẽ thêm
 * một nhịp chờ ngay lúc mở app), `RequireAuth`/`AppShell`/`DashboardPage` (luôn cần ngay sau khi
 * đăng nhập), `ChangePasswordPage` (chặn điều hướng lúc buộc đổi mật khẩu lần đầu),
 * `NotFoundPage` (rất nhỏ, tách ra không đáng).
 *
 * Component export dạng NAMED nên phải map `.then(m => ({ default: m.X }))` — `React.lazy` chỉ
 * nhận default export. Không đổi các file trang sang default export để giữ nguyên quy ước
 * named export của toàn bộ codebase.
 */
const PharmacyCatalogPage = lazyRoute(() => import('../features/drug/PharmacyCatalogPage').then((m) => ({ default: m.PharmacyCatalogPage })));
// "Danh mục kho" — tách khỏi "Thuốc & Vật tư" thành trang riêng (docs/DECISIONS.md #157).
const WarehouseCatalogPage = lazyRoute(() => import('../features/drug/WarehouseCatalogPage').then((m) => ({ default: m.WarehouseCatalogPage })));
// "Quản lý nhà cung cấp" — tách khỏi "Danh mục Thuốc và Vật Tư" thành trang/nhóm menu riêng.
const SupplierManagementPage = lazyRoute(() =>
  import('../features/drug/SupplierManagementPage').then((m) => ({ default: m.SupplierManagementPage })),
);
// "Công nợ nhà cung cấp" Phần A (docs/DECISIONS.md #180/#182) — trang chi tiết NCC.
const SupplierDetailPage = lazyRoute(() =>
  import('../features/supplier-debt/SupplierDetailPage').then((m) => ({ default: m.SupplierDetailPage })),
);
// "Đơn thuốc mẫu" — trang quản lý đầy đủ trong Quản trị (docs/DECISIONS.md #196), khác popup chọn
// mẫu lúc kê đơn (`PrescriptionPanel.tsx`, không tách route).
const PrescriptionTemplateCatalogPage = lazyRoute(() =>
  import('../features/drug/PrescriptionTemplateCatalogPage').then((m) => ({ default: m.PrescriptionTemplateCatalogPage })),
);
// "Quản lý mẫu in" (docs/DECISIONS.md #211) — trang riêng trong Quản trị.
const PrintTemplatePage = lazyRoute(() => import('../features/print-template/PrintTemplatePage').then((m) => ({ default: m.PrintTemplatePage })));
// "Công nợ nhà cung cấp" Phần B (docs/DECISIONS.md #180/#182) — tổng hợp mọi NCC + lịch sử thanh toán.
const SupplierDebtListPage = lazyRoute(() =>
  import('../features/supplier-debt/SupplierDebtListPage').then((m) => ({ default: m.SupplierDebtListPage })),
);
const InteropSubmissionListPage = lazyRoute(() =>
  import('../features/prescription-interop/InteropSubmissionListPage').then((m) => ({ default: m.InteropSubmissionListPage })),
);
const VaccinationSubmissionListPage = lazyRoute(() =>
  import('../features/vaccination-interop/VaccinationSubmissionListPage').then((m) => ({ default: m.VaccinationSubmissionListPage })),
);
const SupplierPaymentListPage = lazyRoute(() =>
  import('../features/supplier-debt/SupplierPaymentListPage').then((m) => ({ default: m.SupplierPaymentListPage })),
);
const PatientListPage = lazyRoute(() => import('../features/patient/PatientListPage').then((m) => ({ default: m.PatientListPage })));
const PatientNewPage = lazyRoute(() => import('../features/patient/PatientNewPage').then((m) => ({ default: m.PatientNewPage })));
const PatientDetailPage = lazyRoute(() => import('../features/patient/PatientDetailPage').then((m) => ({ default: m.PatientDetailPage })));
const AppointmentSchedulePage = lazyRoute(() =>
  import('../features/appointment/AppointmentSchedulePage').then((m) => ({ default: m.AppointmentSchedulePage })),
);
const AntenatalRegisterPage = lazyRoute(() => import('../features/antenatal/AntenatalRegisterPage').then((m) => ({ default: m.AntenatalRegisterPage })));
const MaternityPackPage = lazyRoute(() => import('../features/maternity-pack/MaternityPackPage').then((m) => ({ default: m.MaternityPackPage })));
const GynFollowUpPage = lazyRoute(() => import('../features/gyn-care/GynFollowUpPage').then((m) => ({ default: m.GynFollowUpPage })));
const PregnancyFollowUpPage = lazyRoute(() => import('../features/antenatal/PregnancyFollowUpPage').then((m) => ({ default: m.PregnancyFollowUpPage })));
const FollowUpListPage = lazyRoute(() => import('../features/follow-up/FollowUpListPage').then((m) => ({ default: m.FollowUpListPage })));
const ReceptionListPage = lazyRoute(() => import('../features/reception/ReceptionListPage').then((m) => ({ default: m.ReceptionListPage })));
const ReceptionRegisterPage = lazyRoute(() =>
  import('../features/reception/ReceptionRegisterPage').then((m) => ({ default: m.ReceptionRegisterPage })),
);
const ReceptionDoctorQueuePage = lazyRoute(() =>
  import('../features/reception/ReceptionDoctorQueuePage').then((m) => ({ default: m.ReceptionDoctorQueuePage })),
);
const EncounterConsultationPage = lazyRoute(() =>
  import('../features/encounter/EncounterConsultationPage').then((m) => ({ default: m.EncounterConsultationPage })),
);
// Cận lâm sàng GĐ4 đợt 1 — Hàng đợi + nhập/duyệt kết quả (docs/DECISIONS.md #212).
const ParaclinicalQueuePage = lazyRoute(() => import('../features/paraclinical-result/ParaclinicalQueuePage').then((m) => ({ default: m.ParaclinicalQueuePage })));
// Cận lâm sàng — 2 menu tra cứu (docs/DECISIONS.md #232): "Phiếu chỉ định" (sổ phiếu theo nhóm) và "Tra cứu kết quả" (kết quả đã duyệt, xem + in lại).
const ClinicalOrderBookPage = lazyRoute(() => import('../features/clinical-order/ClinicalOrderBookPage').then((m) => ({ default: m.ClinicalOrderBookPage })));
const ParaclinicalResultLookupPage = lazyRoute(() => import('../features/paraclinical-result/ParaclinicalResultLookupPage').then((m) => ({ default: m.ParaclinicalResultLookupPage })));
const ParaclinicalResultPage = lazyRoute(() => import('../features/paraclinical-result/ParaclinicalResultPage').then((m) => ({ default: m.ParaclinicalResultPage })));
// Gửi mẫu xét nghiệm cho đối tác (docs/DECISIONS.md #291) — hàng đợi "Gửi mẫu đối tác".
const LabPartnerQueuePage = lazyRoute(() => import('../features/lab-partner/LabPartnerQueuePage').then((m) => ({ default: m.LabPartnerQueuePage })));
// Thu ngân cơ bản (Sprint 5/6, BIL-01→04).
const InvoiceListPage = lazyRoute(() => import('../features/billing/InvoiceListPage').then((m) => ({ default: m.InvoiceListPage })));
const InvoiceDetailPage = lazyRoute(() => import('../features/billing/InvoiceDetailPage').then((m) => ({ default: m.InvoiceDetailPage })));
const VaccinationWatchPage = lazyRoute(() => import('../features/vaccination-record/VaccinationWatchPage').then((m) => ({ default: m.VaccinationWatchPage })));
const VaccinationQueuePage = lazyRoute(() => import('../features/vaccination-queue/VaccinationQueuePage').then((m) => ({ default: m.VaccinationQueuePage })));
const VaccinePackSalePage = lazyRoute(() => import('../features/vaccine/VaccinePackSalePage').then((m) => ({ default: m.VaccinePackSalePage })));
const CashierShiftListPage = lazyRoute(() =>
  import('../features/cashier-shift/CashierShiftListPage').then((m) => ({ default: m.CashierShiftListPage })),
);
// Sổ quỹ & Thu chi (GĐ1, ngoài kế hoạch, 2026-09-05).
const CashVoucherListPage = lazyRoute(() => import('../features/cash-book/CashVoucherListPage').then((m) => ({ default: m.CashVoucherListPage })));
// Sổ quỹ & Thu chi Giai đoạn 2 (Sổ quỹ + Báo cáo dòng tiền).
const CashBookPage = lazyRoute(() => import('../features/cash-book/CashBookPage').then((m) => ({ default: m.CashBookPage })));
const CashFlowReportPage = lazyRoute(() => import('../features/cash-book/CashFlowReportPage').then((m) => ({ default: m.CashFlowReportPage })));
const ReportCenterPage = lazyRoute(() => import('../features/report/ReportCenterPage').then((m) => ({ default: m.ReportCenterPage })));
const DailyReportPage = lazyRoute(() => import('../features/report/DailyReportPage').then((m) => ({ default: m.DailyReportPage })));
const DoctorReportPage = lazyRoute(() => import('../features/report/doctors/DoctorReportPage').then((m) => ({ default: m.DoctorReportPage })));
const RevenueReportPage = lazyRoute(() => import('../features/report/revenue/RevenueReportPage').then((m) => ({ default: m.RevenueReportPage })));
const SystemReportPage = lazyRoute(() => import('../features/report/system/SystemReportPage').then((m) => ({ default: m.SystemReportPage })));
const QualityReportPage = lazyRoute(() => import('../features/report/quality/QualityReportPage').then((m) => ({ default: m.QualityReportPage })));
const ObgynReportPage = lazyRoute(() => import('../features/report/obgyn/ObgynReportPage').then((m) => ({ default: m.ObgynReportPage })));
const VaccinationReportPage = lazyRoute(() => import('../features/report/vaccination/VaccinationReportPage').then((m) => ({ default: m.VaccinationReportPage })));
const VaccineEstimatePage = lazyRoute(() => import('../features/vaccine-plan/VaccineEstimatePage').then((m) => ({ default: m.VaccineEstimatePage })));
const VaccinePlanPage = lazyRoute(() => import('../features/vaccine-plan/VaccinePlanPage').then((m) => ({ default: m.VaccinePlanPage })));
const ClinicalReportPage = lazyRoute(() => import('../features/report/clinical/ClinicalReportPage').then((m) => ({ default: m.ClinicalReportPage })));
const PatientReportPage = lazyRoute(() => import('../features/report/patients/PatientReportPage').then((m) => ({ default: m.PatientReportPage })));
const PharmacyReportPage = lazyRoute(() => import('../features/report/pharmacy/PharmacyReportPage').then((m) => ({ default: m.PharmacyReportPage })));
const ServiceConsumptionReportPage = lazyRoute(() => import('../features/report/service-consumption/ServiceConsumptionReportPage').then((m) => ({ default: m.ServiceConsumptionReportPage })));
const OperationsReportPage = lazyRoute(() => import('../features/report/operations/OperationsReportPage').then((m) => ({ default: m.OperationsReportPage })));
const WalletListPage = lazyRoute(() => import('../features/patient-wallet/WalletListPage').then((m) => ({ default: m.WalletListPage })));
// Kho Thuốc GĐ2 — "Phiếu nhập kho"/"Tồn kho" (docs/DECISIONS.md #146, kế hoạch precious-humming-goblet.md).
const StockReceiptListPage = lazyRoute(() => import('../features/inventory/StockReceiptListPage').then((m) => ({ default: m.StockReceiptListPage })));
const StockReceiptFormPage = lazyRoute(() => import('../features/inventory/StockReceiptFormPage').then((m) => ({ default: m.StockReceiptFormPage })));
const StockBalancePage = lazyRoute(() => import('../features/inventory/StockBalancePage').then((m) => ({ default: m.StockBalancePage })));
// Kho Thuốc GĐ3 — "Phát thuốc" (docs/DECISIONS.md #163, kế hoạch fluttering-scribbling-liskov.md).
const DispenseQueuePage = lazyRoute(() => import('../features/inventory/DispenseQueuePage').then((m) => ({ default: m.DispenseQueuePage })));
// "Phiếu xuất kho" — rà soát lỗ hổng quy trình 22/09/2026 (docs/DECISIONS.md #171): liệt kê MỌI
// phiếu xuất (phát thuốc + xuất cân bằng kiểm kê), khác "Phát thuốc" chỉ phục vụ luồng dược sĩ.
const StockIssueListPage = lazyRoute(() => import('../features/inventory/StockIssueListPage').then((m) => ({ default: m.StockIssueListPage })));
// Kho Thuốc GĐ4, phần "Kiểm kê" (docs/DECISIONS.md #170, kế hoạch bright-bubbling-axolotl.md).
const StockCountListPage = lazyRoute(() => import('../features/inventory/StockCountListPage').then((m) => ({ default: m.StockCountListPage })));
const StockCountFormPage = lazyRoute(() => import('../features/inventory/StockCountFormPage').then((m) => ({ default: m.StockCountFormPage })));
// Kho Thuốc GĐ4, phần "Điều chuyển kho" (docs/DECISIONS.md #170, kế hoạch bright-bubbling-axolotl.md).
const StockTransferListPage = lazyRoute(() => import('../features/inventory/StockTransferListPage').then((m) => ({ default: m.StockTransferListPage })));
const StockTransferFormPage = lazyRoute(() => import('../features/inventory/StockTransferFormPage').then((m) => ({ default: m.StockTransferFormPage })));
const StockRequestListPage = lazyRoute(() => import('../features/inventory/StockRequestListPage').then((m) => ({ default: m.StockRequestListPage })));
const StockRequestFormPage = lazyRoute(() => import('../features/inventory/StockRequestFormPage').then((m) => ({ default: m.StockRequestFormPage })));
const StockRequestDetailPage = lazyRoute(() => import('../features/inventory/StockRequestDetailPage').then((m) => ({ default: m.StockRequestDetailPage })));
import { StockRequestFeatureGate } from '../features/inventory/StockRequestFeatureGate';
const ControlledDrugReturnListPage = lazyRoute(() => import('../features/inventory/ControlledDrugReturnListPage').then((m) => ({ default: m.ControlledDrugReturnListPage })));
const PurchaseOrderListPage = lazyRoute(() => import('../features/inventory/PurchaseOrderListPage').then((m) => ({ default: m.PurchaseOrderListPage })));
const PurchaseOrderFormPage = lazyRoute(() => import('../features/inventory/PurchaseOrderFormPage').then((m) => ({ default: m.PurchaseOrderFormPage })));
const PurchaseOrderDetailPage = lazyRoute(() => import('../features/inventory/PurchaseOrderDetailPage').then((m) => ({ default: m.PurchaseOrderDetailPage })));
// Kho Thuốc GĐ4, "Phiếu xuất kho mở rộng" + "Báo cáo Nhập-Xuất-Tồn" (docs/DECISIONS.md #170, kế
// hoạch bright-bubbling-axolotl.md mục 4+5, mockup NVC5A4uZsmX9kFsAk5Td88 đã duyệt).
const StockIssueFormPage = lazyRoute(() => import('../features/inventory/StockIssueFormPage').then((m) => ({ default: m.StockIssueFormPage })));
const StockLedgerReportPage = lazyRoute(() => import('../features/inventory/StockLedgerReportPage').then((m) => ({ default: m.StockLedgerReportPage })));
// Nhóm Quản trị — chỉ `clinic_admin` dùng tới; lễ tân/điều dưỡng/bác sĩ không bao giờ tải các
// chunk này (gồm cả trang tra cứu ICD-10 và toàn bộ màn hình danh mục).
const CatalogAdminPage = lazyRoute(() => import('../features/catalog/CatalogAdminPage').then((m) => ({ default: m.CatalogAdminPage })));
const CatalogParaclinicalPage = lazyRoute(() =>
  import('../features/paraclinical/CatalogParaclinicalPage').then((m) => ({ default: m.CatalogParaclinicalPage })),
);
// Cận lâm sàng GĐ2 (docs/DECISIONS.md #212) — "Bảng giá" có thời hạn: danh sách + Tra thử giá, và trang chi tiết/tạo.
const PriceListPage = lazyRoute(() => import('../features/pricing/PriceListPage').then((m) => ({ default: m.PriceListPage })));
const PriceListDetailPage = lazyRoute(() => import('../features/pricing/PriceListDetailPage').then((m) => ({ default: m.PriceListDetailPage })));
const CatalogClinicalPage = lazyRoute(() =>
  import('../features/catalog-clinical/CatalogClinicalPage').then((m) => ({ default: m.CatalogClinicalPage })),
);
const RolePermissionPage = lazyRoute(() => import('../features/role/RolePermissionPage').then((m) => ({ default: m.RolePermissionPage })));
const ClinicConfigPage = lazyRoute(() => import('../features/clinic/ClinicConfigPage').then((m) => ({ default: m.ClinicConfigPage })));
const ActivityLogPage = lazyRoute(() => import('../features/audit/ActivityLogPage').then((m) => ({ default: m.ActivityLogPage })));
// "Đăng ký ca làm việc" (Giai đoạn 2 #101).
const MyWorkSchedulePage = lazyRoute(() =>
  import('../features/work-shift-assignment/MyWorkSchedulePage').then((m) => ({ default: m.MyWorkSchedulePage })),
);
const StaffWorkSchedulePage = lazyRoute(() =>
  import('../features/work-shift-assignment/StaffWorkSchedulePage').then((m) => ({ default: m.StaffWorkSchedulePage })),
);

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage />, errorElement: <RouteErrorScreen /> },
  // Mở rộng ADM-01 — bắt buộc đổi mật khẩu lần đầu. Đứng NGOÀI AppShell (không sidebar), nhưng
  // vẫn bọc RequireAuth (cần đăng nhập để gọi POST /auth/change-password).
  {
    path: '/change-password',
    errorElement: <RouteErrorScreen />,
    element: (
      <RequireAuth>
        <ChangePasswordPage />
      </RequireAuth>
    ),
  },
  // Tầng chi nhánh (docs/DECISIONS.md #231) — "Chọn chi nhánh làm việc" sau đăng nhập khi tài khoản được gán từ 2 chi nhánh. Ngoài AppShell, cùng khuôn `/change-password`.
  {
    path: '/choose-branch',
    errorElement: <RouteErrorScreen />,
    element: (
      <RequireAuth>
        <ChooseBranchPage />
      </RequireAuth>
    ),
  },
  {
    path: '/',
    errorElement: <RouteErrorScreen />,
    element: (
      <RequireAuth>
        <AppShell>
          <Outlet />
        </AppShell>
      </RequireAuth>
    ),
    children: [
      // Nhóm route không đường dẫn chỉ để gắn `errorElement` (docs/DECISIONS.md #255): lỗi không lường trước ở MỘT trang chỉ thay vùng nội dung, thanh bên và
      // thanh trên còn nguyên để người dùng đi tiếp.
      {
        errorElement: <RouteErrorScreen embedded />,
        children: [
      { index: true, element: <DashboardPage /> },
      { path: 'patients', element: <RequirePermissionRoute module="patient" action="read"><PatientListPage /></RequirePermissionRoute> },
      { path: 'patients/new', element: <RequirePermissionRoute module="patient" action="create"><PatientNewPage /></RequirePermissionRoute> },
      { path: 'patients/:id', element: <RequirePermissionRoute module="patient" action="read"><PatientDetailPage /></RequirePermissionRoute> },
      { path: 'appointments', element: <RequirePermissionRoute module="appointment" action="read"><AppointmentSchedulePage /></RequirePermissionRoute> },
      { path: 'antenatal-register', element: <RequirePermissionRoute module="antenatal_register" action="read"><AntenatalRegisterPage /></RequirePermissionRoute> },
      { path: 'maternity-packs', element: <RequirePermissionRoute module="maternity_pack" action="read"><MaternityPackPage /></RequirePermissionRoute> },
      { path: 'gyn-follow-ups', element: <RequirePermissionRoute module="gyn_follow_up" action="read"><GynFollowUpPage /></RequirePermissionRoute> },
      { path: 'pregnancy-follow-ups', element: <RequirePermissionRoute module="pregnancy_follow_up" action="read"><PregnancyFollowUpPage /></RequirePermissionRoute> },
      { path: 'follow-ups', element: <RequirePermissionRoute module="follow_up" action="read"><FollowUpListPage /></RequirePermissionRoute> },
      { path: 'reception', element: <RequirePermissionRoute module="encounter" action="read"><ReceptionListPage /></RequirePermissionRoute> },
      { path: 'reception/new', element: <RequirePermissionRoute module="encounter" action="create"><ReceptionRegisterPage /></RequirePermissionRoute> },
      // "Hàng đợi khám" — chặn theo TÊN VAI TRÒ (quyết định workflow đã chốt, không phải quyền cụ
      // thể — điều dưỡng/lễ tân cũng có encounter.read nhưng cố tình không cho vào màn này), xem
      // `features/auth/workflow-roles.ts`.
      // Liên thông đơn thuốc quốc gia GĐ3 (#242, mockup 8c) — hàng chờ gửi đơn; trang tự báo "đang tắt" khi công tắc liên thông tắt.
      { path: 'prescription-interop/submissions', element: <RequirePermissionRoute module="encounter" action="read_clinical"><InteropSubmissionListPage /></RequirePermissionRoute> },
      // Liên thông Hệ thống tiêm chủng quốc gia (#353).
      { path: 'vaccination-interop/submissions', element: <RequirePermissionRoute module="vaccination" action="record"><ModulePackGate packId="vaccination"><VaccinationSubmissionListPage /></ModulePackGate></RequirePermissionRoute> },
      { path: 'reception/doctor-queue', element: <RequireDoctorQueueRoute><ReceptionDoctorQueuePage /></RequireDoctorQueueRoute> },
      // Màn hình khám bệnh (S3-06/07) — vào từ "Hàng đợi khám", không có mục sidebar riêng (cùng
      // cách patient/appointment detail không có mục sidebar riêng).
      { path: 'encounters/:id', element: <RequirePermissionRoute module="encounter" action="read_clinical"><EncounterConsultationPage /></RequirePermissionRoute> },
      // Cận lâm sàng GĐ4, tách 2 menu (#215): mỗi nhóm có hàng đợi + màn nhập/duyệt kết quả riêng, gác bằng quyền của đúng nhóm (`lab_result` / `imaging_result`).
      // Màn nhập vào từ hàng đợi, không có mục sidebar riêng. `key` buộc React dựng lại trang (và bỏ bộ lọc cũ) khi chuyển giữa 2 nhóm.
      { path: 'paraclinical/queue', element: <Navigate to="/paraclinical/lab" replace /> },
      { path: 'paraclinical/lab', element: <RequirePermissionRoute module="lab_result" action="read"><ModulePackGate packId="lab"><ParaclinicalQueuePage key="lab" group="lab" /></ModulePackGate></RequirePermissionRoute> },
      { path: 'paraclinical/lab/items/:itemId', element: <RequirePermissionRoute module="lab_result" action="read"><ModulePackGate packId="lab"><ParaclinicalResultPage key="lab" group="lab" /></ModulePackGate></RequirePermissionRoute> },
      { path: 'paraclinical/imaging', element: <RequirePermissionRoute module="imaging_result" action="read"><ModulePackGate packId="imaging"><ParaclinicalQueuePage key="imaging" group="imaging" /></ModulePackGate></RequirePermissionRoute> },
      { path: 'vaccination/queue', element: <RequirePermissionRoute module="vaccination" action="administer"><VaccinationQueuePage /></RequirePermissionRoute> },
      { path: 'vaccination/watch', element: <RequirePermissionRoute module="vaccination" action="administer"><VaccinationWatchPage /></RequirePermissionRoute> },
      { path: 'vaccination/plan', element: <RequirePermissionRoute module="vaccine_plan" action="read"><ModulePackGate packId="vaccination"><VaccinePlanPage /></ModulePackGate></RequirePermissionRoute> },
      { path: 'vaccination/plan/estimates/:id', element: <RequirePermissionRoute module="vaccine_plan" action="read"><ModulePackGate packId="vaccination"><VaccineEstimatePage /></ModulePackGate></RequirePermissionRoute> },
      { path: 'vaccination/packs', element: <RequirePermissionRoute module="vaccine_pack" action="sell"><VaccinePackSalePage /></RequirePermissionRoute> },
      { path: 'paraclinical/partner', element: <RequirePermissionRoute module="lab_partner" action="read"><ModulePackGate packId="lab"><LabPartnerQueuePage /></ModulePackGate></RequirePermissionRoute> },
      { path: 'paraclinical/orders', element: <RequirePermissionRoute module="clinical_order" action="read"><ClinicalOrderBookPage /></RequirePermissionRoute> },
      { path: 'paraclinical/results', element: <RequireAnyPermissionRoute permissions={PARACLINICAL_LOOKUP_PERMISSIONS}><ParaclinicalResultLookupPage /></RequireAnyPermissionRoute> },
      { path: 'paraclinical/imaging/items/:itemId', element: <RequirePermissionRoute module="imaging_result" action="read"><ModulePackGate packId="imaging"><ParaclinicalResultPage key="imaging" group="imaging" /></ModulePackGate></RequirePermissionRoute> },
      // Thu ngân cơ bản (Sprint 5/6) — không có mục sidebar riêng cho chi tiết (cùng cách
      // patient/appointment/encounter detail không có mục sidebar riêng).
      { path: 'billing', element: <RequirePermissionRoute module="invoice" action="read"><InvoiceListPage /></RequirePermissionRoute> },
      { path: 'billing/cashier-shifts', element: <RequirePermissionRoute module="cashier_shift" action="read" minScope="department"><CashierShiftListPage /></RequirePermissionRoute> },
      { path: 'billing/:encounterId', element: <RequirePermissionRoute module="invoice" action="read"><InvoiceDetailPage /></RequirePermissionRoute> },
      // Hoá đơn "Gói tiêm" (#341 lát 3b) — không có lượt khám, mở theo id hoá đơn.
      { path: 'billing/pack/:packInvoiceId', element: <RequirePermissionRoute module="invoice" action="read"><InvoiceDetailPage /></RequirePermissionRoute> },
      // Sổ quỹ & Thu chi (GĐ1) — không có mục sidebar riêng cho chi tiết (mở bằng dialog tại chỗ).
      { path: 'cash-book/vouchers', element: <RequirePermissionRoute module="cash_voucher" action="read"><CashVoucherListPage /></RequirePermissionRoute> },
      // Sổ quỹ & Thu chi Giai đoạn 2 — Sổ quỹ (cash_voucher.read, cùng quyền Phiếu thu/chi) + Báo
      // cáo dòng tiền (cash_voucher.report, CHỈ clinic_admin).
      { path: 'cash-book/ledger', element: <RequirePermissionRoute module="cash_voucher" action="read"><CashBookPage /></RequirePermissionRoute> },
      { path: 'cash-book/report', element: <RequirePermissionRoute module="cash_voucher" action="report"><CashFlowReportPage /></RequirePermissionRoute> },
      // Hệ thống báo cáo (docs/DECISIONS.md #287): Trung tâm báo cáo (mở cho ai xem được ít nhất một báo cáo trong danh mục — trang tự lọc) + Báo cáo ngày (daily_report.read).
      { path: 'reports', element: <ReportCenterPage /> },
      { path: 'reports/daily', element: <RequirePermissionRoute module="daily_report" action="read"><DailyReportPage /></RequirePermissionRoute> },
      // Nhóm báo cáo "Khám bệnh và vận hành" (#287): 6 tab (Sổ khám bệnh, Giờ cao điểm, Thời gian chờ, Huỷ và không đến, Tái khám, Nguồn đặt lịch), quyền operations_report.read.
      // Trang báo cáo "Doanh thu" (#287): 5 tab (Theo kỳ, Theo nhóm và dịch vụ, Theo phương thức, Phiếu chưa thu, Theo thu ngân và chốt ca), quyền revenue_report.read.
      { path: 'reports/revenue', element: <RequirePermissionRoute module="revenue_report" action="read"><RevenueReportPage /></RequirePermissionRoute> },
      // Trang báo cáo "Bác sĩ" (#287): 3 tab (Hiệu suất theo bác sĩ, Cơ cấu kê đơn và chỉ định, Giờ làm việc và lượt khám), quyền doctor_report.read.
      { path: 'reports/doctors', element: <RequirePermissionRoute module="doctor_report" action="read"><DoctorReportPage /></RequirePermissionRoute> },
      // Trang báo cáo "Chất lượng và tuân thủ" (#290): 3 tab (Lượt khám chưa hoàn tất, Liên thông đơn thuốc, Nhật ký kiểm toán dẫn sang trang cũ), quyền quality_report.read.
      { path: 'reports/quality', element: <RequirePermissionRoute module="quality_report" action="read"><QualityReportPage /></RequirePermissionRoute> },
      // Trang báo cáo "Chuyên môn" (#287): 3 tab (Cơ cấu chẩn đoán ICD-10, Dịch vụ đã dùng dẫn sang Doanh thu, Cận lâm sàng), quyền clinical_report.read.
      { path: 'reports/clinical', element: <RequirePermissionRoute module="clinical_report" action="read"><ClinicalReportPage /></RequirePermissionRoute> },
      // Trang báo cáo "Tiêm chủng" (#344): 4 tab (Mũi đã tiêm, Sổ tiêm chi tiết, Không tiêm và phản ứng, Gói và mũi đến hạn), quyền vaccination_report.read, cần gói Tiêm chủng.
      { path: 'reports/vaccination', element: <RequirePermissionRoute module="vaccination_report" action="read"><ModulePackGate packId="vaccination"><VaccinationReportPage /></ModulePackGate></RequirePermissionRoute> },
      // Trang báo cáo "Sản phụ khoa" (#370): 4 tab, quyền obgyn_report.read; tab Gói thai sản cần thêm revenue_report.read.
      { path: 'reports/obgyn', element: <RequirePermissionRoute module="obgyn_report" action="read"><ObgynReportPage /></RequirePermissionRoute> },
      // Trang báo cáo "Bệnh nhân" (#287): 3 tab (Bệnh nhân mới và cũ, Tuổi giới và địa bàn, Bệnh nhân không quay lại), quyền patient_report.read.
      { path: 'reports/patients', element: <RequirePermissionRoute module="patient_report" action="read"><PatientReportPage /></RequirePermissionRoute> },
      // Trang báo cáo "Thuốc và vật tư" (#287): 3 tab (Đã phát, Lãi gộp, Kiểm soát đặc biệt) + 4 tab dẫn sang báo cáo kho cũ, quyền pharmacy_report.read.
      { path: 'reports/pharmacy', element: <RequirePermissionRoute module="pharmacy_report" action="read"><PharmacyReportPage /></RequirePermissionRoute> },
      // Trang báo cáo "Chi phí vật tư theo dịch vụ" (#297 GĐ4, màn 9): 2 tab (Theo dịch vụ, Theo khách), quyền service_consumption.report (có giá vốn nên chỉ quản lý).
      { path: 'reports/service-consumption', element: <RequirePermissionRoute module="service_consumption" action="report"><ServiceConsumptionReportPage /></RequirePermissionRoute> },
      // Trang báo cáo "Toàn hệ thống" (#287): 4 tab (So sánh chi nhánh, Xếp hạng, Tổng hợp tháng, Khám chéo chi nhánh), quyền company_report.read.
      { path: 'reports/system', element: <RequirePermissionRoute module="company_report" action="read"><SystemReportPage /></RequirePermissionRoute> },
      { path: 'reports/operations', element: <RequirePermissionRoute module="operations_report" action="read"><OperationsReportPage /></RequirePermissionRoute> },
      { path: 'cash-book/wallets', element: <RequirePermissionRoute module="patient_wallet" action="settle"><WalletListPage /></RequirePermissionRoute> },

      { path: 'inventory/receipts', element: <RequirePermissionRoute module="stock_receipt" action="read"><StockReceiptListPage /></RequirePermissionRoute> },
      { path: 'inventory/receipts/new', element: <RequirePermissionRoute module="stock_receipt" action="create"><StockReceiptFormPage /></RequirePermissionRoute> },
      { path: 'inventory/receipts/:id', element: <RequirePermissionRoute module="stock_receipt" action="read"><StockReceiptFormPage /></RequirePermissionRoute> },
      { path: 'inventory/balances', element: <RequirePermissionRoute module="stock_receipt" action="read"><StockBalancePage /></RequirePermissionRoute> },
      { path: 'inventory/dispense', element: <RequirePermissionRoute module="stock_issue" action="read"><DispenseQueuePage /></RequirePermissionRoute> },
      { path: 'inventory/issues', element: <RequirePermissionRoute module="stock_issue" action="read"><StockIssueListPage /></RequirePermissionRoute> },
      { path: 'inventory/issues/manual/new', element: <RequirePermissionRoute module="stock_issue" action="create"><StockIssueFormPage /></RequirePermissionRoute> },
      { path: 'inventory/issues/manual/:id', element: <RequirePermissionRoute module="stock_issue" action="read"><StockIssueFormPage /></RequirePermissionRoute> },
      { path: 'inventory/counts', element: <RequirePermissionRoute module="stock_count" action="read"><StockCountListPage /></RequirePermissionRoute> },
      { path: 'inventory/counts/new', element: <RequirePermissionRoute module="stock_count" action="create"><StockCountFormPage /></RequirePermissionRoute> },
      { path: 'inventory/counts/:id', element: <RequirePermissionRoute module="stock_count" action="read"><StockCountFormPage /></RequirePermissionRoute> },
      { path: 'inventory/transfers', element: <RequirePermissionRoute module="stock_transfer" action="read"><StockTransferListPage /></RequirePermissionRoute> },
      { path: 'inventory/transfers/new', element: <RequirePermissionRoute module="stock_transfer" action="create"><StockTransferFormPage /></RequirePermissionRoute> },
      { path: 'inventory/transfers/:id', element: <RequirePermissionRoute module="stock_transfer" action="read"><StockTransferFormPage /></RequirePermissionRoute> },
      // Yêu cầu cấp hàng (#298): `new` đứng TRƯỚC `:id`; công tắc "Dùng yêu cầu cấp hàng" tắt thì trang báo rõ thay vì lỗi.
      { path: 'inventory/requests', element: <RequirePermissionRoute module="stock_request" action="read"><StockRequestFeatureGate><StockRequestListPage /></StockRequestFeatureGate></RequirePermissionRoute> },
      { path: 'inventory/requests/new', element: <RequirePermissionRoute module="stock_request" action="create"><StockRequestFeatureGate><StockRequestFormPage /></StockRequestFeatureGate></RequirePermissionRoute> },
      { path: 'inventory/requests/:id/edit', element: <RequirePermissionRoute module="stock_request" action="create"><StockRequestFeatureGate><StockRequestFormPage /></StockRequestFeatureGate></RequirePermissionRoute> },
      { path: 'inventory/requests/:id', element: <RequirePermissionRoute module="stock_request" action="read"><StockRequestFeatureGate><StockRequestDetailPage /></StockRequestFeatureGate></RequirePermissionRoute> },
      // Đơn đặt hàng NCC (#298 giai đoạn 2): `new` đứng TRƯỚC `:id`.
      { path: 'inventory/controlled-returns', element: <RequirePermissionRoute module="controlled_drug_return" action="read"><ControlledDrugReturnListPage /></RequirePermissionRoute> },
      { path: 'inventory/purchase-orders', element: <RequirePermissionRoute module="purchase_order" action="read"><PurchaseOrderListPage /></RequirePermissionRoute> },
      { path: 'inventory/purchase-orders/new', element: <RequirePermissionRoute module="purchase_order" action="create"><PurchaseOrderFormPage /></RequirePermissionRoute> },
      { path: 'inventory/purchase-orders/:id/edit', element: <RequirePermissionRoute module="purchase_order" action="create"><PurchaseOrderFormPage /></RequirePermissionRoute> },
      { path: 'inventory/purchase-orders/:id', element: <RequirePermissionRoute module="purchase_order" action="read"><PurchaseOrderDetailPage /></RequirePermissionRoute> },
      { path: 'inventory/reports/stock-ledger', element: <RequirePermissionRoute module="stock_receipt" action="report"><StockLedgerReportPage /></RequirePermissionRoute> },
      // Báo cáo hao hụt điều chuyển nay là tab của trang Nhập-Xuất-Tồn (chủ dự án chốt Q4, #233); giữ đường dẫn cũ chuyển hướng cho dấu trang đã lưu.
      { path: 'inventory/reports/transfer-shrinkage', element: <Navigate to="/inventory/reports/stock-ledger?tab=shrinkage" replace /> },
      // "Đăng ký ca làm việc" (Giai đoạn 2 #101).
      { path: 'work-schedule/mine', element: <RequirePermissionRoute module="work_shift_assignment" action="read"><MyWorkSchedulePage /></RequirePermissionRoute> },
      { path: 'work-schedule/staff', element: <RequirePermissionRoute module="work_shift_assignment" action="read" minScope="global"><StaffWorkSchedulePage /></RequirePermissionRoute> },
      // Trình duyệt hay gợi ý gõ tắt "/admin" (rút gọn từ lịch sử "/admin/catalog") — chưa từng
      // là route thật, trước đây báo lỗi 404 mặc định của react-router (docs/DECISIONS.md #048).
      { path: 'admin', element: <Navigate to="/admin/catalog" replace /> },
      { path: 'admin/catalog', element: <RequirePermissionRoute module="reference_catalog" action="manage"><CatalogAdminPage /></RequirePermissionRoute> },
      // ADM-07 (Vai trò & Phân quyền) + mở rộng ADM-01 (Quản lý tài khoản, danh mục nhân sự) — gộp
      // 3 tính năng khác quyền, xem `ADMIN_ORG_PERMISSIONS`.
      {
        path: 'admin/catalog-organization',
        element: (
          <RequireAnyPermissionRoute permissions={ADMIN_ORG_PERMISSIONS}>
            <RolePermissionPage />
          </RequireAnyPermissionRoute>
        ),
      },
      // S3-01 (mở khoá một phần) — trang tra cứu ICD-10 thật, thay ComingSoonPage cũ. Backend tái
      // dùng `patient.read` (mọi vai trò lâm sàng đều có) nên KHÔNG gate theo permission đó ở đây
      // (sẽ lộ mục "Quản trị" cho bác sĩ/điều dưỡng/lễ tân) — theo BẤT KỲ quyền quản trị nào, khớp
      // đúng cách Sidebar.tsx quyết định hiện mục này.
      {
        path: 'admin/catalog-clinical',
        element: (
          <RequireAnyPermissionRoute permissions={ADMIN_ANY_PERMISSIONS}>
            <RequireAnyPermissionRoute permissions={CLINICAL_CATALOG_PILL_PERMISSIONS}>
              <CatalogClinicalPage />
            </RequireAnyPermissionRoute>
          </RequireAnyPermissionRoute>
        ),
      },
      {
        path: 'admin/catalog-paraclinical',
        element: (
          <RequireAnyPermissionRoute permissions={PARACLINICAL_CATALOG_PERMISSIONS}>
            <CatalogParaclinicalPage />
          </RequireAnyPermissionRoute>
        ),
      },
      {
        path: 'admin/price-lists',
        element: (
          <RequireAnyPermissionRoute permissions={PRICE_LIST_ADMIN_PERMISSIONS}>
            <PriceListPage />
          </RequireAnyPermissionRoute>
        ),
      },
      {
        path: 'admin/price-lists/:priceListId',
        element: (
          <RequireAnyPermissionRoute permissions={PRICE_LIST_ADMIN_PERMISSIONS}>
            <PriceListDetailPage />
          </RequireAnyPermissionRoute>
        ),
      },
      // Sprint 4, S4-03 — trang "Danh mục thuốc" thật, thay ComingSoonPage cũ. Mở rộng thành "Danh
      // mục Thuốc và Vật Tư" (Kho Thuốc & Vật tư y tế GĐ1, docs/DECISIONS.md #146) — Thuốc/Vật tư y
      // tế/Kho, vẫn chưa có tồn kho/nhập-xuất (GĐ2-3, chưa xây). "Nhà cung cấp" tách sang route
      // riêng /suppliers, xem dưới.
      {
        path: 'admin/catalog-pharmacy',
        element: (
          <RequireAnyPermissionRoute permissions={DRUG_MANAGE_PERMISSIONS}>
            <PharmacyCatalogPage />
          </RequireAnyPermissionRoute>
        ),
      },
      // "Danh mục kho" — tách khỏi "Thuốc & Vật tư" thành trang riêng (docs/DECISIONS.md #157, cùng
      // quyền drug.create/drug.update, không permission mới).
      {
        path: 'admin/catalog-warehouse',
        element: (
          <RequireAnyPermissionRoute permissions={DRUG_MANAGE_PERMISSIONS}>
            <WarehouseCatalogPage />
          </RequireAnyPermissionRoute>
        ),
      },
      // "Quản lý nhà cung cấp" — nhóm sidebar riêng, tách khỏi "Danh mục Thuốc và Vật Tư"; quyền RIÊNG supplier.read (#291, trước dùng chung drug.*).
      { path: 'suppliers', element: <RequirePermissionRoute module="supplier" action="read"><SupplierManagementPage /></RequirePermissionRoute> },
      // "Công nợ nhà cung cấp" Phần A (docs/DECISIONS.md #180/#182) — trang chi tiết NCC, gác bằng
      // đúng quyền supplier_debt.read (mặc định CHỈ clinic_admin lúc ra mắt), không dùng chung gate
      // DRUG_MANAGE_PERMISSIONS của trang danh sách vì đây là dữ liệu công nợ/tiền.
      {
        path: 'suppliers/:id',
        element: (
          <RequirePermissionRoute module="supplier_debt" action="read">
            <SupplierDetailPage />
          </RequirePermissionRoute>
        ),
      },
      // "Công nợ nhà cung cấp" Phần B (docs/DECISIONS.md #180/#182) — route CỐ ĐỊNH `suppliers/debts`
      // KHAI TRƯỚC `suppliers/:id` phía trên trong React Router cũng khớp đúng (không greedy như
      // Express), nhưng giữ thứ tự này cho rõ ý — cùng quyền `supplier_debt.read`.
      {
        path: 'suppliers/debts',
        element: (
          <RequirePermissionRoute module="supplier_debt" action="read">
            <SupplierDebtListPage />
          </RequirePermissionRoute>
        ),
      },
      {
        path: 'suppliers/payments',
        element: (
          <RequirePermissionRoute module="supplier_debt" action="read">
            <SupplierPaymentListPage />
          </RequirePermissionRoute>
        ),
      },
      { path: 'admin/system-config', element: <RequireAnyPermissionRoute permissions={SYSTEM_CONFIG_PERMISSIONS}><ClinicConfigPage /></RequireAnyPermissionRoute> },
      // "Đơn thuốc mẫu" (docs/DECISIONS.md #196) — gác bằng `.read` (mọi vai trò lâm sàng đều xem
      // được, đúng khuôn popup chọn mẫu); nút Thêm/Sửa/Ẩn trong `PrescriptionTemplatePane.tsx` tự
      // ẩn nếu thiếu `.manage`.
      { path: 'admin/print-templates', element: <RequirePermissionRoute module="clinic_config" action="update"><PrintTemplatePage /></RequirePermissionRoute> },
      { path: 'admin/prescription-templates', element: <RequirePermissionRoute module="prescription_template" action="read"><PrescriptionTemplateCatalogPage /></RequirePermissionRoute> },
      // S5-05 (ADM-03) — "Nhật ký hoạt động", lọc theo bệnh nhân/người dùng/khoảng ngày.
      { path: 'admin/activity-log', element: <RequirePermissionRoute module="audit_log" action="read"><ActivityLogPage /></RequirePermissionRoute> },
      // Bắt mọi đường dẫn con không khớp — thay trang trắng 404 mặc định của react-router bằng
      // trang thương hiệu (docs/DECISIONS.md #048). Route `*` ở đây đã phủ hầu hết trường hợp
      // thật (`RequireAuth` chặn lúc chưa đăng nhập, chuyển `/login` TRƯỚC khi Outlet render tới
      // route này — không cần thêm `*` cấp gốc ngoài `AppShell`, sẽ không bao giờ khớp tới).
      { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);

// Bảng route cho tải trước chunk trang (rê chuột/lúc rảnh ở Sidebar), docs/DECISIONS.md #304.
registerRouteTable(router.routes);
