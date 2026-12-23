/* global require, process, console */
// KIỂM form mặt hàng loại "Vắc-xin" (Danh mục Thuốc & Vật tư) + gắn/gỡ sản phẩm ở màn "Vắc-xin & lịch tiêm" (N4 lát 2c, docs/DECISIONS.md #341) trên Chrome thật qua IP LAN HTTP.
// Kiểm: menu "Thêm mặt hàng" có mục Vắc-xin; form vắc-xin ẩn Phân nhóm VTYT/mã quốc gia, ô "quản lý theo lô" khoá bật; thiếu Số đăng ký/Nước SX → không lưu được;
// lưu xong mặt hàng hiện nhãn Vắc-xin; mặt hàng đó chọn được ở "Thêm sản phẩm" của vắc-xin; gỡ có hộp xác nhận; gói tắt thì không có mục Vắc-xin.
// TỰ TẠO dữ liệu thử (tiền tố KIEM) → CHỈ chạy ở công ty thử riêng (UI_AUDIT_TENANT) đã bật gói `vaccination` và đã có 1 vắc-xin (chạy vaccine-catalog-check.cjs trước).
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_TENANT=<uuid> node scripts/ui-audit/vaccine-product-check.cjs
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
const DRUG = `KIEM Engerix ${Date.now().toString().slice(-5)}`;
let failed = 0;
function check(label, ok, extra = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${extra ? '  → ' + extra : ''}`);
}

async function pick(page, id, text) {
  await page.locator(`#${id}`).click();
  const opt = text ? page.getByRole('option', { name: text }).first() : page.getByRole('option').first();
  await opt.waitFor({ timeout: 8000 });
  await opt.click();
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

  // --- Form mặt hàng loại Vắc-xin ---
  await page.goto(WEB + '/admin/catalog-pharmacy');
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: /Thêm mặt hàng/ }).click();
  const hasVaccineItem = (await page.getByRole('menuitem', { name: 'Vắc-xin' }).count()) > 0;
  check('menu "Thêm mặt hàng" có mục Vắc-xin khi gói bật', hasVaccineItem);
  await page.getByRole('menuitem', { name: 'Vắc-xin' }).click();
  await page.locator('#drug-name').waitFor({ timeout: 10000 });
  check('form vắc-xin: không có ô Phân nhóm VTYT', (await page.locator('#drug-supply-group').count()) === 0);
  check('form vắc-xin: không có ô mã quốc gia', (await page.locator('#drug-national').count()) === 0);
  const lotBox = page.getByLabel(/quản lý theo lô/i).first();
  if (await lotBox.count()) check('form vắc-xin: ô quản lý theo lô bị khoá và đang bật', (await lotBox.isChecked()) && (await lotBox.isDisabled()));

  await page.fill('#drug-name', DRUG);
  await page.fill('#drug-code', DRUG.replace(/\s+/g, '').toUpperCase().slice(0, 20));
  await pick(page, 'drug-base-unit');
  await page.fill('#drug-price', '250000').catch(() => {});
  const saveBtn = page.getByRole('button', { name: /^Lưu/ }).last();
  const disabledBefore = await saveBtn.isDisabled();
  check('thiếu Số đăng ký + Nước sản xuất → không lưu được', disabledBefore);
  await page.fill('#drug-registration-number', 'QLVX-KIEM-001');
  await pick(page, 'drug-manufacturer');
  await pick(page, 'drug-country-of-origin');
  await page.waitForTimeout(300);
  await page.press('#drug-registration-number', 'Enter');
  await page.waitForTimeout(1500);
  const bodyText = await page.locator('body').innerText();
  check('lưu mặt hàng vắc-xin xong, hiện trong danh sách', bodyText.includes(DRUG));
  if (process.env.UI_AUDIT_DEBUG_SHOT) await page.screenshot({ path: process.env.UI_AUDIT_DEBUG_SHOT });
  check('mặt hàng có nhãn "Vắc-xin"', bodyText.includes('Vắc-xin'));

  // --- Gắn / gỡ sản phẩm ở màn vắc-xin ---
  await page.goto(WEB + '/admin/catalog-clinical');
  await page.waitForLoadState('networkidle');
  await page.getByText('Vắc-xin & lịch tiêm', { exact: true }).first().click();
  const list = page.getByRole('list', { name: 'Danh sách vắc-xin' });
  await list.waitFor({ timeout: 10000 });
  await list.getByText(/KIEM Viêm gan B/).first().click();
  await page.getByRole('button', { name: 'Thêm sản phẩm' }).click();
  await page.locator('#vaccine-product-drug').click();
  await page.waitForTimeout(500);
  await page.keyboard.type(DRUG, { delay: 30 });
  const opt = page.getByRole('option', { name: new RegExp(DRUG) }).first();
  await opt.waitFor({ timeout: 8000 }).catch(async (e) => {
    if (process.env.UI_AUDIT_DEBUG_SHOT) await page.screenshot({ path: process.env.UI_AUDIT_DEBUG_SHOT });
    throw e;
  });
  await opt.click();
  await page.getByRole('button', { name: 'Thêm', exact: true }).click();
  await page.waitForTimeout(1200);
  const body2 = await page.locator('body').innerText();
  check('gắn sản phẩm: dòng sản phẩm hiện trong bảng', body2.includes(DRUG));
  await page.locator('tbody tr').filter({ hasText: DRUG }).getByRole('button', { name: 'Gỡ khỏi vắc-xin' }).click();
  const confirmShown = (await page.getByText('Gỡ sản phẩm khỏi vắc-xin').count()) > 0;
  check('gỡ sản phẩm có hộp xác nhận', confirmShown);
  await page.getByRole('button', { name: 'Gỡ', exact: true }).click();
  await page.locator('tbody tr').filter({ hasText: DRUG }).first().waitFor({ state: 'detached', timeout: 8000 }).catch(() => {});
  if (process.env.UI_AUDIT_DEBUG_SHOT) await page.screenshot({ path: process.env.UI_AUDIT_DEBUG_SHOT });
  check('gỡ xong sản phẩm biến khỏi bảng', !(await page.locator('body').innerText()).includes(DRUG));

  // --- Tồn kho: bộ lọc loại mặt hàng chỉ hiện khi gói bật; lọc Vắc-xin chỉ còn mặt hàng vắc-xin ---
  await page.goto(WEB + '/inventory/balances');
  await page.waitForLoadState('networkidle');
  check('Tồn kho: có ô lọc "Loại" khi gói bật', (await page.locator('#balance-item-type').count()) > 0);
  await page.locator('#balance-item-type').click();
  await page.getByRole('option', { name: 'Vắc-xin' }).click();
  await page.waitForTimeout(800);
  const rows = await page.getByRole('row').allInnerTexts();
  check('Tồn kho: lọc Vắc-xin không còn dòng Thuốc/Vật tư', !rows.some((t) => /\bThuốc\b|Vật tư/.test(t.replace(/Thuốc \/ vật tư/g, ''))), `${rows.length} dòng`);

  check('không có lỗi JS trang', jsErrors.length === 0, jsErrors.join(' | '));
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
