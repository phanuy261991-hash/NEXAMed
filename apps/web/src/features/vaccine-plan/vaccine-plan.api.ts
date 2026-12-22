import type {
  CreateVaccineEstimateRequest,
  CreateVaccinePlanOrdersRequest,
  CreateVaccinePlanOrdersResponse,
  ListVaccineEstimatesResponse,
  UpdateVaccineEstimateRequest,
  VaccineAvailability,
  VaccineEstimateDetail,
  VaccineEstimateStatus,
  VaccinePlan,
  VaccinePlanDetail,
} from '@nexamed/shared';
import { downloadFile, getApiClient, unwrap } from '../../shared/api/client';
import { toQueryString } from '../branch/report-scope';
import type { NeedStatus, PlanParams } from './vaccine-plan-model';

export interface PlanQueryParams extends PlanParams {
  /** Rỗng = chi nhánh đang làm. */
  branchId: string;
  status: NeedStatus;
}
export interface EstimateListParams {
  branchId: string;
  status: VaccineEstimateStatus | '';
}

const planQuery = (p: PlanQueryParams) => ({ period: p.period, ...(p.to ? { to: p.to } : {}), single: p.single, reserve: p.reserve, status: p.status, ...(p.branchId ? { branchId: p.branchId } : {}) });

export async function getVaccinePlan(p: PlanQueryParams): Promise<VaccinePlan> {
  return unwrap(await getApiClient().GET('/api/v1/vaccine-plan', { params: { query: planQuery(p) } })) as VaccinePlan;
}

export async function getVaccinePlanDetail(drugId: string, p: PlanQueryParams): Promise<VaccinePlanDetail> {
  return unwrap(await getApiClient().GET('/api/v1/vaccine-plan/products/{drugId}', { params: { path: { drugId }, query: planQuery(p) } })) as VaccinePlanDetail;
}

/** Excel xuất ĐÚNG bộ lọc đang xem (docs/DECISIONS.md #287). */
export async function exportVaccinePlan(p: PlanQueryParams, from: string, to: string): Promise<void> {
  await downloadFile(`/api/v1/vaccine-plan/export?${toQueryString({ ...planQuery(p), reserve: String(p.reserve) })}`, `nhu-cau-vac-xin-${from}-${to}.xlsx`);
}

export async function listVaccineEstimates(p: EstimateListParams): Promise<ListVaccineEstimatesResponse> {
  const query = { ...(p.branchId ? { branchId: p.branchId } : {}), ...(p.status ? { status: p.status } : {}) };
  return unwrap(await getApiClient().GET('/api/v1/vaccine-plan/estimates', { params: { query } })) as ListVaccineEstimatesResponse;
}

export async function getVaccineEstimate(id: string): Promise<VaccineEstimateDetail> {
  return unwrap(await getApiClient().GET('/api/v1/vaccine-plan/estimates/{id}', { params: { path: { id } } })) as VaccineEstimateDetail;
}

export async function createVaccineEstimate(body: CreateVaccineEstimateRequest): Promise<VaccineEstimateDetail> {
  return unwrap(await getApiClient().POST('/api/v1/vaccine-plan/estimates', { body })) as VaccineEstimateDetail;
}

export async function updateVaccineEstimate(id: string, body: UpdateVaccineEstimateRequest): Promise<VaccineEstimateDetail> {
  return unwrap(await getApiClient().PUT('/api/v1/vaccine-plan/estimates/{id}', { params: { path: { id } }, body })) as VaccineEstimateDetail;
}

export async function exportVaccineEstimate(e: Pick<VaccineEstimateDetail, 'id' | 'from' | 'to'>): Promise<void> {
  await downloadFile(`/api/v1/vaccine-plan/estimates/${e.id}/export`, `du-toan-vac-xin-${e.from}-${e.to}.xlsx`);
}

export async function createVaccinePlanOrders(body: CreateVaccinePlanOrdersRequest): Promise<CreateVaccinePlanOrdersResponse> {
  return unwrap(await getApiClient().POST('/api/v1/vaccine-plan/orders', { body })) as CreateVaccinePlanOrdersResponse;
}

/** Hai route theo quyền của chính màn đang dùng: Bán gói tiêm và Chỉ định tiêm. */
export async function getPackSaleAvailability(drugIds: readonly string[]): Promise<VaccineAvailability> {
  return unwrap(await getApiClient().GET('/api/v1/vaccine-plan/availability/pack-sale', { params: { query: { drugIds: drugIds.join(',') } } })) as VaccineAvailability;
}
export async function getOrderAvailability(drugIds: readonly string[]): Promise<VaccineAvailability> {
  return unwrap(await getApiClient().GET('/api/v1/vaccine-plan/availability/order', { params: { query: { drugIds: drugIds.join(',') } } })) as VaccineAvailability;
}
