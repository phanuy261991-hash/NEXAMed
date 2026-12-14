/* global require, process, console */
// KIỂM màn "Gói tiêm" (Danh mục Chuyên môn, N4 lát 3a — docs/DECISIONS.md #341, mockup màn G) trên Chrome thật qua IP LAN HTTP.
// Thao tác thật với API + DB: thêm gói mẫu (Enter lưu), lỗi kiểm tại chỗ, đơn giá/giá gói hiện theo dòng, sửa gặp lỗi máy chủ giữ nguyên dữ liệu đang nhập,
// tên trùng → thông báo tiếng Việt, đổi gói khi còn thay đổi chưa lưu → hỏi lại, lỗi tải → banner + Thử lại, nhiều cỡ màn hình không cuộn ngang.
// VACCINE_PACK=off: gói tắt thì không có pill "Gói tiêm".
// TỰ TẠO dữ liệu thử (tiền tố KIEM) → CHỈ chạy ở công ty thử riêng (UI_AUDIT_TENANT) đã bật gói `vaccination` và có ít nhất một vắc-xin có lịch mũi.
// Chuẩn bị: API cổng 3001 + Vite phụ có proxy `/api` (xem lan-http-check.cjs). Chạy:
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_TENANT=<uuid> node scripts/ui-audit/vaccine-pack-template-check.cjs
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
const PILL = 'Gói tiêm';
const NAME = `KIEM Gói 0 – 11 tháng ${Date.now().toString().slice(-5)}`;
const RAW = /ECONNREFUSED|prisma|SERVICE_UNAVAILABLE|VACCINE_PACK_TEMPLATE|TypeError|Cannot read|INTERNAL/;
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
  check('ngữ cảnh KHÔNG bảo mật (HTTP qua IP LAN)', (await page.evaluate(() => window.isSecureContext)) === false, WEB);

  const openPane = async () => {
    await page.goto(WEB + '/admin/catalog-clinical');
    await page.waitForLoadState('networkidle');
    await page.getByText(PILL, { exact: true }).first().click();
    await page.getByText('Gói mẫu theo độ tuổi').waitFor({ timeout: 10000 });
  };

  await page.goto(WEB + '/admin/catalog-clinical');
  await page.waitForLoadState('networkidle');
  const pill = page.getByText(PILL, { exact: true });
  if (PACK_OFF) {
    check('gói tắt: không có pill "Gói tiêm"', (await pill.count()) === 0);
    check('không có lỗi JS trang', jsErrors.length === 0, jsErrors.join(' | '));
    await browser.close();
    process.exit(failed ? 1 : 0);
  }
  check('pill "Gói tiêm" hiện khi gói bật', (await pill.count()) > 0);
  await openPane();
  const list = page.getByRole('list', { name: 'Danh sách gói mẫu' });

  // --- Thêm gói mẫu: lỗi kiểm tại chỗ trước, rồi Enter lưu ---
  await page.getByRole('button', { name: 'Thêm gói mẫu' }).first().click();
  const name = page.locator('#pack-name');
  await name.waitFor({ timeout: 10000 });
  await name.fill(NAME);
  await page.press('#pack-name', 'Enter');
  await page.waitForTimeout(300);
  const bodyV = await page.locator('form').innerText();
  check('Enter khi thiếu tuổi + chưa chọn vắc-xin → báo lỗi tại chỗ, không gửi', /Nhập "Từ tuổi"/.test(bodyV) && /Chọn vắc-xin\./.test(bodyV));
  await page.fill('#pack-from-age', '0');
  await page.fill('#pack-to-age', '11');
  await page.fill('#pack-discount', '5');
  const vaccineCombo = page.locator('[role="combobox"][id$="-vaccine"]').first();
  await vaccineCombo.click();
  const firstVaccine = page.locator(`[id="${await vaccineCombo.getAttribute('id')}-listbox"] [role="option"]`).first();
  const vaccineName = (await firstVaccine.innerText()).trim();
  await firstVaccine.click();
  const doseValue = await page.locator('[role="combobox"][id$="-dose"]').first().inputValue();
  check('chọn vắc-xin → tự điền mũi đầu', doseValue !== '', doseValue);
  const firstRow = page.getByRole('table', { name: 'Các mũi trong gói' }).locator('tbody tr').first();
  const rowText = await firstRow.innerText();
  check('dòng có Mốc tiêm "Từ …" và đơn giá (giá "từ …" hoặc "Chưa có giá")', /Từ /.test(rowText) && /(từ [\d.]+|[\d.]+ ?đ|Chưa có giá)/.test(rowText), rowText.replace(/\s+/g, ' '));
  const summaryText = await page.getByText(/Tổng đơn giá/).last().innerText();
  check('dòng tổng có "Tổng đơn giá … → giá gói …"', /Tổng đơn giá .* → giá gói /.test(summaryText), summaryText);
  await page.press('#pack-name', 'Enter');
  await list.getByText(NAME).waitFor({ timeout: 10000 }).catch(() => {});
  check('Enter lưu gói mẫu mới và hiện trong danh sách', (await list.getByText(NAME).count()) > 0, vaccineName);
  check('gói vừa lưu được chọn, hiện "0 – 11 tháng · 1 mũi"', (await list.getByText('0 – 11 tháng · 1 mũi').count()) > 0);

  // --- Sửa gặp lỗi máy chủ: giữ nguyên dữ liệu đang nhập ---
  await page.fill('#pack-name', NAME + ' (sửa)');
  await page.route(/\/api\/v1\/vaccine-pack-templates\/[0-9a-f-]{36}$/, (r) => (r.request().method() === 'PUT' ? r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'ECONNREFUSED prisma.vaccinePackTemplate.update' } }) }) : r.fallback()), { times: 1 });
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await page.waitForTimeout(800);
  const body1 = await page.locator('body').innerText();
  const dialog = page.getByRole('dialog');
  check('lưu lỗi 503 → thông báo tiếng Việt, không lộ mã/thông điệp thô', !RAW.test(body1) && ((await dialog.count()) > 0 || /không|lỗi/i.test(body1)));
  if ((await dialog.count()) > 0) await dialog.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  check('lưu lỗi → giữ nguyên tên đang nhập', (await page.inputValue('#pack-name')) === NAME + ' (sửa)');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await list.getByText(NAME + ' (sửa)').waitFor({ timeout: 10000 }).catch(() => {});
  check('bấm Lưu lại được sau lỗi', (await list.getByText(NAME + ' (sửa)').count()) > 0);

  // --- Tên trùng → 409 tiếng Việt, giữ dữ liệu ---
  await page.getByRole('button', { name: 'Thêm gói mẫu' }).first().click();
  await page.locator('#pack-name').waitFor({ timeout: 10000 });
  await page.fill('#pack-name', NAME + ' (sửa)');
  await page.fill('#pack-from-age', '0');
  const combo2 = page.locator('[role="combobox"][id$="-vaccine"]').first();
  await combo2.click();
  await page.locator(`[id="${await combo2.getAttribute('id')}-listbox"] [role="option"]`).first().click();
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await page.waitForTimeout(1000);
  const body2 = await page.locator('body').innerText();
  check('tên trùng → báo tiếng Việt, không lộ mã', /trùng|đã có/i.test(body2) && !RAW.test(body2), (body2.match(/[^\n]*(trùng|đã có)[^\n]*/i) || [''])[0]);
  if ((await dialog.count()) > 0) await dialog.getByRole('button', { name: 'Đóng', exact: true }).last().click();
  check('tên trùng → giữ nguyên dữ liệu đang nhập', (await page.inputValue('#pack-name')) === NAME + ' (sửa)');

  // --- Còn thay đổi chưa lưu mà đổi gói → hỏi lại ---
  await list.getByText(NAME + ' (sửa)').click();
  check('đổi gói khi chưa lưu → hộp "Bỏ thay đổi chưa lưu?"', (await page.getByText('Bỏ thay đổi chưa lưu?').count()) > 0);
  await page.getByRole('button', { name: 'Ở lại' }).click();
  check('"Ở lại" → vẫn giữ form đang nhập', (await page.inputValue('#pack-name')) === NAME + ' (sửa)');
  await list.getByText(NAME + ' (sửa)').click();
  await page.getByRole('button', { name: 'Bỏ thay đổi' }).click();
  await page.waitForTimeout(300);
  check('"Bỏ thay đổi" → mở gói đã chọn', (await page.inputValue('#pack-name')) === NAME + ' (sửa)' && (await page.getByRole('button', { name: 'Lưu và nhập tiếp' }).count()) === 0);

  // --- Tải lại: dữ liệu còn nguyên ---
  await openPane();
  await list.getByText(NAME + ' (sửa)').click();
  await page.waitForTimeout(300);
  check('tải lại trang: chiết khấu 5% và đến tuổi 11 còn nguyên', (await page.inputValue('#pack-discount')) === '5' && (await page.inputValue('#pack-to-age')) === '11');

  // --- Lỗi tải → banner + Thử lại ---
  await page.route('**/api/v1/vaccine-pack-templates', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'TypeError: Cannot read properties of undefined' } }) }));
  await openPane().catch(() => {});
  await page.getByRole('button', { name: /Thử lại/ }).first().waitFor({ timeout: 15000 }).catch(() => {});
  const body3 = await page.locator('body').innerText();
  check('lỗi tải → không lộ thông điệp thô', !RAW.test(body3));
  check('lỗi tải → có nút Thử lại', (await page.getByRole('button', { name: /Thử lại/ }).count()) > 0);
  await page.unroute('**/api/v1/vaccine-pack-templates');

  // --- Nhiều cỡ màn hình ---
  for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1440]]) {
    await page.setViewportSize({ width: w, height: h });
    await openPane();
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${w}×${h}: trang không cuộn ngang`, overflow <= 1, `lệch ${overflow}px`);
    if (process.env.UI_AUDIT_SHOT_DIR) await page.screenshot({ path: `${process.env.UI_AUDIT_SHOT_DIR}/vaccine-pack-${w}.png` });
  }

  check('không có lỗi JS trang', jsErrors.length === 0, jsErrors.join(' | '));
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
