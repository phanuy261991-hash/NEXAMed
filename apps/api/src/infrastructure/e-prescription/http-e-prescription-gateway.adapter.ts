import { Injectable } from '@nestjs/common';
import {
  parseGatewaySuccessMessage,
  type EPrescriptionGatewayEndpoint,
  type EPrescriptionGatewayPort,
  type EPrescriptionGatewayResult,
} from '@nexamed/core';
import { InteropHttpClient } from '../interop/interop-http.client';

/**
 * Adapter HTTP thật của cổng Đơn thuốc quốc gia (Quyết định 808/QĐ-BYT, docs/DECISIONS.md #242 GĐ3). Viết THEO TÀI LIỆU; CHƯA kiểm với cổng thật (chưa có môi trường thử, xem
 * `docs/product/prescription-interop-questions.md`) — chỉ kiểm bằng máy chủ giả trong test.
 *
 * Phần gọi HTTP, chống SSRF và không ghi nhật ký nội dung nằm ở `InteropHttpClient` (dùng chung với cổng tiêm chủng, #353).
 */
@Injectable()
export class HttpEPrescriptionGatewayAdapter implements EPrescriptionGatewayPort {
  constructor(private readonly http: InteropHttpClient) {}

  loginFacility(endpoint: EPrescriptionGatewayEndpoint, credential: { facilityCode: string; password: string }) {
    return this.postForToken(endpoint, '/api/auth/dang-nhap-co-so-kham-chua-benh', { ma_lien_thong_co_so_kham_chua_benh: credential.facilityCode, password: credential.password });
  }

  addDoctorToFacility(endpoint: EPrescriptionGatewayEndpoint, facilityToken: string, doctorCode: string) {
    return this.postForMessage(endpoint, '/api/v1/them-bac-si', { ma_lien_thong_bac_si: doctorCode }, facilityToken);
  }

  removeDoctorFromFacility(endpoint: EPrescriptionGatewayEndpoint, facilityToken: string, doctorCode: string) {
    return this.postForMessage(endpoint, '/api/v1/xoa-bac-si', { ma_lien_thong_bac_si: doctorCode }, facilityToken);
  }

  loginDoctor(endpoint: EPrescriptionGatewayEndpoint, credential: { doctorCode: string; facilityCode: string; password: string }) {
    return this.postForToken(endpoint, '/api/auth/dang-nhap-bac-si', {
      ma_lien_thong_bac_si: credential.doctorCode,
      ma_lien_thong_co_so_kham_chua_benh: credential.facilityCode,
      password: credential.password,
    });
  }

  submitPrescription(endpoint: EPrescriptionGatewayEndpoint, doctorToken: string, payload: Record<string, unknown>) {
    return this.postForMessage(endpoint, '/api/v1/gui-don-thuoc', payload, doctorToken);
  }

  private async postForToken(endpoint: EPrescriptionGatewayEndpoint, path: string, body: Record<string, unknown>): Promise<EPrescriptionGatewayResult<{ token: string }>> {
    const result = await this.http.post('Cổng đơn thuốc', endpoint, path, body);
    if (result.kind !== 'ok') return result;
    const token = result.body && typeof result.body === 'object' ? (result.body as Record<string, unknown>).token : undefined;
    if (typeof token !== 'string' || token.trim() === '') return { kind: 'unreachable', message: 'cổng trả phản hồi thành công nhưng không có token' };
    return { kind: 'ok', data: { token } };
  }

  private async postForMessage(endpoint: EPrescriptionGatewayEndpoint, path: string, body: Record<string, unknown>, token: string): Promise<EPrescriptionGatewayResult<{ message: string }>> {
    const result = await this.http.post('Cổng đơn thuốc', endpoint, path, body, `bearer ${token}`);
    if (result.kind !== 'ok') return result;
    return { kind: 'ok', data: { message: parseGatewaySuccessMessage(result.body) } };
  }
}
