/* global require, process, console, __dirname, document, window, getComputedStyle */
// QUÉT MỌI TRANG khi máy chủ lỗi lúc TẢI dữ liệu (ui-guidelines mục 17, 17b): mọi lệnh đọc trả 500 kèm thông điệp tiếng Anh (hoặc mất mạng với UI_AUDIT_MODE=offline), trừ đăng nhập và công tắc.
// Trang có tham số còn được thử với id không tồn tại (máy chủ trả 404 thật). Mỗi trang, mỗi tab, mỗi mục danh mục phải: báo lỗi tiếng Việt, không lộ chữ kỹ thuật, không trắng, không quay mãi,
// không nói "Chưa có dữ liệu" khi thật ra chưa tải được. Chỉ đọc, không ghi dữ liệu.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/api-failure-sweep.cjs
//   UI_AUDIT_ONLY=reports,patients chỉ quét đường dẫn chứa các chữ này.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5174';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'api-failure-sweep');
const OFFLINE = process.env.UI_AUDIT_MODE === 'offline';
const ONLY = (process.env.UI_AUDIT_ONLY || '').split(',').filter(Boolean);
const LANES = Number(process.env.UI_AUDIT_LANES || 4);
fs.mkdirSync(OUT, { recursive: true });

const FORBIDDEN = /TypeError|undefined|\bNaN\b|Unexpected|Failed to fetch|NetworkError|Bad Request|Bad Gateway|Internal Server|went wrong|INTERNAL|NOT_FOUND|SERVICE_UNAVAILABLE|ECONN|\[object|stack trace/;
const ERROR_TEXT = /(Không|Chưa) (tải|mở|lấy|đọc|kiểm tra|kết nối) được|Có lỗi xảy ra|gặp sự cố|Không tìm thấy hồ sơ|Thử lại|không có quyền/i;
const EMPTY_TEXT = /^(Chưa có|Không có|Chưa ghi nhận|Không tìm thấy)/;
// Đăng nhập, quyền và công tắc vẫn chạy: nếu chặn thì cả trang bị ẩn, không kiểm được gì.
const PASS_THROUGH = /\/api\/v1\/(auth\/|clinic\/modules|clinic-settings\/|clinic-profile$)/;
// Lệnh chạy ngầm cho mục khác của trang, chưa dùng ở mục đang mở: trạng thái đầu không cần báo.
const BACKGROUND = { '/admin/system-config': '/backup-config' };
const FAKE_ID = '01a00000-0000-7000-8000-000000000000';

const source = fs.readFileSync(path.join(__dirname, '../../apps/web/src/app/router.tsx'), 'utf8');
const all = [...new Set([...source.matchAll(/path: '([^'*]+)'/g)].map((m) => m[1]))]
  .filter((p) => !p.startsWith('/') && !/^(admin|paraclinical\/queue|inventory\/reports\/transfer-shrinkage)$/.test(p))
  .filter((p) => ONLY.length === 0 || ONLY.some((o) => p.includes(o)));
const jobs = ONLY.length ? [] : [{ url: '/', mode: 'fail' }];
for (const p of all) {
  const url = '/' + p.replace(/:\w+/g, FAKE_ID);
  jobs.push({ url, mode: 'fail' });
  if (p.includes(':') && !OFFLINE) jobs.push({ url, mode: 'missing' });
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const findings = [];
  const review = [];
  let states = 0;
  let index = 0;

  async function lane() {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    // Thử lại tự động của React Query chờ 1, 2, 4 giây; rút ngắn để quét nhanh, số lần thử giữ nguyên.
    await ctx.addInitScript(() => {
      const original = window.setTimeout;
      window.setTimeout = (fn, ms, ...rest) => original(fn, ms === 1000 || ms === 2000 || ms === 4000 ? 20 : ms, ...rest);
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    await page.route('**/config.json', async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, json: { ...(await res.json()), apiBaseUrl: '' } });
    });
    await page.goto(WEB + '/login');
    await page.fill('#username', process.env.UI_AUDIT_USER || 'dev.admin');
    await page.fill('#password', process.env.UI_AUDIT_PASS || 'Dev@12345');
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));

    let mode = 'fail';
    let failed = new Set();
    let shell = new Set();
    let pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 120)));
    await page.route('**/api/v1/**', (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      if (request.method() !== 'GET' && !/\/auth\//.test(pathname)) return route.abort(); // không bao giờ ghi
      if (mode === 'missing' || request.method() !== 'GET' || PASS_THROUGH.test(pathname)) return route.continue();
      const call = pathname.replace('/api/v1', '');
      if (!shell.has(call)) failed.add(call);
      return OFFLINE ? route.abort() : route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL_ERROR","message":"Internal Server Error: something went wrong"}}' });
    });

    const inspect = async (label) => {
      states++;
      // Trang có thể còn đang tự thử lại: chưa đạt thì xem lại, chỉ kết luận sau khoảng 8 giây.
      for (let attempt = 0; ; attempt++) {
        const { problems, notes } = await evaluate(label);
        if (problems.length && attempt < 4) {
          await page.waitForTimeout(2000);
          continue;
        }
        review.push(...notes);
        if (problems.length) {
          const file = `${String(findings.length + 1).padStart(3, '0')}.png`;
          findings.push(`${label}: ${problems.join('; ')}  [${file}; ${[...failed].slice(0, 5).join(', ')}]`);
          await page.screenshot({ path: path.join(OUT, file) });
        }
        return;
      }
    };
    const evaluate = async (label) => {
      await page.waitForFunction(() => document.querySelectorAll('main .animate-pulse').length === 0, null, { timeout: 15000 }).catch(() => undefined);
      await page.waitForTimeout(250);
      const s = await page.evaluate(() => {
        const main = document.querySelector('main') ?? document.body;
        const visible = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
        const leaves = [...main.querySelectorAll('p,h1,h2,h3,h4,span,div,td')].filter((e) => visible(e) && e.children.length === 0 && e.textContent.trim());
        return {
          text: main.innerText,
          body: document.body.innerText,
          screen: document.querySelector('#app-error-title')?.textContent ?? null,
          pulse: [...main.querySelectorAll('.animate-pulse')].filter(visible).length,
          lines: leaves.map((e) => e.textContent.trim()),
        };
      });
      const problems = [];
      const notes = [];
      const shown = s.screen !== null || ERROR_TEXT.test(s.text);
      const empties = [...new Set(s.lines.filter((l) => EMPTY_TEXT.test(l) && !ERROR_TEXT.test(l)))];
      if (FORBIDDEN.test(s.body)) problems.push(`lộ chữ kỹ thuật "${s.body.match(FORBIDDEN)[0]}"`);
      if (s.text.replace(/\s/g, '').length < 15) problems.push('trang trắng');
      if (s.pulse > 0) problems.push(`còn ${s.pulse} khung đang tải`);
      if (failed.size > 0 && !shown) problems.push(`không báo lỗi${empties.length ? `, lại ghi "${empties.slice(0, 2).join('", "')}"` : ''}`);
      if (mode === 'missing' && !shown) problems.push('id không tồn tại mà không có thông báo');
      if (/biến cố|lỗi hiển thị|gặp lỗi/i.test(s.screen ?? '')) problems.push(`màn lỗi không lường trước: ${s.screen}`);
      if (pageErrors.length) problems.push(`lỗi JavaScript: ${pageErrors[0]}`);
      if (shown && empties.length) notes.push(`${label}: có báo lỗi nhưng còn ghi "${empties.slice(0, 3).join('", "')}"`);
      if (shown && failed.size > 0 && s.screen === null && !/Thử lại/.test(s.text)) notes.push(`${label}: báo lỗi không có nút Thử lại`);
      return { problems, notes };
    };
    const reset = () => {
      failed = new Set();
      pageErrors = [];
    };

    // Trang không tải gì của riêng mình: các lệnh còn lại là của khung (số đếm trên menu, đầu trang in), lỗi thì chỉ ẩn số đếm.
    await page.goto(WEB + '/reports');
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => undefined);
    shell = new Set(failed);

    while (index < jobs.length) {
      const job = jobs[index++];
      mode = job.mode;
      reset();
      const name = `${job.url.replaceAll(FAKE_ID, ':id')} (${mode === 'missing' ? 'id không có' : OFFLINE ? 'mất mạng' : '500'})`;
      try {
        await page.goto(WEB + job.url, { waitUntil: 'domcontentloaded' });
        await page.locator('main').first().waitFor();
        await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
        failed.delete(BACKGROUND[job.url]);
        await inspect(name);
        if (mode === 'missing') continue;
        // Từng tab, từng mục danh mục của trang.
        const controls = page.locator('main [role="tab"], main button.rounded-full.whitespace-nowrap, main .w-60 button');
        const count = Math.min(await controls.count(), 20);
        for (let i = 1; i < count; i++) {
          const control = controls.nth(i);
          if (!(await control.isVisible().catch(() => false))) continue;
          const label = (await control.innerText()).trim().replace(/\s+/g, ' ');
          reset();
          if (!(await control.click({ timeout: 4000 }).then(() => true, () => false))) continue; // nút đang khoá hoặc bị che
          await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined);
          await inspect(`${name} › ${label}`);
        }
      } catch (e) {
        findings.push(`${name}: kịch bản dừng, ${e.message.split('\n')[0]}`);
      }
    }
    await ctx.close();
  }

  await Promise.all(Array.from({ length: LANES }, lane));
  await browser.close();
  console.log(`Đã quét ${jobs.length} lượt mở trang, ${states} trạng thái.`);
  for (const f of findings.sort()) console.log('LỖI ', f);
  for (const r of review.sort()) console.log('XEM ', r);
  console.log(findings.length ? `\n${findings.length} CHỖ LỖI` : '\nTẤT CẢ ĐẠT');
  process.exit(findings.length ? 1 : 0);
})().catch((e) => {
  console.error('LỖI KỊCH BẢN:', e.message);
  process.exit(2);
});
