import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarBlank, CaretLeft, CaretRight, ListBullets, Lock, Plus, SquaresFour, Warning } from '@phosphor-icons/react';
import type { AppointmentSummary } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { AppointmentDetailPanel } from './AppointmentDetailPanel';
import { AppointmentGridView } from './AppointmentGridView';
import { AppointmentListView } from './AppointmentListView';
import { AppointmentQuickCreatePanel } from './AppointmentQuickCreatePanel';
import { LeaveAttentionPanel } from './LeaveAttentionPanel';
import { RestrictedAppointmentDialog } from './RestrictedAppointmentDialog';
import { VaccineDayPanel, VaccineDayStrip } from './VaccineDayPanel';
import { useModulePackEnabled } from '../module-pack/module-pack.queries';
import { useAppointmentTypes } from './appointment-type';
import { useAppointmentsByDateQuery, useDoctorWorkShiftsQuery, useDoctorsQuery, useScheduleConfigQuery, useVaccineAppointmentDosesQuery } from './appointment.queries';
import { addDays, formatDateLabel, getVietnamTodayDateString, selectGridDoctors } from './schedule-grid.utils';

/**
 * Khớp `DEFAULT_NO_SHOW_THRESHOLD_MINUTES` ở `@nexamed/shared` — khai riêng ở đây thay vì import
 * thẳng (hằng số giá trị thuần không export được qua `vite build`, cùng lỗi bundler #032/#091).
 */
const DEFAULT_NO_SHOW_THRESHOLD_MINUTES = 60;

/** Dải số đếm theo trạng thái cạnh ngày (thay chú giải màu cũ, mockup đã duyệt 01/12/2026). */
const STATUS_CHIPS: { label: string; dot: string; statuses: AppointmentSummary['status'][] }[] = [
  { label: 'Đã đặt', dot: 'bg-blue-600', statuses: ['SCHEDULED'] },
  { label: 'Đã chuyển khám', dot: 'bg-emerald-500', statuses: ['CONVERTED'] },
  { label: 'Không đến', dot: 'bg-amber-500', statuses: ['NO_SHOW'] },
  { label: 'Đã huỷ / dời', dot: 'bg-slate-300', statuses: ['CANCELLED', 'RESCHEDULED'] },
];

/**
 * Lịch hẹn (S2-09, APP-01) — 2 chế độ hiển thị đã duyệt qua mockup: lưới theo bác sĩ/khung giờ
 * (mặc định) và danh sách (List Screen Pattern). Toggle bằng state cục bộ, không phải 2 route
 * riêng — cùng breadcrumb.
 */
