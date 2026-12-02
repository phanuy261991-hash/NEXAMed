import { describe, expect, it } from 'vitest';
import type { WorkShiftAssignmentItem } from '@nexamed/shared';
import { buildItemsByUserDay, countUnassigned, countWorking, diffShiftAssignees, shiftAssignees, type StaffPerson } from './staff-schedule-model';

const staff: StaffPerson[] = [
  { id: 'u1', name: 'An', subtitle: null },
  { id: 'u2', name: 'Bình', subtitle: null },
  { id: 'u3', name: 'Chi', subtitle: null },
];

function item(id: string, userId: string, workDate: string, workShiftId: string): WorkShiftAssignmentItem {
  return { id, userId, workDate, workShiftId, workShiftName: workShiftId, workShiftColor: 'blue', startTime: '07:30', endTime: '11:30', canEdit: true, version: 1 };
}

const items = [item('a', 'u1', '2026-12-02', 's'), item('b', 'u1', '2026-12-02', 'c'), item('c', 'u2', '2026-12-02', 's'), item('d', 'u2', '2026-12-03', 's')];
const byUserDay = buildItemsByUserDay(items);

describe('staff-schedule-model', () => {
  it('số người làm đếm người có ít nhất 1 ca (làm 2 ca vẫn tính 1)', () => {
    expect(countWorking(staff, '2026-12-02', byUserDay)).toBe(2);
    expect(countWorking(staff, '2026-12-03', byUserDay)).toBe(1);
    expect(countWorking(staff, '2026-12-04', byUserDay)).toBe(0);
  });

  it('số người chưa có ca = tổng − số người làm', () => {
    expect(countUnassigned(staff, '2026-12-02', byUserDay)).toBe(1);
    expect(countUnassigned(staff, '2026-12-04', byUserDay)).toBe(3);
  });

  it('người làm một ca giữ thứ tự danh sách nhân viên', () => {
    const who = shiftAssignees(staff, 's', '2026-12-02', byUserDay);
    expect(who.map((w) => w.person.id)).toEqual(['u1', 'u2']);
    expect(who[0]!.item.id).toBe('a');
    expect(shiftAssignees(staff, 'c', '2026-12-02', byUserDay).map((w) => w.person.id)).toEqual(['u1']);
  });

  it('so sánh danh sách chọn: ai cần thêm, ca nào cần xoá', () => {
    const current = shiftAssignees(staff, 's', '2026-12-02', byUserDay);
    const diff = diffShiftAssignees(current, new Set(['u2', 'u3']));
    expect(diff.addUserIds).toEqual(['u3']);
    expect(diff.removeItems.map((i) => i.id)).toEqual(['a']);
    expect(diffShiftAssignees(current, new Set(['u1', 'u2']))).toEqual({ addUserIds: [], removeItems: [] });
  });
});
