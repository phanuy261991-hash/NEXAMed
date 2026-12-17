import { useEffect, useMemo, useState } from 'react';
import { Clock, Globe, Lock, PersonSimpleWalk, Phone, Plus, Syringe, type Icon } from '@phosphor-icons/react';
import type { AppointmentSource, AppointmentSummary, BusinessHours, DoctorOption } from '@nexamed/shared';
import { EmptyState } from '../../shared/ui/EmptyState';
import { APPOINTMENT_SOURCE_LABEL, APPOINTMENT_STATUS_META, getNoShowCountdownTier, isAppointmentLate, noShowCountdownTierMeta } from './appointment-status';
import {
  GRID_STEP_MINUTES,
  ROW_HEIGHT_PX,
  type GridLeaveBlock,
  extendRangeWithShifts,
  generateSlotLabels,
  getVietnamTodayDateString,
  minutesToLabel,
  resolveDayHours,
  toMinutes,
  vietnamNowMinutes,
  vnTimeOfDayMinutes,
} from './schedule-grid.utils';
import { WORK_SHIFT_COLOR_HEX } from '../clinic/WorkShiftFormModal';

/** Khớp `DoctorWorkShiftBlock` ở `@nexamed/shared` — định nghĩa lại field cần dùng, tránh kéo
 * thêm import không cần thiết chỉ cho 1 kiểu dữ liệu nhỏ. */
interface DoctorShiftBlock {
  name: string;
  color: string;
  startTime: string;
  endTime: string;
}

const TIME_COL_WIDTH = 64;
const DOCTOR_COL_MIN_WIDTH = 180;

const SOURCE_ICON: Record<AppointmentSource, Icon> = { phone: Phone, online: Globe, walk_in: PersonSimpleWalk, vaccine_pack: Syringe };

