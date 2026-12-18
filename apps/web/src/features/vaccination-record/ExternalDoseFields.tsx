import type { GetVaccinationBookResponse } from '@nexamed/shared';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';

export const FIELD_INPUT =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';
export const FIELD_LABEL = 'mb-1.5 block text-sm font-semibold text-slate-800';

export interface ExternalDoseValue {
  administeredDate: string;
  vaccineId: string;
  doseNo: string;
  place: string;
  note: string;
}

export const EMPTY_EXTERNAL_DOSE: ExternalDoseValue = { administeredDate: '', vaccineId: '', doseNo: '', place: '', note: '' };

/** Lỗi của từng ô (null = hợp lệ): ngày không ở tương lai / không trước ngày sinh, vắc-xin trong danh mục, mũi trong lịch, nơi tiêm bắt buộc. */
export function externalDoseIssues(v: ExternalDoseValue, dob: string | null) {
  const today = getVietnamTodayDateString();
  return {
    date: !v.administeredDate ? 'Nhập ngày tiêm.' : v.administeredDate > today ? 'Ngày tiêm không được sau hôm nay.' : dob && v.administeredDate < dob ? 'Ngày tiêm không được trước ngày sinh.' : null,
    vaccine: !v.vaccineId ? 'Chọn vắc-xin.' : null,
    dose: !v.doseNo ? 'Chọn mũi.' : null,
    place: !v.place.trim() ? 'Ghi nơi tiêm.' : null,
  };
}

/**
 * Các ô của mũi tiêm nơi khác (docs/DECISIONS.md #341 lát 4c, chủ dự án chốt 18/12/2026): ngày tiêm, vắc-xin (danh mục), mũi số, nơi tiêm ghi tay, ghi chú — không lô / sản
 * phẩm / tiền / kho. Dùng ở hộp "Ghi mũi đã tiêm nơi khác" và đính chính mũi nơi khác.
 */
export function ExternalDoseFields({
  idPrefix,
  value,
  onChange,
  vaccines,
  issues,
}: {
  idPrefix: string;
  value: ExternalDoseValue;
  onChange: (next: ExternalDoseValue) => void;
  vaccines: GetVaccinationBookResponse['vaccines'];
  issues: Partial<Record<'date' | 'vaccine' | 'dose' | 'place', string | null>>;
}) {
  const vaccine = vaccines.find((v) => v.id === value.vaccineId);
  const set = (patch: Partial<ExternalDoseValue>) => onChange({ ...value, ...patch });
  const err = (m: string | null | undefined) => (m ? <p className="mt-1 text-[13px] text-rose-600">{m}</p> : null);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[180px_minmax(0,1fr)_120px] gap-4">
        <div>
          <label htmlFor={`${idPrefix}-date`} className={FIELD_LABEL}>
            Ngày tiêm <span className="text-rose-500">*</span>
          </label>
          <DateInput id={`${idPrefix}-date`} value={value.administeredDate} onChange={(d) => set({ administeredDate: d })} required />
          {err(issues.date)}
        </div>
        <div>
          <label htmlFor={`${idPrefix}-vaccine`} className={FIELD_LABEL}>
            Vắc-xin <span className="text-rose-500">*</span>
          </label>
          <Combobox
            id={`${idPrefix}-vaccine`}
            value={value.vaccineId}
            options={vaccines.map((v) => ({ value: v.id, label: v.name }))}
            placeholder="Chọn vắc-xin"
            onChange={(id) => {
              const next = vaccines.find((v) => v.id === id);
              set({ vaccineId: id, doseNo: next && Number(value.doseNo) > next.doseCount ? '' : value.doseNo });
            }}
          />
          {err(issues.vaccine)}
        </div>
        <div>
          <label htmlFor={`${idPrefix}-dose`} className={FIELD_LABEL}>
            Mũi số <span className="text-rose-500">*</span>
          </label>
          <select id={`${idPrefix}-dose`} className={FIELD_INPUT} value={value.doseNo} disabled={!vaccine} onChange={(e) => set({ doseNo: e.target.value })}>
            <option value="">—</option>
            {Array.from({ length: vaccine?.doseCount ?? 0 }, (_, i) => (
              <option key={i + 1} value={String(i + 1)}>
                {`${i + 1}/${vaccine?.doseCount ?? 0}`}
              </option>
            ))}
          </select>
          {err(issues.dose)}
        </div>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-place`} className={FIELD_LABEL}>
          Nơi tiêm <span className="text-rose-500">*</span>
        </label>
        <input id={`${idPrefix}-place`} className={FIELD_INPUT} maxLength={200} placeholder="Ví dụ: BV Từ Dũ" value={value.place} onChange={(e) => set({ place: e.target.value })} />
        {err(issues.place)}
      </div>
      <div>
        <label htmlFor={`${idPrefix}-note`} className={FIELD_LABEL}>
          Ghi chú
        </label>
        <textarea id={`${idPrefix}-note`} rows={2} maxLength={500} className={FIELD_INPUT} value={value.note} onChange={(e) => set({ note: e.target.value })} />
      </div>
    </div>
  );
}
