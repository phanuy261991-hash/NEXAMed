import { useState, type ReactNode } from 'react';
import type { ReportAgeGroup } from '@nexamed/shared';
import { Combobox } from '../../shared/ui/Combobox';
import { FilterField, type FilterChip } from '../../shared/ui/FilterPopover';
import { useBranchCapabilities } from '../branch/specialty-capabilities';
import { REPORT_AGE_GROUP_LABEL, REPORT_AGE_GROUP_OPTIONS } from './report-age-group';

/** Bộ lọc "Nhóm tuổi" dùng chung cho Mùa bệnh và Tỷ lệ quay lại (#352): chi nhánh Nhi mở sẵn "Dưới 16 tuổi", nơi khác "Mọi tuổi". */
export function useAgeGroupFilter(): { ageGroup: ReportAgeGroup; control: ReactNode; chips: FilterChip[]; reset: () => void } {
  const initial: ReportAgeGroup = useBranchCapabilities().childReports ? 'UNDER_16Y' : 'ALL';
  const [ageGroup, setAgeGroup] = useState<ReportAgeGroup>(initial);
  return {
    ageGroup,
    control: (
      <FilterField label="Nhóm tuổi" htmlFor="report-age-group">
        <Combobox id="report-age-group" value={ageGroup} options={REPORT_AGE_GROUP_OPTIONS} onChange={(v) => setAgeGroup((v || 'ALL') as ReportAgeGroup)} placeholder="Mọi tuổi" floating />
      </FilterField>
    ),
    chips: ageGroup === 'ALL' ? [] : [{ key: 'ageGroup', label: 'Nhóm tuổi', value: REPORT_AGE_GROUP_LABEL[ageGroup], onRemove: () => setAgeGroup('ALL') }],
    reset: () => setAgeGroup(initial),
  };
}
