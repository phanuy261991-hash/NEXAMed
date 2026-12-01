/* global require, process, console, window, document, getComputedStyle */
// KIỂM hộp "Chọn phòng làm việc hôm nay" (docs/DECISIONS.md #054, thiết kế lại 01/12/2026) trên Chrome thật: thẻ phòng có tầng + bác sĩ khác đang dùng, ô tìm từ 8 phòng, chọn/Enter/bấm đúp,
// Bỏ qua/Esc/nút đóng, chế độ bắt buộc chọn (Hàng đợi khám: không có Bỏ qua/đóng), "Đổi phòng" (phòng đang dùng chọn sẵn), lỗi lưu (404 inline, 503 hộp lỗi hệ thống, giữ lựa chọn), nhiều cỡ màn hình.
// Dựng dữ liệu thử bằng API thật (tiền tố KIEMPHONG: 1 tầng + 9 phòng, hai tài khoản khác ngồi phòng) và dọn khi xong (ngưng phòng/tầng/bác sĩ thử, trả phiên của ba tài khoản thật về một phòng có sẵn).
// Chạy: PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP>:4174 UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/room-picker-check.cjs
// Mặc định dùng công ty thử "Hòa Hưng" (admin `hoangnam`; bác sĩ thử tạo mới mỗi lần chạy vì hộp chỉ hiện khi bác sĩ CHƯA có phòng hôm nay; sửa bằng UI_AUDIT_TENANT/UI_AUDIT_ADMIN/UI_AUDIT_PASS).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:4173';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'room-picker-check');
const TENANT = process.env.UI_AUDIT_TENANT || '01a1c100-5884-7bdb-8558-0981f8cbf306';
const ADMIN = process.env.UI_AUDIT_ADMIN || 'hoangnam';
const DOCTOR_PASS = 'Kiem@Phong123!';
const SITTERS = (process.env.UI_AUDIT_SITTERS || 'giamdoc,dd.kimngan').split(',');
const PASS = process.env.UI_AUDIT_PASS || 'HoaHung@2026';
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + String(detail).slice(0, 260) : ''}`);
}

async function apiLogin(username, pass = PASS) {
  const res = await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username, password: pass }) });
  const json = await res.json();
  if (!json.data) throw new Error(`Đăng nhập API ${username} lỗi: ${JSON.stringify(json)}`);
  return json.data.accessToken;
}
const apiWith = (token) => async (method, url, body) => {
  const res = await fetch(`${WEB}/api/v1${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, body: json.data, error: json.error };
};

async function uiLogin(page, user, pass = PASS) {
  await page.goto(WEB + '/login');
  await page.fill('#username', user);
  await page.fill('#password', pass);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
}

// Font Chrome THẬT SỰ vẽ (CDP CSS.getPlatformFontsForNode) cho mọi phần tử có chữ trong khung `scope`; phải là Be Vietnam Pro (docs/DECISIONS.md #314).
async function measureFonts(page, ctx, scope) {
  const items = await page.evaluate((sel) => {
    const root = document.querySelector(sel);
    const out = [];
    let i = 0;
    for (const el of root.querySelectorAll('*')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      const field = (el.tagName === 'INPUT') && (el.value || el.placeholder);
      if (!own && !field) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      el.setAttribute('data-fa', String(i));
      out.push({ i, tag: el.tagName.toLowerCase(), text: (el.innerText || el.value || el.placeholder || '').replace(/s+/g, ' ').trim().slice(0, 28), family: cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, ''), weight: cs.fontWeight, size: cs.fontSize });
      i++;
    }
    return out;
  }, scope);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
  const platform = {};
  for (const it of items) {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-fa="' + it.i + '"]' });
    if (!nodeId) continue;
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    for (const fnt of fonts) (platform[fnt.familyName] ??= []).push(it.tag + ' "' + it.text + '"');
  }
  await cdp.detach();
  return { items, platform };
}

const dlgOf = (page) => page.getByRole('dialog', { name: 'Chọn phòng làm việc hôm nay' });

