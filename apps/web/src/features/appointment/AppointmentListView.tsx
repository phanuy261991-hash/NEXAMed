import { useEffect, useMemo, useRef } from 'react';
import { CalendarBlank, Eye, Lock } from '@phosphor-icons/react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { AppointmentSummary, DoctorOption } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { SelectionToolbar } from '../../shared/ui/SelectionToolbar';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useRowSelection } from '../../shared/hooks/useRowSelection';
import { APPOINTMENT_SOURCE_LABEL, APPOINTMENT_STATUS_META, isAppointmentLate } from './appointment-status';
import { appointmentTypeChipClass, useAppointmentTypes } from './appointment-type';
import { useAppointmentsListQuery } from './appointment.queries';

/**
 * Cột đầu tiên (4px) là vạch màu trạng thái (`APPOINTMENT_STATUS_META.accent`) — nhận diện nhanh
 * trạng thái mà không cần đọc chữ, theo yêu cầu chủ dự án. Cột "chọn dòng" đứng sau đó.
 */
const GRID_COLUMNS = '4px 40px 130px 140px 1.4fr 1.1fr 120px 110px 130px 90px';
/** Có thêm cột "Người tạo" sau cột Bác sĩ khi công tắc "Chỉ xem chi tiết lịch hẹn do mình tạo" BẬT (#323). */
const GRID_COLUMNS_WITH_CREATOR = '4px 40px 130px 140px 1.4fr 1.1fr 130px 120px 110px 130px 90px';
const ROW_HEIGHT_PX = 60;

