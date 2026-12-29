import { useQuery } from '@tanstack/react-query';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useHasPermission } from '../auth/usePermission';
import { listPregnancyUltrasounds } from './ultrasound.api';

/** Kết quả vừa duyệt ở phòng siêu âm phải tự hiện ở màn khám đang mở. */
const RESULTS_REFRESH_MS = 30_000;

/** Khoá nằm dưới 'care-episode' của bệnh nhân nên đổi ngày dự sinh thì tự tính lại tuổi thai. */
export function usePregnancyUltrasoundsQuery(patientId: string, careEpisodeId: string | null, { live = false } = {}) {
  const { tenantId } = useAppConfig();
  const canRead = useHasPermission('imaging_result', 'read');
  return useQuery({
    queryKey: queryKey(tenantId, 'care-episode', patientId, 'ultrasounds', careEpisodeId ?? ''),
    queryFn: () => listPregnancyUltrasounds(patientId, careEpisodeId!),
    enabled: canRead && careEpisodeId !== null,
    refetchInterval: live ? RESULTS_REFRESH_MS : false,
  });
}
