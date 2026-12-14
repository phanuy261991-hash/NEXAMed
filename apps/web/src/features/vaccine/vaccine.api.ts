import type {
  CreateVaccinePackTemplateRequest,
  CreateVaccineRequest,
  LinkVaccineProductRequest,
  ListVaccinePackTemplatesResponse,
  ListVaccinesResponse,
  ReplaceVaccineDosesRequest,
  UpdateVaccinePackTemplateRequest,
  UpdateVaccineRequest,
  VaccineItem,
  VaccinePackTemplate,
} from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** "Vắc-xin & lịch tiêm" (docs/DECISIONS.md #341) — dữ liệu CHUNG cả công ty; gói "Tiêm chủng" tắt thì máy chủ trả 409 `MODULE_NOT_ENABLED`. */
export async function listVaccines(): Promise<ListVaccinesResponse> {
  return unwrap(await getApiClient().GET('/api/v1/vaccines')) as ListVaccinesResponse;
}

export async function createVaccine(body: CreateVaccineRequest): Promise<VaccineItem> {
  return unwrap(await getApiClient().POST('/api/v1/vaccines', { body })) as VaccineItem;
}

export async function updateVaccine(id: string, body: UpdateVaccineRequest): Promise<VaccineItem> {
  return unwrap(await getApiClient().PATCH('/api/v1/vaccines/{id}', { params: { path: { id } }, body })) as VaccineItem;
}

export async function replaceVaccineDoses(id: string, body: ReplaceVaccineDosesRequest): Promise<VaccineItem> {
  return unwrap(await getApiClient().PUT('/api/v1/vaccines/{id}/doses', { params: { path: { id } }, body })) as VaccineItem;
}

export async function linkVaccineProduct(id: string, body: LinkVaccineProductRequest): Promise<VaccineItem> {
  return unwrap(await getApiClient().POST('/api/v1/vaccines/{id}/products', { params: { path: { id } }, body })) as VaccineItem;
}

/** Gói tiêm mẫu (#341 lát 3a) — kèm danh mục vắc-xin + giá sản phẩm hôm nay để soạn gói. */
export async function listVaccinePackTemplates(): Promise<ListVaccinePackTemplatesResponse> {
  return unwrap(await getApiClient().GET('/api/v1/vaccine-pack-templates')) as ListVaccinePackTemplatesResponse;
}

export async function createVaccinePackTemplate(body: CreateVaccinePackTemplateRequest): Promise<VaccinePackTemplate> {
  return unwrap(await getApiClient().POST('/api/v1/vaccine-pack-templates', { body })) as VaccinePackTemplate;
}

export async function updateVaccinePackTemplate(id: string, body: UpdateVaccinePackTemplateRequest): Promise<VaccinePackTemplate> {
  return unwrap(await getApiClient().PUT('/api/v1/vaccine-pack-templates/{id}', { params: { path: { id } }, body })) as VaccinePackTemplate;
}

export async function unlinkVaccineProduct(id: string, drugId: string): Promise<VaccineItem> {
  return unwrap(await getApiClient().DELETE('/api/v1/vaccines/{id}/products/{drugId}', { params: { path: { id, drugId } } })) as VaccineItem;
}
