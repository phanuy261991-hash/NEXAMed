/* global require, process, console, document, fetch, window, getComputedStyle */
// KIỂM "Loại" của chi nhánh (docs/DECISIONS.md #329/#330, mockup N0) trên Chrome thật qua IP LAN HTTP:
// cột ở bảng Chi nhánh, 2 thẻ chọn ở form Sửa (không có ở form Thêm), hộp xác nhận hai chiều + Huỷ giữ dữ liệu, lưu không đổi loại thì không hỏi,
// lỗi 503 / 409 khi lưu (form còn nguyên, không lộ mã thô), độ đậm chữ, không tràn ngang ở nhiều cỡ màn hình. Chạy trên công ty THỬ (KHÔNG chạy trên Hòa Hưng:
// script đổi loại phòng khám của chi nhánh mặc định rồi trả về Đa khoa khi xong).
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/branch-specialty-check.cjs
const os = require('os');
const path = require('path');
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((infos) => infos ?? []).filter((i) => i.family === 'IPv4' && !i.internal);
  const rank = (a) => (/^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : 9);
  return all.map((i) => i.address).filter((a) => rank(a) < 9).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const TENANT = process.env.UI_AUDIT_TENANT || '01a23273-51f5-78ff-a4bd-3643591a2b40';
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'branch-specialty-check');
fs.mkdirSync(OUT, { recursive: true });
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|\b50[0-4]\b|\b404\b|stack|UnprocessableEntity|VERSION_CONFLICT/;
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}

