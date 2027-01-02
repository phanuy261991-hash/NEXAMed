/* global require, process, console, document, window, fetch, crypto */
// KIỂM chuyên khoa của lượt khám và hồ sơ thai kỳ trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #359, mockup S0): ô Chuyên khoa ở Tiếp nhận, dải hồ sơ ở màn khám, tab Hồ sơ bệnh án gom theo hồ sơ,
// mở, đóng, mở lại, gắn, gỡ, lỗi tải và lưu, quyền lễ tân, nhiều cỡ màn hình. Công ty THỬ: đổi loại phòng khám của chi nhánh mặc định rồi trả lại khi xong.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/care-episode-check.cjs
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const { UI_AUDIT_WEB: WEB, UI_AUDIT_TENANT: TENANT, UI_AUDIT_OUT: OUT } = process.env;
if (!WEB || !TENANT || !OUT) {
  console.error('Thiếu UI_AUDIT_WEB, UI_AUDIT_TENANT hoặc UI_AUDIT_OUT');
  process.exit(2);
}
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
fs.mkdirSync(OUT, { recursive: true });

let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${!ok && detail ? '  → ' + detail : ''}`);
}
const stamp = Date.now() % 1000000;
const YEAR = new Date(Date.now() + 7 * 3_600_000).getUTCFullYear();
const TITLE = `Thai kỳ ${YEAR}`;
const RAW = /CARE_EPISODE|PREGNANCY|obstetric|VERSION_|INTERNAL|_ERROR|Exception|undefined|\bnull\b/;
const phone = () => '09' + String(Math.floor(10000000 + Math.random() * 89999999));

(async () => {
  const signIn = async (username, password) => (await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username, password }) })).json()).data.accessToken;
  const admin = await signIn(USER, PASS);
  const raw = (method, url, body, token = admin) => fetch(`${WEB}/api/v1${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'idempotency-key': crypto.randomUUID() }, body: body ? JSON.stringify(body) : undefined });
  const api = async (method, url, body, token) => {
    const res = await raw(method, url, body, token);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(json).slice(0, 300)}`);
    return json.data;
  };
  const branch = async () => (await api('GET', '/branches?includeInactive=true')).items.find((b) => b.isDefault);
  const setSpecialties = async (ids) => {
    const b = await branch();
    if (b.enabledSpecialties.join() !== ids.join()) await api('PATCH', `/branches/${b.id}`, { enabledSpecialties: ids, version: b.version });
  };
  const original = (await branch()).enabledSpecialties;
  const tempUsers = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const errors = [];
  try {
    // ------------------------------------------------------------ Dữ liệu
    await setSpecialties(['general', 'pediatric', 'obstetric']);
    const roles = (await api('GET', '/roles')).items;
    const temp = async (role) => {
      const username = `kiemtk.${role.slice(0, 4)}.${stamp}`;
      const user = await api('POST', '/users', { username, password: PASS, fullName: `KIEMTK ${role}`, displayName: `BS. KIEMTK ${role}`, roleIds: [roles.find((r) => r.name === role).id] });
      tempUsers.push(user.id);
      return { username, id: user.id, token: await signIn(username, PASS) };
    };
    const [doctor, desk] = [await temp('doctor'), await temp('receptionist')];
    const first = async (c) => (await api('GET', `/reference-catalog/${c}`)).items[0];
    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const newPatient = (name, dob, gender) =>
      api('POST', '/patients', { fullName: `KIEMTK ${name} ${stamp}`, dob, gender, phone: phone(), nationalId: '079' + String(Math.floor(100000000 + Math.random() * 899999999)), ethnicity: '1', nationality: 'VNM', address: { street: '12', neighborhood: 'Nguyễn Huệ', province: '29' } });
    const visit = async (patient, specialty, finish) => {
      const rec = await api('POST', '/reception/direct', {
        isPriority: false, allowsDeferredPayment: true, receptionTypeCode: receptionType.code, examFormCode: examForm.code, specialty, patientId: patient.id, checkedInAt: new Date().toISOString(), doctorId: doctor.id,
        services: [{ examTypeCode: examType.code, examTypeName: 'Khám', examTypePrice: 150000, quantity: 1 }],
      });
      const id = rec.encounterId ?? rec.id;
      const mine = (m, u, b) => api(m, u, b, doctor.token);
      const version = async () => (await mine('GET', `/encounters/${id}/consultation`)).encounter.version;
      const bill = await api('GET', `/billing/invoices/${id}`);
      await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: (bill.invoice ?? bill).version });
      await mine('POST', `/encounters/${id}/start`, { version: await version() });
      if (finish) {
        const note = (content) => ({ content });
        await mine('PUT', `/encounters/${id}/clinical-note`, { reasonForVisit: note('Khám thai'), illnessProgress: note('Không đau bụng'), preliminaryDiagnosis: note('Theo dõi thai'), generalExam: note('Tỉnh'), regionalExam: note('Bình thường'), plan: note(''), summary: note('Ổn định'), prognosis: note('Tốt'), doctorAdvice: note('Tái khám') });
        await mine('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'Z34.0', type: 'PRIMARY' }] });
        await mine('POST', `/encounters/${id}/complete`, { version: await version() });
      }
      return id;
    };
    const woman = await newPatient('Hồng', '1997-05-10', 'female');
    for (let i = 0; i < 7; i++) await visit(woman, i === 6 ? 'general' : 'obstetric', true);
    const current = await visit(woman, 'obstetric', false);
    const man = await newPatient('Nam', '1963-02-01', 'male');
    const manVisit = await visit(man, 'general', false);

    // ------------------------------------------------------------ Trình duyệt
    const open = async (username, width = 1440, height = 900) => {
      const ctx = await browser.newContext({ viewport: { width, height }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
      const p = await ctx.newPage();
      p.setDefaultTimeout(12000);
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('console', (m) => m.type() === 'error' && /validateDOMNesting|unique "key"/.test(m.text()) && errors.push(m.text().slice(0, 200)));
      await ctx.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
      await p.goto(`${WEB}/login`);
      await p.fill('#username', username);
      await p.fill('#password', PASS);
      await p.press('#password', 'Enter');
      await p.waitForURL((u) => !u.pathname.startsWith('/login'));
      return p;
    };
    const page = await open(doctor.username);
    const shot = (name, p = page) => p.screenshot({ path: path.join(OUT, `${name}.png`) });
    const text = (p = page) => p.locator('main').innerText();
    const closeFailure = async () => {
      const box = page.getByRole('dialog', { name: /Hệ thống đang gặp sự cố|Hệ thống tạm thời chưa dùng được|Chưa kết nối được máy chủ/ });
      await page.waitForTimeout(400);
      if (await box.count()) await box.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    };
    const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });

    // (1) Màn khám: chưa có hồ sơ → lỗi lưu → mở
    const bar = page.getByRole('region', { name: 'Hồ sơ thai kỳ' });
    await page.goto(`${WEB}/encounters/${current}`);
    await bar.getByText('Chưa có hồ sơ thai kỳ').waitFor();
    check('lượt Sản phụ khoa chưa có hồ sơ: có nút mở', (await button('Mở hồ sơ thai kỳ', bar).count()) === 1);
    await shot('1-chua-co');
    await button('Mở hồ sơ thai kỳ', bar).click();
    const openDlg = page.getByRole('dialog', { name: 'Mở hồ sơ thai kỳ' });
    check('tên điền sẵn, ô gắn lượt tích sẵn', (await openDlg.locator('#episode-title').inputValue()) === TITLE && (await openDlg.locator('#episode-attach').isChecked()));
    const listUrl = /\/care-episodes$/;
    await page.route(listUrl, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }) : r.fallback()));
    await openDlg.locator('#episode-note').fill('Thai lần 2');
    await openDlg.locator('#dating-method').click();
    await page.getByRole('option', { name: 'Chưa xác định', exact: true }).click();
    await button('Mở hồ sơ', openDlg).click();
    await page.waitForTimeout(700);
    await closeFailure();
    check('lưu lỗi 503: hộp còn mở, giữ ghi chú, không lộ mã', (await openDlg.locator('#episode-note').inputValue()) === 'Thai lần 2' && !RAW.test(await openDlg.innerText()));
    await shot('2-mo-loi');
    await page.unroute(listUrl);
    await page.evaluate(() => {
      window.flashed = false;
      new MutationObserver(() => (window.flashed ||= document.body.innerText.includes('Lượt khám này chưa gắn vào hồ sơ'))).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await openDlg.locator('#episode-title').press('Enter');
    await openDlg.waitFor({ state: 'detached' });
    check('mở xong: đã gắn lượt này, không nháy "chưa gắn"', !(await page.evaluate(() => window.flashed)) && /Chưa rõ/.test(await bar.innerText()) && (await button('Khác', bar).count()) === 1, await bar.innerText());
    await shot('3-da-gan');

    // (2) Gỡ, gắn lại
    const menu = async (name) => {
      await button('Khác', bar).click();
      await page.getByRole('menuitem', { name, exact: true }).click();
    };
    await menu('Gỡ khỏi hồ sơ');
    await bar.getByText('Lượt khám này chưa gắn vào hồ sơ').waitFor();
    await button('Gắn vào hồ sơ', bar).click();
    await button('Khác', bar).waitFor();
    check('gỡ rồi gắn lại được', true);

    // (3) Xem hồ sơ mở tab mới
    const [popup] = await Promise.all([page.context().waitForEvent('page'), menu('Xem hồ sơ')]);
    await popup.waitForURL(/tab=record&episode=/);
    await popup.getByRole('region', { name: TITLE }).waitFor();
    check('Xem hồ sơ: tab mới, mở sẵn cách xếp theo hồ sơ', (await popup.getByRole('button', { name: 'Theo hồ sơ' }).getAttribute('aria-pressed')) === 'true');
    await popup.close();

    // (4) Người bệnh nam: không hiện gì
    await page.goto(`${WEB}/encounters/${manVisit}`);
    await page.getByText(man.fullName).first().waitFor();
    await page.waitForTimeout(800);
    check('lượt Khám tổng quát không có hồ sơ: không hiện dải', (await bar.count()) === 0);

    // (5) Tab Hồ sơ bệnh án: gắn lượt cũ
    const tab = `${WEB}/patients/${woman.id}?tab=record`;
    await page.goto(tab);
    const panel = page.getByRole('complementary', { name: 'Các lần khám' });
    await panel.getByRole('button', { name: 'Theo hồ sơ' }).waitFor();
    check('mặc định theo thời gian; có nhãn ở đầu hồ sơ', (await panel.getByRole('button', { name: 'Theo thời gian' }).getAttribute('aria-pressed')) === 'true' && /Đang mang thai/.test(await text()));
    await panel.getByRole('button', { name: 'Theo hồ sơ' }).click();
    const episode = panel.getByRole('region', { name: TITLE });
    const rest = panel.getByRole('region', { name: 'Không thuộc hồ sơ nào' });
    await rest.waitFor();
    check('hồ sơ chưa có lượt hoàn tất; 7 lượt chưa thuộc hồ sơ', /Chưa có lượt khám nào hoàn tất/.test(await episode.innerText()) && /7 lượt/.test(await rest.innerText()));
    await button('Gắn lượt khám', episode).click();
    const attach = page.getByRole('dialog', { name: 'Gắn lượt khám vào hồ sơ' });
    const boxes = attach.getByRole('checkbox');
    await boxes.first().waitFor();
    check('hộp gắn: 7 lượt, chưa chọn thì khoá nút', (await boxes.count()) === 7 && (await attach.locator('button[type="submit"]').isDisabled()));
    for (let i = 1; i < 7; i++) await boxes.nth(i).check();
    await shot('4-gan-luot');
    await button('Gắn 6 lượt', attach).click();
    await attach.waitFor({ state: 'detached' });
    const more = episode.getByRole('button', { name: /^Xem thêm/ });
    await more.waitFor();
    check('hiện 5 lượt mới nhất rồi "Xem thêm 1 lượt"', (await episode.locator('li').count()) === 5 && (await more.innerText()) === 'Xem thêm 1 lượt', await more.innerText());
    await shot('5-theo-ho-so');
    await more.click();
    await page.waitForFunction((t) => document.querySelectorAll(`section[aria-label="${t}"] li`).length === 6, TITLE);
    await episode.locator('li button').last().click();
    await page.waitForTimeout(500);
    check('chọn lượt cũ: đánh dấu đúng lượt, phiếu hiện', (await episode.locator('[aria-current="true"]').count()) === 1 && /BỆNH ÁN NGOẠI TRÚ/.test(await text()));
    await panel.getByRole('button', { name: 'Theo thời gian' }).click();
    check('theo thời gian: 6 lượt mang nhãn hồ sơ', (await panel.locator('li').filter({ hasText: TITLE }).count()) === 6, String(await panel.locator('li').filter({ hasText: TITLE }).count()));
    await shot('6-theo-thoi-gian');
    await panel.getByRole('button', { name: 'Theo hồ sơ' }).click();

    // (6) Đóng: xung đột phiên bản rồi đóng thật; mở lại
    await button('Kết thúc thai kỳ', episode).click();
    const closeDlg = page.getByRole('dialog', { name: 'Kết thúc thai kỳ' });
    await closeDlg.locator('#end-outcome').click();
    await page.getByRole('option', { name: 'Mất theo dõi', exact: true }).click();
    const closeUrl = /\/care-episodes\/[^/]+\/close$/;
    await page.route(closeUrl, (r) => r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'VERSION_CONFLICT', message: 'Version conflict' } }) }));
    await closeDlg.locator('#end-note').fill('Đã sinh');
    await button('Kết thúc thai kỳ', closeDlg).click();
    await page.waitForTimeout(700);
    check('đóng lỗi 409: giữ ghi chú, không lộ mã', (await closeDlg.locator('#end-note').inputValue()) === 'Đã sinh' && !RAW.test(await closeDlg.innerText()) && !/Version/.test(await closeDlg.innerText()));
    await shot('7-dong-409');
    await page.unroute(closeUrl);
    await button('Kết thúc thai kỳ', closeDlg).click();
    await episode.getByText('Đã đóng').waitFor();
    check('đóng xong: nhãn Đã đóng, có Mở lại, nhãn ở đầu hồ sơ mất', (await button('Mở lại', episode).count()) === 1 && !/Đang mang thai/.test(await text()));
    await button('Mở lại', episode).click();
    const reopen = page.getByRole('dialog', { name: 'Mở lại hồ sơ thai kỳ' });
    check('mở lại: thiếu lý do thì khoá nút', await button('Mở lại', reopen).isDisabled());
    await reopen.locator('#episode-reopen-reason').fill('Đóng nhầm');
    await shot('8-mo-lai');
    await button('Mở lại', reopen).click();
    await episode.getByText('Đang mở').waitFor();
    check('mở lại được', true);

    // (7) Lỗi tải danh sách hồ sơ
    await page.route(listUrl, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await page.goto(tab);
    await panel.getByText('Không tải được hồ sơ thai kỳ.').waitFor({ timeout: 25000 });
    await closeFailure();
    check('tải hồ sơ lỗi: báo tại chỗ, phiếu vẫn xem được', !RAW.test(await panel.innerText()) && (await panel.locator('li').count()) === 7);
    await page.unroute(listUrl);

    // (8) Nhiều cỡ màn hình
    for (const [w, h] of [[1280, 720], [1366, 657], [1920, 969], [2560, 1300]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(tab);
      await panel.getByRole('button', { name: 'Theo hồ sơ' }).click();
      await episode.locator('li').first().waitFor();
      const m = await panel.evaluate((e) => ({ page: document.documentElement.scrollWidth <= window.innerWidth + 1, panel: [...e.querySelectorAll('section, section button')].every((x) => x.scrollWidth <= x.clientWidth + 1 || x.querySelector('.truncate')), h: e.getBoundingClientRect().height, win: window.innerHeight }));
      check(`${w}×${h}: không tràn ngang, khung lượt khám không cao hơn màn hình`, m.page && m.panel && m.h <= m.win, JSON.stringify(m));
      await shot(`9-${w}`);
      await page.goto(`${WEB}/encounters/${current}`);
      await button('Kết thúc thai kỳ', bar).waitFor();
      check(`${w}×${h}: màn khám không tràn ngang`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      await shot(`10-kham-${w}`);
    }

    // (9) Tiếp nhận bằng tài khoản lễ tân
    const rp = await open(desk.username);
    const typeDob = async (dob) => {
      await rp.locator('#dob').fill('');
      await rp.locator('#dob').pressSequentially(dob);
    };
    const pick = async (id, name) => {
      await rp.click(`#${id}`);
      await (name ? rp.getByRole('option', { name, exact: true }) : rp.locator('[role="option"]').first()).click();
    };
    const specialty = () => rp.locator('#intake-specialty').inputValue();
    await rp.goto(`${WEB}/reception/new`);
    await rp.fill('#fullName', `KIEMTK Bé ${stamp}`);
    await typeDob(`01/02/${YEAR - 3}`);
    await pick('gender', 'Nam');
    check('bé 3 tuổi: Nhi khoa, có Vòng đầu', (await specialty()) === 'Nhi khoa' && (await rp.locator('#intake-head').count()) === 1, await specialty());
    await typeDob('01/02/1963');
    check('nam 63 tuổi: Khám tổng quát, không có Vòng đầu', (await specialty()) === 'Khám tổng quát' && (await rp.locator('#intake-head').count()) === 0, await specialty());
    await pick('gender', 'Nữ');
    check('nữ trưởng thành: Sản phụ khoa', (await specialty()) === 'Sản phụ khoa', await specialty());
    await pick('intake-specialty', 'Khám tổng quát');
    check('đổi tay được', (await specialty()) === 'Khám tổng quát');
    await rp.goto(`${WEB}/reception/new`);
    await rp.fill('#phone', woman.phone);
    await rp.getByText(woman.patientCode).first().click();
    await rp.getByText(/^Đã khớp hồ sơ cũ/).waitFor();
    await rp.getByText('Lượt khám này sẽ được gắn vào hồ sơ đó.').waitFor();
    check('người bệnh có hồ sơ mở: báo sẽ gắn', (await specialty()) === 'Sản phụ khoa');
    await rp.locator('#intake-specialty').scrollIntoViewIfNeeded();
    await shot('11-tiep-nhan', rp);
    await pick('intake-specialty', 'Khám tổng quát');
    check('đổi sang Khám tổng quát: không còn báo', (await rp.getByText('Lượt khám này sẽ được gắn vào hồ sơ đó.').count()) === 0);

    // (10) Quyền lễ tân: chỉ thấy nhãn
    const denied = await raw('GET', `/patients/${woman.id}/care-episodes`, undefined, desk.token);
    const deniedWrite = await raw('POST', `/patients/${woman.id}/care-episodes`, { kind: 'PREGNANCY', title: 'x', openedOn: '2026-01-01' }, desk.token);
    check('lễ tân: máy chủ chặn đọc và ghi hồ sơ', denied.status === 403 && deniedWrite.status === 403, `${denied.status} ${deniedWrite.status}`);
    await rp.goto(`${WEB}/patients/${woman.id}`);
    await rp.getByText('Đang mang thai').waitFor();
    check('lễ tân: thấy nhãn, không thấy tên hồ sơ', !(await text(rp)).includes(TITLE));

    // (11) Chi nhánh một loại: không có ô Chuyên khoa
    await setSpecialties(['general']);
    const rp2 = await open(desk.username);
    await rp2.goto(`${WEB}/reception/new`);
    await rp2.locator('#intake-exam-form').waitFor();
    check('chi nhánh một loại: không có ô Chuyên khoa', (await rp2.locator('#intake-specialty').count()) === 0);
    await rp2.goto(`${WEB}/patients/${man.id}`);
    await rp2.getByText(man.fullName).first().waitFor();
    check('hồ sơ người bệnh nam: không có nhãn', (await rp2.getByText('Đang mang thai').count()) === 0);
  } finally {
    await setSpecialties(original).catch((e) => check('trả lại loại phòng khám', false, e.message));
    for (const id of tempUsers) {
      const u = await api('GET', `/users/${id}`).catch(() => null);
      const res = await raw('PATCH', `/users/${id}`, { isActive: false, version: (u?.user ?? u)?.version });
      if (!res.ok) console.log(`LƯU Ý  chưa khoá được tài khoản tạm (${res.status})`);
    }
    await browser.close();
  }
  check('không có lỗi JavaScript', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(failed === 0 ? '\nTẤT CẢ ĐẠT' : `\n${failed} MỤC LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('LỖI KỊCH BẢN:', e.message);
  process.exit(2);
});
