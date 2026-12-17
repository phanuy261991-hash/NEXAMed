import type { PatientVaccinePack, VaccinePackSaleItem } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';
import { DoseRescheduleDialog, useDoseRescheduleDate } from './DoseRescheduleDialog';
import { useRescheduleVaccinePackDoseMutation, useRescheduleVaccinePackPreviewQuery } from './vaccine-pack-sale.queries';

/**
 * "Đổi ngày" một mũi của gói đã thu (docs/DECISIONS.md #341 lát 3b mục 5b) — khung chung `DoseRescheduleDialog`. Mũi đang có lịch hẹn tự đặt thì lịch chuyển theo ngày mới (máy chủ lo).
 * `onReload` đóng hộp và tải lại danh sách gói khi dữ liệu đã cũ.
 */
export function VaccinePackRescheduleDialog({
  pack,
  item,
  onClose,
  onReload,
}: {
  pack: PatientVaccinePack;
  item: VaccinePackSaleItem;
  onClose: () => void;
  onReload: () => void;
}) {
  const dateState = useDoseRescheduleDate(item.plannedDate);
  const preview = useRescheduleVaccinePackPreviewQuery(pack.id, item.id, dateState.validDate);
  const mutation = useRescheduleVaccinePackDoseMutation();
  return (
    <DoseRescheduleDialog
      title="Đổi ngày tiêm"
      submitLabel="Đổi ngày"
      rows={[
        { label: 'Mũi', value: `${item.vaccineName} ${item.doseNo}/${item.doseCount}`, sub: pack.name },
        { label: 'Ngày đang ghi', value: item.plannedDate ? formatDobDisplay(item.plannedDate) : '—' },
      ]}
      dateState={dateState}
      targetItemIds={new Set([item.id])}
      preview={preview}
      saving={mutation.isPending}
      onSave={async (plannedDate, reason) => {
        await mutation.mutateAsync({ packId: pack.id, itemId: item.id, body: { plannedDate, reason, version: pack.version } });
        onClose();
      }}
      onClose={onClose}
      onReload={onReload}
    />
  );
}
