import { useState } from 'react';
import { ArrowsLeftRight, CalendarX, Check, Lock, Plus, Trash } from '@phosphor-icons/react';
import type { WorkShiftItem } from '@nexamed/shared';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { WORK_SHIFT_COLOR_HEX } from '../clinic/WorkShiftFormModal';
import type { MyBulkState, MyCell, MyCellFor, MyScheduleActions } from './my-schedule.types';
import { WEEKDAY_SHORT, formatDDMM, weekdayIndex } from './schedule-dates';
import { formatHours, hoursBetween, shiftPillStyle, shiftSubTextColor } from './shift-appearance';

const CLOSED_BACKGROUND = 'repeating-linear-gradient(135deg, rgba(100,116,139,.07) 0 6px, transparent 6px 12px)';

const PILL_BASE = 'inline-flex items-center gap-[7px] rounded-[9px] border px-3 py-[7px] text-[13px] font-medium';
const PILL_WAIT = 'border-amber-200 bg-amber-50 text-amber-700';
const PILL_LEAVE = 'border-rose-300 bg-rose-50 text-rose-700';
const PILL_DISABLED = 'cursor-default border-slate-200 bg-slate-50 text-slate-300';

interface MenuAction {
  key: string;
  label: string;
  icon: typeof Trash;
  iconClassName: string;
  onSelect: () => void;
}

/**
 * "Lịch làm việc của tôi" — chế độ Tuần (hướng C đã duyệt): MỖI NGÀY MỘT DÒNG, mỗi ca là một nút. Bấm ca chưa đăng ký để đăng ký ngay; bấm ca đã đăng ký
 * để mở menu Xin nghỉ / Đổi ca / Xoá ca; ca đang chờ duyệt nghỉ hoặc chờ đổi ca mở menu Rút đơn / Huỷ yêu cầu. Cột phải là tổng giờ đã đăng ký trong ngày.
 * Chế độ chọn nhiều ngày thêm ô chọn ở đầu dòng; bấm vào dòng để chọn.
 */