(async () => {
  const login = await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: USER, password: PASS }) })).json();
  const token = login.data.accessToken;
  const api = async (method, url, body) => {
    const res = await fetch(`${WEB}/api/v1${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: (await res.json().catch(() => ({}))).data };
  };
  const branches = (await api('GET', '/branches?includeInactive=true')).body.items;
  const target = branches.find((b) => b.isDefault) ?? branches[0];
  // Đưa về trạng thái xuất phát: Đa khoa.
  if (target.enabledSpecialties.join() !== 'general') await api('PATCH', `/branches/${target.id}`, { enabledSpecialties: ['general'], version: target.version });
  const reload = async () => (await api('GET', '/branches?includeInactive=true')).body.items.find((b) => b.id === target.id);

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.route('**/config.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  await page.goto(WEB + '/login');
  await page.fill('#username', USER);
  await page.fill('#password', PASS);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

  const text = () => page.evaluate(() => document.body.innerText);
  const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
  const openPane = async () => {
    await page.goto(`${WEB}/admin/system-config`);
    await page.getByRole('button', { name: 'Chi nhánh' }).first().click();
    await page.locator('th', { hasText: 'Loại' }).waitFor({ timeout: 20000 });
  };
  const rowOf = () => page.locator('tbody tr', { hasText: target.code });
  const openEdit = async () => {
    await rowOf().locator('button[aria-label="Sửa"], button[title="Sửa"]').first().click();
    await page.getByRole('radiogroup', { name: 'Loại' }).waitFor({ timeout: 10000 });
  };
  const radio = (name) => page.getByRole('radio', { name });
  const confirmDialog = () => page.getByRole('dialog', { name: 'Đổi loại' });

  // 1. Cột + nhãn ở bảng
  await openPane();
  check('bảng có cột "Loại"', true);
  check('dòng chi nhánh hiện nhãn "Đa khoa"', (await rowOf().innerText()).includes('Đa khoa'));
  await shot('01-bang');

  // 2. Form Thêm không có khối loại phòng khám
  await page.getByRole('button', { name: /Thêm chi nhánh/ }).click();
  await page.getByText('Thông tin chi nhánh').waitFor();
  check('form Thêm KHÔNG có khối "Loại"', (await page.getByRole('radiogroup', { name: 'Loại' }).count()) === 0);
  await page.getByRole('button', { name: 'Huỷ' }).click();

  // 3. Form Sửa: 2 thẻ chọn, Đa khoa đang chọn
  await openEdit();
  check('có 2 thẻ chọn (Đa khoa, Nhi khoa)', (await page.getByRole('radio').count()) === 2);
  check('Đa khoa đang được chọn', (await radio(/Đa khoa/).getAttribute('aria-checked')) === 'true' && (await radio(/Nhi khoa/).getAttribute('aria-checked')) === 'false');
  await shot('02-form-sua');

  // 4. Độ đậm chữ trong form (không có giá trị >= 700)
  const weights = await page.evaluate(() => [...document.querySelectorAll('form *')].filter((e) => e.childElementCount === 0 && (e.textContent || '').trim()).map((e) => Number(getComputedStyle(e).fontWeight)));
  check('độ đậm chữ trong form tối đa 600', Math.max(...weights) <= 600, `max=${Math.max(...weights)}`);

  // 5. Lưu không đổi loại → không hỏi xác nhận
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await page.waitForTimeout(800);
  check('lưu không đổi loại: KHÔNG hiện hộp xác nhận, form đóng', (await confirmDialog().count()) === 0 && (await page.getByRole('radiogroup').count()) === 0);

  // 6. Đổi sang Nhi khoa → hộp xác nhận, Huỷ giữ nguyên form
  await openEdit();
  await radio(/Nhi khoa/).click();
  check('Nhi khoa được chọn', (await radio(/Nhi khoa/).getAttribute('aria-checked')) === 'true');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await confirmDialog().waitFor({ timeout: 5000 });
  const dlg = await confirmDialog().innerText();
  check('hộp xác nhận nêu chi nhánh, loại hiện tại, loại mới, ghi chú "chỉ áp cho lượt khám mới"', dlg.includes(target.name) && dlg.includes('Đa khoa') && dlg.includes('Nhi khoa') && dlg.includes('Chỉ áp cho lượt khám mới'));
  await shot('03-xac-nhan-nhi');
  await confirmDialog().getByRole('button', { name: 'Huỷ' }).click();
  check('Huỷ xác nhận: form còn mở, vẫn chọn Nhi khoa, chưa lưu', (await radio(/Nhi khoa/).getAttribute('aria-checked')) === 'true' && (await reload()).enabledSpecialties.join() === 'general');

  // 7. Lỗi 503 khi lưu: form còn nguyên, không lộ mã thô
  await page.route('**/api/v1/branches/*', (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Service Unavailable' } }) }) : route.continue()));
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await confirmDialog().getByRole('button', { name: 'Xác nhận đổi' }).click();
  await page.waitForTimeout(1200);
  check('lỗi 503: hộp xác nhận đóng, form còn mở và còn chọn Nhi khoa', (await confirmDialog().count()) === 0 && (await radio(/Nhi khoa/).getAttribute('aria-checked')) === 'true');
  check('lỗi 503: không lộ mã/lỗi thô', !FORBIDDEN.test(await text()));
  await shot('04-loi-503');
  await page.unroute('**/api/v1/branches/*');
  // Đóng hộp thông báo lỗi hệ thống (nếu có) trước khi thao tác tiếp.
  const closeSys = page.getByRole('button', { name: 'Đóng' });
  if ((await closeSys.count()) > 0) await closeSys.last().click().catch(() => {});

  // 8. Lỗi 409 (người khác vừa sửa): form báo cụ thể, không lộ mã
  await page.route('**/api/v1/branches/*', (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'VERSION_CONFLICT', message: 'Version conflict' } }) }) : route.continue()));
  if ((await page.getByRole('radiogroup').count()) > 0) {
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    await confirmDialog().getByRole('button', { name: 'Xác nhận đổi' }).click();
    await page.waitForTimeout(1200);
    check('lỗi 409: không lộ mã/lỗi thô, dữ liệu form còn nguyên', !FORBIDDEN.test(await text()) && (await radio(/Nhi khoa/).getAttribute('aria-checked')) === 'true');
    await shot('05-loi-409');
  } else {
    check('lỗi 409: form còn mở sau lỗi 503', false);
  }
  await page.unroute('**/api/v1/branches/*');

  // 9. Xác nhận thật: đổi sang Nhi khoa
  await openPane();
  await openEdit();
  await radio(/Nhi khoa/).click();
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await confirmDialog().getByRole('button', { name: 'Xác nhận đổi' }).click();
  await page.getByRole('radiogroup').waitFor({ state: 'detached', timeout: 10000 });
  check('xác nhận đổi sang Nhi khoa: máy chủ đã lưu', (await reload()).enabledSpecialties.join() === 'pediatric');
  await page.waitForTimeout(500);
  check('bảng hiện nhãn "Nhi khoa"', (await rowOf().innerText()).includes('Nhi khoa'));
  await shot('06-bang-nhi');

  // 10. Đổi ngược về Đa khoa: ghi chú khác
  await openEdit();
  check('form Sửa mở với Nhi khoa đang chọn', (await radio(/Nhi khoa/).getAttribute('aria-checked')) === 'true');
  await radio(/Đa khoa/).click();
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await confirmDialog().waitFor();
  check('đổi về Đa khoa: ghi chú "Chỉ ẩn ô nhập, dữ liệu nhi giữ nguyên."', (await confirmDialog().innerText()).includes('Chỉ ẩn ô nhập, dữ liệu nhi giữ nguyên'));
  await shot('07-xac-nhan-da-khoa');
  await confirmDialog().getByRole('button', { name: 'Xác nhận đổi' }).click();
  await page.getByRole('radiogroup').waitFor({ state: 'detached', timeout: 10000 });
  check('đổi về Đa khoa: máy chủ đã lưu', (await reload()).enabledSpecialties.join() === 'general');

  // 11. Nhiều cỡ màn hình: không tràn ngang, tiêu đề cột không bị cắt/xuống dòng
  await openPane();
  for (const [w, h] of [[1280, 720], [1366, 657], [1536, 730], [1920, 969], [2560, 1300]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(250);
    const m = await page.evaluate(() => {
      const th = [...document.querySelectorAll('th')].find((e) => e.textContent.trim() === 'Loại');
      const lh = parseFloat(getComputedStyle(th).lineHeight) || 16;
      return { overflowX: document.documentElement.scrollWidth > window.innerWidth + 1, thLines: Math.round(th.getBoundingClientRect().height / lh), clipped: th.scrollWidth > th.clientWidth + 1 };
    });
    check(`${w}×${h}: không cuộn ngang, tiêu đề cột "Loại" không bị cắt`, !m.overflowX && !m.clipped, `dòng≈${m.thLines}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await shot('08-bang-1440');

  check('không có ngoại lệ JavaScript', pageErrors.length === 0, pageErrors.join(' | '));
  const fin = await reload();
  check('trạng thái cuối được trả về Đa khoa', fin.enabledSpecialties.join() === 'general');
  await browser.close();
  console.log(failed === 0 ? '\nTẤT CẢ ĐẠT' : `\n${failed} MỤC LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('LỖI KỊCH BẢN:', e.message);
  process.exit(2);
});
