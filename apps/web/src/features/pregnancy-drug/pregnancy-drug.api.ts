import type {
  ApprovePregnancyDrugRulesRequest,
  CatalogImportCommitResponse,
  CreatePregnancyDrugRuleRequest,
  ImportInspectResponse,
  ListPregnancyDrugRulesResponse,
  PregnancyDrugImportPreviewResponse,
  PregnancyDrugReviewersResponse,
  PregnancyDrugRuleItem,
  UpdatePregnancyDrugRuleRequest,
} from '@nexamed/shared';
import { downloadFile, getApiClient, unwrap } from '../../shared/api/client';
import { uploadImportFile, type ImportInput } from '../../shared/api/import-file';

/** Quy tắc thuốc cho thai phụ và người cho con bú (docs/DECISIONS.md #364): dữ liệu chung cả công ty. */
export async function listPregnancyDrugRules(): Promise<ListPregnancyDrugRulesResponse> {
  return unwrap(await getApiClient().GET('/api/v1/pregnancy-drug-rules')) as ListPregnancyDrugRulesResponse;
}

export async function listPregnancyDrugReviewers(): Promise<PregnancyDrugReviewersResponse> {
  return unwrap(await getApiClient().GET('/api/v1/pregnancy-drug-rules/reviewers')) as PregnancyDrugReviewersResponse;
}

export async function createPregnancyDrugRule(body: CreatePregnancyDrugRuleRequest): Promise<PregnancyDrugRuleItem> {
  return unwrap(await getApiClient().POST('/api/v1/pregnancy-drug-rules', { body })) as PregnancyDrugRuleItem;
}

export async function updatePregnancyDrugRule(id: string, body: UpdatePregnancyDrugRuleRequest): Promise<PregnancyDrugRuleItem> {
  return unwrap(await getApiClient().PATCH('/api/v1/pregnancy-drug-rules/{id}', { params: { path: { id } }, body })) as PregnancyDrugRuleItem;
}

export async function deletePregnancyDrugRule(id: string, version: number): Promise<void> {
  unwrap(await getApiClient().DELETE('/api/v1/pregnancy-drug-rules/{id}', { params: { path: { id }, query: { version } } }));
}

export async function approvePregnancyDrugRules(body: ApprovePregnancyDrugRulesRequest): Promise<{ approvedCount: number }> {
  return unwrap(await getApiClient().POST('/api/v1/pregnancy-drug-rules/approve', { body })) as { approvedCount: number };
}

export const downloadPregnancyDrugTemplate = () => downloadFile('/api/v1/pregnancy-drug-rules/import-template', 'mau-nhap-thuoc-cho-thai-phu.xlsx');
export const exportPregnancyDrugRules = () => downloadFile('/api/v1/pregnancy-drug-rules/export', 'danh-muc-thuoc-cho-thai-phu.xlsx');
export const inspectPregnancyDrugImport = ({ file, sheet }: ImportInput) => uploadImportFile<ImportInspectResponse>('/api/v1/pregnancy-drug-rules/import/inspect', file, sheet);
export const previewPregnancyDrugImport = ({ file, sheet, mappings }: ImportInput) =>
  uploadImportFile<PregnancyDrugImportPreviewResponse>('/api/v1/pregnancy-drug-rules/import/preview', file, sheet, mappings);
export const commitPregnancyDrugImport = ({ file, sheet, mappings }: ImportInput) =>
  uploadImportFile<CatalogImportCommitResponse>('/api/v1/pregnancy-drug-rules/import/commit', file, sheet, mappings);
