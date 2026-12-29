import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AmendClinicalNoteRequest,
  AmendDiagnosesRequest,
  AmendPrescriptionRequest,
  CompleteConsultationRequest,
  RecordVitalSignRequest,
  SaveClinicalNoteRequest,
  SaveDiagnosesRequest,
  SavePrescriptionItemsRequest,
  SavePregnancyStatusRequest,
  SavePrescriptionRequiredInfoRequest,
  SaveNarcoticCommitmentRequest,
  AcknowledgePrescriptionWarningRequest,
  SignPrescriptionRequest,
} from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import {
  amendClinicalNote,
  amendDiagnoses,
  amendPrescription,
  completeConsultation,
  getConsultationDetail,
  getDiagnosisSuggestions,
  listPatientEncounterHistory,
  getPreviousPrescription,
  printPrescription,
  recordVitalSigns,
  saveClinicalNote,
  saveDiagnoses,
  savePregnancyStatus,
  savePrescriptionItems,
  savePrescriptionRequiredInfo,
  getNarcoticCommitment,
  saveNarcoticCommitment,
  acknowledgePrescriptionWarning,
  signPrescription,
  getPrescriptionPrintInfo,
} from './encounter.api';

/** Thông tin in thêm của đơn thuốc — chỉ nạp khi `enabled` (đơn đã ký); lỗi/không có quyền thì bản in tự ẩn các ô phụ thuộc dữ liệu. */
export function usePrescriptionPrintInfoQuery(id: string, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'encounter', 'prescription-print-info', id),
    queryFn: () => getPrescriptionPrintInfo(id),
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}

export function useConsultationDetailQuery(id: string) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'encounter', 'consultation', id),
    queryFn: () => getConsultationDetail(id),
  });
}

/**
 * "Gợi ý mã ICD-10 từ ô Chẩn đoán" — `text` là nội dung ô "Chẩn đoán" ĐÃ debounce (caller lo), `enabled`
 * = công tắc cấu hình bật + còn sửa được nháp + ô không trống. `keepPreviousData` để khối gợi ý không
 * nhấp nháy về skeleton mỗi lần gõ thêm chữ. `gcTime` ngắn — mỗi biến thể chữ gõ là 1 khoá cache riêng,
 * không cần giữ lâu.
 */
export function useDiagnosisSuggestionsQuery(id: string, text: string, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'encounter', 'diagnosis-suggestions', id, text),
    queryFn: () => getDiagnosisSuggestions(id, text),
    enabled,
    placeholderData: keepPreviousData,
    gcTime: 30_000,
    staleTime: 30_000,
  });
}

export function useInvalidateConsultation(id: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'encounter', 'consultation', id) });
}

/**
 * `networkMode: 'always'` (ENC-06) — mặc định TanStack Query v5 (`'online'`) sẽ TẠM DỪNG mutation
 * (không gọi `mutationFn`, không throw, không resolve) khi `navigator.onLine === false`, tự chạy
 * lại khi có mạng — bug thật phát hiện lúc test Playwright: `mutateAsync()` treo VÔ THỜI HẠN lúc
 * offline thay vì reject nhanh (fetch thật chỉ mất ~30ms để fail khi mất mạng, đã xác nhận bằng
 * script riêng), khiến `catch` trong `EncounterConsultationPage.tsx` không bao giờ chạy tới — mất
 * hẳn banner "Mất mạng" hiển thị TRỰC TIẾP lúc còn mở trang (chỉ còn cứu được nhờ `beforeunload`
 * lúc đóng tab, không phải cơ chế chính). Bắt buộc GỌI THẬT ngay cả khi offline để `catch` bắt được
 * lỗi mạng thật và lưu nháp ngay lập tức — đúng tinh thần ENC-06. */
export function useSaveDiagnosesMutation(id: string) {
  const invalidate = useInvalidateConsultation(id);
  return useMutation({
    mutationFn: (body: SaveDiagnosesRequest) => saveDiagnoses(id, body),
    onSuccess: () => void invalidate(),
    networkMode: 'always',
  });
}

