import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CancelAppointmentRequest,
  CreateAppointmentRequest,
  EditAppointmentRequest,
  MarkNoShowRequest,
  RescheduleAppointmentRequest,
  RescheduleVaccineAppointmentRequest,
} from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { STALE_OPTIONS_MS, STALE_REFERENCE_MS } from '../../shared/api/stale-time';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import {
  cancelAppointment,
  createAppointment,
  editAppointment,
  getDoctorWorkShifts,
  revealAppointmentForCheckIn,
  getScheduleConfig,
  listAppointments,
  listDoctors,
  lookupAppointmentByPhone,
  markNoShow,
  rescheduleAppointment,
  listVaccineAppointmentDoses,
  previewVaccineAppointmentReschedule,
  rescheduleVaccineAppointment,
} from './appointment.api';

/** Chế độ lưới (S2-09) — một ngày/tenant chỉ vài chục lịch hẹn, không cần phân trang thật.
 * Trần 100 khớp đúng `listAppointmentsQuerySchema.limit.max(100)` (dùng chung mọi chế độ). */
const DAY_VIEW_LIMIT = 100;
const APPOINTMENT_LIST_LIMIT = 50;
/** Tự tải lại mỗi 30 giây (S5-07, chủ dự án yêu cầu trực tiếp) — để lễ tân thấy ngay lịch vừa bị
 * job nền tự động chuyển "Không đến" mà không phải tự F5. Chỉ áp cho 2 query hiển thị bảng/lưới
 * theo ngày, không áp cho các query một-lần khác trong file này (danh sách bác sĩ, tra cứu SĐT...). */
const AUTO_REFRESH_INTERVAL_MS = 30_000;

export function useAppointmentsByDateQuery(date: string) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'appointment', 'day', date),
    queryFn: () => listAppointments({ date, limit: DAY_VIEW_LIMIT }),
    refetchInterval: AUTO_REFRESH_INTERVAL_MS,
  });
}

/**
 * Chế độ danh sách (S2-09) — cursor + cuộn vô hạn, cùng mẫu `usePatientsQuery` (S2-02/S2-08).
 * Lọc theo `date` giống chế độ Lưới (cùng thanh điều hướng ngày phía trên, dùng chung cho cả hai
 * chế độ) — trước đây thiếu tham số này nên đổi ngày không ảnh hưởng gì tới danh sách, đã sửa.
 */
export function useAppointmentsListQuery(date: string, appointmentTypeCode?: string) {
  const { tenantId } = useAppConfig();
  return useInfiniteQuery({
    queryKey: queryKey(tenantId, 'appointment', 'list', date, appointmentTypeCode ?? 'all'),
    queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
      listAppointments({ date, appointmentTypeCode, cursor: pageParam, limit: APPOINTMENT_LIST_LIMIT }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    refetchInterval: AUTO_REFRESH_INTERVAL_MS,
  });
}

export function useDoctorsQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'appointment', 'doctors'),
    queryFn: () => listDoctors(),
    staleTime: STALE_OPTIONS_MS,
  });
}

/** `enabled=false` → không gọi API (caller biết chắc không cần, ví dụ nhắc đóng ca chỉ dành cho bác sĩ — tránh 403 vô ích ở vai trò không có `appointment.read`). */
export function useScheduleConfigQuery(options?: { enabled?: boolean }) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'appointment', 'schedule-config'),
    queryFn: () => getScheduleConfig(),
    staleTime: STALE_REFERENCE_MS,
    enabled: options?.enabled ?? true,
  });
}

/** "Đăng ký ca làm việc" Giai đoạn 2 — dải màu ca + gạch chéo ngoài ca theo cột bác sĩ ở lưới. */
export function useDoctorWorkShiftsQuery(date: string) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'appointment', 'doctor-work-shifts', date),
    queryFn: () => getDoctorWorkShifts(date),
  });
}

