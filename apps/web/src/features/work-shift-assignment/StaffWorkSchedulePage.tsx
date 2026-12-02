import { useEffect, useState } from 'react';
import { DownloadSimple, Lock, MagnifyingGlass, UploadSimple } from '@phosphor-icons/react';
import type { WorkShiftAssignmentItem, WorkShiftItem } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TabBar } from '../../shared/ui/TabBar';
import { useDataScope, useHasPermission } from '../auth/usePermission';
import { LeaveRequestsPane } from '../leave-request/LeaveRequestsPane';
import { useLeaveRequestPendingCountQuery } from '../leave-request/leave-request.queries';
import { ShiftSwapHistoryPane } from '../shift-swap/ShiftSwapHistoryPane';
import { useShiftSwapUnseenCountQuery } from '../shift-swap/shift-swap.queries';
import { ScheduleSubmissionsPane } from './ScheduleSubmissionsPane';
import { useScheduleSubmissionPendingCountQuery } from './schedule-submission.queries';
import { useRowSelection } from '../../shared/hooks/useRowSelection';
import { useUserAccountsQuery } from '../user-account/user-account.queries';
import { useDepartmentsQuery } from '../department/department.queries';
import { useAllowStaffSelfScheduleEnabledQuery, useWorkShiftsQuery } from '../clinic/clinic.queries';
import { WORK_SHIFT_COLOR_HEX } from '../clinic/WorkShiftFormModal';
import { ExportMonthDialog } from './ExportMonthDialog';
import { ImportExcelDialog } from './ImportExcelDialog';
import { StaffByShiftGrid } from './StaffByShiftGrid';
import { StaffByStaffGrid } from './StaffByStaffGrid';
import { WorkShiftPickerModal } from './WorkShiftPickerModal';
import { BulkApplyBar, ScheduleNav, ScheduleViewToggle } from './schedule-controls';
import { addDays, formatDDMM, formatWeekRange, getTodayDateString, getWeekStart, monthOfWeek, weekDays, weekdayIndex } from './schedule-dates';
import { formatMonthLabel } from './schedule-month';
import { buildItemsByUserDay, type StaffPerson } from './staff-schedule-model';
import {
  useBulkCreateWorkShiftAssignmentsMutation,
  useCreateWorkShiftAssignmentMutation,
  useDeleteWorkShiftAssignmentMutation,
  useWorkShiftAssignmentBusinessHoursQuery,
  useWorkShiftAssignmentMonthLockStatusQuery,
  useWorkShiftAssignmentsQuery,
} from './work-shift-assignment.queries';

/** `days[i]` (Thứ 2 → CN) khớp thứ tự khoá của `BusinessHours` (`clinic.ts`). */
const WEEKDAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;

/**
 * "Lịch làm việc nhân viên" (Giai đoạn 2 của #101) — chỉ clinic_admin (scope global) truy cập, xem/tạo/xoá TOÀN BỘ nhân viên, không giới hạn thời gian
 * (khác "Lịch làm việc của tôi"). Thiết kế lại 01/12/2026 theo mockup "Lưới đăng ký ca" bản gộp: điều hướng THEO TUẦN (7 ngày một màn hình), hai chế độ xem —
 * Theo nhân viên (chủ đạo) và Theo ca. Tuần có thể trải hai tháng; ô khoá tính theo từng ngày. Xuất/Nhập Excel vẫn theo tháng.
 */
