import type { WorkShiftAssignmentItem } from '@nexamed/shared';

/**
 * Phần thuần của "Lịch làm việc nhân viên" (thiết kế lại 01/12/2026): gom ca theo nhân viên × ngày, đếm số người làm mỗi ngày, danh sách người của một ca.
 * Không phụ thuộc React để test được.
 */

export interface StaffPerson {
  id: string;
  name: string;
  /** Khoa/bộ phận hiện dưới tên (có thể trống). */
  subtitle: string | null;
}

export type ItemsByUserDay = Map<string, WorkShiftAssignmentItem[]>;

export function userDayKey(userId: string, day: string): string {
  return `${userId}|${day}`;
}

export function buildItemsByUserDay(items: readonly WorkShiftAssignmentItem[]): ItemsByUserDay {
  const map: ItemsByUserDay = new Map();
  for (const item of items) {
    const key = userDayKey(item.userId, item.workDate);
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  return map;
}

/** Số nhân viên có ÍT NHẤT 1 ca trong ngày (người làm 2 ca vẫn tính 1). */
export function countWorking(staff: readonly StaffPerson[], day: string, itemsByUserDay: ItemsByUserDay): number {
  return staff.filter((p) => (itemsByUserDay.get(userDayKey(p.id, day))?.length ?? 0) > 0).length;
}

/** Số nhân viên CHƯA có ca nào trong ngày. */
export function countUnassigned(staff: readonly StaffPerson[], day: string, itemsByUserDay: ItemsByUserDay): number {
  return staff.length - countWorking(staff, day, itemsByUserDay);
}

/** Những người làm một ca trong một ngày, kèm ca đăng ký của họ (để xoá khi bỏ chọn). Giữ thứ tự của `staff`. */
export function shiftAssignees(
  staff: readonly StaffPerson[],
  shiftId: string,
  day: string,
  itemsByUserDay: ItemsByUserDay,
): { person: StaffPerson; item: WorkShiftAssignmentItem }[] {
  const out: { person: StaffPerson; item: WorkShiftAssignmentItem }[] = [];
  for (const person of staff) {
    const item = itemsByUserDay.get(userDayKey(person.id, day))?.find((it) => it.workShiftId === shiftId);
    if (item) out.push({ person, item });
  }
  return out;
}

/** So danh sách chọn mới với hiện tại: ai cần thêm, ca nào cần xoá. */
export function diffShiftAssignees(
  current: readonly { person: StaffPerson; item: WorkShiftAssignmentItem }[],
  checkedUserIds: ReadonlySet<string>,
): { addUserIds: string[]; removeItems: WorkShiftAssignmentItem[] } {
  const currentIds = new Set(current.map((c) => c.person.id));
  return {
    addUserIds: [...checkedUserIds].filter((id) => !currentIds.has(id)),
    removeItems: current.filter((c) => !checkedUserIds.has(c.person.id)).map((c) => c.item),
  };
}
