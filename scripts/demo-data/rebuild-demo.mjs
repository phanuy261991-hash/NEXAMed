#!/usr/bin/env node
/**
 * DỰNG LẠI TOÀN BỘ môi trường dev có dữ liệu mẫu sạch (phòng khám nội khoa người lớn "Phòng khám Đa khoa Hòa Hưng") chỉ bằng MỘT lệnh:
 *   node scripts/demo-data/rebuild-demo.mjs --yes
 * ⚠ XOÁ SẠCH cơ sở dữ liệu dev (volume Postgres của docker-compose.yml gốc, cổng 5433) và thư mục lưu tệp `apps/api/storage`, rồi dựng lại từ đầu:
 * migration + danh mục gốc → công ty mới (`db:seed:pilot-tenant`) → nền (khoa, phòng, ca, nhân sự) → danh mục cận lâm sàng → 170 bệnh nhân người lớn, lịch hẹn, bệnh nhân khám HÔM NAY →
 * kho thuốc/vật tư → 4 bệnh nhân có hồ sơ khám cũ → xét nghiệm theo thời gian. Không dùng dữ liệu rải ngẫu nhiên kiểu "test": mọi tên, lý do khám, chẩn đoán đều là dữ liệu mẫu nhất quán.
 *
 * Yêu cầu: Docker đang chạy, đã `pnpm install` và `pnpm --filter @nexamed/api build` (API chạy từ `apps/api/dist`). Cuối cùng API chính chạy ở cổng 3001 và `apps/web/public/config.json`
 * (và `apps/web/dist/config.json` nếu có) trỏ vào công ty mới. Tài khoản: giamdoc, hoangnam, bs.thanhphong... mật khẩu `HoaHung@2026` (xem README.md).
 * Tuỳ chọn: --skip-labs bỏ bước xét nghiệm theo thời gian (cần API phụ có đồng hồ giả ở cổng 3002, mất vài phút).
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, openSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const API_DIR = join(ROOT, 'apps/api');
const WIN = process.platform === 'win32';
const API = 'http://localhost:3001/api/v1';
const PASSWORD = 'HoaHung@2026';
const TEMP_PASSWORD = 'Tam@HoaHung2026x';
const LOG_DIR = join(tmpdir(), 'nexamed-rebuild-demo');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const step = (t) => console.log(`\n==> ${t}`);

if (!process.argv.includes('--yes')) {
  console.log('Lệnh này XOÁ SẠCH cơ sở dữ liệu dev (Postgres cổng 5433) và apps/api/storage rồi dựng lại từ đầu.\nChạy lại với --yes để xác nhận: node scripts/demo-data/rebuild-demo.mjs --yes');
  process.exit(1);
}
mkdirSync(LOG_DIR, { recursive: true });

function run(cmd, args, { cwd = ROOT, env = {}, allowFail = false, quiet = false } = {}) {
  const res = spawnSync(cmd, args, { cwd, env: { ...process.env, ...env }, encoding: 'utf8', shell: WIN, maxBuffer: 64 * 1024 * 1024 });
  const out = `${res.stdout ?? ''}${res.stderr ?? ''}`;
  if (!quiet && out.trim()) console.log(out.trim().split('\n').slice(-6).join('\n'));
  if (res.status !== 0 && !allowFail) throw new Error(`Lệnh thất bại (${res.status}): ${cmd} ${args.join(' ')}\n${out.slice(-1500)}`);
  return { status: res.status, out };
}

function pidsOnPort(port) {
  if (WIN) {
    const { out } = run('netstat', ['-ano', '-p', 'tcp'], { quiet: true, allowFail: true });
    return [...new Set(out.split('\n').filter((l) => l.includes('LISTENING') && new RegExp(`:${port}\\s`).test(l)).map((l) => l.trim().split(/\s+/).pop()))].filter(Boolean);
  }
  const { out } = run('lsof', ['-ti', `tcp:${port}`], { quiet: true, allowFail: true });
  return out.split('\n').map((s) => s.trim()).filter(Boolean);
}
function stopPort(port) {
  for (const pid of pidsOnPort(port)) run(WIN ? 'taskkill' : 'kill', WIN ? ['/PID', pid, '/F'] : ['-9', pid], { quiet: true, allowFail: true });
}

async function waitFor(fn, label, tries = 60, every = 1500) {
  for (let i = 0; i < tries; i++) { try { if (await fn()) return; } catch { /* chờ tiếp */ } await sleep(every); }
  throw new Error(`Quá thời gian chờ: ${label}`);
}
const apiUp = (port) => async () => (await fetch(`http://localhost:${port}/api/v1/system/version`)).ok;

