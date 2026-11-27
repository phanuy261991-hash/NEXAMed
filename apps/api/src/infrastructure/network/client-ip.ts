import { readFileSync } from 'node:fs';
import { parseDefaultGateway, resolveClientIp } from '@nexamed/core';

/**
 * IP máy truy cập để GHI vào nhật ký (docs/DECISIONS.md #306 bổ sung). Cổng ra mặc định của container (Linux) chính là địa chỉ Docker thay cho mọi máy trạm khi đi qua cổng chuyển tiếp
 * (PC Windows Docker Desktop, NAS không có reverse proxy) — địa chỉ đó KHÔNG phải IP của máy người dùng nên ghi là "không xác định" (`null`). Máy chủ không phải Linux (máy dev
 * Windows) không có `/proc/net/route` nên giữ nguyên mọi IP. `UNKNOWN_CLIENT_IPS` (danh sách IP cách nhau bằng dấu phẩy) thêm các địa chỉ che IP khác nếu cần.
 */
let cached: readonly string[] | null = null;

export function dockerGatewayIps(): readonly string[] {
  if (cached) return cached;
  const ips: string[] = [];
  try {
    const gateway = parseDefaultGateway(readFileSync('/proc/net/route', 'utf8'));
    if (gateway) ips.push(gateway);
  } catch {
    // Không đọc được (không phải Linux): không biết cổng nào, giữ mọi IP.
  }
  for (const extra of (process.env.UNKNOWN_CLIENT_IPS ?? '').split(',')) {
    const ip = extra.trim();
    if (ip) ips.push(ip);
  }
  cached = ips;
  return ips;
}

/** IP dùng để ghi/hiển thị: IP thật hoặc `null` khi là cổng Docker. */
export function resolveAuditIp(ip: string | null | undefined): string | null {
  return resolveClientIp(ip, dockerGatewayIps());
}

/** Chỉ cho test: đặt danh sách cổng thay vì đọc `/proc`. Truyền `null` để đọc lại. */
export function setDockerGatewayIpsForTest(ips: readonly string[] | null): void {
  cached = ips;
}
