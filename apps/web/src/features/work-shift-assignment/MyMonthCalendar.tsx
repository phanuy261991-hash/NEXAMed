import { useState } from 'react';
import { ArrowsLeftRight, CalendarX } from '@phosphor-icons/react';
import type { WorkShiftAssignmentItem, WorkShiftItem } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { WORK_SHIFT_COLOR_HEX } from '../clinic/WorkShiftFormModal';
import type { MyBulkState, MyCellFor, MyScheduleActions } from './my-schedule.types';
import { ScheduleKpiLine, ScheduleSwitch } from './schedule-controls';
import { WEEKDAY_SHORT, formatDDMM, formatDayTitle, getMonthGridDays, getWeekStart, weekDays } from './schedule-dates';
import { formatHours, hoursBetween, shiftShortName, shiftTintStyle } from './shift-appearance';

const CLOSED_BACKGROUND = 'repeating-linear-gradient(135deg, rgba(100,116,139,.07) 0 6px, transparent 6px 12px)';

/**
 * "Lịch làm việc của tôi" — chế độ Tháng (hướng B đã duyệt): lịch tháng bên trái, NGĂN BÊN PHẢI hiện đúng ngày đang chọn với công tắc bật/tắt từng ca
 * (kèm Xin nghỉ / Đổi ca). Chế độ chọn nhiều ngày: ô ngày có ô chọn, ngăn bên đổi thành danh sách ngày đã chọn + các ca cần áp dụng.
 */
