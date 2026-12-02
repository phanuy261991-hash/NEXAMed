import { useEffect, useRef, useState } from 'react';
import { CheckSquare, Copy, Lock, WarningCircle } from '@phosphor-icons/react';
import type { BusinessHours, LeaveRequestItem, WorkShiftItem } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { useAuthStore } from '../auth/auth.store';
import { useDataScope, useHasPermission } from '../auth/usePermission';
import { LeaveRequestDialog } from '../leave-request/LeaveRequestDialog';
import { useLeaveRequestsQuery, useWithdrawLeaveRequestMutation } from '../leave-request/leave-request.queries';
import { IncomingShiftSwapDialog } from '../shift-swap/IncomingShiftSwapDialog';
import { ShiftSwapDialog, type SwapSourceAssignment } from '../shift-swap/ShiftSwapDialog';
import { useCancelShiftSwapMutation, useShiftSwapIncomingCountQuery, useShiftSwapsQuery } from '../shift-swap/shift-swap.queries';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useRowSelection } from '../../shared/hooks/useRowSelection';
import { useAllowStaffSelfScheduleEnabledQuery, useWorkShiftsQuery } from '../clinic/clinic.queries';
import { MyMonthCalendar } from './MyMonthCalendar';
import { MyWeekDayList } from './MyWeekDayList';
import { WorkShiftPickerModal } from './WorkShiftPickerModal';
import type { MyBulkState, MyCell, MyScheduleActions } from './my-schedule.types';
import { BulkApplyBar, ScheduleKpiLine, ScheduleNav, ScheduleViewToggle } from './schedule-controls';
import { addDays, formatDDMM, formatWeekRange, getMonthRange, getTodayDateString, getWeekStart, weekDays, weekdayIndex } from './schedule-dates';
import { addMonthsToMonthString as addMonths, formatMinutesAsHours, formatMonthLabel, isMonthOpenForSelfRegistration, resolveMonthBanner } from './schedule-month';
import { useScheduleSubmissionsQuery, useSubmitScheduleSubmissionMutation } from './schedule-submission.queries';
import { formatHours, hoursBetween } from './shift-appearance';
import {
  useBulkCreateWorkShiftAssignmentsMutation,
  useCopyWorkShiftAssignmentsMutation,
  useCreateWorkShiftAssignmentMutation,
  useDeleteWorkShiftAssignmentMutation,
  useWorkShiftAssignmentBusinessHoursQuery,
  useWorkShiftAssignmentMonthLockStatusQuery,
  useWorkShiftAssignmentsQuery,
} from './work-shift-assignment.queries';

