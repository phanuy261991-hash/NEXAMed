import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Scales, Warning } from '@phosphor-icons/react';
import type { DoseAgeUnit } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import {
  AGE_UNIT_OPTIONS,
  RULE_KIND_CARDS,
  findOverlappingRow,
  newDoseRuleRow,
  overlapMessage,
  parsePositive,
  previewRuleText,
  validateRuleRow,
  type DoseRuleRow,
  type RuleField,
} from './dose-rule-form';

const AGE_UNIT_COMBO: ComboboxOption[] = AGE_UNIT_OPTIONS;
const textInput =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-800';
const labelClass = 'mb-1.5 block text-sm font-semibold text-slate-800';

/** Một ô số có đơn vị đứng sau (kg, mg, giờ...) và lỗi ngay dưới. */
function NumberField({
  id,
  label,
  value,
  onChange,
  unit,
  error,
  required,
  inputMode = 'decimal',
}: {
  id: string;
  label: string;
  value: string;
  onChange: (text: string) => void;
  unit?: string;
  error?: string;
  required?: boolean;
  inputMode?: 'decimal' | 'numeric';
}) {
  return (
    <div>
      <label htmlFor={id} className={labelClass}>
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </label>
      <div className="relative">
        <input
          id={id}
          inputMode={inputMode}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${textInput} ${unit ? 'pr-24' : ''} ${error ? 'border-rose-400' : ''}`}
        />
        {unit && <span className="pointer-events-none absolute right-3 top-1/2 max-w-[88px] -translate-y-1/2 truncate text-[13px] text-slate-600">{unit}</span>}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-[13px] font-semibold text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}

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
  const shown = (field: RuleField) => (attempted ? errors[field] : undefined);
  const contra = row.kind === 'CONTRAINDICATED';
  const perKg = row.kind === 'PER_KG_PER_DAY' || row.kind === 'PER_KG_PER_DOSE';
  const doseUnitText = row.kind === 'PER_KG_PER_DAY' ? 'mg/kg/ngày' : row.kind === 'PER_KG_PER_DOSE' ? 'mg/kg/lần' : 'mg/lần';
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

  const ageUnitSelect = (id: string, value: DoseAgeUnit, onChange: (unit: DoseAgeUnit) => void) => (
    <Combobox id={id} value={value} onChange={(v) => onChange(v as DoseAgeUnit)} options={AGE_UNIT_COMBO} className="w-[110px] flex-none" />
  );

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={initial ? 'Sửa quy tắc liều' : 'Thêm quy tắc liều'}>
      <form onSubmit={handleSubmit} className="flex max-h-[92vh] w-full max-w-[720px] flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex-shrink-0 px-6 pt-5">
          <ModalHeader icon={Scales} title={initial ? 'Sửa quy tắc liều' : 'Thêm quy tắc liều'} subtitle={`${drugName || 'Thuốc'}${strengthText ? ` · ${strengthText}` : ''}`} onClose={onClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-2">

          <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="dose-rule-label" className={labelClass}>
                Tên nhóm
              </label>
              <input id="dose-rule-label" value={row.label} maxLength={60} onChange={(e) => set({ label: e.target.value })} placeholder="Ví dụ Trẻ 1 tháng – dưới 12 tuổi" className={textInput} />
            </div>

            <div>
              <span className={labelClass} id="dose-rule-age-from-label">
                Tuổi từ
              </span>
              <div className="flex gap-2">
                <input
                  aria-labelledby="dose-rule-age-from-label"
                  inputMode="numeric"
                  value={row.ageFromValue}
                  onChange={(e) => set({ ageFromValue: e.target.value })}
                  placeholder="0"
                  className={`${textInput} min-w-0 ${shown('ageFrom') ? 'border-rose-400' : ''}`}
                />
                {ageUnitSelect('dose-rule-age-from-unit', row.ageFromUnit, (ageFromUnit) => set({ ageFromUnit }))}
              </div>
              {shown('ageFrom') && (
                <p role="alert" className="mt-1 text-[13px] font-semibold text-rose-700">
                  {shown('ageFrom')}
                </p>
              )}
            </div>
            <div>
              <span className={labelClass} id="dose-rule-age-to-label">
                Đến (không tính)
              </span>
              <div className="flex gap-2">
                <input
                  aria-labelledby="dose-rule-age-to-label"
                  inputMode="numeric"
                  value={row.ageToValue}
                  onChange={(e) => set({ ageToValue: e.target.value })}
                  placeholder="Không giới hạn"
                  className={`${textInput} min-w-0 ${shown('ageTo') ? 'border-rose-400' : ''}`}
                />
                {ageUnitSelect('dose-rule-age-to-unit', row.ageToUnit, (ageToUnit) => set({ ageToUnit }))}
              </div>
              {shown('ageTo') && (
                <p role="alert" className="mt-1 text-[13px] font-semibold text-rose-700">
                  {shown('ageTo')}
                </p>
              )}
            </div>

            <NumberField id="dose-rule-weight-from" label="Cân nặng từ (tuỳ chọn)" value={row.weightFrom} onChange={(weightFrom) => set({ weightFrom })} unit="kg" error={shown('weightFrom')} />
            <NumberField id="dose-rule-weight-to" label="Cân nặng đến (tuỳ chọn)" value={row.weightTo} onChange={(weightTo) => set({ weightTo })} unit="kg" error={shown('weightTo')} />
            <p className="-mt-2 text-[13px] text-slate-600 sm:col-span-2">Để trống = không giới hạn.</p>
          </div>

          <span className={`${labelClass} mt-5`} id="dose-rule-kind-label">
            Kiểu liều
          </span>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="group" aria-labelledby="dose-rule-kind-label">
            {RULE_KIND_CARDS.map((card) => {
              const selected = row.kind === card.kind;
              return (
                <button
                  key={card.kind}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => set({ kind: card.kind })}
                  className={`rounded-lg border px-4 py-3 text-left transition-colors ${
                    selected ? 'border-brand-teal bg-brand-teal text-white' : 'border-slate-300 bg-white text-slate-900 hover:border-blue-400 hover:bg-brand-teal-tint'
                  }`}
                >
                  <span className="block text-[15px] font-semibold">{card.title}</span>
                  <span className={`mt-0.5 block text-[13px] ${selected ? 'text-white' : 'text-slate-600'}`}>{card.description}</span>
                </button>
              );
            })}
          </div>

          {!contra && (
            <div className="mt-5 grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
              <NumberField id="dose-rule-dose-low" label="Liều thấp" required value={row.doseLow} onChange={(doseLow) => set({ doseLow })} unit={doseUnitText} error={shown('doseLow')} />
              <NumberField id="dose-rule-dose-high" label="Liều cao" required value={row.doseHigh} onChange={(doseHigh) => set({ doseHigh })} unit={doseUnitText} error={shown('doseHigh')} />
              <NumberField
                id="dose-rule-interval"
                label="Cách tối thiểu (giờ)"
                value={row.minIntervalHours}
                onChange={(minIntervalHours) => set({ minIntervalHours })}
                unit="giờ"
                inputMode="numeric"
                error={shown('minIntervalHours')}
              />
              <NumberField
                id="dose-rule-doses-per-day"
                label="Tối đa lần/ngày"
                value={row.dosesPerDayMax}
                onChange={(dosesPerDayMax) => set({ dosesPerDayMax })}
                unit="lần"
                inputMode="numeric"
                error={shown('dosesPerDayMax')}
              />
              <NumberField id="dose-rule-max-dose" label="Tối đa mỗi lần (tuỳ chọn, mg)" value={row.maxPerDose} onChange={(maxPerDose) => set({ maxPerDose })} unit="mg" error={shown('maxPerDose')} />
              <NumberField
                id="dose-rule-max-day"
                label={`Tối đa mỗi ngày (${perKg ? 'mg/kg' : 'mg'})`}
                value={row.maxPerDay}
                onChange={(maxPerDay) => set({ maxPerDay })}
                unit={perKg ? 'mg/kg' : 'mg'}
                error={shown('maxPerDay')}
              />
            </div>
          )}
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
                  <input id="dose-rule-sample" inputMode="decimal" value={sampleWeight} onChange={(e) => setSampleWeight(e.target.value)} className={`${textInput} py-1 pr-9`} />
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