function StaffWeekScheduleView() {
  useBreadcrumb([{ label: 'Lịch làm việc' }, { label: 'Lịch làm việc nhân viên' }]);

  const today = getTodayDateString();
  const [weekStart, setWeekStart] = useState(() => getWeekStart(today));
  const days = weekDays(weekStart);
  const exportMonth = monthOfWeek(days);

  const [mode, setMode] = useState<'staff' | 'shift'>('staff');
  /** `dates.length === 1` → tạo đơn (`createMutation`); nhiều ngày → bulk-apply (`bulkMutation`). */
  const [picker, setPicker] = useState<{ userId: string; dates: string[] } | null>(null);
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [search, setSearch] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  /** "Chọn nhiều ngày" theo TỪNG DÒNG nhân viên — chỉ 1 dòng active cùng lúc, tránh áp nhầm ca cho
   * người khác (chốt qua AskUserQuestion 2026-09-03). Đổi dòng active thì tự xoá lựa chọn cũ. */
  const [bulkUserId, setBulkUserId] = useState<string | null>(null);
  const selection = useRowSelection(days);
  const [shiftSaveError, setShiftSaveError] = useState<string | null>(null);

  // "Khoá bảng ca" theo tháng (2026-09-03) — một tuần trải tối đa 2 tháng nên luôn gọi đúng 2 hook cố định (React Query tự dedupe khi trùng tháng).
  // `monthLockedAbsolute` là trạng thái THẬT của tháng (không tính quyền); `unlockedForEditing` là lựa chọn CHỦ ĐỘNG của người xem (chỉ có tác dụng nếu họ có quyền
  // `canBypassLock`) — mặc định LUÔN hiện giao diện khoá, phải bấm "Sửa" mới lộ nút thao tác (chốt qua phản hồi trực tiếp chủ dự án, 2026-09-03).
  const monthA = days[0]!.slice(0, 7);
  const monthB = days[6]!.slice(0, 7);
  const lockStatusAQuery = useWorkShiftAssignmentMonthLockStatusQuery(monthA);
  const lockStatusBQuery = useWorkShiftAssignmentMonthLockStatusQuery(monthB);
  const canBypassLock = lockStatusAQuery.data?.canBypass ?? lockStatusBQuery.data?.canBypass ?? false;
  const lockedAbsolute = [...new Set([monthA, monthB])].filter((m) => (m === monthA ? lockStatusAQuery.data?.locked : lockStatusBQuery.data?.locked));
  const [unlockedForEditing, setUnlockedForEditing] = useState(false);
  useEffect(() => {
    setUnlockedForEditing(false);
    setBulkUserId(null);
    selection.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ đặt lại khi đổi tuần
  }, [weekStart]);
  const isDayLocked = (day: string) => lockedAbsolute.includes(day.slice(0, 7)) && !unlockedForEditing;
  const everyMonthLocked = !unlockedForEditing && lockedAbsolute.length === new Set([monthA, monthB]).size;
  const [lockErrorToast, setLockErrorToast] = useState<string | null>(null);
  function showLockErrorIfApplicable(err: unknown) {
    if (err instanceof ApiError && err.code === 'WORK_SHIFT_ASSIGNMENT_MONTH_LOCKED') {
      setLockErrorToast(err.message);
      setTimeout(() => setLockErrorToast(null), 5000);
      return err.message;
    }
    return err instanceof ApiError ? err.message : 'Không lưu được. Thử lại.';
  }

  const usersQuery = useUserAccountsQuery();
  // Trang này quản lý lịch làm việc của TOÀN BỘ nhân viên (mọi bộ phận, không riêng Khoa chuyên
  // môn) — dùng GET /departments (đầy đủ, yêu cầu user_account.read) thay vì GET /departments/
  // options (chỉ Khoa participatesInQueue=true, phục vụ điều phối hàng đợi khám #064/#105) để
  // không ẩn mất các bộ phận hành chính (ví dụ "Bộ phận Lễ Tân") khỏi bộ lọc. An toàn vì trang này
  // đã giới hạn chỉ clinic_admin (Sidebar.tsx STAFF_SCHEDULE_ROLES), vốn luôn có user_account.read.
  const departmentsQuery = useDepartmentsQuery();
  const shiftsQuery = useWorkShiftsQuery();
  const listQuery = useWorkShiftAssignmentsQuery(days[0]!, days[6]!);
  const businessHoursQuery = useWorkShiftAssignmentBusinessHoursQuery();
  const createMutation = useCreateWorkShiftAssignmentMutation();
  const bulkMutation = useBulkCreateWorkShiftAssignmentsMutation();
  const deleteMutation = useDeleteWorkShiftAssignmentMutation();

  const departments = (departmentsQuery.data?.items ?? []).filter((d) => d.isActive);
  const departmentNameById = new Map((departmentsQuery.data?.items ?? []).map((d) => [d.id, d.name]));
  const trimmedSearch = search.trim().toLowerCase();
  const staff: StaffPerson[] = (usersQuery.data?.items ?? [])
    .filter((u) => !u.roleNames.includes('system_admin'))
    .filter((u) => !departmentFilter || u.departmentId === departmentFilter)
    .filter((u) => !trimmedSearch || (u.displayName ?? u.fullName).toLowerCase().includes(trimmedSearch))
    // Chỉ hiện nhân viên đã TỒN TẠI trong tuần đang xem (2026-09-03, chủ dự án phát hiện lúc dùng thử) — tránh 2 lỗi ngược chiều nhau:
    // (1) hiện tên nhân viên mới tạo ở thời điểm TRƯỚC ngày họ được tạo; (2) MẤT hẳn nhân viên đã nghỉ việc khỏi tháng họ CÒN làm.
    // Nhân viên đang hoạt động: hiện từ `createdAt` trở đi. Nhân viên đã nghỉ (`isActive=false`): CHỈ hiện tới hết tháng nghỉ (xấp xỉ bằng `updatedAt`).
    // So sánh chuỗi YYYY-MM là đủ.
    .filter((u) => {
      if (u.createdAt.slice(0, 7) > monthB) return false;
      if (!u.isActive && u.updatedAt.slice(0, 7) < monthA) return false;
      return true;
    })
    .map((u) => ({ id: u.id, name: u.displayName ?? u.fullName, subtitle: (u.departmentId && departmentNameById.get(u.departmentId)) || null }));
  const workShifts: WorkShiftItem[] = [...(shiftsQuery.data?.items ?? [])].filter((s) => s.isActive).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const items = listQuery.data?.items ?? [];
  const itemsByUserDay = buildItemsByUserDay(items);

  /** `null` = chưa cấu hình Giờ làm việc — coi như MỌI ngày đều mở. */
  const businessHours = businessHoursQuery.data?.businessHours ?? null;
  const isDayClosed = (day: string) => (businessHours ? businessHours[WEEKDAY_KEYS[weekdayIndex(day)]!] === null : false);
  /** Ngày còn thêm/xoá được: chưa khoá, và (chưa qua hoặc có quyền "Sửa lịch đã khoá" — #224). */
  const canEditDay = (day: string) => !isDayLocked(day) && (day >= today || canBypassLock);

  const loading = usersQuery.isPending || shiftsQuery.isPending || listQuery.isPending;
  const error = usersQuery.error ?? shiftsQuery.error ?? listQuery.error;

  async function handlePickerSave(shiftIds: string[]) {
    if (!picker) return;
    try {
      if (picker.dates.length === 1) {
        for (const workShiftId of shiftIds) {
          await createMutation.mutateAsync({ workShiftId, workDate: picker.dates[0]!, userId: picker.userId });
        }
      } else {
        for (const workShiftId of shiftIds) {
          await bulkMutation.mutateAsync({ workShiftId, workDates: picker.dates, userId: picker.userId });
        }
      }
    } catch (err) {
      showLockErrorIfApplicable(err);
      return;
    }
    setPicker(null);
    selection.clear();
  }

  /** Lưu hộp "Sửa người" của chế độ Theo ca: thêm người mới rồi xoá người bị bỏ chọn. Lỗi → giữ hộp mở, hiện lỗi trong hộp. */
  async function handleShiftSave(shift: WorkShiftItem, day: string, addUserIds: string[], removeItems: WorkShiftAssignmentItem[]): Promise<boolean> {
    setShiftSaveError(null);
    try {
      for (const userId of addUserIds) {
        await createMutation.mutateAsync({ workShiftId: shift.id, workDate: day, userId });
      }
      for (const item of removeItems) {
        await deleteMutation.mutateAsync({ id: item.id, version: item.version });
      }
      return true;
    } catch (err) {
      setShiftSaveError(showLockErrorIfApplicable(err));
      return false;
    }
  }

  const bulkPerson = staff.find((p) => p.id === bulkUserId);
  const selectedDays = [...selection.selectedIds].sort();
  const lockBanner =
    'flex flex-shrink-0 items-center gap-2 rounded-lg border border-l-[3px] px-3 py-2 text-[12.5px] font-medium';

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <h1 className="sr-only">Lịch làm việc nhân viên</h1>

      <div className="flex flex-shrink-0 flex-wrap items-center gap-2 px-1">
        <ScheduleViewToggle
          value={mode}
          options={[
            { value: 'staff', label: 'Theo nhân viên' },
            { value: 'shift', label: 'Theo ca' },
          ]}
          onChange={(v) => {
            setMode(v);
            setBulkUserId(null);
            selection.clear();
          }}
          ariaLabel="Cách xem lịch"
        />
        <Combobox
          id="staff-schedule-department"
          value={departmentFilter}
          onChange={setDepartmentFilter}
          options={[{ value: '', label: 'Tất cả Khoa' }, ...departments.map((d) => ({ value: d.id, label: d.name }))]}
        />
        <div className="relative">
          <MagnifyingGlass size={14} weight="bold" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm nhân viên…"
            aria-label="Tìm nhân viên"
            className="min-w-[200px] rounded-md border border-slate-300 py-1.5 pl-8 pr-2.5 text-[13px] font-medium text-slate-900 placeholder:text-slate-400"
          />
        </div>
        <div className="ml-auto flex items-center gap-2">
          <ScheduleNav
            label={formatWeekRange(days)}
            onPrev={() => setWeekStart((w) => addDays(w, -7))}
            onNext={() => setWeekStart((w) => addDays(w, 7))}
            onToday={() => setWeekStart(getWeekStart(today))}
            todayLabel="Tuần này"
            prevLabel="Tuần trước"
            nextLabel="Tuần sau"
          />
          <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => setExportOpen(true)}>
            <DownloadSimple size={14} weight="bold" aria-hidden="true" />
            Xuất Excel
          </Button>
          {/* Nhập Excel là thao tác GHI theo tháng — ẩn khi mọi tháng trong tuần đã khoá (Xuất Excel chỉ đọc, không bị ảnh hưởng). */}
          {!everyMonthLocked && (
            <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => setImportOpen(true)}>
              <UploadSimple size={14} weight="bold" aria-hidden="true" />
              Nhập Excel
            </Button>
          )}
        </div>
      </div>

      {/* "Khoá bảng ca" theo tháng — dải phẳng (đúng mockup): mỗi tháng đã khoá trong tuần một dải. Có quyền "Sửa lịch đã khoá" thì thêm nút "Sửa"; đã bấm "Sửa" thì
          dải chuyển sang trạng thái đang sửa tạm + nút "Khoá lại". Mặc định LUÔN khoá giao diện dù có quyền hay không. */}
      {!unlockedForEditing &&
        lockedAbsolute.map((m) => (
          <div key={m} className={`${lockBanner} border-amber-200 border-l-amber-500 bg-amber-50 text-amber-700`}>
            <Lock size={14} weight="bold" className="flex-shrink-0" aria-hidden="true" />
            <span className="flex-1">
              {formatMonthLabel(m)} đã khoá, chỉ người có quyền &quot;Sửa lịch đã khoá&quot; thêm được ca.
            </span>
            {canBypassLock && (
              <Button type="button" variant="secondary" className="px-3 py-1 text-xs" onClick={() => setUnlockedForEditing(true)}>
                Sửa
              </Button>
            )}
          </div>
        ))}
      {unlockedForEditing && lockedAbsolute.length > 0 && (
        <div className={`${lockBanner} border-slate-200 border-l-slate-500 bg-slate-50 text-slate-700`}>
          <Lock size={14} weight="bold" className="flex-shrink-0" aria-hidden="true" />
          <span className="flex-1">Đang chỉnh sửa lịch {lockedAbsolute.map(formatMonthLabel).join(', ')} dù đã khoá — mọi thay đổi vẫn được ghi nhận.</span>
          <Button type="button" variant="secondary" className="px-3 py-1 text-xs" onClick={() => setUnlockedForEditing(false)}>
            Khoá lại
          </Button>
        </div>
      )}
      {lockErrorToast && (
        <div className="flex flex-shrink-0 items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          {lockErrorToast}
        </div>
      )}

      {!loading && !error && workShifts.length > 0 && (
        <div className="flex flex-shrink-0 flex-wrap items-center gap-3.5 px-1 text-[12.5px] text-slate-700">
          {workShifts.map((s) => (
            <span key={s.id} className="inline-flex items-center gap-1.5">
              <i className="inline-block h-2 w-2 rounded-full" style={{ background: WORK_SHIFT_COLOR_HEX[s.color] }} />
              {s.name} <em className="not-italic tabular-nums text-slate-400">{s.startTime}–{s.endTime}</em>
            </span>
          ))}
        </div>
      )}

      {loading && (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
      )}

      {!loading && error && (
        <ErrorBanner
          message={error instanceof ApiError ? error.message : 'Không tải được lịch làm việc nhân viên.'}
          onRetry={() => {
            void usersQuery.refetch();
            void shiftsQuery.refetch();
            void listQuery.refetch();
          }}
        />
      )}

      {!loading && !error && mode === 'staff' && (
        <StaffByStaffGrid
          days={days}
          today={today}
          staff={staff}
          itemsByUserDay={itemsByUserDay}
          isDayClosed={isDayClosed}
          isDayLocked={isDayLocked}
          canBypassLock={canBypassLock}
          monthLocked={everyMonthLocked}
          bulkUserId={bulkUserId}
          bulkSelected={selection.isSelected}
          onBulkRow={(userId) => {
            setBulkUserId(userId);
            selection.clear();
          }}
          onBulkToggle={selection.toggle}
          onAdd={(userId, day) => setPicker({ userId, dates: [day] })}
          onRemove={(item) => deleteMutation.mutate({ id: item.id, version: item.version }, { onError: showLockErrorIfApplicable })}
        />
      )}

      {!loading && !error && mode === 'shift' && (
        <StaffByShiftGrid
          days={days}
          today={today}
          workShifts={workShifts}
          staff={staff}
          itemsByUserDay={itemsByUserDay}
          isDayClosed={isDayClosed}
          canEditDay={canEditDay}
          saving={createMutation.isPending || deleteMutation.isPending}
          saveError={shiftSaveError}
          onSave={handleShiftSave}
          onClearError={() => setShiftSaveError(null)}
        />
      )}

      {mode === 'staff' && bulkUserId && (
        <BulkApplyBar
          count={selection.selectedCount}
          message={`Đang chọn ngày cho ${bulkPerson?.name ?? 'nhân viên'}.`}
          actionLabel={`Áp dụng ca cho ${selection.selectedCount} ngày`}
          onApply={() => setPicker({ userId: bulkUserId, dates: selectedDays })}
          onClear={() => {
            selection.clear();
            setBulkUserId(null);
          }}
        />
      )}

      {picker && (
        <WorkShiftPickerModal
          subtitle={
            picker.dates.length === 1
              ? `Ngày ${formatDDMM(picker.dates[0]!)} — ${staff.find((p) => p.id === picker.userId)?.name ?? ''}`
              : `Áp dụng cho ${picker.dates.length} ngày đã chọn — ${staff.find((p) => p.id === picker.userId)?.name ?? ''}`
          }
          workShifts={workShifts}
          saving={createMutation.isPending || bulkMutation.isPending}
          showLockNotice={false}
          onClose={() => setPicker(null)}
          onSave={(ids) => void handlePickerSave(ids)}
        />
      )}

      {importOpen && <ImportExcelDialog defaultMonth={exportMonth} onClose={() => setImportOpen(false)} onImported={() => void listQuery.refetch()} />}
      {exportOpen && <ExportMonthDialog defaultMonth={exportMonth} onClose={() => setExportOpen(false)} />}
    </div>
  );
}