function startApi(port, name, extraArgs = [], extraEnv = {}) {
  const log = openSync(join(LOG_DIR, `${name}.log`), 'w');
  const child = spawn('node', [...extraArgs, 'dist/main.js'], { cwd: API_DIR, env: { ...process.env, NODE_ENV: 'production', PORT: String(port), COOKIE_SECURE: 'false', ...extraEnv }, detached: true, stdio: ['ignore', log, log], windowsHide: true });
  child.unref();
}

// ---------- 1. Xoá sạch ----------
step('Tắt API (cổng 3001, 3002)');
stopPort(3001); stopPort(3002);
step('Xoá cơ sở dữ liệu dev và dựng lại Postgres');
run('docker', ['compose', 'down', '-v']);
run('docker', ['compose', 'up', '-d']);
await waitFor(() => run('docker', ['exec', 'nexamed-postgres-1', 'pg_isready', '-U', 'nexamed', '-d', 'nexamed'], { quiet: true, allowFail: true }).status === 0, 'Postgres sẵn sàng');
step('Áp migration và danh mục gốc');
run('pnpm', ['--filter', '@nexamed/api', 'run', 'db:deploy']);
run('pnpm', ['--filter', '@nexamed/api', 'run', 'db:seed']);
const storage = join(API_DIR, 'storage');
if (existsSync(storage)) for (const f of readdirSync(storage)) rmSync(join(storage, f), { recursive: true, force: true });

// ---------- 2. Công ty mới ----------
step('Tạo công ty "Phòng khám Đa khoa Hòa Hưng" và quản trị hoangnam');
const created = run('pnpm', ['--filter', '@nexamed/api', 'run', 'db:seed:pilot-tenant'], { env: { TENANT_NAME: 'Phòng khám Đa khoa Hòa Hưng', ADMIN_USERNAME: 'hoangnam', ADMIN_FULL_NAME: 'Lê Hoàng Nam', ADMIN_PASSWORD: PASSWORD, TENANT_MODULES: 'lab,imaging' }, quiet: true });
const result = created.out.split('\n').find((l) => l.startsWith('NEXAMED_RESULT'));
if (!result) throw new Error('Không đọc được tenantId từ db:seed:pilot-tenant:\n' + created.out.slice(-800));
const tenantId = JSON.parse(result.replace('NEXAMED_RESULT', '').trim()).tenantId;
console.log('tenantId:', tenantId);

// ---------- 3. API và mật khẩu quản trị ----------
step('Bật API cổng 3001');
startApi(3001, 'api-3001');
await waitFor(apiUp(3001), 'API cổng 3001');
async function login(user, pass) { const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId, username: user, password: pass }) }); return (await r.json()).data; }
async function changePassword(token, current, next) { const r = await fetch(`${API}/auth/change-password`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ currentPassword: current, newPassword: next }) }); if (!r.ok) throw new Error('Đổi mật khẩu quản trị thất bại ' + r.status); }
// Mật khẩu ban đầu bắt buộc đổi: đổi sang mật khẩu tạm rồi đổi lại đúng HoaHung@2026 để mọi bộ dựng dùng chung một mật khẩu.
let session = await login('hoangnam', PASSWORD);
await changePassword(session.accessToken, PASSWORD, TEMP_PASSWORD);
session = await login('hoangnam', TEMP_PASSWORD);
await changePassword(session.accessToken, TEMP_PASSWORD, PASSWORD);

