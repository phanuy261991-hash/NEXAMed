import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CancelVaccinePackChangeRequest,
  CancelVaccinePackRequest,
  ChangeVaccinePackProductRequest,
  CreateVaccinePackRequest,
  ListVaccinePacksQuery,
  RescheduleVaccinePackDoseRequest,
  UpdateVaccinePackRequest,
} from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useAuthStore } from '../auth/auth.store';
import {
  cancelVaccinePack,
  cancelVaccinePackChange,
  changeVaccinePackProduct,
  createVaccinePack,
  getVaccinePackOtherDoses,
  getVaccinePackSaleCatalog,
  listPatientVaccinePacks,
  listVaccinePacks,
  previewRescheduleVaccinePackDose,
  previewVaccinePackChange,
  rescheduleVaccinePackDose,
  updateVaccinePack,
} from './vaccine-pack-sale.api';

/** Khoá theo chi nhánh đang làm việc — đổi chi nhánh thì danh sách tải lại, không lẫn gói của chi nhánh trước. */
function usePackKey() {
  const { tenantId } = useAppConfig();
  const branchId = useAuthStore((s) => s.user?.currentBranchId ?? undefined);
  return (...parts: (string | undefined)[]) => queryKey(tenantId, 'vaccine-pack', branchId, ...parts);
}

/** Gói mẫu + vắc-xin + giá sản phẩm hôm nay; lấy bản mới khi mở/focus (giá, gói mẫu có thể vừa đổi). */
export function useVaccinePackSaleCatalogQuery() {
  const key = usePackKey();
  return useQuery({ queryKey: key('catalog'), queryFn: getVaccinePackSaleCatalog, staleTime: 0 });
}

export function useVaccinePackOtherDosesQuery(patientId: string | null, excludePackId?: string) {
  const key = usePackKey();
  return useQuery({
    queryKey: key('other-doses', patientId ?? undefined, excludePackId),
    queryFn: () => getVaccinePackOtherDoses(patientId!, excludePackId),
    enabled: patientId !== null,
  });
}

export function useVaccinePackListQuery(query: ListVaccinePacksQuery) {
  const key = usePackKey();
  return useQuery({ queryKey: key('list', query.tab, query.q ?? ''), queryFn: () => listVaccinePacks(query), staleTime: 0, placeholderData: (prev) => prev });
}

function useInvalidatePacks() {
  const { tenantId } = useAppConfig();
  const key = usePackKey();
  const queryClient = useQueryClient();
  // Gói chờ thu cũng là hoá đơn chờ thu ở Thu ngân → làm mới cả danh sách hoá đơn đang mở; gói cũng hiện ở hồ sơ bệnh nhân (khoá không theo chi nhánh).
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: key() }),
      queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'invoice') }),
      queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine-pack-patient') }),
    ]);
}

export function useCreateVaccinePackMutation() {
  const invalidate = useInvalidatePacks();
  return useMutation({ mutationFn: (body: CreateVaccinePackRequest) => createVaccinePack(body), onSuccess: invalidate });
}

export function useUpdateVaccinePackMutation() {
  const invalidate = useInvalidatePacks();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: UpdateVaccinePackRequest }) => updateVaccinePack(id, body), onSuccess: invalidate });
}

export function useCancelVaccinePackMutation() {
  const invalidate = useInvalidatePacks();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: CancelVaccinePackRequest }) => cancelVaccinePack(id, body), onSuccess: invalidate });
}

/** Gói của MỘT bệnh nhân ở mọi chi nhánh (tab "Tiêm chủng" của hồ sơ) — khoá không theo chi nhánh đang làm việc vì danh sách không đổi theo chi nhánh. */
export function usePatientVaccinePacksQuery(patientId: string, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccine-pack-patient', patientId), queryFn: () => listPatientVaccinePacks(patientId), staleTime: 0, enabled });
}

/** Xem trước "Đổi ngày": lý do chặn hoặc các mũi sẽ đổi (mũi đang đổi + mũi sau bị lùi). `plannedDate = null` = chưa nhập đủ ngày. */
export function useRescheduleVaccinePackPreviewQuery(packId: string, itemId: string, plannedDate: string | null) {
  const key = usePackKey();
  return useQuery({
    queryKey: key('reschedule-preview', packId, itemId, plannedDate ?? undefined),
    queryFn: () => previewRescheduleVaccinePackDose(packId, itemId, plannedDate!),
    enabled: plannedDate !== null,
    staleTime: 0,
    retry: false,
  });
}

export function useRescheduleVaccinePackDoseMutation() {
  const invalidate = useInvalidatePacks();
  return useMutation({
    mutationFn: ({ packId, itemId, body }: { packId: string; itemId: string; body: RescheduleVaccinePackDoseRequest }) => rescheduleVaccinePackDose(packId, itemId, body),
    onSuccess: invalidate,
  });
}

/** Xem trước "Đổi sản phẩm"; `toDrugId = null` = chưa chọn sản phẩm mới (chỉ lấy danh sách chọn được + lý do chặn). */
export function useVaccinePackChangePreviewQuery(packId: string, itemId: string, toDrugId: string | null, includeLater: boolean) {
  const key = usePackKey();
  return useQuery({
    queryKey: key('change-preview', packId, itemId, toDrugId ?? undefined, includeLater ? 'later' : 'single'),
    queryFn: () => previewVaccinePackChange(packId, itemId, toDrugId, includeLater),
    staleTime: 0,
    retry: false,
    placeholderData: (prev) => prev,
  });
}

export function useChangeVaccinePackProductMutation() {
  const invalidate = useInvalidatePacks();
  return useMutation({
    mutationFn: ({ packId, itemId, body }: { packId: string; itemId: string; body: ChangeVaccinePackProductRequest }) => changeVaccinePackProduct(packId, itemId, body),
    onSuccess: invalidate,
  });
}

export function useCancelVaccinePackChangeMutation() {
  const invalidate = useInvalidatePacks();
  return useMutation({
    mutationFn: ({ packId, itemId, body }: { packId: string; itemId: string; body: CancelVaccinePackChangeRequest }) => cancelVaccinePackChange(packId, itemId, body),
    onSuccess: invalidate,
  });
}
