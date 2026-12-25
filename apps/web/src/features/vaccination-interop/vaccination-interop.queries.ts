import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ListVaccinationSubmissionsQuery, SaveImmunizationProfileRequest, SaveVaccinationInteropAccountRequest, UpdateVaccinationInteropSettingsRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useModulePackEnabled } from '../module-pack/module-pack.queries';
import {
  getImmunizationProfile,
  getVaccinationInteropSettings,
  getVaccinationInteropStatus,
  listVaccinationInteropAccounts,
  listVaccinationSubmissions,
  saveImmunizationProfile,
  saveVaccinationInteropAccount,
  sendVaccinationSubmission,
  testVaccinationInteropAccount,
  updateVaccinationInteropSettings,
} from './vaccination-interop.api';

const KEY = 'vaccination-interop';

export function useVaccinationInteropStatusQuery(enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, KEY, 'status'), queryFn: getVaccinationInteropStatus, enabled });
}

/** Gói Tiêm chủng bật VÀ công tắc "Có liên thông" bật. Chưa tải xong coi như tắt (không nháy hiện rồi mất). */
export function useVaccinationInteropEnabled(): boolean {
  const pack = useModulePackEnabled('vaccination').enabled;
  return useVaccinationInteropStatusQuery(pack).data?.enabled === true && pack;
}

export function useVaccinationInteropSettingsQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, KEY, 'settings'), queryFn: getVaccinationInteropSettings });
}

export function useVaccinationInteropAccountsQuery(enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, KEY, 'accounts'), queryFn: listVaccinationInteropAccounts, enabled });
}

/** Mọi thao tác cấu hình đều đổi trạng thái kết nối của tài khoản lẫn việc bật gửi được hay chưa nên làm mới cả nhóm. */
function useInvalidateInterop() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, KEY) });
}

export function useUpdateVaccinationInteropSettingsMutation() {
  const invalidate = useInvalidateInterop();
  return useMutation({ mutationFn: (body: UpdateVaccinationInteropSettingsRequest) => updateVaccinationInteropSettings(body), onSuccess: () => void invalidate() });
}

export function useSaveVaccinationInteropAccountMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInterop();
  return useMutation({
    mutationFn: ({ branchId, body }: { branchId: string; body: SaveVaccinationInteropAccountRequest }) => saveVaccinationInteropAccount(branchId, body),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey(tenantId, KEY, 'accounts'), data);
      void invalidate();
    },
  });
}

export function useTestVaccinationInteropAccountMutation() {
  const invalidate = useInvalidateInterop();
  return useMutation({ mutationFn: (branchId: string) => testVaccinationInteropAccount(branchId), onSettled: () => void invalidate() });
}

export function useVaccinationSubmissionsQuery(query: ListVaccinationSubmissionsQuery, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, KEY, 'submissions', JSON.stringify(query)),
    queryFn: () => listVaccinationSubmissions(query),
    enabled,
    placeholderData: keepPreviousData,
    // Bộ gửi nền đổi trạng thái mỗi phút.
    refetchInterval: 30_000,
  });
}

export function useSendVaccinationSubmissionMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: (id: string) => sendVaccinationSubmission(id), onSettled: () => void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, KEY, 'submissions') }) });
}

export function useImmunizationProfileQuery(patientId: string, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'patient', 'immunization-profile', patientId), queryFn: () => getImmunizationProfile(patientId), enabled });
}

export function useSaveImmunizationProfileMutation(patientId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SaveImmunizationProfileRequest) => saveImmunizationProfile(patientId, body),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey(tenantId, 'patient', 'immunization-profile', patientId), data);
      // Số định danh, dân tộc, quốc tịch nằm ở hồ sơ bệnh nhân; số mục thiếu hiện ở hàng gửi và hộp Ghi mũi tiêm.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'patient') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, KEY, 'submissions') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccination-administer') });
    },
  });
}