/**
 * Tra cứu theo SĐT lúc đặt lịch (docs/DECISIONS.md #032) — debounce 300ms qua `useDebouncedValue`
 * đã có (`shared/hooks`, dùng chung với PAT-02), chỉ gọi khi đủ độ dài hợp lệ (khớp
 * `phone: z.string().min(8).max(15)` ở packages/shared) để không gọi API với input dở dang.
 */
export function useAppointmentPhoneLookupQuery(phone: string) {
  const { tenantId } = useAppConfig();
  const debouncedPhone = useDebouncedValue(phone);
  const enabled = debouncedPhone.length >= 8 && debouncedPhone.length <= 15;
  return useQuery({
    queryKey: queryKey(tenantId, 'appointment', 'phone-lookup', debouncedPhone),
    queryFn: () => lookupAppointmentByPhone(debouncedPhone),
    enabled,
  });
}

/** Vô hiệu hoá mọi query lịch hẹn (ngày lẫn danh sách) sau ghi — đơn giản, đúng quy mô một ngày/tenant nhỏ. */
function useInvalidateAppointments() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'appointment') });
}

export function useCreateAppointmentMutation() {
  const invalidate = useInvalidateAppointments();
  return useMutation({
    mutationFn: (body: CreateAppointmentRequest) => createAppointment(body),
    onSuccess: () => void invalidate(),
  });
}

export function useCancelAppointmentMutation() {
  const invalidate = useInvalidateAppointments();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: CancelAppointmentRequest }) => cancelAppointment(id, body),
    onSuccess: () => void invalidate(),
  });
}

export function useRescheduleAppointmentMutation() {
  const invalidate = useInvalidateAppointments();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: RescheduleAppointmentRequest }) => rescheduleAppointment(id, body),
    onSuccess: () => void invalidate(),
  });
}

/** "Sửa lịch" trong ngày (khôi phục 2026-08-18) — tồn tại song song với `useRescheduleAppointmentMutation` ("Dời lịch"). */
export function useEditAppointmentMutation() {
  const invalidate = useInvalidateAppointments();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: EditAppointmentRequest }) => editAppointment(id, body),
    onSuccess: () => void invalidate(),
  });
}

/** Mở đủ thông tin lịch do người khác tạo để Tiếp nhận (#323) — không đổi dữ liệu nên không làm mới danh sách. */
export function useRevealAppointmentMutation() {
  return useMutation({ mutationFn: (id: string) => revealAppointmentForCheckIn(id) });
}

/** S5-07, APP-05 — đánh dấu "Không đến" thủ công. */
export function useMarkNoShowMutation() {
  const invalidate = useInvalidateAppointments();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: MarkNoShowRequest }) => markNoShow(id, body),
    onSuccess: () => void invalidate(),
  });
}

/** Mũi tiêm của lịch Tiêm chủng cả ngày (dải + panel + chi tiết lịch). Khoá nằm dưới `appointment` nên mọi thao tác lịch hẹn làm mới theo. */
export function useVaccineAppointmentDosesQuery(date: string, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'appointment', 'vaccine-doses', date),
    queryFn: () => listVaccineAppointmentDoses(date),
    enabled,
    refetchInterval: AUTO_REFRESH_INTERVAL_MS,
  });
}

export function useVaccineAppointmentReschedulePreviewQuery(appointmentId: string, plannedDate: string | null) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'appointment', 'vaccine-reschedule-preview', appointmentId, plannedDate ?? undefined),
    queryFn: () => previewVaccineAppointmentReschedule(appointmentId, plannedDate!),
    enabled: plannedDate !== null,
    staleTime: 0,
    retry: false,
  });
}

/** Dời lịch tiêm đổi luôn ngày mũi → làm mới lịch hẹn, gói tiêm (màn Bán gói) và tab Tiêm chủng ở hồ sơ. */
export function useRescheduleVaccineAppointmentMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ appointmentId, body }: { appointmentId: string; body: RescheduleVaccineAppointmentRequest }) => rescheduleVaccineAppointment(appointmentId, body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'appointment') }),
        queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine-pack') }),
        queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine-pack-patient') }),
      ]),
  });
}
