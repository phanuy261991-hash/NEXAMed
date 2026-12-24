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
import { TABLE_BODY_ROW_HOVER_CLASS, TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS } from '../../shared/ui/table-style';
import { buildGridColumns } from '../../shared/ui/grid-columns';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { useRowSelection } from '../../shared/hooks/useRowSelection';
import { APPOINTMENT_SOURCE_LABEL, APPOINTMENT_STATUS_META, isAppointmentLate } from './appointment-status';
import { appointmentTypeChipClass, useAppointmentTypes } from './appointment-type';
import { useAppointmentsListQuery } from './appointment.queries';

/**
 * Cột đầu tiên (4px) là vạch màu trạng thái (`APPOINTMENT_STATUS_META.accent`) — nhận diện nhanh
 * trạng thái mà không cần đọc chữ, theo yêu cầu chủ dự án. Cột "chọn dòng" đứng sau đó.
 */
const LIST_GRID = buildGridColumns([4, 40, 116, 112, { min: 150, fr: 1.4 }, { min: 140, fr: 1.1 }, 132, 124, 92], { gapPx: 0, paddingXPx: 8 });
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
    <div className={`min-h-0 flex-1 ${TABLE_FRAME_CLASS} !overflow-x-auto !overflow-y-hidden`}>
      <div role="table" aria-label="Danh sách lịch hẹn" className="flex h-full flex-col" style={{ minWidth: LIST_GRID.minWidth }}>
        <div
          role="row"
          style={{ gridTemplateColumns: LIST_GRID.template }}
          className={`grid flex-shrink-0 pr-4 ${TABLE_HEAD_ROW_CLASS}`}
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
          <div role="columnheader" className="px-3 py-2.5">Họ tên</div>
          <div role="columnheader" className="px-3 py-2.5">{showCreator ? 'Bác sĩ · Người tạo' : 'Bác sĩ'}</div>
          <div role="columnheader" className="py-2.5 text-center">Loại · Nguồn</div>
          <div role="columnheader" className="py-2.5 text-center">Trạng thái</div>
          <div role="columnheader" className="py-2.5 text-right">Thao tác</div>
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
                  style={{ ...rowStyle, gridTemplateColumns: LIST_GRID.template }}
                  className={`grid items-center border-b border-slate-200 pr-4 text-sm ${TABLE_BODY_ROW_HOVER_CLASS} focus:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500/40`}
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
                    <div className="text-[13px] text-slate-600 tabular-nums">{formatDateLabel(a.scheduledAt)}</div>
                  </div>
                  <div role="cell" className="truncate px-3 font-semibold text-slate-900" title={a.restricted ? undefined : (a.fullName ?? undefined)}>
                    {a.restricted ? (
                      <span className="inline-flex items-center gap-1.5 font-normal text-slate-500">
                        <Lock size={13} aria-hidden="true" />
                        Lịch do người khác tạo
                      </span>
                    ) : (
                      a.fullName
                    )}
                  </div>
                  <div role="cell" className="min-w-0 px-3">
                    <TwoLineCell strong={false} main={a.doctorId ? (doctorNameById.get(a.doctorId) ?? '—') : '—'} sub={showCreator && a.createdByName ? `Tạo: ${a.createdByName}` : undefined} />
                  </div>
                  <div role="cell" className="text-center">
                    {a.restricted ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <span className={`inline-flex max-w-full items-center truncate rounded-full px-2.5 py-0.5 text-xs font-semibold ${appointmentTypeChipClass(appointmentTypes.codeOf(a.appointmentTypeCode))}`}>
                        {appointmentTypes.labelOf(a.appointmentTypeCode)}
                      </span>
                    )}
                    {a.source && <div className="text-[13px] text-slate-600">{APPOINTMENT_SOURCE_LABEL[a.source]}</div>}
                  </div>
                  <div role="cell" className="text-center">
                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${late ? 'bg-amber-500 text-white' : `${meta.badgeBg} ${meta.badgeText}`}`}>
                      {late ? 'Trễ hẹn' : meta.label}
                      {a.status === 'NO_SHOW' && a.noShowAutoMarked && <span className="ml-1 font-normal">(tự động)</span>}
                    </span>
                  </div>
                  <div role="cell" className="flex items-center justify-end text-right">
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
