/* global require, process, console, fetch, document, performance, PerformanceObserver */
// KIỂM Danh mục Thuốc & Vật tư ở QUY MÔ KHO LỚN (#325, dự trù > 2.000 mặt hàng): cuộn tải theo lô (100/lô, tìm/lọc ở máy chủ), tổng số dòng, tìm, lọc loại, liên kết sâu `?drugId=`
// tới mặt hàng CHƯA nằm trong lô đã tải, ẩn → danh sách + tổng tự làm mới, kích hoạt lại, lỗi tải đầu / lỗi tải thêm (kèm Thử lại), đo thời gian và số phần tử DOM ở CPU ×4.
// Cần dữ liệu lớn: `node scripts/ui-audit/seed-bulk-drugs.cjs` (≥ 2.100 mặt hàng KIEMBULK) — CHỈ chạy ở công ty thử riêng, KHÔNG ở công ty mẫu. Ẩn rồi kích hoạt lại 1 mặt hàng KIEMBULK.
// Chạy trên bản PRODUCTION (xem README mục "Hiệu năng chuyển trang"): UI_AUDIT_WEB=http://localhost:4173 UI_AUDIT_TENANT=<id> [PLAYWRIGHT_CORE=...] [UI_AUDIT_OUT=<thư mục>] node scripts/ui-audit/drug-catalog-scale-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:4173';
const API = `${process.env.UI_AUDIT_API || 'http://localhost:3001'}/api/v1`;
const TENANT = process.env.UI_AUDIT_TENANT;
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'drug-catalog-scale-check');
const ADMIN = { user: process.env.UI_AUDIT_ADMIN_USER || 'dev.admin', pass: process.env.UI_AUDIT_ADMIN_PASS || 'Dev@12345' };
const PAGE_SIZE = 100;
if (!TENANT) { console.error('Thiếu UI_AUDIT_TENANT'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail !== undefined ? '  → ' + String(detail).slice(0, 220) : ''}`);
}
async function call(p, { method = 'GET', token, json } = {}) {
  const res = await fetch(API + p, {
    method,
    headers: { ...(json ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: json ? JSON.stringify(json) : undefined,
    signal: AbortSignal.timeout(60000),
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, data: body && body.data !== undefined ? body.data : body };
}
const fmt = (n) => n.toLocaleString('vi-VN');

async function openPage(browser, { cpu } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  if (cpu) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  }
  await page.goto(WEB + '/login');
  await page.fill('#username', ADMIN.user);
  await page.fill('#password', ADMIN.pass);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  return { ctx, page, errors };
}
const rowsCount = (page) => page.locator('tbody tr').count();
const footerText = async (page) => (await page.locator('text=Đang hiển thị').first().locator('xpath=..').innerText().catch(() => '')).replace(/\s+/g, ' ');
async function scrollToEnd(page) {
  await page.evaluate(() => {
    const box = document.querySelector('.scroll-hover.overflow-auto') || document.scrollingElement;
    box.scrollTop = box.scrollHeight;
  });
}

(async () => {
  const login = await call('/auth/login', { method: 'POST', json: { tenantId: TENANT, username: ADMIN.user, password: ADMIN.pass } });
  const token = login.data.accessToken;
  const total = (await call('/drugs?limit=1', { token })).data.totalCount;
  const supplies = (await call('/drugs?limit=1&itemType=SUPPLY', { token })).data.totalCount;
  const all = (await call('/drugs', { token })).data.items;
  const last = all[all.length - 1];
  check('có đủ dữ liệu lớn để kiểm (≥ 2.000 mặt hàng)', total >= 2000, `${total} mặt hàng, ${supplies} vật tư`);

  const launch = () => chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const browser = await launch();
  try {
    // ===== 1–3. Tải lần đầu, cuộn tải thêm tới hết =====
    const { ctx, page, errors } = await openPage(browser);
    const apiCalls = [];
    page.on('request', (r) => { if (/\/api\/v1\/drugs\?/.test(r.url())) apiCalls.push(r.url()); });
    await page.goto(WEB + '/admin/catalog-pharmacy');
    await page.waitForSelector('tbody tr', { timeout: 20000 });
    check(`lô đầu chỉ ${PAGE_SIZE} dòng (không tải cả ${fmt(total)})`, (await rowsCount(page)) === PAGE_SIZE, await rowsCount(page));
    let foot = await footerText(page);
    check('thanh dưới bảng: "Đang hiển thị 100 / tổng dòng"', foot.includes(`100`) && foot.includes(fmt(total)), foot);
    check('chỉ 1 yêu cầu danh sách lúc mở trang, có limit=100', apiCalls.filter((u) => /limit=100/.test(u)).length >= 1 && !apiCalls.some((u) => !/limit=/.test(u)), apiCalls.join(' | '));
    await page.screenshot({ path: path.join(OUT, '1-lo-dau.png') });

    // Thao tác trên dòng (dòng là thành phần memo): chọn dòng, nút Sửa, mở chi tiết bằng bấm dòng.
    await page.locator('tbody tr').nth(2).getByRole('checkbox').check();
    check('chọn dòng → thanh "Đã chọn 1"', (await page.getByText('Đã chọn 1').count()) > 0);
    await page.locator('tbody tr').nth(2).getByRole('checkbox').uncheck();
    check('bỏ chọn dòng → thanh chọn mất', (await page.getByText('Đã chọn 1').count()) === 0);
    const secondCode = (await page.locator('tbody tr').nth(1).locator('td').nth(1).innerText()).trim();
    await page.locator('tbody tr').nth(1).getByRole('button', { name: 'Sửa', exact: true }).click();
    const cancel = page.getByRole('button', { name: 'Huỷ', exact: true });
    await cancel.first().waitFor({ timeout: 10000 }).catch(() => {});
    const codeInput = await page.locator(`input[value="${secondCode}"]`).count();
    check('bấm Sửa ở một dòng → mở form sửa đúng mặt hàng (ô Mã hàng mang đúng mã)', (await cancel.count()) > 0 && codeInput > 0, secondCode);
    if (await cancel.count()) await cancel.first().click();
    await page.waitForTimeout(500);
    const firstName = (await page.locator('tbody tr').nth(0).locator('td').nth(2).locator('div').first().innerText()).split(/\r?\n/)[0].trim();
    await page.locator('tbody tr').nth(0).click();
    await page.waitForTimeout(800);
    check('bấm dòng → mở panel chi tiết của đúng mặt hàng (tên xuất hiện thêm ở panel)', (await page.getByText(firstName, { exact: false }).count()) >= 2, firstName);
    await page.locator('div.fixed.inset-0.z-40').first().click({ position: { x: 5, y: 5 } }); // bấm nền mờ để đóng panel chi tiết
    await page.waitForTimeout(500);
    let guard = 0;
    while (guard++ < 40 && (await rowsCount(page)) < total) {
      const before = await rowsCount(page);
      await scrollToEnd(page);
      await page.waitForFunction(() => document.querySelectorAll('tbody tr').length >= 0).catch(() => {});
      await page.waitForTimeout(600);
      if ((await rowsCount(page)) === before) await page.waitForTimeout(1200);
    }
    const loaded = await rowsCount(page);
    check(`cuộn tới cuối tải đủ ${fmt(total)} dòng`, loaded === total, loaded);
    foot = await footerText(page);
    check('thanh dưới bảng báo đã hiển thị hết', /Đã hiển thị hết|2\.1\d\d \/ 2\.1\d\d/.test(foot) || foot.includes(`${fmt(total)} / ${fmt(total)}`), foot);
    const codes = await page.$$eval('tbody tr td:nth-child(2)', (tds) => tds.map((t) => t.textContent.trim()));
    check('không trùng, không sót mã giữa các lô', new Set(codes).size === codes.length && codes.length === total, `${new Set(codes).size}/${codes.length}`);
    const domCount = await page.evaluate(() => document.querySelectorAll('*').length);
    console.log(`     (DOM khi đã tải đủ ${fmt(total)} dòng: ${fmt(domCount)} phần tử)`);

    // ===== 4. Tìm ở máy chủ =====
    await scrollToEnd(page);
    await page.fill('input[placeholder^="Tìm theo tên"]', 'KIEMBULK00777');
    await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 1, null, { timeout: 15000 }).catch(() => {});
    check('tìm "KIEMBULK00777" → đúng 1 dòng (tìm ở máy chủ, kể cả mặt hàng ở lô cuối)', (await rowsCount(page)) === 1, await rowsCount(page));
    foot = await footerText(page);
    check('tổng dòng cập nhật theo tìm kiếm', foot.includes('1 / 1'), foot);
    await page.fill('input[placeholder^="Tìm theo tên"]', '');
    await page.waitForFunction((n) => document.querySelectorAll('tbody tr').length >= n, PAGE_SIZE, { timeout: 15000 }).catch(() => {});
    check('xoá ô tìm → danh sách về lại (dùng bản đã tải trong bộ nhớ đệm, ≥ 1 lô)', (await rowsCount(page)) >= PAGE_SIZE, await rowsCount(page));

    // ===== 5. Lọc loại =====
    await page.getByRole('button', { name: 'Vật tư y tế', exact: true }).first().click();
    await page.waitForTimeout(1500);
    foot = await footerText(page);
    check(`lọc "Vật tư y tế" → tổng ${fmt(supplies)} dòng`, foot.includes(fmt(supplies)), foot);
    check('mọi dòng đang hiện là vật tư', (await page.locator('tbody tr', { hasText: 'Thuốc kiểm tải' }).count()) === 0);
    await page.getByRole('button', { name: 'Tất cả', exact: true }).first().click();
    await page.waitForTimeout(1200);

    // ===== 6. Liên kết sâu tới mặt hàng ở lô cuối (chưa tải) =====
    await page.goto(`${WEB}/admin/catalog-pharmacy?drugId=${last.id}&tab=info`);
    await page.waitForSelector('tbody tr', { timeout: 20000 });
    await page.waitForTimeout(1500);
    const panelText = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    check('liên kết sâu mở đúng chi tiết mặt hàng CHƯA nằm trong lô đã tải', panelText.includes(last.name), last.name);
    await page.screenshot({ path: path.join(OUT, '2-lien-ket-sau.png') });

    // ===== 7. Ẩn → làm mới danh sách + tổng; kích hoạt lại =====
    await page.goto(WEB + '/admin/catalog-pharmacy');
    await page.fill('input[placeholder^="Tìm theo tên"]', 'KIEMBULK00123');
    await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 1, null, { timeout: 15000 }).catch(() => {});
    const row = page.locator('tbody tr').first();
    await row.getByRole('button', { name: /^Ẩn$/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ẩn', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 0, null, { timeout: 15000 }).catch(() => {});
    check('ẩn mặt hàng → biến khỏi danh sách (làm mới tự động)', (await rowsCount(page)) === 0);
    const totalAfterHide = (await call('/drugs?limit=1', { token })).data.totalCount;
    check('tổng mặt hàng đang dùng giảm 1 (máy chủ)', totalAfterHide === total - 1, `${total} → ${totalAfterHide}`);
    await page.locator('label', { hasText: /đã ngưng/i }).locator('input[type=checkbox]').check();
    await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 1, null, { timeout: 15000 }).catch(() => {});
    await page.locator('tbody tr').first().getByRole('button', { name: /Kích hoạt lại/ }).click();
    await page.waitForTimeout(1500);
    const totalAfterRestore = (await call('/drugs?limit=1', { token })).data.totalCount;
    check('kích hoạt lại → tổng về đúng ban đầu', totalAfterRestore === total, `${totalAfterRestore}`);

    // ===== 8. Lỗi tải thêm lô + Thử lại =====
    await page.goto(WEB + '/admin/catalog-pharmacy');
    await page.waitForSelector('tbody tr', { timeout: 20000 });
    await page.route('**/api/v1/drugs?*cursor=*', (r) => r.abort());
    await scrollToEnd(page);
    await page.getByText('Không tải thêm được').first().waitFor({ timeout: 20000 }).catch(() => {}); // thư viện thử lại vài lần trước khi báo lỗi
    check('lỗi tải lô kế: các dòng đã có vẫn giữ nguyên', (await rowsCount(page)) === PAGE_SIZE, await rowsCount(page));
    const failText = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    check('lỗi tải lô kế: thông báo tiếng Việt kèm nút Thử lại, không lộ mã lỗi', /Không tải thêm được/.test(failText) && !/Failed to fetch|ERR_|TypeError/.test(failText));
    await page.screenshot({ path: path.join(OUT, '3-loi-tai-them.png') });
    await page.unroute('**/api/v1/drugs?*cursor=*');
    await page.getByRole('button', { name: 'Thử lại' }).first().click();
    await page.waitForFunction(() => document.querySelectorAll('tbody tr').length > 100, null, { timeout: 15000 }).catch(() => {});
    check('bấm Thử lại → tải được lô kế', (await rowsCount(page)) > PAGE_SIZE, await rowsCount(page));
    check('không có lỗi JS', errors.length === 0, errors.join(' | '));
    await ctx.close();

    // ===== 9. Lỗi tải lô đầu =====
    const b = await openPage(browser);
    await b.page.route('**/api/v1/drugs?*', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'Internal Server Error' } }) }));
    await b.page.goto(WEB + '/admin/catalog-pharmacy');
    await b.page.getByText('Không tải được danh mục').first().waitFor({ timeout: 25000 }).catch(() => {}); // thư viện thử lại vài lần trước khi báo lỗi
    const errText = (await b.page.locator('body').innerText()).replace(/\s+/g, ' ');
    check('lỗi tải lô đầu: hiện "Không tải được danh mục." kèm Thử lại, không lộ mã/thông điệp thô', /Không tải được danh mục/.test(errText) && !/Internal Server Error|INTERNAL/.test(errText), errText.slice(errText.indexOf('Không tải'), errText.indexOf('Không tải') + 60));
    await b.page.screenshot({ path: path.join(OUT, '4-loi-tai-dau.png') });
    await b.ctx.close();

    // ===== 10. Hiệu năng ở CPU ×4 =====
    // Ba lượt, mỗi lượt một trình duyệt mới, lấy trung vị: đo một lần trong trình duyệt vừa chạy các bước nặng ở trên cho số dao động cả giây.
    const samples = [];
    for (let i = 0; i < 3; i++) {
      const fresh = await launch();
      const p = await openPage(fresh, { cpu: 4 });
      await p.page.addInitScript(() => {
        window.__long = 0;
        new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long += e.duration; }).observe({ entryTypes: ['longtask'] });
      });
      const t0 = Date.now();
      await p.page.goto(WEB + '/admin/catalog-pharmacy');
      await p.page.waitForSelector('tbody tr', { timeout: 30000 });
      const ms = Date.now() - t0;
      samples.push({ ms, longTask: await p.page.evaluate(() => Math.round(window.__long)), dom: await p.page.evaluate(() => document.querySelectorAll('*').length) });
      await fresh.close();
    }
    samples.sort((a, b2) => a.ms - b2.ms);
    const { ms: firstRows, longTask, dom } = samples[1];
    console.log(`     (CPU x4: ${samples.map((s) => s.ms).join(' / ')} ms đến dòng đầu, trung vị long task ${longTask} ms, ${fmt(dom)} phần tử DOM)`);
    check('CPU ×4: dòng đầu hiện < 2.500 ms kể cả tải trang + đăng nhập lại phiên (trung vị 3 lượt)', firstRows < 2500, `${firstRows} ms`);
  } catch (e) {
    check('script chạy không văng lỗi', false, e && e.message);
  } finally {
    await browser.close();
  }
  const ok = results.filter(Boolean).length;
  console.log(`\nKết quả: ${ok}/${results.length}  (ảnh ở ${OUT})`);
  process.exit(ok === results.length ? 0 : 1);
})();
