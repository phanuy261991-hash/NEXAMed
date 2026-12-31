/* global require, process, console, document, window, fetch, crypto, getComputedStyle */
// KIỂM Sổ khám thai và giấy in trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #362, mockup S3): khai chỉ số, che HIV và phá thai, 29 cột, in A3, Excel, ba giấy đưa mẹ,
// quyền từng vai trò, nhiều cỡ màn hình. Công ty THỬ: đổi loại phòng khám của chi nhánh mặc định rồi trả lại khi xong.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/antenatal-register-check.cjs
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
const RAW = /ANTENATAL_|PLUS_\d|LOWER_LIMBS|CEPHALIC|VERSION_|CONCURRENT|INTERNAL|_ERROR|Exception|undefined|\bnull\b|NaN/;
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
      const username = `kiemkt.${role.slice(0, 4)}${tag}.${stamp}`;
      const user = await api('POST', '/users', { username, password: PASS, fullName: `KIEMKT ${role}`, displayName: `BS. KIEMKT ${role}`, roleIds: [roles.find((r) => r.name === role).id] });
      tempUsers.push(user.id);
      return { username, id: user.id, token: await signIn(username, PASS) };
    };
    const doctor = await temp('doctor', 'a');
    const [other, nurse, desk] = [await temp('doctor', 'b'), await temp('nurse'), await temp('receptionist')];
    const first = async (c) => (await api('GET', `/reference-catalog/${c}`)).items[0];
    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const newPatient = (name, dob, gender) =>
      api('POST', '/patients', { fullName: `KIEMKT ${name} ${stamp}`, dob, gender, phone: phone(), nationalId: '079' + String(Math.floor(100000000 + Math.random() * 899999999)), ethnicity: '1', nationality: 'VNM', address: { street: '12', neighborhood: 'Nguyễn Huệ', province: '29' } });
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
    const complete = async (id) => {
      await mine('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'Z34.8', type: 'PRIMARY' }] });
      await mine('POST', `/encounters/${id}/complete`, { version: (await mine('GET', `/encounters/${id}/consultation`)).encounter.version });
    };
    const vitals = (id, body) => api('POST', `/reception/encounters/${id}/vital-signs`, body, nurse.token);
    const exam = { edema: 'NONE', anemia: 'NONE', urineProtein: null, hemoglobinGPerL: 112, pelvis: 'NORMAL', fundalHeightMm: 320, abdominalGirthMm: 980, conclusion: 'Theo dõi tiền sản giật', birthPrognosis: 'RISK', counseling: [], counselingNote: '', nextVisitNote: 'Khám thai, công thức máu' };
    const fetus = (name, heartRate) => ({ name, heartRate, presentation: 'CEPHALIC', movement: null });
    // Xét nghiệm có chỉ số HIV và viêm gan B; Vân đã làm, kết quả đã duyệt.
    const indicator = (name, antenatalUse) => api('POST', '/lab-indicators', { name: `KIEMKT ${name} ${stamp}`, valueType: 'TEXT', ...(antenatalUse ? { antenatalUse } : {}) });
    const [hiv, hbsag] = [await indicator('HIV'), await indicator('HBsAg', 'HBSAG')];
    const madeService = await api('POST', '/technical-services', { name: `KIEMKT Bộ xét nghiệm thai ${stamp}`, serviceKind: 'LAB', specimenTypeCode: 'MB00002', isPerformedInHouse: true, prices: [{ priceTypeCode: 'THUONG', unitCode: 'LUOT', amount: 200000, effectiveFrom: '2026-01-01' }], indicators: [{ indicatorId: hiv.id }, { indicatorId: hbsag.id }] });
    const labService = madeService.service ?? madeService;
    const van = await newPatient('Vân', born(31), 'female');
    await openEpisode(van, 200, 240);
    const record = { year: 2020, gestationalWeeks: null, deliveryMethod: null, abortionMethod: null, infantCount: null, infantWeightGram: null, livingCount: null, note: null, restricted: false };
    const visitVan = await visit(van, true);
    await history(van, { pregnancies: [{ ...record, year: 2022, outcome: 'TERM', deliveryMethod: 'CESAREAN', infantCount: 1, livingCount: 1 }, { ...record, outcome: 'ABORTION', restricted: true }], sawRestricted: true });
    await vitals(visitVan, { weightGram: 64_800, heightMm: 1560, bpSystolic: 144, bpDiastolic: 92, urineProtein: 'PLUS_1', prePregnancyWeightGram: 54_000 });
    await mine('PUT', `/encounters/${visitVan}/antenatal-exam`, { ...exam, fetuses: [fetus(null, 142)] });
    const { order } = await mine('PUT', `/encounters/${visitVan}/clinical-orders`, { items: [{ performance: 'IN_HOUSE', technicalServiceId: labService.id, quantity: 1 }], packages: [] });
    for (const inv of order.invoices.filter((x) => x.invoiceType === 'PARACLINICAL')) {
      const bill = await api('GET', `/billing/invoices/${visitVan}?invoiceId=${inv.invoiceId}`);
      await api('POST', `/billing/invoices/${visitVan}/pay`, { invoiceId: inv.invoiceId, method: 'CASH', version: (bill.invoice ?? bill).version });
    }
    const { state } = await api('POST', `/paraclinical/lab/orders/${order.id}/specimen-collection/open`);
    await api('POST', '/paraclinical/lab/specimen-tubes/collect', { tubes: state.tubes.map((t) => ({ tubeId: t.id, via: 'MANUAL' })) });
    const itemId = order.items[0].id;
    const form = (await api('GET', `/paraclinical/lab/items/${itemId}/result`)).form;
    const result = { sections: [{ itemId, values: [{ indicatorId: hiv.id, valueText: 'Dương tính' }, { indicatorId: hbsag.id, valueText: 'Âm tính' }] }], approverId: form.approvers.find((a) => a.id === doctor.id)?.id ?? form.approvers[0].id, submit: true };
    await api('PUT', `/paraclinical/lab/items/${itemId}/result`, result);
    await mine('POST', `/paraclinical/lab/items/${itemId}/result/approve`, result);
    await complete(visitVan);
    // Ngân: song thai, chưa xét nghiệm, chưa ghi tiền sử.
    const ngan = await newPatient('Ngân', born(28), 'female');
    await openEpisode(ngan, 100, 200, 2);
    const visitNgan = await visit(ngan, true);
    await vitals(visitNgan, { weightGram: 61_200, heightMm: 1600, bpSystolic: 116, bpDiastolic: 72 });
    await mine('PUT', `/encounters/${visitNgan}/antenatal-exam`, { ...exam, birthPrognosis: null, conclusion: '', fetuses: [fetus('Thai A', 146), fetus('Thai B', 152)] });
    await complete(visitNgan);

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
    const { PDFDocument } = require(path.join(__dirname, '..', '..', 'node_modules', '.pnpm', 'pdf-lib@1.17.1', 'node_modules', 'pdf-lib'));
    /** Bấm in rồi chụp đúng tờ máy in nhận được: số trang và khổ giấy (mm). */
    const printed = async (p, name, click) => {
      await p.evaluate(() => {
        window.__printed = 0;
        window.print = () => (window.__printed += 1);
      });
      await click();
      await p.waitForFunction(() => window.__printed > 0);
      const text = await p.locator('.print-area').last().textContent(); // Tờ in được gỡ ngay sau khi in.
      const bytes = await p.pdf({ preferCSSPageSize: true, printBackground: true });
      fs.writeFileSync(path.join(OUT, `${name}.pdf`), bytes);
      const pages = (await PDFDocument.load(bytes)).getPages();
      const mm = (v) => Math.round((v * 25.4) / 72);
      return { pages: pages.length, size: `${mm(pages[0].getWidth())}x${mm(pages[0].getHeight())}`, text };
    };

    // (1) Danh mục Chỉ số xét nghiệm: khai "Dùng cho sổ khám thai" rồi áp ngay cho kết quả cũ
    const ap = await open(USER);
    const listUrl = `/paraclinical/lab/patients/${van.id}/items/${itemId}/result`;
    const seen = async (token) => JSON.stringify(await api('GET', listUrl, undefined, token));
    check('chưa khai HIV: kết quả chưa che', /Dương tính/.test(await seen(other.token)));
    await ap.goto(`${WEB}/admin/catalog-paraclinical`);
    await ap.getByRole('button', { name: 'Chỉ số xét nghiệm', exact: true }).click();
    await ap.getByLabel('Tìm chỉ số').fill(`KIEMKT HIV ${stamp}`);
    await ap.locator('button[aria-pressed]', { hasText: `KIEMKT HIV ${stamp}` }).click();
    await ap.locator('#li-antenatal').click();
    await ap.getByRole('option', { name: 'HIV', exact: true }).click();
    await shot('20-chi-so', ap);
    await Promise.all([ap.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes('/lab-indicators/')), ap.locator('#li-antenatal').locator('xpath=ancestor::form').locator('button[type=submit]').click()]);
    check('khai HIV ở danh mục: che ngay với người khác, bác sĩ khám vẫn thấy', !/Dương tính/.test(await seen(other.token)) && /Dương tính/.test(await seen(doctor.token)));
    await ap.goto(`${WEB}/patients/${van.id}?tab=paraclinical`);
    await ap.waitForTimeout(1500);
    await shot('21-ho-so-quan-tri', ap);

    // (2) Sổ khám thai: người không có quyền thông tin hạn chế
    const np = await open(nurse.username);
    await np.waitForLoadState('networkidle');
    await np.goto(`${WEB}/antenatal-register`);
    const row = (p, who) => p.locator('tbody tr', { hasText: who.fullName });
    await row(np, van).waitFor({ timeout: 20000 }).catch(async (e) => {
      await shot('loi-so', np);
      throw e;
    });
    check('sổ: đủ 29 cột và hàng số cột', (await np.locator('thead tr').first().locator('th').count()) === 29 && (await np.locator('thead tr').nth(1).innerText()).replace(/\s+/g, ' ').trim().endsWith('28 29'));
    let seenRow = await row(np, van).innerText();
    check('điều dưỡng: HIV và phá thai bị che, viêm gan B thấy', has(seenRow, ['Hạn chế', 'Có thông tin hạn chế, sinh mổ 2022', 'Âm tính', '144/92', '64,8', '34 tuần 2 ngày', 'Đẻ có nguy cơ']) && !/Dương tính|PARA/.test(seenRow), seenRow);
    seenRow = await row(np, ngan).innerText();
    check('song thai: ghi từng thai, chưa xét nghiệm thì để trống', has(seenRow, ['A 146, B 152', 'A đầu, B đầu', 'Hai thai']) && !seenRow.includes('Hạn chế'), seenRow);
    check('sổ không lộ mã', !RAW.test(await text(np)), (RAW.exec(await text(np)) ?? [''])[0]);
    for (const [w, h] of [[1280, 720], [1440, 900], [2560, 1440]]) {
      await np.setViewportSize({ width: w, height: h });
      await np.waitForTimeout(250);
      check(`sổ vừa màn ${w}, chỉ bảng cuộn ngang`, await np.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await shot(`22-so-${w}`, np);
    }
    await np.setViewportSize({ width: 1440, height: 900 });
    await np.getByRole('region', { name: /Bảng sổ/ }).evaluate((e) => (e.scrollLeft = 1500));
    await shot('23-so-cuon', np);
    let sheet = await printed(np, 'so-dieu-duong', () => np.getByRole('button', { name: 'In', exact: true }).click());
    check('in sổ: A3 ngang, hai phần, vẫn che', sheet.size === '420x297' && sheet.pages % 2 === 0 && has(sheet.text, ['A3/CSYT', 'SỔ KHÁM THAI (tiếp)', 'Hạn chế']) && !sheet.text.includes('Dương tính'), `${sheet.pages} ${sheet.size}`);
    const [download] = await Promise.all([np.waitForEvent('download'), np.getByRole('button', { name: 'Xuất Excel' }).click()]);
    check('xuất Excel: có tệp', /^so-kham-thai-.*\.xlsx$/.test(download.suggestedFilename()), download.suggestedFilename());
    await np.locator('#register-from').fill('');
    check('thiếu ngày: báo rõ', /Nhập đủ Từ ngày/.test(await text(np)));

    // (3) Bác sĩ khám thấy đủ; lễ tân không vào được; tải lỗi
    await page.goto(`${WEB}/antenatal-register`);
    await row(page, van).waitFor();
    check('bác sĩ khám: thấy HIV, PARA, lần có thai', has(await row(page, van).innerText(), ['Dương tính', 'PARA 1-0-1-1, sinh mổ 2022']) && !(await row(page, van).innerText()).includes('Hạn chế'), await row(page, van).innerText());
    check('menu Sản phụ khoa có Sổ khám thai', (await page.getByRole('link', { name: 'Sổ khám thai' }).count()) === 1);
    const rp = await open(desk.username);
    await rp.goto(`${WEB}/antenatal-register`);
    await rp.waitForTimeout(800);
    check('lễ tân: không có mục Sổ, không vào được', (await rp.getByRole('link', { name: 'Sổ khám thai' }).count()) === 0 && (await rp.locator('thead').count()) === 0 && (await raw('GET', `/antenatal-register?from=${ago(0)}&to=${ago(0)}`, undefined, desk.token)).status === 403);
    await page.route('**/antenatal-register?*', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL","message":"boom"}}' }));
    await page.goto(`${WEB}/antenatal-register`);
    await page.getByRole('button', { name: 'Thử lại' }).first().waitFor({ timeout: 20000 });
    check('sổ tải lỗi: báo cụ thể, không lộ mã', !/boom|INTERNAL/.test(await text()), (await text()).slice(0, 200));
    await page.unroute('**/antenatal-register?*');

    // (4) Ba giấy đưa mẹ
    await page.goto(`${WEB}/encounters/${visitVan}`);
    const block = page.locator('section', { has: page.getByRole('heading', { name: /^Khám thai/ }) }).last();
    await block.waitFor();
    for (const [name, parts] of [
      ['Phiếu khám thai', ['Lần khám thứ 1', '64,8 kg, tăng 10,8 kg', '144/92 mmHg', '142 lần/phút', 'Theo dõi tiền sản giật', 'Khám thai, công thức máu', 'Cử động thai bất thường', 'Bác sĩ khám thai']],
      ['Tóm tắt thai kỳ', ['34 tuần 2 ngày', 'PARA', '1-0-1-1', 'Các lần khám', 'theo kinh cuối']],
      ['Phiếu đếm cử động thai', ['Hai tuần từ', 'Giờ bắt đầu', 'Bé đạp ít hơn hẳn mọi ngày', vi(ago(-13))]],
    ]) {
      sheet = await printed(page, `giay-${name}`, async () => {
        await block.getByRole('button', { name: 'In', exact: true }).click();
        if (name === 'Phiếu khám thai') await shot('24-menu-in');
        await page.getByRole('menuitem', { name, exact: true }).click();
      });
      check(`${name}: 1 trang A4, đủ nội dung, không lộ mã`, sheet.pages === 1 && sheet.size === '210x297' && has(sheet.text, parts) && !RAW.test(sheet.text), `${sheet.pages} ${sheet.size} ${sheet.text}`);
    }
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