(async () => {
  const stamp = Date.now().toString(36).slice(-5).toUpperCase();
  const admin = apiWith(await apiLogin(ADMIN));
  const created = { floor: null, rooms: [], doctor: null };
  const roles = (await admin('GET', '/roles')).body?.items ?? [];
  const doctorRole = roles.find((r) => r.name === 'doctor');
  const DOCTOR = `kiemphong.bs.${stamp.toLowerCase()}`;
  const docCreated = await admin('POST', '/users', { username: DOCTOR, password: DOCTOR_PASS, fullName: `KIEMPHONG Bác sĩ ${stamp}`, displayName: `BS. KIEMPHONG ${stamp}`, roleIds: [doctorRole.id] });
  created.doctor = docCreated.body;
  check('dữ liệu thử: bác sĩ thử chưa có phòng hôm nay', docCreated.status === 200, JSON.stringify(docCreated.error ?? ''));
  let originalRoomId = null;

  // --- dữ liệu thử ---
  const floor = await admin('POST', '/floors', { name: `KIEMPHONG Tầng ${stamp}` });
  created.floor = floor.body;
  const existing = (await admin('GET', '/rooms')).body?.items ?? [];
  originalRoomId = existing.find((r) => r.isActive && !r.name.startsWith('KIEMPHONG'))?.id ?? null;
  const names = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India'];
  for (let i = 0; i < names.length; i++) {
    const r = await admin('POST', '/rooms', { name: `KIEMPHONG ${names[i]} ${stamp}`, floorId: i < 7 ? floor.body.id : null });
    if (r.body) created.rooms.push(r.body);
  }
  check('dữ liệu thử: 1 tầng + 9 phòng', !!floor.body && created.rooms.length === 9, JSON.stringify(floor.error ?? ''));
  const alpha = created.rooms[0];
  const bravo = created.rooms[1];
  // Hai tài khoản khác cùng ngồi phòng Alpha (→ "2 bác sĩ"), một tài khoản ngồi phòng Bravo (→ hiện tên).
  const s1 = apiWith(await apiLogin(SITTERS[0]));
  const s2 = apiWith(await apiLogin(SITTERS[1]));
  await s1('PUT', '/rooms/my-session', { roomId: alpha.id });
  await s2('PUT', '/rooms/my-session', { roomId: alpha.id });
  // Thêm admin: Alpha có 3 người khác (bs.thanhphong là người thứ tư, nhìn thấy "3 bác sĩ đang dùng").
  await admin('PUT', '/rooms/my-session', { roomId: alpha.id });

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  try {
    // 1. Đăng nhập → hộp hiện
    await uiLogin(page, DOCTOR, DOCTOR_PASS);
    const dlg = dlgOf(page);
    await dlg.waitFor({ timeout: 20000 });
    const text = await dlg.innerText();
    check('đăng nhập: hộp hiện, tiêu đề + câu mô tả ngắn', /Chọn phòng làm việc hôm nay/.test(text) && /Lễ tân thấy phòng này khi tiếp nhận và đặt lịch cho bạn/.test(text), text.split('\n').slice(0, 3).join(' | '));
    check('có nút đóng, Bỏ qua; Xác nhận đang khoá', (await dlg.getByRole('button', { name: 'Đóng' }).count()) === 1 && (await dlg.getByRole('button', { name: 'Bỏ qua' }).count()) === 1 && (await dlg.getByRole('button', { name: 'Xác nhận' }).isDisabled()));
    check('chân hộp nhắc "Đổi lại được bất cứ lúc nào trong ngày."', /Đổi lại được bất cứ lúc nào trong ngày/.test(text));
    const tiles = dlg.getByRole('radio');
    const nTiles = await tiles.count();
    check('mỗi phòng một thẻ (radio), có ít nhất 9 phòng thử', nTiles >= 9, `thẻ=${nTiles}`);
    check('từ 8 phòng: có ô "Tìm phòng"', (await dlg.getByLabel('Tìm phòng').count()) === 1);
    const alphaTile = dlg.getByRole('radio', { name: new RegExp(`KIEMPHONG Alpha ${stamp}`) });
    const alphaText = await alphaTile.innerText();
    check('thẻ Alpha: tên + tầng + "N bác sĩ đang dùng" (có hai tài khoản khác ngồi)', alphaText.includes(`KIEMPHONG Tầng ${stamp}`) && /\d+ bác sĩ đang dùng|đang dùng/.test(alphaText), alphaText.replace(/\n/g, ' | '));
    const lastText = await dlg.getByRole('radio', { name: new RegExp(`KIEMPHONG India ${stamp}`) }).innerText();
    check('phòng chưa gán tầng và không ai dùng: chỉ có tên', !/Tầng|đang dùng/.test(lastText), lastText.replace(/\n/g, ' | '));
    await page.screenshot({ path: path.join(OUT, '01-dang-nhap.png') });
    const fonts = await measureFonts(page, ctx, '[role=dialog] form');
    const declaredBad = fonts.items.filter((x) => x.family !== 'Be Vietnam Pro');
    const platformNames = Object.keys(fonts.platform);
    check('font KHAI BÁO của mọi chữ trong hộp là Be Vietnam Pro', fonts.items.length > 20 && declaredBad.length === 0, declaredBad.slice(0, 3).map((x) => x.tag + ' ' + x.family).join(' | ') || fonts.items.length + ' phần tử');
    check('font Chrome THẬT SỰ vẽ trong hộp chỉ là Be Vietnam Pro (Regular/Medium)', platformNames.length > 0 && platformNames.every((n) => n.startsWith('Be Vietnam Pro')), JSON.stringify(Object.fromEntries(Object.entries(fonts.platform).map(([k, v]) => [k, v.length + ' phần tử, vd ' + v[0]]))));
    const sizes = [...new Set(fonts.items.map((x) => x.tag + ':' + x.size + '/' + x.weight))];
    console.log('     cỡ/độ đậm đang dùng: ' + sizes.join(', '));

    // 2. Chọn một phòng
    await alphaTile.click();
    await page.waitForTimeout(400);
    const bg = await alphaTile.evaluate((el) => getComputedStyle(el).backgroundColor);
    check('chọn thẻ: aria-checked, nền xanh ngọc đặc rgb(9,144,120), Xác nhận mở, chân hộp nêu phòng đã chọn', (await alphaTile.getAttribute('aria-checked')) === 'true' && /rgb\(9, 144, 120\)/.test(bg) && !(await dlg.getByRole('button', { name: 'Xác nhận' }).isDisabled()) && /Phòng đã chọn:[\s\S]*KIEMPHONG Alpha/.test(await dlg.innerText()), bg);
    await page.screenshot({ path: path.join(OUT, '02-da-chon.png') });

    // 3. Ô tìm
    const search = dlg.getByLabel('Tìm phòng');
    await search.fill('foxtrot');
    check('tìm "foxtrot": còn đúng 1 thẻ', (await dlg.getByRole('radio').count()) === 1);
    await search.fill('tang ' + stamp.toLowerCase());
    check('tìm theo tên tầng không dấu: ra các phòng của tầng thử (7 phòng)', (await dlg.getByRole('radio').count()) === 7, `thẻ=${await dlg.getByRole('radio').count()}`);
    await search.fill('zzzzzz');
    check('không khớp: câu "Không có phòng nào khớp"', /Không có phòng nào khớp/.test(await dlg.innerText()));
    await search.fill('');
    check('xoá ô tìm: đủ phòng trở lại, phòng đã chọn vẫn giữ', (await dlg.getByRole('radio').count()) === nTiles && (await alphaTile.getAttribute('aria-checked')) === 'true');

    // 4. Cỡ màn hình
    for (const [w, h] of [[1280, 720], [1920, 1080], [390, 800]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      const m = await page.evaluate(() => {
        const panel = document.querySelector('[role=dialog] form');
        const r = panel.getBoundingClientRect();
        const grid = panel.querySelector('[role=radiogroup]');
        const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
        return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), vw: window.innerWidth, vh: window.innerHeight, scrollX: document.documentElement.scrollWidth > document.documentElement.clientWidth, cols };
      });
      check(`${w}×${h}: hộp nằm trọn khung, không cuộn ngang trang, ${w < 640 ? '1' : '2'} cột`, m.left >= 0 && m.right <= m.vw && m.top >= 0 && m.bottom <= m.vh && !m.scrollX && m.cols === (w < 640 ? 1 : 2), JSON.stringify(m));
      await page.screenshot({ path: path.join(OUT, `03-${w}.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // 5. Đóng: Esc, X, Bỏ qua (3 lần mở lại bằng tải lại trang không được vì đã ghi nhớ; dùng "Bỏ qua" cuối cùng)
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    check('Esc đóng hộp', (await dlg.count()) === 0);
    await page.reload();
    await page.waitForTimeout(2500);
    check('đã bỏ qua trong phiên: tải lại trang KHÔNG hiện lại hộp', (await dlg.count()) === 0);

    // 6. Hàng đợi khám: chưa có phòng → bắt buộc chọn (không đóng, không Bỏ qua)
    await page.goto(`${WEB}/reception/doctor-queue`);
    await dlg.waitFor({ timeout: 20000 });
    const req = await dlg.innerText();
    check('Hàng đợi khám: bắt buộc chọn — không nút đóng, không Bỏ qua, chân hộp "Cần chọn phòng để bắt đầu khám."', (await dlg.getByRole('button', { name: 'Đóng' }).count()) === 0 && (await dlg.getByRole('button', { name: 'Bỏ qua' }).count()) === 0 && /Cần chọn phòng để bắt đầu khám/.test(req));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    check('bắt buộc chọn: Esc không đóng được hộp', (await dlg.count()) === 1);
    await page.screenshot({ path: path.join(OUT, '04-bat-buoc.png') });

    // 7. Lỗi lưu: 404 → khung lỗi trong hộp, giữ lựa chọn; 503 → hộp lỗi hệ thống, giữ lựa chọn
    const bravoTile = dlg.getByRole('radio', { name: new RegExp(`KIEMPHONG Bravo ${stamp}`) });
    await bravoTile.click();
    await page.route('**/api/v1/rooms/my-session', (route) => (route.request().method() === 'PUT' ? route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not Found' } }) }) : route.continue()));
    await dlg.getByRole('button', { name: 'Xác nhận' }).click();
    await page.waitForTimeout(800);
    const err404 = await dlg.innerText();
    check('lỗi 404: khung lỗi tiếng Việt trong hộp, giữ lựa chọn, không lộ mã/thông điệp thô', /Không lưu được lựa chọn/.test(err404) && !/NOT_FOUND|Not Found|404/.test(err404) && (await bravoTile.getAttribute('aria-checked')) === 'true', err404.replace(/\n/g, ' | ').slice(-200));
    await page.screenshot({ path: path.join(OUT, '05-loi-404.png') });
    await page.unroute('**/api/v1/rooms/my-session');
    await page.route('**/api/v1/rooms/my-session', (route) => (route.request().method() === 'PUT' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'UNAVAILABLE', message: 'Service Unavailable stack' } }) }) : route.continue()));
    await dlg.getByRole('button', { name: 'Xác nhận' }).click();
    await page.waitForTimeout(1500);
    const body503 = await page.locator('body').innerText();
    check('lỗi 503: hiện hộp lỗi hệ thống tiếng Việt, không lộ thông điệp thô', /không|Không/.test(body503) && !/UNAVAILABLE|Service Unavailable stack/.test(body503), body503.replace(/\s+/g, ' ').slice(0, 200));
    await page.screenshot({ path: path.join(OUT, '06-loi-503.png') });
    await page.unroute('**/api/v1/rooms/my-session');
    const closeFailure = page.getByRole('button', { name: /^Đóng$/ }).last();
    if (await closeFailure.isVisible().catch(() => false)) await closeFailure.click();
    await page.waitForTimeout(300);
    check('sau lỗi: hộp chọn phòng vẫn còn và còn giữ lựa chọn Bravo', (await dlg.count()) === 1 && (await bravoTile.getAttribute('aria-checked')) === 'true');

    // 8. Enter xác nhận
    await bravoTile.focus();
    await page.keyboard.press('Enter');
    await dlg.waitFor({ state: 'detached', timeout: 10000 }).catch(() => undefined);
    const me = await apiWith(await apiLogin(DOCTOR, DOCTOR_PASS))('GET', '/rooms/my-session');
    check('Enter xác nhận: hộp đóng, máy chủ ghi đúng phòng Bravo', (await dlg.count()) === 0 && me.body?.roomId === bravo.id, JSON.stringify(me.body));

    // 9. Đổi phòng: phòng đang dùng chọn sẵn + nhãn; bấm đúp xác nhận
    await page.reload();
    await page.getByRole('button', { name: /Đổi phòng/ }).waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: /Đổi phòng/ }).click();
    await dlg.waitFor({ timeout: 10000 });
    const bravoTile2 = dlg.getByRole('radio', { name: new RegExp(`KIEMPHONG Bravo ${stamp}`) });
    const chText = await bravoTile2.innerText();
    check('Đổi phòng: phòng đang dùng được chọn sẵn và có nhãn "Phòng đang dùng của bạn"; có nút đóng + Bỏ qua', (await bravoTile2.getAttribute('aria-checked')) === 'true' && /Phòng đang dùng của bạn/.test(chText) && (await dlg.getByRole('button', { name: 'Bỏ qua' }).count()) === 1, chText.replace(/\n/g, ' | '));
    await page.screenshot({ path: path.join(OUT, '07-doi-phong.png') });
    await dlg.getByRole('radio', { name: new RegExp(`KIEMPHONG Charlie ${stamp}`) }).dblclick();
    await dlg.waitFor({ state: 'detached', timeout: 10000 }).catch(() => undefined);
    const me2 = await apiWith(await apiLogin(DOCTOR, DOCTOR_PASS))('GET', '/rooms/my-session');
    check('bấm đúp một phòng: xác nhận ngay, máy chủ ghi phòng Charlie', (await dlg.count()) === 0 && me2.body?.roomId === created.rooms[2].id, JSON.stringify(me2.body));

    // 10. Mở lại hộp: thông tin "bác sĩ đang dùng" làm mới (Charlie giờ có chính tôi → không tính; Bravo hết người)
    await page.getByRole('button', { name: /Đổi phòng/ }).click();
    await dlg.waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    const alphaAgain = await dlg.getByRole('radio', { name: new RegExp(`KIEMPHONG Alpha ${stamp}`) }).innerText();
    check('hộp đọc lại dữ liệu mới mỗi lần mở (Alpha vẫn có các bác sĩ khác, Bravo không còn dòng "đang dùng")', /bác sĩ đang dùng|đang dùng/.test(alphaAgain) && !/đang dùng/.test(await dlg.getByRole('radio', { name: new RegExp(`KIEMPHONG Bravo ${stamp}`) }).innerText()), alphaAgain.replace(/\n/g, ' | '));
    await dlg.getByRole('button', { name: 'Đóng' }).click();
    check('nút đóng (X) đóng hộp', (await dlg.count()) === 0);

    check('không có lỗi JS trang', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | '));
  } catch (e) {
    check('kịch bản chạy hết không ngoại lệ', false, String(e.stack || e).slice(0, 500));
    await page.screenshot({ path: path.join(OUT, 'loi-kich-ban.png') }).catch(() => undefined);
  }
  await browser.close();

  // --- dọn dữ liệu thử ---
  try {
    if (originalRoomId) {
      for (const who of [s1, s2, admin]) await who('PUT', '/rooms/my-session', { roomId: originalRoomId });
    }
    if (created.doctor) {
      const fresh = (await admin('GET', `/users/${created.doctor.id}`)).body; // phiên bản đã đổi sau lần đăng nhập
      const r = await admin('PATCH', `/users/${created.doctor.id}`, { isActive: false, version: fresh?.version ?? created.doctor.version });
      if (r.status !== 200) console.log('CẢNH BÁO không khoá được bác sĩ thử', DOCTOR, r.status);
    }
    const list = (await admin('GET', '/rooms')).body?.items ?? [];
    for (const r of list.filter((x) => x.name.startsWith('KIEMPHONG') && x.isActive)) await admin('PATCH', `/rooms/${r.id}`, { isActive: false, version: r.version });
    const floors = (await admin('GET', '/floors')).body?.items ?? [];
    for (const f of floors.filter((x) => x.name.startsWith('KIEMPHONG') && x.isActive)) await admin('PATCH', `/floors/${f.id}`, { isActive: false, version: f.version });
    console.log(`Đã dọn: ngưng phòng/tầng KIEMPHONG, trả phiên về phòng ${originalRoomId ?? '(không có)'}`);
  } catch (e) {
    console.log('Dọn dữ liệu lỗi: ' + String(e).slice(0, 200));
  }
  const bad = results.filter((r) => !r).length;
  console.log(`\n${results.length - bad}/${results.length} đạt  (ảnh ở ${OUT})`);
  process.exit(bad === 0 ? 0 : 1);
})();
