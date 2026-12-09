import { Combobox, withLegacyValueOption } from '../../shared/ui/Combobox';
import { useHasPermission } from '../auth/usePermission';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import type { BirthHistoryFieldErrors, BirthHistoryFormValues } from './birth-history-view';

const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';
const invalidClassName = 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20';
const labelClassName = 'mb-1.5 block text-sm font-semibold text-slate-800';

function Field({ id, label, error, className, children }: { id: string; label: string; error?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className={labelClassName}>
        {label}
      </label>
      {children}
      {error && (
        <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Các ô nhập "Tiền sử sinh" — dùng chung hộp Thêm/Sửa (2 cột, N1-4) và khối ở Tiếp nhận (4 cột, N1-7). `idPrefix` để hai nơi cùng có mặt trên một trang không trùng id.
 * Lưới 2 cột: [Tuổi thai | Cách sinh] [Cân nặng | Chiều dài] [Vòng đầu | Apgar] [Ghi chú]; lưới 4 cột: dòng 1 = 4 ô đầu, dòng 2 = Vòng đầu, Apgar, Ghi chú (2 cột).
 */
export function BirthHistoryFields({
  idPrefix,
  values,
  errors,
  onChange,
  layout,
  autoFocusFirst = false,
}: {
  idPrefix: string;
  values: BirthHistoryFormValues;
  errors: BirthHistoryFieldErrors;
  onChange: (patch: Partial<BirthHistoryFormValues>) => void;
  layout: 'two-column' | 'four-column';
  autoFocusFirst?: boolean;
}) {
  const id = (name: string) => `${idPrefix}-${name}`;
  // "Cách sinh" lấy từ danh mục quản lý ở Danh mục dùng chung; mục đã ẩn nhưng đang được chọn vẫn hiện (không mất dữ liệu).
  const canReadCatalog = useHasPermission('reference_catalog', 'read');
  const deliveryQuery = useReferenceCatalogQuery('BIRTH_DELIVERY_METHOD', false, { enabled: canReadCatalog });
  const deliveryOptions = withLegacyValueOption(
    [{ value: '', label: 'Chưa rõ' }, ...(deliveryQuery.data?.items ?? []).map((i) => ({ value: i.code, label: i.name }))],
    values.deliveryMethod,
  );
  const cls = (key: keyof BirthHistoryFormValues) => `${inputClassName} ${errors[key] ? invalidClassName : ''}`;
  const grid = layout === 'two-column' ? 'grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2' : 'grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-4';
  const noteSpan = layout === 'two-column' ? 'sm:col-span-2' : 'col-span-2 sm:col-span-2';

  return (
    <div className={grid}>
      <Field id={id('gestational-age')} label="Tuổi thai (tuần)" error={errors.gestationalAgeWeeks}>
        <input
          id={id('gestational-age')}
          type="number"
          inputMode="numeric"
          step="1"
          autoFocus={autoFocusFirst}
          value={values.gestationalAgeWeeks}
          onChange={(e) => onChange({ gestationalAgeWeeks: e.target.value })}
          className={cls('gestationalAgeWeeks')}
        />
      </Field>
      <Field id={id('delivery-method')} label="Cách sinh" error={errors.deliveryMethod}>
        <Combobox
          id={id('delivery-method')}
          value={values.deliveryMethod}
          onChange={(v) => onChange({ deliveryMethod: v })}
          options={deliveryOptions}
        />
      </Field>
      <Field id={id('weight')} label="Cân nặng lúc sinh (kg)" error={errors.birthWeightKg}>
        <input id={id('weight')} inputMode="decimal" value={values.birthWeightKg} onChange={(e) => onChange({ birthWeightKg: e.target.value })} className={cls('birthWeightKg')} />
      </Field>
      <Field id={id('length')} label="Chiều dài lúc sinh (cm)" error={errors.birthLengthCm}>
        <input id={id('length')} inputMode="decimal" value={values.birthLengthCm} onChange={(e) => onChange({ birthLengthCm: e.target.value })} className={cls('birthLengthCm')} />
      </Field>
      <Field id={id('head')} label="Vòng đầu lúc sinh (cm)" error={errors.birthHeadCm}>
        <input id={id('head')} inputMode="decimal" value={values.birthHeadCm} onChange={(e) => onChange({ birthHeadCm: e.target.value })} className={cls('birthHeadCm')} />
      </Field>
      <div>
        <label htmlFor={id('apgar-1')} className={labelClassName}>
          Apgar (1 phút / 5 phút)
        </label>
        <div className="grid grid-cols-2 gap-2">
          <input
            id={id('apgar-1')}
            type="number"
            inputMode="numeric"
            step="1"
            aria-label="Apgar 1 phút"
            value={values.apgar1}
            onChange={(e) => onChange({ apgar1: e.target.value })}
            className={cls('apgar1')}
          />
          <input
            id={id('apgar-5')}
            type="number"
            inputMode="numeric"
            step="1"
            aria-label="Apgar 5 phút"
            value={values.apgar5}
            onChange={(e) => onChange({ apgar5: e.target.value })}
            className={cls('apgar5')}
          />
        </div>
        {(errors.apgar1 || errors.apgar5) && (
          <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
            {errors.apgar1 ?? errors.apgar5}
          </p>
        )}
      </div>
      <Field id={id('note')} label="Ghi chú" error={errors.note} className={noteSpan}>
        {layout === 'two-column' ? (
          <textarea id={id('note')} rows={3} value={values.note} onChange={(e) => onChange({ note: e.target.value })} className={cls('note')} />
        ) : (
          <input id={id('note')} value={values.note} onChange={(e) => onChange({ note: e.target.value })} className={cls('note')} />
        )}
      </Field>
    </div>
  );
}
