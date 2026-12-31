import type { ObgynGynecologyReport, ObgynPackReport, ObgynPregnancyList, ObgynPregnancyReport, ObgynQualityReport, ObgynScreeningOverdueList } from '@nexamed/shared';
import { downloadFile, getApiClient, unwrap } from '../../../shared/api/client';
import { toQueryString, toReportScopeApiQuery } from '../../branch/report-scope';
import type { OperationsPeriodParams } from '../operations/operations.api';
import type { PregnancyListTarget } from './obgyn-report-model';

export interface ObgynListParams extends OperationsPeriodParams, PregnancyListTarget {}

/** Thai phụ và các danh sách tính đến hôm nay: không gửi kỳ. */
const snapshot = (p: OperationsPeriodParams) => toReportScopeApiQuery({ scope: p.scope, branchIds: p.branchIds });
const period = (p: OperationsPeriodParams) => toReportScopeApiQuery({ from: p.from, to: p.to, scope: p.scope, branchIds: p.branchIds });
const list = (p: ObgynListParams) => ({ ...snapshot(p), kind: p.kind, ...(p.month ? { month: p.month } : {}) });

export async function getObgynPregnancies(p: OperationsPeriodParams): Promise<ObgynPregnancyReport> {
  return unwrap(await getApiClient().GET('/api/v1/reports/obgyn/pregnancies', { params: { query: snapshot(p) } })) as ObgynPregnancyReport;
}
export async function getObgynPregnancyList(p: ObgynListParams): Promise<ObgynPregnancyList> {
  return unwrap(await getApiClient().GET('/api/v1/reports/obgyn/pregnancies/list', { params: { query: list(p) } })) as ObgynPregnancyList;
}
export async function getObgynQuality(p: OperationsPeriodParams): Promise<ObgynQualityReport> {
  return unwrap(await getApiClient().GET('/api/v1/reports/obgyn/quality', { params: { query: period(p) } })) as ObgynQualityReport;
}
export async function getObgynGynecology(p: OperationsPeriodParams): Promise<ObgynGynecologyReport> {
  return unwrap(await getApiClient().GET('/api/v1/reports/obgyn/gynecology', { params: { query: period(p) } })) as ObgynGynecologyReport;
}
export async function getObgynScreeningOverdue(p: OperationsPeriodParams): Promise<ObgynScreeningOverdueList> {
  return unwrap(await getApiClient().GET('/api/v1/reports/obgyn/gynecology/overdue', { params: { query: snapshot(p) } })) as ObgynScreeningOverdueList;
}
export async function getObgynPacks(p: OperationsPeriodParams): Promise<ObgynPackReport> {
  return unwrap(await getApiClient().GET('/api/v1/reports/obgyn/packs', { params: { query: period(p) } })) as ObgynPackReport;
}

/** Excel xuất đúng bộ lọc đang xem. */
async function download(path: string, stem: string, query: Parameters<typeof toQueryString>[0]): Promise<void> {
  await downloadFile(`/api/v1/reports/obgyn/${path}/export?${toQueryString(query)}`, `${stem}.xlsx`);
}
export const exportObgynPregnancies = (p: OperationsPeriodParams) => download('pregnancies', `thai-phu-${p.to}`, snapshot(p));
export const exportObgynPregnancyList = (p: ObgynListParams) => download('pregnancies/list', `danh-sach-thai-phu-${p.to}`, list(p));
export const exportObgynQuality = (p: OperationsPeriodParams) => download('quality', `chat-luong-theo-doi-thai-${p.from}-${p.to}`, period(p));
export const exportObgynGynecology = (p: OperationsPeriodParams) => download('gynecology', `phu-khoa-${p.from}-${p.to}`, period(p));
export const exportObgynScreeningOverdue = (p: OperationsPeriodParams) => download('gynecology/overdue', `qua-han-tam-soat-${p.to}`, snapshot(p));
export const exportObgynPacks = (p: OperationsPeriodParams) => download('packs', `goi-thai-san-${p.from}-${p.to}`, period(p));
