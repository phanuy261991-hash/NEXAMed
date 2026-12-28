/* global require, process, console, document, window, fetch, crypto */
// KIỂM tiền sử sản phụ khoa và phiếu khám phụ khoa trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #360, mockup S1): khung ở màn khám, hộp Tiền sử, hộp Lần mang thai, phần hạn chế và mở khẩn,
// phiếu khám có sơ đồ, đính chính, phiếu bệnh án, bệnh án in, lỗi tải và lưu, quyền, nhiều cỡ màn hình. Công ty THỬ: đổi loại phòng khám của chi nhánh mặc định rồi trả lại khi xong.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/obgyn-records-check.cjs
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
const RAW = /OBGYN_|ABORTION|MISCARRIAGE|ABNORMAL|CERVIX|VERSION_|CONCURRENT|INTERNAL|_ERROR|Exception|undefined|\bnull\b|NaN/;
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
    const [doctor, nurse, desk] = [await temp('doctor'), await temp('nurse'), await temp('receptionist')];
    const first = async (c) => (await api('GET', `/reference-catalog/${c}`)).items[0];
    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const newPatient = (name, dob, gender) =>
      api('POST', '/patients', { fullName: `KIEMTK ${name} ${stamp}`, dob, gender, phone: phone(), nationalId: '079' + String(Math.floor(100000000 + Math.random() * 899999999)), ethnicity: '1', nationality: 'VNM', address: { street: '12', neighborhood: 'Nguyễn Huệ', province: '29' } });
    const visit = async (patient, specialty) => {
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
      return id;
    };
    const woman = await newPatient('Hồng', '1997-04-12', 'female');
    const current = await visit(woman, 'obstetric');
    const man = await newPatient('Nam', '1963-02-01', 'male');
    const manVisit = await visit(man, 'obstetric');
    const elder = await newPatient('Lan', '1960-04-12', 'female');

    // ------------------------------------------------------------ Trình duyệt
    const open = async (username, width = 1440, height = 900) => {
      const ctx = await browser.newContext({ viewport: { width, height }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
      const p = await ctx.newPage();
      p.setDefaultTimeout(12000);
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('console', (m) => m.type() === 'error' && /validateDOMNesting|unique "key"/.test(m.text()) && errors.push(m.text().slice(0, 200)));
      await p.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
      await p.goto(`${WEB}/login`);
      await p.fill('#username', username);
      await p.fill('#password', PASS);
      await p.press('#password', 'Enter');
      await p.waitForURL((u) => !u.pathname.startsWith('/login'));
      return p;
    };
    const page = await open(doctor.username);
    const shot = (name, p = page) => p.screenshot({ path: path.join(OUT, `${name}.png`) });
    const text = (p = page) => p.locator('main').first().innerText();
    const closeFailure = async () => {
      const box = page.getByRole('dialog', { name: /Hệ thống đang gặp sự cố|Hệ thống tạm thời chưa dùng được|Chưa kết nối được máy chủ/ });
      await page.waitForTimeout(400);
      if (await box.count()) await box.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    };
    const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });

    const pick = async (scope, id, name) => {
      await scope.locator(`#${id}`).click();
      await page.getByRole('option', { name, exact: true }).click();
    };
    const card = page.getByText('Tiền sử sản phụ khoa', { exact: true });
    const historyUrl = /\/obgyn-history$/;
    const examUrl = /\/gynecological-exam$/;
    const fail = (method, status, body) => (r) => (r.request().method() === method ? r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }) : r.fallback());
    const conflict = { error: { code: 'CONCURRENT_MODIFICATION', message: 'Concurrent' } };
    // Không phần tử con nào tràn ngang khỏi hộp hoặc trang.
    const fits = (loc) => loc.evaluate((e) => document.documentElement.scrollWidth <= window.innerWidth + 1 && [e, ...e.querySelectorAll('div,form,fieldset')].every((x) => x.scrollWidth <= x.clientWidth + 1 || getComputedStyle(x).overflowX !== 'visible' || x.clientWidth === 0) && e.getBoundingClientRect().bottom <= window.innerHeight + 1);

    // (1) Màn khám, chưa ghi
    await page.goto(`${WEB}/encounters/${current}`);
    await card.waitFor();
    const add = page.locator('div', { has: page.getByRole('heading', { name: 'Tiền sử sản phụ khoa' }) }).last().getByRole('button', { name: /Thêm|Sửa/ });
    const blockButton = page.getByRole('button', { name: /^(Ghi|Sửa) phiếu khám$/ });
    await blockButton.waitFor();
    await shot('1-chua-ghi');

    // (2) Hộp Tiền sử
    await add.click();
    const dlg = page.getByRole('dialog', { name: 'Tiền sử sản phụ khoa', exact: true });
    await button('Lưu', dlg).click();
    check('chưa nhập gì: báo tại hộp, không gửi', /Nhập ít nhất một thông tin/.test(await dlg.innerText()));
    await dlg.locator('#obgyn-menarcheAge').fill('5');
    await dlg.locator('#obgyn-cycleMinDays').fill('28');
    await dlg.locator('#obgyn-cycleMaxDays').fill('30');
    await dlg.locator('#obgyn-periodDays').fill('5');
    check('ngoài khoảng: báo ngay dưới ô', /Từ 8 đến 20 tuổi/.test(await dlg.innerText()));
    await dlg.locator('#obgyn-menarcheAge').fill('13');
    await pick(dlg, 'obgyn-flow', 'Vừa');
    await pick(dlg, 'obgyn-pain', 'Nhẹ');
    await dlg.locator('#obgyn-last-period').pressSequentially('01/12/2026');
    await dlg.locator('#obgyn-paraTerm').fill('2');
    check('PARA gõ tay thiếu số: báo nhập đủ', /Nhập đủ bốn số/.test(await dlg.innerText()));

    // (3) Lần mang thai
    const pg = page.getByRole('dialog', { name: /lần mang thai/ });
    const addPregnancy = () => button('Thêm lần mang thai', dlg).click();
    await addPregnancy();
    await button('Thêm', pg).click();
    check('thiếu năm và kết quả: báo từng ô', /Từ 2007 đến/.test(await pg.innerText()) && /Chọn kết quả/.test(await pg.innerText()));
    await pg.locator('#pregnancy-year').fill('2021');
    await pick(pg, 'pregnancy-outcome', 'Sinh đủ tháng');
    await pg.locator('#pregnancy-weeks').fill('39');
    await pick(pg, 'pregnancy-delivery', 'Sinh thường');
    await pg.locator('#pregnancy-weight').fill('3.100');
    check('chưa chọn tình trạng con: chưa cho thêm', /Chọn tình trạng con/.test(await pg.innerText()));
    await pick(pg, 'pregnancy-living', 'Còn sống');
    await shot('2-lan-sinh');
    await pg.locator('#pregnancy-year').press('Enter');
    await pg.waitFor({ state: 'detached' });
    await addPregnancy();
    await pg.locator('#pregnancy-year').fill('2024');
    await pick(pg, 'pregnancy-outcome', 'Phá thai');
    await pg.locator('#pregnancy-weeks').fill('6');
    await pick(pg, 'pregnancy-method', 'Bằng thuốc');
    check('phá thai: ô Hạn chế xem tích sẵn và khoá, không còn ô về con', (await pg.locator('#pregnancy-restricted').isChecked()) && (await pg.locator('#pregnancy-restricted').isDisabled()) && (await pg.locator('#pregnancy-infants').count()) === 0);
    await shot('3-pha-thai');
    await button('Thêm', pg).click();
    await addPregnancy();
    await pg.locator('#pregnancy-year').fill('2023');
    await pick(pg, 'pregnancy-outcome', 'Sẩy thai');
    await button('Thêm', pg).click();
    await pg.waitFor({ state: 'detached' });
    const years = await dlg.locator('tbody tr td:first-child').allInnerTexts();
    check('danh sách xếp theo năm, PARA tự tính, bốn ô khoá', years.join() === '2021,2023,2024' && /1-0-2-1/.test(await dlg.innerText()) && (await dlg.locator('#obgyn-paraTerm').isDisabled()), years.join());
    await pick(dlg, 'obgyn-contraception', 'Bao cao su');
    await dlg.locator('#obgyn-contraception-past').fill('Thuốc uống hằng ngày (2022)');
    await dlg.locator('#obgyn-surgeries').fill('Nội soi u nang buồng trứng phải (2019)');
    await dlg.locator('#obgyn-restricted-note').fill('Chlamydia, đã điều trị (2024)');
    await shot('4-tien-su');

    // (4) Lỗi lưu, lưu thật
    await page.route(historyUrl, fail('PUT', 503, {}));
    await button('Lưu', dlg).click();
    await page.waitForTimeout(700);
    await closeFailure();
    check('lưu lỗi 503: giữ dữ liệu, không lộ mã', (await dlg.locator('#obgyn-restricted-note').inputValue()).startsWith('Chlamydia') && (await dlg.locator('tbody tr').count()) === 3 && !RAW.test(await dlg.innerText()));
    await page.unroute(historyUrl);
    await page.route(historyUrl, fail('PUT', 409, conflict));
    await button('Lưu', dlg).click();
    await button('Tải lại dữ liệu mới', dlg).waitFor();
    check('xung đột 409: có nút tải lại, không lộ mã', !RAW.test(await dlg.innerText()) && !/Concurrent/.test(await dlg.innerText()));
    await page.unroute(historyUrl);
    await dlg.locator('#obgyn-surgeries').press('Enter');
    await dlg.waitFor({ state: 'detached' });
    const left = await page.locator('body').innerText();
    check('khung màn khám đủ PARA, từng lần, phần hạn chế', ['1-0-2-1', 'Sinh đủ tháng, sinh thường, 39 tuần, bé 3.100 g', 'Phá thai bằng thuốc, 6 tuần', '28–30 ngày, hành kinh 5 ngày', 'Chlamydia, đã điều trị (2024)', 'Hạn chế xem'].every((t) => left.includes(t)));

    // (5) Phiếu khám
    await blockButton.click();
    const ex = page.getByRole('dialog', { name: 'Khám phụ khoa', exact: true });
    await button('Lưu', ex).click();
    check('phiếu trống: báo tại hộp', /Nhập ít nhất một kết quả khám/.test(await ex.innerText()));
    await ex.getByRole('group', { name: 'Âm đạo' }).getByLabel('Bất thường').check();
    await ex.getByLabel('Mô tả Âm đạo').fill('Niêm mạc đỏ, phù nhẹ');
    await button('Tất cả bình thường', ex).click();
    check('"Tất cả bình thường" giữ kết quả bất thường đã ghi', (await ex.getByRole('group', { name: 'Âm đạo' }).getByLabel('Bất thường').isChecked()) && (await ex.getByRole('group', { name: 'Tử cung', exact: true }).getByLabel('Bình thường').isChecked()));
    await pick(ex, 'exam-discharge-amount', 'Không có');
    check('khí hư "Không có": khoá ba ô còn lại', await ex.locator('#exam-discharge-color').isDisabled());
    await pick(ex, 'exam-discharge-amount', 'Nhiều');
    await pick(ex, 'exam-discharge-color', 'Trắng đục');
    const cervix = ex.getByRole('img', { name: /cổ tử cung/ });
    const uterus = ex.getByRole('img', { name: /phần phụ/ });
    const at = async (svg, x, y, w, hgt) => {
      const b = await svg.boundingBox();
      await svg.click({ position: { x: (x / w) * b.width, y: (y / hgt) * b.height } });
    };
    await at(cervix, 182, 120, 240, 240);
    await at(uterus, 260, 96, 340, 240);
    const marks = await ex.locator('tbody tr').allInnerTexts();
    check('bấm hình: hai vị trí đúng tên', /Cổ tử cung, 3 giờ/.test(marks[0]) && /Phần phụ trái/.test(marks[1]), marks.join(' | '));
    await button('Lưu', ex).click();
    check('chưa chọn loại: báo, chưa lưu', /Chọn loại cho các vị trí/.test(await ex.innerText()));
    await pick(ex, 'exam-mark-kind-0', 'Polyp');
    await pick(ex, 'exam-mark-kind-1', 'Điểm đau');
    await ex.getByLabel('Ghi chú vị trí 1').fill('0,5 cm');
    await shot('5-phieu-kham');
    await page.route(examUrl, fail('PUT', 503, {}));
    await button('Lưu', ex).click();
    await page.waitForTimeout(700);
    await closeFailure();
    check('phiếu khám lưu lỗi: giữ dữ liệu, không lộ mã', (await ex.getByLabel('Mô tả Âm đạo').inputValue()) === 'Niêm mạc đỏ, phù nhẹ' && !RAW.test(await ex.innerText()));
    await page.unroute(examUrl);
    await button('Lưu', ex).click();
    await ex.waitFor({ state: 'detached' });
    await page.getByText('Niêm mạc đỏ, phù nhẹ').waitFor();
    check('màn khám hiện kết quả và hai sơ đồ', (await page.getByRole('img', { name: /Sơ đồ/ }).count()) === 2 && (await blockButton.innerText()) === 'Sửa phiếu khám');
    await page.getByRole('heading', { name: 'Khám phụ khoa' }).scrollIntoViewIfNeeded();
    await shot('6-man-kham');

    // (6) Cỡ màn hình
    for (const [w, h] of [[1280, 720], [1366, 657], [1920, 969], [2560, 1300]]) {
      await page.setViewportSize({ width: w, height: h });
      check(`${w}×${h}: màn khám không tràn ngang`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      await add.click();
      await dlg.waitFor();
      const a = await fits(dlg.locator('form'));
      const save = await button('Lưu', dlg).isVisible();
      if (w !== 1920) await shot(`7-tien-su-${w}`);
      await button('Huỷ', dlg).click();
      await blockButton.click();
      await ex.waitFor();
      const b = await fits(ex.locator('form'));
      await shot(`8-phieu-${w}`);
      await button('Huỷ', ex).click();
      check(`${w}×${h}: hai hộp vừa màn hình`, a && b && save, `${a} ${b} ${save}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // (7) Người bệnh nam
    await page.goto(`${WEB}/encounters/${manVisit}`);
    await page.getByText(man.fullName).first().waitFor();
    await page.waitForTimeout(900);
    check('người bệnh nam: không có tiền sử, không có phiếu khám', (await card.count()) === 0 && (await blockButton.count()) === 0);

    // (8) Điều dưỡng: bị che, mở khẩn
    const np = await open(nurse.username);
    await np.goto(`${WEB}/patients/${woman.id}`);
    await np.getByText('Tiền sử sản phụ khoa', { exact: true }).waitFor();
    const nt = async () => np.locator('main').first().innerText();
    let seen = await nt();
    check('điều dưỡng: bị che PARA, phá thai, bệnh lây; có báo', /Có thông tin hạn chế/.test(seen) && !/1-0-2-1|Phá thai|Chlamydia/.test(seen) && /Sẩy thai/.test(seen));
    await np.getByText('Có thông tin hạn chế').last().scrollIntoViewIfNeeded();
    await shot('9-bi-che', np);
    await np.getByRole('button', { name: 'Sửa', exact: true }).last().waitFor();
    await np.locator('section', { hasText: 'Tiền sử sản phụ khoa' }).last().getByTitle('Sửa').click();
    const ndlg = np.getByRole('dialog', { name: 'Tiền sử sản phụ khoa', exact: true });
    check('điều dưỡng sửa: báo ghi nối, ô trống, không có số PARA', /Ghi nối vào phần đã có/.test(await ndlg.innerText()) && (await ndlg.locator('#obgyn-restricted-note').inputValue()) === '' && (await ndlg.locator('#obgyn-paraTerm').count()) === 0);
    await shot('10-dieu-duong-sua', np);
    await ndlg.locator('#obgyn-restricted-note').fill('HIV âm tính (2025)');
    await np.getByRole('button', { name: 'Lưu', exact: true }).click();
    await ndlg.waitFor({ state: 'detached' });
    check('điều dưỡng lưu xong không xem lại được', !/HIV/.test(await nt()));
    await np.getByRole('button', { name: 'Xem', exact: true }).last().click();
    const bg = np.getByRole('dialog', { name: 'Xem thông tin hạn chế' });
    await bg.getByRole('button', { name: 'Xem', exact: true }).click();
    check('mở khẩn thiếu lý do: báo', /Nhập lý do và mật khẩu/.test(await bg.innerText()));
    await bg.locator('#restricted-reason').fill('Cấp cứu, cần biết tiền sử để xử trí');
    await bg.locator('#restricted-password').fill('sai-mat-khau');
    await bg.locator('#restricted-password').press('Enter');
    await np.waitForTimeout(900);
    check('mở khẩn sai mật khẩu: còn ở hộp, giữ lý do, không bị đăng xuất', (await bg.locator('#restricted-reason').inputValue()).startsWith('Cấp cứu') && !RAW.test(await bg.innerText()), await bg.innerText().catch((e) => e.message));
    await shot('11-mo-khan', np);
    await bg.locator('#restricted-password').fill(PASS);
    await bg.locator('#restricted-password').press('Enter');
    await np.getByText('1-0-2-1').waitFor();
    seen = await nt();
    check('mở khẩn đúng: thấy đủ, ghi chú hai người nối nhau', /Chlamydia, đã điều trị \(2024\); HIV âm tính \(2025\)/.test(seen) && /Phá thai bằng thuốc/.test(seen));
    await shot('12-da-mo', np);

    // (9) Lễ tân không thấy khối; hồ sơ chưa ghi
    const rp = await open(desk.username);
    await rp.goto(`${WEB}/patients/${woman.id}`);
    await rp.getByText(woman.fullName).first().waitFor();
    await rp.waitForTimeout(900);
    check('lễ tân: không thấy khối tiền sử', (await rp.getByText('Tiền sử sản phụ khoa').count()) === 0);
    await page.goto(`${WEB}/patients/${elder.id}`);
    await card.waitFor();
    const profile = page.locator('section', { has: card }).last();
    await button('Thêm', profile).click();
    await dlg.locator('#obgyn-menopausal').check();
    await dlg.locator('#obgyn-menopause-age').fill('51');
    for (const [k, v] of [['paraTerm', 2], ['paraPreterm', 0], ['paraAbortion', 0], ['paraLiving', 2]]) await dlg.locator(`#obgyn-${k}`).fill(String(v));
    await button('Lưu', dlg).click();
    await dlg.waitFor({ state: 'detached' });
    check('mãn kinh và PARA gõ tay', /2-0-0-2/.test(await profile.innerText()) && /Đã mãn kinh, năm 51 tuổi/.test(await profile.innerText()), await profile.innerText());
    await shot('13-ho-so');

    // (10) Lỗi tải: báo tại chỗ, trang vẫn dùng được
    await page.route(historyUrl, fail('GET', 500, {}));
    await page.route(examUrl, fail('GET', 500, {}));
    await page.goto(`${WEB}/encounters/${current}`);
    await page.locator('#clinical-reason').waitFor();
    await page.getByRole('button', { name: /Thử lại/ }).nth(1).waitFor({ timeout: 25000 });
    await closeFailure();
    check('tải lỗi: báo tại chỗ, màn khám vẫn dùng được', (await page.locator('#clinical-reason').isEditable()) && !RAW.test(await text()));
    const retry = await page.getByRole('button', { name: 'Thử lại' }).evaluateAll((all) => all.map((b) => b.getBoundingClientRect().height));
    check('nút Thử lại một dòng, kể cả ở khung hẹp', retry.length >= 2 && retry.every((x) => x < 40), retry.join());
    await shot('14-tai-loi');
    await page.unroute(historyUrl);
    await page.unroute(examUrl);

    // (11) Hoàn tất rồi đính chính
    const mine = (m, u, b) => api(m, u, b, doctor.token);
    const note = (content) => ({ content });
    await mine('PUT', `/encounters/${current}/clinical-note`, { reasonForVisit: note('Ra khí hư'), illnessProgress: note('3 ngày'), preliminaryDiagnosis: note('Viêm âm đạo'), generalExam: note('Tỉnh'), regionalExam: note('Bụng mềm'), plan: note(''), summary: note('Ổn định'), prognosis: note('Tốt'), doctorAdvice: note('Tái khám') });
    await mine('PUT', `/encounters/${current}/diagnoses`, { diagnoses: [{ icd10Code: 'N76.0', type: 'PRIMARY' }] });
    await mine('POST', `/encounters/${current}/complete`, { version: (await mine('GET', `/encounters/${current}/consultation`)).encounter.version });
    await page.goto(`${WEB}/encounters/${current}`);
    await page.getByText('Niêm mạc đỏ, phù nhẹ').waitFor();
    check('đã hoàn tất: chỉ xem', (await blockButton.count()) === 0);
    await page.getByRole('button', { name: /Chỉnh sửa|Xem lại|Sửa hồ sơ/ }).first().click();
    await button('Đính chính phiếu khám').click();
    const am = page.getByRole('dialog', { name: 'Đính chính phiếu khám phụ khoa' });
    await button('Lưu đính chính', am).click();
    check('đính chính thiếu lý do: báo', /Nhập lý do đính chính/.test(await am.innerText()));
    await am.getByLabel('Mô tả Âm đạo').fill('Niêm mạc đỏ');
    await am.locator('#exam-amend-reason').fill('Ghi nhầm mức độ');
    await am.locator('#exam-amend-reason').scrollIntoViewIfNeeded();
    await shot('15-dinh-chinh');
    await button('Lưu đính chính', am).click();
    await am.waitFor({ state: 'detached' });
    await page.getByText('(đã đính chính)').first().waitFor();
    check('đính chính xong hiện bản mới', !(await text()).includes('phù nhẹ'));

    // (12) Phiếu bệnh án và bản in
    await page.goto(`${WEB}/patients/${woman.id}?tab=record`);
    await page.getByText('BỆNH ÁN NGOẠI TRÚ').first().waitFor();
    await page.getByRole('img', { name: /Sơ đồ/ }).first().waitFor();
    const sheet = await text();
    check('phiếu bệnh án có tiền sử và khám phụ khoa', ['1-0-2-1', 'Phá thai bằng thuốc', 'Niêm mạc đỏ', 'Cổ tử cung, 3 giờ: polyp, 0,5 cm', 'Bụng mềm'].every((t) => sheet.includes(t)));
    await page.getByRole('img', { name: /Sơ đồ/ }).first().scrollIntoViewIfNeeded();
    await shot('16-phieu-benh-an');
    const pdf = await raw('POST', `/encounters/${current}/medical-record/export`, { reason: 'Kiểm bản in' });
    fs.writeFileSync(path.join(OUT, 'benh-an.pdf'), Buffer.from(await pdf.arrayBuffer()));
    check('in bệnh án được', pdf.status === 200);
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
