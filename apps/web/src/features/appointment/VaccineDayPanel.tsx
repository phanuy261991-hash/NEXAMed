import { Syringe, X } from '@phosphor-icons/react';
import type { AppointmentSummary, VaccineAppointmentDosesResponse } from '@nexamed/shared';
import { formatAgeLabel } from '../../shared/format/age';
import { formatDobDisplay } from '../../shared/format/date';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { describeSaveError } from '../../shared/api/save-error';
import { APPOINTMENT_SOURCE_LABEL, APPOINTMENT_STATUS_META, APPOINTMENT_STATUS_TONE, formatVaccineDoseLine } from './appointment-status';

type DosesQuery = { data?: VaccineAppointmentDosesResponse; isError: boolean; error: unknown; refetch: () => unknown };

const ENDED: AppointmentSummary['status'][] = ['CANCELLED', 'RESCHEDULED'];

/** Lịch còn tính là một lượt tiêm trong ngày (không tính lịch đã huỷ / đã dời). */
export function activeVaccineVisits(appointments: AppointmentSummary[]): AppointmentSummary[] {
  return appointments.filter((a) => !ENDED.includes(a.status));
}

/**
 * Dải "Tiêm chủng cả ngày: N lượt" trên lưới Lịch hẹn (mockup T1, docs/DECISIONS.md #341 lát lịch hẹn) — lịch cả ngày không có giờ/bác sĩ nên không nằm trong lưới; bấm mở panel bên phải.
 */
export function VaccineDayStrip({ appointments, open, onToggle }: { appointments: AppointmentSummary[]; open: boolean; onToggle: () => void }) {
  const visits = activeVaccineVisits(appointments);
  const chips = (['SCHEDULED', 'CONVERTED', 'NO_SHOW'] as const)
    .map((status) => ({ status, count: visits.filter((a) => a.status === status).length }))
    .filter((c) => c.status !== 'NO_SHOW' || c.count > 0);
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className={`flex w-full flex-shrink-0 flex-wrap items-center gap-3 rounded-lg bg-blue-50 px-3.5 py-2 text-left text-sm text-slate-900 hover:bg-blue-100/60 ${
        open ? 'border-[1.5px] border-blue-600' : 'border border-blue-200'
      }`}
    >
      <span className="flex h-[30px] w-[30px] items-center justify-center rounded-full bg-blue-600 text-white" aria-hidden="true">
        <Syringe size={16} weight="bold" />
      </span>
      <span className="font-semibold">
        Tiêm chủng cả ngày: <span className="tabular-nums text-blue-600">{visits.length} lượt</span>
      </span>
      {chips.map((c) => (
        <span key={c.status} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white py-0.5 pl-2 pr-2.5 text-[12.5px] text-slate-700">
          <span className={`h-2 w-2 rounded-full ${APPOINTMENT_STATUS_META[c.status].accent}`} aria-hidden="true" />
          {APPOINTMENT_STATUS_META[c.status].label}
          <span className="font-semibold tabular-nums text-slate-900">{c.count}</span>
        </span>
      ))}
      <span className="ml-auto text-[13px] font-semibold text-blue-600">{open ? 'Đóng danh sách' : 'Xem danh sách ›'}</span>
    </button>
  );
}

/**
 * Panel "Tiêm chủng cả ngày · ngày" (mockup T2): mỗi lịch một dòng — tên + tuổi, trạng thái, các mũi trong ngày (lịch theo gói) hoặc lý do (đặt tay, "tiêm lẻ"), nguồn. Bấm dòng mở chi tiết lịch.
 * Mũi tải riêng (`dosesQuery`); lỗi tải mũi vẫn hiện danh sách lịch kèm thông báo thử lại.
 */
export function VaccineDayPanel({
  date,
  appointments,
  dosesQuery,
  onOpen,
  onClose,
}: {
  date: string;
  appointments: AppointmentSummary[];
  dosesQuery: DosesQuery | null;
  onOpen: (appointment: AppointmentSummary) => void;
  onClose: () => void;
}) {
  const byAppointment = new Map((dosesQuery?.data?.items ?? []).map((e) => [e.appointmentId, e]));
  const sorted = [...appointments].sort((a, b) => Number(ENDED.includes(a.status)) - Number(ENDED.includes(b.status)) || a.fullName.localeCompare(b.fullName, 'vi'));
  return (
    <aside className="flex w-[430px] flex-shrink-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white" aria-label="Tiêm chủng cả ngày">
      <div className="flex flex-shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="text-[15px] font-semibold text-slate-900">Tiêm chủng cả ngày · {formatDobDisplay(date)}</h2>
        <button type="button" onClick={onClose} aria-label="Đóng" className="text-slate-400 hover:text-slate-600">
          <X size={17} weight="bold" />
        </button>
      </div>
      {dosesQuery?.isError && (
        <div className="px-4 pt-3">
          <ErrorBanner message={`Không tải được mũi tiêm của các lịch. ${describeSaveError(dosesQuery.error)}`} onRetry={() => void dosesQuery.refetch()} />
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {sorted.map((a) => {
          const entry = byAppointment.get(a.id);
          const age = entry ? formatAgeLabel(entry.dob) : '';
          const lines = entry && entry.doses.length > 0 ? entry.doses.map(formatVaccineDoseLine) : [a.reason ? `${a.reason} · tiêm lẻ` : 'Tiêm lẻ'];
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => onOpen(a)}
              className="grid w-full grid-cols-[1fr_auto] gap-x-2.5 gap-y-0.5 border-b border-slate-100 px-4 py-2.5 text-left text-sm text-slate-900 hover:bg-slate-50"
            >
              <span className="font-semibold">
                {a.fullName}
                {age && <span className="text-[13px] font-normal text-slate-500"> · {age}</span>}
              </span>
              <span className="justify-self-end">
                <StatusBadge tone={APPOINTMENT_STATUS_TONE[a.status]}>{APPOINTMENT_STATUS_META[a.status].label}</StatusBadge>
              </span>
              <span className="text-[13px] text-slate-600">
                {lines.map((line, i) => (
                  <span key={i} className="block">
                    {line}
                  </span>
                ))}
              </span>
              <span className="self-start justify-self-end text-[12.5px] text-slate-500">{a.source ? APPOINTMENT_SOURCE_LABEL[a.source] : '—'}</span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
