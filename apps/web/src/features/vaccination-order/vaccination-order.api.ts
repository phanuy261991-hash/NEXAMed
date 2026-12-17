import type {
  CancelVaccinationOrderItemRequest,
  GetVaccinationOrderResponse,
  SaveVaccinationOrderRequest,
  SignVaccinationOrderRequest,
  VaccinationQuickPackRequest,
} from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** Chỉ định tiêm ở màn khám (docs/DECISIONS.md #341 lát 4a). */

export async function getVaccinationOrders(encounterId: string): Promise<GetVaccinationOrderResponse> {
  return unwrap(await getApiClient().GET('/api/v1/encounters/{encounterId}/vaccination-orders', { params: { path: { encounterId } } })) as GetVaccinationOrderResponse;
}

export async function saveVaccinationDraft(encounterId: string, body: SaveVaccinationOrderRequest): Promise<GetVaccinationOrderResponse> {
  return unwrap(await getApiClient().PUT('/api/v1/encounters/{encounterId}/vaccination-orders/draft', { params: { path: { encounterId } }, body })) as GetVaccinationOrderResponse;
}

export async function signVaccinationDraft(encounterId: string, body: SignVaccinationOrderRequest): Promise<GetVaccinationOrderResponse> {
  return unwrap(await getApiClient().POST('/api/v1/encounters/{encounterId}/vaccination-orders/draft/sign', { params: { path: { encounterId } }, body })) as GetVaccinationOrderResponse;
}

export async function quickVaccinationPack(encounterId: string, body: VaccinationQuickPackRequest): Promise<GetVaccinationOrderResponse> {
  return unwrap(await getApiClient().POST('/api/v1/encounters/{encounterId}/vaccination-orders/quick-pack', { params: { path: { encounterId } }, body })) as GetVaccinationOrderResponse;
}

export async function cancelVaccinationItem(encounterId: string, orderId: string, itemId: string, body: CancelVaccinationOrderItemRequest): Promise<GetVaccinationOrderResponse> {
  return unwrap(
    await getApiClient().POST('/api/v1/encounters/{encounterId}/vaccination-orders/{orderId}/items/{itemId}/cancel', { params: { path: { encounterId, orderId, itemId } }, body }),
  ) as GetVaccinationOrderResponse;
}

/** Ghi nhật ký mỗi lần in phiếu chỉ định tiêm. */
export async function recordVaccinationOrderPrint(encounterId: string, orderId: string): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/encounters/{encounterId}/vaccination-orders/{orderId}/print', { params: { path: { encounterId, orderId } } }));
}
