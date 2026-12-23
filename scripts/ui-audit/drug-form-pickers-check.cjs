/* global require, process, console */
// KIỂM các ô tìm mặt hàng ở form kho (#325) khi kho LỚN: Phiếu nhập, Phiếu xuất, Điều chuyển, Kiểm kê, Yêu cầu cấp hàng, Đơn đặt hàng NCC — mở trang (chưa gõ) KHÔNG gọi danh sách thuốc;
// gõ từ khoá rộng → yêu cầu có limit=50, ≤ 50 kết quả, có dòng "Đang hiện 50 / N kết quả đầu tiên"; gõ chính xác → 1 kết quả không có dòng đó. Cần dữ liệu lớn (`seed-bulk-drugs.cjs`).
// Ô tìm có thể bị khoá tới khi chọn kho: script thử chọn kho đầu tiên của từng ô chọn kho; không mở được thì ghi "BỎ QUA" (không tính lỗi).
// Chạy: UI_AUDIT_WEB=<web production> [PLAYWRIGHT_CORE=...] node scripts/ui-audit/drug-form-pickers-check.cjs
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:4173';
const ADMIN = { user: process.env.UI_AUDIT_ADMIN_USER || 'dev.admin', pass: process.env.UI_AUDIT_ADMIN_PASS || 'Dev@12345' };
const PAGES = [
  ['Phiếu nhập kho', '/inventory/receipts/new'],
  ['Phiếu xuất kho', '/inventory/issues/manual/new'],
  ['Điều chuyển kho', '/inventory/transfers/new'],
  ['Kiểm kê', '/inventory/counts/new'],
  ['Yêu cầu cấp hàng', '/inventory/requests/new'],
  ['Đơn đặt hàng NCC', '/inventory/purchase-orders/new'],
];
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
    let calls = [];
    page.on('request', (r) => { const u = r.url().replace(/^https?:\/\/[^/]+/, ''); if (/\/api\/v1\/drugs\?/.test(u)) calls.push(u); });
    await page.goto(WEB + '/login');
    await page.fill('#username', ADMIN.user);
    await page.fill('#password', ADMIN.pass);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

    for (const [label, route] of PAGES) {
      calls = [];
      await page.goto(WEB + route);
      const input = page.locator('input[placeholder^="Gõ tên/mã/mã vạch"]').first();
      await input.waitFor({ timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(1500);
      if ((await input.count()) === 0) { console.log(`BỎ QUA ${label}: không thấy ô tìm mặt hàng (${route})`); continue; }
      check(`${label}: mở trang (chưa gõ) KHÔNG gọi danh sách thuốc`, calls.length === 0, calls.join(' | '));
      // Chọn kho nếu ô tìm đang khoá
      if (await input.isDisabled()) {
        const selects = page.locator('select');
        for (let i = 0; i < (await selects.count()) && (await input.isDisabled()); i++) {
          const values = await selects.nth(i).locator('option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
          if (values.length) await selects.nth(i).selectOption(values[0]).catch(() => {});
          await page.waitForTimeout(600);
        }
      }
      if (await input.isDisabled()) {
        const combos = page.getByRole('combobox');
        const n = await combos.count();
        for (let i = 0; i < n && (await input.isDisabled()); i++) {
          await combos.nth(i).click().catch(() => {});
          await page.getByRole('option').first().click().catch(() => {});
          await page.waitForTimeout(600);
        }
      }
      // Phiếu xuất: hộp "Thông tin phiếu" phải điền lý do rồi bấm Lưu (chỉ đóng hộp, chưa ghi máy chủ) thì ô tìm mới mở.
      const reason = page.getByPlaceholder(/^Vd: cấp phát/);
      if ((await input.isDisabled()) && (await reason.count())) {
        await reason.first().fill('KIEM ô chọn');
        await page.getByRole('button', { name: 'Lưu', exact: true }).first().click();
        await page.waitForTimeout(600);
      }
      if (await input.isDisabled()) { console.log(`BỎ QUA ${label}: ô tìm vẫn khoá (cần chọn kho/phiếu), chưa kiểm phần gõ`); continue; }
      calls = [];
      await input.fill('kiểm tải');
      await page.getByText(/Đang hiện 50 \/ [\d.]+ kết quả đầu tiên/).first().waitFor({ timeout: 15000 }).catch(() => {});
      // Ngay sau khi gõ, danh sách cũ (chưa lọc) còn hiện ~0,3 giây: chờ đúng kết quả của từ khoá rồi mới đếm.
      await page.locator('button:has-text("(KIEMBULK")').first().waitFor({ timeout: 15000 }).catch(() => {});
      const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
      check(`${label}: gõ từ khoá rộng → có dòng "Đang hiện 50 / N kết quả đầu tiên"`, /Đang hiện 50 \/ [\d.]+ kết quả đầu tiên\. Gõ thêm để thu hẹp\./.test(body), (body.match(/Đang hiện[^.]*\./) || [''])[0]);
      check(`${label}: yêu cầu tìm có limit=50`, calls.length >= 1 && calls.every((u) => /limit=50/.test(u)), calls.slice(0, 2).join(' | '));
      const optionsBefore = await page.locator('button:has-text("(KIEMBULK")').count();
      check(`${label}: chỉ hiện ≤ 50 kết quả`, optionsBefore > 0 && optionsBefore <= 50, optionsBefore);
      await input.fill('kiểm tải 00777');
      await page.waitForTimeout(1800);
      const body2 = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
      check(`${label}: gõ chính xác → 1 kết quả, không còn dòng "Đang hiện"`, (await page.locator('button:has-text("(KIEMBULK")').count()) === 1 && !/Đang hiện \d+ \//.test(body2));
      await input.fill('');
    }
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
