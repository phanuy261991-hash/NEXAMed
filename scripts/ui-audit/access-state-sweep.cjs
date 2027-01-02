/* global require, process, console, __dirname, document, window, PopStateEvent */
// QUÉT MỌI TRANG ở trạng thái KHÔNG CÓ QUYỀN và KHÔNG TÌM THẤY (ui-guidelines mục 17): phải hiện màn thông báo đủ nghĩa, gồm tiêu đề, một câu giải thích và nút về trang có thật.
//   khoá     tài khoản bị rút hết quyền, gõ thẳng đường dẫn
//   403      giao diện còn quyền nhưng máy chủ từ chối (quyền vừa bị thu hồi)
//   id       bản ghi không tồn tại (máy chủ trả 404 thật) và id sai dạng
//   url      đường dẫn không có trong ứng dụng, ở từng nhóm
//   gói tắt  phòng khám không có gói chức năng nào; chỉ bắt buộc không trắng trang, in ra để người đọc xem
// Chỉ đọc, không ghi dữ liệu. Biến môi trường như api-failure-sweep.cjs; UI_AUDIT_ONLY=<chữ,...> lọc theo đường dẫn.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5174';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'access-state-sweep');
const ONLY = (process.env.UI_AUDIT_ONLY || '').split(',').filter(Boolean);
const LANES = Number(process.env.UI_AUDIT_LANES || 4);
fs.mkdirSync(OUT, { recursive: true });

