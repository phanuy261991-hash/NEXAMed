import { Lock, Plus, X as XIcon } from '@phosphor-icons/react';
import type { WorkShiftAssignmentItem } from '@nexamed/shared';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { WORK_SHIFT_COLOR_HEX } from '../clinic/WorkShiftFormModal';
import { formatDDMM } from './schedule-dates';
import { personInitials, shiftShortName, shiftTintStyle } from './shift-appearance';
import { CLOSED_BACKGROUND, InitialsAvatar, StaffGridHeader } from './staff-grid-parts';
import { countWorking, userDayKey, type ItemsByUserDay, type StaffPerson } from './staff-schedule-model';

/**
 * "Lịch làm việc nhân viên" — chế độ Theo nhân viên (hướng 1 đã duyệt): bảng nhân viên × 7 ngày, ca là chip nhạt cùng màu ca, dấu + chỉ hiện khi rê chuột,
 * hàng "Số người làm" mỗi ngày. "Chọn nhiều ngày" nằm ở từng dòng (hiện khi rê chuột vào tên), chỉ một dòng được chọn cùng lúc.
 */
export function StaffByStaffGrid({
  days,
  today,
  staff,
  itemsByUserDay,
  isDayClosed,
  isDayLocked,
  canBypassLock,
  monthLocked,
  bulkUserId,
  bulkSelected,
  onBulkRow,
  onBulkToggle,
  onAdd,
  onRemove,
}: {
  days: string[];
  today: string;
  staff: StaffPerson[];
  itemsByUserDay: ItemsByUserDay;
  isDayClosed: (day: string) => boolean;
  /** Ngày thuộc tháng đã khoá (và chưa bấm "Sửa"). */
  isDayLocked: (day: string) => boolean;
  canBypassLock: boolean;
  /** Mọi tháng trong tuần đều khoá — ẩn nút "Chọn nhiều ngày". */
  monthLocked: boolean;
  bulkUserId: string | null;
  bulkSelected: (day: string) => boolean;
  onBulkRow: (userId: string | null) => void;
  onBulkToggle: (day: string) => void;
  onAdd: (userId: string, day: string) => void;
  onRemove: (item: WorkShiftAssignmentItem) => void;
}) {
  /** Ngày còn thêm/xoá được: chưa khoá, và (chưa qua hoặc có quyền "Sửa lịch đã khoá" — #224). */
  const editable = (day: string) => !isDayLocked(day) && (day >= today || canBypassLock);

  return (
    <div className="scroll-hover min-h-0 flex-1 overflow-auto rounded-[10px] border border-slate-200 bg-white">
      <div className="grid min-w-[1100px]" style={{ gridTemplateColumns: '210px repeat(7, minmax(128px, 1fr))' }}>
        <StaffGridHeader days={days} today={today} corner="Nhân viên" />

        <div className="border-b border-slate-200 bg-slate-50/50 px-3 py-[5px] text-left text-[11.5px] uppercase tracking-[.03em] text-slate-500">Số người làm</div>
        {days.map((day) => (
          <div key={day} className="border-b border-slate-200 bg-slate-50/50 px-2.5 py-[5px] text-center text-xs text-slate-500">
            <b className="font-medium tabular-nums text-slate-900">{isDayClosed(day) ? '—' : `${countWorking(staff, day, itemsByUserDay)}/${staff.length}`}</b>
          </div>
        ))}

        {staff.map((person) => {
          const rowSelecting = bulkUserId === person.id;
          return (
            <PersonRow
              key={person.id}
              person={person}
              rowSelecting={rowSelecting}
              bulkActive={bulkUserId !== null}
              showBulkLink={!monthLocked}
              days={days}
              today={today}
              itemsByUserDay={itemsByUserDay}
              isDayClosed={isDayClosed}
              isDayLocked={isDayLocked}
              editable={editable}
              bulkSelected={bulkSelected}
              onBulkRow={onBulkRow}
              onBulkToggle={onBulkToggle}
              onAdd={onAdd}
              onRemove={onRemove}
            />
          );
        })}
      </div>
    </div>
  );
}

