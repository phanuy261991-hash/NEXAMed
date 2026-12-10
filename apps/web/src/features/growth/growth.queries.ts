import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import type { GetGrowthReferenceCurveQuery, PreviewGrowthRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { getGrowthReferenceCurve, getPatientGrowth, previewPatientGrowth } from './growth.api';

/** Khoá gốc của mọi truy vấn tăng trưởng của một bệnh nhân — `invalidateQueries` theo khoá này sau khi sinh hiệu đổi. */
export function growthPatientKey(tenantId: string, patientId: string) {
  return queryKey(tenantId, 'growth', 'patient', patientId);
}

/** Số đo + Z-score của bệnh nhân. `useCorrectedAge = false` xem theo tuổi thực (chỉ khác với bé sinh non còn trong 24 tháng). */
export function usePatientGrowthQuery(patientId: string, useCorrectedAge: boolean, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: [...growthPatientKey(tenantId, patientId), useCorrectedAge ? 'corrected' : 'chronological'],
    queryFn: () => getPatientGrowth(patientId, useCorrectedAge),
    enabled,
  });
}

/** Truy vấn đường −3…+3 SD của WHO: dữ liệu công bố nên không bao giờ cũ. Tách ra để bản in chờ nhiều đường cùng lúc bằng `useQueries`. */
export function growthReferenceCurveOptions(tenantId: string, query: GetGrowthReferenceCurveQuery | null) {
  return {
    queryKey: queryKey(tenantId, 'growth', 'reference', query ? JSON.stringify(query) : 'none'),
    queryFn: () => getGrowthReferenceCurve(query!),
    enabled: query !== null,
    staleTime: Infinity,
  };
}

export function useGrowthReferenceCurveQuery(query: GetGrowthReferenceCurveQuery | null) {
  const { tenantId } = useAppConfig();
  return useQuery(growthReferenceCurveOptions(tenantId, query));
}

/** Z-score tạm cho số đo đang nhập ở hộp sinh hiệu (đã debounce ở nơi gọi). `body = null` thì không gọi. */
export function useGrowthPreviewQuery(patientId: string, body: PreviewGrowthRequest | null) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'growth', 'preview', patientId, body ? JSON.stringify(body) : 'none'),
    queryFn: () => previewPatientGrowth(patientId, body!),
    enabled: body !== null,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });
}

/** Số đo đang nhập ở hộp sinh hiệu (đơn vị lưu: gam, mm). Chưa nhập gì thì `null`. */
export interface GrowthPreviewInput {
  weightGram?: number;
  heightMm?: number;
  headCircumferenceMm?: number;
}

/** Tính thử Z theo số đang gõ: đợi 400 ms sau lần gõ cuối rồi mới hỏi máy chủ; `enabled = false` (khác Nhi, quá 19 tuổi) thì không gọi. */
export function useGrowthPreview(patientId: string, input: GrowthPreviewInput, enabled: boolean) {
  const key = JSON.stringify(input);
  const settled = useDebouncedValue(key, 400);
  const parsed = JSON.parse(settled) as GrowthPreviewInput;
  const hasMeasure = parsed.weightGram !== undefined || parsed.heightMm !== undefined || parsed.headCircumferenceMm !== undefined;
  return useGrowthPreviewQuery(patientId, enabled && hasMeasure ? { ...parsed, useCorrectedAge: true } : null);
}

/** Báo cho mọi truy vấn tăng trưởng của bệnh nhân tải lại — gọi sau khi sinh hiệu được lưu. */
export function useInvalidatePatientGrowth(patientId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: growthPatientKey(tenantId, patientId) });
}
