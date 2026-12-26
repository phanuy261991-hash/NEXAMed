import type { KeyboardEvent } from 'react';
import { Combobox } from '../../shared/ui/Combobox';
import { INPUT_BOX } from './dose-controls';
import type { DoseLineState } from './DoseLineEditor';
import { USAGE_TIMING_OPTIONS } from './prescription-usage';
import { useLineRoute } from './useLineRoute';

const LABEL = 'mb-1 block text-[13px] font-semibold text-slate-800';
const Star = () => <span className="text-rose-600"> *</span>;

/** Đường dùng, thời điểm dùng và hướng dẫn thêm của một dòng thuốc (TT 26/2025): dùng chung cho đơn đang kê, hộp "Sửa đơn" và đơn mẫu. */
export function DoseUsageFields({
  idPrefix,
  line,
  canEdit,
  routeError = false,
  timingRequired = true,
  onPatch,
  onCommit,
  onInstructionKeyDown,
}: {
  idPrefix: string;
  line: DoseLineState;
  canEdit: boolean;
  /** Máy chủ báo dòng này thiếu đường dùng. */
  routeError?: boolean;
  /** Đơn mẫu được để trống thời điểm dùng nên không hiện dấu *. */
  timingRequired?: boolean;
  onPatch: (patch: Partial<DoseLineState>) => void;
  onCommit: (patch: Partial<DoseLineState>) => void;
  onInstructionKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const { code, options } = useLineRoute(line);
  const missingRoute = routeError && code === '';
  return (
    <div className="mt-3 flex flex-wrap items-start gap-3">
      <div className="w-40">
        <label htmlFor={`${idPrefix}-route`} className={LABEL}>
          Đường dùng
          {missingRoute && <Star />}
        </label>
        <div className={`[&_input]:h-9 ${missingRoute ? '[&_input]:border-rose-500' : ''}`}>
          <Combobox id={`${idPrefix}-route`} value={code} options={options} onChange={(routeCode) => onCommit({ routeCode })} placeholder="Chọn" disabled={!canEdit} dense floating />
        </div>
        {missingRoute && <p className="mt-1 text-xs font-semibold text-rose-700">Chọn đường dùng</p>}
      </div>
      {line.doseMode === 'SCHEDULED' && (
        <div>
          <span id={`${idPrefix}-timing-label`} className={LABEL}>
            Thời điểm dùng
            {timingRequired && <Star />}
          </span>
          <div role="group" aria-labelledby={`${idPrefix}-timing-label`} className="flex flex-wrap gap-1.5">
            {USAGE_TIMING_OPTIONS.map((option, index) => {
              const on = line.usageTiming === option.value;
              return (
                <button
                  key={option.value}
                  id={index === 0 ? `${idPrefix}-timing` : undefined}
                  type="button"
                  aria-pressed={on}
                  disabled={!canEdit}
                  onClick={() => onCommit({ usageTiming: on ? null : option.value })}
                  className={`h-9 rounded-md border px-2.5 text-[13px] font-semibold transition-colors disabled:opacity-60 ${
                    on ? 'border-brand-teal bg-brand-teal text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:bg-brand-teal-tint'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="min-w-[200px] flex-1">
        <label htmlFor={`${idPrefix}-instruction`} className={LABEL}>
          Hướng dẫn thêm
        </label>
        <input
          id={`${idPrefix}-instruction`}
          type="text"
          autoComplete="off"
          value={line.instruction}
          placeholder="Không bắt buộc"
          disabled={!canEdit}
          onChange={(e) => onPatch({ instruction: e.target.value })}
          onBlur={(e) => onCommit({ instruction: e.target.value })}
          onKeyDown={onInstructionKeyDown}
          className={INPUT_BOX}
        />
      </div>
    </div>
  );
}
