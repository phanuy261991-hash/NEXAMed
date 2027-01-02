import { useEffect, useState } from 'react';
import {
  Archive,
  ArrowUUpLeft,
  ArrowsLeftRight,
  CalendarBlank,
  CalendarCheck,
  CaretRight,
  ChartBar,
  ClipboardText,
  Clock,
  ClockCounterClockwise,
  Export,
  FileText,
  Flask,
  ListMagnifyingGlass,
  PaperPlaneTiltIcon,
  Scan,
  FolderSimple,
  Baby,
  GenderFemale,
  Notebook,
  Package,
  GearSix,
  GraduationCap,
  House,
  HandCoins,
  ListChecks,
  Timer,
  ShoppingCart,
  Pill,
  Printer,
  Receipt,
  Scales,
  SidebarSimple,
  ShieldCheck,
  SlidersHorizontal,
  Stack,
  Buildings,
  Stethoscope,
  Syringe,
  Tag,
  Truck,
  UserPlus,
  Users,
  Vault,
  Warehouse,
  BookOpen,
  ChartLine,
  Wallet,
  UploadSimple,
  type Icon,
} from '@phosphor-icons/react';
import { NavLink, useLocation } from 'react-router-dom';
import { prefetchRoute, queueIdlePrefetch } from '../routing/route-prefetch';
import { useAuthStore } from '../../features/auth/auth.store';
import { useBranchSpecialties } from '../../features/branch/specialty-capabilities';
import { useHasAnyPermission, useDataScope, useHasPermission, useHasPermissionAtLeast } from '../../features/auth/usePermission';
import { useVisibleReports } from '../../features/report/useVisibleReports';
import {
  ADMIN_ANY_PERMISSIONS,
  CLINICAL_CATALOG_PILL_PERMISSIONS,
  SYSTEM_CONFIG_PERMISSIONS,
  ADMIN_ORG_PERMISSIONS,
  DRUG_MANAGE_PERMISSIONS,
  PARACLINICAL_CATALOG_PERMISSIONS,
  PRICE_LIST_ADMIN_PERMISSIONS,
} from '../../features/auth/admin-permissions';
import { DOCTOR_QUEUE_ROLES } from '../../features/auth/workflow-roles';
import { useVaccinationInteropEnabled } from '../../features/vaccination-interop/vaccination-interop.queries';
import { useLabPartnerCountsQuery } from '../../features/lab-partner/lab-partner.queries';
import { useLabPartnerActive, useModulePackEnabled } from '../../features/module-pack/module-pack.queries';
import { useAllowStaffSelfScheduleEnabledQuery, useFollowUpFeatureEnabledQuery, useSidebarAutoCollapseEnabledQuery, useStockRequestEnabledQuery } from '../../features/clinic/clinic.queries';
import { useLeaveRequestPendingCountQuery } from '../../features/leave-request/leave-request.queries';
import { useShiftSwapUnseenCountQuery } from '../../features/shift-swap/shift-swap.queries';
import { useScheduleSubmissionPendingCountQuery } from '../../features/work-shift-assignment/schedule-submission.queries';
import { useDoctorUnseenResultsQuery } from '../../features/reception/reception.queries';
import { useSupplierDebtSummariesQuery } from '../../features/supplier-debt/supplier-debt.queries';
import { useStockTransferPendingCountsQuery } from '../../features/inventory/inventory.queries';
import { useStockRequestPendingCountsQuery } from '../../features/inventory/stock-request.queries';
import { usePurchaseOrderOptionsQuery, usePurchaseOrderPendingCountsQuery } from '../../features/inventory/purchase-order.queries';
import { usePrescriptionInteropStatusQuery } from '../../features/prescription-interop/prescription-interop.queries';
import { SidebarBrand } from './SidebarBrand';
import { useAutoCollapseSidebarOnNavigate, useSidebar } from './sidebar.context';

/**
 * 7 mục con của "Quản trị" (2026-09-04) — TỪNG mục ẩn/hiện theo ĐÚNG quyền route đó cần, không
 * còn 1 khối chung theo tên vai trò cứng: trước đây thu hồi hết quyền quản trị của 1 vai trò qua
 * "Vai trò & Phân quyền" không ẩn được menu (bug thật, xem `docs/DECISIONS.md`); sau khi sửa còn
 * lỗ hổng kế tiếp — 1 khối gộp cả 6 mục theo BẤT KỲ quyền quản trị nào khiến vai trò tuỳ biến chỉ
 * được cấp 1 phần (ví dụ chỉ `audit_log.read`) vẫn thấy đủ 6 mục nhưng bấm vào 5 mục kia bị route
 * guard chặn — nay mỗi mục tự kiểm tra đúng quyền route đó cần (khớp tuyệt đối
 * `RequirePermissionRoute`/`RequireAnyPermissionRoute` ở `router.tsx`, 2 danh sách quyền dùng
 * chung đặt ở `features/auth/admin-permissions.ts`).
 */

/** Route của "Hàng đợi khám" — giữ nguyên dưới `features/reception/` (chưa có module `encounter`/
 * `examination` thật ở web), chỉ đổi vị trí hiển thị sang nhóm "Khám bệnh" trong sidebar. */
const EXAMINATION_GROUP_PATH = '/reception/doctor-queue';
const PREGNANCY_FOLLOW_UP_PATH = '/pregnancy-follow-ups';
const GYN_FOLLOW_UP_PATH = '/gyn-follow-ups';
const MATERNITY_PACK_PATH = '/maternity-packs';
const ANTENATAL_REGISTER_PATH = '/antenatal-register';
/** Nhóm "Sản phụ khoa" (#369). */
const OBSTETRIC_GROUP_PATHS = [PREGNANCY_FOLLOW_UP_PATH, GYN_FOLLOW_UP_PATH, ANTENATAL_REGISTER_PATH, MATERNITY_PACK_PATH];
/** Nhóm "Liên thông" (#353, thay chỗ cũ trong "Quản trị"): mỗi mục chỉ hiện khi loại liên thông đó đang bật và người dùng có quyền của route; không mục nào hiện thì ẩn cả nhóm. */
const INTEROP_SUBMISSIONS_PATH = '/prescription-interop/submissions';
const VACCINATION_SUBMISSIONS_PATH = '/vaccination-interop/submissions';
/** Nhóm "Cận lâm sàng" (#215): 2 mục con Xét nghiệm / CĐHA & Thăm dò chức năng, mục nào hiện tuỳ quyền `lab_result.read` / `imaging_result.read`. */
const PARACLINICAL_GROUP_PATH = '/paraclinical';
/** Nhóm "Tiêm chủng" (#341 lát 3b mục 5a) ngay sau "Cận lâm sàng": chỉ hiện khi gói "Tiêm chủng" BẬT và có quyền `vaccination.administer` ("Hàng đợi tiêm", lát 4b) hoặc `vaccine_pack.sell` ("Bán gói tiêm"). */
const VACCINATION_GROUP_PATH = '/vaccination';
/** Đường dẫn thuộc nhóm "Tiếp nhận và Đặt lịch" — dùng để tự mở nhóm khi route đang active nằm trong
 * đó. Loại trừ `EXAMINATION_GROUP_PATH` vì cùng tiền tố `/reception` nhưng nay thuộc nhóm khác.
 * KHÔNG còn `/patients` (2026-09-08) — "Danh sách bệnh nhân" đã chuyển sang nhóm "Hồ sơ Bệnh nhân"
 * riêng, xem `PATIENT_RECORDS_GROUP_PATHS`. */
const RECEPTION_GROUP_PATHS = ['/appointments', '/reception', '/follow-ups'];
/** Đường dẫn thuộc nhóm "Hồ sơ Bệnh nhân" (tách khỏi "Tiếp nhận và Đặt lịch", 2026-09-08, chủ dự án
 * yêu cầu trực tiếp — đặt ngay dưới "Khám bệnh") — hiện chỉ có "Danh sách bệnh nhân", cùng khuôn
 * "Thu ngân" (1 mục con thật vẫn dựng dạng nhóm cha/con để mở rộng thêm mục sau này không phải đổi
 * lại cấu trúc). Gate bằng ĐÚNG quyền route `/patients*` cần (`patient.read`) — không đổi permission
 * nào, chỉ đổi vị trí hiển thị trong sidebar. */
const PATIENT_RECORDS_GROUP_PATHS = ['/patients'];
/** Đường dẫn thuộc nhóm "Thu ngân" — hiện chỉ có "Danh sách cần thu" (`/billing`), tách nhóm cha/con
 * cùng khuôn "Khám bệnh" để sau này thêm mục con (vd tổng kết ca) không phải đổi lại cấu trúc. */