export function AppointmentSchedulePage() {
  useBreadcrumb([{ label: 'Tiếp nhận và Đặt lịch' }, { label: 'Lịch hẹn' }]);

  // Liên kết sâu từ Tổng quan lễ tân (#284): `?date=YYYY-MM-DD&appointmentId=…&mode=reschedule` mở trang ở đúng ngày và mở sẵn chi tiết lịch đó.
  const [searchParams, setSearchParams] = useSearchParams();
  const [date, setDate] = useState(() => {
    const fromLink = searchParams.get('date');
    return fromLink && /^\d{4}-\d{2}-\d{2}$/.test(fromLink) ? fromLink : getVietnamTodayDateString();
  });
  const [view, setView] = useState<'grid' | 'list'>('grid');
  // Lọc danh sách theo Loại lịch hẹn (#339); 'ALL' = không lọc. Chỉ có ở chế độ Danh sách (lưới theo ngày/bác sĩ không lọc).
  const [typeFilter, setTypeFilter] = useState('ALL');
  const appointmentTypes = useAppointmentTypes();
  // `book=1` (từ trang Hẹn tái khám, #285): mở sẵn form Đặt lịch với tên/SĐT/bác sĩ điền sẵn; tham số bị xoá khỏi địa chỉ ngay sau đó.
  // `type=<mã loại lịch hẹn>` (nút "Hẹn" ở sổ tiêm, #341 lát 4c): chọn sẵn loại lịch hẹn, ví dụ TIEM_CHUNG; ngày lấy từ `date`.
  const [quickCreate, setQuickCreate] = useState<{ open: boolean; doctorId: string | null; time: string; prefill: { fullName: string; phone: string; reason: string; typeCode: string } | null }>(() => {
    if (searchParams.get('book') !== '1') return { open: false, doctorId: null, time: '08:00', prefill: null };
    const doctor = searchParams.get('doctorId');
    return {
      open: true,
      doctorId: doctor && /^[0-9a-f-]{36}$/i.test(doctor) ? doctor : null,
      time: '08:00',
      prefill: { fullName: searchParams.get('name') ?? '', phone: searchParams.get('phone') ?? '', reason: searchParams.get('reason') ?? '', typeCode: searchParams.get('type') ?? '' },
    };
  });
  const [detailAppointment, setDetailAppointment] = useState<AppointmentSummary | null>(null);
  // Lịch do người khác tạo mà vai trò chỉ xem lịch của mình (#323): bấm vào chỉ mở hộp thông báo, không mở panel chi tiết.
  const [restrictedAppointment, setRestrictedAppointment] = useState<AppointmentSummary | null>(null);
  // "Đơn xin nghỉ" (#224): chế độ mở sẵn của panel chi tiết (từ danh sách "Cần xử lý"), công tắc bác sĩ chưa đăng ký ca, panel "Cần xử lý".
  const [detailMode, setDetailMode] = useState<'view' | 'edit' | 'reschedule'>('view');
  const [showUnregistered, setShowUnregistered] = useState(false);
  const [attentionOpen, setAttentionOpen] = useState(false);
  // Panel "Tiêm chủng cả ngày" (mockup T2, #341 lát lịch hẹn) — mở bằng dải phía trên lưới; mở panel này thì đóng "Cần xử lý" và ngược lại.
  const [vaccinePanelOpen, setVaccinePanelOpen] = useState(false);
  const vaccinationEnabled = useModulePackEnabled('vaccination').enabled;

  const doctorsQuery = useDoctorsQuery();
  const scheduleConfigQuery = useScheduleConfigQuery();
  const dayQuery = useAppointmentsByDateQuery(date);
  const doctorWorkShiftsQuery = useDoctorWorkShiftsQuery(date);

  const doctors = doctorsQuery.data?.items ?? [];
  const dayAppointments = dayQuery.data?.items ?? [];
  // Lịch Tiêm chủng cả ngày không có giờ/bác sĩ: không nằm trong lưới, gom vào dải + panel riêng (danh sách vẫn hiện đủ).
  const timedAppointments = dayAppointments.filter((a): a is AppointmentSummary & { doctorId: string } => !a.isAllDay && a.doctorId !== null);
  const allDayAppointments = dayAppointments.filter((a) => a.isAllDay);
  const vaccineDosesQuery = useVaccineAppointmentDosesQuery(date, vaccinationEnabled && allDayAppointments.length > 0);
  const creatorScopeEnabled = scheduleConfigQuery.data?.appointmentCreatorScopeEnabled ?? false;
  const restrictedCount = dayAppointments.filter((a) => a.restricted === true).length;
  const defaultDuration = scheduleConfigQuery.data?.slotDurationMinutes ?? 15;
  const noShowThresholdMinutes = scheduleConfigQuery.data?.noShowThresholdMinutes ?? DEFAULT_NO_SHOW_THRESHOLD_MINUTES;
  const noShowAutoEnabled = scheduleConfigQuery.data?.noShowAutoEnabled ?? false;
  const blockBookingOutsideWorkShift = scheduleConfigQuery.data?.blockBookingOutsideWorkShiftEnabled ?? false;
  const shiftsByDoctor = doctorWorkShiftsQuery.data?.byDoctorId ?? {};
  const leaveByDoctor = doctorWorkShiftsQuery.data?.leaveByDoctorId ?? {};
  // Chỉ lưới lọc bác sĩ theo ca; danh sách/panel Đặt lịch giữ nguyên `doctors` đầy đủ.
  const gridSelection = selectGridDoctors({ doctors, shiftsByDoctor, leaveByDoctor, appointments: timedAppointments, showUnregistered });
  const unregisteredTotal = doctors.filter((d) => (shiftsByDoctor[d.id] ?? []).length === 0).length;
  const needAttention = dayAppointments
    .filter((a) => a.doctorOnLeave === true && a.status === 'SCHEDULED')
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const doctorNameById = new Map(doctors.map((d) => [d.id, d.displayName ?? d.fullName]));

  function openQuickCreate(doctorId: string | null, time: string) {
    setDetailAppointment(null);
    setQuickCreate({ open: true, doctorId, time, prefill: null });
  }

  function openDetail(appointment: AppointmentSummary, mode: 'view' | 'edit' | 'reschedule' = 'view') {
    if (appointment.restricted) {
      setQuickCreate((s) => ({ ...s, open: false }));
      setDetailAppointment(null);
      setRestrictedAppointment(appointment);
      return;
    }
    setQuickCreate((s) => ({ ...s, open: false }));
    setDetailMode(mode);
    setDetailAppointment(appointment);
  }

  // Mở chi tiết lịch được liên kết ngay khi danh sách ngày tải xong, rồi xoá tham số để tải lại trang không mở lại; không tìm thấy (đã tiếp nhận/huỷ) thì chỉ xoá tham số.
  const linkedAppointmentId = searchParams.get('appointmentId');
  useEffect(() => {
    if (searchParams.get('book')) setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ xoá tham số một lần khi vào trang
  }, []);
  useEffect(() => {
    if (!linkedAppointmentId || !dayQuery.data) return;
    const found = dayQuery.data.items.find((a) => a.id === linkedAppointmentId);
    if (found) openDetail(found, searchParams.get('mode') === 'reschedule' ? 'reschedule' : 'view');
    setSearchParams({}, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ chạy lại khi liên kết đổi hoặc danh sách ngày về xong
  }, [linkedAppointmentId, dayQuery.data]);

  const loadingBase = doctorsQuery.isPending || scheduleConfigQuery.isPending;
  const baseError = doctorsQuery.error ?? scheduleConfigQuery.error;

  // Phím tắt F2 = bấm nút "Đặt lịch" — bỏ qua khi đang gõ trong một ô nhập/textarea/select khác
  // (ví dụ ô tìm kiếm ở trang khác điều hướng tới đây) để không cướp phím tắt hệ điều hành/trình
  // duyệt có thể gán riêng cho ô đó.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'F2') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      openQuickCreate(null, '08:00');
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <div className="flex h-full flex-col gap-2.5 p-3">
      <h1 className="sr-only">Lịch hẹn</h1>

      {/* Gộp 2 hàng công cụ cũ (nút "Đặt lịch" riêng + hàng điều hướng ngày) thành 1 hàng —
          nhường thêm vùng nhìn thấy cho lưới mà không đổi ROW_HEIGHT_PX/bước 30 phút (quyết
          định đã chốt lúc S2-09, không tự đổi mật độ dữ liệu — xem docs/CURRENT.md). */}
      <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2.5 px-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setDate((d) => addDays(d, -1))}
            aria-label="Ngày trước"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
          >
            <CaretLeft size={15} weight="bold" />
          </button>
          <span className="min-w-[200px] px-1.5 text-center text-[17px] font-semibold text-slate-900">{formatDateLabel(date)}</span>
          <button
            type="button"
            onClick={() => setDate((d) => addDays(d, 1))}
            aria-label="Ngày sau"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-900"
          >
            <CaretRight size={15} weight="bold" />
          </button>
          <button
            type="button"
            onClick={() => setDate(getVietnamTodayDateString())}
            className="rounded-md px-2 py-1.5 text-[13px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            Hôm nay
          </button>
          {dayQuery.isSuccess && (
            <>
              <span aria-live="polite" className="text-[13.5px] font-semibold text-slate-700">
                <span className="tabular-nums text-blue-600">{dayAppointments.length}</span> lịch hẹn
              </span>
              <div className="flex flex-wrap gap-1.5">
                {STATUS_CHIPS.map((chip) => (
                  <span key={chip.label} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-0.5 pl-2 pr-2.5 text-[12.5px] text-slate-700">
                    <span className={`h-2 w-2 rounded-full ${chip.dot}`} aria-hidden="true" />
                    {chip.label}
                    <span className="font-semibold tabular-nums text-slate-900">{dayAppointments.filter((a) => chip.statuses.includes(a.status)).length}</span>
                  </span>
                ))}
              </div>
              {restrictedCount > 0 && (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-0.5 pl-2 pr-2.5 text-[12.5px] text-slate-700">
                    <span className="h-2 w-2 rounded-full bg-brand-teal" aria-hidden="true" />
                    Do tôi tạo
                    <span className="font-semibold tabular-nums text-slate-900">{dayAppointments.length - restrictedCount}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-0.5 pl-2 pr-2.5 text-[12.5px] text-slate-700">
                    <span className="h-2 w-2 rounded-full bg-slate-300" aria-hidden="true" />
                    Người khác tạo
                    <span className="font-semibold tabular-nums text-slate-900">{restrictedCount}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[12.5px] text-slate-500">
                    <Lock size={13} aria-hidden="true" />
                    Lịch người khác tạo chỉ hiện ô bận
                  </span>
                </>
              )}
            </>
          )}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-3">
          {dayQuery.isSuccess && needAttention.length > 0 && (
            <Button
              type="button"
              variant="danger"
              className="px-3 py-1.5 text-[13px] font-semibold"
              onClick={() => {
                setAttentionOpen((o) => !o);
                setVaccinePanelOpen(false);
              }}
              aria-expanded={attentionOpen}
              aria-label={`${needAttention.length} lịch hẹn cần xử lý`}
            >
              <Warning size={14} weight="fill" aria-hidden="true" />
              {needAttention.length} cần xử lý
            </Button>
          )}
          {view === 'grid' && gridSelection.dayUsesShifts && (gridSelection.hiddenUnregisteredCount > 0 || showUnregistered) && (
            <label className="flex cursor-pointer items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[13px] font-semibold text-slate-700">
              <input type="checkbox" checked={showUnregistered} onChange={(e) => setShowUnregistered(e.target.checked)} className="h-4 w-4 accent-blue-600" />
              Hiện cả bác sĩ chưa đăng ký ca
              <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{unregisteredTotal}</span>
            </label>
          )}
          {view === 'list' && (
            <div className="w-44" title="Lọc theo loại lịch hẹn">
              <Combobox
                id="appointment-type-filter"
                value={typeFilter}
                onChange={setTypeFilter}
                options={[{ value: 'ALL', label: 'Tất cả loại' }, ...appointmentTypes.options]}
                placeholder="Tất cả loại"
              />
            </div>
          )}
          <div className="flex overflow-hidden rounded-md border border-slate-300">
            <button
              type="button"
              onClick={() => setView('grid')}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-semibold ${
                view === 'grid' ? 'bg-blue-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'
              }`}
            >
              <SquaresFour size={14} weight="bold" aria-hidden="true" />
              Lưới
            </button>
            <button
              type="button"
              onClick={() => setView('list')}
              className={`flex items-center gap-1.5 border-l border-slate-300 px-3 py-1.5 text-[13px] font-semibold ${
                view === 'list' ? 'bg-blue-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'
              }`}
            >
              <ListBullets size={14} weight="bold" aria-hidden="true" />
              Danh sách
            </button>
          </div>
          <Button type="button" title="Đặt lịch nhanh — bấm F2 để mở nhanh" onClick={() => openQuickCreate(null, '08:00')}>
            <Plus size={15} weight="bold" aria-hidden="true" />
            Đặt lịch
            <span className="rounded border border-white/45 px-1 text-[10.5px] leading-4" aria-hidden="true">F2</span>
          </Button>
        </div>
      </div>

      {loadingBase && (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {!loadingBase && baseError && (
        <ErrorBanner
          message={baseError instanceof ApiError ? baseError.message : 'Không tải được dữ liệu lịch hẹn.'}
          onRetry={() => {
            void doctorsQuery.refetch();
            void scheduleConfigQuery.refetch();
          }}
        />
      )}

      {!loadingBase && !baseError && view === 'grid' && (
        <>
          {dayQuery.isPending && (
            <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full" />
              ))}
            </div>
          )}
          {dayQuery.isError && (
            <ErrorBanner
              message={dayQuery.error instanceof ApiError ? dayQuery.error.message : 'Không tải được lịch hẹn trong ngày.'}
              onRetry={() => void dayQuery.refetch()}
            />
          )}
          {dayQuery.isSuccess && allDayAppointments.length > 0 && (
            <VaccineDayStrip
              appointments={allDayAppointments}
              open={vaccinePanelOpen}
              onToggle={() => {
                setVaccinePanelOpen((o) => !o);
                setAttentionOpen(false);
              }}
            />
          )}
          {dayQuery.isSuccess && (
            <div className="flex min-h-0 flex-1 gap-3">
            <AppointmentGridView
              date={date}
              appointments={timedAppointments}
              doctors={gridSelection.doctors}
              businessHours={scheduleConfigQuery.data?.businessHours ?? null}
              noShowThresholdMinutes={noShowThresholdMinutes}
              noShowAutoEnabled={noShowAutoEnabled}
              doctorWorkShifts={shiftsByDoctor}
              doctorLeave={leaveByDoctor}
              blockBookingOutsideWorkShift={blockBookingOutsideWorkShift}
              onSlotClick={(doctorId, time) => openQuickCreate(doctorId, time)}
              onCardClick={(a) => openDetail(a)}
            />
            {attentionOpen && (
              <LeaveAttentionPanel
                appointments={needAttention}
                doctorNameById={doctorNameById}
                onAction={(a, mode) => openDetail(a, mode)}
                onClose={() => setAttentionOpen(false)}
              />
            )}
            {vaccinePanelOpen && allDayAppointments.length > 0 && (
              <VaccineDayPanel
                date={date}
                appointments={allDayAppointments}
                dosesQuery={vaccinationEnabled ? vaccineDosesQuery : null}
                onOpen={(a) => openDetail(a)}
                onClose={() => setVaccinePanelOpen(false)}
              />
            )}
            </div>
          )}
        </>
      )}

      {!loadingBase && !baseError && view === 'list' && <AppointmentListView date={date} doctors={doctors} noShowThresholdMinutes={noShowThresholdMinutes} showCreator={creatorScopeEnabled} appointmentTypeCode={typeFilter === 'ALL' ? undefined : typeFilter} onOpenAppointment={(a) => openDetail(a)} />}

      <AppointmentQuickCreatePanel
        open={quickCreate.open}
        onClose={() => setQuickCreate((s) => ({ ...s, open: false }))}
        date={date}
        initialDoctorId={quickCreate.doctorId}
        initialTime={quickCreate.time}
        initialFullName={quickCreate.prefill?.fullName}
        initialPhone={quickCreate.prefill?.phone}
        initialReason={quickCreate.prefill?.reason}
        initialAppointmentTypeCode={quickCreate.prefill?.typeCode}
        doctors={doctors}
        defaultDurationMinutes={defaultDuration}
      />

      <RestrictedAppointmentDialog
        appointment={restrictedAppointment}
        doctorName={restrictedAppointment?.doctorId ? (doctorNameById.get(restrictedAppointment.doctorId) ?? '—') : restrictedAppointment ? '—' : ''}
        onClose={() => setRestrictedAppointment(null)}
      />

      <AppointmentDetailPanel
        key={`${detailAppointment?.id ?? 'none'}-${detailMode}`}
        appointment={detailAppointment}
        initialMode={detailMode}
        onClose={() => setDetailAppointment(null)}
        doctors={doctors}
        noShowThresholdMinutes={noShowThresholdMinutes}
        noShowAutoEnabled={noShowAutoEnabled}
      />

      {doctors.length === 0 && !loadingBase && !baseError && (
        <p className="flex flex-shrink-0 items-center gap-1.5 px-1 text-xs text-slate-400">
          <CalendarBlank size={13} aria-hidden="true" />
          Chưa có bác sĩ nào — vào Quản trị để tạo tài khoản và gán vai trò bác sĩ.
        </p>
      )}
    </div>
  );
}
