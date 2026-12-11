import type {
  ActiveIngredientImportPreviewResponse,
  CatalogImportCommitResponse,
  CreateReferenceCatalogRequest,
  ImportInspectResponse,
  ListReferenceCatalogResponse,
  ReferenceCatalogCategory,
  ReferenceCatalogItem,
  UpdateReferenceCatalogRequest,
} from '@nexamed/shared';
import { downloadFile, getApiClient, unwrap } from '../../shared/api/client';
import { uploadImportFile, type ImportInput } from '../../shared/api/import-file';

/** Nhập Excel "Hoạt chất" (#338) — file nhị phân/multipart nên gọi `downloadFile`/`uploadImportFile`, không qua client sinh từ OpenAPI. */
export async function downloadIngredientImportTemplate(): Promise<void> {
  await downloadFile('/api/v1/reference-catalog/active-ingredient/import-template', 'mau-nhap-hoat-chat.xlsx');
}

export const inspectIngredientImport = ({ file, sheet }: ImportInput) => uploadImportFile<ImportInspectResponse>('/api/v1/reference-catalog/active-ingredient/import/inspect', file, sheet);
export const previewIngredientImport = ({ file, sheet, mappings }: ImportInput) =>
  uploadImportFile<ActiveIngredientImportPreviewResponse>('/api/v1/reference-catalog/active-ingredient/import/preview', file, sheet, mappings);
export const commitIngredientImport = ({ file, sheet, mappings }: ImportInput) =>
  uploadImportFile<CatalogImportCommitResponse>('/api/v1/reference-catalog/active-ingredient/import/commit', file, sheet, mappings);

export async function listReferenceCatalog(
  category: ReferenceCatalogCategory,
  includeInactive?: boolean,
): Promise<ListReferenceCatalogResponse> {
  return unwrap(
    await getApiClient().GET('/api/v1/reference-catalog/{category}', {
      params: { path: { category }, query: includeInactive ? { includeInactive: 'true' } : {} },
    }),
  ) as ListReferenceCatalogResponse;
}

export async function createReferenceCatalogItem(body: CreateReferenceCatalogRequest): Promise<ReferenceCatalogItem> {
  return unwrap(await getApiClient().POST('/api/v1/reference-catalog', { body })) as ReferenceCatalogItem;
}

export async function updateReferenceCatalogItem(
  id: string,
  body: UpdateReferenceCatalogRequest,
): Promise<ReferenceCatalogItem> {
  return unwrap(
    await getApiClient().PATCH('/api/v1/reference-catalog/{id}', { params: { path: { id } }, body }),
  ) as ReferenceCatalogItem;
}

/** `version` (khoá lạc quan, docs/DECISIONS.md #207) — lệch với DB → 409 `CONCURRENT_MODIFICATION`. */
export async function deactivateReferenceCatalogItem(id: string, version: number): Promise<ReferenceCatalogItem> {
  return unwrap(
    await getApiClient().DELETE('/api/v1/reference-catalog/{id}', { params: { path: { id }, query: { version } } }),
  ) as ReferenceCatalogItem;
}

export async function reactivateReferenceCatalogItem(id: string, version: number): Promise<ReferenceCatalogItem> {
  return unwrap(
    await getApiClient().POST('/api/v1/reference-catalog/{id}/reactivate', { params: { path: { id }, query: { version } } }),
  ) as ReferenceCatalogItem;
}
