import type {
  CancelMaternityPackChangeRequest,
  CancelMaternityPackRequest,
  CreateMaternityPackRequest,
  CreateMaternityPackTemplateRequest,
  ListMaternityPacksQuery,
  ListMaternityPacksResponse,
  ListMaternityPackTemplatesResponse,
  MaternityPackChangePreview,
  MaternityPackChangePreviewRequest,
  MaternityPackChangeRequest,
  MaternityPackChangeResponse,
  MaternityPackContext,
  MaternityPackDetail,
  MaternityPackRefundPreview,
  MaternityPackTemplate,
  PatientMaternityPack,
  RefundMaternityPackRequest,
  UpdateMaternityPackRequest,
  UpdateMaternityPackTemplateRequest,
} from '@nexamed/shared';
import { downloadFile, getApiClient, unwrap } from '../../shared/api/client';

const at = (id: string) => ({ params: { path: { id } } });

export async function listMaternityPackTemplates(): Promise<ListMaternityPackTemplatesResponse> {
  return unwrap(await getApiClient().GET('/api/v1/maternity-pack-templates')) as ListMaternityPackTemplatesResponse;
}
export async function createMaternityPackTemplate(body: CreateMaternityPackTemplateRequest): Promise<MaternityPackTemplate> {
  return unwrap(await getApiClient().POST('/api/v1/maternity-pack-templates', { body })) as MaternityPackTemplate;
}
export async function updateMaternityPackTemplate(id: string, body: UpdateMaternityPackTemplateRequest): Promise<MaternityPackTemplate> {
  return unwrap(await getApiClient().PUT('/api/v1/maternity-pack-templates/{id}', { ...at(id), body })) as MaternityPackTemplate;
}
export async function deleteMaternityPackTemplate(id: string, version: number): Promise<void> {
  unwrap(await getApiClient().DELETE('/api/v1/maternity-pack-templates/{id}', { params: { path: { id }, query: { version } } }));
}

export async function listMaternityPacks(query: ListMaternityPacksQuery): Promise<ListMaternityPacksResponse> {
  return unwrap(await getApiClient().GET('/api/v1/maternity-packs', { params: { query } })) as ListMaternityPacksResponse;
}
export async function exportMaternityPacks(query: ListMaternityPacksQuery): Promise<void> {
  const params = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => !!e[1]));
  await downloadFile(`/api/v1/maternity-packs/export?${params.toString()}`, 'goi-thai-san.xlsx');
}
export async function getMaternityPack(id: string): Promise<MaternityPackDetail> {
  return unwrap(await getApiClient().GET('/api/v1/maternity-packs/{id}', at(id))) as MaternityPackDetail;
}
export async function getMaternityPackContext(patientId: string): Promise<MaternityPackContext> {
  return unwrap(await getApiClient().GET('/api/v1/maternity-packs/context/{patientId}', { params: { path: { patientId } } })) as MaternityPackContext;
}
export async function openMaternityEpisode(patientId: string, lastPeriodOn: string): Promise<MaternityPackContext> {
  return unwrap(await getApiClient().POST('/api/v1/maternity-packs/context/{patientId}/episode', { params: { path: { patientId } }, body: { lastPeriodOn } })) as MaternityPackContext;
}
export async function getPatientMaternityPack(patientId: string, encounterId?: string): Promise<PatientMaternityPack> {
  return unwrap(await getApiClient().GET('/api/v1/maternity-packs/patient/{patientId}', { params: { path: { patientId }, query: { ...(encounterId ? { encounterId } : {}) } } })) as PatientMaternityPack;
}

export async function createMaternityPack(body: CreateMaternityPackRequest): Promise<MaternityPackDetail> {
  return unwrap(await getApiClient().POST('/api/v1/maternity-packs', { body })) as MaternityPackDetail;
}
export async function updateMaternityPack(id: string, body: UpdateMaternityPackRequest): Promise<MaternityPackDetail> {
  return unwrap(await getApiClient().PUT('/api/v1/maternity-packs/{id}', { ...at(id), body })) as MaternityPackDetail;
}
export async function cancelMaternityPack(id: string, body: CancelMaternityPackRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/maternity-packs/{id}/cancel', { ...at(id), body }));
}

export async function previewMaternityPackChange(id: string, body: MaternityPackChangePreviewRequest): Promise<MaternityPackChangePreview> {
  return unwrap(await getApiClient().POST('/api/v1/maternity-packs/{id}/change-preview', { ...at(id), body })) as MaternityPackChangePreview;
}
export async function changeMaternityPack(id: string, body: MaternityPackChangeRequest): Promise<MaternityPackChangeResponse> {
  return unwrap(await getApiClient().POST('/api/v1/maternity-packs/{id}/changes', { ...at(id), body })) as MaternityPackChangeResponse;
}
export async function cancelMaternityPackChange(id: string, body: CancelMaternityPackChangeRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/maternity-packs/{id}/changes/cancel', { ...at(id), body }));
}

export async function previewMaternityPackRefund(id: string): Promise<MaternityPackRefundPreview> {
  return unwrap(await getApiClient().GET('/api/v1/maternity-packs/{id}/refund-preview', at(id))) as MaternityPackRefundPreview;
}
export async function refundMaternityPack(id: string, body: RefundMaternityPackRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/maternity-packs/{id}/refund', { ...at(id), body }));
}

/** Lượt đã trừ: `charge` = giữ dịch vụ nhưng thu lẻ, `release` = trả lượt về gói. */
export async function returnMaternityUsage(usageId: string, action: 'charge' | 'release', reason: string): Promise<void> {
  const params = { params: { path: { usageId } }, body: { reason } };
  unwrap(action === 'charge' ? await getApiClient().POST('/api/v1/maternity-packs/usages/{usageId}/charge', params) : await getApiClient().POST('/api/v1/maternity-packs/usages/{usageId}/release', params));
}
