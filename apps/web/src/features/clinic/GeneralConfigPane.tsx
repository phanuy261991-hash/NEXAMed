import { useEffect, useState } from 'react';
import { ApiError } from '../../shared/api/client';
import { Button } from '../../shared/ui/Button';
import { EditIconButton } from '../../shared/ui/EditIconButton';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { PatientDocumentUsageRow } from '../patient-document/PatientDocumentUsageRow';
import { useModulePackEnabled } from '../module-pack/module-pack.queries';
import { useClinicSettingsQuery, useUpdateClinicSettingsMutation } from './clinic.queries';

/** Toggle switch dùng chung ngay trong file — cùng khuôn công tắc "Cho phép nhân viên tự đăng ký ca" bên dưới. */
function ToggleSwitch({
  checked,
  disabled,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={ariaLabel}
      />
      <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
      <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
    </label>
  );
}

/** Boxed Section Form Pattern — .claude/docs/ui-guidelines.md mục 9b. */
const sectionBoxClassName = 'relative rounded-lg border border-slate-200 p-4 pt-6';
const sectionBadgeClassName =
  'absolute -top-3 left-4 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white';

/** Fallback trước khi query tải xong — khớp `DEFAULT_WORK_SHIFT_ASSIGNMENT_LOCK_GRACE_DAYS` ở
 * `@nexamed/shared`, khai riêng ở đây thay vì import thẳng (hằng số giá trị thuần từ
 * `packages/shared` không export được qua `vite build` — cùng lỗi bundler #032/`ExamConfigPane.tsx`). */
const DEFAULT_WORK_SHIFT_ASSIGNMENT_LOCK_GRACE_DAYS = 0;
/** Fallback trước khi query tải xong — khớp `DEFAULT_EXPIRY_WARNING_DAYS` ở `@nexamed/shared`,
 * cùng lý do khai riêng ở trên (2026-09-17, nối cấu hình "Cảnh báo hạn dùng" Kho Thuốc GĐ2). */
const DEFAULT_EXPIRY_WARNING_DAYS = 30;

/**
 * "Cấu hình chung" — mục con trong pill "Cấu hình phòng khám", dưới "Ca làm việc" (chủ dự án yêu
 * cầu trực tiếp, 02/09/2026, tiếp sau `docs/DECISIONS.md` #104). Khối 1: bật/tắt cho phép nhân viên
 * tự đăng ký ca trên "Lịch làm việc của tôi" (`tenant_setting.allow_staff_self_schedule_enabled`,
 * đọc/ghi qua `GET/PATCH /clinic-settings` có sẵn) — tắt thì `MyWorkSchedulePage.tsx` tự ẩn hết nút
 * tự đăng ký/xoá/chọn nhiều ngày/sao chép, chỉ còn xem lịch đã được phân công (read-only), không
 * ảnh hưởng "Lịch làm việc nhân viên" (scope `global`, `clinic_admin` vẫn tạo/sửa/xoá hộ bình
 * thường).
 *
 * Khối 2 (2026-09-03, "Khoá bảng ca" theo tháng, ngoài kế hoạch — chuẩn bị nền cho chấm công/tính
 * lương v2, chưa xây): số ngày ân hạn SAU khi sang tháng mới trước khi tháng trước bị khoá TOÀN BỘ
 * (Thêm/Sửa/Xoá) cho MỌI actor kể cả `clinic_admin`, trừ ai có quyền `work_shift_assignment.unlock`
 * (đặc quyền mở rộng, cấu hình qua "Vai trò & Phân quyền" — mặc định `clinic_admin`/`system_admin`).
 * Dùng Edit/Lưu/Huỷ tường minh (đúng khuôn `ExamConfigPane.tsx`) thay vì auto-save tức thời — tránh
 * lưu giá trị dở dang lúc đang gõ số.
 *
 * Khối 3 (2026-09-07, "Tự động thu gọn menu khi chuyển trang", chủ dự án yêu cầu trực tiếp) —
 * `tenant_setting.sidebar_auto_collapse_enabled`, TẮT theo mặc định. Bật: `Sidebar.tsx` ép thu gọn
 * lại MỖI lần điều hướng sang trang khác (mọi trang, không chỉ màn hình khám — xem
 * `useAutoCollapseSidebarOnNavigate()` ở `shared/layout/sidebar.context.tsx`), kể cả khi người dùng
 * vừa tự mở lại tay ở trang trước đó. KHÔNG ảnh hưởng màn hình khám (luôn tự thu gọn CỐ ĐỊNH, độc
 * lập với cờ này — đã hỏi và chốt).
 */
