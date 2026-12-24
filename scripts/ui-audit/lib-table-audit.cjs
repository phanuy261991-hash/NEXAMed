// Khung chung CHỈ ĐỌC cho các kịch bản đo bảng theo ui-guidelines 9f/9i (#340): đăng nhập, chặn mọi lệnh ghi, đo bảng ở 1280/1920 rồi quét 10 cỡ màn, gom kết quả.
// Dùng: `runTableAudit({ parts: { lists: async (t) => { await t.open('/x'); await t.check('Màn X'); } } })`. UI_AUDIT_PART=<tên phần> để chạy song song từng phần.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { sweepScreens } = require('./lib-screen-sweep.cjs');
const { measureTables } = require('./lib-table-measure.cjs');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5174';
const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';

async function runTableAudit({ parts }) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const crashes = [];
  const empty = [];
  let failed = 0;
  let measured = 0;
  page.on('pageerror', (e) => crashes.push(e.message.split('\n')[0]));
  await page.route(/\/api\/v1\//, (r) => (r.request().method() === 'GET' || /\/auth\//.test(r.request().url()) ? r.fallback() : r.abort()));
  await page.route(/\/config\.json/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));

  const report = (name, problems) => {
    if (problems.length) failed += 1;
    console.log(`${problems.length ? 'LỖI ' : 'ĐẠT '} ${name}${problems.length ? '  → ' + problems.slice(0, 10).join(' | ') : ''}`);
  };
  const settle = async () => {
    await page.waitForTimeout(350);
    await page.waitForLoadState('networkidle');
    // Đổi mục trong trang không kích hoạt lại networkidle: chờ khung xương tải dữ liệu biến mất.
    await page.waitForFunction(() => !document.querySelector('.animate-pulse'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(100);
  };
  const open = async (path) => {
    await page.goto(WEB + path);
    await page.locator('main').last().waitFor({ timeout: 15000 });
    await settle();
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
    await page.evaluate(() => [...document.querySelectorAll('main table, main [role="table"]')].at(-1)?.scrollIntoView({ block: 'center' })); // để ảnh chụp thấy bảng
    measured += 1;
    problems.push(...(await sweepScreens(page, { shotDir: process.env.SHOT_DIR, name: name.replace(/[^\p{L}\d]+/gu, '-') })));
    report(`${name} (${count} bảng)`, problems);
  };
  /** Mọi API khớp `pattern` trả 500: màn phải có thông báo và nút thử lại, không lộ thông điệp thô. */
  const checkServerError = async (pattern, screens) => {
    await page.route(pattern, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'INTERNAL', message: 'RAW_PG_ERROR' }) }));
    for (const [name, show] of screens) {
      await show();
      const retry = page.getByRole('button', { name: /Thử lại|Tải lại/ });
      await retry.first().waitFor({ timeout: 12000 }).catch(() => {});
      const text = await page.locator('main').last().innerText();
      const problems = [];
      if (!(await retry.count())) problems.push(`không có nút thử lại: "${text.replace(/\s+/g, ' ').slice(0, 120)}"`);
      if (/RAW_PG_ERROR|INTERNAL/.test(text)) problems.push('lộ thông điệp thô');
      report(`Lỗi 500: ${name}`, problems);
    }
  };

  await page.goto(WEB + '/login');
  await page.fill('#username', process.env.UI_AUDIT_USER || 'dev.admin');
  await page.fill('#password', process.env.UI_AUDIT_PASS || 'Dev@12345');
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

  for (const [part, fn] of Object.entries(parts)) {
    if (process.env.UI_AUDIT_PART && process.env.UI_AUDIT_PART !== part) continue;
    try {
      await fn({ page, open, settle, check, report, empty, checkServerError });
    } catch (e) {
      failed += 1;
      console.log(`LỖI  phần ${part} chạy hết không ngoại lệ  → ${page.url()} ${e.message.split('\n')[0]}`);
    }
  }
  if (crashes.length) report('Không có lỗi JavaScript', crashes);
  console.log(`GHI CHÚ  không có bảng để đo: ${empty.join('; ') || 'không'}`);
  console.log(`\n${measured} màn có bảng, ${failed} lỗi`);
  await browser.close();
  process.exit(failed ? 1 : 0);
}

module.exports = { runTableAudit };
