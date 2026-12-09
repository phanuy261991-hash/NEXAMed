import { useState } from 'react';
import type { BirthHistory } from '@nexamed/shared';
import { ageInYears } from '../../shared/format/age';
import { Button } from '../../shared/ui/Button';
import { useHasPermission } from '../auth/usePermission';
import { HEAD_CIRCUMFERENCE_MAX_AGE_YEARS, useBranchCapabilities } from '../branch/specialty-capabilities';
import { BirthHistoryDialog } from './BirthHistoryDialog';
import { BirthHistoryFields } from './BirthHistoryFields';
import { BirthHistoryRows } from './BirthHistoryCard';
import type { BirthHistoryFieldErrors, BirthHistoryFormValues } from './birth-history-view';
import { useBirthHistoryQuery } from './birth-history.queries';

/**
 * Khối "Tiền sử sinh" ở form Tiếp nhận (mockup N1-7/N1-8, docs/DECISIONS.md #330): chỉ hiện ở chi nhánh loại Nhi, cho bé dưới 6 tuổi, với tài khoản có quyền ghi
 * "Tiền sử sinh". Bệnh nhân mới / chưa có dữ liệu → ô nhập là BẢN NHÁP, ghi sau khi hồ sơ được tạo lúc bấm Lưu tiếp nhận; đã có dữ liệu → hiện chỉ đọc kèm nút Sửa.
 * `patientId` là hồ sơ đã khớp (null khi nhập hồ sơ mới).
 */
export function useReceptionBirthHistory(patientId: string | null, dob: string) {
  const caps = useBranchCapabilities();
  const canUpdate = useHasPermission('patient_birth_history', 'update');
  const age = ageInYears(dob);
  const visible = caps.birthHistory && canUpdate && age !== null && age >= 0 && age < HEAD_CIRCUMFERENCE_MAX_AGE_YEARS;
  const query = useBirthHistoryQuery(patientId ?? undefined);
  const loading = visible && patientId !== null && query.isPending;
  return {
    visible,
    loading,
    /** Bản đã có của hồ sơ khớp, hoặc `null` (nhập nháp). */
    existing: patientId !== null ? (query.data?.item ?? null) : null,
    /** Có nháp cần ghi sau khi tạo hồ sơ: khối hiện, không đang tải, và chưa có bản đã lưu. */
    needsDraftSave: (existing: BirthHistory | null) => visible && !loading && existing === null,
  };
}

export function ReceptionBirthHistoryBlock({
  patientId,
  patientName,
  existing,
  draft,
  errors,
  onDraftChange,
}: {
  patientId: string | null;
  patientName: string;
  existing: BirthHistory | null;
  draft: BirthHistoryFormValues;
  errors: BirthHistoryFieldErrors;
  onDraftChange: (next: BirthHistoryFormValues) => void;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <div className="relative rounded-lg border border-slate-200 p-5 pt-7">
      <span className="absolute -top-3 left-4 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white">Tiền sử sinh</span>
      {existing && patientId ? (
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <BirthHistoryRows item={existing} columns="profile" />
          </div>
          <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
            Sửa
          </Button>
          {editing && <BirthHistoryDialog patientId={patientId} patientName={patientName} item={existing} onClose={() => setEditing(false)} />}
        </div>
      ) : (
        <>
          <p className="mb-3 text-[13px] text-slate-500">Không bắt buộc. Bác sĩ sẽ thấy khi khám.</p>
          <BirthHistoryFields idPrefix="intake-birth" layout="four-column" values={draft} errors={errors} onChange={(patch) => onDraftChange({ ...draft, ...patch })} />
        </>
      )}
    </div>
  );
}
