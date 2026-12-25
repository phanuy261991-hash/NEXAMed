import type { EPrescriptionGatewayEndpoint, EPrescriptionGatewayResult } from './e-prescription-gateway.port';

/**
 * Hệ thống tiêm chủng quốc gia (Quyết định 96/QĐ-PB, docs/DECISIONS.md #353). Dùng chung khuôn kết quả với cổng Đơn thuốc quốc gia: không ném lỗi, mọi sự cố trả về một nhánh.
 * CHƯA kiểm với hệ thống thật: tài liệu không nêu tên trường đăng nhập, tên trường token và định dạng lỗi.
 */
export interface ImmunizationGatewayPort {
  /** `POST /auth`. Token hiệu lực 6 giờ, hai lần lấy cách nhau ít nhất 15 phút. */
  login(endpoint: EPrescriptionGatewayEndpoint, credential: { username: string; password: string }): Promise<EPrescriptionGatewayResult<{ token: string }>>;
  /** `POST /doi_tuong_tiem`: thông tin đối tượng kèm một mũi tiêm. */
  submitVaccination(endpoint: EPrescriptionGatewayEndpoint, token: string, payload: Record<string, unknown>): Promise<EPrescriptionGatewayResult<{ message: string }>>;
}

export const IMMUNIZATION_GATEWAY_PORT = Symbol('IMMUNIZATION_GATEWAY_PORT');
