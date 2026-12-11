import { useMemo, useState } from 'react';
import { Pill } from '@phosphor-icons/react';
import type { CreateDrugInteractionRequest, DrugInteractionItem, DrugInteractionSeverityValue, DrugInteractionSide } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { Button } from '../../shared/ui/Button';
import type { ComboboxOption } from '../../shared/ui/Combobox';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { SearchableCombobox } from '../../shared/ui/SearchableCombobox';
import { Textarea } from '../../shared/ui/Textarea';
import { TwoOptionToggle } from '../../shared/ui/TwoOptionToggle';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';

/** Giá trị ô chọn: `i:<tên hoạt chất>` | `g:<mã nhóm dị ứng chéo>` | `keep` (bên có nhiều mục — vd nhập từ Excel — giữ nguyên nếu không đổi). */
const KEEP = 'keep';

const SEVERITY_OPTIONS = [
  { value: 'CONTRAINDICATED', label: 'Chống chỉ định' },
  { value: 'CAUTION', label: 'Thận trọng' },
] as const satisfies readonly [{ value: DrugInteractionSeverityValue; label: string }, { value: DrugInteractionSeverityValue; label: string }];

/** Bên của cặp đã lưu → giá trị ô chọn; bên chỉ có đúng một hoạt chất hoặc một nhóm thì chọn lại được, còn lại giữ nguyên (`keep`). */
function sideToValue(side: DrugInteractionSide | undefined): string {
  if (!side) return '';
  if (side.names.length === 1 && side.groupCodes.length === 0) return `i:${side.names[0]}`;
  if (side.groupCodes.length === 1 && side.names.length === 0) return `g:${side.groupCodes[0]}`;
  return KEEP;
}

/** Hoạt chất/nhóm đã ẩn khỏi danh mục sau khi cặp được lưu vẫn phải hiện đúng trong ô chọn (không mất dữ liệu khi mở Sửa). */
function withCurrentOption(options: ComboboxOption[], value: string, side: DrugInteractionSide | undefined): ComboboxOption[] {
  if (value === '' || !side || options.some((o) => o.value === value)) return options;
  return [{ value, label: side.label }, ...options];
}

