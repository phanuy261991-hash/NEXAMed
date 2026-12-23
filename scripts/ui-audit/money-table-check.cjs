/* global document, getComputedStyle */
// CHỈ ĐỌC (chặn mọi lệnh ghi): mở các màn nhóm tiền (Thu ngân, Ca thu ngân, Sổ quỹ & Thu chi, Ví, Công nợ NCC, Quỹ) và đo bảng theo ui-guidelines 9f (#340):
// tiêu đề không viết hoa, 13px, canh như ô dữ liệu, tối đa 7 cột (không kể ô chọn), chữ không tràn ô, bảng không phải cuộn ngang ở màn ≥ 1280; quét 10 cỡ màn; API lỗi 500 thì có thông báo và nút thử lại.
// Màn chưa có dữ liệu thì không có bảng để đo (in ở dòng GHI CHÚ): chạy cả công ty thử và công ty mẫu (UI_AUDIT_TENANT + UI_AUDIT_USER + UI_AUDIT_PASS).
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP>:5174 [SHOT_DIR=<thư mục tạm>] node scripts/ui-audit/money-table-check.cjs
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { sweepScreens } = require('./lib-screen-sweep.cjs');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5174';
const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';
const SHOT_DIR = process.env.SHOT_DIR;

function measureTables() {
  const bad = [];
  const align = (el) => ({ start: 'left', '-webkit-center': 'center' })[getComputedStyle(el).textAlign] ?? getComputedStyle(el).textAlign;
  const tables = [...document.querySelectorAll('main table, [class*="fixed"] table')].filter((t) => t.offsetParent && !t.closest('.print-area'));
  for (const t of tables) {
    const heads = [...t.querySelectorAll('thead th')];
    const label = t.getAttribute('aria-label') ?? heads[0]?.textContent;
    const named = heads.filter((h) => h.textContent.trim());
    if (named.length > 7) bad.push(`"${label}" có ${named.length} cột`);
    const scroller = t.parentElement;
    if (window.innerWidth >= 1280 && scroller.scrollWidth > scroller.clientWidth + 1) bad.push(`"${label}" phải cuộn ngang ${scroller.scrollWidth - scroller.clientWidth}px`);
    for (const h of named) {
      const cs = getComputedStyle(h);
      if (cs.textTransform === 'uppercase' || cs.fontSize !== '13px') bad.push(`"${label}" tiêu đề "${h.textContent.trim()}" ${cs.textTransform}/${cs.fontSize}`);
    }
    for (const row of [...t.querySelectorAll('tbody tr, tfoot tr')].slice(0, 40)) {
      if (row.cells.length !== heads.length) continue;
      [...row.cells].forEach((c, i) => {
        if (align(c) !== align(heads[i])) bad.push(`"${label}" cột "${heads[i].textContent.trim()}" lệch canh ${align(heads[i])}/${align(c)}`);
        if (getComputedStyle(c).overflowX === 'visible' && c.scrollWidth > c.clientWidth + 1) bad.push(`"${label}" tràn ô "${c.textContent.trim().slice(0, 30)}"`);
      });
    }
  }
  return { count: tables.length, bad: [...new Set(bad)] };
}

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
    if (count === 0) {
      empty.push(name);
      return;
    }
    measured += 1;
    problems.push(...(await sweepScreens(page, { shotDir: SHOT_DIR, name: name.replace(/[^\p{L}\d]+/gu, '-') })));
    report(`${name} (${count} bảng)`, problems);
  };
  const open = async (path) => {
    await page.goto(WEB + path);
    await page.locator('main').last().waitFor({ timeout: 15000 });
    await settle();
  };
  const tabs = async (prefix) => {
    const list = page.locator('main').getByRole('tab');
    for (let i = 0; i < (await list.count()); i++) {
      const label = (await list.nth(i).innerText()).trim();
      await list.nth(i).click();
      await check(`${prefix} › ${label}`);
    }
  };
  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', process.env.UI_AUDIT_USER || 'dev.admin');
    await page.fill('#password', process.env.UI_AUDIT_PASS || 'Dev@12345');
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

    await open('/billing');
    for (let i = 0; i < 45 && (await page.locator('main table tbody tr').count()) === 0; i++) {
      await page.getByRole('button', { name: 'Ngày trước' }).click();
      await settle();
    }
    await check('Thu ngân');
    const shiftButton = page.getByRole('button', { name: 'Phiếu trong ca của tôi' });
    if (await shiftButton.count()) {
      await shiftButton.click();
      await check('Phiếu trong ca của tôi');
      await page.keyboard.press('Escape');
      await open('/billing');
      for (let i = 0; i < 45 && (await page.locator('main table tbody tr').count()) === 0; i++) {
        await page.getByRole('button', { name: 'Ngày trước' }).click();
        await settle();
      }
    } else empty.push('Phiếu trong ca của tôi (chưa mở ca)');
    // Duyệt vài phiếu của các ngày gần đây tới khi gặp phiếu mở được hai hộp thoại bỏ dịch vụ và hoàn thuốc.
    const wanted = new Set(['Khách không làm dịch vụ', 'Hoàn tiền thuốc']);
    const links = [];
    // "Khách không làm dịch vụ" nằm trong menu "Thao tác khác" (#346).
    const openerOf = async (label) => {
      if (label !== 'Khách không làm dịch vụ') return page.getByRole('button', { name: label });
      const menu = page.getByRole('button', { name: 'Thao tác khác' });
      await menu.waitFor({ timeout: 8000 }).catch(() => {});
      if (await menu.count()) await menu.click();
      return page.getByRole('menuitem', { name: label });
    };
    page.on('response', async (res) => {
      if (!/\/invoices\?/.test(res.url()) || res.status() !== 200) return;
      const body = await res.json().catch(() => ({}));
      for (const it of body.data?.items ?? body.items ?? []) links.push(it.encounterId ? `/billing/${it.encounterId}?invoiceId=${it.invoiceId}` : `/billing/pack/${it.invoiceId}`);
    });
    await open('/billing');
    await page.getByRole('tab', { name: /^Tất cả/ }).click().catch(() => {});
    for (let i = 0; i < 12; i++) {
      await page.getByRole('button', { name: 'Ngày trước' }).click();
      await page.waitForTimeout(250);
    }
    await settle();
    const visits = [...new Set(links)].filter((l) => !l.includes('/pack/')).slice(0, 25);
    let detailDone = false;
    for (const link of visits) {
      if (wanted.size === 0) break;
      await open(link);
      if (!detailDone) {
        await check('Chi tiết hoá đơn');
        detailDone = true;
      }
      for (const label of [...wanted]) {
        const button = await openerOf(label);
        if (!(await button.count()) || !(await button.first().isEnabled())) continue;
        await button.first().click();
        await settle();
        if ((await page.locator('[class*="fixed"] table').count()) > 0) {
          await check(label);
          wanted.delete(label);
        }
        await open(link);
      }
    }
    // Không có phiếu thật nào mở được: giả lập PHẢN HỒI ĐỌC của một phiếu có sẵn (không ghi gì vào máy chủ).
    for (const label of [...wanted]) {
      if (visits.length === 0) break;
      const drug = label === 'Hoàn tiền thuốc';
      const matcher = /\/billing\/invoices\/[0-9a-f-]{36}(\/service-decline)?\?/;
      await page.route(matcher, async (r) => {
        if (r.request().method() !== 'GET') return r.abort();
        const res = await r.fetch({ url: r.request().url().replace('/service-decline', '') });
        const json = await res.json();
        const inv = json.data ?? json;
        if (r.request().url().includes('/service-decline')) {
          const item = (i, name, declinable) => ({ orderItemId: `00000000-0000-7000-8000-00000000000${i}`, name, quantity: 1, status: declinable ? 'ORDERED' : 'SAMPLED', packageId: null, packageName: null, amount: 250000, declinable, blockedReason: declinable ? null : 'WORK_STARTED', blockedLabel: declinable ? null : 'Đã lấy mẫu, không bỏ được' });
          const preview = { invoiceId: inv.id, invoiceNo: inv.invoiceNo, invoiceStatus: 'UNPAID', invoiceVersion: 1, packageMode: 'WHOLE', action: 'REMOVE_LINE', items: [item(1, 'Siêu âm ổ bụng tổng quát', true), item(2, 'Tổng phân tích tế bào máu ngoại vi bằng máy đếm laser', false)], consumptions: [], canReverseConsumption: false };
          return r.fulfill({ response: res, json: json.data ? { ...json, data: preview } : preview });
        }
        Object.assign(inv, { status: drug ? 'PAID' : 'UNPAID', encounterCancelled: false, refundedAmount: 0, refunds: [] });
        inv.lines = inv.lines.map((l) => ({ ...l, lineSource: drug ? 'DRUG' : 'PARACLINICAL', quantity: 20, refundedQuantity: 0, refundedAmount: 0, netAmount: 50000 }));
        return r.fulfill({ response: res, json });
      });
      await open(visits[0]);
      const button = await openerOf(label);
      await button.first().waitFor({ timeout: 8000 }).catch(() => {});
      if (await button.count()) {
        await button.first().click();
        await settle();
        if (drug) await page.getByRole('checkbox', { name: /^Chọn hoàn/ }).first().check().catch(() => {});
        if ((await page.locator('[class*="fixed"] table').count()) > 0) {
          await check(`${label} (giả lập)`);
          wanted.delete(label);
        }
      }
      await page.unroute(matcher);
    }
    empty.push(...wanted);
    for (const [name, path] of [['Phiếu chốt ca', '/billing/cashier-shifts'], ['Phiếu thu chi', '/cash-book/vouchers'], ['Sổ quỹ', '/cash-book/ledger'], ['Báo cáo dòng tiền', '/cash-book/report'], ['Thanh toán NCC', '/suppliers/payments']]) {
      await open(path);
      await check(name);
    }
    await open('/cash-book/wallets');
    await check('Ví tạm ứng');
    const view = page.locator('main table tbody tr').first().getByRole('button').last();
    if (await view.count()) {
      await view.click();
      await page.locator('main').getByRole('button', { name: 'Ví tạm ứng', exact: true }).click();
      await check('Hồ sơ › Ví tạm ứng');
    }
    await open('/suppliers/debts');
    await check('Công nợ NCC');
    const suppliers = page.locator('main table tbody tr:not(.opacity-50)');
    // Nhà cung cấp có nợ nhiều nhất mới có đủ tab để đo.
    const amounts = await suppliers.evaluateAll((rows) => rows.map((r) => Number(r.cells[1].textContent.replace(/\D/g, ''))));
    if (amounts.length) {
      await suppliers.nth(amounts.indexOf(Math.max(...amounts))).getByRole('button').last().click();
      await page.locator('main').getByRole('tab').first().waitFor({ timeout: 15000 });
      await tabs('Chi tiết NCC');
    }
    await open('/admin/system-config');
    const pill = page.getByText('Cấu hình thanh toán', { exact: true }).first();
    if (await pill.count()) {
      await pill.click();
      await page.getByText('Quỹ', { exact: true }).first().click();
      await check('Cấu hình › Quỹ');
    } else empty.push('Cấu hình › Quỹ');

    // Giả lập máy chủ lỗi 500: màn phải có thông báo và nút thử lại, không trắng trang, không lộ thông điệp thô.
    await page.route(/\/api\/v1\/(billing|cashier-shifts|cash-|wallet|supplier)/, (r) =>
      r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL', message: 'RAW_PG_ERROR' }) }),
    );
    for (const path of ['/billing', '/billing/cashier-shifts', '/cash-book/vouchers', '/cash-book/ledger', '/cash-book/report', '/cash-book/wallets', '/suppliers/debts', '/suppliers/payments']) {
      await open(path);
      await page.getByRole('button', { name: /Thử lại|Tải lại/ }).first().waitFor({ timeout: 12000 }).catch(() => {});
      const text = await page.locator('main').last().innerText();
      const problems = [];
      if (!(await page.getByRole('button', { name: /Thử lại|Tải lại/ }).count())) problems.push(`không có nút thử lại: "${text.replace(/\s+/g, ' ').slice(0, 120)}"`);
      if (/RAW_PG_ERROR|INTERNAL/.test(text)) problems.push('lộ thông điệp thô');
      report(`Lỗi 500 ở ${path}`, problems);
    }
  } catch (e) {
    failed += 1;
    console.log(`LỖI  chạy hết không ngoại lệ  → ${page.url()} ${e.message.split('\n')[0]}`);
  }
  if (crashes.length) report('Không có lỗi JavaScript', crashes);
  console.log(`GHI CHÚ  không có bảng để đo: ${empty.join('; ') || 'không'}`);
  console.log(`\n${measured} màn có bảng, ${failed} lỗi`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
