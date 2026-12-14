/* global require, process, console */
// KIỂM màn "Vắc-xin & lịch tiêm" (Danh mục lâm sàng, N4 lát 2c — docs/DECISIONS.md #341) trên Chrome thật qua IP LAN HTTP.
// Thao tác thật với API + DB: thêm vắc-xin (Enter lưu), sửa tên, lưu lịch mũi, lỗi kiểm lịch, lưu gặp lỗi máy chủ giữ nguyên dữ liệu đang nhập,
// lỗi tải danh sách → banner + Thử lại, nhiều cỡ màn hình không cuộn ngang. VACCINE_PACK=off: kiểm gói tắt thì pill biến mất và vào thẳng bằng địa chỉ không lộ màn.
// TỰ TẠO dữ liệu thử (tiền tố KIEM) → CHỈ chạy ở công ty thử riêng (UI_AUDIT_TENANT), đã bật gói `vaccination` bằng `pnpm --filter @nexamed/api run db:set-tenant-modules`.
// Chuẩn bị: API cổng 3001 + Vite phụ có proxy `/api` (xem lan-http-check.cjs). Chạy:
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_TENANT=<uuid> node scripts/ui-audit/vaccine-catalog-check.cjs
const os = require('os');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((infos) => infos ?? []).filter((i) => i.family === 'IPv4' && !i.internal);
  const rank = (a) => (/^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : 9);
  return all.map((i) => i.address).filter((a) => rank(a) < 9).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const TENANT = process.env.UI_AUDIT_TENANT;
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
const PACK_OFF = process.env.VACCINE_PACK === 'off';
const PILL = 'Vắc-xin & lịch tiêm';
const NAME = `KIEM Viêm gan B ${Date.now().toString().slice(-5)}`;
let failed = 0;
function check(label, ok, extra = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${extra ? '  → ' + extra : ''}`);
}

(async () => {
  if (!TENANT) { console.error('Đặt UI_AUDIT_TENANT=<uuid công ty thử>'); process.exit(2); }
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));

  await page.goto(WEB + '/login');
  await page.fill('#username', USER);
  await page.fill('#password', PASS);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  await page.waitForLoadState('networkidle');

  await page.goto(WEB + '/admin/catalog-clinical');
  await page.waitForLoadState('networkidle');
  const pill = page.getByText(PILL, { exact: true });
  if (PACK_OFF) {
    check('gói tắt: không có pill "Vắc-xin & lịch tiêm"', (await pill.count()) === 0);
    await page.goto(WEB + '/admin/catalog-clinical?tab=vaccine');
    await page.waitForLoadState('networkidle');
    check('gói tắt: vào thẳng ?tab=vaccine không lộ màn danh mục vắc-xin', (await page.getByLabel('Tìm vắc-xin').count()) === 0);
    check('không có lỗi JS trang', jsErrors.length === 0, jsErrors.join(' | '));
    await browser.close();
    process.exit(failed ? 1 : 0);
  }

  check('pill "Vắc-xin & lịch tiêm" hiện khi gói bật', (await pill.count()) > 0);
  await pill.first().click();
  await page.getByLabel('Tìm vắc-xin').waitFor({ timeout: 10000 });
  const emptyShown = (await page.getByText('Chưa có vắc-xin nào').count()) > 0;
  check('chưa có vắc-xin → màn trống có nút Thêm vắc-xin (hoặc đã có danh sách)', emptyShown || (await page.getByRole('list', { name: 'Danh sách vắc-xin' }).count()) > 0);

  // --- Thêm vắc-xin bằng Enter ---
  await page.getByRole('button', { name: 'Thêm vắc-xin' }).first().click();
  await page.fill('#vaccine-name', NAME);
  await page.fill('#vaccine-disease', 'Viêm gan B');
  await page.press('#vaccine-disease', 'Enter');
  await page.getByRole('list', { name: 'Danh sách vắc-xin' }).getByText(NAME).waitFor({ timeout: 10000 });
  check('Enter lưu vắc-xin mới và hiện trong danh sách', true);

  // --- Lưu gặp lỗi máy chủ: giữ nguyên dữ liệu đang nhập ---
  await page.getByRole('list', { name: 'Danh sách vắc-xin' }).getByText(NAME).click();
  const detailName = page.locator('#vaccine-detail-name');
  await detailName.waitFor({ timeout: 10000 });
  await detailName.fill(NAME + ' (sửa)');
  await page.route(/\/api\/v1\/vaccines\/[0-9a-f-]{36}$/, (r) => (r.request().method() === 'PATCH' ? r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'ECONNREFUSED prisma.vaccine.update' } }) }) : r.fallback()), { times: 1 });
  await page.getByRole('button', { name: 'Lưu', exact: true }).first().click();
  await page.waitForTimeout(800);
  const body1 = await page.locator('body').innerText();
  check('lưu lỗi 503 → hộp thông báo tiếng Việt, không lộ mã/thông điệp thô', (await page.getByRole('dialog').count()) > 0 && !/ECONNREFUSED|prisma|SERVICE_UNAVAILABLE/.test(body1));
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).last().click();
  check('lưu lỗi → giữ nguyên tên đang nhập', (await detailName.inputValue()) === NAME + ' (sửa)');
  await page.getByRole('button', { name: 'Lưu', exact: true }).first().click();
  await page.waitForTimeout(800);
  check('bấm Lưu lại được sau lỗi', (await page.getByRole('list', { name: 'Danh sách vắc-xin' }).getByText(NAME + ' (sửa)').count()) > 0);

  // --- Lịch mũi ---
  const addDose = page.getByRole('button', { name: 'Thêm mũi' });
  await addDose.click();
  await page.getByLabel('Mũi 1: từ tuổi').fill('');
  const scheduleSave = page.locator('button:has-text("Lưu")').last();
  await scheduleSave.click();
  await page.waitForTimeout(400);
  check('lịch thiếu tuổi → thông báo lỗi tại chỗ (role=alert)', (await page.locator('ul[role="alert"] li').count()) > 0, await page.locator('ul[role="alert"]').innerText().catch(() => ''));
  await page.getByLabel('Mũi 1: từ tuổi').fill('0');
  await page.getByLabel('Mũi 1: tuổi khuyến nghị').fill('0');
  await addDose.click();
  await page.getByLabel('Mũi 2: từ tuổi').fill('2');
  await page.getByLabel('Mũi 2: tuổi khuyến nghị').fill('2');
  await page.getByLabel('Mũi 2: cách mũi trước').fill('1');
  await scheduleSave.click();
  await page.waitForTimeout(1000);
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.getByText(PILL, { exact: true }).first().click().catch(() => {});
  await page.getByRole('list', { name: 'Danh sách vắc-xin' }).getByText(NAME + ' (sửa)').click();
  await page.getByLabel('Mũi 2: từ tuổi').waitFor({ timeout: 10000 });
  check('tải lại trang: lịch 2 mũi còn nguyên (từ tuổi mũi 2 = 2)', (await page.getByLabel('Mũi 2: từ tuổi').inputValue()) === '2');

  // --- Lỗi tải danh sách → banner + Thử lại ---
  await page.route('**/api/v1/vaccines**', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'TypeError: Cannot read properties of undefined' } }) }));
  await page.reload();
  await page.waitForLoadState('networkidle');
  await page.getByText(PILL, { exact: true }).first().click().catch(() => {});
  // react-query tự thử lại vài lần trước khi báo lỗi.
  await page.getByRole('button', { name: /Thử lại/ }).first().waitFor({ timeout: 15000 }).catch(() => {});
  const body2 = await page.locator('body').innerText();
  check('lỗi tải danh sách → không lộ thông điệp thô', !/TypeError|Cannot read|INTERNAL/.test(body2));
  check('lỗi tải danh sách → có nút Thử lại', (await page.getByRole('button', { name: /Thử lại/ }).count()) > 0);

  await page.unroute('**/api/v1/vaccines**');
  // --- Nhiều cỡ màn hình: không cuộn ngang cả trang ---
  for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1440]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.getByText(PILL, { exact: true }).first().click().catch(() => {});
    await page.waitForTimeout(500);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${w}×${h}: trang không cuộn ngang`, overflow <= 1, `lệch ${overflow}px`);
  }

  check('không có lỗi JS trang', jsErrors.length === 0, jsErrors.join(' | '));
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
