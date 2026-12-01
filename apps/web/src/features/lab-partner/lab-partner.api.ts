import type {
  ApproveLabPartnerResultRequest,
  ImportInspectResponse,
  LabPartnerIndicatorSheet,
  LabPartnerPendingSummary,
  LabPartnerPriceImportCommitResponse,
  LabPartnerPriceImportPreviewResponse,
  LabPartnerQueueCounts,
  LabPartnerStatementQuery,
  LabPartnerStatementResponse,
  ListLabPartnerAwaitingResponse,
  ListLabPartnerDoneResponse,
  ReceiveLabPartnerResultRequest,
  ReceiveLabPartnerResultResponse,
  RejectLabPartnerItemRequest,
  ReturnLabPartnerResultRequest,
  SaveLabPartnerIndicatorsRequest,
  ListLabPartnerPendingResponse,
  ListLabPartnerQueueQuery,
  ListLabPartnerSentResponse,
  SendLabPartnerSamplesRequest,
  SendLabPartnerSamplesResponse,
} from '@nexamed/shared';
import { downloadFile, getApiClient, unwrap, uploadFile } from '../../shared/api/client';
import { uploadImportFile, type ImportInput } from '../../shared/api/import-file';

/** Gửi mẫu xét nghiệm cho đối tác (docs/DECISIONS.md #291): hàng đợi "Chờ gửi" / "Đã gửi, chờ kết quả" và thao tác gửi một đợt cho MỘT đối tác. */

export async function listLabPartnerPending(query: ListLabPartnerQueueQuery): Promise<ListLabPartnerPendingResponse> {
  return unwrap(await getApiClient().GET('/api/v1/lab-partner-dispatch/pending', { params: { query } })) as ListLabPartnerPendingResponse;
}

export async function listLabPartnerSent(query: ListLabPartnerQueueQuery): Promise<ListLabPartnerSentResponse> {
  return unwrap(await getApiClient().GET('/api/v1/lab-partner-dispatch/sent', { params: { query } })) as ListLabPartnerSentResponse;
}

/** Bảng kê mẫu gửi của MỘT đối tác (chung cả công ty), kèm số dư theo sổ công nợ trong cùng kỳ (#291 GĐ4). */
export async function getLabPartnerStatement(supplierId: string, query: LabPartnerStatementQuery): Promise<LabPartnerStatementResponse> {
  return unwrap(await getApiClient().GET('/api/v1/lab-partner-statement/{supplierId}', { params: { path: { supplierId }, query } })) as LabPartnerStatementResponse;
}

export async function getLabPartnerPendingSummary(supplierId: string): Promise<LabPartnerPendingSummary> {
  return unwrap(await getApiClient().GET('/api/v1/lab-partner-statement/{supplierId}/pending-summary', { params: { path: { supplierId } } })) as LabPartnerPendingSummary;
}

/** Nhập/Xuất Excel "Giá trả đối tác" (#291 GĐ4) — file nhị phân/multipart nên gọi `downloadFile`/`uploadFile`, không qua client sinh từ OpenAPI. */
export async function downloadLabPartnerPriceTemplate(): Promise<void> {
  await downloadFile('/api/v1/lab-partners/price-import/template', 'mau-gia-tra-doi-tac.xlsx');
}

export async function exportLabPartnerPrices(): Promise<void> {
  await downloadFile('/api/v1/lab-partners/price-import/export', 'gia-tra-doi-tac.xlsx');
}

export const inspectLabPartnerPriceImport = ({ file, sheet }: ImportInput) => uploadImportFile<ImportInspectResponse>('/api/v1/lab-partners/price-import/inspect', file, sheet);
export const previewLabPartnerPriceImport = ({ file, sheet }: ImportInput) =>
  uploadImportFile<LabPartnerPriceImportPreviewResponse>('/api/v1/lab-partners/price-import/preview', file, sheet);
export const commitLabPartnerPriceImport = ({ file, sheet }: ImportInput) =>
  uploadImportFile<LabPartnerPriceImportCommitResponse>('/api/v1/lab-partners/price-import/commit', file, sheet);

export async function sendLabPartnerSamples(body: SendLabPartnerSamplesRequest): Promise<SendLabPartnerSamplesResponse> {
  return unwrap(await getApiClient().POST('/api/v1/lab-partner-dispatch', { body })) as SendLabPartnerSamplesResponse;
}

export async function getLabPartnerCounts(): Promise<{ counts: LabPartnerQueueCounts }> {
  return unwrap(await getApiClient().GET('/api/v1/lab-partner-dispatch/counts')) as { counts: LabPartnerQueueCounts };
}

export async function listLabPartnerAwaiting(query: { encounterId?: string; mine?: boolean }): Promise<ListLabPartnerAwaitingResponse> {
  const params = { ...(query.encounterId ? { encounterId: query.encounterId } : {}), ...(query.mine ? { mine: 'true' as const } : {}) };
  return unwrap(await getApiClient().GET('/api/v1/lab-partner-dispatch/awaiting', { params: { query: params } })) as ListLabPartnerAwaitingResponse;
}

export async function listLabPartnerDone(query: ListLabPartnerQueueQuery): Promise<ListLabPartnerDoneResponse> {
  return unwrap(await getApiClient().GET('/api/v1/lab-partner-dispatch/done', { params: { query } })) as ListLabPartnerDoneResponse;
}

/** Nhận kết quả: multipart (trường `file` = PDF, trường `data` = JSON) nên gọi `uploadFile`, không qua client sinh từ OpenAPI. */
export async function receiveLabPartnerResult(file: File, data: ReceiveLabPartnerResultRequest): Promise<ReceiveLabPartnerResultResponse> {
  const formData = new FormData();
  formData.append('data', JSON.stringify(data));
  formData.append('file', file);
  return uploadFile<ReceiveLabPartnerResultResponse>('/api/v1/lab-partner-dispatch/results', formData);
}

export async function rejectLabPartnerItem(itemId: string, body: RejectLabPartnerItemRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/lab-partner-dispatch/items/{itemId}/reject', { params: { path: { itemId } }, body }));
}

export async function approveLabPartnerResult(itemId: string, body: ApproveLabPartnerResultRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/lab-partner-dispatch/items/{itemId}/approve', { params: { path: { itemId } }, body }));
}

/** Bảng chỉ số của một dịch vụ đã nhận kết quả đối tác (docs/DECISIONS.md #316). */
export async function getLabPartnerIndicators(itemId: string): Promise<LabPartnerIndicatorSheet> {
  return unwrap(await getApiClient().GET('/api/v1/lab-partner-dispatch/items/{itemId}/indicators', { params: { path: { itemId } } })) as LabPartnerIndicatorSheet;
}

export async function saveLabPartnerIndicators(itemId: string, body: SaveLabPartnerIndicatorsRequest): Promise<{ total: number; filled: number }> {
  return unwrap(await getApiClient().PUT('/api/v1/lab-partner-dispatch/items/{itemId}/indicators', { params: { path: { itemId } }, body })) as { total: number; filled: number };
}

export async function returnLabPartnerResult(itemId: string, body: ReturnLabPartnerResultRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/lab-partner-dispatch/items/{itemId}/return', { params: { path: { itemId } }, body }));
}