const BILLING_GROUP_PATHS = ['/billing'];
/** Đường dẫn thuộc nhóm "Sổ quỹ & Thu chi" (Sổ quỹ & Thu chi GĐ1, ngoài kế hoạch, 2026-09-05). */
const CASH_BOOK_GROUP_PATHS = ['/cash-book'];
/** Đường dẫn thuộc nhóm "Báo cáo" (docs/DECISIONS.md #287): Trung tâm báo cáo và các trang báo cáo mới. Báo cáo cũ giữ nguyên chỗ cũ (Sổ quỹ, Kho, Quản trị). */
const REPORT_GROUP_PATHS = ['/reports'];
/** Đường dẫn thuộc nhóm "Lịch làm việc" (Giai đoạn 2 #101). */
const WORK_SCHEDULE_GROUP_PATHS = ['/work-schedule'];
/** Đường dẫn thuộc nhóm "Quản lý kho" (Kho Thuốc & Vật tư y tế GĐ1, docs/DECISIONS.md #146) — tách
 * "Danh mục Thuốc và Vật Tư" khỏi "Quản trị" theo yêu cầu chủ dự án, đặt ngay dưới "Sổ quỹ & Thu
 * chi". Route GIỮ NGUYÊN `/admin/catalog-pharmacy` (không đổi permission/route, chỉ đổi vị trí
 * hiển thị trong sidebar — cùng cách đã làm với "Hồ sơ Bệnh nhân"/`PATIENT_RECORDS_GROUP_PATHS`). */
// "/inventory/transfers"/"/inventory/reports" thêm ở đây (23/09/2026, GĐ4 3 phần cuối #170) — tiện
// vá luôn 1 lỗ hổng có sẵn: "/inventory/transfers" (Điều chuyển kho, #173) trước đó CHƯA từng được
// thêm vào danh sách này, khiến nhóm "Quản lý kho" không tự mở khi đang đứng ở trang đó.
const WAREHOUSE_GROUP_PATHS = [
  '/admin/catalog-pharmacy',
  '/inventory/receipts',
  '/inventory/balances',
  '/inventory/dispense',
  '/inventory/issues',
  '/inventory/controlled-returns',
  '/inventory/counts',
  '/inventory/transfers',
  '/inventory/requests',
  '/inventory/purchase-orders',
  '/inventory/reports',
];
/** Đường dẫn thuộc nhóm "Quản lý nhà cung cấp" — tách "Nhà cung cấp" khỏi pill con của "Danh mục
 * Thuốc và Vật Tư" thành trang/nhóm menu riêng (route mới `/suppliers`, cùng quyền `drug.create`/
 * `drug.update`, tách từ `drug.manage` gộp cũ #156). */
const SUPPLIER_GROUP_PATHS = ['/suppliers'];
/** Đường dẫn thuộc nhóm "Quản trị" — có 2 mục con thật (Danh mục dùng chung, Cấu hình hệ thống) và
 * 4 mục "Sắp ra mắt" đặt chỗ theo yêu cầu chủ dự án (docs/DECISIONS.md #046, ComingSoonPage — vẫn
 * KHÔNG viết logic/schema nghiệp vụ, không mở rộng phạm vi v1). Thêm ADM-01/03 vào đây khi có UI
 * thật. Danh sách CHÍNH XÁC (không phải tiền tố `/admin`) — `/admin/catalog-pharmacy` đã tách sang
 * "Quản lý kho" ở trên, và so khớp tiền tố đơn giản sẽ khớp nhầm (`/admin/catalog-pharmacy` bắt
 * đầu bằng `/admin/catalog`). */
const ADMIN_GROUP_PATHS = [
  '/admin/catalog',
  '/admin/catalog-organization',
  '/admin/catalog-clinical',
  '/admin/catalog-paraclinical',
  // "Danh mục kho" — chuyển từ nhóm "Quản lý kho" xuống đây theo yêu cầu chủ dự án (16/09/2026,
  // docs/DECISIONS.md #157), route/quyền giữ nguyên (`/admin/catalog-pharmacy` KHÔNG chuyển).
  '/admin/catalog-warehouse',
  '/admin/prescription-templates',
  // "Quản lý mẫu in" (docs/DECISIONS.md #211).
  '/admin/print-templates',
  '/admin/system-config',
  '/admin/activity-log',
];

interface NavItemProps {
  to: string;
  label: string;
  icon: Icon;
  end?: boolean;
  collapsed: boolean;
  indent?: boolean;
  /** Số phiếu/việc đang chờ xử lý — pill nhỏ cuối dòng (đúng khuôn "Công nợ nhà cung cấp" #180/#182).
   * Chỉ hiện khi > 0 VÀ sidebar chưa thu gọn (tránh chật khi `collapsed`). */
  badge?: number;
  /** Màu pill `badge` — mặc định hổ phách (việc chờ xử lý); `emerald` cho tin tốt cần bác sĩ xem (kết quả cận lâm sàng mới, #221). */
  badgeTone?: 'amber' | 'emerald';
}

function NavItem({ to, label, icon: IconComponent, end, collapsed, indent, badge, badgeTone = 'amber' }: NavItemProps) {
  // Tải trước chunk của trang: lúc rảnh (xếp hàng khi mục này hiện ra) và NGAY khi rê chuột/focus/chạm (docs/DECISIONS.md #304).
  useEffect(() => {
    queueIdlePrefetch(to);
  }, [to]);
  const warm = () => prefetchRoute(to);
  return (
    <li>
      <NavLink
        to={to}
        end={end}
        onMouseEnter={warm}
        onFocus={warm}
        onTouchStart={warm}
        title={collapsed ? label : undefined}
        className={({ isActive }) =>
          `flex items-center gap-3 rounded-md py-2 font-medium transition-colors ${
            collapsed ? 'justify-center px-2 text-base' : indent ? 'px-2.5 text-[14.5px]' : 'px-3 text-base'
          } ${isActive ? 'bg-blue-600 text-white' : 'text-slate-100 hover:bg-slate-800/60 hover:text-white'}`
      }
      >
        {({ isActive }) => (
          <>
            <IconComponent size={collapsed ? 20 : 18} weight={isActive ? 'fill' : 'regular'} aria-hidden="true" className="flex-shrink-0" />
            {!collapsed && <span className="truncate">{label}</span>}
            {!collapsed && Boolean(badge) && (
              <span className={`ml-auto inline-flex h-5 min-w-5 flex-shrink-0 items-center justify-center rounded-full px-1.5 text-xs font-semibold leading-none tabular-nums text-white ${badgeTone === 'emerald' ? 'bg-emerald-500' : 'bg-amber-500'}`}>{badge}</span>
            )}
          </>
        )}
      </NavLink>
    </li>
  );
}

/**
 * Sidebar cố định trái, tự quản lý container (`<aside>`) + trạng thái thu gọn — theo App Shell v2
 * (.claude/docs/ui-guidelines.md mục 8.1, docs/DECISIONS.md #027). Ba vùng: logo → menu (nhóm
 * cha/con, chỉ hiện mục đã có backend thật) → nút thu gọn. Trạng thái thu gọn không lưu giữa các
 * phiên ở v1 (chưa có yêu cầu cụ thể).
 *
 * "Tự động thu gọn menu khi chuyển trang" (2026-09-07) — `useAutoCollapseSidebarOnNavigate()` ép
 * thu gọn mỗi lần đổi route khi tenant bật `sidebarAutoCollapseEnabled` ("Cấu hình chung", pill
 * "Cấu hình phòng khám"). Độc lập với `useAutoCollapseSidebar()` (chỉ màn hình khám gọi, luôn ép
 * thu gọn CỐ ĐỊNH bất kể cờ này) — xem comment ở `sidebar.context.tsx`.
 */
