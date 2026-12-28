import { useState } from 'react';
import { Baby } from '@phosphor-icons/react';
import { Button } from '../../shared/ui/Button';
import { Combobox, withLegacyValueOption } from '../../shared/ui/Combobox';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { Textarea } from '../../shared/ui/Textarea';
import { useHasPermission } from '../auth/usePermission';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { CheckField, Field, InputField, optionsOf } from './fields';
import {
  ABORTION_METHOD_LABELS,
  OBGYN_HISTORY_LIMITS,
  PREGNANCY_OUTCOME_LABELS,
  isBirthOutcome,
  livingOptions,
  pregnancyFromForm,
  pregnancyToFormValues,
  validatePregnancy,
  type PregnancyDraft,
  type PregnancyFormValues,
} from './obgyn-history-view';

/** Thêm/Sửa một lần mang thai. Chỉ đổi danh sách đang soạn ở hộp Tiền sử; ghi vào máy chủ khi lưu hộp đó. */
export function PregnancyDialog({
  draft,
  patientName,
  minYear,
  maxYear,
  onSave,
  onRemove,
  onClose,
}: {
  /** `null` = thêm mới. */
  draft: PregnancyDraft | null;
  patientName: string;
  minYear: number;
  maxYear: number;
  onSave: (draft: PregnancyDraft) => void;
  onRemove?: () => void;
  onClose: () => void;
}) {
  const [values, setValues] = useState<PregnancyFormValues>(() => pregnancyToFormValues(draft));
  const [showErrors, setShowErrors] = useState(false);
  const canReadCatalog = useHasPermission('reference_catalog', 'read');
  const deliveryQuery = useReferenceCatalogQuery('BIRTH_DELIVERY_METHOD', false, { enabled: canReadCatalog });
  const patch = (p: Partial<PregnancyFormValues>) => setValues((v) => ({ ...v, ...p }));

  const found = validatePregnancy(values, { minYear, maxYear });
  const errors = showErrors ? found : {};
  const birth = values.outcome !== '' && isBirthOutcome(values.outcome);
  const abortion = values.outcome === 'ABORTION';
  const deliveryItems = (deliveryQuery.data?.items ?? []).map((i) => ({ value: i.code, label: i.name }));
  // Mục danh mục đã ẩn, hoặc người không đọc được danh mục: giữ tên đã lưu.
  const savedDelivery = draft?.deliveryMethod && !deliveryItems.some((o) => o.value === draft.deliveryMethod) ? [{ value: draft.deliveryMethod, label: draft.deliveryMethodName ?? draft.deliveryMethod }] : [];
  const deliveryOptions = withLegacyValueOption([{ value: '', label: 'Chưa rõ' }, ...savedDelivery, ...deliveryItems], values.deliveryMethod);
  const living = livingOptions(values.infantCount);
  const title = draft ? 'Sửa lần mang thai' : 'Thêm lần mang thai';

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    if (Object.keys(found).length > 0) return;
    onSave(pregnancyFromForm(values, draft ? { key: draft.key, id: draft.id, careEpisodeId: draft.careEpisodeId } : { key: `new-${performance.now()}`, careEpisodeId: null }, deliveryOptions.find((o) => o.value === values.deliveryMethod)?.label ?? null));
  }

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <form noValidate className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={Baby} title={title} subtitle={patientName} onClose={onClose} />
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-3">
            <InputField id="pregnancy-year" label="Năm" required numeric autoFocus value={values.year} onChange={(year) => patch({ year })} error={errors.year} />
            <Field id="pregnancy-outcome" label="Kết quả" required error={errors.outcome} className="col-span-2">
              <Combobox id="pregnancy-outcome" value={values.outcome} onChange={(v) => patch({ outcome: v as PregnancyFormValues['outcome'] })} options={optionsOf(PREGNANCY_OUTCOME_LABELS).slice(1)} placeholder="Chọn" />
            </Field>
            <InputField id="pregnancy-weeks" label="Tuổi thai" numeric suffix="tuần" value={values.gestationalWeeks} onChange={(gestationalWeeks) => patch({ gestationalWeeks })} error={errors.gestationalWeeks} />
            {birth && (
              <Field id="pregnancy-delivery" label="Cách sinh" className="col-span-2">
                <Combobox id="pregnancy-delivery" value={values.deliveryMethod} onChange={(deliveryMethod) => patch({ deliveryMethod })} options={deliveryOptions} />
              </Field>
            )}
            {abortion && (
              <Field id="pregnancy-method" label="Phương pháp" className="col-span-2">
                <Combobox id="pregnancy-method" value={values.abortionMethod} onChange={(abortionMethod) => patch({ abortionMethod })} options={optionsOf(ABORTION_METHOD_LABELS)} />
              </Field>
            )}
            {birth && (
              <>
                <InputField
                  id="pregnancy-infants"
                  label="Số con"
                  required
                  numeric
                  value={values.infantCount}
                  // Đổi số con thì tình trạng con phải chọn lại: "Còn sống" của một con không có nghĩa là còn sống cả hai.
                  onChange={(infantCount) => patch({ infantCount, livingCount: '' })}
                  error={errors.infantCount}
                />
                <InputField id="pregnancy-weight" label="Cân nặng bé" numeric suffix="g" value={values.infantWeightGram} onChange={(infantWeightGram) => patch({ infantWeightGram })} error={errors.infantWeightGram} />
                <Field id="pregnancy-living" label="Tình trạng con" required error={errors.livingCount}>
                  <Combobox id="pregnancy-living" value={values.livingCount} onChange={(livingCount) => patch({ livingCount })} options={living} placeholder="Chọn" />
                </Field>
              </>
            )}
          </div>
          <Textarea id="pregnancy-note" label="Biến chứng, ghi chú" rows={2} maxLength={OBGYN_HISTORY_LIMITS.text} value={values.note} onChange={(e) => patch({ note: e.target.value })} />
          <div>
            <CheckField id="pregnancy-restricted" label="Hạn chế xem" checked={abortion || values.restricted} disabled={abortion} onChange={(restricted) => patch({ restricted })} />
          </div>
        </div>
        <div className="mt-6 flex items-center gap-2.5">
          {onRemove && (
            <Button type="button" variant="dangerGhost" onClick={onRemove}>
              Xoá
            </Button>
          )}
          <Button type="button" variant="secondary" className="ml-auto" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit">{draft ? 'Cập nhật' : 'Thêm'}</Button>
        </div>
      </form>
    </div>
  );
}
