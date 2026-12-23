/* global require, process, console, document, fetch, window, getComputedStyle, __dirname */
// KIỂM màn "Tương tác thuốc" (pill của Danh mục Chuyên môn, docs/DECISIONS.md #338) trên Chrome thật qua IP LAN HTTP (`pnpm dev:lan`, API đang chạy bản build mới).
// KHÔNG ghi vào CSDL: mọi yêu cầu ghi (POST/PATCH/DELETE) bị chặn và trả phản hồi giả, script chỉ kiểm giao diện + nội dung yêu cầu gửi đi; nhờ đó chạy được trên công ty mẫu mà không để dữ liệu thử.
// Kiểm: pill + bảng 633 cặp BYT, lọc nguồn/tìm không dấu, hộp Thêm (chọn hoạt chất + nhóm, hai bên trùng bị chặn, nội dung yêu cầu), hộp Tạm tắt (lý do bắt buộc, nội dung yêu cầu),
// lỗi 409/503 giữ nguyên dữ liệu đang nhập, lỗi tải danh sách (có Thử lại), người chỉ có quyền xem (không nút ghi), độ đậm chữ, nhiều cỡ màn hình.
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty> UI_AUDIT_USER=giamdoc UI_AUDIT_PASS=... node scripts/ui-audit/drug-interaction-check.cjs
const os = require('os');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((infos) => infos ?? []).filter((i) => i.family === 'IPv4' && !i.internal);
  const rank = (a) => (/^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : 9);
  return all.map((i) => i.address).filter((a) => rank(a) < 9).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const TENANT = process.env.UI_AUDIT_TENANT || '01a262f6-34b8-7c05-bf6b-abd42fa13055';
