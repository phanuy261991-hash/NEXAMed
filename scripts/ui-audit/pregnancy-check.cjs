/* global require, process, console, document, window, fetch, crypto, getComputedStyle */
// KIỂM hồ sơ thai kỳ trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #361, mockup S2): mở hồ sơ, siêu âm lệch, nguy cơ, đa thai, hàng đợi, giấy in, kết thúc, hồ sơ bé, mở lại,
// kết quả hạn chế, lỗi lưu, quyền từng vai trò, nhiều cỡ màn hình. Công ty THỬ: đổi loại phòng khám của chi nhánh mặc định rồi trả lại khi xong.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/pregnancy-check.cjs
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
const RAW = /CARE_EPISODE|ULTRASOUND|EMBRYO_|PRIOR_|ABORTION|MISCARRIAGE|PRETERM|DCDA|VERSION_|CONCURRENT|INTERNAL|_ERROR|Exception|undefined|\bnull\b|NaN/;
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
    const temp = async (role, tag = '') => {
      const username = `kiemtk.${role.slice(0, 4)}${tag}.${stamp}`;
      const user = await api('POST', '/users', { username, password: PASS, fullName: `KIEMTK ${role}`, displayName: `BS. KIEMTK ${role}`, roleIds: [roles.find((r) => r.name === role).id] });
      tempUsers.push(user.id);
      return { username, id: user.id, token: await signIn(username, PASS) };
    };
    const doctor = await temp('doctor', 'a');
    const [other, nurse, desk] = [await temp('doctor', 'b'), await temp('nurse'), await temp('receptionist')];
    const first = async (c) => (await api('GET', `/reference-catalog/${c}`)).items[0];
    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const newPatient = (name, dob, gender) =>
      api('POST', '/patients', { fullName: `KIEMTK ${name} ${stamp}`, dob, gender, phone: phone(), nationalId: '079' + String(Math.floor(100000000 + Math.random() * 899999999)), ethnicity: '1', nationality: 'VNM', address: { street: '12', neighborhood: 'Nguyễn Huệ', province: '29' } });
    const visit = async (patient, start) => {
      const rec = await api('POST', '/reception/direct', {
        isPriority: false, allowsDeferredPayment: true, receptionTypeCode: receptionType.code, examFormCode: examForm.code, specialty: 'obstetric', patientId: patient.id, checkedInAt: new Date().toISOString(), doctorId: doctor.id,
        services: [{ examTypeCode: examType.code, examTypeName: 'Khám', examTypePrice: 150000, quantity: 1 }],
      });
      const id = rec.encounterId ?? rec.id;
      const mine = (m, u, b) => api(m, u, b, doctor.token);
      const version = async () => (await mine('GET', `/encounters/${id}/consultation`)).encounter.version;
      const bill = await api('GET', `/billing/invoices/${id}`);
      await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: (bill.invoice ?? bill).version });
      if (start) await mine('POST', `/encounters/${id}/start`, { version: await version() });
      return id;
    };
    const VN_NOW = new Date(Date.now() + 7 * 3600e3);
    const ago = (days) => new Date(VN_NOW.getTime() - days * 864e5).toISOString().slice(0, 10);
    const vi = (iso) => iso.split('-').reverse().join('/');
    const due = (lmpAgo) => vi(ago(lmpAgo - 280));
    const born = (age) => `${VN_NOW.getUTCFullYear() - age}-01-05`;
    const mine = (m, u, b) => api(m, u, b, doctor.token);
    const history = (patient, extra) =>
      mine('PUT', `/patients/${patient.id}/obgyn-history`, {
        menarcheAge: null, cycleMinDays: null, cycleMaxDays: null, periodDays: null, flow: null, dysmenorrhea: null, lastPeriodOn: null, lastPeriodUnknown: false, menopausal: false, menopauseAge: null,
        contraceptionCurrent: null, contraceptionPast: null, surgeries: null, gynecologicalDiseases: null, pregnancies: [], sawRestricted: false, ...extra,
      });
    const dating = (lmpAgo) => ({ method: 'LMP', referenceOn: ago(lmpAgo), referenceDays: null, embryoDay: null });
    const openEpisode = async (patient, openedAgo, lmpAgo, fetusCount = 1) =>
      (await mine('POST', `/patients/${patient.id}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ kiểm', openedOn: ago(openedAgo), dating: dating(lmpAgo), fetusCount })).items[0];
    // Mai: 36 tuổi, mổ lấy thai cũ, kinh cuối 125 ngày trước, đang khám. Ngân: song thai 39 tuần. Lan: quá ngày. Vy: để kết thúc bằng phá thai.
    const mai = await newPatient('Mai', born(36), 'female');
    await history(mai, { lastPeriodOn: ago(125), pregnancies: [{ year: 2022, outcome: 'TERM', gestationalWeeks: 39, deliveryMethod: 'CESAREAN', abortionMethod: null, infantCount: 1, infantWeightGram: 3100, livingCount: 1, note: null, restricted: false }] });
    const current = await visit(mai, true);
    const ngan = await newPatient('Ngân', born(28), 'female');
    await history(ngan, { manualPara: { term: 1, preterm: 0, abortion: 0, living: 1 } });
    await openEpisode(ngan, 200, 273, 2);
    await visit(ngan, false);
    const lan = await newPatient('Lan', born(30), 'female');
    await openEpisode(lan, 60, 300);
    await visit(lan, false);
    const vy = await newPatient('Vy', born(24), 'female');
    await openEpisode(vy, 10, 50);
    await mine('PUT', `/encounters/${current}/diagnoses`, { diagnoses: [{ icd10Code: 'Z34.8', type: 'PRIMARY' }] });
    await mine('PUT', `/encounters/${current}/clinical-orders`, { items: [{ performance: 'EXTERNAL', freeTextName: 'Siêu âm thai', quantity: 1 }], packages: [] });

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
    const fits = (loc) => loc.evaluate((e) => document.documentElement.scrollWidth <= window.innerWidth + 1 && [e, ...e.querySelectorAll('div,form,fieldset')].every((x) => x.scrollWidth <= x.clientWidth + 1 || getComputedStyle(x).overflowX !== 'visible' || x.clientWidth === 0) && e.getBoundingClientRect().bottom <= window.innerHeight + 1);
    const has = (all, parts) => parts.every((t) => all.includes(t));
    const lastDialog = (name) => page.getByRole('dialog', { name, exact: true });
    const typeDate = async (scope, id, iso) => {
      await scope.locator(`#${id}`).fill('');
      await scope.locator(`#${id}`).pressSequentially(vi(iso));
    };
    const failOnce = async (url, status, body, action) => {
      await page.route(url, (r) => (r.request().method() === 'POST' ? r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }) : r.fallback()));
      await action();
      await page.waitForTimeout(700);
      await closeFailure();
      await page.unroute(url);
    };
    const bar = page.getByRole('region', { name: 'Hồ sơ thai kỳ' });

    // (1) Mở hồ sơ
    await page.goto(`${WEB}/encounters/${current}`);
    await button('Mở hồ sơ thai kỳ', bar).click();
    const od = lastDialog('Mở hồ sơ thai kỳ');
    await od.getByText('Ngày kinh cuối lấy từ Tiền sử sản phụ khoa.').waitFor();
    check('mở hồ sơ: kinh cuối lấy từ tiền sử, tính sẵn', (await od.locator('#dating-on').inputValue()) === vi(ago(125)) && (await od.innerText()).includes('17 tuần 6 ngày') && (await od.innerText()).includes(due(125)), await od.innerText());
    await shot('1-mo-ho-so');
    await typeDate(od, 'dating-on', ago(-3));
    check('ngày sau hôm nay: báo ngay dưới ô', /Không được sau hôm nay/.test(await od.innerText()));
    for (const [method, name] of [['Bơm tinh trùng (IUI)', 'iui'], ['Chuyển phôi', 'phoi'], ['Chưa xác định', 'chua-ro'], ['Siêu âm', 'sieu-am']]) {
      await pick(od, 'dating-method', method);
      if (name === 'iui') await typeDate(od, 'dating-on', ago(77));
      if (name === 'phoi') await typeDate(od, 'dating-on', ago(75));
      if (name === 'iui') check('IUI: tuổi thai = ngày bơm + 14', (await od.innerText()).includes('13 tuần'), await od.innerText());
      if (name === 'phoi') check('phôi ngày 5: tuổi thai = ngày chuyển + 19', (await od.innerText()).includes('13 tuần 3 ngày'), await od.innerText());
      if (name === 'chua-ro') check('chưa xác định: không đòi ngày', (await od.locator('#dating-on').count()) === 0 && /Chưa rõ/.test(await od.innerText()));
      await shot(`2-cach-${name}`);
    }
    await button('Mở hồ sơ', od).click();
    check('siêu âm thiếu ô: báo tại ô, chưa gửi', /Nhập ngày/.test(await od.innerText()) && /Nhập tuổi thai/.test(await od.innerText()));
    await pick(od, 'dating-method', 'Ngày kinh cuối');
    await od.locator('#episode-title').press('Enter');
    await od.waitFor({ state: 'detached' });
    await bar.getByText('17 tuần 6 ngày').waitFor();
    check('dải màn khám: tuổi thai, dự sinh, cách tính, số thai, chưa đánh giá', has(await bar.innerText(), [due(125), `Theo kinh cuối ${vi(ago(125))}`, 'Chưa đánh giá']), await bar.innerText());
    await shot('3-dai-man-kham');

    // (2) Siêu âm lệch
    await button('Cập nhật thai kỳ', bar).click();
    const ud = lastDialog('Cập nhật thai kỳ');
    await typeDate(ud, 'dating-on', ago(42));
    await button('Lưu', ud).click();
    check('nhập dở siêu âm: chưa cho lưu', /Nhập tuổi thai/.test(await ud.innerText()));
    await ud.locator('#dating-weeks').fill('10');
    await ud.locator('#dating-days').fill('5');
    await ud.getByText('Lệch 8 ngày, quá mức 7 ngày ở tuần thai này. Nên đổi sang ngày theo siêu âm.').waitFor();
    check('lệch quá mức: gợi ý nhưng vẫn để ngày đang dùng', await ud.getByRole('radio').first().isChecked());
    await ud.getByRole('radio').nth(1).check();
    await button('Lưu', ud).click();
    check('đổi ngày thiếu lý do: báo', /Nhập lý do đổi/.test(await ud.innerText()));
    await ud.locator('#dating-reason').fill('Siêu âm quý I lệch quá 7 ngày');
    await shot('4-sieu-am-lech');
    const updateUrl = /\/care-episodes\/[^/]+\/pregnancy$/;
    await failOnce(updateUrl, 503, {}, () => button('Lưu', ud).click());
    check('lưu lỗi 503: giữ dữ liệu, không lộ mã', (await ud.locator('#dating-reason').inputValue()).startsWith('Siêu âm') && !RAW.test(await ud.innerText()));
    await failOnce(updateUrl, 409, { error: { code: 'CONCURRENT_MODIFICATION', message: 'Concurrent' } }, () => button('Lưu', ud).click());
    check('xung đột 409: có nút tải lại, không lộ mã', (await button('Tải lại dữ liệu mới', ud).count()) === 1 && !/Concurrent/.test(await ud.innerText()));
    await button('Lưu', ud).click();
    await ud.waitFor({ state: 'detached' });
    await bar.getByText('16 tuần 5 ngày').waitFor();
    check('đổi sang siêu âm: tuổi thai, dự sinh, cách tính mới', (await bar.innerText()).includes(due(117)) && (await bar.innerText()).includes(`Theo siêu âm ${vi(ago(42))}`), await bar.innerText());

    // (3) Nguy cơ
    await button('Nguy cơ', bar).click();
    const rd = lastDialog('Nguy cơ thai kỳ');
    check('nguy cơ: tìm thấy tuổi và mổ cũ, tích sẵn; mức chưa chọn', (await rd.getByLabel(/Tuổi từ 35/).isChecked()) && (await rd.getByLabel(/Mổ lấy thai cũ/).isChecked()) && (await rd.locator('input[type=radio]:checked').count()) === 0 && /Tiền sử, năm 2022/.test(await rd.innerText()), await rd.innerText());
    await button('Lưu', rd).click();
    check('chưa chọn mức: báo', /Chọn mức nguy cơ/.test(await rd.innerText()));
    await rd.getByLabel('Nguy cơ cao', { exact: true }).check();
    await shot('5-nguy-co');
    await button('Lưu', rd).click();
    await rd.waitFor({ state: 'detached' });
    await bar.getByText('Mổ lấy thai cũ').waitFor();
    check('dải màn khám: Nguy cơ cao kèm lý do', /Nguy cơ cao/.test(await bar.innerText()) && /tuổi từ 35/i.test(await bar.innerText()), await bar.innerText());
    await button('Khác', bar).click();
    await shot('6-man-kham-du');
    check('menu Khác có hai mục', (await page.getByRole('menuitem').allInnerTexts()).join() === 'Xem hồ sơ,Gỡ khỏi hồ sơ');
    await page.keyboard.press('Escape');

    // (4) Đa thai trong hộp Cập nhật (không lưu)
    await button('Cập nhật thai kỳ', bar).click();
    check('bảng Các lần đổi có hai dòng và lý do', /Siêu âm quý I lệch quá 7 ngày/.test(await ud.innerText()) && (await ud.locator('table').last().locator('tbody tr').count()) === 2);
    await pick(ud, 'episode-fetus-count', '2');
    await ud.locator('#episode-fetus-1').fill('thai a');
    await button('Lưu', ud).click();
    check('đa thai: tên trùng bị báo, có nhắc nguy cơ', /Tên bị trùng/.test(await ud.innerText()) && /Mức đang chọn: Nguy cơ cao/.test(await ud.innerText()));
    await ud.locator('#episode-fetus-1').scrollIntoViewIfNeeded();
    await shot('7-da-thai');

    // (5) Cỡ màn hình: màn khám và ba hộp
    await button('Huỷ', ud).click();
    for (const [w, h] of [[1280, 720], [1366, 657], [1920, 969], [2560, 1300]]) {
      await page.setViewportSize({ width: w, height: h });
      const ok = [await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)];
      await shot(`8-kham-${w}`);
      for (const [name, dialog] of [['Cập nhật thai kỳ', ud], ['Nguy cơ', rd], ['Kết thúc thai kỳ', lastDialog('Kết thúc thai kỳ')]]) {
        await button(name, bar).click();
        await dialog.locator('form').waitFor();
        ok.push(await fits(dialog.locator('form')));
        await button('Huỷ', dialog).click();
      }
      check(`${w}×${h}: màn khám và ba hộp không tràn`, ok.every(Boolean), ok.join());
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // (6) Giấy in
    await page.evaluate(() => (window.print = () => (window.printed = true)));
    await page.getByRole('tab', { name: /Chỉ định/ }).or(page.getByRole('button', { name: /^Chỉ định/ })).first().click();
    await page.getByRole('button', { name: /In phiếu chỉ định/ }).click();
    // Chứng từ có nhiều khổ giấy thì hỏi khổ trước khi in.
    const paper = page.getByRole('dialog').getByRole('button', { name: /^In/ });
    await page.waitForTimeout(400);
    if (await paper.count()) await paper.last().click();
    await page.waitForFunction(() => window.printed === true);
    await page.emulateMedia({ media: 'print' });
    const printed = await page.evaluate(() => document.body.innerText);
    check('phiếu chỉ định: dòng tuổi thai theo ngày khám', printed.includes(`Tuổi thai: 16 tuần 5 ngày (dự sinh ${due(117)})`), printed.slice(0, 600));
    await page.screenshot({ path: path.join(OUT, '9-phieu-chi-dinh.png'), fullPage: true });
    await page.emulateMedia({ media: 'screen' });
    const info = await mine('GET', `/encounters/${current}/prescription-print-info`);
    check('đơn thuốc: có tuổi thai và ngày dự sinh', info.pregnancy?.gestationalDays === 117 && info.pregnancy?.dueDate === ago(117 - 280), JSON.stringify(info.pregnancy));
    const drug = (await api('GET', '/drugs?itemType=MEDICINE&limit=100')).items.find((d) => d.controlType === 'NORMAL' && d.isActive !== false);
    await mine('PUT', `/encounters/${current}/prescription-items`, { items: [{ drugId: drug.id, doseMode: 'SCHEDULED', doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 1, durationDays: 5, usageTiming: 'AFTER_MEAL' }] });
    await page.reload();
    await page.getByRole('tab', { name: /Kê đơn|Đơn thuốc/ }).or(page.getByRole('button', { name: /^(Kê đơn|Đơn thuốc)/ })).first().click();
    // Tờ đơn chỉ có sau khi ký.
    await page.getByRole('button', { name: /^Ký( \d+)? đơn/ }).click();
    const sheet = page.locator('.print-area').filter({ hasText: 'Tuổi thai' }).first();
    await sheet.waitFor({ state: 'attached' });
    const prescription = await sheet.evaluate((el) => el.textContent);
    check('đơn thuốc in ra: dòng tuổi thai', prescription.includes(`Tuổi thai: 16 tuần 5 ngày (dự sinh ${due(117)})`), prescription.slice(0, 600));
    await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: path.join(OUT, '9b-don-thuoc.pdf'), preferCSSPageSize: true, printBackground: true });
    await page.emulateMedia({ media: 'screen' });

    // (7) Hàng đợi
    await page.goto(`${WEB}/reception/doctor-queue`);
    await page.getByText(ngan.fullName).first().waitFor();
    const queue = await text();
    check('hàng đợi: tuổi thai, đa thai, quá ngày, nguy cơ', ['Thai 16 tuần 5 ngày', 'Thai 39 tuần, 2 thai', 'Quá ngày dự sinh, cần cập nhật kết quả', 'Nguy cơ cao'].every((t) => queue.includes(t)), queue);
    await shot('10-hang-doi');

    // (8) Kết thúc: sinh đôi, từ hồ sơ bệnh nhân
    const openRecord = async (patient, p = page) => {
      await p.goto(`${WEB}/patients/${patient.id}?tab=record`);
      const s = p.getByRole('region', { name: /^Thai kỳ/ });
      await s.waitFor();
      return s;
    };
    let ep = await openRecord(ngan);
    check('hồ sơ đang mở: đủ bốn dòng, đủ bốn nút', has(await ep.innerText(), ['Tuổi thai', '39 tuần', 'Dự sinh', 'Số thai', 'Nguy cơ', 'Chưa đánh giá']) && (await ep.getByRole('button', { name: /^(Cập nhật thai kỳ|Nguy cơ|Gắn lượt khám|Kết thúc thai kỳ)$/ }).count()) === 4, await ep.innerText());
    await shot('11-ho-so-mo');
    await button('Kết thúc thai kỳ', ep).click();
    const xd = lastDialog('Kết thúc thai kỳ');
    await button('Kết thúc thai kỳ', xd).click();
    check('chưa chọn kết quả: báo', /Chọn kết quả/.test(await xd.innerText()));
    await pick(xd, 'end-outcome', 'Sinh non');
    check('tuổi thai không khớp loại sinh: nhắc', /Thai 39 tuần, thường ghi là sinh đủ tháng/.test(await xd.innerText()), await xd.innerText());
    await pick(xd, 'end-outcome', 'Sinh đủ tháng');
    await pick(xd, 'end-delivery', 'Sinh mổ');
    await xd.locator('#end-place').fill('Bệnh viện Từ Dũ');
    await xd.locator('#end-weight-0').fill('2.600');
    await xd.locator('#end-weight-1').fill('2.450');
    await button('Kết thúc thai kỳ', xd).click();
    check('chưa chọn tình trạng bé: báo', /Chọn tình trạng/.test(await xd.innerText()));
    await pick(xd, 'end-living-0', 'Còn sống');
    await pick(xd, 'end-living-1', 'Còn sống');
    await xd.getByText('Ghi vào Tiền sử sản phụ khoa').waitFor();
    check('xem trước: dòng tiền sử và PARA mới', /sinh đủ tháng, sinh mổ, 39 tuần, 2 con/.test(await xd.innerText()) && /PARA 1-0-0-1 thành 2-0-0-3/.test((await xd.innerText()).replace(/\s+/g, ' ')), await xd.innerText());
    await shot('12-ket-thuc-sinh');
    await failOnce(/\/care-episodes\/[^/]+\/close$/, 503, {}, () => button('Kết thúc thai kỳ', xd).click());
    check('kết thúc lỗi 503: giữ dữ liệu', (await xd.locator('#end-weight-1').inputValue()) === '2.450' && !RAW.test(await xd.innerText()));
    await button('Kết thúc thai kỳ', xd).click();
    const bd = lastDialog('Tạo hồ sơ cho bé');
    await bd.waitFor();
    check('hộp bé: điền sẵn mẹ, quan hệ, điện thoại, tiền sử sinh', (await bd.locator('#infant-guardian').inputValue()) === ngan.fullName && (await bd.locator('#infant-relation').inputValue()) === 'Mẹ ruột' && (await bd.locator('#infant-phone').inputValue()) === ngan.phone && (await bd.locator('#infant-weeks').inputValue()) === '39' && (await bd.locator('#infant-weight').inputValue()) === '2.600' && /Thai A/.test(await bd.innerText()));
    await button('Tạo hồ sơ', bd).click();
    check('thiếu tên, giới tính: báo', /Nhập tên bé/.test(await bd.innerText()) && /Chọn giới tính/.test(await bd.innerText()));
    await bd.locator('#infant-name').fill(`KIEMTK Bé An ${stamp}`);
    await pick(bd, 'infant-gender', 'Nữ');
    await shot('13-ho-so-be');
    await bd.locator('#infant-name').press('Enter');
    await bd.getByText(/Thai B/).waitFor();
    check('lưu xong chuyển sang bé thứ hai, ô tên trống', (await bd.locator('#infant-name').inputValue()) === '');
    await button('Để sau', bd).click();
    await ep.getByText('Đã đóng', { exact: true }).waitFor();
    check('hồ sơ đã sinh: kết quả, con, nút từng bé', has(await ep.innerText(), ['Sinh đủ tháng, 39 tuần', 'Sinh mổ', 'KIEMTK Bé An']) && (await button('Xem hồ sơ Thai A', ep).count()) === 1 && (await button('Tạo hồ sơ Thai B', ep).count()) === 1, await ep.innerText());
    await shot('14-da-sinh');

    // (9) Mở lại: nói trước phần sẽ gỡ
    await button('Mở lại', ep).click();
    const md = lastDialog('Mở lại hồ sơ thai kỳ');
    await md.getByText('PARA về 1-0-0-1.').waitFor();
    check('mở lại: báo gỡ lần mang thai, hồ sơ bé giữ nguyên', /sẽ được gỡ khỏi Tiền sử sản phụ khoa/.test(await md.innerText()) && /Hồ sơ bé giữ nguyên/.test(await md.innerText()), await md.innerText());
    await md.locator('#episode-reopen-reason').fill('Nhập nhầm kết quả');
    await shot('15-mo-lai');
    await button('Mở lại', md).click();
    await ep.getByText('Đang mở', { exact: true }).waitFor();
    const after = await mine('GET', `/patients/${ngan.id}/obgyn-history`);
    check('mở lại xong: PARA về số cũ', after.item.para.term === 1 && after.item.para.living === 1 && after.item.pregnancies.length === 0, JSON.stringify(after.item.para));

    // (10) Phá thai và chuyển tuyến
    ep = await openRecord(vy);
    await button('Kết thúc thai kỳ', ep).click();
    await pick(xd, 'end-outcome', 'Chuyển tuyến');
    check('chuyển tuyến: nơi chuyển đến, không ghi tiền sử', (await xd.locator('#end-transfer').count()) === 1 && /không ghi vào tiền sử/.test(await xd.innerText()) && !/Ghi vào Tiền sử/.test(await xd.innerText()));
    await shot('16-chuyen-tuyen');
    await pick(xd, 'end-outcome', 'Phá thai');
    await pick(xd, 'end-method', 'Bằng thuốc');
    check('phá thai: khoá Hạn chế xem, xem trước PARA', (await xd.locator('#end-restricted').isDisabled()) && /phá thai bằng thuốc, 7 tuần/.test(await xd.innerText()) && /0-0-1-0/.test(await xd.innerText()), await xd.innerText());
    await shot('17-pha-thai');
    await button('Kết thúc thai kỳ', xd).click();
    await xd.waitFor({ state: 'detached' });

    // (11) Bác sĩ khác: bị che, mở khẩn
    const op = await open(other.username);
    const oep = await openRecord(vy, op);
    await oep.getByText('Có thông tin hạn chế').waitFor();
    check('bác sĩ khác: chỉ thấy Đã kết thúc, không có Mở lại', /Đã kết thúc/.test(await oep.innerText()) && !/Phá thai|Bằng thuốc/.test(await op.locator('body').innerText()) && (await button('Mở lại', oep).count()) === 0);
    await shot('18-bi-che', op);
    await button('Xem', oep).click();
    const bg = op.getByRole('dialog', { name: 'Xem thông tin hạn chế' });
    await bg.locator('#restricted-reason').fill('Cấp cứu, cần biết tiền sử');
    await bg.locator('#restricted-password').fill(PASS);
    await bg.locator('#restricted-password').press('Enter');
    await oep.getByText(/Phá thai, 7 tuần/).waitFor();
    check('mở khẩn: thấy kết quả và nút Mở lại', (await button('Mở lại', oep).count()) === 1);

    // (12) Điều dưỡng, lễ tân
    for (const [who, user] of [['điều dưỡng', nurse], ['lễ tân', desk]]) {
      const p = await open(user.username);
      await p.goto(`${WEB}/patients/${mai.id}`);
      await p.getByText('Thai 16 tuần 5 ngày').waitFor();
      const seen = await p.locator('main').first().innerText();
      check(`${who}: thấy tuổi thai và Nguy cơ cao, không thấy ngày dự sinh, cách tính`, /Nguy cơ cao/.test(seen) && !seen.includes(due(117)) && !/Theo siêu âm/.test(seen));
      await shot(`19-${who === 'lễ tân' ? 'le-tan' : 'dieu-duong'}`, p);
      const id = (await mine('GET', `/patients/${mai.id}/care-episodes`)).items[0].id;
      const codes = [];
      for (const [m, u] of [['GET', ''], ['POST', `/${id}/pregnancy`], ['POST', `/${id}/risk`], ['POST', `/${id}/close`]]) codes.push((await raw(m, `/patients/${mai.id}/care-episodes${u}`, m === 'POST' ? {} : undefined, user.token)).status);
      check(`${who}: máy chủ chặn đọc và ghi hồ sơ`, codes.every((c) => c === 403), codes.join());
      if (who === 'điều dưỡng') {
        const nurseInfo = await raw('GET', `/encounters/${current}/prescription-print-info`, undefined, user.token).then((r) => r.json()).catch(() => null);
        check('điều dưỡng in đơn: không nhận ngày dự sinh', !JSON.stringify(nurseInfo).includes(ago(117 - 280)));
      }
    }

    // (13) Quá ngày dự sinh ở màn khám, tải lỗi
    const lanEpisode = await openRecord(lan);
    check('quá 42 tuần: hồ sơ ghi "Quá 42 tuần"', /Quá 42 tuần/.test(await lanEpisode.innerText()));
    await page.route(/\/care-episodes$/, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await page.goto(`${WEB}/encounters/${current}`);
    await bar.getByText('Không tải được hồ sơ thai kỳ.').waitFor({ timeout: 25000 });
    await closeFailure();
    check('tải lỗi: báo tại chỗ, màn khám vẫn dùng được', !RAW.test(await bar.innerText()));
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
