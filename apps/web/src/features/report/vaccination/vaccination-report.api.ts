import type { VaccinationDoseReport, VaccinationDueFilter, VaccinationNotGivenReport, VaccinationPackReport, VaccinationRegisterResponse, VaccinationReportKind, VaccinationReportVaccines } from '@nexamed/shared';
import { downloadFile, getApiClient, unwrap } from '../../../shared/api/client';
import { toQueryString, toReportScopeApiQuery } from '../../branch/report-scope';
import type { OperationsPeriodParams } from '../operations/operations.api';

/** Bộ lọc của "Mũi đã tiêm" và "Không tiêm và phản ứng"; `vaccineId` rỗng = tất cả vắc-xin. */
export interface VaccinationDoseParams extends OperationsPeriodParams {
  vaccineId: string;
}
export interface VaccinationRegisterParams extends VaccinationDoseParams {
  kind: VaccinationReportKind | '';
  q: string;
}
export interface VaccinationPackParams extends OperationsPeriodParams {
  due: VaccinationDueFilter;
}

const period = (p: OperationsPeriodParams) => toReportScopeApiQuery({ from: p.from, to: p.to, scope: p.scope, branchIds: p.branchIds });
const doseQuery = (p: VaccinationDoseParams) => ({ ...period(p), ...(p.vaccineId ? { vaccineId: p.vaccineId } : {}) });
const registerQuery = (p: VaccinationRegisterParams) => ({ ...doseQuery(p), ...(p.kind ? { kind: p.kind } : {}), ...(p.q.trim() ? { q: p.q.trim() } : {}) });
const packQuery = (p: VaccinationPackParams) => ({ ...period(p), due: p.due });

export async function getVaccinationReportVaccines(): Promise<VaccinationReportVaccines> {
  return unwrap(await getApiClient().GET('/api/v1/reports/vaccination/vaccines')) as VaccinationReportVaccines;
}

export async function getVaccinationDoses(p: VaccinationDoseParams): Promise<VaccinationDoseReport> {
  return unwrap(await getApiClient().GET('/api/v1/reports/vaccination/doses', { params: { query: doseQuery(p) } })) as VaccinationDoseReport;
}

export async function getVaccinationRegister(p: VaccinationRegisterParams & { cursor?: string; limit?: number }): Promise<VaccinationRegisterResponse> {
  const query = { ...registerQuery(p), ...(p.cursor ? { cursor: p.cursor } : {}), ...(p.limit ? { limit: p.limit } : {}) };
  return unwrap(await getApiClient().GET('/api/v1/reports/vaccination/register', { params: { query } })) as VaccinationRegisterResponse;
}

export async function getVaccinationNotGiven(p: VaccinationDoseParams): Promise<VaccinationNotGivenReport> {
  return unwrap(await getApiClient().GET('/api/v1/reports/vaccination/not-given', { params: { query: doseQuery(p) } })) as VaccinationNotGivenReport;
}

export async function getVaccinationPacks(p: VaccinationPackParams): Promise<VaccinationPackReport> {
  return unwrap(await getApiClient().GET('/api/v1/reports/vaccination/packs', { params: { query: packQuery(p) } })) as VaccinationPackReport;
}

/** Excel xuất ĐÚNG bộ lọc đang xem (docs/DECISIONS.md #287). */
async function download(path: string, fileStem: string, p: OperationsPeriodParams, query: Parameters<typeof toQueryString>[0]): Promise<void> {
  await downloadFile(`/api/v1/reports/vaccination/${path}/export?${toQueryString(query)}`, `${fileStem}-${p.from}-${p.to}.xlsx`);
}
export const exportVaccinationDoses = (p: VaccinationDoseParams) => download('doses', 'mui-da-tiem', p, doseQuery(p));
export const exportVaccinationRegister = (p: VaccinationRegisterParams) => download('register', 'so-tiem-chung', p, registerQuery(p));
export const exportVaccinationNotGiven = (p: VaccinationDoseParams) => download('not-given', 'khong-tiem-va-phan-ung', p, doseQuery(p));
export const exportVaccinationPacks = (p: VaccinationPackParams) => download('packs', 'goi-va-mui-den-han', p, packQuery(p));
