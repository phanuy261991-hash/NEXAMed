import { useQuery } from '@tanstack/react-query';
import type { ClinicModulesResponse, ModulePackId, TechnicalServiceKind } from '@nexamed/shared';
import { useCallback } from 'react';
import { useAppConfig } from '../../app/AppConfigProvider';
import { getApiClient, unwrap } from '../../shared/api/client';
import { queryKey } from '../../shared/api/query-keys';
import { STALE_REFERENCE_MS } from '../../shared/api/stale-time';
import { useLabPartnerEnabledQuery } from '../clinic/clinic.queries';
import { SERVICE_KIND_PACK } from './module-pack-choices';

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

/** Loại dịch vụ này có làm tại phòng khám được không, theo gói đang bật (#378). Dịch vụ thuộc gói chưa bật vẫn chỉ định ra ngoài được.
 * Chưa tải xong hoặc tải lỗi thì coi là CÓ: đoán "không" sẽ lặng lẽ xếp dịch vụ tại chỗ ra ngoài; máy chủ vẫn là nơi chặn thật. */
export function useServiceKindEnabled(): (kind: TechnicalServiceKind) => boolean {
  const enabled = useClinicModulesQuery().data?.enabled;
  return useCallback(
    (kind) => {
      const pack = SERVICE_KIND_PACK[kind];
      return pack === null || enabled === undefined || enabled.includes(pack);
    },
    [enabled],
  );
}

/** Gửi mẫu đối tác dùng được khi có gói Xét nghiệm và phòng khám bật "Dùng đối tác xét nghiệm". Công nợ cũ với đối tác không theo hook này. */
export function useLabPartnerActive(): boolean {
  const labEnabled = useModulePackEnabled('lab').enabled;
  return useLabPartnerEnabledQuery().data?.enabled === true && labEnabled;
}
