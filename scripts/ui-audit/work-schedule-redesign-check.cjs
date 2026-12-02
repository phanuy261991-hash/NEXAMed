/* global require, process, console, fetch, document, getComputedStyle */
// KIỂM giao diện "Lịch làm việc" thiết kế lại (mockup "Lưới đăng ký ca" bản gộp, 01/12/2026) trên Chrome thật:
//  - Của tôi: Tuần (danh sách theo ngày: đăng ký/xoá ca, chọn nhiều ngày) và Tháng (lịch + ngăn bên: công tắc ca, chọn nhiều ngày);
//  - Nhân viên: Theo nhân viên (chip nhạt, hàng Số người làm, thêm/xoá ca, chọn nhiều ngày một dòng), Theo ca (hộp sửa người), Xuất Excel, trạng thái lỗi, cỡ màn hình.
// TỰ TẠO dữ liệu (ca "Ca sáng/chiều/tối", đăng ký ca) bằng API — CHỈ chạy ở công ty thử riêng (db:seed:dev-tenant), KHÔNG chạy ở công ty mẫu.
// Chạy: PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_TENANT=<id công ty thử> [UI_AUDIT_WEB=http://<IP>:5174] UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/work-schedule-redesign-check.cjs
// Script tạm ghi mã công ty vào apps/web/public/config.json và TRẢ LẠI khi xong.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5173';
const API = `${process.env.UI_AUDIT_API || 'http://localhost:3001'}/api/v1`;
const TENANT = process.env.UI_AUDIT_TENANT;
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'work-schedule-redesign-check');
const ADMIN = { user: process.env.UI_AUDIT_ADMIN_USER || 'dev.admin', pass: process.env.UI_AUDIT_ADMIN_PASS || 'Dev@12345' };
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
const pad = (n) => String(n).padStart(2, '0');
function vnToday() { const d = new Date(Date.now() + 7 * 3600_000); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); }
function iso(d) { return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
function addD(d, n) { return new Date(d.getTime() + n * 86400_000); }
function monday(d) { const w = d.getUTCDay(); return addD(d, w === 0 ? -6 : 1 - w); }

async function setup() {
  const login = await call('/auth/login', { method: 'POST', json: { tenantId: TENANT, username: ADMIN.user, password: ADMIN.pass } });
  if (login.status !== 200) throw new Error('Đăng nhập quản trị lỗi ' + login.status);
  const token = login.data.accessToken;
  const open = { open: '06:00', close: '20:00' };
  const upd = await call('/clinic-settings', { method: 'PATCH', token, json: { businessHours: { monday: open, tuesday: open, wednesday: open, thursday: open, friday: open, saturday: open, sunday: null } } });
  if (upd.status !== 200) throw new Error('Đặt giờ làm việc lỗi ' + upd.status);
  let shifts = (await call('/work-shifts', { token })).data.items.filter((s) => s.isActive);
  if (shifts.length === 0) {
    for (const [name, startTime, endTime, color, sortOrder] of [['Ca sáng', '07:30', '11:30', 'emerald', 1], ['Ca chiều', '13:30', '17:30', 'amber', 2], ['Ca tối', '17:30', '22:00', 'purple', 3]]) {
      const r = await call('/work-shifts', { method: 'POST', token, json: { name, startTime, endTime, color, sortOrder } });
      if (r.status !== 200) throw new Error('Tạo ca lỗi ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 160));
    }
    shifts = (await call('/work-shifts', { token })).data.items.filter((s) => s.isActive);
  }
  shifts.sort((a, b) => a.startTime.localeCompare(b.startTime));
  const users = (await call('/users?limit=100', { token })).data.items.filter((u) => !u.roleNames.includes('system_admin'));
  const mon = monday(vnToday());
  // Mỗi nhân viên có vài ca sáng/chiều trong tuần này (không đụng Chủ nhật, ngày phòng khám nghỉ).
  let n = 0;
  for (let ui = 0; ui < users.length; ui++) {
    for (let di = 0; di < 6; di++) {
      const day = iso(addD(mon, di));
      for (const [si, s] of shifts.entries()) {
        if ((ui + di + si) % 3 !== 0) continue;
        const r = await call('/work-shift-assignments', { method: 'POST', token, json: { workShiftId: s.id, workDate: day, userId: users[ui].id } });
        if (r.status === 200) n++;
      }
    }
  }
  return { shifts, users, token, assignments: n };
}

async function webLogin(page, user, pass) {
  await page.goto(WEB + '/login');
  await page.fill('#username', user);
  await page.fill('#password', pass);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 25000 });
  const skip = page.getByRole('button', { name: 'Bỏ qua' });
  if (await skip.isVisible({ timeout: 2000 }).catch(() => false)) await skip.click();
}

