import { withLegacyValueOption, type ComboboxOption } from '../../shared/ui/Combobox';
import { useDrugQuery } from '../drug/drug.queries';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import type { DoseLineState } from './DoseLineEditor';
import { routeDisplayName } from './prescription-usage';

/** Đường dùng hiệu lực của một dòng: bác sĩ chọn riêng, không thì lấy đường dùng khai ở danh mục thuốc (máy chủ điền cùng quy tắc). */
export function useLineRoute(line: Pick<DoseLineState, 'drugId' | 'routeCode'>): { code: string; name: string | null; options: ComboboxOption[] } {
  const drug = useDrugQuery(line.drugId).data;
  const items = useReferenceCatalogQuery('DRUG_ROUTE').data?.items ?? [];
  const drugRoute = items.some((i) => i.code === drug?.routeCode) ? drug!.routeCode! : '';
  const code = line.routeCode || drugRoute;
  const options = withLegacyValueOption(items.map((i) => ({ value: i.code, label: routeDisplayName(i) })), code);
  return { code, name: options.find((o) => o.value === code)?.label ?? null, options };
}
