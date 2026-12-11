import type {
  CatalogImportCommitResponse,
  CreateDrugInteractionRequest,
  DisableDrugInteractionRequest,
  DrugInteractionImportPreviewResponse,
  DrugInteractionItem,
  ImportInspectResponse,
  ListDrugInteractionsResponse,
  UpdateDrugInteractionRequest,
} from '@nexamed/shared';
import { downloadFile, getApiClient, unwrap } from '../../shared/api/client';
import { uploadImportFile, type ImportInput } from '../../shared/api/import-file';

/** "Tương tác thuốc" (docs/DECISIONS.md #338) — dữ liệu chung cả công ty. */
export async function listDrugInteractions(): Promise<ListDrugInteractionsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/drug-interactions')) as ListDrugInteractionsResponse;
}

export async function createDrugInteraction(body: CreateDrugInteractionRequest): Promise<DrugInteractionItem> {
  return unwrap(await getApiClient().POST('/api/v1/drug-interactions', { body })) as DrugInteractionItem;
}

export async function updateDrugInteraction(id: string, body: UpdateDrugInteractionRequest): Promise<DrugInteractionItem> {
  return unwrap(await getApiClient().PATCH('/api/v1/drug-interactions/{id}', { params: { path: { id } }, body })) as DrugInteractionItem;
}

export async function deleteDrugInteraction(id: string, version: number): Promise<void> {
  unwrap(await getApiClient().DELETE('/api/v1/drug-interactions/{id}', { params: { path: { id }, query: { version } } }));
}

export async function disableDrugInteraction(id: string, body: DisableDrugInteractionRequest): Promise<DrugInteractionItem> {
  return unwrap(await getApiClient().POST('/api/v1/drug-interactions/{id}/disable', { params: { path: { id } }, body })) as DrugInteractionItem;
}

/** Nhập/Xuất Excel (#338) — file nhị phân/multipart nên gọi `downloadFile`/`uploadImportFile`, không qua client sinh từ OpenAPI. */
export async function downloadInteractionImportTemplate(): Promise<void> {
  await downloadFile('/api/v1/drug-interactions/import-template', 'mau-nhap-tuong-tac-thuoc.xlsx');
}

export async function exportDrugInteractions(): Promise<void> {
  await downloadFile('/api/v1/drug-interactions/export', 'danh-muc-tuong-tac-thuoc.xlsx');
}

export const inspectInteractionImport = ({ file, sheet }: ImportInput) => uploadImportFile<ImportInspectResponse>('/api/v1/drug-interactions/import/inspect', file, sheet);
export const previewInteractionImport = ({ file, sheet, mappings }: ImportInput) =>
  uploadImportFile<DrugInteractionImportPreviewResponse>('/api/v1/drug-interactions/import/preview', file, sheet, mappings);
export const commitInteractionImport = ({ file, sheet, mappings }: ImportInput) =>
  uploadImportFile<CatalogImportCommitResponse>('/api/v1/drug-interactions/import/commit', file, sheet, mappings);

export async function enableDrugInteraction(id: string, version: number): Promise<DrugInteractionItem> {
  return unwrap(await getApiClient().POST('/api/v1/drug-interactions/{id}/enable', { params: { path: { id }, query: { version } } })) as DrugInteractionItem;
}
