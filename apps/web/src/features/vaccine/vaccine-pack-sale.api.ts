import type {
  CancelVaccinePackRequest,
  CreateVaccinePackRequest,
  ListVaccinePackTemplatesResponse,
  ListVaccinePacksQuery,
  ListVaccinePacksResponse,
  UpdateVaccinePackRequest,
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
