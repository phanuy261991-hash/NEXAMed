import type {
  AmendClinicalNoteRequest,
  AmendDiagnosesRequest,
  AmendPrescriptionRequest,
  ClinicalNoteResponse,
  CompleteConsultationRequest,
  ConsultationDetailResponse,
  DiagnosisSuggestionResponse,
  EncounterSummary,
  ListPatientEncounterHistoryQuery,
  PatientEncounterHistoryResponse,
  PreviousPrescriptionResponse,
  PrescriptionResponse,
  AcknowledgePrescriptionWarningRequest,
  RecordVitalSignRequest,
  SaveClinicalNoteRequest,
  SaveDiagnosesRequest,
  PrescriptionPrintInfo,
  SaveDiagnosesResponse,
  SavePrescriptionItemsRequest,
  SavePregnancyStatusRequest,
  SavePrescriptionRequiredInfoRequest,
  NarcoticCommitmentResponse,
  SaveNarcoticCommitmentRequest,
  SignPrescriptionRequest,
  VitalSignResponse,
} from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

export async function getConsultationDetail(id: string): Promise<ConsultationDetailResponse> {
  return unwrap(
    await getApiClient().GET('/api/v1/encounters/{id}/consultation', { params: { path: { id } } }),
  ) as ConsultationDetailResponse;
}

/** Thông tin bệnh nhân in thêm trên đơn thuốc (#242) — chỉ gọi khi đơn đã ký. `forPrint` = đang bấm In: trả chẩn đoán đủ, kể cả mã người in không xem được (#373). */
export async function getPrescriptionPrintInfo(id: string, forPrint = false): Promise<PrescriptionPrintInfo> {
  return unwrap(await getApiClient().GET('/api/v1/encounters/{id}/prescription-print-info', { params: { path: { id }, query: forPrint ? { forPrint: 'true' } : {} } })) as PrescriptionPrintInfo;
}

export async function saveDiagnoses(id: string, body: SaveDiagnosesRequest): Promise<SaveDiagnosesResponse> {
  return unwrap(
    await getApiClient().PUT('/api/v1/encounters/{id}/diagnoses', { params: { path: { id } }, body }),
  ) as SaveDiagnosesResponse;
}

/** "Gợi ý mã ICD-10 từ ô Chẩn đoán" — POST (không GET) để nội dung chẩn đoán không lọt vào URL/access log. Chỉ đề xuất, không ghi dữ liệu. */
export async function getDiagnosisSuggestions(id: string, text: string): Promise<DiagnosisSuggestionResponse> {
  return unwrap(
    await getApiClient().POST('/api/v1/encounters/{id}/diagnosis-suggestions', { params: { path: { id } }, body: { text } }),
  ) as DiagnosisSuggestionResponse;
}

export async function saveClinicalNote(id: string, body: SaveClinicalNoteRequest): Promise<ClinicalNoteResponse> {
  return unwrap(
    await getApiClient().PUT('/api/v1/encounters/{id}/clinical-note', { params: { path: { id } }, body }),
  ) as ClinicalNoteResponse;
}

/** "Đính chính chẩn đoán" (Sprint 5, S5-02/03) — chỉ khi đã ký (`status=COMPLETED`), bắt buộc lý do. */
export async function amendDiagnoses(id: string, body: AmendDiagnosesRequest): Promise<SaveDiagnosesResponse> {
  return unwrap(
    await getApiClient().POST('/api/v1/encounters/{id}/diagnoses/amend', { params: { path: { id } }, body }),
  ) as SaveDiagnosesResponse;
}

/** "Đính chính ghi chú khám" (Sprint 5, S5-02/03) — chỉ sửa đúng section đổi nội dung. */
export async function amendClinicalNote(id: string, body: AmendClinicalNoteRequest): Promise<ClinicalNoteResponse> {
  return unwrap(
    await getApiClient().POST('/api/v1/encounters/{id}/clinical-note/amend', { params: { path: { id } }, body }),
  ) as ClinicalNoteResponse;
}

export async function completeConsultation(id: string, body: CompleteConsultationRequest): Promise<EncounterSummary> {
  return unwrap(
    await getApiClient().POST('/api/v1/encounters/{id}/complete', { params: { path: { id } }, body }),
  ) as EncounterSummary;
}

