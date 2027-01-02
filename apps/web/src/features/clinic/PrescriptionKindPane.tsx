import { useEffect, useMemo, useState } from 'react';
import { Info, WarningCircle } from '@phosphor-icons/react';
import type { NarcoticSettingsResponse, PrescriptionKindMappingResponse } from '@nexamed/shared';
import { useHasPermission } from '../auth/usePermission';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { PrescriptionKindChip, PRESCRIPTION_KIND_TEXT, type PrescriptionKindLetter } from '../../shared/ui/PrescriptionKindChip';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, bodyCellClass, bodyRowClass, headCellClass } from '../../shared/ui/table-style';
import { ApiError } from '../../shared/api/client';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { CONFIG_SECTION_BADGE, CONFIG_SECTION_BOX } from './config-pane-styles';
import { useNarcoticSettingsQuery, usePrescriptionKindMappingQuery, useUpdateNarcoticSettingsMutation, useUpdatePrescriptionKindMappingMutation } from './clinic.queries';
import { NarcoticPrescriberDialog } from './NarcoticPrescriberDialog';
import { NarcoticSettingsSection } from './NarcoticSettingsSection';
import { NarcoticSignatureListPrintView } from './NarcoticSignatureListPrintView';
import { NO_NARCOTIC_EDITS, addPrescribers, applyNarcoticEdits, removePrescriber, type NarcoticEdits } from './narcotic-settings-edits';
import { PrescriptionCopiesSection } from './PrescriptionCopiesSection';

type Mapping = PrescriptionKindMappingResponse['mapping'];
type RowKey = keyof Mapping;

interface RowSpec {
  key: RowKey;
  label: string;
  basis: string;
  /** Giá trị cho phép chọn (dòng Đông y chỉ Y hoặc C). */
  options: readonly PrescriptionKindLetter[];
}

const ALL_KINDS: readonly PrescriptionKindLetter[] = ['N', 'H', 'Y', 'C'];

const ROWS: RowSpec[] = [
  { key: 'NARCOTIC', label: 'Gây nghiện', basis: 'Phân loại kiểm soát', options: ALL_KINDS },
  { key: 'PSYCHOTROPIC', label: 'Hướng thần', basis: 'Phân loại kiểm soát', options: ALL_KINDS },
  { key: 'PRECURSOR', label: 'Tiền chất dùng làm thuốc', basis: 'Phân loại kiểm soát. Cổng liên thông xếp chung nhóm với hướng thần.', options: ALL_KINDS },
  { key: 'TOXIC', label: 'Thuốc độc', basis: 'Phân loại kiểm soát. Chưa có văn bản nêu rõ nên đang để C.', options: ALL_KINDS },
  { key: 'NORMAL', label: 'Thuốc thường', basis: 'Phân loại kiểm soát', options: ALL_KINDS },
  { key: 'TRADITIONAL', label: 'Thuốc Đông y', basis: 'Cờ "Đông y" ở danh mục thuốc', options: ['Y', 'C'] },
];

const KIND_OPTIONS = (kinds: readonly PrescriptionKindLetter[]) => kinds.map((k) => ({ value: k, label: `${k} — ${PRESCRIPTION_KIND_TEXT[k]}` }));

/**
 * "Loại đơn thuốc" (docs/DECISIONS.md #242, #356), pill phẳng trong "Cấu hình hệ thống": bật đơn “N” và người được kê, số liên khi in, bảng ánh xạ loại thuốc → loại đơn Bộ Y tế C/N/H/Y.
 * Một nút "Lưu cấu hình" cho cả trang; phần nào lưu lỗi thì giữ nguyên phần đang sửa.
 * Chỉ áp dụng cho đơn ký từ lúc lưu; thứ tự ưu tiên khi một thuốc khớp nhiều dòng: N, H, Y, C. Dòng "Kê thuốc tự do" cố định C, không có ô chọn.
 */
