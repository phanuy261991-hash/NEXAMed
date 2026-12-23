import { useMemo } from 'react';
import { Combobox } from '../../../shared/ui/Combobox';
import { FilterField, type FilterChip } from '../../../shared/ui/FilterPopover';
import { StatusBadge } from '../../../shared/ui/StatusBadge';
import type { BadgeSpec } from './vaccination-report-model';
import { useVaccinationReportVaccinesQuery } from './vaccination-report.queries';

export function BadgeCell({ badge }: { badge: BadgeSpec }) {
  return <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>;
}

/** Bộ lọc "Vắc-xin" giữ chung giữa các tab: ô chọn, chip đang lọc và dòng ghi trên bản in. */
export interface VaccineFilterState {
  id: string;
  name: string;
  setId: (id: string) => void;
  options: Array<{ value: string; label: string }>;
}

export function useVaccineFilter(id: string, setId: (id: string) => void): VaccineFilterState {
  const vaccines = useVaccinationReportVaccinesQuery();
  const options = useMemo(() => [{ value: '', label: 'Tất cả' }, ...(vaccines.data?.items ?? []).map((v) => ({ value: v.id, label: v.name }))], [vaccines.data]);
  const name = id ? (options.find((o) => o.value === id)?.label ?? '…') : '';
  return { id, name, setId, options };
}

export function VaccineFilterField({ filter }: { filter: VaccineFilterState }) {
  return (
    <FilterField label="Vắc-xin" htmlFor="vaccination-report-vaccine">
      <Combobox id="vaccination-report-vaccine" value={filter.id} options={filter.options} onChange={filter.setId} placeholder="Tất cả" floating />
    </FilterField>
  );
}

export function vaccineChips(filter: VaccineFilterState): FilterChip[] {
  return filter.id ? [{ key: 'vaccine', label: 'Vắc-xin', value: filter.name, onRemove: () => filter.setId('') }] : [];
}
