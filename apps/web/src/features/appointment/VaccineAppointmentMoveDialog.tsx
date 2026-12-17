import type { AppointmentSummary, VaccineAppointmentDose } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';
import { DoseRescheduleDialog, useDoseRescheduleDate } from '../vaccine/DoseRescheduleDialog';
import { useRescheduleVaccineAppointmentMutation, useVaccineAppointmentReschedulePreviewQuery } from './appointment.queries';
import { isoToVietnamDateString } from './schedule-grid.utils';

/**
 * "Dời lịch tiêm" (mockup T4, docs/DECISIONS.md #341 lát lịch hẹn): lịch Tiêm chủng tự đặt theo gói — dời = đổi ngày dự kiến MỌI mũi trên lịch (cùng luật "Đổi ngày" ở hồ sơ,
 * lý do bắt buộc, quyền `vaccine_pack.sell`); lịch cũ thành "Đã dời lịch", mũi sang lịch của ngày mới.
 */
export function VaccineAppointmentMoveDialog({
  appointment,
  doses,
  onDone,
  onClose,
}: {
  appointment: AppointmentSummary;
  doses: VaccineAppointmentDose[];
  onDone: () => void;
  onClose: () => void;
}) {
  const currentDate = isoToVietnamDateString(appointment.scheduledAt);
  const dateState = useDoseRescheduleDate(currentDate);
  const preview = useVaccineAppointmentReschedulePreviewQuery(appointment.id, dateState.validDate);
  const mutation = useRescheduleVaccineAppointmentMutation();
  const packNames = [...new Set(doses.map((d) => d.packName))].join(' · ');
  return (
    <DoseRescheduleDialog
      title="Dời lịch tiêm"
      submitLabel="Dời lịch"
      rows={[
        { label: 'Bệnh nhân', value: appointment.fullName },
        { label: 'Mũi', value: doses.map((d) => `${d.vaccineName} ${d.doseNo}/${d.doseCount}`).join(' · '), sub: packNames },
        { label: 'Ngày đang ghi', value: formatDobDisplay(currentDate) },
      ]}
      dateState={dateState}
      targetItemIds={new Set(doses.map((d) => d.itemId))}
      preview={preview}
      saving={mutation.isPending}
      onSave={async (plannedDate, reason) => {
        await mutation.mutateAsync({ appointmentId: appointment.id, body: { plannedDate, reason, version: appointment.version } });
        onDone();
      }}
      onClose={onClose}
      onReload={onDone}
    />
  );
}
