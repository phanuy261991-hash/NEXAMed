import { useQuery } from '@tanstack/react-query';
import type { ClinicModulesResponse, ModulePackId } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { getApiClient, unwrap } from '../../shared/api/client';
import { queryKey } from '../../shared/api/query-keys';
import { STALE_REFERENCE_MS } from '../../shared/api/stale-time';

/** Tự-phục vụ, mọi nhân viên đã đăng nhập đọc được (docs/DECISIONS.md #341). */
export async function getClinicModules(): Promise<ClinicModulesResponse> {
  return unwrap(await getApiClient().GET('/api/v1/clinic/modules')) as ClinicModulesResponse;
}

export function useClinicModulesQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'clinic', 'modules'), queryFn: getClinicModules, staleTime: STALE_REFERENCE_MS });
}

/**
 * Gói chức năng bổ sung đã bật cho công ty chưa — dùng để ẨN menu/tab/nút khi gói tắt ("gói tắt thì không hiển thị gì", #341).
 * Đang tải hoặc tải lỗi thì coi là CHƯA bật (không nháy hiện rồi mất); màn nào cần phân biệt "đang tải" với "tắt" dùng `isPending`/`isError` trả kèm.
 */
export function useModulePackEnabled(packId: ModulePackId): { enabled: boolean; isPending: boolean; isError: boolean; error: unknown; refetch: () => void } {
  const query = useClinicModulesQuery();
  return { enabled: query.data?.enabled.includes(packId) ?? false, isPending: query.isPending, isError: query.isError, error: query.error, refetch: () => void query.refetch() };
}
