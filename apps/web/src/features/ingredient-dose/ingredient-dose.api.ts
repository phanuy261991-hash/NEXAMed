import type {
  ApproveDefaultRulesRequest,
  CatalogImportCommitResponse,
  CreateIngredientDoseRuleRequest,
  ImportInspectResponse,
  ListIngredientDoseRulesResponse,
  IngredientDoseImportPreviewResponse,
  RuleReviewersResponse,
  IngredientDoseRuleItem,
  UpdateIngredientDoseRuleRequest,
} from '@nexamed/shared';
import { downloadFile, getApiClient, unwrap } from '../../shared/api/client';
import { uploadImportFile, type ImportInput } from '../../shared/api/import-file';

/** Liều trẻ em theo hoạt chất (docs/DECISIONS.md #366): dữ liệu chung cả công ty. */
export async function listIngredientDoseRules(): Promise<ListIngredientDoseRulesResponse> {
  return unwrap(await getApiClient().GET('/api/v1/ingredient-dose-rules')) as ListIngredientDoseRulesResponse;
}

export async function listIngredientDoseReviewers(): Promise<RuleReviewersResponse> {
  return unwrap(await getApiClient().GET('/api/v1/ingredient-dose-rules/reviewers')) as RuleReviewersResponse;
}

export async function createIngredientDoseRule(body: CreateIngredientDoseRuleRequest): Promise<IngredientDoseRuleItem> {
  return unwrap(await getApiClient().POST('/api/v1/ingredient-dose-rules', { body })) as IngredientDoseRuleItem;
}

export async function updateIngredientDoseRule(id: string, body: UpdateIngredientDoseRuleRequest): Promise<IngredientDoseRuleItem> {
  return unwrap(await getApiClient().PATCH('/api/v1/ingredient-dose-rules/{id}', { params: { path: { id } }, body })) as IngredientDoseRuleItem;
}

export async function deleteIngredientDoseRule(id: string, version: number): Promise<void> {
  unwrap(await getApiClient().DELETE('/api/v1/ingredient-dose-rules/{id}', { params: { path: { id }, query: { version } } }));
}

export async function approveIngredientDoseRules(body: ApproveDefaultRulesRequest): Promise<{ approvedCount: number }> {
  return unwrap(await getApiClient().POST('/api/v1/ingredient-dose-rules/approve', { body })) as { approvedCount: number };
}

export const downloadIngredientDoseTemplate = () => downloadFile('/api/v1/ingredient-dose-rules/import-template', 'mau-nhap-lieu-tre-em.xlsx');
export const exportIngredientDoseRules = () => downloadFile('/api/v1/ingredient-dose-rules/export', 'lieu-tre-em.xlsx');
export const inspectIngredientDoseImport = ({ file, sheet }: ImportInput) => uploadImportFile<ImportInspectResponse>('/api/v1/ingredient-dose-rules/import/inspect', file, sheet);
export const previewIngredientDoseImport = ({ file, sheet, mappings }: ImportInput) =>
  uploadImportFile<IngredientDoseImportPreviewResponse>('/api/v1/ingredient-dose-rules/import/preview', file, sheet, mappings);
export const commitIngredientDoseImport = ({ file, sheet, mappings }: ImportInput) =>
  uploadImportFile<CatalogImportCommitResponse>('/api/v1/ingredient-dose-rules/import/commit', file, sheet, mappings);
