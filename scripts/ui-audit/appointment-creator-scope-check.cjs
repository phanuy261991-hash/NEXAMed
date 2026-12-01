/* global require, process, console, fetch, document */
// KIỂM phạm vi lịch hẹn "Do tôi tạo" (docs/DECISIONS.md #323) trên Chrome thật: dựng vai trò giới hạn + tài khoản bằng API, rồi thao tác thật ở lưới/danh sách/hộp thông báo/Tiếp nhận,
// ma trận quyền, công tắc ở Cấu hình lịch hẹn, trạng thái lỗi, cỡ màn hình. TỰ TẠO dữ liệu thử tiền tố KIEM — CHỈ chạy ở công ty thử riêng (db:seed:dev-tenant), KHÔNG chạy ở công ty mẫu.
// Chạy: PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_WEB=http://localhost:5173 UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/appointment-creator-scope-check.cjs
// Cần: web (5173 hoặc dev:lan) + API 3001 đang chạy; script tạm ghi mã công ty vào apps/web/public/config.json và TRẢ LẠI khi xong.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5173';
const API = `${process.env.UI_AUDIT_API || 'http://localhost:3001'}/api/v1`;
const TENANT = process.env.UI_AUDIT_TENANT;
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'appointment-creator-scope-check');
const ADMIN = { user: process.env.UI_AUDIT_ADMIN_USER || 'dev.admin', pass: process.env.UI_AUDIT_ADMIN_PASS || 'Dev@12345' };
const PASS = '12345678';
const CONFIG_PATH = path.join(__dirname, '..', '..', 'apps', 'web', 'public', 'config.json');
if (!TENANT) { console.error('Thiếu UI_AUDIT_TENANT (mã công ty thử)'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + String(detail).slice(0, 220) : ''}`);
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
async function apiLogin(username, password) {
  const r = await call('/auth/login', { method: 'POST', json: { tenantId: TENANT, username, password } });
  return r.status === 200 ? r.data : null;
}

// ---------- Dựng dữ liệu bằng API ----------
async function setup() {
  const admin = await apiLogin(ADMIN.user, ADMIN.pass);
  if (!admin) throw new Error('Đăng nhập quản trị công ty thử lỗi');
  const token = admin.accessToken;
  const hours = { open: '06:00', close: '20:00' };
  const upd = await call('/clinic-settings', { method: 'PATCH', token, json: { appointmentCreatorScopeEnabled: true, businessHours: { monday: hours, tuesday: hours, wednesday: hours, thursday: hours, friday: hours, saturday: hours, sunday: hours } } });
  if (upd.status !== 200) throw new Error('Bật công tắc lỗi ' + upd.status + ' ' + JSON.stringify(upd.body).slice(0, 200));

  const roles = (await call('/roles?limit=200', { token })).data.items;
  const byName = (n) => roles.find((r) => r.name === n || r.code === n);
  let restricted = roles.find((r) => r.name === 'KIEMLETAN');
  if (!restricted) {
    const created = await call('/roles', { method: 'POST', token, json: { name: 'KIEMLETAN' } });
    if (created.status !== 200) throw new Error('Tạo vai trò lỗi ' + JSON.stringify(created.body).slice(0, 200));
    restricted = created.data;
  }
  const recep = byName('receptionist');
  const recepMatrix = (await call(`/roles/${recep.id}/permissions`, { token })).data;
  const mine = (await call(`/roles/${restricted.id}/permissions`, { token })).data;
  const entries = recepMatrix.permissions
    .filter((p) => p.dataScope !== 'none')
    .map((p) => ({ permissionId: p.permissionId, dataScope: ['appointment.read', 'appointment.update', 'appointment.cancel'].includes(`${p.module}.${p.action}`) ? 'created' : p.dataScope }));
  const saved = await call(`/roles/${restricted.id}/permissions`, { method: 'PUT', token, json: { version: mine.role.version, entries } });
  if (saved.status !== 200) throw new Error('Lưu ma trận lỗi ' + saved.status + ' ' + JSON.stringify(saved.body).slice(0, 200));

  async function ensureUser(username, role) {
    const existing = await apiLogin(username, PASS);
    if (existing) return existing.user ?? existing;
    const res = await call('/users', { method: 'POST', token, json: { username, password: PASS, fullName: `KIEM ${username}`, displayName: `KIEM ${username}`, roleIds: [role.id] } });
    if (res.status !== 200 && res.status !== 201) throw new Error(`Tạo ${username} lỗi ${res.status} ${JSON.stringify(res.body).slice(0, 160)}`);
    return res.data;
  }
  const doctor = await ensureUser('kiem.bs', byName('doctor'));
  await ensureUser('kiem.gh1', restricted);
  await ensureUser('kiem.gh2', restricted);
  await ensureUser('kiem.chung', recep);
  const doctorLogin = await apiLogin('kiem.bs', PASS);
  const doctorId = doctorLogin.user?.id ?? doctor.id;

  // Đặt lịch hôm nay (giờ Việt Nam) bằng từng tài khoản.
  const vn = new Date(Date.now() + 7 * 3600_000);
  const day = `${vn.getUTCFullYear()}-${String(vn.getUTCMonth() + 1).padStart(2, '0')}-${String(vn.getUTCDate()).padStart(2, '0')}`;
  const at = (h, m) => new Date(Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate(), h - 7, m)).toISOString();
  const gh1 = await apiLogin('kiem.gh1', PASS);
  const gh2 = await apiLogin('kiem.gh2', PASS);
  const existing = (await call(`/appointments?date=${day}&limit=100`, { token: admin.accessToken })).data.items;
  const names = new Set(existing.map((a) => a.fullName));
  async function book(login, h, m, name) {
    if (names.has(name)) return;
    const res = await call('/appointments', { method: 'POST', token: login.accessToken, json: { doctorId, fullName: name, phone: '0987000111', reason: 'Khám thử', scheduledAt: at(h, m), durationMinutes: 30, source: 'phone' } });
    if (res.status !== 200) throw new Error(`Đặt lịch ${name} lỗi ${res.status} ${JSON.stringify(res.body).slice(0, 160)}`);
  }
  await book(gh1, 9, 0, 'KIEM Khách của GH1');
  await book(gh2, 9, 30, 'KIEM Khách của GH2');
  await book(gh2, 10, 0, 'KIEM Khách của GH2 thứ hai');
  return { doctorId, day };
}

async function webLogin(page, user) {
  await page.goto(WEB + '/login');
  await page.fill('#username', user);
  await page.fill('#password', user === ADMIN.user ? ADMIN.pass : PASS);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 25000 });
  const skip = page.getByRole('button', { name: 'Bỏ qua' });
  if (await skip.isVisible({ timeout: 2500 }).catch(() => false)) await skip.click();
}
async function logout(page) { await page.context().clearCookies(); await page.evaluate(() => { try { sessionStorage.clear(); localStorage.clear(); } catch { /* bỏ qua */ } }); }
async function openAppointments(page) {
  await page.goto(WEB + '/appointments');
  const skip = page.getByRole('button', { name: 'Bỏ qua' });
  if (await skip.isVisible({ timeout: 2000 }).catch(() => false)) await skip.click();
  await page.waitForSelector('text=lịch hẹn', { timeout: 20000 });
  await page.waitForTimeout(1200);
}

(async () => {
  const originalConfig = fs.readFileSync(CONFIG_PATH, 'utf8');
  let browser;
  try {
    const cfg = JSON.parse(originalConfig);
    fs.writeFileSync(CONFIG_PATH, JSON.stringify({ ...cfg, tenantId: TENANT }, null, 2) + '\n');
    const { day } = await setup();
    check('dựng dữ liệu thử bằng API (vai trò KIEMLETAN, 4 tài khoản, 3 lịch)', true, day);

    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const errors = [];
    async function newPage(w = 1440, h = 900) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h } });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      return page;
    }

    // ===== Vai trò giới hạn =====
    let page = await newPage();
    await webLogin(page, 'kiem.gh1');
    await openAppointments(page);
    await page.screenshot({ path: path.join(OUT, '1-luoi-gioi-han.png') });
    const body = await page.locator('body').innerText();
    check('lưới: thấy tên khách của MÌNH', body.includes('KIEM Khách của GH1'));
    check('lưới: KHÔNG lộ tên khách người khác', !body.includes('KIEM Khách của GH2'));
    check('toolbar có chip "Do tôi tạo", "Người khác tạo" và dòng chú thích', /Do tôi tạo/.test(body) && /Người khác tạo/.test(body) && /chỉ hiện ô bận/.test(body));
    const locked = await page.locator('button[title="Lịch do người khác tạo"]').count();
    check('lưới: có thẻ khoá cho lịch người khác (2 thẻ)', locked === 2, locked);
    const lockedStyle = await page.evaluate(() => {
      const el = document.querySelector('button[title="Lịch do người khác tạo"]');
      const cs = getComputedStyle(el);
      return { dashed: cs.borderTopStyle, text: el.innerText.replace(/\n/g, ' | ') };
    });
    check('thẻ khoá: viền đứt + nội dung "Đã có lịch" (không tên/nguồn)', lockedStyle.dashed === 'dashed' && /Đã có lịch/.test(lockedStyle.text) && !/Điện thoại|Online/.test(lockedStyle.text), JSON.stringify(lockedStyle));

    // bấm thẻ khoá → hộp thông báo
    await page.locator('button[title="Lịch do người khác tạo"]').first().evaluate((el) => el.click());
    await page.waitForSelector('text=Không xem được chi tiết lịch hẹn này', { timeout: 8000 });
    const dlg = await page.locator('[role=dialog]').innerText();
    check('hộp thông báo: có Thời gian/Bác sĩ/Người tạo, không có họ tên/SĐT', /Thời gian/.test(dlg) && /Bác sĩ/.test(dlg) && /Người tạo/.test(dlg) && /KIEM kiem\.gh2/.test(dlg) && !/KIEM Khách|0987000111/.test(dlg), dlg.replace(/\n/g, ' | '));
    check('hộp thông báo có nút "Tiếp nhận bệnh nhân" (vai trò có quyền tiếp nhận)', await page.getByRole('button', { name: 'Tiếp nhận bệnh nhân' }).isVisible());
    await page.screenshot({ path: path.join(OUT, '2-hop-thong-bao.png') });

    // lỗi khi mở thông tin để tiếp nhận: chặn API → thông báo tiếng Việt, hộp vẫn mở
    await page.route('**/reveal-for-checkin', (r) => r.abort());
    const mine = page.locator('[aria-labelledby="restricted-appointment-title"]');
    const system = page.locator('[role=dialog]:not([aria-labelledby="restricted-appointment-title"])');
    await page.getByRole('button', { name: 'Tiếp nhận bệnh nhân' }).click();
    await system.first().waitFor({ timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(500);
    const sysTxt = (await system.first().innerText().catch(() => ''));
    check('lỗi mạng khi Tiếp nhận: hộp lỗi hệ thống tiếng Việt, không lộ mã/lỗi thô', sysTxt.length > 0 && !/Failed to fetch|TypeError|ERR_|AbortError/.test(sysTxt), sysTxt.replace(/\n/g, ' | '));
    check('lỗi mạng: hộp "Không xem được chi tiết" vẫn mở (giữ nguyên ngữ cảnh)', await mine.isVisible());
    await page.screenshot({ path: path.join(OUT, '3-loi-tiep-nhan.png') });
    await system.first().getByRole('button', { name: 'Đóng' }).first().click().catch(() => {});
    await page.unroute('**/reveal-for-checkin');
    await page.waitForTimeout(400);

    // Tiếp nhận thật
    await page.getByRole('button', { name: 'Tiếp nhận bệnh nhân' }).click();
    await page.waitForURL('**/reception/new', { timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const intake = (await page.locator('body').innerText()) + ' ' + (await page.evaluate(() => [...document.querySelectorAll('input,textarea')].map((i) => i.value).join(' | ')));
    check('Tiếp nhận từ lịch người khác tạo: sang form Tiếp nhận, đã điền họ tên của lịch', page.url().includes('/reception/new') && /KIEM Khách của GH2/.test(intake), page.url());

    // lịch của mình → panel chi tiết
    await openAppointments(page);
    await page.locator('button.absolute[class*="rounded-[7px]"]').filter({ hasText: 'KIEM Khách của GH1' }).first().evaluate((el) => el.click());
    await page.waitForSelector('text=Chi tiết lịch hẹn', { timeout: 8000 });
    check('lịch của mình: mở được panel Chi tiết', true);
    await page.locator('div.fixed.w-\\[380px\\] button[aria-label="Đóng"]').click();

    // danh sách
    await page.getByRole('button', { name: 'Danh sách' }).click();
    await page.waitForSelector('[role=table]', { timeout: 15000 });
    await page.waitForTimeout(1000);
    const listTxt = await page.locator('[role=table]').innerText();
    check('danh sách: có cột "Người tạo"', /người tạo/i.test(listTxt));
    check('danh sách: lịch người khác hiện "Lịch do người khác tạo", không lộ tên', /Lịch do người khác tạo/.test(listTxt) && !/KIEM Khách của GH2/.test(listTxt));
    check('danh sách: tên người tạo hiện ở cột Người tạo', /KIEM kiem\.gh2/.test(listTxt));
    await page.screenshot({ path: path.join(OUT, '4-danh-sach-gioi-han.png') });

    for (const [w, h] of [[1280, 720], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(400);
      check(`không cuộn ngang cả trang (${w})`, await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    }
    await page.context().close();

    // ===== Lễ tân phạm vi Toàn bộ =====
    page = await newPage();
    await webLogin(page, 'kiem.chung');
    await openAppointments(page);
    const gbody = await page.locator('body').innerText();
    check('lễ tân Toàn bộ: thấy đủ tên khách mọi người', gbody.includes('KIEM Khách của GH1') && gbody.includes('KIEM Khách của GH2'));
    check('lễ tân Toàn bộ: không có thẻ khoá, không có chú thích "chỉ hiện ô bận"', (await page.locator('button[title="Lịch do người khác tạo"]').count()) === 0 && !/chỉ hiện ô bận/.test(gbody));
    await page.getByRole('button', { name: 'Danh sách' }).click();
    await page.waitForSelector('[role=table]', { timeout: 15000 });
    check('lễ tân Toàn bộ: danh sách vẫn có cột "Người tạo" khi công tắc bật', /người tạo/i.test(await page.locator('[role=table]').innerText()));
    await page.context().close();

    // ===== Quản lý: ma trận quyền + công tắc =====
    page = await newPage();
    await webLogin(page, ADMIN.user);
    await page.goto(WEB + '/admin/catalog-organization');
    await page.waitForSelector('text=KIEMLETAN', { timeout: 20000 });
    await page.getByText('KIEMLETAN', { exact: true }).first().click();
    await page.waitForTimeout(1500);
    const matrix = await page.evaluate(() => [...document.querySelectorAll('table tr')].filter((tr) => /Lịch hẹn/.test(tr.innerText)).map((tr) => [...tr.querySelectorAll('input')].map((i) => i.value).join(' / ')).join(' ## '));
    check('ma trận quyền: vai trò KIEMLETAN hiện mức "Do tôi tạo" ở Lịch hẹn (Xem/Sửa)', /Do tôi tạo/.test(matrix), matrix);
    await page.screenshot({ path: path.join(OUT, '5-ma-tran.png') });

    await page.goto(WEB + '/admin/system-config');
    await page.waitForTimeout(1500);
    await page.getByText('Lịch hẹn', { exact: true }).first().click();
    await page.waitForSelector('text=Chỉ xem chi tiết lịch hẹn do mình tạo', { timeout: 15000 });
    const toggle = page.getByLabel('Bật chỉ xem chi tiết lịch hẹn do mình tạo');
    check('Cấu hình Lịch hẹn: công tắc có và đang BẬT', await toggle.isChecked());
    await page.screenshot({ path: path.join(OUT, '6-cong-tac.png') });
    // Tắt công tắc → vai trò giới hạn xem như Toàn bộ
    await toggle.evaluate((el) => el.click());
    await page.waitForTimeout(1500);
    check('tắt công tắc: lưu được (công tắc không còn BẬT)', !(await toggle.isChecked()));
    await page.context().close();

    page = await newPage();
    await webLogin(page, 'kiem.gh1');
    await openAppointments(page);
    const off = await page.locator('body').innerText();
    check('công tắc TẮT: vai trò giới hạn thấy lại đủ tên khách người khác, không còn thẻ khoá', off.includes('KIEM Khách của GH2') && (await page.locator('button[title="Lịch do người khác tạo"]').count()) === 0);
    await page.screenshot({ path: path.join(OUT, '7-cong-tac-tat.png') });
    await page.context().close();

    // Bật lại để dữ liệu thử ở trạng thái ban đầu
    const admin = await apiLogin(ADMIN.user, ADMIN.pass);
    await call('/clinic-settings', { method: 'PATCH', token: admin.accessToken, json: { appointmentCreatorScopeEnabled: true } });

    check('không có lỗi JS', errors.length === 0, errors.join(' ; '));
  } catch (e) {
    check('kịch bản chạy hết', false, e.message);
  } finally {
    fs.writeFileSync(CONFIG_PATH, originalConfig);
    if (browser) await browser.close();
  }
  const pass = results.filter(Boolean).length;
  console.log(`\nKết quả: ${pass}/${results.length}  (ảnh ở ${OUT})`);
  process.exit(pass === results.length ? 0 : 1);
})();