export function MyWeekDayList({
  days,
  today,
  workShifts,
  isDayClosed,
  cellFor,
  actions,
  bulk,
}: {
  days: string[];
  today: string;
  workShifts: WorkShiftItem[];
  isDayClosed: (day: string) => boolean;
  cellFor: MyCellFor;
  actions: MyScheduleActions;
  bulk: MyBulkState | null;
}) {
  const [menuKey, setMenuKey] = useState<string | null>(null);

  if (workShifts.length === 0) {
    return <div className="rounded-[10px] border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-400">Chưa có mẫu ca nào — liên hệ quản lý để tạo Ca làm việc.</div>;
  }

  return (
    <div className="scroll-hover min-h-0 flex-1 overflow-auto rounded-[10px] border border-slate-200 bg-white">
      {days.map((day) => {
        const isToday = day === today;
        const past = day < today;
        const closed = isDayClosed(day);
        const selectable = bulk?.isSelectable(day) ?? false;
        const selected = bulk?.isSelected(day) ?? false;
        let hours = 0;
        const pills = closed ? null : workShifts.map((shift) => {
          const cell = cellFor(day, shift);
          if (cell.kind === 'registered' || cell.kind === 'leavePending' || cell.kind === 'swapPending') hours += hoursBetween(shift.startTime, shift.endTime);
          return (
            <ShiftPill
              key={shift.id}
              day={day}
              shift={shift}
              cell={cell}
              actions={actions}
              menuOpen={menuKey === `${day}|${shift.id}`}
              onMenuToggle={(open) => setMenuKey(open ? `${day}|${shift.id}` : null)}
              interactive={!bulk}
            />
          );
        });
        return (
          <div
            key={day}
            data-day={day}
            onClick={bulk && selectable ? () => bulk.toggle(day) : undefined}
            className={`grid items-center gap-3 border-b border-slate-200 px-4 py-2.5 last:border-b-0 ${
              selected ? 'bg-blue-50' : isToday ? 'bg-blue-50/50' : ''
            } ${bulk && selectable ? 'cursor-pointer' : ''} ${past ? 'text-slate-400' : ''}`}
            style={{
              gridTemplateColumns: bulk ? '24px 78px 1fr 150px' : '78px 1fr 150px',
              ...(closed ? { backgroundImage: CLOSED_BACKGROUND } : {}),
            }}
          >
            {bulk && (
              <div className="flex justify-center">
                {selectable ? (
                  <SelectionCheckbox checked={selected} onChange={() => bulk.toggle(day)} ariaLabel={`Chọn ngày ${formatDDMM(day)}`} />
                ) : (
                  <input type="checkbox" disabled aria-label={`Không chọn được ngày ${formatDDMM(day)}`} className="selection-checkbox" />
                )}
              </div>
            )}
            <div className="flex flex-col items-center leading-[1.1]">
              <small className={`text-[11px] font-medium uppercase tracking-[.04em] ${isToday ? 'text-blue-600' : 'text-slate-500'}`}>{WEEKDAY_SHORT[weekdayIndex(day)]}</small>
              <b className={`mt-0.5 text-[22px] font-medium tabular-nums ${isToday ? 'text-blue-600' : past ? 'text-slate-400' : 'text-slate-900'}`}>{Number(day.slice(8, 10))}</b>
            </div>
            <div className="flex flex-wrap gap-2">
              {closed ? <span className="text-[13px] font-medium text-slate-400">Phòng khám nghỉ</span> : pills}
            </div>
            <div className="text-right text-[12.5px] text-slate-500">
              {closed ? null : hours > 0 ? (
                <>
                  <b className="text-sm font-medium tabular-nums text-slate-900">{formatHours(hours)} giờ</b>
                  <br />
                  đã đăng ký
                </>
              ) : (
                'Chưa đăng ký'
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ShiftPill({
  day,
  shift,
  cell,
  actions,
  menuOpen,
  onMenuToggle,
  interactive,
}: {
  day: string;
  shift: WorkShiftItem;
  cell: MyCell;
  actions: MyScheduleActions;
  menuOpen: boolean;
  onMenuToggle: (open: boolean) => void;
  interactive: boolean;
}) {
  const hex = WORK_SHIFT_COLOR_HEX[shift.color];
  const time = `${shift.startTime}–${shift.endTime}`;
  const label = (
    <>
      {shift.name} <small className="text-[11.5px] font-normal tabular-nums opacity-70">{time}</small>
    </>
  );

  // Ca chưa đăng ký.
  if (cell.kind === 'empty') {
    if (cell.canAdd && interactive) {
      return (
        <button
          type="button"
          onClick={() => actions.register(shift.id, day)}
          className={`${PILL_BASE} border-slate-300 bg-white text-slate-500 hover:border-blue-600 hover:bg-blue-50 hover:text-blue-600`}
        >
          <Plus size={14} weight="bold" aria-hidden="true" />
          {label}
        </button>
      );
    }
    return <span className={`${PILL_BASE} ${PILL_DISABLED}`}>{label}</span>;
  }

  // Nghỉ đã duyệt: chỉ báo, không thao tác.
  if (cell.kind === 'leaveApproved') {
    return (
      <span className={`${PILL_BASE} ${PILL_LEAVE}`} title={cell.leave?.reason}>
        <CalendarX size={14} weight="bold" aria-hidden="true" />
        {label} · nghỉ
      </span>
    );
  }

  // Các ô có menu: đã đăng ký, chờ duyệt nghỉ, chờ đổi ca.
  const menu: MenuAction[] = [];
  if (cell.kind === 'registered' && cell.item) {
    const item = cell.item;
    if (cell.canRequestLeave) menu.push({ key: 'leave', label: 'Xin nghỉ ca này', icon: CalendarX, iconClassName: 'text-rose-600', onSelect: () => actions.requestLeave(day, shift.id) });
    if (cell.canSwap) menu.push({ key: 'swap', label: 'Đổi ca', icon: ArrowsLeftRight, iconClassName: 'text-blue-600', onSelect: () => actions.swap(item, day, shift) });
    if (cell.canDelete) menu.push({ key: 'delete', label: 'Xoá ca', icon: Trash, iconClassName: 'text-slate-500', onSelect: () => actions.remove(item) });
  }
  if (cell.kind === 'leavePending' && cell.leave?.canWithdraw) {
    const leave = cell.leave;
    menu.push({ key: 'withdraw', label: 'Rút đơn xin nghỉ', icon: CalendarX, iconClassName: 'text-rose-600', onSelect: () => actions.withdrawLeave(leave) });
  }
  if (cell.kind === 'swapPending' && cell.swap) {
    const swap = cell.swap;
    menu.push({ key: 'cancel-swap', label: 'Huỷ yêu cầu đổi ca', icon: ArrowsLeftRight, iconClassName: 'text-blue-600', onSelect: () => actions.cancelSwap(swap) });
  }

  let pillClass = '';
  let pillStyle: React.CSSProperties | undefined;
  let content: React.ReactNode;
  if (cell.kind === 'registered') {
    pillClass = PILL_BASE;
    pillStyle = shiftPillStyle(hex);
    content = (
      <>
        <Check size={14} weight="bold" aria-hidden="true" />
        {shift.name} <small className="text-[11.5px] font-normal tabular-nums" style={{ color: shiftSubTextColor(hex) }}>{time}</small>
        {cell.locked && <Lock size={13} weight="bold" aria-hidden="true" />}
        {cell.leave?.status === 'REJECTED' && <span className="font-normal" title={cell.leave.decisionReason ?? undefined}> · nghỉ bị từ chối</span>}
      </>
    );
  } else if (cell.kind === 'leavePending') {
    pillClass = `${PILL_BASE} ${PILL_WAIT}`;
    content = <>{label} · chờ duyệt nghỉ</>;
  } else {
    pillClass = `${PILL_BASE} ${PILL_WAIT}`;
    content = (
      <>
        <ArrowsLeftRight size={14} weight="bold" aria-hidden="true" />
        {label} · chờ đổi ca
      </>
    );
  }
  const title = cell.kind === 'swapPending' && cell.swap ? `Chờ ${cell.swap.counterpartName} xác nhận đổi ca` : undefined;

  if (menu.length === 0 || !interactive) {
    return (
      <span className={pillClass} style={pillStyle} title={title}>
        {content}
      </span>
    );
  }

  return (
    <div className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => onMenuToggle(!menuOpen)} className={pillClass} style={pillStyle} title={title}>
        {content}
      </button>
      {menuOpen && (
        <>
          <button type="button" aria-label="Đóng menu" className="fixed inset-0 z-20 cursor-default" onClick={() => onMenuToggle(false)} />
          <div role="menu" className="absolute left-0 top-full z-30 mt-1 w-48 rounded-md border border-slate-200 bg-white py-1 text-left text-sm font-medium text-slate-800 shadow-lg">
            {menu.map((m) => (
              <button
                key={m.key}
                type="button"
                role="menuitem"
                className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-slate-50"
                onClick={() => {
                  onMenuToggle(false);
                  m.onSelect();
                }}
              >
                <m.icon size={14} weight="bold" className={m.iconClassName} aria-hidden="true" />
                {m.label}
              </button>
            ))}
            {cell.kind === 'registered' && !cell.canDelete && (
              <span className="flex items-center gap-2 px-3 py-1.5 text-slate-400">
                <Lock size={14} weight="bold" aria-hidden="true" />
                Xoá ca (đã khoá)
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