export function GeneralConfigPane() {
  const settingsQuery = useClinicSettingsQuery();
  const labEnabled = useModulePackEnabled('lab').enabled;
  const imagingEnabled = useModulePackEnabled('imaging').enabled;
  const updateMutation = useUpdateClinicSettingsMutation();

  const [editingGraceDays, setEditingGraceDays] = useState(false);
  const [graceDays, setGraceDays] = useState(String(DEFAULT_WORK_SHIFT_ASSIGNMENT_LOCK_GRACE_DAYS));

  const [editingExpiryWarningDays, setEditingExpiryWarningDays] = useState(false);
  const [expiryWarningDays, setExpiryWarningDays] = useState(String(DEFAULT_EXPIRY_WARNING_DAYS));

  const [editingMinDaysOff, setEditingMinDaysOff] = useState(false);
  const [minDaysOff, setMinDaysOff] = useState('0');

  useEffect(() => {
    if (!settingsQuery.data) return;
    setGraceDays(String(settingsQuery.data.workShiftAssignmentLockGraceDays));
    setExpiryWarningDays(String(settingsQuery.data.expiryWarningDays));
    setMinDaysOff(String(settingsQuery.data.minWeeklyDaysOff));
  }, [settingsQuery.data]);

  const enabled = settingsQuery.data?.allowStaffSelfScheduleEnabled ?? true;

  if (settingsQuery.isPending) {
    return <Skeleton className="h-28 w-full" />;
  }
  if (settingsQuery.isError) {
    return (
      <ErrorBanner
        message={settingsQuery.error instanceof ApiError ? settingsQuery.error.message : 'Không tải được cấu hình chung.'}
        onRetry={() => void settingsQuery.refetch()}
      />
    );
  }

  function handleCancelGraceDays() {
    setGraceDays(String(settingsQuery.data?.workShiftAssignmentLockGraceDays ?? DEFAULT_WORK_SHIFT_ASSIGNMENT_LOCK_GRACE_DAYS));
    setEditingGraceDays(false);
  }

  function handleSaveGraceDays() {
    const parsed = Number(graceDays);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 27) return;
    updateMutation.mutate(
      { workShiftAssignmentLockGraceDays: parsed },
      { onSuccess: () => setEditingGraceDays(false) },
    );
  }

  const graceDaysInvalid = editingGraceDays && (!Number.isInteger(Number(graceDays)) || Number(graceDays) < 0 || Number(graceDays) > 27);

  function handleCancelMinDaysOff() {
    setMinDaysOff(String(settingsQuery.data?.minWeeklyDaysOff ?? 0));
    setEditingMinDaysOff(false);
  }

  function handleSaveMinDaysOff() {
    const parsed = Number(minDaysOff);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 6) return;
    updateMutation.mutate({ minWeeklyDaysOff: parsed }, { onSuccess: () => setEditingMinDaysOff(false) });
  }

  const minDaysOffInvalid = editingMinDaysOff && (!Number.isInteger(Number(minDaysOff)) || Number(minDaysOff) < 0 || Number(minDaysOff) > 6);

  function handleCancelExpiryWarningDays() {
    setExpiryWarningDays(String(settingsQuery.data?.expiryWarningDays ?? DEFAULT_EXPIRY_WARNING_DAYS));
    setEditingExpiryWarningDays(false);
  }

  function handleSaveExpiryWarningDays() {
    const parsed = Number(expiryWarningDays);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 365) return;
    updateMutation.mutate({ expiryWarningDays: parsed }, { onSuccess: () => setEditingExpiryWarningDays(false) });
  }

  const expiryWarningDaysInvalid =
    editingExpiryWarningDays && (!Number.isInteger(Number(expiryWarningDays)) || Number(expiryWarningDays) < 1 || Number(expiryWarningDays) > 365);

  return (
    <div className="flex flex-col gap-4">
    <div className={sectionBoxClassName}>
      <span className={sectionBadgeClassName}>Lịch làm việc</span>

      <div className="flex items-start justify-between gap-5">
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Cho phép nhân viên tự đăng ký ca</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
            Bật (mặc định): nhân viên tự đăng ký/xoá ca của mình trên &quot;Lịch làm việc của tôi&quot;. Tắt: ẩn hết
            thao tác tự đăng ký, trang chỉ còn xem lịch đã được phân công từ &quot;Lịch làm việc nhân viên&quot;.
          </p>
        </div>
        <ToggleSwitch
          checked={enabled}
          disabled={updateMutation.isPending}
          onChange={(checked) => updateMutation.mutate({ allowStaffSelfScheduleEnabled: checked })}
          ariaLabel="Cho phép nhân viên tự đăng ký ca"
        />
      </div>

      <div className="mt-4 flex items-start justify-between gap-5 border-t border-slate-100 pt-4">
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Số ngày được phép chỉnh sửa lịch của tháng trước</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
            Cho phép chỉnh sửa lịch làm việc của tháng trước trong số ngày đầu tháng. Hết thời hạn, lịch sẽ tự động
            khoá và chỉ người có quyền &quot;Sửa lịch đã khoá&quot; mới được chỉnh sửa.
            <br />
            <strong>0</strong> = khoá ngay khi sang tháng mới.
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          {editingGraceDays ? (
            <>
              <input
                id="work-shift-assignment-lock-grace-days"
                type="number"
                min={0}
                max={27}
                value={graceDays}
                onChange={(e) => setGraceDays(e.target.value)}
                className="w-16 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              <span className="text-sm text-slate-500">ngày</span>
              <Button type="button" variant="secondary" className="px-3 py-1.5 text-xs" onClick={handleCancelGraceDays} disabled={updateMutation.isPending}>
                Huỷ
              </Button>
              <Button
                type="button"
                className="px-3 py-1.5 text-xs"
                loading={updateMutation.isPending}
                disabled={graceDaysInvalid}
                onClick={handleSaveGraceDays}
              >
                Lưu
              </Button>
            </>
          ) : (
            <>
              <span className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-[15px] font-semibold text-blue-700">
                {settingsQuery.data.workShiftAssignmentLockGraceDays} ngày
              </span>
              <EditIconButton onClick={() => setEditingGraceDays(true)} />
            </>
          )}
        </div>
      </div>

      <div className="mt-4 flex items-start justify-between gap-5 border-t border-slate-100 pt-4">
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Số ngày nghỉ tối thiểu mỗi tuần</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
            Khi nhân viên Gửi duyệt đăng ký ca cả tháng, mỗi tuần (Thứ Hai–Chủ nhật, trọn trong tháng) phải còn ít
            nhất số ngày nghỉ này, nếu không sẽ bị chặn và báo rõ tuần nào. Ngày không có ca được tính là ngày nghỉ.
            <br />
            <strong>0</strong> = không áp quota (mặc định).
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          {editingMinDaysOff ? (
            <>
              <input
                id="min-weekly-days-off"
                type="number"
                min={0}
                max={6}
                value={minDaysOff}
                onChange={(e) => setMinDaysOff(e.target.value)}
                className="w-16 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              <span className="text-sm text-slate-500">ngày/tuần</span>
              <Button type="button" variant="secondary" className="px-3 py-1.5 text-xs" onClick={handleCancelMinDaysOff} disabled={updateMutation.isPending}>
                Huỷ
              </Button>
              <Button type="button" className="px-3 py-1.5 text-xs" loading={updateMutation.isPending} disabled={minDaysOffInvalid} onClick={handleSaveMinDaysOff}>
                Lưu
              </Button>
            </>
          ) : (
            <>
              <span className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-[15px] font-semibold text-blue-700">
                {settingsQuery.data.minWeeklyDaysOff === 0 ? 'Không áp quota' : `${settingsQuery.data.minWeeklyDaysOff} ngày/tuần`}
              </span>
              <EditIconButton onClick={() => setEditingMinDaysOff(true)} />
            </>
          )}
        </div>
      </div>
    </div>

    <div className={sectionBoxClassName}>
      <span className={sectionBadgeClassName}>Giao diện</span>

      <div className="flex items-start justify-between gap-5">
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Tự động thu gọn menu khi chuyển trang</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
            Bật: mỗi khi điều hướng sang trang khác, menu bên trái tự thu gọn lại để mở rộng không gian làm việc.
            Tắt (mặc định): menu giữ nguyên trạng thái người dùng tự chọn. Không ảnh hưởng màn hình khám (luôn tự
            thu gọn sẵn, không đổi theo công tắc này).
          </p>
        </div>
        <ToggleSwitch
          checked={settingsQuery.data.sidebarAutoCollapseEnabled}
          disabled={updateMutation.isPending}
          onChange={(checked) => updateMutation.mutate({ sidebarAutoCollapseEnabled: checked })}
          ariaLabel="Tự động thu gọn menu khi chuyển trang"
        />
      </div>
    </div>

    <div className={sectionBoxClassName}>
      <span className={sectionBadgeClassName}>Hẹn tái khám</span>

      <div className="flex items-start justify-between gap-5">
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Dùng danh sách Hẹn tái khám</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
            Tắt: ẩn trang Hẹn tái khám và khối hẹn tái khám ở Tổng quan lễ tân; bác sĩ vẫn chọn được hướng điều trị &quot;Hẹn tái khám&quot;.
          </p>
        </div>
        <ToggleSwitch
          checked={settingsQuery.data.followUpEnabled}
          disabled={updateMutation.isPending}
          onChange={(checked) => updateMutation.mutate({ followUpEnabled: checked })}
          ariaLabel="Dùng danh sách Hẹn tái khám"
        />
      </div>

      <div className="flex items-start justify-between gap-5">
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Hiện doanh thu sinh ra trên Tổng quan bác sĩ</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
            Bật: bác sĩ thấy thêm ô doanh thu của các lượt khám mình khám hôm nay. Tắt (mặc định): bác sĩ không thấy số tiền.
          </p>
        </div>
        <ToggleSwitch
          checked={settingsQuery.data.doctorDashboardMoneyEnabled}
          disabled={updateMutation.isPending}
          onChange={(checked) => updateMutation.mutate({ doctorDashboardMoneyEnabled: checked })}
          ariaLabel="Hiện doanh thu sinh ra trên Tổng quan bác sĩ"
        />
      </div>
    </div>

    {labEnabled && (
      <div className={sectionBoxClassName}>
        <span className={sectionBadgeClassName}>Đối tác xét nghiệm</span>

        <div className="flex items-start justify-between gap-5">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Dùng đối tác xét nghiệm</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">Gửi mẫu đã lấy cho đơn vị ngoài và theo dõi công nợ với họ. Tắt: ẩn toàn bộ phần đối tác.</p>
          </div>
          <ToggleSwitch
            checked={settingsQuery.data.labPartnerEnabled}
            disabled={updateMutation.isPending}
            onChange={(checked) => updateMutation.mutate({ labPartnerEnabled: checked })}
            ariaLabel="Dùng đối tác xét nghiệm"
          />
        </div>
      </div>
    )}

    <div className={sectionBoxClassName}>
      <span className={sectionBadgeClassName}>Kho</span>

      <div className="flex items-start justify-between gap-5">
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Dùng yêu cầu cấp hàng</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">Cho phép phòng ban xin hàng lên kho chính và chi nhánh xin lên chi nhánh chính. Tắt: ẩn mục &quot;Yêu cầu cấp hàng&quot;.</p>
        </div>
        <ToggleSwitch
          checked={settingsQuery.data.stockRequestEnabled}
          disabled={updateMutation.isPending}
          onChange={(checked) => updateMutation.mutate({ stockRequestEnabled: checked })}
          ariaLabel="Dùng yêu cầu cấp hàng"
        />
      </div>

      <div className="flex items-start justify-between gap-5">
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Cho phép chi nhánh đặt hàng NCC riêng</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">Tắt: chỉ chi nhánh chính đặt và nhập hàng từ nhà cung cấp; chi nhánh phụ không thấy &quot;Đơn đặt hàng NCC&quot; và không lập được Phiếu nhập mua hàng.</p>
        </div>
        <ToggleSwitch
          checked={settingsQuery.data.branchPurchasingEnabled}
          disabled={updateMutation.isPending}
          onChange={(checked) => updateMutation.mutate({ branchPurchasingEnabled: checked })}
          ariaLabel="Cho phép chi nhánh đặt hàng NCC riêng"
        />
      </div>

      <div className={`flex items-start justify-between gap-5 ${settingsQuery.data.branchPurchasingEnabled ? '' : 'opacity-50'}`}>
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Đơn của chi nhánh phụ cần chi nhánh chính duyệt</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">Bật: đơn phải được chi nhánh chính duyệt mới gửi nhà cung cấp. Tắt: chi nhánh tự duyệt theo quyền của mình.</p>
        </div>
        <ToggleSwitch
          checked={settingsQuery.data.branchPurchaseNeedsMainApproval}
          disabled={updateMutation.isPending || !settingsQuery.data.branchPurchasingEnabled}
          onChange={(checked) => updateMutation.mutate({ branchPurchaseNeedsMainApproval: checked })}
          ariaLabel="Đơn của chi nhánh phụ cần chi nhánh chính duyệt"
        />
      </div>

      <div className="flex items-start justify-between gap-5">
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Cho phép nhận vượt số đặt</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">Tắt: nhận hàng nhiều hơn số đặt trên đơn bị chặn và báo lỗi. Bật: cho phép nhận phần dư.</p>
        </div>
        <ToggleSwitch
          checked={settingsQuery.data.allowOverReceipt}
          disabled={updateMutation.isPending}
          onChange={(checked) => updateMutation.mutate({ allowOverReceipt: checked })}
          ariaLabel="Cho phép nhận vượt số đặt"
        />
      </div>

      <div className="flex items-start justify-between gap-5">
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Ngưỡng cảnh báo hạn dùng sắp hết</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
            Số ngày trước hạn dùng để bắt đầu hiển thị cảnh báo lô sắp hết hạn trong &quot;Tồn kho theo lô&quot; và
            &quot;Cảnh báo hạn dùng&quot;.
          </p>
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          {editingExpiryWarningDays ? (
            <>
              <input
                id="expiry-warning-days"
                type="number"
                min={1}
                max={365}
                value={expiryWarningDays}
                onChange={(e) => setExpiryWarningDays(e.target.value)}
                className="w-20 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              <span className="text-sm text-slate-500">ngày</span>
              <Button
                type="button"
                variant="secondary"
                className="px-3 py-1.5 text-xs"
                onClick={handleCancelExpiryWarningDays}
                disabled={updateMutation.isPending}
              >
                Huỷ
              </Button>
              <Button
                type="button"
                className="px-3 py-1.5 text-xs"
                loading={updateMutation.isPending}
                disabled={expiryWarningDaysInvalid}
                onClick={handleSaveExpiryWarningDays}
              >
                Lưu
              </Button>
            </>
          ) : (
            <>
              <span className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-[15px] font-semibold text-blue-700">
                {settingsQuery.data.expiryWarningDays} ngày
              </span>
              <EditIconButton onClick={() => setEditingExpiryWarningDays(true)} />
            </>
          )}
        </div>
      </div>
    </div>

    <div className={sectionBoxClassName}>
      <span className={sectionBadgeClassName}>Hồ sơ bệnh nhân</span>

      <div className="flex items-start justify-between gap-5">
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Bắt buộc CCCD/CMND với bệnh nhân từ 18 tuổi</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">Bật: thêm hồ sơ (kể cả lúc Tiếp nhận và Nhập Excel) phải có CCCD. Tắt: CCCD luôn tuỳ chọn. Hồ sơ đã có không bị ảnh hưởng.</p>
        </div>
        <ToggleSwitch
          checked={settingsQuery.data.adultNationalIdRequired}
          disabled={updateMutation.isPending}
          onChange={(checked) => updateMutation.mutate({ adultNationalIdRequired: checked })}
          ariaLabel="Bắt buộc CCCD/CMND với bệnh nhân từ 18 tuổi"
        />
      </div>
    </div>

    <div className={sectionBoxClassName}>
      <span className={sectionBadgeClassName}>Tiếp nhận</span>

      <div className="flex items-start justify-between gap-5">
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Gợi ý ưu tiên khám cho trẻ dưới 2 tháng tuổi</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">Bật: khi tiếp nhận trẻ dưới 2 tháng tuổi, hiện dải nhắc kèm nút "Đặt ưu tiên" (lễ tân bấm mới tính ưu tiên). Tắt: không nhắc, ai đến trước khám trước. Mặc định tắt.</p>
        </div>
        <ToggleSwitch
          checked={settingsQuery.data.receptionInfantPrioritySuggestionEnabled}
          disabled={updateMutation.isPending}
          onChange={(checked) => updateMutation.mutate({ receptionInfantPrioritySuggestionEnabled: checked })}
          ariaLabel="Gợi ý ưu tiên khám cho trẻ dưới 2 tháng tuổi"
        />
      </div>
    </div>

    <div className={sectionBoxClassName}>
      <span className={sectionBadgeClassName}>Hình ảnh & Tài liệu</span>

      <div className="flex items-start justify-between gap-5">
        <div>
          <p className="text-[14.5px] font-semibold text-slate-900">Dùng Hình ảnh &amp; Tài liệu</p>
          <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">Bật để hồ sơ bệnh nhân có tab lưu phim chụp, ảnh và giấy tờ. Tắt: ẩn tab; các tệp đã tải vẫn được giữ.</p>
        </div>
        <ToggleSwitch
          checked={settingsQuery.data.patientDocumentsEnabled}
          disabled={updateMutation.isPending}
          onChange={(checked) => updateMutation.mutate({ patientDocumentsEnabled: checked })}
          ariaLabel="Dùng Hình ảnh & Tài liệu"
        />
      </div>

      {imagingEnabled && settingsQuery.data.patientDocumentsEnabled && (
        <div className="mt-4 flex items-start justify-between gap-5 border-t border-slate-100 pt-4">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Dùng tệp DICOM</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">Đính DICOM vào kết quả cận lâm sàng và xem ngay trong hệ thống.</p>
          </div>
          <ToggleSwitch
            checked={settingsQuery.data.dicomEnabled}
            disabled={updateMutation.isPending}
            onChange={(checked) => updateMutation.mutate({ dicomEnabled: checked })}
            ariaLabel="Dùng tệp DICOM"
          />
        </div>
      )}

      <PatientDocumentUsageRow />
    </div>
    </div>
  );
}
