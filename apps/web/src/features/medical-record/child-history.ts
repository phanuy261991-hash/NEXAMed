import type { BirthHistory, PatientDetail, VaccinationBookRecord } from '@nexamed/shared';
import { ageInYears } from '../../shared/format/age';
import { birthHistoryRows, type BirthHistoryRow } from '../birth-history/birth-history-view';
import { useBirthHistoryQuery } from '../birth-history/birth-history.queries';
import { toVietnamDateString } from '../encounter/follow-up-date';
import { useModulePackEnabled } from '../module-pack/module-pack.queries';
import { useVaccinationBookQuery } from '../vaccination-record/vaccination-record.queries';

/** Khớp `PEDIATRIC_RECORD_MAX_AGE_YEARS` của `@nexamed/core` (bản in). */
const PEDIATRIC_RECORD_MAX_AGE_YEARS = 16;

export interface ChildHistory {
  birth: BirthHistoryRow[];
  vaccines: { vaccineName: string; doses: number }[];
  errorMessage: string | null;
  retry: () => void;
}

export function isPediatricVisit(dob: string, checkedInAt: string): boolean {
  const age = ageInYears(dob, new Date(checkedInAt));
  return age !== null && age < PEDIATRIC_RECORD_MAX_AGE_YEARS;
}

/** Nhãn ngắn của phiếu bệnh án; ghi chú trống thì bỏ (ô số trống vẫn hiện "—"). Cả bản không có gì thì trả rỗng. */
export function recordBirthRows(item: BirthHistory | null): BirthHistoryRow[] {
  if (!item) return [];
  const rows = birthHistoryRows(item);
  if (rows.every((r) => r.value === '—')) return [];
  return rows.filter((r) => !r.long || r.value !== '—').map((r) => ({ ...r, label: r.label.replace(' lúc sinh', '').replace(' 1 / 5 phút', ''), value: r.label.startsWith('Apgar') ? r.value.replace(' / ', '/') : r.value }));
}

/** Số mũi theo vắc-xin, tính tới HẾT ngày khám (giờ Việt Nam) như bản in; vắc-xin tiêm trước đứng trước. */
export function vaccineCountsUntil(records: Pick<VaccinationBookRecord, 'vaccineName' | 'administeredAt'>[], checkedInAt: string): ChildHistory['vaccines'] {
  const visitDate = toVietnamDateString(checkedInAt);
  const doses = new Map<string, number>();
  const past = records.filter((r) => toVietnamDateString(r.administeredAt) <= visitDate);
  for (const r of past.sort((a, b) => a.administeredAt.localeCompare(b.administeredAt))) doses.set(r.vaccineName, (doses.get(r.vaccineName) ?? 0) + 1);
  return [...doses].map(([vaccineName, count]) => ({ vaccineName, doses: count }));
}

/** Tiền sử sinh + mũi đã tiêm của bệnh nhi tại một lượt khám (docs/DECISIONS.md #348). Từ 16 tuổi thì không tải và không trả gì; gói Tiêm chủng tắt thì không có mũi tiêm. */
export function useChildHistory(patient: PatientDetail, checkedInAt: string): ChildHistory {
  const isChild = isPediatricVisit(patient.dob, checkedInAt);
  const vaccinationEnabled = useModulePackEnabled('vaccination').enabled;
  const birthQuery = useBirthHistoryQuery(isChild ? patient.id : undefined);
  const bookQuery = useVaccinationBookQuery(patient.id, isChild && vaccinationEnabled);
  if (!isChild) return { birth: [], vaccines: [], errorMessage: null, retry: () => undefined };
  const failed = [birthQuery.isError ? 'tiền sử sinh' : '', vaccinationEnabled && bookQuery.isError ? 'sổ tiêm chủng' : ''].filter(Boolean);
  return {
    birth: recordBirthRows(birthQuery.data?.item ?? null),
    vaccines: vaccinationEnabled ? vaccineCountsUntil(bookQuery.data?.records ?? [], checkedInAt) : [],
    errorMessage: failed.length > 0 ? `Không tải được ${failed.join(' và ')} của bệnh nhân.` : null,
    retry: () => {
      if (birthQuery.isError) void birthQuery.refetch();
      if (bookQuery.isError) void bookQuery.refetch();
    },
  };
}
