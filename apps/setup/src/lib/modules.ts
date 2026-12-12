/**
 * "Cấu hình gói" (docs/DECISIONS.md #341): xem và đổi "gói chức năng bổ sung" của công ty ĐÃ CÀI, không cài lại, không đụng dữ liệu. Chạy script `db:set-tenant-modules` trong container `migrate`
 * (cùng cách bước "Tạo phòng khám" gọi `db:seed:pilot-tenant`). Chỉ có ở LAN/VPS: SaaS không có `tenantId` trong `config.json` (nhà vận hành bật gói theo từng công ty ở khu quản trị).
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { DockerClient } from './docker';
import { parseSeedResult } from './install';
import type { ModulePackId } from './validators';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Mã công ty trong `config.json` (chỉ LAN/VPS đã cài xong); `null` khi chưa cài, đang SaaS hoặc còn mã giữ chỗ. */
export async function readInstalledTenantId(workDir: string): Promise<string | null> {
  try {
    const config = JSON.parse(await readFile(join(workDir, 'config.json'), 'utf8')) as { tenantId?: unknown };
    return typeof config.tenantId === 'string' && UUID_RE.test(config.tenantId) ? config.tenantId : null;
  } catch {
    return null;
  }
}

export interface ModulesResult {
  before: ModulePackId[];
  after: ModulePackId[];
}

/** `modules === undefined` = chỉ ĐỌC (không đổi gì); mảng (kể cả rỗng) = đặt đúng danh sách đó. Lỗi → ném thông điệp tiếng Việt cho giao diện. */
export async function runModulesScript(docker: DockerClient, tenantId: string, modules: ModulePackId[] | undefined): Promise<ModulesResult> {
  const result = await docker.compose(
    ['run', '--rm', '-T', '-e', 'TENANT_ID', '-e', 'TENANT_MODULES', '-e', 'TENANT_MODULES_ACTION', 'migrate', 'pnpm', 'run', 'db:set-tenant-modules'],
    { env: { TENANT_ID: tenantId, TENANT_MODULES: (modules ?? []).join(','), TENANT_MODULES_ACTION: modules === undefined ? 'show' : 'set' }, timeoutMs: 5 * 60_000 },
  );
  if (result.code !== 0) {
    const last = (result.stderr || result.stdout).trim().split(/\r?\n/).pop() ?? '';
    throw new Error(`Không đọc/đổi được gói chức năng: ${last}`);
  }
  return parseSeedResult<ModulesResult>(result.stdout);
}
