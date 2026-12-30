import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Scales, Warning } from '@phosphor-icons/react';
import { Button } from '../../shared/ui/Button';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { DoseAmountFields, DoseRangeFields, doseLabelClass, doseTextInput } from './DoseRuleFields';
import {
  findOverlappingRow,
  newDoseRuleRow,
  overlapMessage,
  parsePositive,
  previewRuleText,
  validateRuleRow,
  type DoseRuleRow,
} from './dose-rule-form';

/**
 * Hộp "Thêm/Sửa quy tắc liều" của form Thuốc (docs/DECISIONS.md #334, mockup đã duyệt 10/12/2026). Một quy tắc = khoảng tuổi (+ cân nặng tuỳ chọn) + kiểu liều + liều thấp/cao + trần.
 * Vẽ qua portal nhưng nằm trong cây React của form Thuốc nên chặn `submit` nổi lên (`stopPropagation`) — Enter lưu quy tắc, không lưu cả thuốc.
 */
export function DoseRuleDialog({
  initial,
  otherRules,
  drugName,
  strengthText,
  mgPerDoseUnit,
  doseUnitLabel,
  onSave,
  onClose,
}: {
  /** `null` = thêm mới. */
  initial: DoseRuleRow | null;
  /** Các quy tắc còn lại của thuốc (để báo chồng khoảng). */
  otherRules: DoseRuleRow[];
  drugName: string;
  /** "120 mg mỗi 5 mL"; rỗng nếu chưa khai hàm lượng. */
  strengthText: string;
  mgPerDoseUnit: number | null;
  doseUnitLabel: string;
  onSave: (row: DoseRuleRow, keepOpen: boolean) => void;
  onClose: () => void;
}) {
  const [row, setRow] = useState<DoseRuleRow>(() => initial ?? newDoseRuleRow());
  const [attempted, setAttempted] = useState(false);
  const [sampleWeight, setSampleWeight] = useState('20');
  const set = (patch: Partial<DoseRuleRow>) => setRow((r) => ({ ...r, ...patch }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const errors = useMemo(() => validateRuleRow(row), [row]);
  const overlap = useMemo(() => findOverlappingRow(row, otherRules), [row, otherRules]);
  const hasErrors = Object.keys(errors).length > 0;
  const shownErrors = attempted ? errors : {};
  const contra = row.kind === 'CONTRAINDICATED';
  const sample = parsePositive(sampleWeight);
  const preview = !contra && sample !== null ? previewRuleText(row, sample, mgPerDoseUnit, doseUnitLabel || 'đơn vị') : null;

  function save(keepOpen: boolean) {
    setAttempted(true);
    if (hasErrors || overlap) return;
    onSave(row, keepOpen);
    if (keepOpen) {
      setRow(newDoseRuleRow({ ageFromUnit: row.ageToUnit, ageFromValue: row.ageToValue, kind: row.kind }));
      setAttempted(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    save(false);
  }

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={initial ? 'Sửa quy tắc liều' : 'Thêm quy tắc liều'}>
      <form onSubmit={handleSubmit} className="flex max-h-[92vh] w-full max-w-[720px] flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex-shrink-0 px-6 pt-5">
          <ModalHeader icon={Scales} title={initial ? 'Sửa quy tắc liều' : 'Thêm quy tắc liều'} subtitle={`${drugName || 'Thuốc'}${strengthText ? ` · ${strengthText}` : ''}`} onClose={onClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-2">

          <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="dose-rule-label" className={doseLabelClass}>
                Tên nhóm
              </label>
              <input id="dose-rule-label" value={row.label} maxLength={60} onChange={(e) => set({ label: e.target.value })} placeholder="Ví dụ Trẻ 1 tháng – dưới 12 tuổi" className={doseTextInput} />
            </div>

            <DoseRangeFields row={row} errors={shownErrors} set={set} />
          </div>

          <DoseAmountFields row={row} errors={shownErrors} set={set} />
          {contra && <p className="mt-4 text-[13px] text-slate-600">Quy tắc này chỉ cần khoảng tuổi. Kê thuốc cho bệnh nhân trong khoảng tuổi đó sẽ bị cảnh báo là không dùng.</p>}

          {overlap && (
            <div role="alert" className="mt-4 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] font-semibold text-amber-900">
              <Warning size={17} weight="fill" className="mt-0.5 flex-none" aria-hidden="true" />
              {overlapMessage(row, overlap)}
            </div>
          )}

          {!contra && row.kind !== 'FIXED_PER_DOSE' && (
            <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-sm font-semibold text-slate-800">Xem thử</span>
                <label htmlFor="dose-rule-sample" className="text-[13px] text-slate-600">
                  Cân nặng mẫu
                </label>
                <div className="relative w-28">
                  <input id="dose-rule-sample" inputMode="decimal" value={sampleWeight} onChange={(e) => setSampleWeight(e.target.value)} className={`${doseTextInput} py-1 pr-9`} />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-slate-600">kg</span>
                </div>
              </div>
              <p className="mt-1.5 text-[13px] text-slate-700">
                {preview ?? 'Nhập liều thấp, liều cao và cân nặng mẫu nằm trong khoảng cân nặng của quy tắc để xem thử.'}
                {preview && mgPerDoseUnit === null && ' Chưa khai hàm lượng nên chưa đổi được sang đơn vị liều.'}
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-shrink-0 items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          {!initial && (
            <Button type="button" variant="secondary" onClick={() => save(true)}>
              Lưu và nhập tiếp
            </Button>
          )}
          <Button type="submit">Lưu</Button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
