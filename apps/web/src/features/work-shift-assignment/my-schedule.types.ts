import type { LeaveRequestItem, ShiftSwapItem, WorkShiftAssignmentItem, WorkShiftItem } from '@nexamed/shared';

/**
 * Trạng thái MỘT ô (ngày × ca) ở "Lịch làm việc của tôi" — trang tính một lần rồi đưa cho lưới Tuần (danh sách theo ngày) và lịch Tháng (ngăn bên)
 * để hai chế độ luôn hiển thị và cho thao tác giống nhau.
 */
export type MyCellKind =
  /** Phòng khám nghỉ ngày này (theo giờ làm việc). */
  | 'closed'
  /** Đã đăng ký (có thể đã khoá, có thể có đơn nghỉ bị từ chối). */
  | 'registered'
  | 'leavePending'
  | 'leaveApproved'
  | 'swapPending'
  /** Chưa đăng ký. `canAdd` cho biết còn đăng ký được không (ngày đã qua, tháng đã khoá/đã gửi duyệt thì không). */
  | 'empty';

export interface MyCell {
  kind: MyCellKind;
  item?: WorkShiftAssignmentItem;
  /** Ca đã đăng ký nhưng không tự sửa/xoá được (đã khoá hoặc ngày đã qua). */
  locked: boolean;
  /** Đơn nghỉ áp lên ô (mọi trạng thái; ô "registered" có thể mang đơn bị từ chối). */
  leave?: LeaveRequestItem;
  swap?: ShiftSwapItem;
  canAdd: boolean;
  canDelete: boolean;
  canRequestLeave: boolean;
  canSwap: boolean;
}

export type MyCellFor = (day: string, shift: WorkShiftItem) => MyCell;

export interface MyScheduleActions {
  register: (shiftId: string, day: string) => void;
  remove: (item: WorkShiftAssignmentItem) => void;
  requestLeave: (day: string, shiftId: string) => void;
  swap: (item: WorkShiftAssignmentItem, day: string, shift: WorkShiftItem) => void;
  withdrawLeave: (leave: LeaveRequestItem) => void;
  cancelSwap: (swap: ShiftSwapItem) => void;
}

/** Trạng thái chọn nhiều ngày — `null` khi không ở chế độ này. */
export interface MyBulkState {
  isSelected: (day: string) => boolean;
  isSelectable: (day: string) => boolean;
  toggle: (day: string) => void;
}
