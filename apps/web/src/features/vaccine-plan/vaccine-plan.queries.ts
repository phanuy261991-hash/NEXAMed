import { useCallback, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateVaccineEstimateRequest, CreateVaccinePlanOrdersRequest, UpdateVaccineEstimateRequest, VaccineAvailability } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import {
  createVaccineEstimate,
  createVaccinePlanOrders,
  exportVaccineEstimate,
  exportVaccinePlan,
  getOrderAvailability,
  getPackSaleAvailability,
  getVaccineEstimate,
  getVaccinePlan,
  getVaccinePlanDetail,
  listVaccineEstimates,
  updateVaccineEstimate,
  type EstimateListParams,
  type PlanQueryParams,
} from './vaccine-plan.api';

const planKey = (p: PlanQueryParams | null): string => JSON.stringify(p);

/** `params = null` khi kỳ hoặc dự phòng đang nhập sai. Số tải lại khi vào trang, đổi điều kiện hoặc bấm "Làm mới". */
export function useVaccinePlanQuery(params: PlanQueryParams | null) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccine-plan', 'need', planKey(params)), queryFn: () => getVaccinePlan(params!), enabled: params !== null, refetchOnWindowFocus: false, placeholderData: keepPreviousData });
}

export function useVaccinePlanDetailQuery(drugId: string, params: PlanQueryParams) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccine-plan', 'detail', drugId, planKey(params)), queryFn: () => getVaccinePlanDetail(drugId, params) });
}

export function useVaccineEstimatesQuery(params: EstimateListParams) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccine-plan', 'estimates', params.branchId, params.status), queryFn: () => listVaccineEstimates(params) });
}

export function useVaccineEstimateQuery(id: string) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccine-plan', 'estimate', id), queryFn: () => getVaccineEstimate(id), refetchOnWindowFocus: false });
}

export function useExportVaccinePlanMutation() {
  return useMutation({ mutationFn: (v: { params: PlanQueryParams; from: string; to: string }) => exportVaccinePlan(v.params, v.from, v.to) });
}
export function useExportVaccineEstimateMutation() {
  return useMutation({ mutationFn: exportVaccineEstimate });
}

export function useCreateVaccineEstimateMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateVaccineEstimateRequest) => createVaccineEstimate(body),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKey(tenantId, 'vaccine-plan', 'estimate', saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine-plan', 'estimates') });
    },
  });
}

export function useUpdateVaccineEstimateMutation(id: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateVaccineEstimateRequest) => updateVaccineEstimate(id, body),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKey(tenantId, 'vaccine-plan', 'estimate', id), saved);
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine-plan', 'estimates') });
    },
  });
}

/** Tạo đơn xong thì số "đang đặt", tình trạng bảng dự toán và danh sách Đơn đặt hàng NCC đều đổi. */
export function useCreateVaccinePlanOrdersMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateVaccinePlanOrdersRequest) => createVaccinePlanOrders(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine-plan') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'purchase-order') });
    },
  });
}

/** Số còn bán được cho các sản phẩm trong gói đang tư vấn. */
export function usePackSaleAvailabilityQuery(drugIds: readonly string[]) {
  const { tenantId } = useAppConfig();
  const ids = [...new Set(drugIds)].sort();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccine-plan', 'pack-sale', ids.join(',')), queryFn: () => getPackSaleAvailability(ids), enabled: ids.length > 0, placeholderData: keepPreviousData });
}

/** Kiểm tồn ngay lúc bấm ký chỉ định tiêm lẻ. Không kiểm được (mất mạng, lỗi máy chủ) thì trả `null`: cảnh báo này không được cản việc ký. */
export function useCheckOrderAvailability(): { check: (drugIds: readonly string[]) => Promise<VaccineAvailability | null>; checking: boolean } {
  const [checking, setChecking] = useState(false);
  const check = useCallback(async (drugIds: readonly string[]) => {
    const ids = [...new Set(drugIds)];
    if (ids.length === 0) return null;
    setChecking(true);
    return getOrderAvailability(ids)
      .catch(() => null)
      .finally(() => setChecking(false));
  }, []);
  return { check, checking };
}