export function MyMonthCalendar({
  month,
  today,
  workShifts,
  items,
  isDayClosed,
  cellFor,
  actions,
  bulk,
  bulkDays,
  applying,
  onApplyBulk,
  onClearBulk,
}: {
  month: string;
  today: string;
  workShifts: WorkShiftItem[];
  /** Ca đã đăng ký trong tháng (để tính dải chỉ số + thống kê tuần). */
  items: WorkShiftAssignmentItem[];
  isDayClosed: (day: string) => boolean;
  cellFor: MyCellFor;
  actions: MyScheduleActions;
  bulk: MyBulkState | null;
  /** Các ngày đang chọn (đã sắp xếp) ở chế độ chọn nhiều ngày. */
  bulkDays: string[];
  applying: boolean;
  onApplyBulk: (shiftIds: string[]) => void;
  onClearBulk: () => void;
}) {
  const grid = getMonthGridDays(month);
  const [selectedDay, setSelectedDay] = useState(() => (today.slice(0, 7) === month ? today : `${month}-01`));

  const monthDays = grid.filter((g) => g.inMonth).map((g) => g.date);
  const openDayCount = monthDays.filter((d) => !isDayClosed(d)).length;
  const slotCount = workShifts.length * openDayCount;
  const hours = items.reduce((sum, it) => sum + hoursBetween(it.startTime, it.endTime), 0);
  const percent = slotCount > 0 ? (items.length / slotCount) * 100 : 0;
  const monthNumber = Number(month.slice(5));

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_310px] items-start gap-3">
      <div className="flex min-h-0 flex-col gap-2.5">
        <ScheduleKpiLine
          label={`Tháng ${monthNumber}`}
          registeredText={`${items.length} ca`}
          hoursText={`${formatHours(hours)} giờ`}
          percent={percent}
          percentSuffix="số ca có thể đăng ký"
        />
        <div className="overflow-hidden rounded-[10px] border border-slate-200 bg-white">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-100">
            {WEEKDAY_SHORT.map((label) => (
              <div key={label} className="py-2 text-center text-xs font-medium uppercase tracking-[.04em] text-slate-500">
                {label}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {grid.map(({ date, inMonth }, index) => {
              const closed = inMonth && isDayClosed(date);
              const isToday = date === today;
              const isSelected = !bulk && inMonth && date === selectedDay;
              const bulkSelectable = bulk?.isSelectable(date) ?? false;
              const bulkSelected = bulk?.isSelected(date) ?? false;
              const chips = inMonth && !closed ? chipsFor(date, workShifts, cellFor) : [];
              const select = () => {
                if (!inMonth) return;
                if (bulk) {
                  if (bulkSelectable) bulk.toggle(date);
                  return;
                }
                setSelectedDay(date);
              };
              return (
                <div
                  key={date}
                  role="button"
                  tabIndex={inMonth ? 0 : -1}
                  aria-label={`Ngày ${formatDDMM(date)}`}
                  onClick={select}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      select();
                    }
                  }}
                  className={`relative min-h-[92px] border-b border-r border-slate-200 px-[7px] py-1.5 ${index % 7 === 6 ? 'border-r-0' : ''} ${
                    !inMonth ? 'cursor-default bg-slate-50 text-slate-300' : closed ? 'cursor-default' : 'cursor-pointer bg-white'
                  } ${isSelected || bulkSelected ? 'bg-blue-50 outline outline-2 -outline-offset-2 outline-blue-600' : ''}`}
                  style={closed ? { backgroundImage: CLOSED_BACKGROUND } : undefined}
                >
                  <span
                    className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full text-[13px] font-medium tabular-nums ${isToday && inMonth ? 'bg-blue-600 text-white' : ''}`}
                  >
                    {Number(date.slice(8, 10))}
                  </span>
                  {bulk && inMonth && bulkSelectable && (
                    <span className="absolute right-[7px] top-[7px]">
                      <SelectionCheckbox checked={bulkSelected} onChange={() => bulk.toggle(date)} ariaLabel={`Chọn ngày ${formatDDMM(date)}`} />
                    </span>
                  )}
                  {chips.map((chip) => (
                    <div
                      key={chip.shift.id}
                      title={chip.title}
                      className={`mt-[3px] flex items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-[5px] px-1.5 py-0.5 text-[11.5px] font-medium ${
                        chip.tone === 'wait' ? 'bg-amber-50 text-amber-700' : chip.tone === 'leave' ? 'bg-rose-50 text-rose-700 line-through' : ''
                      }`}
                      style={chip.tone === 'normal' ? shiftTintStyle(WORK_SHIFT_COLOR_HEX[chip.shift.color]) : undefined}
                    >
                      <i
                        className="inline-block h-2 w-2 flex-none rounded-full"
                        style={{ background: chip.tone === 'wait' ? '#f59e0b' : chip.tone === 'leave' ? '#e11d48' : WORK_SHIFT_COLOR_HEX[chip.shift.color] }}
                      />
                      {shiftShortName(chip.shift.name)}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {bulk ? (
        <BulkPanel workShifts={workShifts} days={bulkDays} applying={applying} onApply={onApplyBulk} onClear={onClearBulk} />
      ) : (
        <DayPanel
          key={selectedDay}
          day={selectedDay}
          today={today}
          workShifts={workShifts}
          items={items}
          isDayClosed={isDayClosed}
          cellFor={cellFor}
          actions={actions}
        />
      )}
    </div>
  );
}

type ChipTone = 'normal' | 'wait' | 'leave';
function chipsFor(day: string, workShifts: WorkShiftItem[], cellFor: MyCellFor): { shift: WorkShiftItem; tone: ChipTone; title: string }[] {
  const out: { shift: WorkShiftItem; tone: ChipTone; title: string }[] = [];
  for (const shift of workShifts) {
    const cell = cellFor(day, shift);
    if (cell.kind === 'registered') out.push({ shift, tone: 'normal', title: `${shift.name} ${shift.startTime}–${shift.endTime}` });
    else if (cell.kind === 'leavePending') out.push({ shift, tone: 'wait', title: `${shift.name} · chờ duyệt nghỉ` });
    else if (cell.kind === 'swapPending') out.push({ shift, tone: 'wait', title: `${shift.name} · chờ đổi ca` });
    else if (cell.kind === 'leaveApproved') out.push({ shift, tone: 'leave', title: `${shift.name} · nghỉ đã duyệt` });
  }
  return out;
}

function DayPanel({
  day,
  today,
  workShifts,
  items,
  isDayClosed,
  cellFor,
  actions,
}: {
  day: string;
  today: string;
  workShifts: WorkShiftItem[];
  items: WorkShiftAssignmentItem[];
  isDayClosed: (day: string) => boolean;
  cellFor: MyCellFor;
  actions: MyScheduleActions;
}) {
  const closed = isDayClosed(day);
  const cells = workShifts.map((shift) => ({ shift, cell: cellFor(day, shift) }));
  const anyAdd = cells.some((c) => c.cell.canAdd);
  const subtitle = closed
    ? 'Phòng khám nghỉ'
    : day < today
      ? 'Đã qua · chỉ xem'
      : `${day === today ? 'Hôm nay · ' : ''}${anyAdd ? 'còn đăng ký được' : 'không đăng ký được'}`;
  const leaveTarget = cells.find((c) => c.cell.kind === 'registered' && c.cell.canRequestLeave);
  const swapTarget = cells.find((c) => c.cell.kind === 'registered' && c.cell.canSwap && c.cell.item);

  // Thống kê tuần chứa ngày đang chọn — chỉ tính phần ngày thuộc tháng đang xem (dữ liệu tháng đã tải).
  const week = weekDays(getWeekStart(day)).filter((d) => d.slice(0, 7) === day.slice(0, 7));
  const weekItems = items.filter((it) => week.includes(it.workDate));
  const weekSlots = workShifts.length * week.filter((d) => !isDayClosed(d)).length;
  const weekHours = weekItems.reduce((sum, it) => sum + hoursBetween(it.startTime, it.endTime), 0);

  return (
    <aside className="rounded-[10px] border border-slate-200 bg-white" aria-label={`Chi tiết ngày ${formatDDMM(day)}`}>
      <div className="border-b border-slate-200 px-4 py-3.5">
        <div className="text-[15px] font-medium text-slate-900">{formatDayTitle(day)}</div>
        <div className="text-[12.5px] text-slate-500">{subtitle}</div>
      </div>
      {cells.map(({ shift, cell }) => {
        const on = cell.kind !== 'empty' && cell.kind !== 'closed';
        const note =
          cell.kind === 'registered' ? (cell.locked ? ' · đã khoá' : '') : cell.kind === 'leavePending' ? ' · chờ duyệt nghỉ' : cell.kind === 'swapPending' ? ' · chờ đổi ca' : cell.kind === 'leaveApproved' ? ' · nghỉ' : '';
        const disabled = on ? cell.kind !== 'registered' || !cell.canDelete : !cell.canAdd;
        return (
          <div key={shift.id} className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3">
            <i className="inline-block h-2.5 w-2.5 flex-none rounded-full" style={{ background: WORK_SHIFT_COLOR_HEX[shift.color] }} />
            <div className="min-w-0 flex-1">
              <b className="block text-[13.5px] font-medium text-slate-900">{shift.name}</b>
              <span className="text-xs tabular-nums text-slate-500">
                {shift.startTime}–{shift.endTime} · {formatHours(hoursBetween(shift.startTime, shift.endTime))} giờ{note}
              </span>
            </div>
            <ScheduleSwitch
              checked={on}
              disabled={disabled}
              ariaLabel={`Đăng ký ${shift.name}`}
              onChange={() => {
                if (on && cell.item) actions.remove(cell.item);
                else if (!on) actions.register(shift.id, day);
              }}
            />
          </div>
        );
      })}
      <div className="flex flex-col gap-1.5 px-4 py-3 text-[12.5px] text-slate-500">
        <span>
          Tuần này: <b className="font-medium tabular-nums text-slate-900">{weekItems.length}/{weekSlots} ca</b> · {formatHours(weekHours)} giờ
        </span>
        {leaveTarget && (
          <button type="button" className="inline-flex items-center gap-1.5 self-start font-medium text-blue-600 hover:underline" onClick={() => actions.requestLeave(day, leaveTarget.shift.id)}>
            <CalendarX size={14} weight="bold" aria-hidden="true" />
            Xin nghỉ ca đã đăng ký
          </button>
        )}
        {swapTarget?.cell.item && (
          <button
            type="button"
            className="inline-flex items-center gap-1.5 self-start font-medium text-blue-600 hover:underline"
            onClick={() => actions.swap(swapTarget.cell.item!, day, swapTarget.shift)}
          >
            <ArrowsLeftRight size={14} weight="bold" aria-hidden="true" />
            Đổi ca với đồng nghiệp
          </button>
        )}
      </div>
    </aside>
  );
}

function BulkPanel({
  workShifts,
  days,
  applying,
  onApply,
  onClear,
}: {
  workShifts: WorkShiftItem[];
  days: string[];
  applying: boolean;
  onApply: (shiftIds: string[]) => void;
  onClear: () => void;
}) {
  const [shiftIds, setShiftIds] = useState<string[]>([]);
  const toggle = (id: string) => setShiftIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  return (
    <aside className="rounded-[10px] border border-slate-200 bg-white" aria-label="Áp dụng ca cho nhiều ngày">
      <div className="border-b border-slate-200 px-4 py-3.5">
        <div className="text-[15px] font-medium text-slate-900">Đã chọn {days.length} ngày</div>
        <div className="text-[12.5px] text-slate-500">Chọn ca để đăng ký cho cả {days.length} ngày</div>
      </div>
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 px-4 py-3">
        {days.length === 0 ? (
          <span className="text-[12.5px] text-slate-400">Bấm vào các ngày trên lịch để chọn.</span>
        ) : (
          days.map((d) => (
            <span key={d} className="rounded-md border border-blue-200 bg-blue-50 px-2 py-px text-xs font-medium tabular-nums text-blue-600">
              {formatDDMM(d)}
            </span>
          ))
        )}
      </div>
      {workShifts.map((shift) => (
        <label key={shift.id} className="flex cursor-pointer items-center gap-2.5 border-b border-slate-200 px-4 py-3">
          <i className="inline-block h-2.5 w-2.5 flex-none rounded-full" style={{ background: WORK_SHIFT_COLOR_HEX[shift.color] }} />
          <div className="min-w-0 flex-1">
            <b className="block text-[13.5px] font-medium text-slate-900">{shift.name}</b>
            <span className="text-xs tabular-nums text-slate-500">
              {shift.startTime}–{shift.endTime} · {formatHours(hoursBetween(shift.startTime, shift.endTime))} giờ
            </span>
          </div>
          <SelectionCheckbox checked={shiftIds.includes(shift.id)} onChange={() => toggle(shift.id)} ariaLabel={`Chọn ${shift.name}`} />
        </label>
      ))}
      <div className="flex flex-col gap-2 px-4 py-3">
        <Button type="button" className="w-full" loading={applying} disabled={days.length === 0 || shiftIds.length === 0} onClick={() => onApply(shiftIds)}>
          Áp dụng cho {days.length} ngày
        </Button>
        <Button type="button" variant="secondary" className="w-full" onClick={onClear}>
          Bỏ chọn
        </Button>
      </div>
    </aside>
  );
}
