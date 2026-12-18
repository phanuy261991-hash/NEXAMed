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

/** Dòng tiến trình Docker Compose ("Container … Created", "Network … Creating", dấu ✔/⠿) — không phải lỗi thật, bỏ khi chọn dòng báo lỗi. */
const DOCKER_PROGRESS_RE = /^\s*(?:[✔✓⠿#]|(?:Container|Network|Volume|Image)\s)/;

/** Chọn dòng lỗi có nghĩa từ kết quả lệnh hỏng: bỏ dòng tiến trình Docker; ảnh cũ chưa có script → câu tiếng Việt "nâng cấp trước". */
export function modulesErrorLine(stderr: string, stdout: string): string {
  const all = `${stderr}\n${stdout}`;
  if (/Missing script|ERR_PNPM_NO_SCRIPT|Command "db:set-tenant-modules" not found/i.test(all)) return 'bản đang chạy chưa có chức năng này, hãy nâng cấp hệ thống trước.';
  const lines = all
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '' && !DOCKER_PROGRESS_RE.test(l));
  return lines.pop() ?? 'lệnh chạy không thành công.';
}

/** `modules === undefined` = chỉ ĐỌC (không đổi gì); mảng (kể cả rỗng) = đặt đúng danh sách đó. Lỗi → ném thông điệp tiếng Việt cho giao diện. */
export async function runModulesScript(docker: DockerClient, tenantId: string, modules: ModulePackId[] | undefined): Promise<ModulesResult> {
  const result = await docker.compose(
    ['run', '--rm', '-T', '-e', 'TENANT_ID', '-e', 'TENANT_MODULES', '-e', 'TENANT_MODULES_ACTION', 'migrate', 'pnpm', 'run', 'db:set-tenant-modules'],
    { env: { TENANT_ID: tenantId, TENANT_MODULES: (modules ?? []).join(','), TENANT_MODULES_ACTION: modules === undefined ? 'show' : 'set' }, timeoutMs: 5 * 60_000 },
  );
  if (result.code !== 0) {
    throw new Error(`Không đọc/đổi được gói chức năng: ${modulesErrorLine(result.stderr, result.stdout)}`);
  }
  return parseSeedResult<ModulesResult>(result.stdout);
}
