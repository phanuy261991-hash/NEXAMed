import { useMemo } from 'react';
import type { DrugInteractionSide } from '@nexamed/shared';
import type { ComboboxOption } from '../../shared/ui/Combobox';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';

/** Ô chọn "hoạt chất hoặc nhóm": `i:<tên hoạt chất>` | `g:<mã nhóm dị ứng chéo>` | `keep` (có nhiều mục, ví dụ nhập từ Excel: giữ nguyên nếu không đổi). */
const KEEP = 'keep';

export function targetToValue(side: DrugInteractionSide | undefined): string {
  if (!side) return '';
  if (side.names.length === 1 && side.groupCodes.length === 0) return `i:${side.names[0]}`;
  if (side.groupCodes.length === 1 && side.names.length === 0) return `g:${side.groupCodes[0]}`;
  return KEEP;
}

/** Hoạt chất hoặc nhóm đã ẩn khỏi danh mục sau khi lưu vẫn phải hiện đúng trong ô chọn. */
export function withCurrentTarget(options: ComboboxOption[], value: string, side: DrugInteractionSide | undefined): ComboboxOption[] {
  if (value === '' || !side || options.some((o) => o.value === value)) return options;
  return [{ value, label: side.label }, ...options];
}

export function useIngredientTargets() {
  const ingredientsQuery = useReferenceCatalogQuery('ACTIVE_INGREDIENT');
  const groupsQuery = useReferenceCatalogQuery('CROSS_ALLERGY_GROUP');
  const options = useMemo<ComboboxOption[]>(
    () => [
      ...(ingredientsQuery.data?.items ?? []).map((i) => ({ value: `i:${i.name}`, label: i.name })),
      ...(groupsQuery.data?.items ?? []).map((g) => ({ value: `g:${g.code}`, label: `${g.name} (nhóm)` })),
    ],
    [ingredientsQuery.data, groupsQuery.data],
  );
  const groupNameByCode = useMemo(() => new Map((groupsQuery.data?.items ?? []).map((g) => [g.code, g.name])), [groupsQuery.data]);

  function toTarget(value: string, original: DrugInteractionSide | undefined): DrugInteractionSide {
    if (value === KEEP && original) return { label: original.label, names: original.names, groupCodes: original.groupCodes };
    if (value.startsWith('g:')) {
      const code = value.slice(2);
      return { label: groupNameByCode.get(code) ?? original?.label ?? code, names: [], groupCodes: [code] };
    }
    const name = value.slice(2);
    return { label: name, names: [name], groupCodes: [] };
  }

  return { options, toTarget, loadFailed: ingredientsQuery.isError || groupsQuery.isError };
}