export function Sidebar() {
  const user = useAuthStore((s) => s.user);
  const location = useLocation();
  const { collapsed, setCollapsed } = useSidebar();
  const sidebarAutoCollapseQuery = useSidebarAutoCollapseEnabledQuery();
  useAutoCollapseSidebarOnNavigate(sidebarAutoCollapseQuery.data?.enabled ?? false);
  const [receptionGroupOpen, setReceptionGroupOpen] = useState(
    RECEPTION_GROUP_PATHS.some((path) => location.pathname.startsWith(path)) &&
      !location.pathname.startsWith(EXAMINATION_GROUP_PATH),
  );
  const [examinationGroupOpen, setExaminationGroupOpen] = useState(
    location.pathname.startsWith(EXAMINATION_GROUP_PATH),
  );
  const [obstetricGroupOpen, setObstetricGroupOpen] = useState(OBSTETRIC_GROUP_PATHS.some((path) => location.pathname.startsWith(path)));
  const [paraclinicalGroupOpen, setParaclinicalGroupOpen] = useState(location.pathname.startsWith(PARACLINICAL_GROUP_PATH));
  const [vaccinationGroupOpen, setVaccinationGroupOpen] = useState(location.pathname.startsWith(`${VACCINATION_GROUP_PATH}/`));
  const [patientRecordsGroupOpen, setPatientRecordsGroupOpen] = useState(
    PATIENT_RECORDS_GROUP_PATHS.some((path) => location.pathname.startsWith(path)),
  );
  const [adminGroupOpen, setAdminGroupOpen] = useState(
    // So khớp CHÍNH XÁC (không phải tiền tố) — xem comment ở khai báo ADMIN_GROUP_PATHS.
    ADMIN_GROUP_PATHS.includes(location.pathname),
  );
  const [billingGroupOpen, setBillingGroupOpen] = useState(
    BILLING_GROUP_PATHS.some((path) => location.pathname.startsWith(path)),
  );
  const [cashBookGroupOpen, setCashBookGroupOpen] = useState(
    CASH_BOOK_GROUP_PATHS.some((path) => location.pathname.startsWith(path)),
  );
  const [reportGroupOpen, setReportGroupOpen] = useState(REPORT_GROUP_PATHS.some((path) => location.pathname.startsWith(path)));
  const [warehouseGroupOpen, setWarehouseGroupOpen] = useState(
    WAREHOUSE_GROUP_PATHS.some((path) => location.pathname.startsWith(path)),
  );
  const [supplierGroupOpen, setSupplierGroupOpen] = useState(
    SUPPLIER_GROUP_PATHS.some((path) => location.pathname.startsWith(path)),
  );
  const [interopGroupOpen, setInteropGroupOpen] = useState([INTEROP_SUBMISSIONS_PATH, VACCINATION_SUBMISSIONS_PATH].includes(location.pathname));
  const [workScheduleGroupOpen, setWorkScheduleGroupOpen] = useState(
    WORK_SCHEDULE_GROUP_PATHS.some((path) => location.pathname.startsWith(path)),
  );

  const isAdmin = useHasAnyPermission(ADMIN_ANY_PERMISSIONS);
  const canSeeCatalog = useHasPermission('reference_catalog', 'manage');
  const canSeeCatalogOrganization = useHasAnyPermission(ADMIN_ORG_PERMISSIONS);
  // ICD-10 tái dùng patient.read ở backend (không có permission "manage" riêng, xem
  // .claude/docs/multi-tenancy.md) — sẽ lộ menu này cho cả bác sĩ/điều dưỡng/lễ tân nếu tra thẳng
  // patient.read (họ đều có), sai tinh thần "chỉ Quản trị" của cả nhóm — theo BẤT KỲ quyền quản
  // trị nào thay vì permission route thật sự dùng, xem comment ADMIN_ANY_PERMISSIONS phía trên.
  // Cùng điều kiện route: thuộc nhóm Quản trị VÀ có quyền dùng ít nhất một pill (`system_admin` thì không có pill nào).
  const canSeeCatalogClinicalPills = useHasAnyPermission(CLINICAL_CATALOG_PILL_PERMISSIONS);
  const canSeeCatalogClinical = isAdmin && canSeeCatalogClinicalPills;
  // "Danh mục Cận lâm sàng" (#212) — gate theo ĐÚNG quyền của route guard (`PARACLINICAL_CATALOG_PERMISSIONS`).
  const canSeeCatalogParaclinical = useHasAnyPermission(PARACLINICAL_CATALOG_PERMISSIONS);
  const canSeeCatalogPharmacy = useHasAnyPermission(DRUG_MANAGE_PERMISSIONS);
  // Danh sách nhà cung cấp/đối tác (#291): quyền riêng `supplier.read`, không còn dùng chung quyền kho thuốc.
  const canSeeSupplierList = useHasPermission('supplier', 'read');
  // "Bảng giá" (#212 GĐ2) — gate theo ĐÚNG quyền của route guard (`PRICE_LIST_ADMIN_PERMISSIONS`); `price_list.read` một mình không đủ.
  const canSeePriceLists = useHasAnyPermission(PRICE_LIST_ADMIN_PERMISSIONS);
  // "Cận lâm sàng" (GĐ4, tách 2 menu #215) — mỗi mục con gate theo ĐÚNG quyền của route của nó; không có quyền nhóm nào thì cả nhóm ẩn.
  // Gói chức năng (#378): chưa bật gói nào thì ẩn mục của gói đó; "Tra cứu kết quả" còn khi có ít nhất một gói.
  const hasLabRead = useHasPermission('lab_result', 'read');
  const hasImagingRead = useHasPermission('imaging_result', 'read');
  const labPackEnabled = useModulePackEnabled('lab').enabled;
  const imagingPackEnabled = useModulePackEnabled('imaging').enabled;
  const canSeeLabQueue = labPackEnabled && hasLabRead;
  const canSeeImagingQueue = imagingPackEnabled && hasImagingRead;
  // "Phiếu chỉ định" (#232) — gate theo `clinical_order.read` (kỹ thuật viên không có, họ dùng hàng đợi); "Tra cứu kết quả" — có quyền xem kết quả của ít nhất một nhóm.
  const canSeeClinicalOrderBook = useHasPermission('clinical_order', 'read');
  const canSeeResultLookup = (labPackEnabled || imagingPackEnabled) && (hasLabRead || hasImagingRead);
  // "Gửi mẫu đối tác" (#291) — cần gói Xét nghiệm, công tắc "Dùng đối tác xét nghiệm" VÀ quyền `lab_partner.read`; người chỉ có quyền này vẫn thấy nhóm "Cận lâm sàng".
  const labPartnerEnabled = useLabPartnerActive();
  const hasLabPartnerRead = useHasPermission('lab_partner', 'read');
  const canSeeLabPartner = labPartnerEnabled && hasLabPartnerRead;
  // Chấm số "chờ duyệt" cho bác sĩ: chỉ người có quyền duyệt kết quả xét nghiệm mới thấy (người khác không duyệt được nên số vô nghĩa).
  const hasLabApprove = useHasPermission('lab_result', 'approve');
  const labPartnerCounts = useLabPartnerCountsQuery(canSeeLabPartner && hasLabApprove);
  const labPartnerAwaitingApproval = hasLabApprove ? (labPartnerCounts.data?.counts.awaitingApproval ?? 0) : 0;
  const canSeeParaclinical = canSeeResultLookup || canSeeClinicalOrderBook || canSeeLabPartner;
  // "Tiêm chủng" (#341 mục 5a) — gói "Tiêm chủng" bật VÀ quyền `vaccine_pack.sell` (đúng điều kiện route `/vaccination/packs`).
  const vaccinationPackEnabled = useModulePackEnabled('vaccination').enabled;
  const canSellVaccinePack = useHasPermission('vaccine_pack', 'sell');
  // "Hàng đợi tiêm" (#341 lát 4b) — quyền `vaccination.administer`.
  const canAdministerVaccine = useHasPermission('vaccination', 'administer');
  const canSeeVaccineQueue = vaccinationPackEnabled && canAdministerVaccine;
  const canSeeVaccinePackSale = vaccinationPackEnabled && canSellVaccinePack;
  // "Kế hoạch vắc-xin" (#345) — quyền `vaccine_plan.read`.
  const canReadVaccinePlan = useHasPermission('vaccine_plan', 'read');
  const canSeeVaccinePlan = vaccinationPackEnabled && canReadVaccinePlan;
  const canSeeVaccination = canSeeVaccineQueue || canSeeVaccinePackSale || canSeeVaccinePlan;
  // "Công nợ nhà cung cấp" Phần B (docs/DECISIONS.md #180/#182) — 2 mục "Công nợ nhà cung cấp"/
  // "Phiếu thanh toán NCC" trong nhóm "Quản lý nhà cung cấp", gate RIÊNG khỏi `canSeeCatalogPharmacy`
  // (mặc định CHỈ clinic_admin có `supplier_debt.read`, khác `drug.create`/`drug.update`).
  const canSeeSupplierDebt = useHasPermission('supplier_debt', 'read');
  // Badge số phiếu chờ duyệt cạnh "Công nợ nhà cung cấp" — chỉ tải khi có quyền xem (tránh 403 vô ích).
  // Gộp cả NCC có phiếu chi chờ duyệt (Phần B) LẪN có Phiếu điều chỉnh/Đề nghị huỷ chờ duyệt (Phần D,
  // `pendingAdjustmentCount` — đã có sẵn trong response `listSummaries()`, không cần query mới).
  const supplierDebtSummariesQuery = useSupplierDebtSummariesQuery(false, canSeeSupplierDebt);
  const supplierDebtPendingCount =
    supplierDebtSummariesQuery.data?.items.filter((s) => s.pendingApprovalAmount > 0 || s.pendingAdjustmentCount > 0).length ?? 0;
  // Kho Thuốc GĐ2 — "Phiếu nhập kho"/"Tồn kho" (docs/DECISIONS.md #146), gate riêng khỏi
  // `canSeeCatalogPharmacy` (danh mục thuốc) — điều dưỡng/bác sĩ có `stock_receipt.read` (xem tồn)
  // nhưng KHÔNG có `drug.create`/`drug.update`.
  const canSeeInventory = useHasPermission('stock_receipt', 'read');
  // Kho Thuốc GĐ3 — "Phát thuốc" (docs/DECISIONS.md #163), gate riêng theo `stock_issue.read`
  // (lễ tân có quyền này để biết đã phát gì, dù không tự phát thuốc được — `.create` riêng).
  const canSeeDispenseQueue = useHasPermission('stock_issue', 'read');
  const canSeeControlledReturn = useHasPermission('controlled_drug_return', 'read');
  // Kho Thuốc GĐ4, phần "Kiểm kê" (docs/DECISIONS.md #170), gate riêng theo `stock_count.read`.
  const canSeeStockCount = useHasPermission('stock_count', 'read');
  // Kho Thuốc GĐ4, phần "Điều chuyển kho" (docs/DECISIONS.md #170), gate riêng theo `stock_transfer.read`.
  const canSeeStockTransfer = useHasPermission('stock_transfer', 'read');
  // "Yêu cầu cấp hàng" (docs/DECISIONS.md #298) — cần BẬT công tắc "Dùng yêu cầu cấp hàng" VÀ quyền `stock_request.read`.
  const stockRequestEnabled = useStockRequestEnabledQuery().data?.enabled === true;
  const hasStockRequestRead = useHasPermission('stock_request', 'read');
  const canSeeStockRequest = stockRequestEnabled && hasStockRequestRead;
  const stockRequestPendingCounts = useStockRequestPendingCountsQuery(canSeeStockRequest);
  const stockRequestPendingCount = stockRequestPendingCounts.data?.actionable ?? 0;
  // "Đơn đặt hàng NCC" (docs/DECISIONS.md #298 giai đoạn 2) — cần quyền `purchase_order.read` VÀ chi nhánh đang làm được đặt hàng (chi nhánh phụ không thấy khi tắt "đặt hàng NCC riêng").
  const hasPurchaseOrderRead = useHasPermission('purchase_order', 'read');
  const purchaseOrderOptions = usePurchaseOrderOptionsQuery(hasPurchaseOrderRead);
  const canSeePurchaseOrder = hasPurchaseOrderRead && purchaseOrderOptions.data?.canOrderHere === true;
  const purchaseOrderPendingCount = usePurchaseOrderPendingCountsQuery(canSeePurchaseOrder && purchaseOrderOptions.data !== undefined).data?.toApprove ?? 0;
  // Kho Thuốc GĐ4, "Báo cáo Nhập-Xuất-Tồn" (docs/DECISIONS.md #170) — quyền RIÊNG `stock_receipt.report`
  // (chỉ `clinic_admin` mặc định), KHÁC `canSeeInventory` (`stock_receipt.read`, mọi vai trò kho).
  const canSeeStockLedgerReport = useHasPermission('stock_receipt', 'report');
  // Đợt 2 chi nhánh (docs/DECISIONS.md #233): chấm số cạnh "Điều chuyển kho" = phiếu đang đến chờ chi nhánh này nhận + phiếu chờ chi nhánh này (bên gửi) xử lý.
  const transferPendingCounts = useStockTransferPendingCountsQuery(canSeeStockTransfer);
  const transferPendingCount = (transferPendingCounts.data?.incoming ?? 0) + (transferPendingCounts.data?.toResolve ?? 0);
  // "Mẫu in" gác bằng `clinic_config.update`; "Cấu hình hệ thống" còn mở cho `system_backup.read` (pill "Sao lưu dữ liệu", #217).
  const canSeePrintTemplates = useHasPermission('clinic_config', 'update');
  const canSeeSystemConfig = useHasAnyPermission(SYSTEM_CONFIG_PERMISSIONS);
  const canSeeActivityLog = useHasPermission('audit_log', 'read');
  // "Đơn thuốc mẫu" (docs/DECISIONS.md #196) — `.read` mở cho mọi vai trò lâm sàng, đúng khuôn popup
  // chọn mẫu lúc kê đơn; nút Thêm/Sửa/Ẩn tự ẩn trong `PrescriptionTemplatePane.tsx` nếu thiếu `.manage`.
  const canSeePrescriptionTemplates = useHasPermission('prescription_template', 'read');
  const canSeePatients = useHasPermission('patient', 'read');
  const canSeeAppointments = useHasPermission('appointment', 'read');
  const canSeeReception = useHasPermission('encounter', 'read');
  // "Hẹn tái khám" (#285) — gate theo ĐÚNG quyền của route (`follow_up.read`); bác sĩ có quyền này ở phạm vi cá nhân.
  // + công tắc "Dùng Hẹn tái khám" (chưa tải xong thì ẩn, tránh nháy mục menu của phòng khám đã tắt).
  const followUpFeatureEnabled = useFollowUpFeatureEnabledQuery().data?.enabled ?? false;
  const canSeeFollowUps = useHasPermission('follow_up', 'read') && followUpFeatureEnabled;
  // Mỗi mục menu phải khớp ĐÚNG quyền của route guard tương ứng (`router.tsx`) — không mượn quyền của mục
  // cùng nhóm (docs/DECISIONS.md #207: quét 80 quyền phát hiện vai trò tuỳ biến thấy mục menu mà bấm vào bị chặn).
  const canCreateReception = useHasPermission('encounter', 'create');
  // Danh sách phiếu chốt ca chỉ cho quản lý/kế toán (phạm vi từ khoa trở lên) — phạm vi cá nhân (thu ngân) có quyền nhưng máy chủ từ chối danh sách, khớp route guard.
  const canSeeCashierShifts = useHasPermissionAtLeast('cashier_shift', 'read', 'department');
  // "Hàng đợi khám" — quyết định workflow (không phải quyền), giữ theo tên vai trò, xem DOCTOR_QUEUE_ROLES.
  const canSeeDoctorQueue = user?.roles.some((role) => DOCTOR_QUEUE_ROLES.includes(role)) ?? false;
  // "Theo dõi thai kỳ" (#362): chỉ hiện khi chi nhánh đang làm việc có loại Sản phụ khoa.
  const hasObstetric = useBranchSpecialties().includes('obstetric');
  const canSeePregnancyFollowUp = useHasPermission('pregnancy_follow_up', 'read') && hasObstetric;
  const canSeeGynFollowUp = useHasPermission('gyn_follow_up', 'read') && hasObstetric;
  const canSeeMaternityPack = useHasPermission('maternity_pack', 'read') && hasObstetric;
  const canSeeAntenatalRegister = useHasPermission('antenatal_register', 'read') && hasObstetric;
  const canSeeObstetricGroup = canSeePregnancyFollowUp || canSeeGynFollowUp || canSeeAntenatalRegister || canSeeMaternityPack;
  // Chấm số bệnh nhân có kết quả cận lâm sàng mới chưa xem ở "Hàng đợi khám" (#221).
  const doctorUnseenResultsQuery = useDoctorUnseenResultsQuery(canSeeDoctorQueue);
  const doctorUnseenResultCount = doctorUnseenResultsQuery.data?.patientCount ?? 0;
  // Nhóm "Liên thông", mục "Đơn thuốc": đúng quyền của route (`encounter.read_clinical`) VÀ công tắc tổng bật — tắt thì ẩn hẳn mục này.
  const interopStatusQuery = usePrescriptionInteropStatusQuery();
  const canSeeInteropSubmissions = useHasPermission('encounter', 'read_clinical') && interopStatusQuery.data?.enabled === true;
  const vaccinationInteropEnabled = useVaccinationInteropEnabled();
  const canSeeVaccinationSubmissions = useHasPermission('vaccination', 'record') && vaccinationInteropEnabled;
  const canSeeBilling = useHasPermission('invoice', 'read');
  const canSeeCashBook = useHasPermission('cash_voucher', 'read');
  // Nhóm "Báo cáo" (#287): Trung tâm báo cáo hiện khi có ít nhất một báo cáo trong danh mục mà người dùng xem được; "Báo cáo ngày" theo quyền riêng.
  const canSeeReportCenter = useVisibleReports().length > 0;
  const canSeeDailyReport = useHasPermission('daily_report', 'read');
  const canSeeOperationsReport = useHasPermission('operations_report', 'read');
  const canSeeRevenueReport = useHasPermission('revenue_report', 'read');
  const canSeeDoctorReport = useHasPermission('doctor_report', 'read');
  const canSeePatientReport = useHasPermission('patient_report', 'read');
  const canSeeClinicalReport = useHasPermission('clinical_report', 'read');
  const canSeeVaccinationReport = useHasPermission('vaccination_report', 'read') && vaccinationPackEnabled;
  const canSeeObgynReport = useHasPermission('obgyn_report', 'read') && hasObstetric;
  const canSeeQualityReport = useHasPermission('quality_report', 'read');
  const canSeePharmacyReport = useHasPermission('pharmacy_report', 'read');
  const canSeeServiceConsumptionReport = useHasPermission('service_consumption', 'report');
  const canSeeSystemReport = useHasPermission('company_report', 'read');
  // "Báo cáo dòng tiền" (Sổ quỹ & Thu chi GĐ2) — báo cáo quản trị tổng hợp toàn phòng khám, CHỈ
  // clinic_admin (`cash_voucher.report`), khác "Phiếu thu/chi"/"Sổ quỹ" (receptionist cũng thấy).
  const canSeeCashFlowReport = useHasPermission('cash_voucher', 'report');
  // "Ví tạm ứng" tổng hợp toàn phòng khám — chỉ ai tất toán được (clinic_admin) mới cần xem trang này.
  const canSeeWallets = useHasPermission('patient_wallet', 'settle');
  // Route "Lịch làm việc của tôi"/"nhân viên" đều guard theo `.read` (không phải `.create`) — menu theo đúng quyền đó.
  const canSeeWorkSchedule = useHasPermission('work_shift_assignment', 'read');
  // "Lịch làm việc nhân viên" — chỉ actor có scope GLOBAL (quản lý toàn phòng khám) mới thấy mục
  // này, khác canSeeWorkSchedule (personal cũng đủ để thấy "Lịch làm việc của tôi").
  const canSeeStaffSchedule = useDataScope('work_shift_assignment', 'read') === 'global';
  // Chấm số đơn xin nghỉ chờ duyệt (#224) — chỉ người có quyền duyệt, đúng khuôn `supplierDebtPendingCount`.
  const canApproveLeave = useHasPermission('leave_request', 'approve');
  const leavePendingCount = useLeaveRequestPendingCountQuery(canApproveLeave && canSeeStaffSchedule).data?.count ?? 0;
  // Đăng ký ca chờ duyệt + đổi ca mới chưa xem (#225) — cộng chung 1 chấm số với đơn nghỉ chờ duyệt.
  // Công tắc tự đăng ký TẮT → không có bước duyệt đăng ký → không đếm vào chấm số (#225).
  const sidebarSelfScheduleEnabled = useAllowStaffSelfScheduleEnabledQuery().data?.enabled ?? true;
  const canApproveSubmission = useHasPermission('work_shift_assignment', 'approve') && sidebarSelfScheduleEnabled;
  const submissionPendingCount = useScheduleSubmissionPendingCountQuery(canApproveSubmission && canSeeStaffSchedule).data?.count ?? 0;
  const canReadSwapHistory = useDataScope('shift_swap', 'read') === 'global';
  const swapUnseenCount = useShiftSwapUnseenCountQuery(canReadSwapHistory && canSeeStaffSchedule).data?.count ?? 0;
  const staffScheduleBadge = leavePendingCount + submissionPendingCount + swapUnseenCount;
  const receptionGroupExpanded = receptionGroupOpen && !collapsed;
  const examinationGroupExpanded = examinationGroupOpen && !collapsed;
  const obstetricGroupExpanded = obstetricGroupOpen && !collapsed;
  const paraclinicalGroupExpanded = paraclinicalGroupOpen && !collapsed;
  const vaccinationGroupExpanded = vaccinationGroupOpen && !collapsed;
  const patientRecordsGroupExpanded = patientRecordsGroupOpen && !collapsed;
  const interopGroupExpanded = interopGroupOpen && !collapsed;
  const adminGroupExpanded = adminGroupOpen && !collapsed;
  const billingGroupExpanded = billingGroupOpen && !collapsed;
  const cashBookGroupExpanded = cashBookGroupOpen && !collapsed;
  const reportGroupExpanded = reportGroupOpen && !collapsed;
  const warehouseGroupExpanded = warehouseGroupOpen && !collapsed;
  const supplierGroupExpanded = supplierGroupOpen && !collapsed;
  const workScheduleGroupExpanded = workScheduleGroupOpen && !collapsed;

  return (
    <aside
      className={`flex h-full flex-shrink-0 flex-col bg-slate-900 text-white transition-[width] duration-150 ${
        collapsed ? 'w-16' : 'w-60'
      }`}
    >
      <div className="h-14 flex-shrink-0 border-b border-slate-800">
        <SidebarBrand collapsed={collapsed} />
      </div>

      <nav className="scroll-hover flex-1 overflow-y-auto p-2.5" aria-label="Điều hướng chính">
        <ul className="flex flex-col gap-0.5">
          <NavItem to="/" label="Tổng quan" icon={House} end collapsed={collapsed} />

          {(canSeeAppointments || canSeeReception || canSeeFollowUps) && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Tiếp nhận và Đặt lịch' : undefined}
                onClick={() => {
                  if (collapsed) {
                    // Thu gọn thì bấm icon phải mở lại sidebar (không chỉ toggle accordion ẩn) —
                    // nếu không, icon nhóm menu trông như bấm được nhưng không có phản hồi gì.
                    setCollapsed(false);
                    setReceptionGroupOpen(true);
                  } else {
                    setReceptionGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={receptionGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <CalendarBlank size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Tiếp nhận và Đặt lịch</span>
                    <CaretRight
                      size={13}
                      weight="bold"
                      aria-hidden="true"
                      className={`ml-auto flex-shrink-0 transition-transform ${receptionGroupExpanded ? 'rotate-90' : ''}`}
                    />
                  </>
                )}
              </button>
              {receptionGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  {canSeeAppointments && <NavItem to="/appointments" label="Lịch hẹn" icon={CalendarBlank} collapsed={false} indent />}
                  {canSeeFollowUps && <NavItem to="/follow-ups" label="Hẹn tái khám" icon={CalendarCheck} collapsed={false} indent />}
                  {canCreateReception && <NavItem to="/reception/new" label="Tiếp nhận bệnh nhân" icon={UserPlus} collapsed={false} indent />}
                  {canSeeReception && <NavItem to="/reception" label="Bệnh nhân trong ngày" icon={ClipboardText} end collapsed={false} indent />}
                </ul>
              )}
            </li>
          )}

          {canSeeDoctorQueue && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Khám bệnh' : undefined}
                onClick={() => {
                  if (collapsed) {
                    // Cùng quy tắc bắt buộc ở nhóm "Tiếp nhận và Đặt lịch" (.claude/docs/
                    // ui-guidelines.md mục 8.1/8.3): bấm icon lúc thu gọn phải mở lại sidebar.
                    setCollapsed(false);
                    setExaminationGroupOpen(true);
                  } else {
                    setExaminationGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={examinationGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <Stethoscope size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Khám bệnh</span>
                    <CaretRight
                      size={13}
                      weight="bold"
                      aria-hidden="true"
                      className={`ml-auto flex-shrink-0 transition-transform ${examinationGroupExpanded ? 'rotate-90' : ''}`}
                    />
                  </>
                )}
              </button>
              {examinationGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  <NavItem to={EXAMINATION_GROUP_PATH} label="Hàng đợi khám" icon={ListChecks} collapsed={false} indent badge={doctorUnseenResultCount} badgeTone="emerald" />
                </ul>
              )}
            </li>
          )}

          {/* "Cận lâm sàng" (GĐ4, #212; tách 2 menu #215) — nhóm xổ xuống ngay dưới "Khám bệnh": "Xét nghiệm" và "CĐHA & Thăm dò chức năng", mục nào hiện tuỳ quyền. */}
          {canSeeParaclinical && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Cận lâm sàng' : undefined}
                onClick={() => {
                  if (collapsed) {
                    // Cùng quy tắc bắt buộc ở các nhóm khác (ui-guidelines.md mục 8.1/8.3): bấm icon lúc thu gọn phải mở lại sidebar.
                    setCollapsed(false);
                    setParaclinicalGroupOpen(true);
                  } else {
                    setParaclinicalGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={paraclinicalGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <Flask size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Cận lâm sàng</span>
                    <CaretRight
                      size={13}
                      weight="bold"
                      aria-hidden="true"
                      className={`ml-auto flex-shrink-0 transition-transform ${paraclinicalGroupExpanded ? 'rotate-90' : ''}`}
                    />
                  </>
                )}
              </button>
              {paraclinicalGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  {canSeeLabQueue && <NavItem to="/paraclinical/lab" label="Xét nghiệm" icon={Flask} collapsed={false} indent />}
                  {canSeeImagingQueue && <NavItem to="/paraclinical/imaging" label="CĐHA & Thăm dò CN" icon={Scan} collapsed={false} indent />}
                  {canSeeClinicalOrderBook && <NavItem to="/paraclinical/orders" label="Phiếu chỉ định" icon={ClipboardText} collapsed={false} indent />}
                  {canSeeResultLookup && <NavItem to="/paraclinical/results" label="Tra cứu kết quả" icon={ListMagnifyingGlass} collapsed={false} indent />}
                  {canSeeLabPartner && <NavItem to="/paraclinical/partner" label="Gửi mẫu đối tác" icon={PaperPlaneTiltIcon} collapsed={false} indent badge={labPartnerAwaitingApproval} badgeTone="emerald" />}
                </ul>
              )}
            </li>
          )}

          {/* "Sản phụ khoa" (#369): mọi trang của gói Sản phụ khoa ở một nhóm riêng; chi nhánh không bật loại này thì ẩn cả nhóm. */}
          {canSeeObstetricGroup && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Sản phụ khoa' : undefined}
                onClick={() => {
                  if (collapsed) {
                    setCollapsed(false);
                    setObstetricGroupOpen(true);
                  } else {
                    setObstetricGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={obstetricGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <GenderFemale size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Sản phụ khoa</span>
                    <CaretRight
                      size={13}
                      weight="bold"
                      aria-hidden="true"
                      className={`ml-auto flex-shrink-0 transition-transform ${obstetricGroupExpanded ? 'rotate-90' : ''}`}
                    />
                  </>
                )}
              </button>
              {obstetricGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  {canSeePregnancyFollowUp && <NavItem to={PREGNANCY_FOLLOW_UP_PATH} label="Theo dõi thai kỳ" icon={Baby} collapsed={false} indent />}
                  {canSeeGynFollowUp && <NavItem to={GYN_FOLLOW_UP_PATH} label="Theo dõi phụ khoa" icon={GenderFemale} collapsed={false} indent />}
                  {canSeeAntenatalRegister && <NavItem to={ANTENATAL_REGISTER_PATH} label="Sổ khám thai" icon={Notebook} collapsed={false} indent />}
                  {canSeeMaternityPack && <NavItem to={MATERNITY_PACK_PATH} label="Gói thai sản" icon={Package} collapsed={false} indent />}
                </ul>
              )}
            </li>
          )}

          {/* "Tiêm chủng" (#341 lát 3b mục 5a, 4b) — nhóm riêng ngay sau "Cận lâm sàng": "Hàng đợi tiêm", "Bán gói tiêm". */}
          {canSeeVaccination && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Tiêm chủng' : undefined}
                onClick={() => {
                  if (collapsed) {
                    setCollapsed(false);
                    setVaccinationGroupOpen(true);
                  } else {
                    setVaccinationGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={vaccinationGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <Syringe size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Tiêm chủng</span>
                    <CaretRight
                      size={13}
                      weight="bold"
                      aria-hidden="true"
                      className={`ml-auto flex-shrink-0 transition-transform ${vaccinationGroupExpanded ? 'rotate-90' : ''}`}
                    />
                  </>
                )}
              </button>
              {vaccinationGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  {canSeeVaccineQueue && <NavItem to="/vaccination/queue" label="Hàng đợi tiêm" icon={ListChecks} collapsed={false} indent />}
                  {canSeeVaccinePackSale && <NavItem to="/vaccination/packs" label="Bán gói tiêm" icon={ShoppingCart} collapsed={false} indent />}
                  {canSeeVaccineQueue && <NavItem to="/vaccination/watch" label="Theo dõi sau tiêm" icon={Timer} collapsed={false} indent />}
                  {canSeeVaccinePlan && <NavItem to="/vaccination/plan" label="Kế hoạch vắc-xin" icon={ClipboardText} collapsed={false} indent />}
                </ul>
              )}
            </li>
          )}

          {/* "Hồ sơ Bệnh nhân" (2026-09-08, chủ dự án yêu cầu trực tiếp) — tách khỏi "Tiếp nhận và
              Đặt lịch", đặt ngay dưới "Khám bệnh". Gate bằng ĐÚNG quyền route `/patients*` cần
              (`canSeePatients`) — không đổi permission nào, chỉ đổi vị trí hiển thị trong sidebar. */}
          {canSeePatients && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Hồ sơ Bệnh nhân' : undefined}
                onClick={() => {
                  if (collapsed) {
                    // Cùng quy tắc bắt buộc ở nhóm "Tiếp nhận và Đặt lịch" (.claude/docs/
                    // ui-guidelines.md mục 8.1/8.3): bấm icon lúc thu gọn phải mở lại sidebar.
                    setCollapsed(false);
                    setPatientRecordsGroupOpen(true);
                  } else {
                    setPatientRecordsGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={patientRecordsGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <FileText size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Hồ sơ Bệnh nhân</span>
                    <CaretRight
                      size={13}
                      weight="bold"
                      aria-hidden="true"
                      className={`ml-auto flex-shrink-0 transition-transform ${patientRecordsGroupExpanded ? 'rotate-90' : ''}`}
                    />
                  </>
                )}
              </button>
              {patientRecordsGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  <NavItem to="/patients" label="Danh sách bệnh nhân" icon={Users} collapsed={false} indent />
                </ul>
              )}
            </li>
          )}

          {(canSeeBilling || canSeeCashierShifts) && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Thu ngân' : undefined}
                onClick={() => {
                  if (collapsed) {
                    // Cùng quy tắc bắt buộc ở nhóm "Tiếp nhận và Đặt lịch" (.claude/docs/
                    // ui-guidelines.md mục 8.1/8.3): bấm icon lúc thu gọn phải mở lại sidebar.
                    setCollapsed(false);
                    setBillingGroupOpen(true);
                  } else {
                    setBillingGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={billingGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <Wallet size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Thu ngân</span>
                    <CaretRight
                      size={13}
                      weight="bold"
                      aria-hidden="true"
                      className={`ml-auto flex-shrink-0 transition-transform ${billingGroupExpanded ? 'rotate-90' : ''}`}
                    />
                  </>
                )}
              </button>
              {billingGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  {canSeeBilling && <NavItem to="/billing" label="Danh sách cần thu" icon={Receipt} end collapsed={false} indent />}
                  {canSeeCashierShifts && <NavItem to="/billing/cashier-shifts" label="Phiếu chốt ca" icon={FileText} collapsed={false} indent />}
                </ul>
              )}
            </li>
          )}

          {/* "Sổ quỹ & Thu chi" (Sổ quỹ & Thu chi GĐ1, ngoài kế hoạch, 2026-09-05) — phiếu thu/chi
              ngoài dịch vụ khám (tiền điện/nước, bán phế liệu...), tách nhóm riêng khỏi "Thu ngân"
              (là dòng tiền khám bệnh, khác bản chất). */}
          {(canSeeCashBook || canSeeWallets) && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Sổ quỹ & Thu chi' : undefined}
                onClick={() => {
                  if (collapsed) {
                    setCollapsed(false);
                    setCashBookGroupOpen(true);
                  } else {
                    setCashBookGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={cashBookGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <Vault size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Sổ quỹ & Thu chi</span>
                    <CaretRight
                      size={13}
                      weight="bold"
                      aria-hidden="true"
                      className={`ml-auto flex-shrink-0 transition-transform ${cashBookGroupExpanded ? 'rotate-90' : ''}`}
                    />
                  </>
                )}
              </button>
              {cashBookGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  {canSeeCashBook && <NavItem to="/cash-book/vouchers" label="Phiếu thu / Phiếu chi" icon={Vault} end collapsed={false} indent />}
                  {canSeeCashBook && <NavItem to="/cash-book/ledger" label="Sổ quỹ" icon={BookOpen} collapsed={false} indent />}
                  {canSeeCashFlowReport && <NavItem to="/cash-book/report" label="Báo cáo dòng tiền" icon={ChartLine} collapsed={false} indent />}
                  {canSeeWallets && <NavItem to="/cash-book/wallets" label="Ví tạm ứng" icon={Wallet} collapsed={false} indent />}
                </ul>
              )}
            </li>
          )}

          {/* "Quản lý kho" (Kho Thuốc & Vật tư y tế GĐ1, docs/DECISIONS.md #146) — tách khỏi
              "Quản trị" theo yêu cầu chủ dự án, route giữ nguyên /admin/catalog-pharmacy. GĐ2
              (#146) thêm "Phiếu nhập kho"/"Tồn kho" — nhóm hiện cả khi chỉ có stock_receipt.read
              (điều dưỡng/bác sĩ xem tồn, không quản lý danh mục thuốc). */}
          {/* Tiện vá 2 lỗ hổng có sẵn phát hiện lúc thêm `canSeeStockLedgerReport` vào đây (23/09/2026,
              GĐ4 3 phần cuối #170): điều kiện hiện nhóm thiếu `canSeeStockTransfer` (Điều chuyển kho,
              #173 — vai trò CHỈ có quyền xem phần này trước đây sẽ không thấy nổi cả nhóm "Quản lý
              kho" dù mục con `canSeeStockTransfer` bên trong đã đúng), giờ thêm đủ cả 2 quyền mới. */}
          {(canSeeCatalogPharmacy || canSeeInventory || canSeeDispenseQueue || canSeeControlledReturn || canSeeStockCount || canSeeStockTransfer || canSeeStockRequest || canSeePurchaseOrder || canSeeStockLedgerReport) && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Quản lý kho' : undefined}
                onClick={() => {
                  if (collapsed) {
                    setCollapsed(false);
                    setWarehouseGroupOpen(true);
                  } else {
                    setWarehouseGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={warehouseGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <Warehouse size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Quản lý kho</span>
                    <CaretRight
                      size={13}
                      weight="bold"
                      aria-hidden="true"
                      className={`ml-auto flex-shrink-0 transition-transform ${warehouseGroupExpanded ? 'rotate-90' : ''}`}
                    />
                  </>
                )}
              </button>
              {warehouseGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  {canSeeCatalogPharmacy && <NavItem to="/admin/catalog-pharmacy" label="Thuốc & Vật tư" icon={Pill} collapsed={false} indent />}
                  {/* Kho Thuốc GĐ2 (docs/DECISIONS.md #146, kế hoạch precious-humming-goblet.md) — "Tồn kho"/"Phiếu nhập kho". */}
                  {canSeeInventory && <NavItem to="/inventory/balances" label="Tồn kho" icon={ChartBar} collapsed={false} indent />}
                  {canSeeInventory && <NavItem to="/inventory/receipts" label="Phiếu nhập kho" icon={Archive} collapsed={false} indent />}
                  {/* Kho Thuốc GĐ3 (docs/DECISIONS.md #163) — "Phát thuốc". */}
                  {canSeeDispenseQueue && <NavItem to="/inventory/dispense" label="Phát thuốc" icon={Pill} collapsed={false} indent />}
                  {/* Rà soát lỗ hổng quy trình 22/09/2026 (docs/DECISIONS.md #171) — liệt kê MỌI
                      phiếu xuất (phát thuốc + xuất cân bằng kiểm kê), cùng quyền `stock_issue.read`
                      với "Phát thuốc". */}
                  {canSeeDispenseQueue && <NavItem to="/inventory/issues" label="Phiếu xuất kho" icon={Export} collapsed={false} indent />}
                  {canSeeControlledReturn && <NavItem to="/inventory/controlled-returns" label="Thuốc nhận lại" icon={ArrowUUpLeft} collapsed={false} indent />}
                  {/* Kho Thuốc GĐ4, phần "Kiểm kê" (docs/DECISIONS.md #170). */}
                  {canSeeStockCount && <NavItem to="/inventory/counts" label="Kiểm kê" icon={ClipboardText} collapsed={false} indent />}
                  {/* Kho Thuốc GĐ4, phần "Điều chuyển kho" (docs/DECISIONS.md #170). */}
                  {canSeeStockTransfer && <NavItem to="/inventory/transfers" label="Điều chuyển kho" icon={ArrowsLeftRight} collapsed={false} indent badge={transferPendingCount} />}
                  {/* Yêu cầu cấp hàng (docs/DECISIONS.md #298) — phòng ban xin kho chính, chi nhánh xin chi nhánh chính. */}
                  {canSeeStockRequest && <NavItem to="/inventory/requests" label="Yêu cầu cấp hàng" icon={ListChecks} collapsed={false} indent badge={stockRequestPendingCount} />}
                  {/* Đơn đặt hàng NCC (docs/DECISIONS.md #298 giai đoạn 2). */}
                  {canSeePurchaseOrder && <NavItem to="/inventory/purchase-orders" label="Đơn đặt hàng NCC" icon={ShoppingCart} collapsed={false} indent badge={purchaseOrderPendingCount} />}
                  {/* Kho Thuốc GĐ4, "Báo cáo Nhập-Xuất-Tồn" (docs/DECISIONS.md #170). */}
                  {canSeeStockLedgerReport && <NavItem to="/inventory/reports/stock-ledger" label="Báo cáo Nhập-Xuất-Tồn" icon={ChartLine} collapsed={false} indent />}
                </ul>
              )}
            </li>
          )}

          {/* "Quản lý nhà cung cấp" — tách "Nhà cung cấp" khỏi pill con của "Danh mục Thuốc và Vật
              Tư" thành trang/nhóm menu riêng theo yêu cầu chủ dự án, đặt ngay dưới "Quản lý kho".
              Phần B (#180/#182) thêm "Công nợ nhà cung cấp"/"Phiếu thanh toán NCC" — nhóm hiện được
              nếu có MỘT TRONG HAI quyền (drug.* HOẶC supplier_debt.read), từng mục con tự ẩn/hiện
              riêng theo đúng quyền của nó. */}
          {(canSeeSupplierList || canSeeSupplierDebt) && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Quản lý nhà cung cấp' : undefined}
                onClick={() => {
                  if (collapsed) {
                    setCollapsed(false);
                    setSupplierGroupOpen(true);
                  } else {
                    setSupplierGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={supplierGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <Truck size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Quản lý nhà cung cấp</span>
                    <CaretRight
                      size={13}
                      weight="bold"
                      aria-hidden="true"
                      className={`ml-auto flex-shrink-0 transition-transform ${supplierGroupExpanded ? 'rotate-90' : ''}`}
                    />
                  </>
                )}
              </button>
              {supplierGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  {canSeeSupplierList && <NavItem to="/suppliers" label="Nhà cung cấp" icon={Truck} collapsed={false} indent end />}
                  {canSeeSupplierDebt && (
                    <NavItem to="/suppliers/debts" label="Công nợ nhà cung cấp" icon={Scales} collapsed={false} indent badge={supplierDebtPendingCount} />
                  )}
                  {canSeeSupplierDebt && <NavItem to="/suppliers/payments" label="Phiếu thanh toán NCC" icon={HandCoins} collapsed={false} indent />}
                </ul>
              )}
            </li>
          )}

          {canSeeWorkSchedule && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Lịch làm việc' : undefined}
                onClick={() => {
                  if (collapsed) {
                    // Cùng quy tắc bắt buộc ở nhóm "Tiếp nhận và Đặt lịch" (.claude/docs/
                    // ui-guidelines.md mục 8.1/8.3): bấm icon lúc thu gọn phải mở lại sidebar.
                    setCollapsed(false);
                    setWorkScheduleGroupOpen(true);
                  } else {
                    setWorkScheduleGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={workScheduleGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <Clock size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Lịch làm việc</span>
                    <CaretRight
                      size={13}
                      weight="bold"
                      aria-hidden="true"
                      className={`ml-auto flex-shrink-0 transition-transform ${workScheduleGroupExpanded ? 'rotate-90' : ''}`}
                    />
                  </>
                )}
              </button>
              {workScheduleGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  <NavItem to="/work-schedule/mine" label="Lịch làm việc của tôi" icon={Clock} collapsed={false} indent />
                  {canSeeStaffSchedule && (
                    <NavItem to="/work-schedule/staff" label="Lịch làm việc nhân viên" icon={Users} collapsed={false} indent badge={staffScheduleBadge} />
                  )}
                </ul>
              )}
            </li>
          )}

          {/* "Báo cáo" (docs/DECISIONS.md #287, mockup đã duyệt 05/11/2026) — nhóm riêng cho báo cáo mới; chỉ hiện mục đã làm thật. */}
          {canSeeReportCenter && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Báo cáo' : undefined}
                onClick={() => {
                  if (collapsed) {
                    setCollapsed(false);
                    setReportGroupOpen(true);
                  } else {
                    setReportGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={reportGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <ChartLine size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Báo cáo</span>
                    <CaretRight size={13} weight="bold" aria-hidden="true" className={`ml-auto flex-shrink-0 transition-transform ${reportGroupExpanded ? 'rotate-90' : ''}`} />
                  </>
                )}
              </button>
              {reportGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  <NavItem to="/reports" label="Trung tâm báo cáo" icon={ListMagnifyingGlass} end collapsed={false} indent />
                  {canSeeDailyReport && <NavItem to="/reports/daily" label="Báo cáo ngày" icon={FileText} collapsed={false} indent />}
                  {canSeeRevenueReport && <NavItem to="/reports/revenue" label="Doanh thu" icon={ChartBar} collapsed={false} indent />}
                  {canSeeDoctorReport && <NavItem to="/reports/doctors" label="Bác sĩ" icon={Stethoscope} collapsed={false} indent />}
                  {canSeePatientReport && <NavItem to="/reports/patients" label="Bệnh nhân" icon={Users} collapsed={false} indent />}
                  {canSeeClinicalReport && <NavItem to="/reports/clinical" label="Chuyên môn" icon={Flask} collapsed={false} indent />}
                  {canSeeVaccinationReport && <NavItem to="/reports/vaccination" label="Tiêm chủng" icon={Syringe} collapsed={false} indent />}
                  {canSeeObgynReport && <NavItem to="/reports/obgyn" label="Sản phụ khoa" icon={Baby} collapsed={false} indent />}
                  {canSeePharmacyReport && <NavItem to="/reports/pharmacy" label="Thuốc và vật tư" icon={Pill} collapsed={false} indent />}
                  {canSeeServiceConsumptionReport && <NavItem to="/reports/service-consumption" label="Chi phí vật tư" icon={Stack} collapsed={false} indent />}
                  {canSeeSystemReport && <NavItem to="/reports/system" label="Toàn hệ thống" icon={Buildings} collapsed={false} indent />}
                  {canSeeOperationsReport && <NavItem to="/reports/operations" label="Khám bệnh và vận hành" icon={ChartLine} collapsed={false} indent />}
                  {canSeeQualityReport && <NavItem to="/reports/quality" label="Chất lượng và tuân thủ" icon={ShieldCheck} collapsed={false} indent />}
                </ul>
              )}
            </li>
          )}

          {/* "Bảng giá" — mục cấp 1 ngang hàng "Lịch làm việc" (chủ dự án yêu cầu 07/10/2026), không còn nằm trong nhóm Quản trị. Route vẫn `/admin/price-lists`. */}
          {canSeePriceLists && <NavItem to="/admin/price-lists" label="Bảng giá" icon={Tag} collapsed={collapsed} />}

          {(canSeeInteropSubmissions || canSeeVaccinationSubmissions) && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Liên thông' : undefined}
                onClick={() => {
                  if (collapsed) {
                    setCollapsed(false);
                    setInteropGroupOpen(true);
                  } else {
                    setInteropGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={interopGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <UploadSimple size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Liên thông</span>
                    <CaretRight size={13} weight="bold" aria-hidden="true" className={`ml-auto flex-shrink-0 transition-transform ${interopGroupExpanded ? 'rotate-90' : ''}`} />
                  </>
                )}
              </button>
              {interopGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  {canSeeInteropSubmissions && <NavItem to={INTEROP_SUBMISSIONS_PATH} label="Đơn thuốc" icon={Pill} collapsed={false} indent />}
                  {canSeeVaccinationSubmissions && <NavItem to={VACCINATION_SUBMISSIONS_PATH} label="Tiêm chủng" icon={Syringe} collapsed={false} indent />}
                </ul>
              )}
            </li>
          )}

          {(isAdmin || canSeeSystemConfig) && (
            <li>
              <button
                type="button"
                title={collapsed ? 'Quản trị' : undefined}
                onClick={() => {
                  if (collapsed) {
                    // Cùng quy tắc bắt buộc ở nhóm "Tiếp nhận và Đặt lịch" (.claude/docs/
                    // ui-guidelines.md mục 8.1/8.3): bấm icon lúc thu gọn phải mở lại sidebar,
                    // không được là no-op.
                    setCollapsed(false);
                    setAdminGroupOpen(true);
                  } else {
                    setAdminGroupOpen((v) => !v);
                  }
                }}
                aria-expanded={adminGroupExpanded}
                className={`flex w-full items-center gap-3 rounded-md py-2 text-base font-medium text-slate-100 transition-colors hover:bg-slate-800/60 hover:text-white ${
                  collapsed ? 'justify-center px-2' : 'px-3'
                }`}
              >
                <GearSix size={collapsed ? 20 : 18} weight="regular" aria-hidden="true" className="flex-shrink-0" />
                {!collapsed && (
                  <>
                    <span className="truncate text-left">Quản trị</span>
                    <CaretRight
                      size={13}
                      weight="bold"
                      aria-hidden="true"
                      className={`ml-auto flex-shrink-0 transition-transform ${adminGroupExpanded ? 'rotate-90' : ''}`}
                    />
                  </>
                )}
              </button>
              {adminGroupExpanded && (
                <ul className="mt-0.5 flex flex-col gap-0.5 border-l border-slate-800 pl-3.5">
                  {canSeeCatalog && <NavItem to="/admin/catalog" label="Danh mục dùng chung" icon={FolderSimple} collapsed={false} indent />}
                  {canSeeCatalogOrganization && (
                    <NavItem to="/admin/catalog-organization" label="Danh mục Tổ chức và Nhân sự" icon={Users} collapsed={false} indent />
                  )}
                  {canSeeCatalogClinical && <NavItem to="/admin/catalog-clinical" label="Danh mục Chuyên môn" icon={GraduationCap} collapsed={false} indent />}
                  {canSeeCatalogParaclinical && (
                    <NavItem to="/admin/catalog-paraclinical" label="Danh mục Cận lâm sàng" icon={Flask} collapsed={false} indent />
                  )}
                  {/* "Danh mục kho" — chuyển từ nhóm "Quản lý kho" xuống đây theo yêu cầu chủ dự án
                      (16/09/2026, docs/DECISIONS.md #157), route/quyền giữ nguyên. */}
                  {canSeeCatalogPharmacy && <NavItem to="/admin/catalog-warehouse" label="Danh mục kho" icon={Warehouse} collapsed={false} indent />}
                  {canSeePrescriptionTemplates && <NavItem to="/admin/prescription-templates" label="Đơn thuốc mẫu" icon={Stack} collapsed={false} indent />}
                  {canSeePrintTemplates && <NavItem to="/admin/print-templates" label="Mẫu in" icon={Printer} collapsed={false} indent />}
                  {canSeeSystemConfig && <NavItem to="/admin/system-config" label="Cấu hình hệ thống" icon={SlidersHorizontal} collapsed={false} indent />}
                  {canSeeActivityLog && <NavItem to="/admin/activity-log" label="Nhật ký hoạt động" icon={ClockCounterClockwise} collapsed={false} indent />}
                </ul>
              )}
            </li>
          )}
        </ul>
      </nav>

      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        className="flex flex-shrink-0 items-center justify-center gap-2 border-t border-slate-800 py-3 text-xs font-medium text-slate-300 hover:bg-slate-800/60 hover:text-white"
      >
        <SidebarSimple size={15} weight="regular" aria-hidden="true" className={collapsed ? '' : 'rotate-180'} />
        {!collapsed && 'Thu gọn'}
      </button>
    </aside>
  );
}
