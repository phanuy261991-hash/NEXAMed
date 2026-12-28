import type {
  ControlledDrugReturnDetail,
  CreateControlledDrugReturnRequest,
  DestroyControlledDrugReturnRequest,
  ListControlledDrugReturnsQuery,
  ListControlledDrugReturnsResponse,
  ListReturnablePrescriptionsResponse,
  ReturnablePrescriptionDetail,
} from '@nexamed/shared';
import { downloadFile, getApiClient, unwrap } from '../../shared/api/client';

// "Thuốc nhận lại" (Phụ lục VI, Thông tư 26/2025).

export async function getControlledDrugReturns(query: ListControlledDrugReturnsQuery): Promise<ListControlledDrugReturnsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/inventory/controlled-returns', { params: { query } })) as ListControlledDrugReturnsResponse;
}

export async function getControlledDrugReturn(id: string): Promise<ControlledDrugReturnDetail> {
  return unwrap(await getApiClient().GET('/api/v1/inventory/controlled-returns/{id}', { params: { path: { id } } })) as ControlledDrugReturnDetail;
}

export async function getReturnablePrescriptions(q: string | undefined): Promise<ListReturnablePrescriptionsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/inventory/controlled-returns/prescriptions', { params: { query: { q } } })) as ListReturnablePrescriptionsResponse;
}

export async function getReturnablePrescription(prescriptionId: string): Promise<ReturnablePrescriptionDetail> {
  return unwrap(await getApiClient().GET('/api/v1/inventory/controlled-returns/prescriptions/{prescriptionId}', { params: { path: { prescriptionId } } })) as ReturnablePrescriptionDetail;
}

export async function createControlledDrugReturn(body: CreateControlledDrugReturnRequest): Promise<ControlledDrugReturnDetail> {
  return unwrap(await getApiClient().POST('/api/v1/inventory/controlled-returns', { body })) as ControlledDrugReturnDetail;
}

export async function destroyControlledDrugReturn(id: string, body: DestroyControlledDrugReturnRequest): Promise<ControlledDrugReturnDetail> {
  return unwrap(await getApiClient().POST('/api/v1/inventory/controlled-returns/{id}/destroy', { params: { path: { id } }, body })) as ControlledDrugReturnDetail;
}

export async function exportControlledDrugReturns(query: Omit<ListControlledDrugReturnsQuery, 'cursor' | 'limit'>): Promise<void> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
  await downloadFile(`/api/v1/inventory/controlled-returns/export?${params.toString()}`, 'so-thuoc-nhan-lai.xlsx');
}
