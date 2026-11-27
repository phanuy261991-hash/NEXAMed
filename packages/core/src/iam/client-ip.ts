/**
 * Địa chỉ máy truy cập trung thực cho nhật ký (docs/DECISIONS.md #306 bổ sung). Khi chạy sau cổng chuyển tiếp của Docker (PC Windows Docker Desktop, NAS không có reverse proxy),
 * MỌI máy trạm đều hiện là địa chỉ cổng mạng của Docker (ví dụ 172.20.0.1). Ghi địa chỉ đó như thể là IP của máy là SAI, nên nhận ra nó (trùng cổng ra mặc định của container)
 * và coi là "không xác định" (`null`). Địa chỉ thật (đi qua reverse proxy có gắn `X-Forwarded-For`, hoặc Docker Engine trên Linux giữ nguyên nguồn) không trùng nên được giữ.
 */

/** `::ffff:172.20.0.1` (IPv4 bọc trong IPv6) → `172.20.0.1`; chuỗi rỗng → `null`. */
export function normalizeIpText(ip: string | null | undefined): string | null {
  const text = ip?.trim();
  if (!text) return null;
  return text.toLowerCase().startsWith('::ffff:') ? text.slice(7) : text;
}

/** Cổng ra mặc định (IPv4) từ nội dung `/proc/net/route` của Linux; không có dòng nào hợp lệ thì `null`. Trường Gateway là số thập lục phân little-endian. */
export function parseDefaultGateway(routeFile: string): string | null {
  for (const line of routeFile.split('\n').slice(1)) {
    const fields = line.trim().split(/\s+/);
    const destination = fields[1];
    const gateway = fields[2];
    if (destination !== '00000000' || !gateway || !/^[0-9A-Fa-f]{8}$/.test(gateway) || gateway === '00000000') continue;
    const bytes = [0, 2, 4, 6].map((i) => parseInt(gateway.slice(i, i + 2), 16));
    return bytes.reverse().join('.');
  }
  return null;
}

/** Giữ IP thật; trả `null` khi IP trống hoặc chính là một trong các địa chỉ cổng Docker (`gatewayIps`). */
export function resolveClientIp(ip: string | null | undefined, gatewayIps: readonly string[]): string | null {
  const normalized = normalizeIpText(ip);
  if (normalized === null) return null;
  return gatewayIps.includes(normalized) ? null : normalized;
}
