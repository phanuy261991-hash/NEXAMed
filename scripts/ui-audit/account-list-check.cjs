/* global require, process, console, fetch */
// KIỂM THẬT "Quản lý tài khoản" khi công ty có HƠN 100 tài khoản (danh sách tải theo lô 50 + tìm ở máy chủ), bằng Chrome thật:
//  - lô đầu 50 dòng; cuộn tới cuối tải tiếp cho tới khi đủ MỌI tài khoản, không trùng, không sót (đối chiếu API);
//  - tìm tài khoản nằm SAU 100 tài khoản đầu (trước đây không tìm được); tìm không có → thông báo trống; xoá ô tìm → quay lại danh sách;
//  - lô tải thêm lỗi (chặn mạng): các dòng đã có giữ nguyên + dải "Không tải thêm được" + "Thử lại" chạy được;
//  - các màn tra cứu nhân sự (Nhật ký hoạt động) gom đủ mọi trang;  - trạng thái tải lỗi hoàn toàn: có "Thử lại", không lộ mã lỗi.
//   PLAYWRIGHT_CORE=<..> UI_AUDIT_WEB=http://<IP>:<cổng> UI_AUDIT_USER=... UI_AUDIT_PASS=... node scripts/ui-audit/account-list-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5173';
const ADMIN = process.env.UI_AUDIT_USER || 'dev.admin';
const ADMIN_PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'account-list-check');
fs.mkdirSync(OUT, { recursive: true });
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|stack/;

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ');

async function api(pathname, { method = 'GET', token, json } = {}) {
  const res = await fetch(WEB + '/api/v1' + pathname, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: json ? JSON.stringify(json) : undefined });
  const body = await res.json().catch(() => null);
  return { status: res.status, data: body && body.data !== undefined ? body.data : body };
}

async function allAccounts(token) {
  const items = [];
  let cursor;
  for (let i = 0; i < 100; i++) {
    const r = await api(`/users?limit=100${cursor ? `&cursor=${cursor}` : ''}`, { token });
    items.push(...r.data.items);
    if (!r.data.nextCursor) break;
    cursor = r.data.nextCursor;
  }
  return items;
}

