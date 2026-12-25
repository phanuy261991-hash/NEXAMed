import { Injectable } from '@nestjs/common';
import { parseGatewayErrors, parseGatewaySuccessMessage, type EPrescriptionGatewayEndpoint, type EPrescriptionGatewayResult, type ImmunizationGatewayPort } from '@nexamed/core';
import { InteropHttpClient } from '../interop/interop-http.client';

const SYSTEM = 'Hệ thống tiêm chủng';
const TOKEN_KEYS = ['token', 'access_token', 'accessToken', 'id_token'];

const asObject = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Tài liệu không nêu tên trường token nên nhận các tên thường gặp, ở gốc hoặc trong `data`/`result`. */
function findToken(body: unknown): string | null {
  const root = asObject(body);
  if (!root) return null;
  for (const holder of [root, asObject(root.data), asObject(root.result)]) {
    for (const key of TOKEN_KEYS) {
      const value = holder?.[key];
      if (typeof value === 'string' && value.trim() !== '') return value.trim();
    }
  }
  return null;
}

/** Trả 200 nhưng thân báo thất bại (`success: false`). */
const saysFailed = (body: unknown): boolean => asObject(body)?.success === false;

/**
 * Hệ thống tiêm chủng quốc gia (Quyết định 96/QĐ-PB, docs/DECISIONS.md #353). Viết THEO TÀI LIỆU, chỉ kiểm bằng máy chủ giả. Tên hai trường đăng nhập (`username`, `password`) là
 * giả định vì tài liệu không ghi: nếu sai, "Kiểm tra kết nối" sẽ thất bại nên công tắc gửi thật vẫn khoá và không có dữ liệu bệnh nhân nào đi ra.
 */
@Injectable()
export class HttpImmunizationGatewayAdapter implements ImmunizationGatewayPort {
  constructor(private readonly http: InteropHttpClient) {}

  async login(endpoint: EPrescriptionGatewayEndpoint, credential: { username: string; password: string }): Promise<EPrescriptionGatewayResult<{ token: string }>> {
    const result = await this.http.post(SYSTEM, endpoint, '/auth', credential);
    if (result.kind !== 'ok') return result;
    if (saysFailed(result.body)) return { kind: 'rejected', status: 200, errors: parseGatewayErrors(result.body) };
    const token = findToken(result.body);
    return token ? { kind: 'ok', data: { token } } : { kind: 'unreachable', message: 'hệ thống trả phản hồi thành công nhưng không có token' };
  }

  async submitVaccination(endpoint: EPrescriptionGatewayEndpoint, token: string, payload: Record<string, unknown>): Promise<EPrescriptionGatewayResult<{ message: string }>> {
    const result = await this.http.post(SYSTEM, endpoint, '/doi_tuong_tiem', payload, `Bearer ${token}`);
    if (result.kind !== 'ok') return result;
    if (saysFailed(result.body)) return { kind: 'rejected', status: 200, errors: parseGatewayErrors(result.body) };
    return { kind: 'ok', data: { message: parseGatewaySuccessMessage(result.body) } };
  }
}
