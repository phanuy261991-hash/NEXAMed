/* global require, process, console */
// KIỂM ô chọn thuốc kê đơn (`DrugPicker`) ở KHO LỚN (#325): chưa gõ thì KHÔNG gọi API danh sách thuốc/tồn kho; gõ thì chỉ lấy ≤ 50 kết quả kèm "Đang hiện X / Y kết quả đầu tiên";
// gõ chính xác thì 1 kết quả; địa chỉ yêu cầu tồn kho ngắn (không còn hàng nghìn id); lỗi tìm hiện thông báo tiếng Việt. Dùng ô chọn ở "Đơn thuốc mẫu" (cùng thành phần với màn kê đơn).
// Cần dữ liệu lớn (`seed-bulk-drugs.cjs`) — CHỈ công ty thử riêng. Chạy: UI_AUDIT_WEB=<web production> UI_AUDIT_TENANT=<id> [PLAYWRIGHT_CORE=...] node scripts/ui-audit/drug-picker-scale-check.cjs
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:4173';
const ADMIN = { user: process.env.UI_AUDIT_ADMIN_USER || 'dev.admin', pass: process.env.UI_AUDIT_ADMIN_PASS || 'Dev@12345' };
const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail !== undefined ? '  → ' + String(detail).slice(0, 200) : ''}`);
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
    const calls = [];
    page.on('request', (r) => { const u = r.url().replace(/^https?:\/\/[^/]+/, ''); if (/\/api\/v1\/(drugs\?|inventory\/balances\/on-hand-summary)/.test(u)) calls.push(u); });
    await page.goto(WEB + '/login');
    await page.fill('#username', ADMIN.user);
    await page.fill('#password', ADMIN.pass);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await page.goto(WEB + '/admin/prescription-templates');
    await page.getByRole('button', { name: 'Thêm mẫu mới' }).click();
    const input = page.locator('input[placeholder^="Gõ tên thuốc"]').first();
    await input.waitFor({ timeout: 15000 });
    await page.waitForTimeout(1500);
    check('mở hộp thêm đơn mẫu (chưa gõ gì) → KHÔNG gọi danh sách thuốc, KHÔNG gọi tồn kho', calls.length === 0, calls.join(' | '));

    // Gõ từ khoá rộng: tất cả thuốc thử đều khớp
    calls.length = 0;
    await input.fill('kiểm tải');
    await page.getByRole('listbox').waitFor({ timeout: 15000 });
    await page.waitForTimeout(800);
    const options = await page.getByRole('option').count();
    check('gõ từ khoá rộng → chỉ hiện ≤ 50 kết quả', options > 0 && options <= 50, options);
    const hint = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    check('có dòng "Đang hiện 50 / N kết quả đầu tiên. Gõ thêm để thu hẹp."', /Đang hiện 50 \/ [\d.]+ kết quả đầu tiên\. Gõ thêm để thu hẹp\./.test(hint), (hint.match(/Đang hiện[^.]*\./) || [''])[0]);
    const drugCalls = calls.filter((u) => u.includes('/drugs?'));
    check('yêu cầu tìm có limit=50', drugCalls.length >= 1 && drugCalls.every((u) => /limit=50/.test(u)), drugCalls.join(' | '));
    const stockCalls = calls.filter((u) => u.includes('on-hand-summary'));
    const maxLen = Math.max(0, ...stockCalls.map((u) => u.length));
    check('yêu cầu tồn kho có ≤ 50 id (địa chỉ ngắn, không còn hàng chục KB)', stockCalls.length >= 1 && maxLen < 3000, `${stockCalls.length} yêu cầu, dài nhất ${maxLen} ký tự`);
    await page.screenshot({ path: (process.env.UI_AUDIT_OUT || '.') + '/picker-50.png' });

    // Gõ chính xác
    calls.length = 0;
    await input.fill('kiểm tải 00777');
    await page.waitForFunction(() => document.querySelectorAll('[role=option]').length === 1, null, { timeout: 15000 }).catch(() => {});
    check('gõ chính xác "kiểm tải 00777" → đúng 1 kết quả, không có dòng "Đang hiện"', (await page.getByRole('option').count()) === 1 && !/Đang hiện \d+ \//.test((await page.locator('body').innerText()).replace(/\s+/g, ' ')));
    // Xoá ô → về trạng thái chưa tìm, danh sách ẩn
    await input.fill('');
    await page.waitForTimeout(900);
    check('xoá ô tìm → ẩn danh sách', (await page.getByRole('option').count()) === 0);

    // Lỗi tìm
    await page.route('**/api/v1/drugs?*', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'Internal Server Error' } }) }));
    await input.fill('paracetamol');
    await page.getByText('Không tìm được kết quả').first().waitFor({ timeout: 25000 }).catch(() => {});
    const errText = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    check('lỗi tìm → "Không tìm được kết quả." kèm Thử lại, không lộ mã/thông điệp thô', /Không tìm được kết quả/.test(errText) && !/Internal Server Error|INTERNAL/.test(errText));
    check('không có lỗi JS', errors.length === 0, errors.join(' | '));
    await ctx.close();
  } catch (e) {
    check('script chạy không văng lỗi', false, e && e.message);
  } finally {
    await browser.close();
  }
  const ok = results.filter(Boolean).length;
  console.log(`\nKết quả: ${ok}/${results.length}`);
  process.exit(ok === results.length ? 0 : 1);
})();