const FORBIDDEN = /TypeError|undefined|\bNaN\b|Unexpected|Bad Request|Forbidden|PERMISSION_DENIED|NOT_FOUND|VALIDATION|uuid|\[object|(lỗi|mã|http|status) ?[45]\d\d\b/i;
const FAKE_ID = '01a00000-0000-7000-8000-000000000000';
// Trang mở cho mọi người đã đăng nhập, tự lọc nội dung theo quyền.
const OPEN_TO_ALL = ['/', '/reports'];

const source = fs.readFileSync(path.join(__dirname, '../../apps/web/src/app/router.tsx'), 'utf8');
const all = [...new Set([...source.matchAll(/path: '([^'*]+)'/g)].map((m) => m[1]))].filter((p) => !p.startsWith('/') && !/^(admin|paraclinical\/queue|inventory\/reports\/transfer-shrinkage)$/.test(p));
const jobs = [];
for (const p of ['', ...all]) {
  const url = '/' + p.replace(/:\w+/g, FAKE_ID);
  jobs.push({ mode: 'khoá', url });
  if (url !== '/reports') jobs.push({ mode: '403', url }); // Trung tâm báo cáo không tải gì từ máy chủ
  if (!p.includes(':')) jobs.push({ mode: 'gói tắt', url });
  else jobs.push({ mode: 'id', url }, { mode: 'id', url: '/' + p.replace(/:\w+/g, 'sai-dang') });
}
for (const group of new Set(all.map((p) => p.split('/')[0]))) jobs.push({ mode: 'url', url: `/${group}/khong-co/trang-nay/that` });
jobs.push({ mode: 'url', url: '/khong-co-trang-nay' });
const queue = jobs.filter((j) => ONLY.length === 0 || ONLY.some((o) => j.url.includes(o)));

const MODES = ['khoá', '403', 'id', 'url', 'gói tắt'];
queue.sort((a, b) => MODES.indexOf(a.mode) - MODES.indexOf(b.mode));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const rows = [];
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
    let mode = 'login';
    let errors = [];
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
    await page.route('**/config.json', async (route) => {
      const res = await route.fetch();
      await route.fulfill({ response: res, json: { ...(await res.json()), apiBaseUrl: '' } });
    });
    await page.route('**/api/v1/**', async (route) => {
      const request = route.request();
      const { pathname } = new URL(request.url());
      const isAuth = /\/auth\//.test(pathname);
      if (request.method() !== 'GET' && !isAuth) return route.abort(); // không bao giờ ghi
      if (isAuth && mode === 'khoá') {
        const res = await route.fetch();
        const json = await res.json().catch(() => null);
        for (const holder of [json?.data, json?.data?.user]) if (holder?.permissions) Object.assign(holder, { permissions: {}, roles: ['KHONG_QUYEN'] });
        return json ? route.fulfill({ response: res, json }) : route.fulfill({ response: res });
      }
      if (mode === 'gói tắt' && pathname.endsWith('/clinic/modules')) {
        const res = await route.fetch();
        const json = await res.json();
        return route.fulfill({ response: res, json: { ...json, data: { ...json.data, enabled: [] } } });
      }
      if (mode === '403' && !isAuth && !/\/clinic\/modules$/.test(pathname)) return route.fulfill({ status: 403, contentType: 'application/json', body: '{"error":{"code":"PERMISSION_DENIED","message":"Bạn không có quyền thực hiện thao tác này."}}' });
      return route.continue();
    });
    await page.goto(WEB + '/login');
    await page.fill('#username', process.env.UI_AUDIT_USER || 'dev.admin');
    await page.fill('#password', process.env.UI_AUDIT_PASS || 'Dev@12345');
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));

    const read = () =>
      page.evaluate(() => {
        const main = document.querySelector('main') ?? document.body;
        const title = document.querySelector('#access-denied-title, #app-error-title');
        const visible = (e) => e.getClientRects().length > 0;
        return {
          path: document.location.pathname,
          title: title?.textContent.trim() ?? null,
          kind: title?.id ?? null,
          exits: [...main.querySelectorAll('button, a')].filter((e) => visible(e) && /Về |Quay lại|Mở Cấu hình/.test(e.textContent)).length,
          busy: [...main.querySelectorAll('.animate-pulse, .animate-spin')].filter(visible).length,
          alerts: [...main.querySelectorAll('[role=alert]')].filter(visible).map((e) => e.innerText.replace(/\s+/g, ' ')),
          text: main.innerText.replace(/\s+/g, ' ').trim(),
        };
      });
    const judge = (job, s) => {
      const problems = [];
      if (FORBIDDEN.test(s.text)) problems.push(`lộ chữ kỹ thuật "${s.text.match(FORBIDDEN)[0]}"`);
      if (s.text.length < 15) problems.push('trang trắng');
      if (s.busy) problems.push('quay mãi');
      if (errors.length) problems.push(`lỗi JavaScript: ${errors[0]}`);
      if (job.mode === 'url' && s.title !== 'Không mở được trang này') problems.push('không hiện màn "Không mở được trang này"');
      if (job.mode === 'khoá' && !OPEN_TO_ALL.includes(job.url) && s.title !== 'Không có quyền truy cập') problems.push('không hiện màn "Không có quyền truy cập"');
      if (job.mode === 'id' && s.kind !== 'access-denied-title') problems.push('không hiện màn thông báo chung cho bản ghi không mở được');
      if (job.mode === '403' && !s.title && !/không có quyền|chưa được cấp quyền|không được xem/i.test(s.text)) problems.push('không nói là thiếu quyền');
      if (s.title && s.exits === 0) problems.push('màn thông báo không có nút đi tiếp');
      return problems;
    };

    const go = (url) =>
      page.evaluate((to) => {
        window.history.pushState({ idx: 1 }, '', to);
        window.dispatchEvent(new PopStateEvent('popstate', { state: { idx: 1 } }));
      }, url);

    while (index < queue.length) {
      const job = queue[index++];
      errors = [];
      try {
        if (mode !== job.mode) {
          // Đổi chế độ thì tải lại cả ứng dụng để quyền và dữ liệu đã nhớ làm lại từ đầu; cùng chế độ thì chuyển trang bên trong cho nhanh.
          mode = job.mode;
          await page.goto(WEB + job.url, { waitUntil: 'domcontentloaded' });
          await page.locator('main').first().waitFor();
        } else {
          // Ghé một đường dẫn lạ trước để chắc rằng thứ đọc được sau đó là của trang mới, không phải của trang vừa rời.
          if (job.mode !== 'url') {
            await go('/trung-gian-khong-co');
            await page.getByText('Không mở được trang này').first().waitFor();
          }
          await go(job.url);
          if (job.mode !== 'url') await page.getByText('Không mở được trang này').first().waitFor({ state: 'detached' });
        }
        await page.waitForTimeout(400);
        let s = await read();
        let problems = judge(job, s);
        // Có thể còn đang tự thử lại: chỉ kết luận sau khoảng 8 giây.
        for (let i = 0; problems.length && i < 20; i++) {
          await page.waitForTimeout(400);
          s = await read();
          problems = judge(job, s);
        }
        const row = { ...job, problems, shown: s.title ?? (s.alerts[0] || s.text.slice(0, 130)) };
        if (problems.length) {
          row.file = `${String(rows.length).padStart(3, '0')}.png`;
          await page.screenshot({ path: path.join(OUT, row.file) });
        }
        rows.push(row);
      } catch (e) {
        rows.push({ ...job, problems: [`kịch bản dừng, ${e.message.split('\n')[0]}`], shown: '' });
      }
    }
    await ctx.close();
  }

  await Promise.all(Array.from({ length: LANES }, lane));
  await browser.close();
  const bad = rows.filter((r) => r.problems.length);
  for (const m of MODES) {
    const group = rows.filter((r) => r.mode === m);
    console.log(`${m}: ${group.filter((r) => !r.problems.length).length}/${group.length} đạt`);
  }
  const line = (r) => `${r.mode} ${r.url.replaceAll(FAKE_ID, ':id')}`;
  for (const r of bad.sort((a, b) => line(a).localeCompare(line(b)))) console.log(`LỖI  ${line(r)}: ${r.problems.join('; ')} | thấy: ${r.shown} [${r.file ?? ''}]`);
  for (const r of rows.filter((x) => x.mode === 'gói tắt' && /chưa được cấp|chưa bật|đang tắt/i.test(x.shown))) console.log(`GÓI  ${r.url}: ${r.shown}`);
  console.log(bad.length ? `\n${bad.length} CHỖ LỖI` : '\nTẤT CẢ ĐẠT');
  process.exit(bad.length ? 1 : 0);
})().catch((e) => {
  console.error('LỖI KỊCH BẢN:', e.message);
  process.exit(2);
});
