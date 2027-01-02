/* global require, process, console, document */
// KIỂM hai gói Xét nghiệm, Hình ảnh & Thăm dò trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #378): menu theo gói, mở thẳng đường dẫn khi gói tắt, màn khám tự xếp dịch vụ vào
// "Chỉ định ra ngoài", danh mục, công tắc cấu hình, lỗi tải trạng thái gói. CHỈ ĐỌC: trạng thái gói được giả ở trình duyệt, mọi lệnh ghi bị chặn (trừ đăng nhập).
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_ENCOUNTER=<id lượt đang khám> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/paraclinical-pack-check.cjs
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { UI_AUDIT_WEB: WEB, UI_AUDIT_TENANT: TENANT, UI_AUDIT_ENCOUNTER: ENCOUNTER, UI_AUDIT_OUT: OUT } = process.env;
if (!WEB || !TENANT || !ENCOUNTER || !OUT) {
  console.error('Thiếu UI_AUDIT_WEB, UI_AUDIT_TENANT, UI_AUDIT_ENCOUNTER hoặc UI_AUDIT_OUT');
  process.exit(2);
}
let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${!ok && detail !== undefined ? '  → ' + JSON.stringify(detail) : ''}`);
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const state = { packs: ['lab', 'imaging'], fail: false, saved: null, writes: [] };
  await ctx.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  await ctx.route(/\/api\/v1\//, async (r) => {
    const req = r.request();
    const url = req.url();
    const json = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (/\/clinic\/modules$/.test(url)) return state.fail ? json(503, { error: { code: 'SERVICE_UNAVAILABLE', message: 'ECONNREFUSED' } }) : json(200, { data: { enabled: state.packs } });
    if (req.method() === 'GET' || /\/auth\//.test(url) || /\/price-lists\/resolve$/.test(url)) return r.continue();
    if (/\/clinical-orders$/.test(url)) {
      state.saved = req.postDataJSON();
      return json(409, { error: { code: 'MODULE_NOT_ENABLED', message: '"X" cần gói "Hình ảnh & Thăm dò", phòng khám chưa bật gói này. Chuyển sang chỉ định ra ngoài.' } });
    }
    state.writes.push(`${req.method()} ${url}`);
    return json(409, { error: { code: 'BLOCKED_BY_AUDIT', message: 'Kịch bản kiểm chặn ghi.' } });
  });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  const text = () => page.evaluate(() => document.body.innerText);
  const menu = async () => {
    await page.goto(`${WEB}/paraclinical/orders`);
    await page.getByRole('link', { name: 'Phiếu chỉ định' }).first().waitFor({ timeout: 25000 });
    await page.waitForTimeout(700);
    const names = ['Xét nghiệm', 'CĐHA & Thăm dò CN', 'Phiếu chỉ định', 'Tra cứu kết quả', 'Gửi mẫu đối tác'];
    const shown = [];
    for (const name of names) if (await page.locator('aside, nav').getByRole('link', { name: new RegExp(`^${name}`) }).count()) shown.push(name);
    return shown;
  };
  const shot = (name) => page.screenshot({ path: path.join(OUT, `goi-${name}.png`) });

  try {
    await page.goto(WEB);
    await page.locator('input[name="username"], input[autocomplete="username"]').first().fill(process.env.UI_AUDIT_USER || 'dev.admin');
    await page.locator('input[type="password"]').first().fill(process.env.UI_AUDIT_PASS || 'Dev@12345');
    await page.keyboard.press('Enter');
    await page.locator('input[type="password"]').waitFor({ state: 'detached', timeout: 25000 });
    await page.getByRole('navigation').first().waitFor({ timeout: 25000 });

    // ===== Menu =====
    const both = await menu();
    check('Đủ hai gói: menu giữ nguyên như trước', ['Xét nghiệm', 'CĐHA & Thăm dò CN', 'Phiếu chỉ định', 'Tra cứu kết quả'].every((n) => both.includes(n)), both);
    state.packs = ['lab'];
    const lab = await menu();
    check('Chỉ gói Xét nghiệm: ẩn mục hình ảnh, còn Tra cứu kết quả', lab.includes('Xét nghiệm') && !lab.includes('CĐHA & Thăm dò CN') && lab.includes('Tra cứu kết quả'), lab);
    await shot('menu-lab');
    state.packs = ['imaging'];
    const imaging = await menu();
    check('Chỉ gói Hình ảnh: ẩn Xét nghiệm và Gửi mẫu đối tác', !imaging.includes('Xét nghiệm') && !imaging.includes('Gửi mẫu đối tác') && imaging.includes('CĐHA & Thăm dò CN'), imaging);
    state.packs = [];
    const none = await menu();
    check('Không gói nào: chỉ còn Phiếu chỉ định', JSON.stringify(none) === '["Phiếu chỉ định"]', none);

    // ===== Mở thẳng đường dẫn =====
    for (const [url, label] of [['/paraclinical/lab', 'Xét nghiệm'], ['/paraclinical/partner', 'Xét nghiệm'], ['/paraclinical/imaging', 'Hình ảnh & Thăm dò'], [`/paraclinical/imaging/items/${ENCOUNTER}`, 'Hình ảnh & Thăm dò']]) {
      await page.goto(WEB + url);
      const ok = await page.getByText(`Phòng khám chưa bật gói "${label}"`).waitFor({ timeout: 15000 }).then(() => true, () => false);
      check(`Mở thẳng ${url.replace(ENCOUNTER, ':id')}: thông báo chưa bật gói ${label}`, ok && !/MODULE_|undefined/.test(await text()));
    }
    await shot('chua-bat');

    // ===== Màn khám =====
    const openOrders = async () => {
      await page.goto(`${WEB}/encounters/${ENCOUNTER}`);
      await page.getByRole('button', { name: /Chỉ định/ }).or(page.getByRole('tab', { name: /Chỉ định/ })).first().click({ timeout: 25000 });
      await page.getByLabel('Tìm dịch vụ cận lâm sàng').waitFor({ timeout: 15000 });
      await page.waitForTimeout(800);
    };
    const pick = async (q) => {
      await page.getByLabel('Tìm dịch vụ cận lâm sàng').fill(q);
      const option = page.getByRole('listbox', { name: 'Kết quả tìm dịch vụ' }).getByRole('option').first();
      await option.waitFor({ timeout: 10000 });
      const label = await option.innerText();
      await option.click();
      await page.waitForTimeout(900);
      return label;
    };
    state.packs = ['lab'];
    await openOrders();
    const label = await pick('sieu am');
    check('Chỉ gói Xét nghiệm: siêu âm ghi "gửi ra ngoài" ở danh sách tìm', /gửi ra ngoài/.test(label), label);
    const outside = page.getByRole('region', { name: /Chỉ định ra ngoài/ }).or(page.locator('section[aria-label^="Chỉ định ra ngoài"]'));
    check('Siêu âm tự vào nhóm Chỉ định ra ngoài', (await outside.count()) > 0);
    await shot('kham-lab');
    await page.getByRole('button', { name: /^Lưu chỉ định/ }).first().click();
    await page.waitForTimeout(900);
    const sent = state.saved?.items?.filter((i) => !i.id) ?? [];
    check('Lưu: gửi lên là chỉ định ra ngoài', sent.length === 1 && sent[0].performance === 'EXTERNAL', sent);
    check('Máy chủ từ chối: thông báo cụ thể, dòng vừa chọn còn nguyên', /cần gói "Hình ảnh & Thăm dò"/.test(await text()) && (await outside.count()) > 0 && !/MODULE_NOT_ENABLED/.test(await text()));
    state.packs = [];
    await openOrders();
    const active = (name) => page.getByRole('button', { name, exact: true }).evaluate((e) => e.classList.contains('text-white'));
    check('Không gói nào: mở sẵn "Chỉ định ra ngoài"', await active('Chỉ định ra ngoài'));
    state.packs = ['lab', 'imaging'];
    state.fail = true;
    await openOrders();
    check('Không tải được trạng thái gói: không tự xếp dịch vụ ra ngoài', (await active('Làm tại phòng khám')) && !/gửi ra ngoài/.test(await pick('sieu am')));
    state.fail = false;
    await openOrders();
    check('Đủ gói: siêu âm làm tại phòng khám như trước', !/gửi ra ngoài/.test(await pick('sieu am')));

    // ===== Danh mục và cấu hình =====
    const pills = async () => {
      await page.goto(`${WEB}/admin/catalog-paraclinical`);
      await page.getByText('Dịch vụ kỹ thuật').first().waitFor({ timeout: 25000 });
      await page.waitForTimeout(600);
      const t = await text();
      return ['Chỉ số xét nghiệm', 'Mẫu bệnh phẩm', 'Đơn vị kết quả', 'Mẫu kết quả'].filter((n) => t.includes(n));
    };
    check('Danh mục, đủ gói: có mọi mục', (await pills()).length === 4);
    state.packs = ['imaging'];
    const p = await pills();
    check('Danh mục, chỉ Hình ảnh: bỏ mục của xét nghiệm', JSON.stringify(p) === '["Mẫu kết quả"]', p);

    // ===== Lỗi tải =====
    state.fail = true;
    await page.goto(`${WEB}/paraclinical/lab`);
    const banner = await page.getByRole('button', { name: /Thử lại/ }).first().waitFor({ timeout: 30000 }).then(() => true, () => false);
    check('Lỗi tải trạng thái gói: có thông báo và Thử lại, không lộ mã', banner && !/ECONNREFUSED|SERVICE_UNAVAILABLE/.test(await text()));
    state.fail = false;
    state.packs = ['lab'];
    for (const width of [1280, 1920, 2560]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${WEB}/paraclinical/imaging`);
      await page.getByText('Phòng khám chưa bật gói').waitFor({ timeout: 15000 });
      check(`Rộng ${width}: không cuộn ngang`, await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    }
    check('Không có lỗi JavaScript', jsErrors.length === 0, jsErrors);
    console.log('Lệnh ghi đã chặn:', state.writes.length ? state.writes : 'không có');
  } catch (e) {
    failed++;
    await shot('loi').catch(() => {});
    console.log('LỖI  dừng giữa chừng:', e.message.slice(0, 600));
  } finally {
    await browser.close();
  }
  console.log(failed ? `\n${failed} mục LỖI` : '\nTất cả ĐẠT');
  process.exit(failed ? 1 : 0);
})();
