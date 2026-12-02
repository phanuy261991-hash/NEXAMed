import { useMemo, useState } from 'react';
import type { WorkShiftAssignmentItem, WorkShiftItem } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { WORK_SHIFT_COLOR_HEX } from '../clinic/WorkShiftFormModal';
import { formatWeekdayDate } from './schedule-month';
import { personInitials, shiftAvatarStyle } from './shift-appearance';
import { InitialsAvatar } from './staff-grid-parts';
import { diffShiftAssignees, type StaffPerson } from './staff-schedule-model';

const WIDTH = 250;
const APPROX_HEIGHT = 340;

/**
 * Hộp thêm/bớt người trong MỘT ca của MỘT ngày (chế độ "Theo ca", hướng 3 đã duyệt): ô tìm, danh sách nhân viên có ô chọn, Huỷ/Lưu.
 * Đặt theo toạ độ màn hình (fixed) từ ô được bấm để không bị khung cuộn của lưới cắt; hết chỗ phía dưới thì mở lên trên.
 */
export function ShiftStaffPopover({
  shift,
  day,
  anchor,
  staff,
  current,
  saving,
  error,
  onClose,
  onSave,
}: {
  shift: WorkShiftItem;
  day: string;
  anchor: DOMRect;
  staff: StaffPerson[];
  current: { person: StaffPerson; item: WorkShiftAssignmentItem }[];
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (addUserIds: string[], removeItems: WorkShiftAssignmentItem[]) => void;
}) {
  const [checked, setChecked] = useState<Set<string>>(() => new Set(current.map((c) => c.person.id)));
  const [query, setQuery] = useState('');
  const hex = WORK_SHIFT_COLOR_HEX[shift.color];
  const diff = useMemo(() => diffShiftAssignees(current, checked), [current, checked]);
  const changed = diff.addUserIds.length + diff.removeItems.length > 0;
  const q = query.trim().toLowerCase();
  const visible = q ? staff.filter((p) => p.name.toLowerCase().includes(q)) : staff;

  const left = Math.max(8, Math.min(anchor.left, window.innerWidth - WIDTH - 8));
  const below = anchor.bottom + 4;
  const top = below + APPROX_HEIGHT > window.innerHeight ? Math.max(8, anchor.top - APPROX_HEIGHT - 4) : below;

  function toggle(id: string) {
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Bọc `<form>` để Enter lưu — chuẩn form (.claude/docs/ui-guidelines.md mục 4.4).
  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (changed) onSave(diff.addUserIds, diff.removeItems);
  }

  return (
    <>
      <button type="button" aria-label="Đóng" className="fixed inset-0 z-40 cursor-default" onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-label={`${shift.name}, ${formatWeekdayDate(day)}`}
        className="fixed z-50 rounded-[10px] border border-slate-300 bg-white shadow-lg"
        style={{ left, top, width: WIDTH }}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      >
        <div className="border-b border-slate-200 px-3 py-2.5 text-[13px] font-medium text-slate-900">
          {shift.name} · {formatWeekdayDate(day)}
          <small className="block text-[11.5px] font-normal tabular-nums text-slate-500">
            {shift.startTime}–{shift.endTime} · {checked.size} người
          </small>
        </div>
        <div className="border-b border-slate-200 px-3 py-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm nhân viên…"
            aria-label="Tìm nhân viên"
            autoFocus
            className="w-full rounded-md border border-slate-300 px-2.5 py-1 text-[12.5px] font-normal text-slate-900 placeholder:text-slate-400"
          />
        </div>
        <div className="scroll-hover max-h-[210px] overflow-y-auto">
          {visible.length === 0 && <p className="px-3 py-3 text-center text-xs text-slate-400">Không có nhân viên phù hợp.</p>}
          {visible.map((p) => {
            const on = checked.has(p.id);
            return (
              <label
                key={p.id}
                className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-[12.5px] text-slate-800"
                style={on ? { background: `color-mix(in srgb, ${hex} 8%, #fff)` } : undefined}
              >
                <SelectionCheckbox checked={on} onChange={() => toggle(p.id)} ariaLabel={`Chọn ${p.name}`} />
                <InitialsAvatar initials={personInitials(p.name)} size={22} style={shiftAvatarStyle(hex)} className="!text-[9px]" />
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
              </label>
            );
          })}
        </div>
        {error && (
          <p role="alert" className="border-t border-slate-200 px-3 py-2 text-xs font-medium text-rose-600">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 border-t border-slate-200 px-3 py-2">
          <Button type="button" variant="secondary" className="px-3 py-1 text-xs" onClick={onClose} disabled={saving}>
            Huỷ
          </Button>
          <Button type="submit" className="px-3 py-1 text-xs" loading={saving} disabled={!changed}>
            Lưu
          </Button>
        </div>
      </form>
    </>
  );
}