/** `days[i]` (Thứ 2 → CN) khớp đúng thứ tự khoá của `BusinessHours` (`clinic.ts`). */
const WEEKDAY_KEYS: (keyof BusinessHours)[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

/**
 * "Lịch làm việc của tôi" (Giai đoạn 2 của #101) — MỌI nhân viên tự đăng ký ca cho chính mình. Thiết kế lại 01/12/2026 theo mockup "Lưới đăng ký ca" bản gộp:
 * Tuần = danh sách theo ngày (mỗi ngày một dòng, mỗi ca một nút), Tháng = lịch + ngăn bên theo ngày đang chọn. Chip đã đăng ký HÔM NAY (`canEdit=true`) xoá được;
 * ca từ hôm trước trở về trước khoá (icon khoá), chỉ quản lý sửa được qua "Lịch làm việc nhân viên".
 */
export function MyWorkSchedulePage() {
  useBreadcrumb([{ label: 'Lịch làm việc' }, { label: 'Lịch làm việc của tôi' }]);

  const today = getTodayDateString();
  const [weekStart, setWeekStart] = useState(() => getWeekStart(today));
  const days = weekDays(weekStart);

  const [view, setView] = useState<'week' | 'month'>('week');
  const [monthAnchor, setMonthAnchor] = useState(() => today.slice(0, 7));
  const [monthFrom, monthTo] = getMonthRange(monthAnchor);

  const [bulkMode, setBulkMode] = useState(false);
  const [pickerFor, setPickerFor] = useState<string[] | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  // "Đơn xin nghỉ" (#224): hộp xin nghỉ đang mở (ngày + ca vừa bấm).
  const [leaveDialog, setLeaveDialog] = useState<{ date: string; shiftId: string } | null>(null);
  // "Đổi ca" (#225): ca đang mở hộp đổi ca, hộp "Yêu cầu đổi ca" của người nhận.
  const [swapSource, setSwapSource] = useState<SwapSourceAssignment | null>(null);
  const [showIncoming, setShowIncoming] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const selection = useRowSelection(days);

  const ownUserId = useAuthStore((s) => s.user?.id);

  // "Cấu hình chung" — mặc định `true` trong lúc tải (đúng mặc định backend), tránh nút tự đăng
  // ký nháy ẩn/hiện lúc mới vào trang trước khi query trả về.
  const selfScheduleQuery = useAllowStaffSelfScheduleEnabledQuery();
  const selfScheduleEnabled = selfScheduleQuery.data?.enabled ?? true;

  // "Khoá bảng ca" theo tháng (2026-09-03) — Tuần có thể trải 2 tháng liền kề, nên luôn gọi đúng 2
  // hook cố định (React Query tự dedupe cache key trùng nhau khi cả 2 cùng 1 tháng, đúng lúc ở
  // Tháng hoặc Tuần nằm gọn trong 1 tháng). Chỉ dùng để ẨN/HIỆN nút trước — enforcement thật vẫn ở
  // server (`canEdit` từng dòng + lỗi 409 khi bấm thử, phòng trường hợp biên qua nửa đêm).
  const monthsInView: [string, string] = view === 'week' ? [days[0]!.slice(0, 7), days[6]!.slice(0, 7)] : [monthAnchor, monthAnchor];
  const lockStatusAQuery = useWorkShiftAssignmentMonthLockStatusQuery(monthsInView[0]);
  const lockStatusBQuery = useWorkShiftAssignmentMonthLockStatusQuery(monthsInView[1]);
  const canBypassLock = lockStatusAQuery.data?.canBypass ?? lockStatusBQuery.data?.canBypass ?? false;
  const lockedMonths = new Set<string>();
  if (lockStatusAQuery.data?.locked) lockedMonths.add(monthsInView[0]);
  if (lockStatusBQuery.data?.locked) lockedMonths.add(monthsInView[1]);
  // Có quyền `unlock` KHÔNG tự động mở khoá giao diện — phải bấm "Sửa" mới lộ nút thao tác (chốt
  // qua phản hồi trực tiếp chủ dự án, 2026-09-03). Reset về đóng khi đổi tháng/tuần/chế độ xem.
  const [unlockedForEditing, setUnlockedForEditing] = useState(false);
  useEffect(() => setUnlockedForEditing(false), [view, monthAnchor, weekStart]);
  const monthAnchorLockedAbsolute = lockedMonths.has(monthAnchor);
  const monthAnchorLocked = monthAnchorLockedAbsolute && !unlockedForEditing;
  // Ẩn toolbar "Chọn nhiều ngày"/"Sao chép..." khi TOÀN BỘ tháng đang xem đã khoá (Tháng: đúng 1
  // tháng; Tuần trải 2 tháng: chỉ ẩn khi CẢ HAI đều khoá — còn ngày nào mở thì vẫn hữu ích).
  const toolbarLocked = !unlockedForEditing && monthsInView.every((m) => lockedMonths.has(m));
  const [lockErrorToast, setLockErrorToast] = useState<string | null>(null);
  function showLockErrorIfApplicable(err: unknown) {
    if (err instanceof ApiError && err.code === 'WORK_SHIFT_ASSIGNMENT_MONTH_LOCKED') {
      setLockErrorToast(err.message);
      setTimeout(() => setLockErrorToast(null), 5000);
    }
  }

  const shiftsQuery = useWorkShiftsQuery();
  // `userId` bắt buộc truyền tường minh: với actor có data_scope `global` (vd. clinic_admin),
  // bỏ trống sẽ khiến backend không lọc gì và trả về ca của TOÀN BỘ nhân viên thay vì "của tôi".
  const listQuery = useWorkShiftAssignmentsQuery(view === 'week' ? days[0]! : monthFrom, view === 'week' ? days[6]! : monthTo, ownUserId);
  const businessHoursQuery = useWorkShiftAssignmentBusinessHoursQuery();
  const canReadLeave = useHasPermission('leave_request', 'read');
  const canCreateLeave = useHasPermission('leave_request', 'create');
  // Cùng lý do `userId` ở `listQuery`: scope global (clinic_admin) bỏ trống sẽ lấy đơn của cả phòng khám.
  const leaveQuery = useLeaveRequestsQuery(
    { from: view === 'week' ? days[0]! : monthFrom, to: view === 'week' ? days[6]! : monthTo, userId: ownUserId },
    canReadLeave && !!ownUserId,
  );
  const withdrawMutation = useWithdrawLeaveRequestMutation();

  // "Duyệt đăng ký ca theo tháng" (#225) — nhân viên (scope personal) tự đăng ký CHỈ tháng sau, khi bảng tháng còn
  // Nháp; Gửi duyệt cả tháng → Chờ duyệt → Đã duyệt (khoá, chỉ xin nghỉ/đổi ca). Scope global (quản lý) không bị ràng buộc.
  const isStaffScope = useDataScope('work_shift_assignment', 'create') === 'personal';
  const submissionsQuery = useScheduleSubmissionsQuery({ userId: ownUserId }, !!ownUserId && selfScheduleEnabled && isStaffScope);
  const submissionByMonth = new Map((submissionsQuery.data?.items ?? []).map((r) => [r.month, r]));
  const submitMutation = useSubmitScheduleSubmissionMutation();
  function monthStatus(month: string): 'DRAFT' | 'SUBMITTED' | 'APPROVED' {
    return submissionByMonth.get(month)?.status ?? 'DRAFT';
  }
  /** Tháng này nhân viên còn tự thêm/xoá ca được không (quản lý luôn `true`, việc còn lại server kiểm). */
  function monthEditable(month: string): boolean {
    if (!isStaffScope) return true;
    return selfScheduleEnabled && isMonthOpenForSelfRegistration(month, today) && monthStatus(month) === 'DRAFT';
  }
  const statusMonth = view === 'month' ? monthAnchor : days[3]!.slice(0, 7);
  const statusRow = submissionByMonth.get(statusMonth);
  const showStatusBanner = isStaffScope && selfScheduleEnabled && (isMonthOpenForSelfRegistration(statusMonth, today) || statusRow !== undefined);
  const monthBanner = resolveMonthBanner(monthStatus(statusMonth), statusRow?.returnReason, isMonthOpenForSelfRegistration(statusMonth, today));
  const MONTH_BADGE_BG = { emerald: 'bg-emerald-500', amber: 'bg-amber-500', rose: 'bg-rose-600', slate: 'bg-slate-500' } as const;

  // "Đổi ca" (#225): yêu cầu đang chờ (của mình gửi hoặc gửi cho mình) + số yêu cầu chờ MÌNH xác nhận.
  const canCreateSwap = useHasPermission('shift_swap', 'create');
  const swapsQuery = useShiftSwapsQuery({ status: 'PENDING' }, canCreateSwap);
  const pendingSwapByAssignment = new Map(
    (swapsQuery.data?.items ?? []).filter((sw) => sw.requesterId === ownUserId).map((sw) => [sw.requesterAssignment.assignmentId, sw]),
  );
  const incomingSwapCountQuery = useShiftSwapIncomingCountQuery(canCreateSwap);
  const incomingSwapCount = incomingSwapCountQuery.data?.count ?? 0;
  // Toast khi có yêu cầu đổi ca MỚI gửi tới lúc đang mở trang (nhịp 30 giây của query) — lần nạp đầu chỉ ghi nhận mốc,
  // không báo (banner "Có N yêu cầu..." bên dưới đã đủ cho yêu cầu có từ trước).
  const seenIncomingCountRef = useRef<number | null>(null);
  useEffect(() => {
    if (incomingSwapCountQuery.data === undefined) return;
    const count = incomingSwapCountQuery.data.count;
    if (seenIncomingCountRef.current !== null && count > seenIncomingCountRef.current) {
      setToast('Bạn có yêu cầu đổi ca mới đang chờ xác nhận.');
      setTimeout(() => setToast(null), 6000);
    }
    seenIncomingCountRef.current = count;
  }, [incomingSwapCountQuery.data]);
  const cancelSwapMutation = useCancelShiftSwapMutation();
  const createMutation = useCreateWorkShiftAssignmentMutation();
  const bulkMutation = useBulkCreateWorkShiftAssignmentsMutation();
  const copyMutation = useCopyWorkShiftAssignmentsMutation();
  const deleteMutation = useDeleteWorkShiftAssignmentMutation();

  const workShifts = [...(shiftsQuery.data?.items ?? [])].sort((a, b) => a.startTime.localeCompare(b.startTime));
  const items = listQuery.data?.items ?? [];
  const itemsByDay = new Map<string, typeof items>();
  for (const item of items) {
    const list = itemsByDay.get(item.workDate) ?? [];
    list.push(item);
    itemsByDay.set(item.workDate, list);
  }

  /** Đơn nghỉ áp lên ô (ngày × ca): đã duyệt > chờ duyệt > từ chối gần nhất. Nghỉ cả ngày (`workShiftId=null`) phủ mọi ca. */
  function leaveForCell(day: string, shiftId: string): LeaveRequestItem | undefined {
    const candidates = (leaveQuery.data?.items ?? []).filter((l) => l.leaveDate === day && (l.workShiftId === shiftId || l.workShiftId === null));
    return (
      candidates.find((l) => l.status === 'APPROVED') ??
      candidates.find((l) => l.status === 'PENDING') ??
      candidates.find((l) => l.status === 'REJECTED')
    );
  }

  const loading = shiftsQuery.isPending || listQuery.isPending;
  const error = shiftsQuery.error ?? listQuery.error;

  /** `null` = chưa cấu hình Giờ làm việc — coi như MỌI ngày đều mở (không suy diễn "Nghỉ" khi
   * không có dữ liệu thật, giữ đúng hành vi hiện có: mọi ngày đều cho đăng ký). */
  const businessHours = businessHoursQuery.data?.businessHours ?? null;
  function isDayClosed(day: string): boolean {
    if (!businessHours) return false;
    return businessHours[WEEKDAY_KEYS[weekdayIndex(day)]!] === null;
  }

  // "Đã đăng ký N/M ca" (chế độ Tuần) — M = tổng số Ô CA KHẢ DỤNG trong tuần (số loại ca ×
  // số ngày phòng khám MỞ CỬA), không phải chỉ tiêu cấu hình riêng (chưa có khái niệm này ở v1).
  const openDayCount = days.filter((d) => !isDayClosed(d)).length;
  const availableSlotCount = workShifts.length * openDayCount;
  const registeredCount = items.length;
  const registeredHours = items.reduce((sum, item) => sum + hoursBetween(item.startTime, item.endTime), 0);
  const registeredPercent = availableSlotCount > 0 ? (registeredCount / availableSlotCount) * 100 : 0;

  /** Trạng thái một ô (ngày × ca) — dùng chung cho lưới Tuần và lịch Tháng. */
  function cellFor(day: string, shift: WorkShiftItem): MyCell {
    const base = { locked: false, canAdd: false, canDelete: false, canRequestLeave: false, canSwap: false };
    if (isDayClosed(day)) return { ...base, kind: 'closed' };
    const dayLocked = lockedMonths.has(day.slice(0, 7)) && !unlockedForEditing;
    const item = (itemsByDay.get(day) ?? []).find((it) => it.workShiftId === shift.id);
    if (!item) {
      // Ngày đã qua không đăng ký được (chốt 2026-10-09, #224) — server cũng chặn.
      const canAdd = !bulkMode && selfScheduleEnabled && !dayLocked && day >= today && monthEditable(day.slice(0, 7));
      return { ...base, kind: 'empty', canAdd };
    }
    const leave = leaveForCell(day, shift.id);
    const swap = pendingSwapByAssignment.get(item.id);
    const common = {
      item,
      leave,
      swap,
      locked: !item.canEdit || dayLocked,
      canAdd: false,
      canDelete: item.canEdit && selfScheduleEnabled && !dayLocked,
      canRequestLeave: canCreateLeave && day >= today,
      canSwap: canCreateSwap && day >= today && !item.canEdit && !swap,
    };
    if (leave?.status === 'APPROVED') return { ...common, kind: 'leaveApproved' };
    if (leave?.status === 'PENDING') return { ...common, kind: 'leavePending' };
    if (swap) return { ...common, kind: 'swapPending' };
    return { ...common, kind: 'registered' };
  }

  const actions: MyScheduleActions = {
    register: (shiftId, day) => void handleQuickRegister(shiftId, day),
    remove: (item) => deleteMutation.mutate({ id: item.id, version: item.version }, { onError: showLockErrorIfApplicable }),
    requestLeave: (day, shiftId) => setLeaveDialog({ date: day, shiftId }),
    swap: (item, day, shift) =>
      setSwapSource({ assignmentId: item.id, workDate: day, workShiftName: shift.name, startTime: shift.startTime, endTime: shift.endTime }),
    withdrawLeave: (leave) => withdrawMutation.mutate({ id: leave.id, version: leave.version }),
    cancelSwap: (swap) => cancelSwapMutation.mutate({ id: swap.id, version: swap.version }),
  };

  /** Chỉ chọn được ngày còn đăng ký được (chưa qua, tháng chưa khoá, nhân viên còn sửa được bảng tháng, phòng khám mở cửa). */
  function isBulkSelectable(day: string): boolean {
    const dayLocked = lockedMonths.has(day.slice(0, 7)) && !unlockedForEditing;
    return !dayLocked && day >= today && monthEditable(day.slice(0, 7)) && !isDayClosed(day);
  }
  const bulk: MyBulkState | null = bulkMode ? { isSelected: selection.isSelected, isSelectable: isBulkSelectable, toggle: selection.toggle } : null;
  const selectedDays = [...selection.selectedIds].sort();

  async function applyShifts(dates: string[], shiftIds: string[]): Promise<boolean> {
    try {
      if (dates.length === 1) {
        for (const workShiftId of shiftIds) {
          await createMutation.mutateAsync({ workShiftId, workDate: dates[0]! });
        }
      } else {
        for (const workShiftId of shiftIds) {
          await bulkMutation.mutateAsync({ workShiftId, workDates: dates });
        }
      }
    } catch (err) {
      showLockErrorIfApplicable(err);
      return false;
    }
    return true;
  }

  async function handlePickerSave(shiftIds: string[]) {
    if (!pickerFor) return;
    if (!(await applyShifts(pickerFor, shiftIds))) return;
    setPickerFor(null);
    selection.clear();
  }

  async function handleApplyMonthBulk(shiftIds: string[]) {
    if (await applyShifts(selectedDays, shiftIds)) selection.clear();
  }

  /** Đăng ký NHANH đúng 1 ô (ca × ngày) — không cần mở `WorkShiftPickerModal` vì đã biết chính xác ca của nút đang bấm. */
  async function handleQuickRegister(workShiftId: string, workDate: string) {
    try {
      await createMutation.mutateAsync({ workShiftId, workDate });
    } catch (err) {
      showLockErrorIfApplicable(err);
    }
  }

  async function handleSubmitMonth(month: string) {
    setSubmitError(null);
    try {
      await submitMutation.mutateAsync({ month });
      setToast(`Đã gửi duyệt ${formatMonthLabel(month).toLowerCase()}.`);
      setTimeout(() => setToast(null), 4000);
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : 'Gửi duyệt thất bại, vui lòng thử lại.');
    }
  }

  function showCopyToast(result: { createdCount: number; skippedCount: number }) {
    setToast(`Đã sao chép ${result.createdCount} ca, bỏ qua ${result.skippedCount} ca đã có sẵn.`);
    setTimeout(() => setToast(null), 4000);
  }
  async function handleCopyWeek() {
    try {
      showCopyToast(await copyMutation.mutateAsync({ mode: 'week', fromWeekStart: addDays(weekStart, -7), toWeekStart: weekStart }));
    } catch (err) {
      showLockErrorIfApplicable(err);
    }
  }
  /** `targetMonth` — tháng ĐÍCH nhận ca sao chép (nguồn luôn là tháng liền trước). */
  async function handleCopyMonth(targetMonth: string) {
    try {
      showCopyToast(await copyMutation.mutateAsync({ mode: 'month', fromMonth: addMonths(targetMonth, -1), toMonth: targetMonth }));
    } catch (err) {
      showLockErrorIfApplicable(err);
    }
  }

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <h1 className="sr-only">Lịch làm việc của tôi</h1>

      <div className="flex flex-shrink-0 flex-wrap items-center gap-2 px-1">
        <ScheduleViewToggle
          value={view}
          options={[
            { value: 'week', label: 'Tuần' },
            { value: 'month', label: 'Tháng' },
          ]}
          onChange={(v) => {
            setView(v);
            setBulkMode(false);
            selection.clear();
          }}
          ariaLabel="Chế độ xem lịch"
        />
        {view === 'week' ? (
          <ScheduleNav
            label={formatWeekRange(days)}
            onPrev={() => setWeekStart((w) => addDays(w, -7))}
            onNext={() => setWeekStart((w) => addDays(w, 7))}
            onToday={() => setWeekStart(getWeekStart(today))}
            todayLabel="Tuần này"
            prevLabel="Tuần trước"
            nextLabel="Tuần sau"
          />
        ) : (
          <ScheduleNav
            label={formatMonthLabel(monthAnchor)}
            onPrev={() => setMonthAnchor((m) => addMonths(m, -1))}
            onNext={() => setMonthAnchor((m) => addMonths(m, 1))}
            onToday={() => setMonthAnchor(today.slice(0, 7))}
            todayLabel="Tháng này"
            prevLabel="Tháng trước"
            nextLabel="Tháng sau"
          />
        )}

        {selfScheduleEnabled && !toolbarLocked && monthsInView.some((m) => monthEditable(m)) && (
          <div className="ml-auto flex items-center gap-2">
            <Button
              type="button"
              variant={bulkMode ? 'primary' : 'secondary'}
              className="px-3 py-1.5 text-[13px]"
              onClick={() => {
                setBulkMode((b) => !b);
                selection.clear();
              }}
            >
              <CheckSquare size={14} weight="bold" aria-hidden="true" />
              {bulkMode ? 'Thoát chọn nhiều ngày' : 'Chọn nhiều ngày'}
            </Button>
            {!bulkMode && (
              <Button
                type="button"
                variant="secondary"
                className="px-3 py-1.5 text-[13px]"
                onClick={() => void (view === 'week' ? handleCopyWeek() : handleCopyMonth(monthAnchor))}
              >
                <Copy size={14} weight="bold" aria-hidden="true" />
                {view === 'week' ? 'Sao chép tuần trước' : 'Sao chép tháng trước'}
              </Button>
            )}
          </div>
        )}
      </div>

      {/* "Đổi ca" (#225): có yêu cầu đang chờ MÌNH xác nhận. */}
      {incomingSwapCount > 0 && (
        <div className="flex flex-shrink-0 items-center gap-2.5 rounded-md bg-amber-500 px-3.5 py-2.5 text-white shadow-sm">
          <span className="flex-1 text-[13px] font-semibold">Có {incomingSwapCount} yêu cầu đổi ca đang chờ bạn xác nhận.</span>
          <Button type="button" variant="secondary" className="px-3.5 py-1.5 text-xs font-semibold" onClick={() => setShowIncoming(true)}>
            Xem yêu cầu
          </Button>
        </div>
      )}

      {/* "Duyệt đăng ký ca theo tháng" (#225) — trạng thái bảng tháng + Gửi duyệt cả tháng. */}
      {showStatusBanner && (
        <div className="flex flex-shrink-0 flex-col gap-2">
          <div className="flex items-center gap-2 px-1">
            <span className="text-[13px] font-semibold text-slate-700">{formatMonthLabel(statusMonth)}</span>
            <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white ${MONTH_BADGE_BG[monthBanner.tone]}`}>{monthBanner.label}</span>
          </div>
          {monthBanner.banner === 'RETURNED' && statusRow?.returnReason && (
            <div className="flex items-center gap-2.5 rounded-md bg-rose-600 px-3.5 py-2.5 text-white shadow-sm">
              <span className="flex-1 text-[13px] font-semibold">
                {formatMonthLabel(statusMonth)} bị trả lại: &quot;{statusRow.returnReason}&quot; Bạn sửa lại rồi gửi duyệt lần nữa.
              </span>
              <Button
                type="button"
                variant="secondary"
                className="px-3.5 py-1.5 text-xs font-semibold"
                loading={submitMutation.isPending}
                onClick={() => void handleSubmitMonth(statusMonth)}
              >
                Gửi duyệt cả tháng
              </Button>
            </div>
          )}
          {monthBanner.banner === 'DRAFT_OPEN' && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-md border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-sm text-blue-900">
              <span className="min-w-0 flex-1">
                <span className="font-semibold">Đăng ký {formatMonthLabel(statusMonth).toLowerCase()}.</span> Bạn chỉ đăng ký được cho tháng chưa tới. Đăng ký xong bấm <strong>Gửi duyệt cả tháng</strong>; sau khi gửi bạn không tự sửa hoặc xoá ca được nữa.
              </span>
              <Button type="button" className="px-3.5 py-1.5 text-xs font-semibold" loading={submitMutation.isPending} onClick={() => void handleSubmitMonth(statusMonth)}>
                Gửi duyệt cả tháng
              </Button>
            </div>
          )}
          {monthBanner.banner === 'SUBMITTED' && statusRow && (
            <div className="flex items-center gap-2.5 rounded-md bg-amber-500 px-3.5 py-2.5 text-white shadow-sm">
              <span className="flex-1 text-[13px] font-semibold">
                Đã gửi duyệt — {statusRow.shiftCount} ca, {formatMinutesAsHours(statusRow.totalMinutes)} giờ. Đang chờ Quản lý phòng khám duyệt, trong lúc này không sửa hoặc xoá ca được.
              </span>
            </div>
          )}
          {monthBanner.banner === 'APPROVED' && (
            <p className="px-1 text-xs text-slate-500">Lịch đã duyệt không sửa hoặc xoá trực tiếp. Chỉ xin nghỉ hoặc đổi ca.</p>
          )}
          {submitError && <p className="px-1 text-xs font-medium text-rose-600">{submitError}</p>}
        </div>
      )}

      {/* Trạng thái cấu hình, không phải lỗi/cảnh báo khẩn — chú thích gọn màu trung tính, không
          bọc khung banner đầy màu (chốt 2026-09-03, phản hồi trực tiếp chủ dự án). */}
      {!selfScheduleEnabled && (
        <p className="flex flex-shrink-0 items-center gap-1.5 px-1 text-xs text-slate-400">
          <Lock size={12} weight="bold" aria-hidden="true" />
          Đăng ký lịch cá nhân đang tắt — lịch làm việc được lấy từ lịch nhân viên do quản lý phân công.
        </p>
      )}

      {/* "Khoá bảng ca" theo tháng — chỉ hiện ở chế độ Tháng (đúng scenario chủ dự án nêu: xem lại
          tháng trước). Nền ĐẶC (không nhạt, đúng #106) để gây chú ý. 3 biến thể như
          `StaffWorkSchedulePage.tsx`: (1) khoá, không có quyền mở → chỉ báo; (2) khoá, có quyền
          nhưng CHƯA bấm "Sửa" → cùng cảnh báo + nút "Sửa"; (3) đã bấm "Sửa" → dải nhắc đang sửa tạm
          + nút "Khoá lại". Mặc định LUÔN khoá giao diện dù có quyền hay không. */}
      {view === 'month' && monthAnchorLocked && (
        <div className="flex flex-shrink-0 items-center gap-2.5 rounded-md bg-amber-500 px-3.5 py-2.5 text-white shadow-sm">
          <WarningCircle size={18} weight="fill" className="flex-shrink-0" aria-hidden="true" />
          <span className="flex-1 text-[13px] font-semibold">
            Lịch làm việc {formatMonthLabel(monthAnchor)} đã khoá (đã qua ngày chốt bảng ca)
            {!canBypassLock && ' — liên hệ người có quyền "Sửa lịch đã khoá" để mở khoá.'}
          </span>
          {canBypassLock && (
            <Button
              type="button"
              variant="secondary"
              className="px-3.5 py-1.5 text-xs font-semibold transition-colors active:bg-amber-100 active:text-amber-800"
              onClick={() => setUnlockedForEditing(true)}
            >
              Sửa
            </Button>
          )}
        </div>
      )}
      {view === 'month' && monthAnchorLockedAbsolute && !monthAnchorLocked && (
        <div className="flex flex-shrink-0 items-center gap-2.5 rounded-md bg-slate-700 px-3.5 py-2.5 text-white shadow-sm">
          <Lock size={16} weight="bold" className="flex-shrink-0" aria-hidden="true" />
          <span className="flex-1 text-[13px] font-semibold">
            Đang chỉnh sửa lịch {formatMonthLabel(monthAnchor)} dù đã khoá — mọi thay đổi vẫn được ghi nhận.
          </span>
          <Button
            type="button"
            variant="secondary"
            className="px-3.5 py-1.5 text-xs font-semibold transition-colors active:bg-slate-200 active:text-slate-900"
            onClick={() => setUnlockedForEditing(false)}
          >
            Khoá lại
          </Button>
        </div>
      )}

      {toast && (
        <div className="flex flex-shrink-0 items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
          {toast}
        </div>
      )}

      {/* Phòng trường hợp biên (khoá xảy ra đúng lúc đang mở trang, hoặc nút chưa kịp ẩn) — banner
          đã che phần lớn trường hợp, đây chỉ là lưới an toàn thứ hai khi thao tác thật sự bị 409. */}
      {lockErrorToast && (
        <div className="flex flex-shrink-0 items-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          {lockErrorToast}
        </div>
      )}

      {loading && (
        <div className="space-y-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      )}

      {!loading && error && (
        <ErrorBanner
          message={error instanceof ApiError ? error.message : 'Không tải được lịch làm việc.'}
          onRetry={() => {
            void shiftsQuery.refetch();
            void listQuery.refetch();
          }}
        />
      )}

      {!loading && !error && view === 'week' && (
        <>
          <ScheduleKpiLine
            label="Đã đăng ký tuần này"
            registeredText={`${registeredCount}/${availableSlotCount} ca`}
            hoursText={`${formatHours(registeredHours)} giờ`}
            percent={registeredPercent}
          />
          <MyWeekDayList days={days} today={today} workShifts={workShifts} isDayClosed={isDayClosed} cellFor={cellFor} actions={actions} bulk={bulk} />
          {bulkMode && (
            <BulkApplyBar
              count={selection.selectedCount}
              message="Bấm vào dòng ngày để chọn, rồi chọn ca cần áp dụng."
              actionLabel={`Áp dụng ca cho ${selection.selectedCount} ngày`}
              onApply={() => setPickerFor(selectedDays)}
              onClear={selection.clear}
            />
          )}
        </>
      )}

      {!loading && !error && view === 'month' && (
        <MyMonthCalendar
          key={monthAnchor}
          month={monthAnchor}
          today={today}
          workShifts={workShifts}
          items={items}
          isDayClosed={isDayClosed}
          cellFor={cellFor}
          actions={actions}
          bulk={bulk}
          bulkDays={selectedDays}
          applying={createMutation.isPending || bulkMutation.isPending}
          onApplyBulk={(shiftIds) => void handleApplyMonthBulk(shiftIds)}
          onClearBulk={selection.clear}
        />
      )}

      {swapSource && (
        <ShiftSwapDialog
          source={swapSource}
          onClose={() => setSwapSource(null)}
          onDone={() => {
            setSwapSource(null);
            setToast('Đã gửi yêu cầu đổi ca, đang chờ đồng nghiệp xác nhận.');
            setTimeout(() => setToast(null), 4000);
          }}
        />
      )}
      {showIncoming && <IncomingShiftSwapDialog onClose={() => setShowIncoming(false)} />}

      {leaveDialog && (
        <LeaveRequestDialog
          date={leaveDialog.date}
          initialShiftId={leaveDialog.shiftId}
          onClose={() => setLeaveDialog(null)}
          onDone={() => {
            setLeaveDialog(null);
            setToast('Đã gửi đơn xin nghỉ, đang chờ duyệt.');
            setTimeout(() => setToast(null), 4000);
          }}
        />
      )}

      {pickerFor && (
        <WorkShiftPickerModal
          subtitle={pickerFor.length === 1 ? `Ngày ${formatDDMM(pickerFor[0]!)}` : `Áp dụng cho ${pickerFor.length} ngày đã chọn`}
          workShifts={workShifts}
          saving={createMutation.isPending || bulkMutation.isPending}
          showLockNotice
          onClose={() => setPickerFor(null)}
          onSave={(ids) => void handlePickerSave(ids)}
        />
      )}
    </div>
  );
}
