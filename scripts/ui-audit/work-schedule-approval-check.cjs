/* global require, process, console, fetch */
// KIỂM banner trạng thái duyệt tháng ở "Lịch của tôi" (#324, phần còn thiếu của work-schedule-redesign-check): tài khoản phạm vi CÁ NHÂN (bác sĩ `rl.doctor`)
// qua đủ 4 trạng thái bảng tháng — Nháp, Chờ duyệt, Đã duyệt (khoá), Trả lại (có lý do) — chụp Tuần + Tháng, kiểm banner, nút Gửi duyệt, ô bị khoá.
// TỰ TẠO đăng ký ca của tài khoản `rl.doctor` ở tháng kiểm bằng API — CHỈ chạy ở công ty thử riêng (`db:seed:dev-tenant` + `provision-sweep-accounts.cjs`), KHÔNG ở công ty mẫu.
// Chạy: PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_TENANT=<id công ty thử> [UI_AUDIT_WEB=http://<IP>:5174] [UI_AUDIT_MONTH=2027-02] UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/work-schedule-approval-check.cjs
// Mặc định kiểm tháng SAU tháng hiện tại 2 tháng (chưa ai đăng ký → bảng tháng sạch). Script tạm ghi `apps/web/public/config.json` và TRẢ LẠI khi xong.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5173';
const API = `${process.env.UI_AUDIT_API || 'http://localhost:3001'}/api/v1`;
const TENANT = process.env.UI_AUDIT_TENANT;
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'work-schedule-approval-check');
const ADMIN = { user: process.env.UI_AUDIT_ADMIN_USER || 'dev.admin', pass: process.env.UI_AUDIT_ADMIN_PASS || 'Dev@12345' };
const DOCTOR = { user: 'rl.doctor', pass: process.env.UI_AUDIT_PASS || '12345678' };
const CONFIG_PATH = path.join(__dirname, '..', '..', 'apps', 'web', 'public', 'config.json');
if (!TENANT) { console.error('Thiếu UI_AUDIT_TENANT (mã công ty thử)'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + String(detail).slice(0, 200) : ''}`);
}
async function call(p, { method = 'GET', token, json } = {}) {
  const res = await fetch(API + p, {
    method,
    headers: { ...(json ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: json ? JSON.stringify(json) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, data: body && body.data !== undefined ? body.data : body, body };
}
const pad = (n) => String(n).padStart(2, '0');
function defaultMonth() {
  const d = new Date(Date.now() + 7 * 3600_000);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`;
}
const MONTH = process.env.UI_AUDIT_MONTH || defaultMonth();
const [MY, MM] = MONTH.split('-').map(Number);
const MONTH_LABEL = `Tháng ${MM}/${MY}`; // giao diện không đệm số 0 ở tháng

async function login(u) {
  const r = await call('/auth/login', { method: 'POST', json: { tenantId: TENANT, username: u.user, password: u.pass } });
  if (r.status !== 200) throw new Error(`Đăng nhập ${u.user} lỗi ${r.status}`);
  return { token: r.data.accessToken, id: r.data.user && r.data.user.id };
}

