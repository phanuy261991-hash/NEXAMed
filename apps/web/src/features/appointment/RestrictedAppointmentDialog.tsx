import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock } from '@phosphor-icons/react';
import type { AppointmentSummary } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { Button } from '../../shared/ui/Button';
import { useHasPermission } from '../auth/usePermission';
import type { ReceptionIntakeCheckinContext } from '../reception/ReceptionIntakeForm';
import { useRevealAppointmentMutation } from './appointment.queries';
import { formatDateLabel, isoToVietnamDateString, minutesToLabel, vnTimeOfDayMinutes } from './schedule-grid.utils';

/**
 * Bấm vào lịch hẹn do người khác tạo khi vai trò chỉ được xem chi tiết lịch do mình tạo (#323, mockup "Bấm vào lịch người khác"). Chỉ nêu giờ, bác sĩ, người tạo;
 * người có quyền tiếp nhận vẫn tiếp nhận được lịch còn "Đã đặt" — lúc đó máy chủ mới trả họ tên, SĐT và ghi nhật ký.
 */
export function RestrictedAppointmentDialog({
  appointment,
  doctorName,
  onClose,
}: {
  appointment: AppointmentSummary | null;
  doctorName: string;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const canCheckIn = useHasPermission('encounter', 'create');
  const reveal = useRevealAppointmentMutation();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (!appointment) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [appointment, onClose]);

  if (!appointment) return null;
  const start = vnTimeOfDayMinutes(appointment.scheduledAt);

  async function handleCheckIn() {
    if (!appointment) return;
    setError(null);
    try {
      const full = await reveal.mutateAsync(appointment.id);
      const context: ReceptionIntakeCheckinContext = {
        appointmentId: full.id,
        appointmentVersion: full.version,
        doctorId: full.doctorId,
        doctorName,
        fullName: full.fullName,
        phone: full.phone,
        reason: full.reason ?? undefined,
      };
      navigate('/reception/new', { state: { checkin: context } });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không mở được thông tin lịch hẹn để tiếp nhận. Thử lại.');
    }
  }

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/50 px-4" role="dialog" aria-modal="true" aria-labelledby="restricted-appointment-title">
      <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
            <Lock size={18} aria-hidden="true" />
          </span>
          <div>
            <h3 id="restricted-appointment-title" className="text-base font-semibold text-slate-900">
              Không xem được chi tiết lịch hẹn này
            </h3>
            <p className="mt-1 text-[13.5px] text-slate-700">Lịch hẹn do người khác tạo. Vai trò của bạn chỉ xem được chi tiết lịch do chính mình tạo.</p>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-[90px_1fr] gap-x-2.5 gap-y-1.5 rounded-lg bg-slate-50 p-3 text-[13px]">
          <dt className="text-slate-500">Thời gian</dt>
          <dd className="font-semibold tabular-nums text-slate-900">
            {minutesToLabel(start)} – {minutesToLabel(start + appointment.durationMinutes)}, {formatDateLabel(isoToVietnamDateString(appointment.scheduledAt))}
          </dd>
          <dt className="text-slate-500">Bác sĩ</dt>
          <dd className="font-semibold text-slate-900">{doctorName}</dd>
          <dt className="text-slate-500">Người tạo</dt>
          <dd className="font-semibold text-slate-900">{appointment.createdByName ?? 'Đặt online hoặc hệ thống'}</dd>
        </dl>

        <p className="mt-3 text-[13px] text-slate-500">Cần thay đổi lịch này, hãy liên hệ người tạo hoặc quản lý phòng khám.</p>

        {error && (
          <p role="alert" className="mt-3 text-sm text-rose-600">
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end gap-2.5">
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          {canCheckIn && appointment.status === 'SCHEDULED' && (
            <Button type="button" loading={reveal.isPending} onClick={() => void handleCheckIn()}>
              Tiếp nhận bệnh nhân
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
