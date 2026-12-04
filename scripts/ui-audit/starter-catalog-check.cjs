/* global require, process, console, __dirname */
// KIỂM DỮ LIỆU MẪU BAN ĐẦU CHO DANH MỤC NHỎ của công ty MỚI (docs/DECISIONS.md #326) bằng Chrome thật qua IP LAN HTTP.
// Kiểm: 11 danh mục hiện đúng số dòng/tên ở đúng màn hình; Hình thức điều trị KHÔNG có dòng; Loại thu chi đủ chiều thu/chi;
// Loại mẫu bệnh phẩm có màu nắp; Học vị/Chức danh có trong form tài khoản; thêm rồi ẩn một dòng được; công ty khác không thấy dòng của công ty này.
// Chuẩn bị: hai công ty MỚI (db:seed:pilot-tenant) trong một CSDL TẠM — KHÔNG chạy trên công ty đang dùng (kịch bản tạo dòng KIEMDM, danh mục không cho xoá).
//   API:  PORT=3011 node apps/api/dist/main.js        Vite: VITE_DEV_API_PROXY=http://localhost:3011 pnpm exec vite --host 0.0.0.0 --port 5174
// Chạy: UI_AUDIT_TENANT_A=<id> UI_AUDIT_TENANT_B=<id> UI_AUDIT_USER_A=starter.admin UI_AUDIT_USER_B=starterb.admin UI_AUDIT_PASS=... \
//       PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core node scripts/ui-audit/starter-catalog-check.cjs
// Biến khác: UI_AUDIT_WEB (mặc định http://<IPv4 LAN>:5174), UI_AUDIT_OUT (thư mục ảnh chụp, KHÔNG để trong repo), CHROME_PATH.
const os = require('os');
const path = require('path');
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((infos) => infos ?? []).filter((i) => i.family === 'IPv4' && !i.internal);
  const rank = (a) => (/^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(a) ? 2 : 9);
  return all.map((i) => i.address).filter((a) => rank(a) < 9).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
const ip = lanIPv4();
const WEB = process.env.UI_AUDIT_WEB || (ip ? `http://${ip}:5174` : null);
const TENANT_A = process.env.UI_AUDIT_TENANT_A;
const TENANT_B = process.env.UI_AUDIT_TENANT_B;
const PASS = process.env.UI_AUDIT_PASS;
const PASS_A = process.env.UI_AUDIT_PASS_A || PASS; // lần chạy sau, tài khoản đã đổi mật khẩu thì đặt mật khẩu mới ở đây
const PASS_B = process.env.UI_AUDIT_PASS_B || PASS;
const USER_A = process.env.UI_AUDIT_USER_A || 'starter.admin';
const USER_B = process.env.UI_AUDIT_USER_B || 'starterb.admin';
if (!WEB || !TENANT_A || !TENANT_B || !PASS) {
  console.error('Thiếu UI_AUDIT_TENANT_A / UI_AUDIT_TENANT_B / UI_AUDIT_PASS (hoặc không tìm thấy IP LAN).');
  process.exit(2);
}
const NEW_PASS = process.env.UI_AUDIT_NEW_PASS || 'NhaThuoc#2026Ab';
let passwordChanged = 0;
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'starter-catalog-check');
fs.mkdirSync(OUT, { recursive: true });

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}