function initials(fullName: string): string {
  return fullName
    .split(' ')
    .filter((w) => /^[\p{L}]/u.test(w))
    .slice(-2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

/**
 * Chế độ lưới (S2-09, APP-01) — cột = bác sĩ, hàng = khung giờ (bước 30 phút, đã chốt qua mockup).
 * Cột sinh động theo `doctors` (không hard-code số lượng), tự cuộn ngang khi nhiều bác sĩ
 * (`overflow-x-auto` trên khung ngoài). Exclusion constraint C2 ở DB đảm bảo một bác sĩ không bao
 * giờ có 2 lịch hẹn `SCHEDULED` chồng giờ, nên không cần xử lý thẻ chồng nhau trong cùng cột.
 */
export function AppointmentGridView({
  date,
  appointments,
  doctors,
  businessHours,
  noShowThresholdMinutes,
  noShowAutoEnabled,
  doctorWorkShifts = {},
  blockBookingOutsideWorkShift = false,
  doctorLeave = {},
  onSlotClick,
  onCardClick,
}: {
  date: string;
  appointments: AppointmentSummary[];
  doctors: DoctorOption[];
  businessHours: BusinessHours | null;
  noShowThresholdMinutes: number;
  noShowAutoEnabled: boolean;
  /** "Đăng ký ca làm việc" Giai đoạn 2 — key = doctorId, rỗng/vắng mặt = bác sĩ đó CHƯA đăng ký ca
   * hôm nay (không giới hạn gì thêm, giữ nguyên hành vi cũ). */
  doctorWorkShifts?: Record<string, DoctorShiftBlock[]>;
  /** `ClinicSettings.blockBookingOutsideWorkShiftEnabled` — bật thì ô ngoài ca đã đăng ký không
   * bấm được (chỉ áp dụng cho bác sĩ CÓ đăng ký ca hôm đó); tắt thì vẫn bấm được, chỉ tô gạch chéo
   * để cảnh báo trực quan. */
  blockBookingOutsideWorkShift?: boolean;
  /** "Đơn xin nghỉ" (#224) — key = doctorId. Khung ĐÃ DUYỆT tô gạch chéo đỏ + không bấm đặt lịch được (chặn cứng, bất kể công tắc ca); khung CHỜ DUYỆT chỉ hiện nhãn hổ phách ở đầu cột. */
  doctorLeave?: Record<string, GridLeaveBlock[]>;
  onSlotClick: (doctorId: string, time: string) => void;
  onCardClick: (appointment: AppointmentSummary) => void;
}) {
  const allShiftsToday = useMemo(() => Object.values(doctorWorkShifts).flat(), [doctorWorkShifts]);
  const range = useMemo(() => {
    const base = resolveDayHours(businessHours, date);
    return base ? extendRangeWithShifts(base, allShiftsToday) : null;
  }, [businessHours, date, allShiftsToday]);
  const slots = useMemo(() => (range ? generateSlotLabels(range) : []), [range]);
  const totalHeight = slots.length * ROW_HEIGHT_PX;
  const isToday = date === getVietnamTodayDateString();

  const [nowMinutes, setNowMinutes] = useState(() => vietnamNowMinutes());
  useEffect(() => {
    if (!isToday) return;
    const timer = setInterval(() => setNowMinutes(vietnamNowMinutes()), 60_000);
    return () => clearInterval(timer);
  }, [isToday]);

  const byDoctor = useMemo(() => {
    const map = new Map<string, AppointmentSummary[]>();
    for (const a of appointments) {
      // Lịch cả ngày (không bác sĩ) không vào lưới — trang Lịch hẹn đã tách ra dải "Tiêm chủng cả ngày".
      if (!a.doctorId) continue;
      const list = map.get(a.doctorId) ?? [];
      list.push(a);
      map.set(a.doctorId, list);
    }
    return map;
  }, [appointments]);

  if (!range) {
    return (
      <EmptyState
        icon={Clock}
        title="Phòng khám không làm việc ngày này"
        description="Theo cấu hình giờ làm việc hiện tại. Chọn ngày khác hoặc cập nhật cấu hình ở Quản trị."
      />
    );
  }

  if (doctors.length === 0) {
    return (
      <EmptyState
        icon={Clock}
        title="Chưa có bác sĩ nào"
        description="Vào Quản trị để tạo tài khoản và gán vai trò bác sĩ trước khi đặt lịch."
      />
    );
  }

  const startMin = toMinutes(range.open);
  const nowTop = isToday && nowMinutes >= startMin && nowMinutes < toMinutes(range.close) ? ((nowMinutes - startMin) / GRID_STEP_MINUTES) * ROW_HEIGHT_PX : null;

  return (
    <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white shadow-sm">
      <div
        className="grid"
        style={{ gridTemplateColumns: `${TIME_COL_WIDTH}px repeat(${doctors.length}, minmax(${DOCTOR_COL_MIN_WIDTH}px, 1fr))`, minWidth: TIME_COL_WIDTH + doctors.length * DOCTOR_COL_MIN_WIDTH }}
      >
        {/* Header — mỗi ô là 1 grid item riêng ở hàng 1 (không bọc div spanning, để tự thẳng
            hàng với thân bảng ở hàng 2 mà không cần grid-cols-subgrid). */}
        <div className="sticky top-0 z-10 border-b-2 border-blue-600 bg-slate-100" />
        {doctors.map((d) => {
          const shifts = doctorWorkShifts[d.id] ?? [];
          const leaves = doctorLeave[d.id] ?? [];
          const approvedLeaves = leaves.filter((l) => l.status === 'APPROVED');
          const pendingLeaves = leaves.filter((l) => l.status === 'PENDING');
          const needHandling = (byDoctor.get(d.id) ?? []).filter((a) => a.doctorOnLeave && a.status === 'SCHEDULED').length;
          const onLeave = approvedLeaves.length > 0;
          return (
            <div
              key={d.id}
              className={`sticky top-0 z-10 flex flex-col gap-1 border-b-2 border-l border-slate-200 px-3.5 py-2 ${onLeave ? 'border-b-rose-600 bg-rose-50' : 'border-b-blue-600 bg-slate-100'}`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-[30px] w-[30px] flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white ${
                    onLeave ? 'bg-rose-600' : 'bg-blue-600'
                  }`}
                >
                  {initials(d.displayName ?? d.fullName)}
                </div>
                <div className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-slate-900">{d.displayName ?? d.fullName}</div>
                <span className="flex-shrink-0 text-[11.5px] tabular-nums text-slate-500">{(byDoctor.get(d.id) ?? []).length} lịch</span>
              </div>
              {shifts.length > 0 ? (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-[39px]">
                  {shifts.map((s, i) => (
                    <span key={i} className="flex items-center gap-1.5 text-[11.5px] text-slate-500">
                      <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ background: WORK_SHIFT_COLOR_HEX[s.color as keyof typeof WORK_SHIFT_COLOR_HEX] }} />
                      {s.startTime}–{s.endTime} · {s.name}
                    </span>
                  ))}
                </div>
              ) : (
                <div className="pl-[39px] text-[11.5px] text-slate-500">Chưa đăng ký ca — theo giờ chung</div>
              )}
              {onLeave && (
                <div className="pl-[39px] text-[11.5px] font-semibold text-rose-700">
                  Nghỉ {approvedLeaves.map((l) => (l.isWholeDay ? 'cả ngày' : (l.workShiftName ?? 'ca'))).join(', ')}
                  {needHandling > 0 && ` · ${needHandling} lịch cần xử lý`}
                </div>
              )}
              {pendingLeaves.length > 0 && (
                <div className="pl-[39px]">
                  <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    Chờ duyệt nghỉ {pendingLeaves.map((l) => (l.isWholeDay ? 'cả ngày' : (l.workShiftName ?? 'ca'))).join(', ')}
                  </span>
                </div>
              )}
            </div>
          );
        })}

        {/* Cột giờ */}
        <div className="relative border-r border-slate-200" style={{ height: totalHeight }}>
          {slots.map((label, i) => (
            <div
              key={label}
              className="absolute right-2 text-right text-[11.5px] font-semibold tabular-nums text-slate-500"
              style={{ top: i * ROW_HEIGHT_PX + 4 }}
            >
              {label}
            </div>
          ))}
          {/* Nhãn giờ đóng cửa (biên dưới) — mỗi nhãn ở trên chỉ đánh dấu ĐẦU 1 khung 30 phút, nên
              hàng cuối ("16:30") trông như lưới dừng ở đó dù thực chất khung đó kéo dài tới đúng
              giờ đóng cửa. Thêm nhãn biên `range.close` ngay dưới hàng cuối để xác nhận trực quan
              lưới đã hiển thị đủ tới giờ đóng cửa thật (phát hiện thật lúc chủ dự án xem trên màn
              hình: "chỉ hiển thị đến 16h30 trong khi giờ làm việc là 7h30-17h"). */}
          <div
            className="absolute right-2 text-right text-[11.5px] font-semibold tabular-nums text-slate-500"
            style={{ top: totalHeight - 6 }}
          >
            {range.close}
          </div>
          {/* Chấm + nhãn giờ của đường kẻ "bây giờ" — phần đường kẻ nằm trong từng cột bác sĩ bên
              dưới (mỗi cột tự vẽ đoạn ngang cùng toạ độ `top`, ghép lại thành một đường liền mạch
              qua các cột — tránh đặt overlay làm 1 grid item riêng chồng lên hàng 2: item chiếm
              trọn `grid-row: 2` khiến thuật toán auto-placement né toàn bộ hàng 2, đẩy các cột
              giờ/bác sĩ auto-placed xuống hàng 3, lỗi hiển thị thật đã gặp — "trống" toàn bộ thân
              bảng dù DOM/chiều cao vẫn đúng). */}
          {nowTop !== null && (
            <div className="pointer-events-none absolute inset-x-0 z-20" style={{ top: nowTop }}>
              <span className="absolute right-0 top-1/2 h-2 w-2 translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-600 ring-2 ring-white" />
              <span className="absolute -top-2.5 left-0.5 whitespace-nowrap rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                {minutesToLabel(nowMinutes)}
              </span>
            </div>
          )}
        </div>

        {/* Cột bác sĩ */}
        {doctors.map((doctor) => {
          const doctorAppointments = byDoctor.get(doctor.id) ?? [];
          const occupied = doctorAppointments.map((a) => {
            const start = (vnTimeOfDayMinutes(a.scheduledAt) - startMin) / GRID_STEP_MINUTES;
            return { start, end: start + a.durationMinutes / GRID_STEP_MINUTES, appointment: a };
          });

          // "Đăng ký ca làm việc" Giai đoạn 2 — bác sĩ CHƯA đăng ký ca nào hôm nay thì
          // `shiftWindows` rỗng, `isInsideShift()` luôn `true` (giữ nguyên hành vi cũ, không gạch
          // chéo/không chặn gì thêm).
          const shiftWindows = (doctorWorkShifts[doctor.id] ?? []).map((s) => ({ start: toMinutes(s.startTime), end: toMinutes(s.endTime) }));
          const hasShifts = shiftWindows.length > 0;
          function isInsideShift(rowStartMin: number): boolean {
            return !hasShifts || shiftWindows.some((w) => rowStartMin >= w.start && rowStartMin < w.end);
          }
          // Khung nghỉ ĐÃ DUYỆT — ô trống trong khung không đặt lịch được (backend cũng chặn 409).
          const approvedWindows = (doctorLeave[doctor.id] ?? []).filter((l) => l.status === 'APPROVED');
          function isOnLeave(rowStartMin: number): GridLeaveBlock | undefined {
            return approvedWindows.find((l) => rowStartMin >= l.startMinute && rowStartMin < l.endMinute);
          }

          return (
            <div
              key={doctor.id}
              className="relative border-r border-slate-200 last:border-r-0"
              style={{
                height: totalHeight,
                backgroundImage: `repeating-linear-gradient(to bottom, transparent, transparent ${ROW_HEIGHT_PX - 1}px, #e2e8f0 ${ROW_HEIGHT_PX - 1}px, #e2e8f0 ${ROW_HEIGHT_PX}px)`,
              }}
            >
              {slots.map((label, i) => {
                const row = i;
                const isOccupied = occupied.some((o) => row >= o.start && row < o.end);
                if (isOccupied) return null;

                const rowStartMin = startMin + i * GRID_STEP_MINUTES;
                const leaveHere = isOnLeave(rowStartMin);
                if (leaveHere) {
                  return (
                    <div
                      key={label}
                      title={`Bác sĩ nghỉ ${leaveHere.isWholeDay ? 'cả ngày' : (leaveHere.workShiftName ?? 'ca này')} (đã duyệt) — không đặt lịch được`}
                      className="absolute left-0.5 right-0.5 cursor-not-allowed rounded-md"
                      style={{
                        top: i * ROW_HEIGHT_PX,
                        height: ROW_HEIGHT_PX - 2,
                        backgroundImage: 'repeating-linear-gradient(135deg, rgba(225,29,72,0.10) 0px, rgba(225,29,72,0.10) 6px, transparent 6px, transparent 12px)',
                      }}
                    />
                  );
                }
                const inside = isInsideShift(rowStartMin);
                if (!inside && blockBookingOutsideWorkShift) {
                  // Ngoài ca đã đăng ký + đang BẬT chặn cứng — không cho bấm, chỉ tô gạch chéo +
                  // tooltip giải thích lý do (title thuần, không cần component riêng cho trạng thái
                  // thuần hiển thị này).
                  return (
                    <div
                      key={label}
                      title={`Ngoài ca làm việc bác sĩ đã đăng ký — bật ở "Cấu hình phòng khám" → "Lịch hẹn" nếu muốn tắt`}
                      className="absolute left-0.5 right-0.5 cursor-not-allowed rounded-md"
                      style={{
                        top: i * ROW_HEIGHT_PX,
                        height: ROW_HEIGHT_PX - 2,
                        backgroundImage: 'repeating-linear-gradient(135deg, rgba(100,116,139,0.14) 0px, rgba(100,116,139,0.14) 5px, transparent 5px, transparent 10px)',
                      }}
                    />
                  );
                }
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => onSlotClick(doctor.id, label)}
                    aria-label={`Đặt lịch ${label} với ${doctor.displayName ?? doctor.fullName}`}
                    title={!inside ? 'Ngoài ca làm việc bác sĩ đã đăng ký — vẫn đặt được (chỉ cảnh báo)' : undefined}
                    className="group absolute left-0.5 right-0.5 flex items-center justify-center rounded-md hover:bg-blue-50/70 hover:outline hover:outline-1 hover:outline-dashed hover:outline-blue-300 focus-visible:bg-blue-50/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500"
                    style={{
                      top: i * ROW_HEIGHT_PX,
                      height: ROW_HEIGHT_PX - 2,
                      backgroundImage: inside
                        ? undefined
                        : 'repeating-linear-gradient(135deg, rgba(100,116,139,0.14) 0px, rgba(100,116,139,0.14) 5px, transparent 5px, transparent 10px)',
                    }}
                  >
                    {/* Chỉ hiện khi rê chuột/focus bàn phím: nút tròn xanh + giờ của ô, báo rõ "bấm vào đây là đặt lịch giờ này" thay cho dấu + trơn. */}
                    <span className="hidden items-center gap-1.5 rounded-full bg-blue-600 py-1 pl-1.5 pr-3 text-xs font-semibold text-white group-hover:flex group-focus-visible:flex">
                      <span className="flex h-[18px] w-[18px] items-center justify-center rounded-full bg-white/25">
                        <Plus size={12} weight="bold" aria-hidden="true" />
                      </span>
                      Đặt lịch {label}
                    </span>
                  </button>
                );
              })}

              {occupied.map(({ start, appointment: a }) => {
                const late = isAppointmentLate(a.status, a.scheduledAt, noShowThresholdMinutes);
                const countdownTier = getNoShowCountdownTier(a.status, a.scheduledAt, noShowThresholdMinutes, noShowAutoEnabled);
                const countdown = countdownTier ? noShowCountdownTierMeta(countdownTier) : null;
                const meta = APPOINTMENT_STATUS_META[a.status];
                // Lịch do người khác tạo (vai trò chỉ xem lịch do mình tạo, #323): chỉ ô bận — không tên, không nguồn; bấm mở hộp thông báo.
                if (a.restricted) {
                  const lockCompact = a.durationMinutes < GRID_STEP_MINUTES;
                  const lockStart = minutesToLabel(vnTimeOfDayMinutes(a.scheduledAt));
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => onCardClick(a)}
                      title="Lịch do người khác tạo"
                      className={`absolute left-1 right-1 cursor-not-allowed overflow-hidden rounded-[7px] border border-dashed border-slate-300 bg-slate-100 text-left ${
                        lockCompact ? 'flex items-center gap-2 px-2' : 'px-2 py-1'
                      } ${a.status === 'CANCELLED' || a.status === 'RESCHEDULED' ? 'opacity-70' : ''}`}
                      style={{ top: start * ROW_HEIGHT_PX + 2, height: (a.durationMinutes / GRID_STEP_MINUTES) * ROW_HEIGHT_PX - 4 }}
                    >
                      {lockCompact ? (
                        <>
                          <span className="text-[11px] tabular-nums text-slate-500">{lockStart}</span>
                          <span className="flex items-center gap-1 text-xs text-slate-500">
                            <Lock size={13} aria-hidden="true" />
                            Đã có lịch
                          </span>
                        </>
                      ) : (
                        <>
                          <div className="text-[11px] tabular-nums text-slate-500">
                            {lockStart}–{minutesToLabel(vnTimeOfDayMinutes(a.scheduledAt) + a.durationMinutes)}
                          </div>
                          <div className="mt-0.5 flex items-center gap-1 text-[12.5px] text-slate-500">
                            <Lock size={13} aria-hidden="true" />
                            Đã có lịch
                          </div>
                        </>
                      )}
                    </button>
                  );
                }
                // "Cần xử lý" (#224): lịch còn "Đã đặt" nằm trong khung nghỉ đã duyệt của bác sĩ.
                const needsHandling = a.doctorOnLeave === true && a.status === 'SCHEDULED';
                const SourceIcon = SOURCE_ICON[a.source ?? 'phone']; // `source` chỉ null ở lịch bị ẩn (đã trả về ở trên)
                const startLabel = minutesToLabel(vnTimeOfDayMinutes(a.scheduledAt));
                // Chữ nhỏ ở góc phải thẻ: trạng thái khác "Đã đặt" (thiết kế lại 01/12/2026, thay huy hiệu đặc/vạch màu cũ).
                const tag = needsHandling
                  ? 'Cần xử lý'
                  : late
                    ? 'Trễ hẹn'
                    : a.status === 'SCHEDULED'
                      ? null
                      : a.status === 'NO_SHOW' && a.noShowAutoMarked
                        ? `${meta.label} (tự động)`
                        : meta.label;
                const tone = needsHandling
                  ? { text: 'text-rose-700', bg: 'bg-white', border: 'border-[1.5px] border-rose-500' }
                  : late
                    ? { text: 'text-amber-700', bg: 'bg-amber-50', border: 'border border-amber-200' }
                    : countdown
                      ? { text: countdown.text, bg: countdown.bg, border: `border ${countdown.border}` }
                      : { text: meta.text, bg: meta.bg, border: `border ${meta.cardBorder}` };
                const compact = a.durationMinutes < GRID_STEP_MINUTES;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onCardClick(a)}
                    className={`absolute left-1 right-1 overflow-hidden rounded-[7px] text-left ${tone.border} ${tone.bg} ${
                      compact ? 'flex items-center gap-2 px-2' : 'px-2 py-1'
                    } ${a.status === 'CANCELLED' || a.status === 'RESCHEDULED' ? 'opacity-70' : ''}`}
                    style={{ top: start * ROW_HEIGHT_PX + 2, height: (a.durationMinutes / GRID_STEP_MINUTES) * ROW_HEIGHT_PX - 4 }}
                  >
                    {compact ? (
                      <>
                        <span className={`text-[11px] tabular-nums ${tone.text}`}>{startLabel}</span>
                        <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-900">{a.fullName}</span>
                      </>
                    ) : (
                      <>
                        <div className={`flex items-center gap-1.5 text-[11px] tabular-nums ${tone.text}`}>
                          {late && <Clock size={11} weight="bold" aria-hidden="true" />}
                          <span className="flex-shrink-0">
                            {startLabel}–{minutesToLabel(vnTimeOfDayMinutes(a.scheduledAt) + a.durationMinutes)}
                          </span>
                          {tag && <span className="ml-auto min-w-0 truncate text-[10.5px]">{tag}</span>}
                        </div>
                        <div className={`truncate text-[12.5px] font-semibold text-slate-900 ${a.status === 'CANCELLED' || a.status === 'RESCHEDULED' ? 'line-through' : ''}`}>
                          {a.fullName}
                        </div>
                        {countdown && !late && !needsHandling ? (
                          <div className={`truncate text-[11px] font-semibold ${countdown.text}`}>{countdown.label}</div>
                        ) : (
                          <div className="flex items-center gap-1 truncate text-[11px] text-slate-500">
                            <SourceIcon size={12} aria-hidden="true" className="flex-shrink-0" />
                            {a.source ? APPOINTMENT_SOURCE_LABEL[a.source] : ''}
                          </div>
                        )}
                      </>
                    )}
                  </button>
                );
              })}

              {/* Đoạn đường kẻ "bây giờ" thuộc cột này — mỗi cột tự vẽ đoạn ngang cùng toạ độ
                  `top` (đều tính từ cùng gốc `startMin`), ghép lại thành một đường liền mạch qua
                  hết các cột. Chấm + nhãn giờ đặt một lần duy nhất ở cột giờ bên trái (xem trên). */}
              {nowTop !== null && (
                <div
                  className="pointer-events-none absolute inset-x-0 z-20 border-t-[1.5px] border-dashed border-rose-500"
                  style={{ top: nowTop }}
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
