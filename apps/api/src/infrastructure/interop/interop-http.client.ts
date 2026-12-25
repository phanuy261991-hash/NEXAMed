import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { parseGatewayErrors, type EPrescriptionGatewayEndpoint, type EPrescriptionGatewayResult } from '@nexamed/core';
import type { Env } from '../../config/env.schema';

const MAX_RESPONSE_BYTES = 1_000_000;

/** IPv4 riêng/loopback/link-local (kể cả dải metadata đám mây 169.254.x.x) và các tên máy nội bộ phổ biến. */
function isInternalHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h === '0.0.0.0') return true;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  // IPv6 dạng chữ: loopback, unique-local (fc00::/7), link-local (fe80::/10), IPv4-mapped.
  if (h.includes(':')) return h === '::1' || h === '::' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || h.startsWith('::ffff:');
  return false;
}

/**
 * Gọi HTTP tới các hệ thống quốc gia (đơn thuốc #242, tiêm chủng #353): một lần POST JSON, trả kết quả chuẩn hoá, không bao giờ ném lỗi. `system` = tên hệ thống trong nhật ký.
 *
 * An toàn: địa chỉ cổng do quản trị phòng khám đặt nên ở chế độ SaaS (nhiều công ty chung máy chủ) TỪ CHỐI địa chỉ không phải https hoặc trỏ tới máy nội bộ/IP riêng (chống SSRF);
 * chế độ một công ty cho phép máy cục bộ để thử. Chưa chống DNS rebinding (tên miền công khai trỏ về IP riêng) — ghi nhận, xử lý khi triển khai SaaS thật. KHÔNG ghi nhật ký nội dung
 * yêu cầu/phản hồi (có mật khẩu, token, dữ liệu bệnh nhân) — chỉ ghi đường dẫn, mã trạng thái, thời gian. Không bao giờ ném lỗi ra ngoài.
 */
@Injectable()
export class InteropHttpClient {
  private readonly logger = new Logger(InteropHttpClient.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  /** Một lần POST JSON; trả `ok` kèm body đã parse hoặc một nhánh lỗi chuẩn hoá. */
  async post(
    system: string,
    endpoint: EPrescriptionGatewayEndpoint,
    path: string,
    body: Record<string, unknown>,
    /** Nguyên giá trị header Authorization: đơn thuốc dùng `bearer` chữ thường, tiêm chủng dùng `Bearer`, đúng theo tài liệu từng hệ thống. */
    authorization?: string,
  ): Promise<{ kind: 'ok'; body: unknown } | Exclude<EPrescriptionGatewayResult<never>, { kind: 'ok' }>> {
    const blocked = this.checkEndpoint(endpoint.baseUrl);
    if (blocked) return { kind: 'unreachable', message: blocked };

    const startedAt = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(1000, endpoint.timeoutMs));
    try {
      const response = await fetch(`${endpoint.baseUrl}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(authorization ? { Authorization: authorization } : {}) },
        body: JSON.stringify(body),
        signal: controller.signal,
        redirect: 'error',
      });
      const text = await this.readLimited(response);
      let parsed: unknown;
      try {
        parsed = text === '' ? undefined : JSON.parse(text);
      } catch {
        parsed = undefined;
      }
      this.logger.log(`${system} ${path} → ${response.status} (${Date.now() - startedAt} ms)`);
      if (response.ok) return { kind: 'ok', body: parsed };
      if (response.status === 401) return { kind: 'unauthorized', errors: parseGatewayErrors(parsed) };
      if (response.status === 429 || response.status >= 500) return { kind: 'unreachable', message: `cổng quá tải hoặc lỗi (mã ${response.status})` };
      return { kind: 'rejected', status: response.status, errors: parseGatewayErrors(parsed) };
    } catch (err) {
      const timedOut = controller.signal.aborted;
      this.logger.warn(`${system} ${path} lỗi kết nối (${timedOut ? 'hết thời gian chờ' : err instanceof Error ? err.name : 'không rõ'}, ${Date.now() - startedAt} ms)`);
      return { kind: 'unreachable', message: timedOut ? `hết thời gian chờ ${Math.round(endpoint.timeoutMs / 1000)} giây` : 'lỗi kết nối mạng' };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Đọc thân phản hồi nhưng không quá giới hạn (chống phản hồi khổng lồ). */
  private async readLimited(response: Response): Promise<string> {
    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_RESPONSE_BYTES) return '';
    return new TextDecoder().decode(buffer);
  }

  /** `null` nếu được phép gọi; ngược lại là lý do (tiếng Việt). Chế độ SaaS chặn http và máy nội bộ. */
  private checkEndpoint(baseUrl: string): string | null {
    let url: URL;
    try {
      url = new URL(baseUrl);
    } catch {
      return 'địa chỉ máy chủ không hợp lệ';
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'địa chỉ máy chủ không hợp lệ';
    if (this.config.get('DEPLOYMENT_MODE', { infer: true }) === 'saas' && (url.protocol !== 'https:' || isInternalHost(url.hostname))) {
      return 'địa chỉ không được phép ở chế độ dùng chung, chỉ https tới máy chủ công khai';
    }
    return null;
  }
}