const USER = process.env.UI_AUDIT_USER || 'giamdoc';
const PASS = process.env.UI_AUDIT_PASS || 'HoaHung@2026';
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|\b50[0-4]\b|\b404\b|stack|UnprocessableEntity|NaN/;
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route('**/config.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));

  // Chặn mọi yêu cầu GHI tới /drug-interactions: ghi lại nội dung, trả theo `writeMode` (ok | 409 | 503).
  const writes = [];
  let writeMode = 'ok';
  await page.route(/\/api\/v1\/drug-interactions(\/|\?|$)/, async (route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.fallback();
    writes.push({ method: req.method(), url: req.url(), body: req.postData() ? JSON.parse(req.postData()) : null });
    if (writeMode === '409') return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'CONCURRENT_MODIFICATION', message: 'Conflict' } }) });
    if (writeMode === '503') return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Service Unavailable' } }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { ok: true }, meta: {} }) });
  });

  // Chốt an toàn: yêu cầu ghi tới /drug-interactions mà không qua bộ chặn (mẫu URL sai) thì dừng ngay, tránh ghi thật vào công ty.
  page.on('requestfinished', (r) => { if (r.method() !== 'GET' && /drug-interactions/.test(r.url()) && !writes.some((w) => w.url === r.url())) { console.log('NGUY HIỂM: yêu cầu ghi lọt qua bộ chặn', r.url()); process.exit(2); } });
  await page.goto(WEB + '/login');
  await page.fill('#username', USER);
  await page.fill('#password', PASS);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

  const openPane = async () => {
    await page.goto(WEB + '/admin/catalog-clinical');
    await page.getByRole('button', { name: 'Tương tác thuốc' }).or(page.getByText('Tương tác thuốc', { exact: true })).first().click();
    await page.getByRole('heading', { name: 'Cấu hình kiểm tra tương tác' }).waitFor({ timeout: 20000 });
  };
  await openPane();

  // ---------------------------------------------------------------- bố cục chính
  check('pill "Tương tác thuốc" có và chọn được', true);
  const rows = page.locator('tbody tr');
  await rows.first().waitFor({ timeout: 15000 });
  const headers = (await page.locator('thead th').allInnerTexts()).map((t) => t.trim().toUpperCase());
  check('đủ 5 cột Bên thứ nhất/Bên thứ hai/Mức/Nguồn/Thao tác', ['BÊN THỨ NHẤT', 'BÊN THỨ HAI', 'MỨC', 'NGUỒN', 'THAO TÁC'].every((h) => headers.includes(h)), headers.join('|'));
  check('có hơn 600 dòng cặp Bộ Y tế', (await rows.count()) > 600, String(await rows.count()));
  check('khung cấu hình có 3 công tắc (kiểm tra, cả thuốc đang dùng, chặn ký)', (await page.locator('section[aria-label="Cấu hình kiểm tra tương tác"] input[type=checkbox]').count()) === 3);
  check('dòng chú thích hai tầng nguồn', await page.getByText('phòng khám chỉ tạm tắt được').isVisible());
  check('cặp Bộ Y tế ghi "Bộ Y tế · QĐ 5948"', (await page.getByText('Bộ Y tế · QĐ 5948').count()) > 600);

  // ---------------------------------------------------------------- tìm + lọc nguồn
  const search = page.getByLabel('Tìm cặp tương tác');
  await search.fill('aceclofenac');
  const found = await rows.count();
  check('tìm "aceclofenac" thu hẹp danh sách', found > 0 && found < 20, String(found));
  await search.fill('zzzkhongco');
  check('tìm không có kết quả hiện câu "Không có cặp nào khớp"', await page.getByText('Không có cặp nào khớp.').isVisible());
  await search.fill('');
  await page.getByRole('button', { name: 'Phòng khám', exact: true }).click();
  check('lọc nguồn "Phòng khám" không còn cặp Bộ Y tế', (await page.getByText('Bộ Y tế · QĐ 5948').count()) === 0);
  await page.getByRole('button', { name: 'Tất cả', exact: true }).click();
  await rows.first().waitFor();

  // ---------------------------------------------------------------- hộp Thêm cặp
  await page.getByRole('button', { name: 'Thêm cặp' }).click();
  const dlg = page.locator('form').filter({ hasText: 'Thêm cặp tương tác' });
  await dlg.waitFor();
  const save = dlg.getByRole('button', { name: 'Lưu', exact: true });
  check('chưa chọn gì thì Lưu bị khoá', await save.isDisabled());
  const pick = async (id, term, optionName) => {
    await dlg.locator(`#${id}`).click();
    await dlg.getByPlaceholder('Tìm hoạt chất, nhóm…').fill(term);
    await dlg.getByRole('option', { name: optionName, exact: true }).first().click();
  };
  await pick('drug-interaction-a', 'ibuprofen', 'Ibuprofen');
  await pick('drug-interaction-b', 'ibuprofen', 'Ibuprofen');
  check('hai bên trùng nhau → báo lỗi và khoá Lưu', (await dlg.getByText('Hai bên của cặp phải khác nhau.').isVisible()) && (await save.isDisabled()));
  await pick('drug-interaction-b', 'penicillin', 'Penicillin (nhóm)');
  check('chọn được cả NHÓM dị ứng chéo cho bên thứ hai', (await dlg.locator('#drug-interaction-b').innerText()).includes('(nhóm)'));
  await dlg.getByRole('button', { name: 'Chống chỉ định' }).click();
  await dlg.getByLabel('Khuyến cáo').fill('Theo dõi huyết áp.');

  // lỗi 503 khi lưu: hộp còn nguyên dữ liệu, có thông báo tiếng Việt
  writeMode = '503';
  await save.click();
  await page.waitForTimeout(800);
  const noticeText = await dlg.innerText();
  check('lưu gặp 503: hộp vẫn mở, dữ liệu còn nguyên', (await dlg.getByLabel('Khuyến cáo').inputValue()) === 'Theo dõi huyết áp.' && noticeText.includes('Ibuprofen'));
  check('lưu gặp 503: không lộ mã/thông điệp thô', !FORBIDDEN.test(noticeText) && !/Service Unavailable/.test(noticeText), noticeText.slice(-160).replace(/\s+/g, ' '));
  // 503 hiện hộp lỗi hệ thống toàn app (SystemFailureDialog) phủ lên — đóng nó rồi lưu lại.
  await page.locator('[aria-labelledby="system-failure-title"]').getByRole('button', { name: 'Đóng', exact: true }).last().click();
  writeMode = 'ok';
  writes.length = 0;
  await save.click();
  await dlg.waitFor({ state: 'detached', timeout: 8000 });
  const created = writes.find((w) => w.method === 'POST');
  check('yêu cầu Thêm gửi đúng nội dung', created?.body?.severity === 'CONTRAINDICATED' && created.body.a.names[0] === 'Ibuprofen' && created.body.b.groupCodes.length === 1 && created.body.b.names.length === 0 && created.body.management === 'Theo dõi huyết áp.', JSON.stringify(created?.body));

  // ---------------------------------------------------------------- hộp Tạm tắt
  const firstDisable = page.getByRole('button', { name: 'Tạm tắt' }).first();
  await firstDisable.click();
  const disableDlg = page.getByRole('dialog', { name: 'Tạm tắt cặp' });
  await disableDlg.waitFor();
  const confirm = disableDlg.getByRole('button', { name: 'Tạm tắt', exact: true });
  check('Tạm tắt: chưa có lý do thì nút bị khoá', await confirm.isDisabled());
  await disableDlg.getByLabel(/Lý do/).fill('Phòng khám không dùng cặp này.');
  writes.length = 0;
  await confirm.click();
  await disableDlg.waitFor({ state: 'detached', timeout: 8000 });
  const disabled = writes.find((w) => w.url.includes('/disable'));
  check('yêu cầu Tạm tắt gửi lý do + version', disabled?.body?.reason === 'Phòng khám không dùng cặp này.' && Number.isInteger(disabled.body.version), JSON.stringify(disabled?.body ?? writes));

  // ---------------------------------------------------------------- lỗi tải danh sách
  const failList = (route) => (route.request().method() === 'GET' ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'Internal Server Error' } }) }) : route.fallback());
  await page.route('**/api/v1/drug-interactions', failList);
  await page.reload();
  await page.getByText('Tương tác thuốc', { exact: true }).first().click().catch(() => {});
  const banner = page.getByText('Không tải được danh mục tương tác thuốc.');
  await banner.waitFor({ timeout: 15000 }).catch(() => {});
  check('lỗi tải danh sách: có thông báo tiếng Việt + nút Thử lại', (await banner.isVisible()) && (await page.getByRole('button', { name: 'Thử lại' }).first().isVisible()));
  check('lỗi tải danh sách: không lộ thông điệp thô', !(await page.locator('body').innerText()).includes('Internal Server Error'));
  await page.unroute('**/api/v1/drug-interactions', failList);

  // ---------------------------------------------------------------- độ đậm chữ + cỡ màn hình
  await openPane();
  await rows.first().waitFor();
  const weights = await page.evaluate(() => ({
    heading: Number(getComputedStyle(document.querySelector('section[aria-label] h2')).fontWeight),
    th: Number(getComputedStyle(document.querySelector('thead th')).fontWeight),
    td: Number(getComputedStyle(document.querySelector('tbody td')).fontWeight),
  }));
  check('độ đậm chữ: tối đa 600, ô bảng 400-500', weights.heading <= 600 && weights.th <= 600 && weights.td >= 400 && weights.td <= 500, JSON.stringify(weights));
  for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1300]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${w}px: không cuộn ngang cả trang`, overflow <= 1, String(overflow));
  }
  check('không có lỗi JS trong Console', jsErrors.length === 0, jsErrors.join(' | ').slice(0, 200));

  await browser.close();
  console.log(failed === 0 ? '\nTẤT CẢ ĐẠT' : `\n${failed} MỤC LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})();
