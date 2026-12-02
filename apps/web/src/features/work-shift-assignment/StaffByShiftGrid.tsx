import { useState } from 'react';
import { Plus } from '@phosphor-icons/react';
import type { WorkShiftAssignmentItem, WorkShiftItem } from '@nexamed/shared';
import { WORK_SHIFT_COLOR_HEX } from '../clinic/WorkShiftFormModal';
import { ShiftStaffPopover } from './ShiftStaffPopover';
import { formatDDMM } from './schedule-dates';
import { personInitials, shiftAvatarStyle } from './shift-appearance';
import { CLOSED_BACKGROUND, InitialsAvatar, StaffGridHeader } from './staff-grid-parts';
import { countUnassigned, shiftAssignees, type ItemsByUserDay, type StaffPerson } from './staff-schedule-model';

const MAX_AVATARS = 4;

/**
 * "Lịch làm việc nhân viên" — chế độ Theo ca (hướng 3 đã duyệt): hàng là ca, ô là chồng avatar người làm + số người, hàng "Chưa có ca" báo nhân viên chưa được xếp.
 * Bấm một ô để thêm/bớt người trong ca đó (cùng quy tắc khoá tháng và quyền như bảng Theo nhân viên).
 */
export function StaffByShiftGrid({
  days,
  today,
  workShifts,
  staff,
  itemsByUserDay,
  isDayClosed,
  canEditDay,
  saving,
  saveError,
  onSave,
  onClearError,
}: {
  days: string[];
  today: string;
  workShifts: WorkShiftItem[];
  staff: StaffPerson[];
  itemsByUserDay: ItemsByUserDay;
  isDayClosed: (day: string) => boolean;
  /** Ngày này còn thêm/xoá được không (chưa khoá, và chưa qua hoặc có quyền sửa lịch đã khoá). */
  canEditDay: (day: string) => boolean;
  saving: boolean;
  saveError: string | null;
  /** Trả về `true` khi lưu xong (hộp tự đóng), `false` khi lỗi (hộp giữ nguyên lựa chọn và hiện lỗi). */
  onSave: (shift: WorkShiftItem, day: string, addUserIds: string[], removeItems: WorkShiftAssignmentItem[]) => Promise<boolean>;
  onClearError: () => void;
}) {
  const [open, setOpen] = useState<{ shift: WorkShiftItem; day: string; anchor: DOMRect } | null>(null);

  return (
    <div className="scroll-hover min-h-0 flex-1 overflow-auto rounded-[10px] border border-slate-200 bg-white">
      <div className="grid min-w-[1000px]" style={{ gridTemplateColumns: '170px repeat(7, minmax(118px, 1fr))' }}>
        <StaffGridHeader days={days} today={today} corner="Ca" />

        {workShifts.map((shift) => {
          const hex = WORK_SHIFT_COLOR_HEX[shift.color];
          return (
            <ShiftRow
              key={shift.id}
              shift={shift}
              hex={hex}
              days={days}
              today={today}
              staff={staff}
              itemsByUserDay={itemsByUserDay}
              isDayClosed={isDayClosed}
              canEditDay={canEditDay}
              onOpen={(day, anchor) => {
                onClearError();
                setOpen({ shift, day, anchor });
              }}
            />
          );
        })}

        <div className="flex flex-col justify-center gap-0.5 border-b border-l-4 border-r border-slate-200 border-l-amber-500 bg-amber-50 p-3">
          <b className="text-[13.5px] font-medium text-slate-900">Chưa có ca</b>
          <span className="text-[11.5px] text-slate-500">nhân viên chưa xếp</span>
        </div>
        {days.map((day) => {
          const closed = isDayClosed(day);
          return (
            <div
              key={day}
              className="flex min-h-[84px] flex-col justify-center border-b border-r border-slate-200 bg-amber-50 p-2"
              style={closed ? { backgroundImage: CLOSED_BACKGROUND } : undefined}
            >
              <span className="text-xs text-slate-500">
                {closed ? '—' : (
                  <>
                    <b className="font-medium tabular-nums text-slate-900">{countUnassigned(staff, day, itemsByUserDay)}</b> người
                  </>
                )}
              </span>
            </div>
          );
        })}
      </div>

      {open && (
        <ShiftStaffPopover
          key={`${open.shift.id}|${open.day}`}
          shift={open.shift}
          day={open.day}
          anchor={open.anchor}
          staff={staff}
          current={shiftAssignees(staff, open.shift.id, open.day, itemsByUserDay)}
          saving={saving}
          error={saveError}
          onClose={() => setOpen(null)}
          onSave={(add, remove) => {
            void onSave(open.shift, open.day, add, remove).then((ok) => {
              if (ok) setOpen(null);
            });
          }}
        />
      )}
    </div>
  );
}

