import { VACCINE_INTEROP_ANTIGEN_MAX, VACCINE_INTEROP_NAME_MAX, vaccineInputClassName } from './vaccine-form';

export interface VaccineInteropValues {
  name: string;
  antigen: string;
}
export const EMPTY_VACCINE_INTEROP: VaccineInteropValues = { name: '', antigen: '' };
/** `null` = chưa bật liên thông: để vắng hai ô, máy chủ giữ nguyên giá trị đang lưu. */
export const vaccineInteropToRequest = (v: VaccineInteropValues | null) => ({ interopName: v ? v.name.trim() || null : undefined, interopAntigen: v ? v.antigen.trim() || null : undefined });

/** Nhóm "Liên thông quốc gia" của vắc-xin (docs/DECISIONS.md #353), chỉ hiện khi bật liên thông tiêm chủng. Phòng khám tự nhập, phần mềm không tự điền. */
export function VaccineInteropFields({ idPrefix, value, onChange, disabled = false, wide = false }: { idPrefix: string; value: VaccineInteropValues; onChange: (next: VaccineInteropValues) => void; disabled?: boolean; wide?: boolean }) {
  return (
    <fieldset className="border-t border-slate-200 pt-3.5">
      <legend className="sr-only">Liên thông quốc gia</legend>
      <p aria-hidden="true" className="mb-3 text-[15px] font-semibold text-slate-900">
        Liên thông quốc gia
      </p>
      <div className={`grid grid-cols-1 gap-4 ${wide ? 'sm:grid-cols-2' : ''}`}>
        <div>
          <label htmlFor={`${idPrefix}-interop-name`} className="mb-1.5 block text-sm font-semibold text-slate-800">
            Tên vắc-xin gửi đi
          </label>
          <input
            id={`${idPrefix}-interop-name`}
            maxLength={VACCINE_INTEROP_NAME_MAX}
            disabled={disabled}
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
            placeholder="Để trống thì gửi tên sản phẩm đã tiêm"
            className={vaccineInputClassName}
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-interop-antigen`} className="mb-1.5 block text-sm font-semibold text-slate-800">
            Kháng nguyên
          </label>
          <input
            id={`${idPrefix}-interop-antigen`}
            maxLength={VACCINE_INTEROP_ANTIGEN_MAX}
            disabled={disabled}
            value={value.antigen}
            onChange={(e) => onChange({ ...value, antigen: e.target.value })}
            placeholder="Nhập theo tài liệu Sở Y tế cấp"
            className={vaccineInputClassName}
          />
          {!value.antigen.trim() && <p className="mt-1 text-xs text-amber-800">Chưa có kháng nguyên thì mũi tiêm vắc-xin này nằm chờ, chưa gửi.</p>}
        </div>
      </div>
    </fieldset>
  );
}
