import { withLegacyValueOption, type ComboboxOption } from '../../shared/ui/Combobox';
import { useHasPermission } from '../auth/usePermission';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';

/** Lựa chọn "Cách sinh" theo danh mục của công ty. Người không đọc được danh mục thì chỉ có "Chưa rõ" và giá trị đang chọn. */
export function useDeliveryMethodOptions(value: string, savedName: string | null = null): ComboboxOption[] {
  const canRead = useHasPermission('reference_catalog', 'read');
  const query = useReferenceCatalogQuery('BIRTH_DELIVERY_METHOD', false, { enabled: canRead });
  const items = (query.data?.items ?? []).map((i) => ({ value: i.code, label: i.name }));
  const saved = value !== '' && savedName !== null && !items.some((o) => o.value === value) ? [{ value, label: savedName }] : [];
  return withLegacyValueOption([{ value: '', label: 'Chưa rõ' }, ...saved, ...items], value);
}
