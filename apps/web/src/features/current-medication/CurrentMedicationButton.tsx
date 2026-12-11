import { useState } from 'react';
import { Pill } from '@phosphor-icons/react';
import { useHasPermission } from '../auth/usePermission';
import { CurrentMedicationDialog } from './CurrentMedicationDialog';
import { useCurrentMedicationsQuery } from './current-medication.queries';

/**
 * Nút biểu tượng viên thuốc kèm số thuốc đang dùng của bệnh nhân (#338, mockup đã duyệt) — bấm mở hộp "Thuốc đang dùng". Tự ẩn khi người dùng không có quyền xem
 * (`patient_external_medication.read`). `onChanged`: nơi gọi tải lại cảnh báo của đơn đang kê sau khi thêm/ngừng thuốc.
 */
export function CurrentMedicationButton({ patientId, patientName, onChanged }: { patientId: string; patientName: string; onChanged?: () => void }) {
  const canRead = useHasPermission('patient_external_medication', 'read');
  const query = useCurrentMedicationsQuery(patientId, canRead);
  const [open, setOpen] = useState(false);
  if (!canRead) return null;
  const count = query.data ? query.data.fromPrescriptions.length + query.data.external.length : null;
  const label = count === null ? 'Thuốc đang dùng' : `Thuốc đang dùng · ${count}`;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={label}
        aria-label={count === null ? 'Thuốc đang dùng' : `Thuốc đang dùng, ${count} thuốc`}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-md border border-slate-300 bg-white text-slate-600 transition-colors hover:border-blue-400 hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
      >
        <Pill size={18} weight="bold" aria-hidden="true" />
        {count !== null && count > 0 && (
          <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-blue-600 px-1 text-[11px] font-semibold text-white">{count}</span>
        )}
      </button>
      {open && <CurrentMedicationDialog patientId={patientId} patientName={patientName} onChanged={onChanged} onClose={() => setOpen(false)} />}
    </>
  );
}