// ---------- 4. Bộ dựng dữ liệu mẫu ----------
const demoEnv = { DEMO_TENANT_ID: tenantId, DEMO_API: API };
const seed = (file, label, env = {}) => { step(label); run('node', [join('scripts/demo-data', file)], { env: { ...demoEnv, ...env } }); };
seed('seed-demo-base.mjs', 'Nền công ty: hồ sơ, tầng, khoa, phòng, ca, nhân sự, kho');
seed('seed-demo-paraclinical.mjs', 'Danh mục cận lâm sàng: xét nghiệm, siêu âm, X-quang, điện tim');
seed('seed-demo-clinic.mjs', 'Bệnh nhân người lớn, lịch hẹn, bệnh nhân khám hôm nay');
seed('seed-demo-pharmacy.mjs', 'Kho thuốc và vật tư, nhập kho');
seed('seed-demo-history.mjs', 'Bệnh nhân có hồ sơ khám cũ (dị ứng, bệnh nền, đơn thuốc)');

// ---------- 5. Xét nghiệm theo thời gian (API phụ có đồng hồ giả) ----------
if (!process.argv.includes('--skip-labs')) {
  step('Xét nghiệm theo thời gian (API phụ cổng 3002 có đồng hồ giả)');
  const clock = join(LOG_DIR, 'fake-clock.json');
  writeFileSync(clock, '{}');
  startApi(3002, 'api-3002', ['--require', join(ROOT, 'scripts/demo-data/fake-clock.cjs')], { FAKE_CLOCK_FILE: clock });
  await waitFor(apiUp(3002), 'API phụ cổng 3002');
  // Đăng nhập bị giới hạn 10 lần/phút/tài khoản: nếu bị chặn (429) thì chờ rồi chạy lại (script bỏ qua ngày đã dựng).
  for (let attempt = 1; attempt <= 4; attempt++) {
    const r = run('node', ['scripts/demo-data/seed-demo-labs.mjs'], { env: { DEMO_TENANT_ID: tenantId, DEMO_API: 'http://localhost:3002/api/v1', FAKE_CLOCK_FILE: clock }, quiet: true, allowFail: true });
    if (!/LỖI/.test(r.out)) { console.log(r.out.trim().split('\n').slice(-3).join('\n')); break; }
    if (attempt === 4) throw new Error('Bộ xét nghiệm theo thời gian vẫn lỗi sau 4 lần:\n' + r.out.slice(-800));
    console.log(`  (lần ${attempt} có lỗi, chờ 70 giây rồi chạy lại)`);
    await sleep(70_000);
  }
  stopPort(3002);
}

// ---------- 6. Trỏ giao diện web vào công ty mới ----------
step('Cập nhật cấu hình web');
for (const [file, base] of [[join(ROOT, 'apps/web/public/config.json'), { apiBaseUrl: 'http://localhost:3001' }], [join(ROOT, 'apps/web/dist/config.json'), { apiBaseUrl: '' }]]) {
  if (!existsSync(dirname(file))) continue;
  const current = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : base;
  writeFileSync(file, JSON.stringify({ ...current, tenantId }, null, 2) + '\n');
  console.log('Đã cập nhật', file.replace(ROOT, '.'));
}
console.log(`\nXONG. Công ty: Phòng khám Đa khoa Hòa Hưng (${tenantId}). API cổng 3001 đang chạy. Đăng nhập: giamdoc / ${PASSWORD} (toàn quyền), bs.thanhphong / ${PASSWORD} (bác sĩ).\nNhật ký API: ${LOG_DIR}`);