/**
 * "Lịch làm việc nhân viên" — các tab (#224/#225, mockup đã duyệt): "Lịch theo tháng" (lưới, nay điều hướng theo tuần), "Đăng ký ca" (duyệt đăng ký tháng — cần
 * `work_shift_assignment.approve`), "Đơn xin nghỉ" (cần `leave_request.read`), "Đổi ca" (lịch sử — cần `shift_swap.read` scope global). Mỗi tab có chấm số riêng.
 */
export function StaffWorkSchedulePage() {
  useBreadcrumb([{ label: 'Lịch làm việc' }, { label: 'Lịch làm việc nhân viên' }]);
  // Công tắc "Cho phép nhân viên tự đăng ký ca" TẮT → quản lý tự xếp ca, không có bước gửi/duyệt đăng ký → ẩn tab "Đăng ký ca" (#225).
  const selfScheduleEnabled = useAllowStaffSelfScheduleEnabledQuery().data?.enabled ?? true;
  const canApproveSubmission = useHasPermission('work_shift_assignment', 'approve') && selfScheduleEnabled;
  const canReadLeave = useHasPermission('leave_request', 'read');
  const canApproveLeave = useHasPermission('leave_request', 'approve');
  const canReadSwap = useDataScope('shift_swap', 'read') === 'global';
  const submissionPending = useScheduleSubmissionPendingCountQuery(canApproveSubmission).data?.count;
  const leavePending = useLeaveRequestPendingCountQuery(canApproveLeave).data?.count;
  const swapUnseen = useShiftSwapUnseenCountQuery(canReadSwap).data?.count;
  const [tab, setTab] = useState<'month' | 'submission' | 'leave' | 'swap'>('month');

  const tabs = [
    { id: 'month' as const, label: 'Lịch theo tháng' },
    ...(canApproveSubmission ? [{ id: 'submission' as const, label: 'Đăng ký ca', badge: submissionPending }] : []),
    ...(canReadLeave ? [{ id: 'leave' as const, label: 'Đơn xin nghỉ', badge: leavePending }] : []),
    ...(canReadSwap ? [{ id: 'swap' as const, label: 'Đổi ca', badge: swapUnseen }] : []),
  ];
  if (tabs.length === 1) return <StaffWeekScheduleView />;

  return (
    <div className="flex h-full flex-col">
      <div className="flex-shrink-0 px-3 pt-3">
        <TabBar tabs={tabs} active={tab} onChange={setTab} variant="underline" />
      </div>
      {tab === 'month' ? (
        <div className="min-h-0 flex-1">
          <StaffWeekScheduleView />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col p-3">
          {tab === 'submission' && <ScheduleSubmissionsPane />}
          {tab === 'leave' && <LeaveRequestsPane />}
          {tab === 'swap' && <ShiftSwapHistoryPane />}
        </div>
      )}
    </div>
  );
}