(async () => {
  const originalConfig = fs.readFileSync(CONFIG_PATH, 'utf8');
  const cfg = JSON.parse(originalConfig);
  cfg.tenantId = TENANT;
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2) + '\n');
  let browser; let ctx; let page;
  try {
    const admin = await login(ADMIN);
    const doc = await login(DOCTOR);
    const me = (await call('/auth/me', { token: doc.token })).data;
    const docId = doc.id || (me && (me.id || (me.user && me.user.id)));
    const shifts = (await call('/work-shifts', { token: admin.token })).data.items.filter((s) => s.isActive).sort((a, b) => a.startTime.localeCompare(b.startTime));
    check('có ca làm việc và tài khoản bác sĩ thử', shifts.length >= 2 && !!docId, `ca=${shifts.length}`);

    // Đăng ký ca của bác sĩ ở tháng kiểm (ngày 1–5, trừ Chủ nhật phòng khám nghỉ nếu có lỗi thì bỏ qua)
    let made = 0;
    for (let d = 1; d <= 6; d++) {
      const day = `${MONTH}-${pad(d)}`;
      for (const s of shifts.slice(0, 2)) {
        const r = await call('/work-shift-assignments', { method: 'POST', token: doc.token, json: { workShiftId: s.id, workDate: day, userId: docId } });
        if (r.status === 200 || r.status === 201) made++;
      }
    }
    check('bác sĩ (phạm vi cá nhân) đăng ký được ca của tháng kiểm bằng API', made > 0, `${made} ô`);

    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    const jsErrors = [];
    page.on('pageerror', (e) => jsErrors.push(String(e).slice(0, 160)));
    await page.goto(WEB + '/login');
    await page.fill('#username', DOCTOR.user);
    await page.fill('#password', DOCTOR.pass);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

    async function openMonth() {
      await page.goto(WEB + '/work-schedule/mine');
      await page.waitForSelector('text=Lịch của tôi', { timeout: 15000 }).catch(() => {});
      await page.getByRole('button', { name: /^Tháng$/ }).first().click({ timeout: 4000 }).catch(() => {}); // giao diện nhớ chế độ xem lần trước
      // đi tới tháng kiểm bằng nút "tiếp" (tối đa 14 lần)
      for (let i = 0; i < 14; i++) {
        const txt = (await page.locator('main').innerText()).slice(0, 4000);
        if (txt.includes(MONTH_LABEL)) break;
        await page.getByRole('button', { name: 'Tháng sau' }).click();
        await page.waitForTimeout(500);
      }
      await page.waitForTimeout(1200);
    }
    async function bannerText() { return (await page.locator('main').innerText()).replace(/\s+/g, ' '); }
    async function shot(name) { await page.screenshot({ path: path.join(OUT, name + '.png') }); }

    // 1. NHÁP
    await openMonth();
    let txt = await bannerText();
    check(`Nháp: trang mở đúng ${MONTH_LABEL}`, txt.includes(MONTH_LABEL), txt.slice(0, 120));
    check('Nháp: banner hướng dẫn + nút Gửi duyệt cả tháng', /Gửi duyệt cả tháng/.test(txt));
    await shot('1-nhap-thang');

    // 2. CHỜ DUYỆT — gửi từ giao diện
    await page.getByRole('button', { name: 'Gửi duyệt cả tháng' }).first().click();
    await page.waitForTimeout(800);
    // hộp xác nhận (nếu có)
    const confirm = page.getByRole('button', { name: /^(Gửi duyệt|Gửi|Xác nhận)$/ });
    if (await confirm.count()) await confirm.last().click().catch(() => {});
    await page.waitForTimeout(1500);
    txt = await bannerText();
    check('Chờ duyệt: banner "chờ duyệt", không còn nút Gửi duyệt', /Đã gửi duyệt/.test(txt) && !/Gửi duyệt cả tháng/.test(txt), txt.slice(0, 220));
    await shot('2-cho-duyet-thang');

    // 3. TRẢ LẠI — quản lý trả lại có lý do
    const subs = await call(`/work-shift-assignments/submissions?month=${MONTH}`, { token: admin.token });
    const sub = (subs.data.items || []).find((s) => s.userId === docId || s.user === docId || (s.userName && /doctor|bác/i.test(s.userName))) || (subs.data.items || [])[0];
    check('quản lý thấy bảng tháng đã gửi', !!sub, `items=${(subs.data.items || []).length}`);
    if (sub) {
      const rt = await call(`/work-shift-assignments/submissions/${sub.id}/return`, { method: 'POST', token: admin.token, json: { version: sub.version, reason: 'Thiếu ca chiều ngày 3, vui lòng bổ sung' } });
      check('quản lý trả lại có lý do', rt.status === 200 || rt.status === 201, rt.status);
      await openMonth();
      txt = await bannerText();
      check('Trả lại: banner nêu lý do trả lại', /bị trả lại/.test(txt) && /Thiếu ca chiều/.test(txt), txt.slice(0, 220));
      check('Trả lại: có nút Gửi duyệt cả tháng', /Gửi duyệt cả tháng/.test(txt));
      await shot('3-tra-lai-thang');

      // gửi lại rồi duyệt
      await call('/work-shift-assignments/submissions/submit', { method: 'POST', token: doc.token, json: { month: MONTH } });
      const subs2 = await call(`/work-shift-assignments/submissions?month=${MONTH}`, { token: admin.token });
      const sub2 = (subs2.data.items || []).find((s) => s.id === sub.id) || (subs2.data.items || [])[0];
      const ap = await call(`/work-shift-assignments/submissions/${sub2.id}/approve`, { method: 'POST', token: admin.token, json: { version: sub2.version } });
      check('quản lý duyệt bảng tháng', ap.status === 200 || ap.status === 201, ap.status);
      await openMonth();
      txt = await bannerText();
      check('Đã duyệt: banner "đã duyệt", không còn nút Gửi duyệt', /Lịch đã duyệt không sửa/.test(txt) && !/Gửi duyệt cả tháng/.test(txt), txt.slice(0, 220));
      await shot('4-da-duyet-thang');
      // ca đã duyệt khoá: công tắc ca ở ngăn bên bị khoá + nút "Xin nghỉ"
      check('Đã duyệt: nhãn "Đã duyệt" cạnh tên tháng', /Đã duyệt/.test(txt));

      // Tuần của tháng đã duyệt: ca đăng ký có biểu tượng khoá, bấm mở menu xin nghỉ
      await page.getByRole('button', { name: /^Tuần$/ }).first().click();
      await page.waitForTimeout(1000);
      await shot('5-da-duyet-tuan');
    }
    check('không có lỗi JS', jsErrors.length === 0, jsErrors.join(' | '));
    await ctx.close();
  } catch (e) {
    check('script chạy không văng lỗi', false, e && e.message);
    try { if (typeof page !== 'undefined' && page) await page.screenshot({ path: path.join(OUT, 'loi.png') }); } catch (_) { /* bỏ qua */ }
  } finally {
    if (browser) await browser.close();
    fs.writeFileSync(CONFIG_PATH, originalConfig);
  }
  const ok = results.filter(Boolean).length;
  console.log(`\nKết quả: ${ok}/${results.length}  (ảnh ở ${OUT})`);
  process.exit(ok === results.length ? 0 : 1);
})();
