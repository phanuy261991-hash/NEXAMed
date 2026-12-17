import type {
  CancelVaccinePackChangeRequest,
  CancelVaccinePackRequest,
  ChangeVaccinePackProductRequest,
  ChangeVaccinePackProductResponse,
  CreateVaccinePackRequest,
  ListPatientVaccinePacksResponse,
  ListVaccinePackTemplatesResponse,
  ListVaccinePacksQuery,
  ListVaccinePacksResponse,
  PatientVaccinePack,
  RescheduleVaccinePackDosePreview,
  RescheduleVaccinePackDoseRequest,
  UpdateVaccinePackRequest,
  VaccinePackChangePreview,
  VaccinePackDetail,
  VaccinePackOtherDosesResponse,
} from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** "Bán gói tiêm" (docs/DECISIONS.md #341 lát 3b mục 5a) — quyền `vaccine_pack.sell`, gói theo chi nhánh đang làm việc (chi nhánh khác → 404). */
export async function getVaccinePackSaleCatalog(): Promise<ListVaccinePackTemplatesResponse> {
  return unwrap(await getApiClient().GET('/api/v1/vaccine-packs/catalog')) as ListVaccinePackTemplatesResponse;
}

export async function getVaccinePackOtherDoses(patientId: string, excludePackId?: string): Promise<VaccinePackOtherDosesResponse> {
  return unwrap(await getApiClient().GET('/api/v1/vaccine-packs/other-doses', { params: { query: { patientId, excludePackId } } })) as VaccinePackOtherDosesResponse;
}

export async function listVaccinePacks(query: ListVaccinePacksQuery): Promise<ListVaccinePacksResponse> {
  return unwrap(await getApiClient().GET('/api/v1/vaccine-packs', { params: { query } })) as ListVaccinePacksResponse;
}

export async function getVaccinePack(id: string): Promise<VaccinePackDetail> {
  return unwrap(await getApiClient().GET('/api/v1/vaccine-packs/{id}', { params: { path: { id } } })) as VaccinePackDetail;
}

export async function createVaccinePack(body: CreateVaccinePackRequest): Promise<VaccinePackDetail> {
  return unwrap(await getApiClient().POST('/api/v1/vaccine-packs', { body })) as VaccinePackDetail;
}

export async function updateVaccinePack(id: string, body: UpdateVaccinePackRequest): Promise<VaccinePackDetail> {
  return unwrap(await getApiClient().PUT('/api/v1/vaccine-packs/{id}', { params: { path: { id } }, body })) as VaccinePackDetail;
}

export async function cancelVaccinePack(id: string, body: CancelVaccinePackRequest): Promise<VaccinePackDetail> {
  return unwrap(await getApiClient().POST('/api/v1/vaccine-packs/{id}/cancel', { params: { path: { id } }, body })) as VaccinePackDetail;
}

/** "Gói tiêm đã mua" ở hồ sơ bệnh nhân (#341 lát 3b mục 5b) — quyền `vaccine_pack.read`, gói của MỌI chi nhánh (tiền chi nhánh không được gán bị che). */
export async function listPatientVaccinePacks(patientId: string): Promise<ListPatientVaccinePacksResponse> {
  return unwrap(await getApiClient().GET('/api/v1/vaccine-packs/patient/{patientId}', { params: { path: { patientId } } })) as ListPatientVaccinePacksResponse;
}

export async function previewRescheduleVaccinePackDose(id: string, itemId: string, plannedDate: string): Promise<RescheduleVaccinePackDosePreview> {
  return unwrap(
    await getApiClient().GET('/api/v1/vaccine-packs/{id}/items/{itemId}/reschedule-preview', { params: { path: { id, itemId }, query: { plannedDate } } }),
  ) as RescheduleVaccinePackDosePreview;
}

export async function rescheduleVaccinePackDose(id: string, itemId: string, body: RescheduleVaccinePackDoseRequest): Promise<PatientVaccinePack> {
  return unwrap(await getApiClient().POST('/api/v1/vaccine-packs/{id}/items/{itemId}/reschedule', { params: { path: { id, itemId } }, body })) as PatientVaccinePack;
}

/** "Đổi sản phẩm" một mũi (#341 mục 5c) — xem trước: lý do chặn, sản phẩm chọn được, các dòng chênh khi đã chọn sản phẩm. */
export async function previewVaccinePackChange(id: string, itemId: string, toDrugId: string | null, includeLater: boolean): Promise<VaccinePackChangePreview> {
  return unwrap(
    await getApiClient().GET('/api/v1/vaccine-packs/{id}/items/{itemId}/change-preview', {
      params: { path: { id, itemId }, query: { toDrugId: toDrugId ?? undefined, includeLater: includeLater ? 'true' : 'false' } },
    }),
  ) as VaccinePackChangePreview;
}

export async function changeVaccinePackProduct(id: string, itemId: string, body: ChangeVaccinePackProductRequest): Promise<ChangeVaccinePackProductResponse> {
  return unwrap(await getApiClient().POST('/api/v1/vaccine-packs/{id}/items/{itemId}/change', { params: { path: { id, itemId } }, body })) as ChangeVaccinePackProductResponse;
}

export async function cancelVaccinePackChange(id: string, itemId: string, body: CancelVaccinePackChangeRequest): Promise<PatientVaccinePack> {
  return unwrap(await getApiClient().POST('/api/v1/vaccine-packs/{id}/items/{itemId}/cancel-change', { params: { path: { id, itemId } }, body })) as PatientVaccinePack;
}
