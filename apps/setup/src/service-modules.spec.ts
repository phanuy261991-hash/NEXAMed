import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DockerClient } from './lib/docker';
import { modulesErrorLine, readInstalledTenantId } from './lib/modules';
import { SetupService } from './service';
import { FakeShell, type Handler, psJson } from './testing/fake-shell';

/** "Cấu hình gói" (docs/DECISIONS.md #341): xem/đổi gói chức năng bổ sung của hệ thống đã cài, qua script `db:set-tenant-modules` trong container `migrate`. */

const TENANT = '11111111-2222-3333-4444-555555555555';
let workDir: string;
beforeEach(async () => {
  workDir = await mkdtemp(join(tmpdir(), 'nexamed-svc-mods-'));
  await mkdir(join(workDir, 'images'));
  for (const r of ['api', 'web', 'backup']) await writeFile(join(workDir, 'images', `nexamed-${r}-0.9.6.tar.gz`), 'x');
});
afterEach(async () => {
  await rm(workDir, { recursive: true, force: true });
});

async function installed(config: object | null = { apiBaseUrl: '', tenantId: TENANT }) {
  await writeFile(join(workDir, '.env'), 'NEXAMED_VERSION=0.9.6\n');
  if (config) await writeFile(join(workDir, 'config.json'), JSON.stringify(config));
}

/** CSDL giả có trạng thái: lưu danh sách gói; lệnh `show` chỉ đọc, `set` ghi theo biến môi trường truyền vào. */
function makeService(extra: Handler[] = []) {
  let enabled: string[] = [];
  const shell = new FakeShell([
    ...extra,
    (c) => (c.line.includes(' ps --all --format json') ? { stdout: psJson([{ Service: 'api', Health: 'healthy' }]) } : undefined),
    (c) => {
      if (!c.line.includes('db:set-tenant-modules')) return undefined;
      const before = [...enabled];
      if (c.options?.env?.TENANT_MODULES_ACTION === 'set') enabled = (c.options.env.TENANT_MODULES ?? '').split(',').filter(Boolean);
      return { stdout: `noise\nNEXAMED_RESULT ${JSON.stringify({ tenantId: c.options?.env?.TENANT_ID, before, after: enabled })}\n` };
    },
  ]);
  const docker = new DockerClient(shell, { workDir, hostInstallDir: '/c/NEXAMed', probeImage: 'nexamed-setup:0.9.6' }, async () => undefined);
  const service = new SetupService({ workDir, hostInstallDir: '/c/NEXAMed', hostIps: ['192.168.1.50'], setupVersion: '0.9.6', hostInstallDirDisplay: 'C:\\NEXAMed' }, docker, { sleep: async () => undefined });
  return { service, shell, current: () => enabled };
}
const scriptCalls = (shell: FakeShell) => shell.calls.filter((c) => c.line.includes('db:set-tenant-modules'));

describe('readInstalledTenantId', () => {
  it('đọc mã công ty hợp lệ; thiếu file, sai JSON, không có mã hoặc mã không phải UUID → null', async () => {
    expect(await readInstalledTenantId(workDir)).toBeNull();
    await writeFile(join(workDir, 'config.json'), '{hỏng');
    expect(await readInstalledTenantId(workDir)).toBeNull();
    await writeFile(join(workDir, 'config.json'), JSON.stringify({ apiBaseUrl: '' }));
    expect(await readInstalledTenantId(workDir)).toBeNull();
    await writeFile(join(workDir, 'config.json'), JSON.stringify({ tenantId: 'khong-phai-uuid' }));
    expect(await readInstalledTenantId(workDir)).toBeNull();
    await writeFile(join(workDir, 'config.json'), JSON.stringify({ tenantId: TENANT }));
    expect(await readInstalledTenantId(workDir)).toBe(TENANT);
  });
});