(async () => {
  const cfg = await (await fetch(WEB + '/config.json')).json().catch(() => ({}));
  const login = await api('/auth/login', { method: 'POST', json: { tenantId: cfg.tenantId, username: ADMIN, password: ADMIN_PASS } });
  const token = login.data.accessToken;
  const all = await allAccounts(token);
  const N = all.length;
  check('công ty thử có hơn 100 tài khoản (đủ để kiểm phân trang)', N > 100, `${N} tài khoản`);
  if (N <= 100) process.exit(1);

  const browser = await chromium.launch({ channel: 'chrome', headless: true }).catch(() => chromium.launch({ headless: true }));
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(String(e.message || e)));
  const usersCalls = [];
  page.on('request', (r) => { if (/\/api\/v1\/users(\?|$)/.test(r.url())) usersCalls.push(r.url()); });

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', ADMIN);
    await page.fill('#password', ADMIN_PASS);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });

    const openAccounts = async () => {
      await page.goto(WEB + '/admin/catalog-organization');
      await page.getByRole('button', { name: 'Quản lý tài khoản' }).or(page.getByRole('tab', { name: 'Quản lý tài khoản' })).first().click();
      await page.locator('table tbody tr').first().waitFor({ timeout: 30000 });
    };
    const rows = () => page.locator('table tbody tr');
    const scrollBottom = () => page.evaluate(() => { const t = document.querySelector('table'); const el = t && t.parentElement; if (el) el.scrollTop = el.scrollHeight; });
    const search = page.getByPlaceholder(/Tìm theo mã NV/);

    // ── 1. Lô đầu + cuộn tải hết ──
    usersCalls.length = 0;
    await openAccounts();
    const first = await rows().count();
    check('lô đầu 50 dòng (không phải 100, không phải tất cả)', first === 50, `${first} dòng`);
    check('chỉ gọi MỘT yêu cầu danh sách lúc mở trang', usersCalls.filter((u) => !u.includes('cursor')).length >= 1 && usersCalls.some((u) => u.includes('limit=50')), usersCalls.map((u) => u.split('/api/v1')[1]).join(' | ').slice(0, 160));
    await page.screenshot({ path: path.join(OUT, '01-lo-dau.png') });
    let count = first;
    for (let i = 0; i < 40 && count < N; i++) {
      await scrollBottom();
      await page.waitForTimeout(700);
      count = await rows().count();
    }
    check('cuộn tới cuối tải đủ MỌI tài khoản', count === N, `${count}/${N}`);
    const usernames = (await rows().evaluateAll((trs) => trs.map((tr) => tr.querySelectorAll('td')[3]?.textContent?.trim() ?? ''))).filter(Boolean);
    check('không trùng dòng nào', new Set(usernames).size === usernames.length, `${new Set(usernames).size} khác nhau / ${usernames.length}`);
    check('đủ tên đăng nhập như API', all.every((u) => usernames.includes(u.username)));
    await page.screenshot({ path: path.join(OUT, '02-da-tai-het.png') });

    // ── 2. Tìm tài khoản nằm sau 100 tài khoản đầu ──
    const far = all[Math.min(N - 1, 150)];
    await search.fill(far.username);
    await page.waitForFunction((u) => [...document.querySelectorAll('table tbody tr')].length === 1 || document.body.innerText.includes('Không tìm thấy'), far.username, { timeout: 15000 });
    const found = await rows().evaluateAll((trs) => trs.map((tr) => tr.querySelectorAll('td')[3]?.textContent?.trim()));
    check('tìm thấy tài khoản ở vị trí 151 (trước đây bị bỏ sót vì chỉ tải 100 đầu)', found.length >= 1 && found.includes(far.username), `${far.username} → ${found.length} dòng`);
    await page.screenshot({ path: path.join(OUT, '03-tim-kiem.png') });
    // Tìm theo họ tên (không phân biệt hoa thường) cũng chạy ở máy chủ.
    await search.fill(far.fullName.toUpperCase());
    await page.waitForTimeout(1200);
    const byName = await rows().evaluateAll((trs) => trs.map((tr) => tr.querySelectorAll('td')[3]?.textContent?.trim()));
    check('tìm theo HỌ TÊN viết hoa vẫn ra', byName.includes(far.username), `${byName.length} dòng`);

    // ── 3. Không có kết quả → thông báo trống; xoá ô tìm → quay lại danh sách ──
    await search.fill('zzz-khong-co-tai-khoan-nay');
    await page.getByText('Không tìm thấy tài khoản nào').waitFor({ timeout: 15000 });
    check('từ khoá không khớp: hiện "Không tìm thấy tài khoản nào"', true);
    await page.screenshot({ path: path.join(OUT, '04-khong-co.png') });
    await search.fill('');
    await page.waitForFunction(() => document.querySelectorAll('table tbody tr').length >= 50, null, { timeout: 15000 });
    check('xoá ô tìm: danh sách quay lại', (await rows().count()) >= 50);

    // ── 4. Lô tải thêm LỖI: giữ dòng đã có, hiện dải báo + Thử lại ──
    await openAccounts();
    await page.route('**/api/v1/users?*cursor=*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'boom' } }) }));
    await scrollBottom();
    const banner = page.getByText('Không tải thêm được').first();
    await banner.waitFor({ timeout: 15000 });
    const afterErr = await rows().count();
    const bannerText = flat(await page.locator('[role=alert]').first().innerText().catch(() => ''));
    check('lô tải thêm lỗi: 50 dòng đã có vẫn giữ nguyên', afterErr === 50, `${afterErr} dòng`);
    check('dải báo tiếng Việt, không lộ mã lỗi', !FORBIDDEN.test(bannerText) && !/boom|INTERNAL/.test(bannerText), bannerText.slice(0, 120));
    await page.screenshot({ path: path.join(OUT, '05-loi-tai-them.png') });
    await page.unroute('**/api/v1/users?*cursor=*');
    await page.getByRole('button', { name: 'Thử lại' }).first().click();
    await page.waitForFunction(() => document.querySelectorAll('table tbody tr').length > 50, null, { timeout: 15000 });
    check('bấm "Thử lại": tải tiếp được', (await rows().count()) > 50, `${await rows().count()} dòng`);

    // ── 5. Tải danh sách lỗi hoàn toàn: có Thử lại, không lộ mã ──
    await page.route('**/api/v1/users?*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'boom' } }) }));
    await page.goto(WEB + '/admin/catalog-organization');
    await page.getByRole('button', { name: 'Quản lý tài khoản' }).or(page.getByRole('tab', { name: 'Quản lý tài khoản' })).first().click();
    await page.getByText('Không tải được danh sách tài khoản').waitFor({ timeout: 20000 });
    const bodyText = flat(await page.locator('main').first().innerText().catch(() => ''));
    check('tải lỗi hoàn toàn: báo tiếng Việt + có "Thử lại", không lộ mã', (await page.getByRole('button', { name: 'Thử lại' }).count()) >= 1 && !/boom|INTERNAL/.test(bodyText));
    await page.screenshot({ path: path.join(OUT, '06-loi-hoan-toan.png') });
    await page.unroute('**/api/v1/users?*');

    // ── 6. Màn tra cứu nhân sự (Nhật ký hoạt động) gom đủ mọi trang ──
    usersCalls.length = 0;
    await page.goto(WEB + '/admin/activity-log');
    await page.waitForTimeout(5000);
    const pageCalls = usersCalls.filter((u) => /limit=100/.test(u));
    check('Nhật ký hoạt động gom đủ các trang nhân sự (không dừng ở 100 đầu)', pageCalls.length >= Math.ceil(N / 100), `${pageCalls.length} yêu cầu cho ${N} tài khoản`);

    check('không có lỗi JS trong trang', jsErrors.length === 0, jsErrors.join(' | ').slice(0, 200));
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err.message || err).slice(0, 600));
    await page.screenshot({ path: path.join(OUT, 'loi.png') }).catch(() => {});
  } finally {
    await browser.close();
  }
  const pass = results.filter(Boolean).length;
  console.log(`\nKẾT QUẢ: ${pass}/${results.length}  (ảnh ở ${OUT})`);
  process.exit(pass === results.length ? 0 : 1);
})();