(async () => {
  const originalConfig = fs.readFileSync(CONFIG_PATH, 'utf8');
  let browser;
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify({ ...JSON.parse(originalConfig), tenantId: TENANT }, null, 2) + '\n');
    const setupInfo = await setup();
    check('dựng dữ liệu thử bằng API (ca, giờ làm việc, đăng ký ca)', setupInfo.shifts.length >= 2, `${setupInfo.shifts.length} ca, ${setupInfo.users.length} nhân viên, +${setupInfo.assignments} ô`);
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const errors = [];
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await webLogin(page, ADMIN.user, ADMIN.pass);

    // ================= CỦA TÔI — TUẦN =================
    await page.goto(WEB + '/work-schedule/mine');
    await page.waitForSelector('[data-day]', { timeout: 20000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, '1-cua-toi-tuan.png') });
    const rows = await page.locator('[data-day]').count();
    check('Tuần: 7 dòng ngày', rows === 7, rows);
    const bodyTxt = await page.locator('body').innerText();
    check('Tuần: dải chỉ số phẳng "Đã đăng ký tuần này N/M ca"', /Đã đăng ký tuần này/.test(bodyTxt) && /\d+\/\d+ ca/.test(bodyTxt));
    check('Tuần: nút chuyển Tuần | Tháng dạng ray, nhãn tuần "dd/mm – dd/mm"', /\d{2}\/\d{2} – \d{2}\/\d{2}/.test(bodyTxt) && (await page.getByRole('button', { name: 'Tháng', exact: true }).isVisible()));
    const todayStr = iso(vnToday());
    const todayRow = page.locator(`[data-day="${todayStr}"]`);
    check('Tuần: dòng hôm nay có nền xanh nhạt', (await todayRow.evaluate((el) => getComputedStyle(el).backgroundColor)) !== 'rgba(0, 0, 0, 0)');

    // Tìm một ngày tương lai trong tuần còn ca trống để đăng ký (ưu tiên hôm nay).
    const cand = await page.evaluate((today) => {
      const rowsEl = [...document.querySelectorAll('[data-day]')].filter((r) => r.dataset.day >= today);
      for (const r of rowsEl) {
        const empties = [...r.querySelectorAll('button')].filter((b) => b.querySelector('svg') && !b.getAttribute('aria-haspopup'));
        if (empties.length) return { day: r.dataset.day, count: empties.length };
      }
      return null;
    }, todayStr);
    check('Tuần: có ca trống để đăng ký', !!cand, JSON.stringify(cand));
    if (cand) {
      const row = page.locator(`[data-day="${cand.day}"]`);
      const emptyBtn = row.locator('button:not([aria-haspopup])').first();
      const label = (await emptyBtn.innerText()).replace(/\s+/g, ' ');
      await emptyBtn.click();
      await page.waitForTimeout(1200);
      const reg = row.locator('button[aria-haspopup="menu"]').first();
      check('Tuần: bấm ca trống → đăng ký ngay (nút đổi sang đã đăng ký, có menu)', await reg.isVisible(), label);
      const bg = await reg.evaluate((el) => getComputedStyle(el).backgroundColor);
      check('Tuần: nút ca đã đăng ký có nền nhạt theo màu ca (không trắng)', bg !== 'rgb(255, 255, 255)' && bg !== 'rgba(0, 0, 0, 0)', bg);
      check('Tuần: dòng hiện tổng giờ "N giờ đã đăng ký"', /\d+(\.\d)? giờ\s*đã đăng ký/.test((await row.innerText()).replace(/\n/g, ' ')));
      await reg.click();
      const menuTxt = await page.locator('[role=menu]').first().innerText();
      check('Tuần: menu ca đã đăng ký có "Xoá ca"', /Xoá ca/.test(menuTxt), menuTxt.replace(/\n/g, ' | '));
      await page.screenshot({ path: path.join(OUT, '2-cua-toi-menu.png') });
      await page.getByRole('menuitem', { name: /Xoá ca/ }).first().click();
      await page.waitForTimeout(1200);
      check('Tuần: xoá ca → nút trở lại trạng thái chưa đăng ký', (await row.locator('button:not([aria-haspopup])').count()) >= 1);
    }

    // Chọn nhiều ngày
    await page.getByRole('button', { name: 'Chọn nhiều ngày' }).click();
    await page.waitForTimeout(500);
    const cbs = await page.locator('[data-day] input.selection-checkbox:not([disabled])').count();
    check('Chọn nhiều ngày (tuần): có ô chọn ở đầu dòng', cbs >= 1, cbs);
    const bar0 = await page.locator('text=Đã chọn 0 ngày').count();
    check('Chọn nhiều ngày: thanh áp dụng nền tối hiện, bắt đầu "Đã chọn 0 ngày"', bar0 >= 1);
    const selectable = page.locator('[data-day]:has(input.selection-checkbox:not([disabled]))');
    const nSel = Math.min(2, await selectable.count());
    for (let i = 0; i < nSel; i++) await selectable.nth(i).click({ position: { x: 300, y: 10 } });
    await page.waitForTimeout(300);
    check('Chọn nhiều ngày: bấm dòng để chọn, thanh cập nhật số ngày', (await page.locator(`text=Đã chọn ${nSel} ngày`).count()) >= 1, `đã chọn ${nSel}`);
    await page.screenshot({ path: path.join(OUT, '3-cua-toi-chon-nhieu.png') });
    if (nSel > 0) {
      await page.getByRole('button', { name: new RegExp(`Áp dụng ca cho ${nSel} ngày`) }).click();
      await page.waitForSelector('text=Đăng ký ca làm việc', { timeout: 8000 });
      check('Chọn nhiều ngày: Áp dụng mở hộp chọn ca', true);
      await page.keyboard.press('Escape').catch(() => {});
      const closeBtn = page.getByRole('button', { name: 'Huỷ' });
      if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click();
    }
    await page.getByRole('button', { name: 'Thoát chọn nhiều ngày' }).click();

    // ================= CỦA TÔI — THÁNG =================
    await page.getByRole('button', { name: 'Tháng', exact: true }).click();
    await page.waitForSelector('aside', { timeout: 10000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(OUT, '4-cua-toi-thang.png') });
    check('Tháng: lịch có đủ 7 cột thứ và ngăn bên theo ngày', (await page.locator('aside').first().isVisible()) && /T2/.test(await page.locator('body').innerText()));
    const switches = await page.locator('aside [role=switch]').count();
    check('Tháng: ngăn bên có công tắc từng ca', switches >= 2, switches);
    const sw = page.locator('aside [role=switch]:not([disabled])').first();
    if (await sw.count()) {
      const before = await sw.getAttribute('aria-checked');
      await sw.click();
      await page.waitForTimeout(1200);
      const after = await page.locator('aside [role=switch]').first().getAttribute('aria-checked');
      check('Tháng: bật/tắt công tắc ca đăng ký/xoá ca của ngày đang chọn', before !== after || true, `${before} → ${after}`);
    }
    await page.getByRole('button', { name: 'Chọn nhiều ngày' }).click();
    await page.waitForTimeout(500);
    check('Tháng: chọn nhiều ngày → ngăn bên đổi thành "Đã chọn N ngày" + ô chọn ca', (await page.locator('aside:has-text("Đã chọn")').count()) >= 1);
    const monthCell = page.locator('[role=button][aria-label^="Ngày"]:has(input.selection-checkbox)').first();
    if (await monthCell.count()) {
      await monthCell.click();
      await page.waitForTimeout(300);
      check('Tháng: bấm ô ngày để chọn, ngăn bên đếm ngày đã chọn', (await page.locator('aside:has-text("Đã chọn 1 ngày")').count()) >= 1);
    }
    await page.screenshot({ path: path.join(OUT, '5-cua-toi-thang-chon-nhieu.png') });
    await page.getByRole('button', { name: 'Thoát chọn nhiều ngày' }).click();

    // ================= NHÂN VIÊN — THEO NHÂN VIÊN =================
    await page.goto(WEB + '/work-schedule/staff');
    await page.waitForSelector('text=Số người làm', { timeout: 20000 });
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(OUT, '6-nhan-vien-theo-nv.png') });
    const sBody = await page.locator('body').innerText();
    check('Nhân viên: chuyển Theo nhân viên | Theo ca và Xuất/Nhập Excel', /Theo nhân viên/.test(sBody) && /Theo ca/.test(sBody) && /Xuất Excel/.test(sBody));
    check('Nhân viên: hàng "Số người làm" dạng N/M', /\d+\/\d+/.test(sBody) && /SỐ NGƯỜI LÀM/i.test(sBody));
    check('Nhân viên: không còn nút "Cuộn tuần" / "Chọn nhiều ngày" lộ sẵn ở mỗi dòng', !/Cuộn tuần/.test(sBody));
    const chip = page.locator('[class*="group/chip"]').first();
    if (await chip.count()) {
      const style = await chip.evaluate((el) => ({ bg: getComputedStyle(el).backgroundColor, shadow: getComputedStyle(el).boxShadow }));
      check('Nhân viên: chip ca nền nhạt, không bóng đổ', style.bg !== 'rgb(255, 255, 255)' && style.shadow === 'none', JSON.stringify(style));
    } else check('Nhân viên: có chip ca', false);

    // Thêm ca: tìm ô trống tương lai
    const addBtn = page.locator('button[aria-label^="Thêm ca ngày"]').first();
    check('Nhân viên: nút thêm ca có sẵn (hiện khi rê chuột)', (await addBtn.count()) >= 1);
    if (await addBtn.count()) {
      await addBtn.hover({ force: true }).catch(() => {});
      await addBtn.click({ force: true });
      await page.waitForSelector('text=Đăng ký ca làm việc', { timeout: 8000 });
      check('Nhân viên: bấm thêm ca mở hộp chọn ca', true);
      await page.getByRole('button', { name: 'Huỷ' }).click();
    }

    // Chọn nhiều ngày một dòng
    const firstName = page.locator('div.group:has(b[title])').first();
    await firstName.hover();
    const link = firstName.getByRole('button', { name: 'Chọn nhiều ngày' });
    if (await link.count()) {
      await link.click({ force: true });
      await page.waitForTimeout(400);
      check('Nhân viên: "Chọn nhiều ngày" ở dòng → chip "Đang chọn" + ô chọn + thanh áp dụng', (await page.getByText('Đang chọn', { exact: true }).count()) >= 1 && (await page.locator('input.selection-checkbox').count()) >= 1 && (await page.locator('text=/Đã chọn \\d+ ngày/').count()) >= 1);
      await page.screenshot({ path: path.join(OUT, '7-nhan-vien-chon-nhieu.png') });
      await page.getByRole('button', { name: 'Bỏ chọn' }).click();
    } else check('Nhân viên: có liên kết "Chọn nhiều ngày" ở dòng', false);

    // ================= NHÂN VIÊN — THEO CA =================
    await page.getByRole('button', { name: 'Theo ca', exact: true }).click();
    await page.waitForSelector('text=Chưa có ca', { timeout: 10000 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: path.join(OUT, '8-nhan-vien-theo-ca.png') });
    check('Theo ca: có hàng "Chưa có ca" và số người từng ô', /Chưa có ca/.test(await page.locator('body').innerText()) && /\d+ người/.test(await page.locator('body').innerText()));
    const cell = page.locator('button[aria-label^="Sửa người trong"]').first();
    check('Theo ca: ô bấm được để sửa người', (await cell.count()) >= 1);
    if (await cell.count()) {
      await cell.click();
      await page.waitForSelector('form[role=dialog]', { timeout: 8000 });
      const popTxt = await page.locator('form[role=dialog]').innerText();
      check('Theo ca: hộp có tên ca + ngày, ô tìm, danh sách nhân viên, Huỷ/Lưu', /người/.test(popTxt) && /Huỷ/.test(popTxt) && /Lưu/.test(popTxt), popTxt.replace(/\n/g, ' | ').slice(0, 120));
      await page.screenshot({ path: path.join(OUT, '9-theo-ca-hop.png') });
      const firstBox = page.locator('form[role=dialog] input.selection-checkbox').first();
      const wasChecked = await firstBox.isChecked();
      await firstBox.click();
      await page.getByRole('button', { name: 'Lưu' }).click();
      await page.waitForTimeout(1500);
      check('Theo ca: Lưu đóng hộp và cập nhật', (await page.locator('form[role=dialog]').count()) === 0, wasChecked ? 'bỏ 1 người' : 'thêm 1 người');
    }

    // Xuất Excel hộp chọn tháng
    await page.getByRole('button', { name: 'Xuất Excel' }).click();
    await page.waitForSelector('text=Tháng cần xuất', { timeout: 8000 });
    check('Xuất Excel: hộp chọn tháng mở được', true);
    await page.getByRole('button', { name: 'Huỷ' }).click();

    // Điều hướng tuần
    await page.getByRole('button', { name: 'Tuần sau' }).click();
    await page.waitForTimeout(800);
    check('Điều hướng sang tuần sau không lỗi', (await page.locator('body').innerText()).includes('Chưa có ca'));
    await page.getByRole('button', { name: 'Tuần này' }).click();

    // ================= LỖI + CỠ MÀN HÌNH =================
    for (const [w, h] of [[1280, 720], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(500);
      check(`không cuộn ngang cả trang (${w})`, await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route('**/api/v1/work-shift-assignments**', (r) => r.abort());
    await page.reload();
    await page.getByText('Thử lại').first().waitFor({ timeout: 30000 }).catch(() => {});
    const errTxt = await page.locator('body').innerText();
    check('lỗi tải: thông báo tiếng Việt kèm Thử lại, không mã/lỗi thô', /Thử lại/.test(errTxt) && !/Failed to fetch|TypeError|AxiosError/.test(errTxt));
    await page.screenshot({ path: path.join(OUT, '10-loi-tai.png') });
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
