/* global document, getComputedStyle */
// CHỈ ĐỌC (chặn mọi lệnh ghi): mở mọi tab của mọi trang Báo cáo + Trung tâm báo cáo ở công ty thử, đo tiêu đề bảng ở 1280 và 1920:
// không viết hoa, 13px, độ đậm 500–600 (`font-semibold` của app dựng bằng Be Vietnam Medium), không tràn ô; trang không tràn ngang. Tab chưa có dữ liệu thì không có bảng để đo (in ở dòng GHI CHÚ).
// Nhiều tab trống ở công ty thử: chạy thêm với công ty mẫu bằng UI_AUDIT_TENANT + UI_AUDIT_USER + UI_AUDIT_PASS.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP>:5174 node scripts/ui-audit/report-table-header-check.cjs
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5174';
const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';
const PAGES = process.env.REPORT_PAGES?.split(',') ?? ['', '/revenue', '/doctors', '/quality', '/clinical', '/vaccination', '/patients', '/pharmacy', '/service-consumption', '/system', '/operations'];

function measure() {
  const root = [...document.querySelectorAll('main')].at(-1);
  const heads = [...root.querySelectorAll('[role="columnheader"], th')].filter((e) => e.offsetParent && !e.closest('.print-area') && e.textContent.trim());
  const bad = [];
  for (const e of heads) {
    const cs = getComputedStyle(e);
    const text = e.textContent.trim();
    if (cs.textTransform === 'uppercase') bad.push(`viết hoa "${text}"`);
    if (cs.fontSize !== '13px' || !(Number(cs.fontWeight) >= 500 && Number(cs.fontWeight) <= 600)) bad.push(`${cs.fontSize}/${cs.fontWeight} "${text}"`);
    if (e.scrollWidth > e.clientWidth + 1) bad.push(`tràn ô ${e.scrollWidth - e.clientWidth}px "${text}"`);
  }
  const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (over > 1) bad.push(`trang tràn ngang ${over}px`);
  return { count: heads.length, bad };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.route(/\/api\/v1\//, (r) => (r.request().method() === 'GET' || /\/auth\//.test(r.request().url()) ? r.fallback() : r.abort()));
  await page.route(/\/config\.json/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  let failed = 0;
  let measured = 0;
  const empty = [];
  const outside = [];
  const locked = [];
  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', process.env.UI_AUDIT_USER || 'dev.admin');
    await page.fill('#password', process.env.UI_AUDIT_PASS || 'Dev@12345');
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    for (const p of PAGES) {
      await page.goto(`${WEB}/reports${p}`);
      await page.locator('main h1, main [role="tab"]').first().waitFor({ timeout: 10000 }).catch(() => {});
      await page.waitForLoadState('networkidle');
      if ((await page.locator('main h1, main [role="tab"]').count()) === 0) {
        locked.push(p);
        continue;
      }
      const tabs = page.getByRole('tab');
      const total = Math.max(1, await tabs.count());
      for (let i = 0; i < total; i++) {
        let name = p || '/reports';
        if (await tabs.count()) {
          name += ` › ${(await tabs.nth(i).innerText()).trim()}`;
          await tabs.nth(i).click();
          await page.waitForTimeout(250);
          await page.waitForLoadState('networkidle');
          // Tab dẫn sang màn Kho, hoặc nhúng màn Quản trị: bảng của mảng khác, đổi ở đợt bảng danh sách #340.
          const away = !new URL(page.url()).pathname.startsWith('/reports');
          if (away || name.endsWith('Nhật ký kiểm toán')) {
            outside.push(name);
            if (away) {
              await page.goto(`${WEB}/reports${p}`);
              await tabs.first().waitFor({ timeout: 20000 });
            }
            continue;
          }
        }
        const problems = [];
        let count = 0;
        for (const width of [1280, 1920]) {
          await page.setViewportSize({ width, height: 800 });
          await page.waitForTimeout(120);
          const m = await page.evaluate(measure);
          count = Math.max(count, m.count);
          problems.push(...m.bad.map((b) => `${width}: ${b}`));
        }
        if (count === 0) empty.push(name);
        else measured += 1;
        if (problems.length) failed += 1;
        console.log(`${problems.length ? 'LỖI ' : 'ĐẠT '} ${name} (${count} tiêu đề)${problems.length ? '  → ' + problems.slice(0, 8).join(' | ') : ''}`);
      }
    }
  } catch (e) {
    failed += 1;
    console.log(`LỖI  chạy hết không ngoại lệ  → ${e.message.split('\n')[0]}`);
  }
  console.log(`GHI CHÚ  trang không mở được ở công ty này (gói tắt / không quyền): ${locked.join('; ') || 'không'}`);
  console.log(`GHI CHÚ  màn của mảng khác, không đo: ${outside.join('; ') || 'không'}`);
  console.log(`GHI CHÚ  không có tiêu đề để đo: ${empty.join('; ') || 'không'}`);
  console.log(`\n${measured} tab có bảng, ${failed} lỗi`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