export function DrugInteractionFormModal({
  mode,
  item,
  submitting,
  stale,
  onReload,
  onCancel,
  onSubmit,
}: {
  mode: 'create' | 'edit';
  item?: DrugInteractionItem;
  submitting: boolean;
  /** Người khác vừa lưu bản mới của cặp này lúc form đang mở — khoá nút Lưu tới khi tải lại. */
  stale: boolean;
  onReload: () => void | Promise<void>;
  onCancel: () => void;
  onSubmit: (dto: CreateDrugInteractionRequest) => Promise<void>;
}) {
  const ingredientsQuery = useReferenceCatalogQuery('ACTIVE_INGREDIENT');
  const groupsQuery = useReferenceCatalogQuery('CROSS_ALLERGY_GROUP');
  const [aValue, setAValue] = useState(sideToValue(item?.a));
  const [bValue, setBValue] = useState(sideToValue(item?.b));
  const [severity, setSeverity] = useState<DrugInteractionSeverityValue>(item?.severity ?? 'CAUTION');
  const [management, setManagement] = useState(item?.management ?? '');
  const { flashVisible, triggerFlash } = useSaveFlash();
  const { saveError, run } = useSaveAttempt();

  const baseOptions = useMemo<ComboboxOption[]>(
    () => [
      ...(ingredientsQuery.data?.items ?? []).map((i) => ({ value: `i:${i.name}`, label: i.name })),
      ...(groupsQuery.data?.items ?? []).map((g) => ({ value: `g:${g.code}`, label: `${g.name} (nhóm)` })),
    ],
    [ingredientsQuery.data, groupsQuery.data],
  );
  const groupNameByCode = useMemo(() => new Map((groupsQuery.data?.items ?? []).map((g) => [g.code, g.name])), [groupsQuery.data]);
  const aOptions = withCurrentOption(baseOptions, aValue, item?.a);
  const bOptions = withCurrentOption(baseOptions, bValue, item?.b);

  function buildSide(value: string, original: DrugInteractionSide | undefined): CreateDrugInteractionRequest['a'] {
    if (value === KEEP && original) return { label: original.label, names: original.names, groupCodes: original.groupCodes };
    if (value.startsWith('g:')) {
      const code = value.slice(2);
      return { label: groupNameByCode.get(code) ?? original?.label ?? code, names: [], groupCodes: [code] };
    }
    const name = value.slice(2);
    return { label: name, names: [name], groupCodes: [] };
  }

  const loadFailed = ingredientsQuery.isError || groupsQuery.isError;
  const isInvalid = aValue === '' || bValue === '' || aValue === bValue || stale || loadFailed;

  function buildRequest(): CreateDrugInteractionRequest {
    // `mechanism`/`consequence` không có ô nhập ở mockup: bỏ trống (`undefined`) = giữ nguyên giá trị đã lưu của cặp.
    return {
      a: buildSide(aValue, item?.a),
      b: buildSide(bValue, item?.b),
      severity,
      mechanism: undefined,
      consequence: undefined,
      management: management.trim() === '' ? null : management.trim(),
    };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isInvalid) return;
    if (await run(() => onSubmit(buildRequest()))) onCancel();
  }

  async function handleSaveAndContinue() {
    if (isInvalid) return;
    if (!(await run(() => onSubmit(buildRequest())))) return;
    setAValue('');
    setBValue('');
    setManagement('');
    triggerFlash();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <form className="w-full max-w-lg rounded-lg bg-white p-5 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={Pill} title={mode === 'create' ? 'Thêm cặp tương tác' : 'Sửa cặp tương tác'} onClose={onCancel} />

        <SaveFlashBanner visible={flashVisible} />

        <div className="mb-4 mt-4 grid grid-cols-1 gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="drug-interaction-a" className="text-sm font-semibold text-slate-800">
              Bên thứ nhất <span className="text-rose-500">*</span>
            </label>
            <SearchableCombobox id="drug-interaction-a" value={aValue} options={aOptions} onChange={setAValue} placeholder="Chọn hoạt chất hoặc nhóm" searchPlaceholder="Tìm hoạt chất, nhóm…" />
            <p className="text-xs text-slate-500">Chọn một hoạt chất hoặc cả một nhóm dược lý.</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="drug-interaction-b" className="text-sm font-semibold text-slate-800">
              Bên thứ hai <span className="text-rose-500">*</span>
            </label>
            <SearchableCombobox id="drug-interaction-b" value={bValue} options={bOptions} onChange={setBValue} placeholder="Chọn hoạt chất hoặc nhóm" searchPlaceholder="Tìm hoạt chất, nhóm…" />
            {aValue !== '' && aValue === bValue && <p className="text-xs text-rose-600">Hai bên của cặp phải khác nhau.</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-slate-800">
              Mức <span className="text-rose-500">*</span>
            </span>
            <div>
              <TwoOptionToggle options={SEVERITY_OPTIONS} value={severity} onChange={(next) => setSeverity(next ?? severity)} />
            </div>
          </div>
          <Textarea id="drug-interaction-management" label="Khuyến cáo" rows={3} maxLength={2000} placeholder="Ví dụ: Theo dõi huyết áp, chức năng thận." value={management} onChange={(e) => setManagement(e.target.value)} />
        </div>

        {loadFailed && <p className="mb-3 text-sm text-rose-600">Không tải được danh mục hoạt chất. Đóng hộp này rồi mở lại.</p>}
        <RecordFormNotice stale={stale} saveError={saveError} onReload={mode === 'edit' ? onReload : undefined} />

        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Huỷ
          </Button>
          {mode === 'create' && (
            <Button type="button" variant="secondary" loading={submitting} disabled={isInvalid} onClick={handleSaveAndContinue}>
              Lưu và nhập tiếp
            </Button>
          )}
          <Button type="submit" loading={submitting} disabled={isInvalid}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}
