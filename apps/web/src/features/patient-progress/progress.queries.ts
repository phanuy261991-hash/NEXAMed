import { useMutation, useQueries, useQuery } from '@tanstack/react-query';
import type { PatientIndicatorTrendResponse } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { STALE_OPTIONS_MS } from '../../shared/api/stale-time';
import { getIndicatorTrendFor, getPatientVitalTrend, recordPatientProgressPrint } from './progress.api';

/** Sinh hiệu theo thời gian của bệnh nhân; chỉ tải khi hộp "Diễn biến" mở tab Sinh hiệu (`enabled`). */
export function usePatientVitalTrendQuery(patientId: string, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'patient-progress', 'vitals', patientId), queryFn: () => getPatientVitalTrend(patientId), enabled, staleTime: STALE_OPTIONS_MS });
}

/**
 * Diễn biến của NHIỀU chỉ số xét nghiệm một lượt (các chỉ số đã tích để in). Cùng khoá cache với `usePatientIndicatorTrendQuery` của tab Kết quả cận lâm sàng nên chỉ số đang xem không tải lại.
 * Trả theo đúng thứ tự `keys`; mỗi phần tử có `data`/`isPending`/`isError` riêng.
 */
export function usePatientIndicatorTrendsQueries(patientId: string, keys: ReadonlyArray<{ code: string; unit: string | null }>) {
  const { tenantId } = useAppConfig();
  return useQueries({
    queries: keys.map((k) => ({
      queryKey: queryKey(tenantId, 'patient-paraclinical', 'trend', patientId, k.code, k.unit ?? ''),
      queryFn: (): Promise<PatientIndicatorTrendResponse> => getIndicatorTrendFor(patientId, { code: k.code, unit: k.unit ?? undefined }),
    })),
  });
}

/** Ghi nhật ký "In biểu đồ diễn biến" khi người dùng bấm In (không chặn việc in). */
export function useRecordProgressPrintMutation(patientId: string) {
  return useMutation({ mutationFn: (body: { kind: 'LAB' | 'VITALS' | 'GROWTH'; count: number }) => recordPatientProgressPrint(patientId, body) });
}
