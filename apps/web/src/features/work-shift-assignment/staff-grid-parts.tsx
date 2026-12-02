import type { CSSProperties } from 'react';
import { WEEKDAY_SHORT, weekdayIndex } from './schedule-dates';

/** Nền gạch chéo cho ngày phòng khám nghỉ. */
export const CLOSED_BACKGROUND = 'repeating-linear-gradient(135deg, rgba(100,116,139,.07) 0 6px, transparent 6px 12px)';

/** Hàng tiêu đề của hai lưới "Lịch làm việc nhân viên": ô góc + 7 ngày (hôm nay là vòng tròn xanh ở số ngày), gạch chân xanh 2px. */
export function StaffGridHeader({ days, today, corner }: { days: readonly string[]; today: string; corner: string }) {
  return (
    <>
      <div className="flex items-center border-b-2 border-blue-600 bg-slate-100 px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-slate-800">{corner}</div>
      {days.map((day) => {
        const isToday = day === today;
        return (
          <div key={day} className="border-b-2 border-blue-600 bg-slate-100 px-2.5 py-2 text-center">
            <div className="text-[11px] font-medium uppercase tracking-[.04em] text-slate-500">{WEEKDAY_SHORT[weekdayIndex(day)]}</div>
            <div
              className={`inline-flex h-[26px] min-w-[26px] items-center justify-center rounded-full text-[15px] font-medium tabular-nums ${isToday ? 'bg-blue-600 text-white' : 'text-slate-900'}`}
            >
              {Number(day.slice(8, 10))}
            </div>
          </div>
        );
      })}
    </>
  );
}

/** Avatar tròn chữ cái đầu. `style` để tô theo màu ca ở chế độ "Theo ca"; mặc định nền xanh nhạt chữ xanh. */
export function InitialsAvatar({ initials, size = 30, style, className = '' }: { initials: string; size?: number; style?: CSSProperties; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`flex flex-none items-center justify-center rounded-full text-[11px] font-medium ${style ? '' : 'bg-blue-50 text-blue-600'} ${className}`}
      style={{ width: size, height: size, ...style }}
    >
      {initials}
    </span>
  );
}
