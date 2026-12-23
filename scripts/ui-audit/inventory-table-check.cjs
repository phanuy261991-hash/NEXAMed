// CHỈ ĐỌC (chặn mọi lệnh ghi): mở các màn nhóm Kho (tồn kho, phát thuốc, phiếu nhập/xuất/kiểm kê/điều chuyển, yêu cầu cấp hàng, đơn đặt hàng, báo cáo kho), mở chi tiết theo từng trạng thái,
// thêm thử một dòng vào các form soạn phiếu (không lưu) rồi đo bảng theo ui-guidelines 9f/9i (#340), quét 10 cỡ màn; API lỗi 500 thì có thông báo và nút thử lại.
// Màn chưa có dữ liệu in ở dòng GHI CHÚ: chạy cả công ty thử và công ty mẫu (UI_AUDIT_TENANT + UI_AUDIT_USER + UI_AUDIT_PASS). UI_AUDIT_PART=lists|details|forms|errors chạy riêng một phần.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP>:5174 [SHOT_DIR=<thư mục tạm>] node scripts/ui-audit/inventory-table-check.cjs
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { sweepScreens } = require('./lib-screen-sweep.cjs');
const { measureTables } = require('./lib-table-measure.cjs');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5174';
const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';
const SHOT_DIR = process.env.SHOT_DIR;
const PART = process.env.UI_AUDIT_PART;
const ROWS = 'main table tbody tr, main [role="row"][data-index]';