/** Quy đổi UTC+7 cố định — cùng kỹ thuật `vietnam-day-range.ts`/`format-display-code.ts`. */
function toVietnamDate(iso: string): Date {
  return new Date(new Date(iso).getTime() + 7 * 60 * 60_000);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Cột "Thời gian" gộp giờ bắt đầu-kết thúc (thay cột "Thời lượng" đã bỏ, chốt 2026-08-15) — giờ
 * kết thúc tính từ `scheduledAt + durationMinutes`, không phải trường riêng trên `appointment`.
 */
function formatTimeRange(scheduledAtIso: string, durationMinutes: number): string {
  const start = toVietnamDate(scheduledAtIso);
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  const fmt = (d: Date) => `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
  return `${fmt(start)} - ${fmt(end)}`;
}

function formatDateLabel(scheduledAtIso: string): string {
  const d = toVietnamDate(scheduledAtIso);
  return `${pad2(d.getUTCDate())}-${pad2(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`;
}

/**
 * Chế độ danh sách (S2-09) — tái dùng nguyên List Screen Pattern đã có ở `PatientListPage.tsx`
 * (.claude/docs/ui-guidelines.md mục 9, tài liệu đó đã nêu đích danh "lịch hẹn" là nơi áp dụng
 * tiếp theo): CSS Grid + `@tanstack/react-virtual`, cuộn vô hạn cursor, mở chi tiết bằng
 * double-click vào cột định danh (mã đặt lịch).
 */
export function AppointmentListView({
  date,
  doctors,
  noShowThresholdMinutes,
  showCreator,
  appointmentTypeCode,
  onOpenAppointment,
}: {
  date: string;
  doctors: DoctorOption[];
  /** Quá ngưỡng này mà vẫn "Đã đặt" thì hiện nhãn "Trễ hẹn" (cùng quy tắc với thẻ trên lưới). */
  noShowThresholdMinutes: number;
  /** Hiện cột "Người tạo" (công tắc BẬT, #323). */
  showCreator: boolean;
  /** Lọc theo loại lịch hẹn (#339); bỏ trống = tất cả. */
  appointmentTypeCode?: string;
  onOpenAppointment: (a: AppointmentSummary) => void;
}) {
  const query = useAppointmentsListQuery(date, appointmentTypeCode);
  const appointmentTypes = useAppointmentTypes();
  const columns = showCreator ? GRID_COLUMNS_WITH_CREATOR : GRID_COLUMNS;
  const doctorNameById = useMemo(() => new Map(doctors.map((d) => [d.id, d.displayName ?? d.fullName])), [doctors]);

  const appointments = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data]);
  const appointmentIds = useMemo(() => appointments.map((a) => a.id), [appointments]);
  const rowSelection = useRowSelection(appointmentIds);
  const hasNextPage = query.hasNextPage ?? false;
  const rowCount = hasNextPage ? appointments.length + 1 : appointments.length;

  const scrollParentRef = useRef<HTMLDivElement>(null);
  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: () => ROW_HEIGHT_PX,
    overscan: 12,
  });
  const virtualRows = rowVirtualizer.getVirtualItems();
  const lastVirtualRowIndex = virtualRows[virtualRows.length - 1]?.index;

  useEffect(() => {
    if (lastVirtualRowIndex === undefined) return;
    if (lastVirtualRowIndex >= appointments.length - 1 && hasNextPage && !query.isFetchingNextPage) {
      void query.fetchNextPage();
    }
  }, [lastVirtualRowIndex, appointments.length, hasNextPage, query.isFetchingNextPage, query]);

  if (query.isPending) {
    return (
      <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
        {Array.from({ length: 12 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    );
  }

  if (query.isError) {
    return (
      <ErrorBanner
        message={query.error instanceof ApiError ? query.error.message : 'Không tải được danh sách lịch hẹn.'}
        onRetry={() => void query.refetch()}
      />
    );
  }

  if (appointments.length === 0) {
    return (
      <EmptyState
        icon={CalendarBlank}
        title={appointmentTypeCode ? 'Không có lịch hẹn thuộc loại này' : 'Chưa có lịch hẹn nào'}
        description={appointmentTypeCode ? 'Đổi bộ lọc Loại hoặc chọn ngày khác.' : 'Đặt lịch mới từ chế độ Lưới hoặc nút Đặt lịch.'}
      />
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <div role="table" aria-label="Danh sách lịch hẹn" className="flex h-full flex-col">
        <div
          role="row"
          style={{ gridTemplateColumns: columns }}
          className="grid flex-shrink-0 border-b-2 border-blue-600 bg-slate-100 pl-0 pr-4 text-xs font-semibold uppercase tracking-wide text-slate-800"
        >
          <div role="columnheader" aria-hidden="true" />
          <div role="columnheader" className="flex items-center justify-center py-2.5">
            <SelectionCheckbox
              checked={rowSelection.allLoadedSelected}
              indeterminate={rowSelection.someLoadedSelected}
              onChange={rowSelection.toggleAll}
              ariaLabel="Chọn tất cả"
            />
          </div>
          <div role="columnheader" className="py-2.5 text-center">Mã đặt lịch</div>
          <div role="columnheader" className="py-2.5 text-center">Thời gian</div>
          <div role="columnheader" className="py-2.5 text-center">Họ tên</div>
          <div role="columnheader" className="py-2.5 text-center">Bác sĩ</div>
          {showCreator && <div role="columnheader" className="py-2.5 text-center">Người tạo</div>}
          <div role="columnheader" className="py-2.5 text-center">Loại</div>
          <div role="columnheader" className="py-2.5 text-center">Nguồn</div>
          <div role="columnheader" className="py-2.5 text-center">Trạng thái</div>
          <div role="columnheader" className="py-2.5 text-center">Thao tác</div>
        </div>

        <div ref={scrollParentRef} className="scroll-hover flex-1 overflow-y-auto">
          <div style={{ height: rowVirtualizer.getTotalSize(), position: 'relative' }}>
            {virtualRows.map((virtualRow) => {
              const a = appointments[virtualRow.index];
              const rowStyle = {
                position: 'absolute' as const,
                top: 0,
                left: 0,
                width: '100%',
                height: virtualRow.size,
                transform: `translateY(${virtualRow.start}px)`,
              };

              if (!a) {
                return (
                  <div key="loading-sentinel" style={rowStyle} className="flex items-center justify-center gap-2 text-xs text-slate-400">
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-blue-500" aria-hidden="true" />
                    Đang tải thêm lịch hẹn…
                  </div>
                );
              }

              const meta = APPOINTMENT_STATUS_META[a.status];
              const late = isAppointmentLate(a.status, a.scheduledAt, noShowThresholdMinutes, a.isAllDay);
              return (
                <div
                  key={a.id}
                  role="row"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && onOpenAppointment(a)}
                  style={{ ...rowStyle, gridTemplateColumns: columns }}
                  className="grid items-center border-b border-slate-100 pl-0 pr-4 text-sm hover:bg-slate-50 focus:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500/40"
                >
                  <div role="cell" aria-hidden="true" className={`h-full ${late ? 'bg-amber-500' : meta.accent}`} />
                  <div role="cell" className="flex items-center justify-center">
                    <SelectionCheckbox checked={rowSelection.isSelected(a.id)} onChange={() => rowSelection.toggle(a.id)} ariaLabel={`Chọn ${a.fullName}`} />
                  </div>
                  <div role="cell" className="text-center font-semibold text-slate-800">
                    {a.restricted ? (
                      <span className="inline-flex items-center gap-1.5 text-slate-400">
                        <Lock size={13} aria-hidden="true" />
                        ••••••
                      </span>
                    ) : (
                      a.bookingCode
                    )}
                  </div>
                  <div role="cell" className="text-center leading-tight">
                    <div className="font-semibold text-brand-teal tabular-nums">{a.isAllDay ? 'Cả ngày' : formatTimeRange(a.scheduledAt, a.durationMinutes)}</div>
                    <div className="text-xs font-medium text-slate-500 tabular-nums">{formatDateLabel(a.scheduledAt)}</div>
                  </div>
                  <div role="cell" className="truncate font-medium text-slate-900">
                    {a.restricted ? (
                      <span className="inline-flex items-center gap-1.5 font-normal text-slate-500">
                        <Lock size={13} aria-hidden="true" />
                        Lịch do người khác tạo
                      </span>
                    ) : (
                      a.fullName
                    )}
                  </div>
                  <div role="cell" className={`truncate font-medium ${a.doctorId ? 'text-slate-600' : 'text-slate-400'}`}>{a.doctorId ? (doctorNameById.get(a.doctorId) ?? '—') : '—'}</div>
                  {showCreator && (
                    <div role="cell" className="truncate text-center text-[13px] font-medium text-slate-600">
                      {a.createdByName ?? '—'}
                    </div>
                  )}
                  <div role="cell" className="text-center">
                    {a.restricted ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <span className={`inline-flex max-w-full items-center truncate rounded-full px-2.5 py-0.5 text-xs font-semibold ${appointmentTypeChipClass(appointmentTypes.codeOf(a.appointmentTypeCode))}`}>
                        {appointmentTypes.labelOf(a.appointmentTypeCode)}
                      </span>
                    )}
                  </div>
                  <div role="cell" className="text-center font-medium text-slate-600">{a.source ? APPOINTMENT_SOURCE_LABEL[a.source] : '—'}</div>
                  <div role="cell" className="text-center">
                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${late ? 'bg-amber-500 text-white' : `${meta.badgeBg} ${meta.badgeText}`}`}>
                      {late ? 'Trễ hẹn' : meta.label}
                      {a.status === 'NO_SHOW' && a.noShowAutoMarked && <span className="ml-1 font-normal">(tự động)</span>}
                    </span>
                  </div>
                  <div role="cell" className="flex items-center justify-center">
                    <RowActionButton icon={a.restricted ? Lock : Eye} label={a.restricted ? 'Không xem được chi tiết' : 'Xem'} tone="neutral" onClick={() => onOpenAppointment(a)} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <SelectionToolbar count={rowSelection.selectedCount} onClear={rowSelection.clear} />
    </div>
  );
}