// Danh mục cần kiểm: đường dẫn, nhãn pill, số dòng mong đợi, vài tên mẫu phải có.
const PANES = [
  { route: '/admin/catalog', pill: 'Nguồn khách hàng', count: 13, names: ['Khách vãng lai (Tự đến)', 'Facebook (Fanpage / Quảng cáo)', 'Hotline / Tổng đài tư vấn'] },
  { route: '/admin/catalog', pill: 'Loại tiếp nhận', count: 4, names: ['Khám mới', 'Tái khám', 'Khám theo hẹn', 'Khám sức khoẻ'] },
  { route: '/admin/catalog', pill: 'Hình thức khám', count: 15, names: ['Khám mới (Khám lần đầu)', 'Khám Bảo hiểm y tế (BHYT)', 'Khám chuyên khoa'] },
  { route: '/admin/catalog', pill: 'Lý do ưu tiên', count: 12, names: [] },
  // 11 = 3 dòng hệ thống có sẵn ở mọi công ty (Tạm ứng bệnh nhân, Thanh toán công nợ NCC, NCC hoàn tiền) + 8 dòng mẫu.
  { route: '/admin/catalog', pill: 'Loại thu chi', count: 11, names: ['Tiền điện', 'Tiền nước', 'Vệ sinh và rác thải y tế', 'Thu khác', 'Tạm ứng bệnh nhân'] },
  { route: '/admin/catalog', pill: 'Hình thức điều trị', count: 0, names: [] },
  { route: '/admin/catalog-organization', pill: 'Học vị/Học hàm', count: 10, names: [] },
  { route: '/admin/catalog-organization', pill: 'Chức danh', count: 11, names: [] },
  { route: '/admin/catalog-paraclinical', pill: 'Mẫu bệnh phẩm', count: 8, names: [] },
  { route: '/admin/catalog-warehouse', pill: 'Hãng sản xuất', count: 120, names: [] },
  { route: '/admin/catalog-warehouse', pill: 'Nước sản xuất', count: 12, names: [] },
  { route: '/admin/catalog-warehouse', pill: 'Vị trí lưu kho', count: 4, names: ['Kệ thuốc', 'Kệ vật tư', 'Tủ lạnh', 'Tủ thuốc kiểm soát đặc biệt'] },
];

async function login(browser, tenantId, username, password) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const issues = { pageErrors: [], server5xx: [] };
  page.on('pageerror', (e) => issues.pageErrors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 500) issues.server5xx.push(`${r.status()} ${new URL(r.url()).pathname}`);
  });
  // Cấu hình giống gói on-prem: `apiBaseUrl` rỗng = cùng nguồn gốc (Vite phụ proxy `/api`).
  await page.route('**/config.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId }) }));
  await page.goto(WEB + '/login');
  await page.fill('#username', username);
  await page.fill('#password', password);
  await page.press('#password', 'Enter');
  // Tài khoản quản trị của công ty mới bắt buộc đổi mật khẩu NGAY trên thẻ đăng nhập (#305) — đi qua bước đó như người dùng thật.
  const setPassword = page.locator('#login-set-new');
  const reachedApp = page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 }).then(() => 'app');
  const askedNewPassword = setPassword.waitFor({ timeout: 20000 }).then(() => 'set');
  if ((await Promise.race([reachedApp, askedNewPassword])) === 'set') {
    await setPassword.fill(NEW_PASS);
    await page.locator('#login-set-confirm').fill(NEW_PASS);
    await page.press('#login-set-confirm', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    passwordChanged++;
  }
  return { ctx, page, issues };
}