/** "Đính chính chẩn đoán" (Sprint 5, S5-02/03) — chỉ khi đã ký. */
export function useAmendDiagnosesMutation(id: string) {
  const invalidate = useInvalidateConsultation(id);
  return useMutation({
    mutationFn: (body: AmendDiagnosesRequest) => amendDiagnoses(id, body),
    onSuccess: () => void invalidate(),
  });
}

/** Bổ sung/đo lại sinh hiệu ngay trong màn khám (REC-02/03) — dùng khi lễ tân chưa nhập lúc tiếp nhận hoặc cần cập nhật lần đo mới. */
export function useRecordVitalSignsMutation(id: string) {
  const invalidate = useInvalidateConsultation(id);
  return useMutation({
    mutationFn: (body: RecordVitalSignRequest) => recordVitalSigns(id, body),
    onSuccess: () => void invalidate(),
  });
}

/** `networkMode: 'always'` — xem docstring `useSaveDiagnosesMutation` ở trên (cùng lý do, cùng
 * tính năng ENC-06, endpoint này là nơi autosave chính chạy mỗi 4 giây). */
export function useSaveClinicalNoteMutation(id: string) {
  const invalidate = useInvalidateConsultation(id);
  return useMutation({
    mutationFn: (body: SaveClinicalNoteRequest) => saveClinicalNote(id, body),
    onSuccess: () => void invalidate(),
    networkMode: 'always',
  });
}

/** "Đính chính ghi chú khám" (Sprint 5, S5-02/03) — chỉ sửa đúng section đổi nội dung. */
export function useAmendClinicalNoteMutation(id: string) {
  const invalidate = useInvalidateConsultation(id);
  return useMutation({
    mutationFn: (body: AmendClinicalNoteRequest) => amendClinicalNote(id, body),
    onSuccess: () => void invalidate(),
  });
}

/** Kê đơn (Sprint 4, S4-01/02) — thay TOÀN BỘ dòng thuốc của đơn nháp hiện tại. */
export function useSavePrescriptionItemsMutation(id: string) {
  const invalidate = useInvalidateConsultation(id);
  return useMutation({
    mutationFn: (body: SavePrescriptionItemsRequest) => savePrescriptionItems(id, body),
    onSuccess: () => void invalidate(),
  });
}

/** Bổ sung thông tin để ký đơn (TT 26/2025). Địa chỉ nằm ở hồ sơ, cân nặng ở sinh hiệu nên làm mới cả dữ liệu bệnh nhân. Chờ nạp lại xong mới coi là lưu xong để nút Ký dùng đúng phiên bản đơn. */
export function useSavePrescriptionRequiredInfoMutation(id: string) {
  const invalidate = useInvalidateConsultation(id);
  const queryClient = useQueryClient();
  const { tenantId } = useAppConfig();
  return useMutation({
    mutationFn: (body: SavePrescriptionRequiredInfoRequest) => savePrescriptionRequiredInfo(id, body),
    onSuccess: async (_, body) => {
      if (body.address !== undefined || body.weightGram !== undefined) void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'patient') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'encounter', 'prescription-print-info', id) });
      await invalidate();
    },
  });
}

/** Cam kết của đơn “N”, có đủ số giấy tờ nên không giữ trong bộ nhớ đệm. Không tự nạp lại khi quay về cửa sổ (in xong là vậy) để ô đang nhập không bị đặt lại. */
export function useNarcoticCommitmentQuery(id: string) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'encounter', 'narcotic-commitment', id),
    queryFn: () => getNarcoticCommitment(id),
    gcTime: 0,
    staleTime: Infinity,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });
}

/** Chờ nạp lại đơn xong mới coi là lưu xong để khung "Chưa ký được" khớp. */
export function useSaveNarcoticCommitmentMutation(id: string) {
  const invalidate = useInvalidateConsultation(id);
  return useMutation({
    mutationFn: (body: SaveNarcoticCommitmentRequest) => saveNarcoticCommitment(id, body),
    onSuccess: () => invalidate(),
  });
}