/** REC-02/03, hạ tầng có sẵn từ Sprint 3 — dùng ở đây để bác sĩ bổ sung/đo lại sinh hiệu ngay trong màn khám. */
export async function recordVitalSigns(encounterId: string, body: RecordVitalSignRequest): Promise<VitalSignResponse> {
  return unwrap(
    await getApiClient().POST('/api/v1/reception/encounters/{encounterId}/vital-signs', {
      params: { path: { encounterId } },
      body,
    }),
  ) as VitalSignResponse;
}

/** Kê đơn (Sprint 4, S4-01/02/04) — xem `docs/product/future-modules-reference.md` §2.2.1 cho những gì CỐ Ý không làm (kho, hoá đơn thuốc). */
export async function savePrescriptionItems(id: string, body: SavePrescriptionItemsRequest): Promise<PrescriptionResponse> {
  return unwrap(
    await getApiClient().PUT('/api/v1/encounters/{id}/prescription-items', { params: { path: { id } }, body }),
  ) as PrescriptionResponse;
}

export async function savePrescriptionRequiredInfo(id: string, body: SavePrescriptionRequiredInfoRequest): Promise<PrescriptionResponse> {
  return unwrap(
    await getApiClient().PUT('/api/v1/encounters/{id}/prescription/required-info', { params: { path: { id } }, body }),
  ) as PrescriptionResponse;
}

/** Bác sĩ trả lời người bệnh đang mang thai hay cho con bú ở lượt khám (#364). */
export async function savePregnancyStatus(id: string, body: SavePregnancyStatusRequest): Promise<PrescriptionResponse> {
  return unwrap(await getApiClient().PUT('/api/v1/encounters/{id}/pregnancy-status', { params: { path: { id } }, body })) as PrescriptionResponse;
}

export async function getNarcoticCommitment(id: string): Promise<NarcoticCommitmentResponse> {
  return unwrap(await getApiClient().GET('/api/v1/encounters/{id}/prescription/narcotic-commitment', { params: { path: { id } } })) as NarcoticCommitmentResponse;
}

export async function saveNarcoticCommitment(id: string, body: SaveNarcoticCommitmentRequest): Promise<NarcoticCommitmentResponse> {
  return unwrap(await getApiClient().PUT('/api/v1/encounters/{id}/prescription/narcotic-commitment', { params: { path: { id } }, body })) as NarcoticCommitmentResponse;
}

export async function acknowledgePrescriptionWarning(id: string, body: AcknowledgePrescriptionWarningRequest): Promise<PrescriptionResponse> {
  return unwrap(
    await getApiClient().POST('/api/v1/encounters/{id}/prescription/warnings/acknowledge', { params: { path: { id } }, body }),
  ) as PrescriptionResponse;
}

export async function signPrescription(id: string, body: SignPrescriptionRequest): Promise<PrescriptionResponse> {
  return unwrap(
    await getApiClient().POST('/api/v1/encounters/{id}/prescription/sign', { params: { path: { id } }, body }),
  ) as PrescriptionResponse;
}

export async function printPrescription(id: string): Promise<PrescriptionResponse> {
  return unwrap(await getApiClient().POST('/api/v1/encounters/{id}/prescription/print', { params: { path: { id } } })) as PrescriptionResponse;
}

export async function amendPrescription(id: string, body: AmendPrescriptionRequest): Promise<PrescriptionResponse> {
  return unwrap(
    await getApiClient().POST('/api/v1/encounters/{id}/prescription/amend', { params: { path: { id } }, body }),
  ) as PrescriptionResponse;
}

/** "Sao chép đơn thuốc lần khám trước" (docs/DECISIONS.md #196) — `null` nếu bệnh nhân chưa từng có đơn nào trước đó. */
export async function getPreviousPrescription(id: string): Promise<PreviousPrescriptionResponse> {
  return unwrap(
    await getApiClient().GET('/api/v1/encounters/{id}/prescription/previous', { params: { path: { id } } }),
  ) as PreviousPrescriptionResponse;
}
/** Tab "Lịch sử khám chữa bệnh" ở hồ sơ bệnh nhân (docs/DECISIONS.md #223). */
export async function listPatientEncounterHistory(
  patientId: string,
  query: Partial<ListPatientEncounterHistoryQuery>,
): Promise<PatientEncounterHistoryResponse> {
  return unwrap(
    await getApiClient().GET('/api/v1/encounters/by-patient/{patientId}/history', { params: { path: { patientId }, query } }),
  ) as PatientEncounterHistoryResponse;
}