const LISTS = [
  ['Tồn kho', '/inventory/balances'],
  ['Phát thuốc', '/inventory/dispense'],
  ['Phiếu nhập', '/inventory/receipts'],
  ['Phiếu xuất', '/inventory/issues'],
  ['Kiểm kê', '/inventory/counts'],
  ['Điều chuyển', '/inventory/transfers'],
  ['Yêu cầu cấp hàng', '/inventory/requests'],
  ['Đơn đặt hàng', '/inventory/purchase-orders'],
  ['Báo cáo kho', '/inventory/reports/stock-ledger'],
];
const FORMS = [
  ['Tạo phiếu nhập', '/inventory/receipts/new'],
  ['Tạo phiếu xuất', '/inventory/issues/manual/new'],
  ['Tạo phiếu kiểm kê', '/inventory/counts/new'],
  ['Tạo phiếu điều chuyển', '/inventory/transfers/new'],
  ['Tạo yêu cầu cấp hàng', '/inventory/requests/new'],
  ['Tạo đơn đặt hàng', '/inventory/purchase-orders/new'],
];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const crashes = [];
  page.on('pageerror', (e) => crashes.push(e.message.split('\n')[0]));
  await page.route(/\/api\/v1\//, (r) => (r.request().method() === 'GET' || /\/auth\//.test(r.request().url()) ? r.fallback() : r.abort()));
  await page.route(/\/config\.json/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  let failed = 0;
  let measured = 0;
  const empty = [];
  const report = (name, problems) => {
    if (problems.length) failed += 1;
    console.log(`${problems.length ? 'LỖI ' : 'ĐẠT '} ${name}${problems.length ? '  → ' + problems.slice(0, 10).join(' | ') : ''}`);
  };
  const settle = async () => {
    await page.waitForTimeout(250);
    await page.waitForLoadState('networkidle');
  };
  const check = async (name) => {
    await settle();
    const problems = [];
    let count = 0;
    for (const width of [1280, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(120);
      const m = await page.evaluate(measureTables);
      count = Math.max(count, m.count);
      problems.push(...m.bad.map((b) => `${width}: ${b}`));
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    if (count === 0) return void empty.push(name);
    measured += 1;
    problems.push(...(await sweepScreens(page, { shotDir: SHOT_DIR, name: name.replace(/[^\p{L}\d]+/gu, '-') })));
    report(`${name} (${count} bảng)`, problems);
  };
  const open = async (path) => {
    await page.goto(WEB + path);
    await page.locator('main').last().waitFor({ timeout: 15000 });
    await settle();
  };
  const run = async (part, fn) => {
    if (PART && PART !== part) return;
    try {
      await fn();
    } catch (e) {
      failed += 1;
      console.log(`LỖI  phần ${part} chạy hết không ngoại lệ  → ${page.url()} ${e.message.split('\n')[0]}`);
    }
  };

  await page.goto(WEB + '/login');
  await page.fill('#username', process.env.UI_AUDIT_USER || 'dev.admin');
  await page.fill('#password', process.env.UI_AUDIT_PASS || 'Dev@12345');
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

  await run('lists', async () => {
    for (const [name, path] of LISTS) {
      await open(path);
      const tabs = page.locator('main').getByRole('tab');
      const n = await tabs.count();
      if (n === 0) await check(name);
      for (let i = 0; i < n; i++) {
        const label = (await tabs.nth(i).innerText()).replace(/\s*\d*$/, '').trim();
        await tabs.nth(i).click();
        await check(`${name} › ${label}`);
      }
    }
  });

  // Mở một phiếu của mỗi trạng thái có trong trang đầu.
  await run('details', async () => {
    for (const [name, path] of LISTS.slice(2, 8)) {
      await open(path);
      const statuses = await page.locator(ROWS).evaluateAll((rows) => rows.map((r) => [...r.children].at(-2)?.textContent.trim() ?? ''));
      const picks = [...new Set(statuses)].map((s) => [s, statuses.indexOf(s)]);
      if (picks.length === 0) empty.push(`${name} (chi tiết)`);
      for (const [status, index] of picks) {
        await open(path);
        const row = page.locator(ROWS).nth(index);
        const button = row.getByRole('button', { name: /^(Xem|Sửa|Mở|Tiếp tục|Kiểm nhận|Xử lý)/ }).or(row.getByRole('link', { name: /^(Xem|Sửa|Mở)/ })).first();
        if (!(await button.count())) {
          empty.push(`${name} ${status} (không có nút mở)`);
          continue;
        }
        await button.click();
        await page.locator('table, main [role="table"]').first().waitFor({ timeout: 6000 }).catch(() => {});
        await check(`${name} › ${status}`);
        const received = page.locator('input[aria-label^="Thực nhận"], input[aria-label^="Nhận lại"]').first();
        if (await received.count()) {
          await received.fill('1');
          await check(`${name} › ${status} (nhập thiếu)`);
        }
      }
    }
  });

  await run('forms', async () => {
    for (const [name, path] of FORMS) {
      await open(path);
      // Đầu phiếu (trong hộp thoại hoặc ngay trên trang): ô chọn còn trống thì lấy mục đầu tiên có nghĩa; kho đích lấy mục cuối để khác kho nguồn.
      for (const id of ['issue-warehouse', 'receipt-warehouse', 'issue-department', 'receipt-supplier', 'count-warehouse', 'transfer-from-warehouse', 'transfer-to-warehouse', 'request-warehouse', 'po-supplier', 'po-warehouse']) {
        const box = page.locator(`#${id}`);
        if (!(await box.count()) || !(await box.isEnabled())) continue;
        await box.click();
        const options = page.getByRole('option').filter({ hasNotText: '—' });
        await options.first().waitFor({ timeout: 2000 }).catch(() => {});
        const n = await options.count();
        if (n) await options.nth(id === 'transfer-to-warehouse' ? n - 1 : 0).click();
        await settle();
      }
      const reason = page.getByRole('dialog').getByPlaceholder(/^Vd: cấp phát/);
      if (await reason.count()) await reason.fill('Kiểm bố cục');
      const save = page.getByRole('dialog').getByRole('button', { name: 'Lưu', exact: true });
      if (await save.count()) await save.click();
      await settle();
      const search = page.locator('main input[placeholder^="Gõ"]').first();
      if (!(await search.count()) || !(await search.isEnabled())) {
        empty.push(`${name} (chưa mở được ô tìm)`);
        continue;
      }
      for (const term of ['KIEM', 'a', 'c']) {
        await search.fill(term);
        await page.waitForTimeout(900);
        // Phiếu nhập chọn bằng bấm chuột, các form khác bằng Enter.
        const pick = page.locator('main button:has-text("(")').filter({ hasText: /\([A-Z0-9-]+\)/ }).first();
        if (!path.includes('/receipts/')) await search.press('Enter');
        else if (await pick.count()) await pick.click();
        await settle();
      }
      await search.fill('');
      await check(name);
      if (path.includes('/receipts/')) {
        await page.getByText('Từng dòng', { exact: true }).click();
        await check(`${name} có chiết khấu từng dòng`);
      }
    }
  });

  await run('errors', async () => {
    await page.route(/\/api\/v1\/(stock|inventory|purchase|dispens|warehouse|prescription)/, (r) =>
      r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL', message: 'RAW_PG_ERROR' }) }),
    );
    for (const [, path] of LISTS) {
      await open(path);
      const retry = page.getByRole('button', { name: /Thử lại|Tải lại/ });
      await retry.first().waitFor({ timeout: 12000 }).catch(() => {});
      const text = await page.locator('main').last().innerText();
      const problems = [];
      if (!(await retry.count())) problems.push(`không có nút thử lại: "${text.replace(/\s+/g, ' ').slice(0, 120)}"`);
      if (/RAW_PG_ERROR|INTERNAL/.test(text)) problems.push('lộ thông điệp thô');
      report(`Lỗi 500 ở ${path}`, problems);
    }
  });

  if (crashes.length) report('Không có lỗi JavaScript', crashes);
  console.log(`GHI CHÚ  không có bảng để đo: ${empty.join('; ') || 'không'}`);
  console.log(`\n${measured} màn có bảng, ${failed} lỗi`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
