/* global require, process, console, setTimeout, localStorage */
// KIỂM giữ phiên đăng nhập trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #371): chuyển trang liên tục, hai tab cùng làm mới, máy chủ lỗi tạm thời, hết phiên thật. Chỉ đọc, không ghi dữ liệu.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 [UI_AUDIT_USER=.. UI_AUDIT_PASS=..] node scripts/ui-audit/session-refresh-check.cjs
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB;
if (!WEB) {
  console.error('Thiếu UI_AUDIT_WEB');
  process.exit(2);
}
let failed = 0;
const check = (name, ok, detail) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${!ok && detail ? '  → ' + String(detail).slice(0, 300) : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const REFRESH = /\/api\/v1\/auth\/refresh$/;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto(`${WEB}/login`);
    await page.locator('input').first().fill(process.env.UI_AUDIT_USER || 'dev.admin');
    await page.locator('input[type=password]').fill(process.env.UI_AUDIT_PASS || 'Dev@12345');
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    const nav = (p) => p.locator('nav').first().waitFor({ timeout: 20000 });
    const inside = async (p) => {
      await nav(p).catch(() => undefined);
      return (await p.locator('nav').count()) > 0 && !p.url().includes('/login');
    };
    check('đăng nhập', await inside(page), page.url());

    // Chuyển trang khi lượt làm mới còn đang bay: huỷ ở nhiều thời điểm khác nhau, kể cả sau khi máy chủ đã xoay token.
    for (let i = 0; i < 24; i++) {
      const seen = page.waitForRequest(REFRESH, { timeout: 8000 }).catch(() => null);
      page.goto(`${WEB}/patients?lan=${i}`, { waitUntil: 'commit' }).catch(() => undefined);
      await seen;
      await sleep((i % 8) * 8);
    }
    await page.goto(`${WEB}/patients`);
    check('chuyển trang liên tục 24 lần vẫn còn phiên', await inside(page), page.url());

    const second = await context.newPage();
    let kept = true;
    for (let i = 0; i < 6; i++) {
      await Promise.all([page.goto(`${WEB}/patients`), second.goto(`${WEB}/patients`)]);
      kept = (await inside(page)) && (await inside(second)) && kept;
    }
    check('hai tab cùng tải lại 6 lần vẫn còn phiên', kept, `${page.url()} ${second.url()}`);
    await second.close();

    for (const [name, handler] of [
      ['máy chủ trả 503', (route) => route.fulfill({ status: 503, contentType: 'text/html', body: '<html>503</html>' })],
      ['mất mạng', (route) => route.abort('failed')],
    ]) {
      await page.route(REFRESH, handler);
      await page.goto(`${WEB}/patients`);
      const notice = page.getByText('Không kết nối được tới hệ thống');
      await notice.waitFor({ timeout: 15000 }).catch(() => undefined);
      const hint = await page.evaluate(() => localStorage.getItem('nexamed_had_session'));
      check(`${name}: hiện màn thông báo, không về đăng nhập`, (await notice.count()) === 1 && !page.url().includes('/login') && hint === '1', page.url());
      if (process.env.UI_AUDIT_OUT) await page.screenshot({ path: `${process.env.UI_AUDIT_OUT}/session-unreachable.png` });
      await page.unroute(REFRESH);
      check(`${name}: hết sự cố thì tự vào lại`, await inside(page), page.url());
    }

    // Token truy cập hết hạn giữa chừng đúng lúc máy chủ lỗi: ở yên trong trang, hết sự cố thì dùng tiếp.
    const LIST = /\/api\/v1\/patients(\?|$)/;
    await page.route(REFRESH, (route) => route.abort('failed'));
    await page.route(LIST, (route) => (route.request().method() === 'GET' ? route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":{"code":"UNAUTHENTICATED","message":"x"}}' }) : route.continue()));
    await page.getByRole('searchbox').or(page.locator('input[type=text]')).first().fill('Nguyen');
    await sleep(3500);
    check('hết hạn giữa chừng lúc mất mạng: vẫn ở trong trang', !page.url().includes('/login') && (await page.locator('nav').count()) > 0, page.url());
    await page.unroute(LIST);
    await page.unroute(REFRESH);
    await page.goto(`${WEB}/patients`);
    check('sau đó tải lại vẫn còn phiên', await inside(page), page.url());

    await context.clearCookies();
    await page.goto(`${WEB}/patients`);
    await page.waitForURL(/\/login/, { timeout: 15000 }).catch(() => undefined);
    check('hết phiên thật: về đăng nhập kèm lời nhắn', page.url().includes('/login') && /hết hạn/.test(await page.locator('body').innerText()), page.url());
  } finally {
    await browser.close();
  }
  console.log(failed ? `HỎNG ${failed} mục` : 'XONG: đạt hết');
  process.exit(failed ? 1 : 0);
})();