export function PrescriptionKindPane() {
  const canManage = useHasPermission('clinic_config', 'update');
  const query = usePrescriptionKindMappingQuery();
  const mutation = useUpdatePrescriptionKindMappingMutation();
  const [draft, setDraft] = useState<Mapping | null>(null);
  const [saved, setSaved] = useState(false);
  const narcoticQuery = useNarcoticSettingsQuery();
  const narcoticMutation = useUpdateNarcoticSettingsMutation();
  const [edits, setEdits] = useState<NarcoticEdits>(NO_NARCOTIC_EDITS);
  const [adding, setAdding] = useState(false);
  const { job, print } = usePrintJob<NarcoticSettingsResponse['prescribers']>();
  const narcotic = useMemo(() => (narcoticQuery.data ? applyNarcoticEdits(narcoticQuery.data, edits) : null), [narcoticQuery.data, edits]);

  useEffect(() => {
    if (query.data) setDraft(query.data.mapping);
  }, [query.data]);

  const defaults = query.data?.defaults;
  const changedCount = useMemo(() => (draft && defaults ? ROWS.filter((r) => draft[r.key] !== defaults[r.key]).length : 0), [draft, defaults]);
  const dirty = useMemo(() => (draft && query.data ? ROWS.some((r) => draft[r.key] !== query.data!.mapping[r.key]) : false), [draft, query.data]);
  const narcoticWeakened = draft !== null && defaults !== undefined && defaults.NARCOTIC === 'N' && draft.NARCOTIC === 'C';
  const anyDirty = dirty || narcotic?.dirty === true;
  const saving = mutation.isPending || narcoticMutation.isPending;
  const saveError = narcoticMutation.error ?? mutation.error;
  const errorMessage = saveError ? (saveError instanceof ApiError ? saveError.message : 'Chưa lưu được cấu hình. Vui lòng thử lại.') : undefined;

  function edit(patch: (prev: NarcoticEdits) => NarcoticEdits) {
    setSaved(false);
    setEdits(patch);
  }

  function setRow(key: RowKey, value: string) {
    setSaved(false);
    setDraft((d) => (d ? ({ ...d, [key]: value } as Mapping) : d));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!anyDirty || !canManage || saving) return;
    setSaved(false);
    mutation.reset();
    narcoticMutation.reset();
    try {
      if (narcotic?.dirty) {
        await narcoticMutation.mutateAsync(narcotic.request);
        setEdits(NO_NARCOTIC_EDITS);
      }
      if (dirty && draft) await mutation.mutateAsync(draft);
      setSaved(true);
    } catch {
      // Lỗi đã nằm ở `saveError`, hiện cạnh nút lưu.
    }
  }

  return (
    <>
    <form className="space-y-7 pt-3" onSubmit={(e) => void handleSubmit(e)}>
      {narcoticQuery.isError && <ErrorBanner error={narcoticQuery.error} message="Không tải được cấu hình đơn “N”." onRetry={() => void narcoticQuery.refetch()} />}
      {narcoticQuery.isPending && <Skeleton className="h-48 w-full" />}
      {narcotic && (
        <NarcoticSettingsSection
          enabled={narcotic.enabled}
          prescribers={narcotic.prescribers}
          canManage={canManage}
          printBlocked={narcotic.listDirty}
          onToggle={(enabled) => edit((prev) => ({ ...prev, enabled }))}
          onRemove={(userId) => edit((prev) => removePrescriber(prev, userId))}
          onAdd={() => setAdding(true)}
          onPrint={() => print(narcotic.prescribers.filter((p) => p.isActive))}
        />
      )}

      <PrescriptionCopiesSection />


      {query.isError && <ErrorBanner error={query.error} message="Không tải được bảng loại đơn thuốc." onRetry={() => query.refetch()} />}
      {query.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      )}

      {draft && defaults && (
        <section className={CONFIG_SECTION_BOX} aria-label="Phân loại thuốc vào đơn">
          <span className={CONFIG_SECTION_BADGE}>Phân loại thuốc vào đơn</span>
          <p className="mb-3 text-[13px] text-slate-600">Khi ký, thuốc được tách thành từng đơn theo bảng này. Chỉ áp dụng cho đơn ký từ lúc lưu.</p>
          <div className={TABLE_FRAME_CLASS}>
              <table className="w-full border-collapse text-sm" aria-label="Loại đơn thuốc">
                <thead>
                  <tr className={TABLE_HEAD_ROW_CLASS}>
                    <th className={headCellClass('left')}>Phân loại thuốc</th>
                    <th className={headCellClass('left')}>Căn cứ</th>
                    <th className={headCellClass('center', 'w-28')}>Mặc định</th>
                    <th className={headCellClass('left', 'w-64')}>Loại đơn đang dùng</th>
                  </tr>
                </thead>
                <tbody>
                  {ROWS.map((r) => (
                    <tr key={r.key} className={bodyRowClass({})}>
                      <td className={bodyCellClass('left', 'font-medium text-slate-900')}>{r.label}</td>
                      <td className={bodyCellClass('left', 'text-slate-600')}>{r.basis}</td>
                      <td className={bodyCellClass('center')}>
                        <PrescriptionKindChip kind={defaults[r.key]} />
                      </td>
                      <td className={bodyCellClass('left')}>
                        <div className="w-48">
                          <Combobox
                            id={`kind-${r.key}`}
                            value={draft[r.key]}
                            onChange={(v) => setRow(r.key, v)}
                            options={KIND_OPTIONS(r.options)}
                            disabled={!canManage}
                          />
                        </div>
                      </td>
                    </tr>
                  ))}
                  <tr className={bodyRowClass({})}>
                    <td className={bodyCellClass('left', 'font-medium text-slate-900')}>Kê thuốc tự do</td>
                    <td className={bodyCellClass('left', 'text-slate-600')}>Không có trong danh mục</td>
                    <td className={bodyCellClass('center')}>
                      <PrescriptionKindChip kind="C" />
                    </td>
                    <td className={bodyCellClass('left')}>
                      <span className="inline-flex items-center gap-2 text-xs text-slate-500">
                        <PrescriptionKindChip kind="C" /> cố định
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
          </div>

          <div className="mt-3" aria-live="polite">
            {narcoticWeakened ? (
              <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-800" role="alert">
                <WarningCircle size={18} weight="fill" className="mt-0.5 flex-none" aria-hidden="true" />
                <span>
                  Thuốc gây nghiện thường phải kê trong đơn riêng loại N. Chuyển sang C có thể không đúng quy định kê đơn; chỉ làm khi dược sĩ phụ trách đồng ý.
                </span>
              </div>
            ) : changedCount > 0 ? (
              <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2.5 text-sm text-blue-700">
                <Info size={18} weight="fill" className="mt-0.5 flex-none" aria-hidden="true" />
                <span>Đã đổi {changedCount} dòng so với mặc định. Áp dụng cho đơn ký từ lúc lưu.</span>
              </div>
            ) : null}
          </div>

          <div className="mt-3 flex items-center justify-end gap-3">
            <span className="mr-auto text-xs text-slate-500">Thứ tự ưu tiên khi một thuốc khớp nhiều dòng: N, rồi H, rồi Y, rồi C.</span>
            {canManage && (
                <Button type="button" variant="secondary" onClick={() => {
                    setSaved(false);
                    setDraft(defaults);
                  }} disabled={changedCount === 0 || mutation.isPending}>
                  Khôi phục mặc định
                </Button>
            )}
          </div>
        </section>
      )}

      {canManage && (narcotic || draft) && (
        <div>
          {errorMessage && <SaveErrorBanner message={errorMessage} />}
          <div className="flex items-center justify-end gap-3" aria-live="polite">
            {anyDirty && !saving && <span className="text-sm text-slate-600">Có thay đổi chưa lưu.</span>}
            {saved && !anyDirty && <span className="text-sm font-semibold text-emerald-700">Đã lưu. Áp dụng cho đơn ký từ bây giờ.</span>}
            <Button type="submit" loading={saving} disabled={!anyDirty}>
              Lưu cấu hình
            </Button>
          </div>
        </div>
      )}
    </form>
    {adding && narcotic && (
      <NarcoticPrescriberDialog
        candidates={narcotic.candidates}
        onClose={() => setAdding(false)}
        onAdd={(userIds) => {
          edit((prev) => addPrescribers(prev, userIds));
          setAdding(false);
        }}
      />
    )}
    {job && <NarcoticSignatureListPrintView key={job.key} prescribers={job.data} />}
    </>
  );
}