async function openPane(page, route, pill) {
  const current = new URL(page.url()).pathname;
  if (current !== route) await page.goto(WEB + route);
  try {
    await page.getByRole('button', { name: pill, exact: true }).click({ timeout: 45000 });
  } catch (e) {
    await page.screenshot({ path: path.join(OUT, 'loi-mo-pill.png') }).catch(() => {});
    throw e;
  }
  // Chờ bảng hoặc khung rỗng của pill vừa chọn (bảng cũ của pill trước bị thay khi đổi pill).
  await page.waitForFunction(() => !document.querySelector('.animate-pulse'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
}

const rowCount = (page) => page.locator('table tbody tr').count();

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const env = { A: await login(browser, TENANT_A, USER_A, PASS_A) };
  const { page, issues } = env.A;
  const secure = await page.evaluate(() => window.isSecureContext);
  check('đang ở ngữ cảnh KHÔNG bảo mật (HTTP qua IP LAN)', secure === false, page.url());

  // 1) Số dòng + tên mẫu ở từng màn hình
  for (const p of PANES) {
    await openPane(page, p.route, p.pill);
    if (p.count === 0) {
      const empty = await page.getByText('Không tìm thấy mục nào').count();
      check(`${p.pill}: KHÔNG có dòng nào (chờ danh mục Bộ Y tế)`, (await rowCount(page)) === 0 && empty > 0);
      continue;
    }
    const n = await rowCount(page);
    const text = await page.locator('table tbody').innerText();
    const missing = p.names.filter((name) => !text.includes(name));
    check(`${p.pill}: ${p.count} dòng`, n === p.count, `thấy ${n}`);
    if (p.names.length) check(`${p.pill}: có đủ tên mẫu`, missing.length === 0, missing.join(' | '));
    await page.screenshot({ path: path.join(OUT, `${p.pill.replace(/[^\p{L}\d]+/gu, '-')}.png`) });
  }

  // 2) Loại thu chi: 8 dòng mẫu (mã TC…) = 7 chi + 1 thu; dòng hệ thống (không có chiều) hiện như cũ
  await openPane(page, '/admin/catalog', 'Loại thu chi');
  const tcRows = page.locator('table tbody tr', { has: page.locator('td', { hasText: /^TC\d{5}$/ }) });
  const tcN = await tcRows.count();
  const thu = await tcRows.filter({ hasText: 'Thu tiền' }).count();
  const chi = await tcRows.filter({ hasText: 'Chi tiền' }).count();
  check('Loại thu chi: 8 dòng mẫu = 7 chi + 1 thu', tcN === 8 && chi === 7 && thu === 1, `mẫu=${tcN} chi=${chi} thu=${thu}`);

  // 3) Loại mẫu bệnh phẩm: mọi dòng có màu nắp ống
  await openPane(page, '/admin/catalog-paraclinical', 'Mẫu bệnh phẩm');
  const hasNoColor = await page.getByText('Chưa khai').count();
  check('Mẫu bệnh phẩm: mọi dòng có màu nắp ống', hasNoColor === 0, `${hasNoColor} dòng "Chưa khai"`);

  // 4) Hãng sản xuất: mã tuần tự HS00001…HS00120
  await openPane(page, '/admin/catalog-warehouse', 'Hãng sản xuất');
  const codes = await page.locator('table tbody tr td:nth-child(2)').allInnerTexts();
  const expected = Array.from({ length: 120 }, (_, i) => 'HS' + String(i + 1).padStart(5, '0'));
  check('Hãng sản xuất: mã HS00001…HS00120 liên tục, không trùng', codes.length === 120 && expected.every((c) => codes.includes(c)) && new Set(codes).size === 120);

  // 5) Học vị/Chức danh có trong form Thêm tài khoản
  await page.goto(WEB + '/admin/catalog-organization');
  await page.getByRole('button', { name: 'Quản lý tài khoản', exact: true }).click();
  await page.getByRole('button', { name: /Thêm tài khoản/ }).first().click();
  await page.getByRole('tablist', { name: 'Nhóm thông tin tài khoản' }).waitFor({ timeout: 10000 });
  async function optionsOf(id) {
    // Mỗi tab của form có thể chứa ô khác nhau — tìm tab hiện ô cần.
    const tabs = page.locator('[role="tab"]');
    for (let i = 0; i < (await tabs.count()); i++) {
      if (await page.locator(`#${id}`).isVisible().catch(() => false)) break;
      await tabs.nth(i).click();
    }
    await page.locator(`#${id}`).click();
    const opts = await page.locator(`#${id}-listbox [role="option"]`).allInnerTexts();
    await page.keyboard.press('Escape').catch(() => {});
    return opts.map((s) => s.trim());
  }
  const degrees = await optionsOf('ua-academic-title');
  check('Form tài khoản: ô Học hàm/học vị có 10 dòng mẫu', degrees.filter(Boolean).length >= 10, degrees.join(' | '));
  await page.screenshot({ path: path.join(OUT, 'form-tai-khoan-hoc-vi.png') });
  await page.keyboard.press('Escape').catch(() => {});
  const positions = await optionsOf('ua-position');
  check('Form tài khoản: ô Chức danh nội bộ có 11 dòng mẫu', positions.filter(Boolean).length >= 11, positions.join(' | '));

  // 6) Thêm rồi ẩn một dòng ở Nguồn khách hàng (13 → 14 → 13), công ty B không thấy
  await page.goto(WEB + '/admin/catalog');
  await openPane(page, '/admin/catalog', 'Nguồn khách hàng');
  await page.getByRole('button', { name: 'Thêm mới' }).click();
  await page.locator('#rc-name').fill('KIEMDM Nguồn thử');
  const codeInput = page.locator('#rc-code');
  if (await codeInput.count()) await codeInput.fill('KIEMDM_THU');
  await page.press('#rc-name', 'Enter');
  await page.waitForFunction(() => document.querySelectorAll('table tbody tr').length === 14, null, { timeout: 15000 }).catch(() => {});
  check('Thêm một dòng vào Nguồn khách hàng → 14 dòng', (await rowCount(page)) === 14, `thấy ${await rowCount(page)}`);
  const row = page.locator('table tbody tr', { hasText: 'KIEMDM Nguồn thử' });
  await row.getByRole('button', { name: 'Xoá' }).click();
  await page.getByRole('button', { name: /^(Ẩn|Xoá|Xác nhận)/ }).last().click();
  await page.waitForFunction(() => document.querySelectorAll('table tbody tr').length === 13, null, { timeout: 15000 }).catch(() => {});
  check('Ẩn dòng vừa thêm → về 13 dòng', (await rowCount(page)) === 13, `thấy ${await rowCount(page)}`);
  await page.getByLabel('Hiện cả mục đã ẩn').check();
  await page.waitForTimeout(600);
  check('Bật "Hiện cả mục đã ẩn" → 14 dòng (dòng đã ẩn còn lưu vết)', (await rowCount(page)) === 14, `thấy ${await rowCount(page)}`);

  // 6b) Dòng hệ thống của Loại thu chi (mã hệ thống tự gắn khi lập phiếu ví/công nợ NCC, không có chiều thu/chi)
  await openPane(page, '/admin/catalog', 'Loại thu chi');
  const sysRows = page.locator('table tbody tr', { has: page.locator('td', { hasText: /^(PATIENT_ADVANCE|SUPPLIER_DEBT_PAYMENT|SUPPLIER_REFUND)$/ }) });
  check(
    'Loại thu chi: 3 dòng hệ thống hiện nhãn "Hệ thống", không phải "Chi tiền"',
    (await sysRows.count()) === 3 && (await sysRows.filter({ hasText: 'Hệ thống' }).count()) === 3 && (await sysRows.filter({ hasText: 'Chi tiền' }).count()) === 0,
  );
  check(
    'Loại thu chi: dòng hệ thống không có nút Xoá (máy chủ cũng chặn), dòng mẫu vẫn có',
    (await sysRows.getByRole('button', { name: 'Xoá' }).count()) === 0 && (await page.locator('table tbody tr', { hasText: 'TC00001' }).getByRole('button', { name: 'Xoá' }).count()) === 1,
  );
  await sysRows.filter({ hasText: 'PATIENT_ADVANCE' }).getByRole('button', { name: 'Sửa' }).click();
  await page.locator('#rc-name').waitFor();
  check('Sửa dòng hệ thống: không có ô "Loại" (không gán chiều thu/chi)', (await page.locator('#rc-direction').count()) === 0);
  await page.screenshot({ path: path.join(OUT, 'sua-dong-he-thong.png') });
  await page.press('#rc-name', 'Enter'); // lưu giữ nguyên
  await page.locator('#rc-name').waitFor({ state: 'detached', timeout: 15000 });
  await page.waitForTimeout(500);
  check('Sau khi lưu, dòng hệ thống vẫn là "Hệ thống"', (await sysRows.filter({ hasText: 'PATIENT_ADVANCE' }).filter({ hasText: 'Hệ thống' }).count()) === 1);
  await page.locator('table tbody tr', { hasText: 'TC00001' }).getByRole('button', { name: 'Sửa' }).click();
  await page.locator('#rc-name').waitFor();
  check('Sửa dòng mẫu (TC00001): vẫn có ô "Loại"', (await page.locator('#rc-direction').count()) === 1);
  await page.keyboard.press('Escape');
  await page.locator('#rc-name').waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
  // Form lập phiếu tay chỉ liệt kê loại có chiều tương ứng
  await page.goto(WEB + '/cash-book/vouchers');
  await page.getByRole('button', { name: 'Lập phiếu' }).first().click();
  await page.locator('#cv-type').waitFor({ timeout: 10000 });
  async function typeOptions(directionLabel) {
    await page.getByRole('button', { name: directionLabel, exact: true }).click();
    await page.locator('#cv-type').click();
    const opts = (await page.locator('#cv-type-listbox [role="option"]').allInnerTexts()).map((s) => s.trim());
    await page.keyboard.press('Escape').catch(() => {});
    return opts;
  }
  const chiOpts = await typeOptions('Phiếu chi');
  const thuOpts = await typeOptions('Phiếu thu');
  const sysNames = ['Tạm ứng bệnh nhân', 'Thanh toán công nợ nhà cung cấp', 'Nhà cung cấp hoàn tiền'];
  check('Form lập phiếu tay: Phiếu chi có 7 loại mẫu, không có loại hệ thống', chiOpts.length === 7 && chiOpts.includes('Tiền điện') && !chiOpts.some((o) => sysNames.includes(o)), chiOpts.join(' | '));
  check('Form lập phiếu tay: Phiếu thu có "Thu khác", không có loại hệ thống', thuOpts.includes('Thu khác') && !thuOpts.some((o) => sysNames.includes(o)), thuOpts.join(' | '));
  await page.screenshot({ path: path.join(OUT, 'form-lap-phieu.png') });
  await page.keyboard.press('Escape').catch(() => {});

  // 7) Cô lập công ty: công ty B (cũng mới) vẫn đúng 13 dòng, không có dòng KIEMDM kể cả khi hiện mục đã ẩn
  env.B = await login(browser, TENANT_B, USER_B, PASS_B);
  const pb = env.B.page;
  await openPane(pb, '/admin/catalog', 'Nguồn khách hàng');
  await pb.getByLabel('Hiện cả mục đã ẩn').check();
  await pb.waitForTimeout(600);
  const bText = await pb.locator('table tbody').innerText();
  check('Công ty B: Nguồn khách hàng vẫn 13 dòng, không có dòng KIEMDM của công ty A', (await rowCount(pb)) === 13 && !bText.includes('KIEMDM'), `thấy ${await rowCount(pb)}`);
  await openPane(pb, '/admin/catalog-warehouse', 'Hãng sản xuất');
  check('Công ty B: Hãng sản xuất đủ 120 dòng riêng của mình', (await rowCount(pb)) === 120);

  // 8) Sạch lỗi
  check('không có lỗi JS trang (công ty A + B)', issues.pageErrors.length + env.B.issues.pageErrors.length === 0, [...issues.pageErrors, ...env.B.issues.pageErrors].join(' | '));
  check('không có phản hồi 5xx', issues.server5xx.length + env.B.issues.server5xx.length === 0, [...issues.server5xx, ...env.B.issues.server5xx].join(' | '));

  await browser.close();
  console.log(`\n${passed}/${passed + failed} đạt (bước đặt mật khẩu lần đầu: ${passwordChanged}/2 tài khoản). Ảnh chụp: ${OUT}`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('Kịch bản lỗi:', e);
  process.exit(1);
});