function PersonRow({
  person,
  rowSelecting,
  bulkActive,
  showBulkLink,
  days,
  today,
  itemsByUserDay,
  isDayClosed,
  isDayLocked,
  editable,
  bulkSelected,
  onBulkRow,
  onBulkToggle,
  onAdd,
  onRemove,
}: {
  person: StaffPerson;
  rowSelecting: boolean;
  bulkActive: boolean;
  showBulkLink: boolean;
  days: string[];
  today: string;
  itemsByUserDay: ItemsByUserDay;
  isDayClosed: (day: string) => boolean;
  isDayLocked: (day: string) => boolean;
  editable: (day: string) => boolean;
  bulkSelected: (day: string) => boolean;
  onBulkRow: (userId: string | null) => void;
  onBulkToggle: (day: string) => void;
  onAdd: (userId: string, day: string) => void;
  onRemove: (item: WorkShiftAssignmentItem) => void;
}) {
  return (
    <>
      <div className={`group flex min-w-0 items-center gap-2.5 border-b border-r border-slate-200 px-3 py-2.5 ${rowSelecting ? 'bg-blue-50' : 'bg-white'}`}>
        <InitialsAvatar initials={personInitials(person.name)} />
        <div className="min-w-0 flex-1">
          <b className="block truncate text-[13.5px] font-medium text-slate-900" title={person.name}>
            {person.name}
          </b>
          {person.subtitle && <span className="block truncate text-[11.5px] text-slate-500">{person.subtitle}</span>}
        </div>
        {rowSelecting ? (
          <button
            type="button"
            onClick={() => onBulkRow(null)}
            title="Bấm để thoát chọn nhiều ngày"
            className="flex-none rounded-full bg-blue-600 px-[7px] text-[10.5px] font-medium leading-[17px] text-white"
          >
            Đang chọn
          </button>
        ) : (
          showBulkLink &&
          !bulkActive && (
            <button
              type="button"
              onClick={() => onBulkRow(person.id)}
              className="hidden flex-none text-[11.5px] font-medium text-blue-600 hover:underline focus-visible:inline group-hover:inline"
            >
              Chọn nhiều ngày
            </button>
          )
        )}
      </div>
      {days.map((day) => {
        const closed = isDayClosed(day);
        const dayItems = itemsByUserDay.get(userDayKey(person.id, day)) ?? [];
        const canEdit = !closed && editable(day);
        const selectable = rowSelecting && !closed && canEdit;
        const selected = rowSelecting && bulkSelected(day);
        const locked = isDayLocked(day);
        return (
          <div
            key={day}
            className={`group/cell relative flex min-h-[62px] flex-col justify-center gap-[3px] border-b border-r border-slate-200 p-[5px] ${day === today && !closed ? 'bg-blue-50/50' : ''} ${selected ? 'bg-blue-50 outline outline-2 -outline-offset-2 outline-blue-600' : ''} ${selectable ? 'cursor-pointer pt-[26px]' : ''}`}
            style={closed ? { backgroundImage: CLOSED_BACKGROUND } : undefined}
            onClick={selectable ? () => onBulkToggle(day) : undefined}
          >
            {selectable && (
              <span className="absolute left-1.5 top-1.5 z-[1]">
                <SelectionCheckbox checked={selected} onChange={() => onBulkToggle(day)} ariaLabel={`Chọn ngày ${formatDDMM(day)} cho ${person.name}`} />
              </span>
            )}
            {dayItems.map((item) => {
              const hex = WORK_SHIFT_COLOR_HEX[item.workShiftColor];
              const itemLocked = !item.canEdit || locked;
              return (
                <div
                  key={item.id}
                  className={`group/chip flex items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-md px-[7px] py-[3px] text-[11.5px] font-medium ${day < today ? 'opacity-75' : ''}`}
                  style={shiftTintStyle(hex)}
                  title={`${item.workShiftName} ${item.startTime}–${item.endTime}`}
                >
                  <i className="inline-block h-2 w-2 flex-none rounded-full" style={{ background: hex }} />
                  <span className="min-w-0 flex-1 truncate">
                    {shiftShortName(item.workShiftName)} <small className="font-normal tabular-nums opacity-75">{item.startTime}</small>
                  </span>
                  {itemLocked && <Lock size={10} weight="bold" className="flex-none opacity-70" aria-label="Đã khoá" />}
                  {!itemLocked && canEdit && !rowSelecting && (
                    <button
                      type="button"
                      aria-label={`Xoá ${item.workShiftName} ngày ${formatDDMM(day)} của ${person.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemove(item);
                      }}
                      className="flex-none rounded p-0.5 opacity-0 hover:bg-black/10 focus-visible:opacity-100 group-hover/chip:opacity-70"
                    >
                      <XIcon size={10} weight="bold" />
                    </button>
                  )}
                </div>
              );
            })}
            {canEdit && !bulkActive && (
              <button
                type="button"
                aria-label={`Thêm ca ngày ${formatDDMM(day)} cho ${person.name}`}
                onClick={() => onAdd(person.id, day)}
                className={
                  dayItems.length === 0
                    ? 'absolute inset-1 flex items-center justify-center gap-1 rounded-md bg-blue-50 text-xs font-medium text-blue-600 opacity-0 focus-visible:opacity-100 group-hover/cell:opacity-100'
                    : 'absolute bottom-1 right-1 flex h-[22px] w-[22px] items-center justify-center rounded-md border border-blue-200 bg-white text-blue-600 opacity-0 focus-visible:opacity-100 group-hover/cell:opacity-100'
                }
              >
                <Plus size={dayItems.length === 0 ? 12 : 13} weight="bold" aria-hidden="true" />
                {dayItems.length === 0 && 'Thêm ca'}
              </button>
            )}
          </div>
        );
      })}
    </>
  );
}