/** "Bỏ qua cảnh báo này cho đơn hiện tại" (#228) — chỉ trùng hoạt chất, chỉ đơn nháp; `acknowledged=false` = bật lại. */
export function useAcknowledgePrescriptionWarningMutation(id: string) {
  const invalidate = useInvalidateConsultation(id);
  return useMutation({
    mutationFn: (body: AcknowledgePrescriptionWarningRequest) => acknowledgePrescriptionWarning(id, body),
    onSuccess: () => void invalidate(),
  });
}

export function useSavePregnancyStatusMutation(id: string) {
  const invalidate = useInvalidateConsultation(id);
  return useMutation({ mutationFn: (body: SavePregnancyStatusRequest) => savePregnancyStatus(id, body), onSuccess: () => invalidate() });
}

/** Ký đơn thuốc — sau khi ký đơn bất biến (trigger C8), sửa = "Sửa đơn" (amend). */
export function useSignPrescriptionMutation(id: string) {
  const invalidate = useInvalidateConsultation(id);
  return useMutation({
    mutationFn: (body: SignPrescriptionRequest) => signPrescription(id, body),
    onSuccess: () => void invalidate(),
  });
}

/** In đơn (PRE-04) — ghi nhận `printedAt`, idempotent. */
export function usePrintPrescriptionMutation(id: string) {
  const invalidate = useInvalidateConsultation(id);
  return useMutation({
    mutationFn: () => printPrescription(id),
    onSuccess: () => void invalidate(),
  });
}

/** "Sửa đơn" — đính chính đơn đã ký. */
export function useAmendPrescriptionMutation(id: string) {
  const queryClient = useQueryClient();
  const { tenantId } = useAppConfig();
  const invalidate = useInvalidateConsultation(id);
  return useMutation({
    mutationFn: (body: AmendPrescriptionRequest) => amendPrescription(id, body),
    onSuccess: () => {
      void invalidate();
      // Bản in lấy người đưa trẻ, địa chỉ từ thông tin in: không nạp lại thì in ra theo đơn cũ.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'encounter', 'prescription-print-info', id) });
    },
  });
}

/** "Sao chép đơn thuốc lần khám trước" (docs/DECISIONS.md #196) — GET thuần đọc, dùng `useMutation`
 * để có `isPending` cho nút bấm (không cần cache/refetch tự động như query render sẵn). */
export function useGetPreviousPrescriptionMutation(id: string) {
  return useMutation({
    mutationFn: () => getPreviousPrescription(id),
  });
}

/** Sau khi hoàn tất, dòng này biến mất khỏi "Hàng đợi khám" — invalidate cả domain 'reception' (cùng nguồn dữ liệu, xem reception.queries.ts). */
export function useCompleteConsultationMutation(id: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CompleteConsultationRequest) => completeConsultation(id, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'encounter') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'reception') });
    },
  });
}
const PATIENT_HISTORY_PAGE_SIZE = 50;

/** Tab "Lịch sử khám chữa bệnh" (#223) — phân trang cursor, `keepPreviousData` để đổi bộ lọc Đã hoàn tất/Tất cả không nháy về khung xương. */
export function usePatientEncounterHistoryQuery(
  patientId: string,
  status: 'COMPLETED' | 'ALL',
  /** `careEpisodeId`: chỉ lượt của một hồ sơ dài hạn, `none` = chưa thuộc hồ sơ nào (#359). */
  { careEpisodeId, firstPageSize, enabled = true }: { careEpisodeId?: string; firstPageSize?: number; enabled?: boolean } = {},
) {
  const { tenantId } = useAppConfig();
  return useInfiniteQuery({
    queryKey: queryKey(tenantId, 'encounter', 'patient-history', patientId, status, careEpisodeId ?? '', String(firstPageSize ?? '')),
    queryFn: ({ pageParam }: { pageParam: string | undefined }) => listPatientEncounterHistory(patientId, { status, careEpisodeId, cursor: pageParam, limit: pageParam === undefined && firstPageSize !== undefined ? firstPageSize : PATIENT_HISTORY_PAGE_SIZE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    enabled,
  });
}