function ShiftRow({
  shift,
  hex,
  days,
  today,
  staff,
  itemsByUserDay,
  isDayClosed,
  canEditDay,
  onOpen,
}: {
  shift: WorkShiftItem;
  hex: string;
  days: string[];
  today: string;
  staff: StaffPerson[];
  itemsByUserDay: ItemsByUserDay;
  isDayClosed: (day: string) => boolean;
  canEditDay: (day: string) => boolean;
  onOpen: (day: string, anchor: DOMRect) => void;
}) {
  return (
    <>
      <div className="flex flex-col justify-center gap-0.5 border-b border-l-4 border-r border-slate-200 p-3" style={{ borderLeftColor: hex }}>
        <b className="text-[13.5px] font-medium text-slate-900">{shift.name}</b>
        <span className="text-[11.5px] tabular-nums text-slate-500">
          {shift.startTime}–{shift.endTime}
        </span>
      </div>
      {days.map((day) => {
        const closed = isDayClosed(day);
        const who = shiftAssignees(staff, shift.id, day, itemsByUserDay);
        const canEdit = !closed && canEditDay(day);
        const content = closed ? (
          <span className="text-xs text-slate-400">Nghỉ</span>
        ) : (
          <>
            <div className="flex">
              {who.slice(0, MAX_AVATARS).map(({ person }, i) => (
                <InitialsAvatar
                  key={person.id}
                  initials={personInitials(person.name)}
                  size={26}
                  style={shiftAvatarStyle(hex)}
                  className={`border-2 border-white !text-[10px] ${i > 0 ? '-ml-1.5' : ''}`}
                />
              ))}
              {who.length > MAX_AVATARS && (
                <span className="-ml-1.5 flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full border-2 border-white bg-slate-100 text-[10px] font-medium text-slate-500">
                  +{who.length - MAX_AVATARS}
                </span>
              )}
            </div>
            <div className="text-xs text-slate-500">
              <b className="font-medium tabular-nums text-slate-900">{who.length}</b> người
            </div>
            {canEdit && (
              <span className="pointer-events-none absolute inset-1 flex items-center justify-center gap-1 rounded-md bg-blue-50/90 text-xs font-medium text-blue-600 opacity-0 group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100">
                <Plus size={12} weight="bold" aria-hidden="true" />
                Sửa người
              </span>
            )}
          </>
        );
        const base = `group/cell relative flex min-h-[84px] flex-col justify-center gap-1.5 border-b border-r border-slate-200 p-2 text-left ${day === today && !closed ? 'bg-blue-50/50' : ''}`;
        return canEdit ? (
          <button
            key={day}
            type="button"
            aria-label={`Sửa người trong ${shift.name} ngày ${formatDDMM(day)}`}
            onClick={(e) => onOpen(day, e.currentTarget.getBoundingClientRect())}
            className={`${base} cursor-pointer`}
          >
            {content}
          </button>
        ) : (
          <div key={day} className={base} style={closed ? { backgroundImage: CLOSED_BACKGROUND } : undefined}>
            {content}
          </div>
        );
      })}
    </>
  );
}