describe('SetupService — Cấu hình gói', () => {
  it('chưa cài hệ thống hoặc kiểu SaaS (config.json không có tenantId): không áp dụng, KHÔNG gọi script', async () => {
    const { service, shell } = makeService();
    expect(await service.modulesView()).toEqual({ available: false, enabled: [], error: null, upgradeTo: null });
    await installed({ apiBaseUrl: '' });
    expect(await service.modulesView()).toEqual({ available: false, enabled: [], error: null, upgradeTo: null });
    expect(await service.applyModules(['vaccination'])).toMatchObject({ ok: false });
    expect(scriptCalls(shell)).toHaveLength(0);
  });

  it('xem: chạy script ở chế độ CHỈ ĐỌC với đúng mã công ty, không ghi gì', async () => {
    await installed();
    const { service, shell, current } = makeService();
    expect(await service.modulesView()).toEqual({ available: true, enabled: [], error: null, upgradeTo: null });
    const [call] = scriptCalls(shell);
    expect(call!.options?.env).toMatchObject({ TENANT_ID: TENANT, TENANT_MODULES_ACTION: 'show' });
    expect(call!.line).toMatch(/-e TENANT_ID -e TENANT_MODULES -e TENANT_MODULES_ACTION migrate pnpm run db:set-tenant-modules/);
    expect(current()).toEqual([]);
  });

  it('đổi: bật rồi tắt hết (danh sách rỗng hợp lệ), kết quả trả về là danh sách sau khi đổi', async () => {
    await installed();
    const { service, shell, current } = makeService();
    expect(await service.applyModules(['vaccination'])).toEqual({ ok: true, enabled: ['vaccination'] });
    expect(scriptCalls(shell)[0]!.options?.env).toMatchObject({ TENANT_ID: TENANT, TENANT_MODULES: 'vaccination', TENANT_MODULES_ACTION: 'set' });
    expect((await service.modulesView()).enabled).toEqual(['vaccination']);
    expect(await service.applyModules([])).toEqual({ ok: true, enabled: [] });
    expect(current()).toEqual([]);
    expect(await service.applyModules(undefined)).toEqual({ ok: true, enabled: [] });
  });

  it('từ chối đầu vào sai TRƯỚC khi chạm Docker: mã lạ, trùng, không phải mảng', async () => {
    await installed();
    const { service, shell } = makeService();
    for (const bad of [['khong-co'], ['vaccination', 'vaccination'], 'vaccination', { 0: 'vaccination' }]) {
      expect(await service.applyModules(bad)).toMatchObject({ ok: false, error: expect.stringMatching(/gói chức năng/) });
    }
    expect(scriptCalls(shell)).toHaveLength(0);
  });

  it('script lỗi: trả thông điệp tiếng Việt (không ném, không lộ mã thô); đọc lỗi vẫn báo available để giao diện hiện "Thử lại"', async () => {
    await installed();
    const { service } = makeService([(c) => (c.line.includes('db:set-tenant-modules') ? { code: 1, stderr: '✗ Đổi gói chức năng thất bại: Không tìm thấy công ty với TENANT_ID này.' } : undefined)]);
    const view = await service.modulesView();
    expect(view).toMatchObject({ available: true, enabled: [] });
    expect(view.error).toContain('Không tìm thấy công ty');
    const applied = await service.applyModules(['vaccination']);
    expect(applied).toMatchObject({ ok: false });
    if (!applied.ok) expect(applied.error).toContain('Không tìm thấy công ty');
  });

  it('script không in dòng kết quả: báo lỗi chung chứ không treo', async () => {
    await installed();
    const { service } = makeService([(c) => (c.line.includes('db:set-tenant-modules') ? { stdout: 'không có kết quả' } : undefined)]);
    const view = await service.modulesView();
    expect(view.available).toBe(true);
    expect(view.error).toBeTruthy();
  });

  it('gói mới đã chép đè nhưng CHƯA nâng cấp: không chạy script bằng ảnh cũ, nhắc nâng cấp trước (lỗi thật 18/12/2026)', async () => {
    await installed();
    await writeFile(join(workDir, '.env'), 'NEXAMED_VERSION=0.9.5\n');
    const { service, shell } = makeService();
    expect(await service.modulesView()).toEqual({ available: false, enabled: [], error: null, upgradeTo: '0.9.6' });
    expect(await service.applyModules(['vaccination'])).toEqual({ ok: false, error: 'Nâng cấp lên NEXAMed 0.9.6 xong rồi mới đổi gói chức năng.' });
    expect(scriptCalls(shell)).toHaveLength(0);
  });

  it('lệnh hỏng: bỏ dòng tiến trình Docker, lấy đúng dòng lỗi; ảnh cũ thiếu script → nhắc nâng cấp', () => {
    const progress = 'Container nexamed-onprem-test-migrate-run-5970cc1f3261 Creating\nContainer nexamed-onprem-test-migrate-run-5970cc1f3261 Created\n';
    expect(modulesErrorLine(`${progress}ERR_PNPM_NO_SCRIPT  Missing script: db:set-tenant-modules\n`, '')).toBe('bản đang chạy chưa có chức năng này, hãy nâng cấp hệ thống trước.');
    expect(modulesErrorLine(`Lỗi: không kết nối được CSDL\n${progress}`, '')).toBe('Lỗi: không kết nối được CSDL');
    expect(modulesErrorLine(progress, '')).toBe('lệnh chạy không thành công.');
  });

  it('đang có việc chạy dở thì không cho đổi gói', async () => {
    await installed();
    const { service } = makeService();
    // Một việc đang chạy giữ job ở trạng thái running.
    (service as unknown as { job: { view: () => { state: string } } }).job = { view: () => ({ state: 'running' }) };
    expect(await service.applyModules(['vaccination'])).toEqual({ ok: false, error: 'Đang chạy, vui lòng chờ.' });
  });
});
