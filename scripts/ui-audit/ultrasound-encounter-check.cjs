/* global require, process, console, document, window, fetch, crypto, getComputedStyle, innerWidth, FormData, Blob */
// KIỂM siêu âm ở màn khám, phiếu khám thai, tóm tắt thai kỳ và danh mục mẫu trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #363, mockup S4). Công ty THỬ: đổi loại phòng khám của chi nhánh mặc định rồi trả lại khi xong;
// mẫu siêu âm có ô số được gắn sang dịch vụ kiểm và để nguyên.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/ultrasound-encounter-check.cjs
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
const RAW = /FETAL_GROWTH|EARLY_PREG|NUCHAL|CEPHALIC|POSTERIOR|VERSION_|CONCURRENT|INTERNAL|_ERROR|Exception|undefined|\bnull\b|NaN|boom/;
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
      const username = `kiemsa.${role.slice(0, 4)}${tag}.${stamp}`;
      const user = await api('POST', '/users', { username, password: PASS, fullName: `KIEMSA ${role}`, displayName: `BS. KIEMSA ${role}`, roleIds: [roles.find((r) => r.name === role).id] });
      tempUsers.push(user.id);
      return { username, id: user.id, token: await signIn(username, PASS) };
    };
    const doctor = await temp('doctor', 'a');
    const [other, nurse, desk] = [await temp('doctor', 'b'), await temp('nurse'), await temp('receptionist')];
    const first = async (c) => (await api('GET', `/reference-catalog/${c}`)).items[0];
    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const newPatient = (name, dob, gender) =>
      api('POST', '/patients', { fullName: `KIEMSA ${name} ${stamp}`, dob, gender, phone: phone(), nationalId: '079' + String(Math.floor(100000000 + Math.random() * 899999999)), ethnicity: '1', nationality: 'VNM', address: { street: '12', neighborhood: 'Nguyễn Huệ', province: '29' } });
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
    const service = async (name) => {
      const created = await api('POST', '/technical-services', { name: `KIEMSA ${name} ${stamp}`, serviceKind: 'IMAGING', resultType: 'NARRATIVE', isPerformedInHouse: true, prices: [{ priceTypeCode: 'THUONG', unitCode: 'LUOT', amount: 200000, effectiveFrom: '2026-01-01' }] });
      return created.service ?? created;
    };
    const oldTemplates = (await api('GET', '/result-templates?includeInactive=true')).items.filter((t) => t.measureKind);
    /** Gắn mẫu có ô số cho một dịch vụ mới, làm mẫu mặc định. */
    const bound = async (kind, name) => {
      const s = await service(name);
      const t = oldTemplates.find((x) => x.measureKind === kind);
      await api('PATCH', `/result-templates/${t.id}`, { version: t.version, name: t.name, technicalServiceId: s.id, isDefault: true });
      return s;
    };
    /** Chỉ định rồi thu tiền; chưa thu thì không gọi vào phòng được. */
    const order = async (encounterId, ...services) => {
      const { order: placed } = await mine('PUT', `/encounters/${encounterId}/clinical-orders`, { items: services.map((s) => ({ performance: 'IN_HOUSE', technicalServiceId: s.id, quantity: 1 })), packages: [] });
      for (const inv of placed.invoices.filter((x) => x.invoiceType === 'PARACLINICAL')) {
        const bill = await api('GET', `/billing/invoices/${encounterId}?invoiceId=${inv.invoiceId}`);
        await api('POST', `/billing/invoices/${encounterId}/pay`, { invoiceId: inv.invoiceId, method: 'CASH', version: (bill.invoice ?? bill).version });
      }
      return services.map((s) => placed.items.find((i) => i.technicalServiceId === s.id).id);
    };
    const start = (...itemIds) => api('POST', '/paraclinical/imaging/start', { itemIds });
    const fetus = { name: null, crl: null, nt: null, bpd: null, hc: null, ac: null, fl: null, efwGram: null, heartRate: null, presentation: null, nasalBone: null, survey: [] };
    const scanBody = (kind, fetuses, extra = {}) => ({
      kind, gestationalDays: null, dueDate: null, fetuses, sac: null, sacLocation: null, adnexa: null, placenta: null, amniotic: null, afiCm: null, cervix: null, uterusLength: null, uterusWidth: null, uterusDepth: null, uterusPosition: null,
      endometrium: null, rightOvary: null, leftOvary: null, masses: [], freeFluid: null, cycleStartOn: null, endometriumPattern: null, rightFollicles: [], leftFollicles: [], ...extra,
    });
    /** Nhập và duyệt một lần siêu âm qua API. */
    const done = async (itemId, daysAgo, measurements) => {
      await start(itemId);
      const body = { resultedAt: new Date(Date.now() - daysAgo * 864e5).toISOString(), sections: [{ itemId, values: [], descriptionText: null, conclusionText: 'Một thai sống.', measurements }] };
      await mine('PUT', `/paraclinical/imaging/items/${itemId}/result`, body);
      await mine('POST', `/paraclinical/imaging/items/${itemId}/result/approve`, body);
    };
    // Mai: thai 28 tuần, một lần siêu âm trước, lượt này có một dịch vụ chờ. Dịch vụ thứ hai chưa thu tiền.
    const growthS = await bound('FETAL_GROWTH', 'thai');
    const unpaidS = await bound('MORPHOLOGY', 'hình thái');
    const mai = await newPatient('Mai', born(28), 'female');
    const maiEpisode = await openEpisode(mai, 150, 196);
    await done((await order(await visit(mai, true), growthS))[0], 28, scanBody('FETAL_GROWTH', [{ ...fetus, bpd: 60, hc: 222, ac: 195, fl: 43, heartRate: 150 }]));
    const current = await visit(mai, true);
    const [scanItem] = await order(current, growthS);
    const lan = await newPatient('Lan', born(27), 'female');
    await openEpisode(lan, 60, 150);
    const lanVisit = await visit(lan, true);
    await mine('PUT', `/encounters/${lanVisit}/clinical-orders`, { items: [{ performance: 'IN_HOUSE', technicalServiceId: unpaidS.id, quantity: 1 }], packages: [] });
    const tech = await temp('imaging_technician');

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
    /** Bấm in rồi chụp đúng tờ máy in nhận được. */
    const printed = async (p, name, click) => {
      await p.evaluate(() => {
        window.__printed = 0;
        window.print = () => (window.__printed += 1);
      });
      await click();
      await p.waitForFunction(() => window.__printed > 0);
      const all = await p.locator('.print-area').allTextContents();
      const bytes = await p.pdf({ preferCSSPageSize: true, printBackground: true });
      fs.writeFileSync(path.join(OUT, `${name}.pdf`), bytes);
      return { pages: (await PDFDocument.load(bytes)).getPageCount(), text: all.join('\n') };
    };
    const failApi = (p, url, method) => p.route(url, (r) => (r.request().method() === method ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL","message":"boom"}}' }) : r.fallback()));
    const resultUrl = (id) => `${WEB}/paraclinical/imaging/items/${id}`;
    const sizes = [[1280, 720], [1440, 900], [1920, 1080], [2560, 1440]];
    const noOverflow = (p = page) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const block = (p = page) => p.locator('section', { has: p.getByRole('heading', { name: 'Siêu âm thai', exact: true }) }).last();
    const exam = page.locator('section', { has: page.getByRole('heading', { name: /^Khám thai/ }) }).last();
    const dialog = page.getByRole('dialog', { name: 'Khám thai', exact: true });

    // (1) Khối Siêu âm thai ở màn khám, bác sĩ khám cũng là người siêu âm
    await page.goto(`${WEB}/encounters/${current}`);
    await block().waitFor();
    check('màn khám: lần chờ và lần đã làm', has(await block().innerText(), ['Chưa gọi vào phòng', 'Chờ kết quả', 'Mở phiếu siêu âm', 'Đã làm', '24 tuần. Cân nặng ước tính', 'Biểu đồ tăng trưởng']), await block().innerText());
    await block().scrollIntoViewIfNeeded();
    await shot('1-man-kham');
    await button('Ghi phiếu khám', exam).click();
    await dialog.waitFor();
    check('chưa duyệt siêu âm: phiếu khám không lấy số', !/Lấy từ siêu âm/.test(await dialog.innerText()) && (await dialog.locator('#an-heart-0').inputValue()) === '');
    await button('Huỷ', dialog).click();
    const [tab] = await Promise.all([page.context().waitForEvent('page'), button('Mở phiếu siêu âm', block()).click()]);
    await tab.waitForLoadState();
    await tab.locator(`#us-${scanItem}-bpd-0`).waitFor({ timeout: 20000 });
    check('bấm nhập: gọi vào phòng rồi mở thẳng màn nhập ở thẻ mới', tab.url().endsWith(`/paraclinical/imaging/items/${scanItem}`), tab.url());
    for (const [f, v] of [['bpd', '71'], ['hc', '262'], ['ac', '210'], ['fl', '53'], ['heartRate', '142']]) await tab.locator(`#us-${scanItem}-${f}-0`).fill(v);
    await tab.locator(`#us-${scanItem}-presentation-0`).click();
    await tab.getByRole('option', { name: 'Đầu', exact: true }).click();
    await tab.locator(`#us-${scanItem}-placenta`).click();
    await tab.getByRole('option', { name: 'Mặt sau', exact: true }).click();
    await tab.locator(`#us-${scanItem}-amniotic`).click();
    await tab.getByRole('option', { name: 'Bình thường', exact: true }).click();
    await tab.locator(`#us-${scanItem}-afiCm`).fill('11,2');
    await tab.getByRole('button', { name: /^Duyệt/ }).click();
    await tab.getByText('Kết quả đã được duyệt').waitFor();
    await tab.close();
    await page.bringToFront();
    await page.reload();
    await block().getByText('Đã làm').nth(1).waitFor();
    await button('Ghi phiếu khám', exam).click();
    await dialog.getByText(/Lấy từ siêu âm/).waitFor();
    check('phiếu khám thai: điền sẵn tim thai, ngôi thai; số đo và ghi chú', (await dialog.locator('#an-heart-0').inputValue()) === '142' && has(await dialog.innerText(), ['sửa được', 'Cân nặng ước tính', '210 mm', 'bách phân vị', 'Bình thường, AFI 11,2 cm', 'Có số đo ngoài khoảng 10 đến 90. Xem lại mức nguy cơ.']), await dialog.innerText());
    check('phiếu khám không lộ mã', !RAW.test(await dialog.innerText()), (RAW.exec(await dialog.innerText()) ?? [''])[0]);
    await shot('2-phieu-kham');
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(200);
      check(`phiếu khám vừa màn ${w}`, await fits(dialog.locator('form')));
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await dialog.locator('#an-heart-0').fill('150');
    await dialog.locator('#an-conclusion').fill('Thai nhỏ hơn tuổi thai');
    await button('Lưu', dialog).click();
    await dialog.waitFor({ state: 'detached' });
    await button('Sửa phiếu khám', exam).click();
    await dialog.waitFor();
    await page.waitForTimeout(500);
    check('mở lại: giữ số bác sĩ đã sửa', (await dialog.locator('#an-heart-0').inputValue()) === '150');
    await button('Huỷ', dialog).click();
    await button('Xem', block()).first().click();
    const view = page.getByRole('dialog').last();
    await view.waitFor();
    await page.waitForTimeout(800);
    await shot('3-xem-ket-qua');
    check('xem kết quả: có số đo, không lộ mã', /210/.test(await view.innerText()) && !RAW.test(await view.innerText()), await view.innerText());
    await page.keyboard.press('Escape');
    if (await view.count()) await view.getByRole('button', { name: 'Đóng' }).last().click().catch(() => {});
    await button('Biểu đồ tăng trưởng', block()).click();
    const chart = page.getByRole('dialog', { name: /Biểu đồ/ });
    await chart.locator('svg[role=img]').nth(4).waitFor();
    check('biểu đồ mở từ màn khám: 2 lần', (await chart.locator('tbody tr').count()) === 2);
    await button('Đóng', chart).last().click();

    // (2) Chưa thu tiền
    await page.goto(`${WEB}/encounters/${lanVisit}`);
    await button('Mở phiếu siêu âm', block()).click();
    await block().getByRole('alert').waitFor();
    check('chưa thu tiền: báo tại dòng, không mở thẻ mới', /chưa thu tiền/.test(await block().innerText()) && page.context().pages().length === 1, await block().innerText());
    await shot('4-chua-thu-tien');

    // (3) Tóm tắt thai kỳ
    const { data } = await (await raw('GET', `/paraclinical/imaging/patients/${mai.id}/care-episodes/${maiEpisode.id}/ultrasounds`, undefined, doctor.token)).json();
    check('danh sách siêu âm của thai kỳ: 2 lần', data.items.length === 2);
    await page.goto(`${WEB}/encounters/${current}`);
    await exam.waitFor();
    await page.waitForTimeout(800);
    const summary = async () => {
      for (const name of [/Tóm tắt thai kỳ/, /^In/]) {
        const b = page.getByRole('button', { name }).first();
        if (await b.count()) {
          await b.click();
          await page.waitForTimeout(400);
          const item = page.getByRole('menuitem', { name: /Tóm tắt/ }).or(page.getByRole('button', { name: /Tóm tắt thai kỳ/ })).first();
          if (await item.count()) await item.click().catch(() => {});
          return;
        }
      }
    };
    const paper = await printed(page, '5-tom-tat', summary);
    check('tóm tắt thai kỳ: bảng Các lần siêu âm trước Các lần khám', paper.text.indexOf('Các lần siêu âm') > 0 && paper.text.indexOf('Các lần siêu âm') < paper.text.indexOf('Các lần khám') && has(paper.text, ['Lưỡng đỉnh', '210 mm', '24 tuần']), paper.text.slice(0, 1200));

    // (4) Tải lỗi ở màn khám
    await failApi(page, '**/ultrasounds', 'GET');
    await page.goto(`${WEB}/encounters/${current}`);
    await page.getByText('Không tải được các lần siêu âm thai.').waitFor({ timeout: 25000 });
    await closeFailure();
    check('siêu âm tải lỗi: báo tại chỗ, phần còn lại vẫn dùng được', (await exam.count()) === 1 && !RAW.test(await text()));
    await page.unroute('**/ultrasounds');

    // (5) Danh mục Mẫu kết quả
    const ap = await open(USER);
    await ap.waitForLoadState('networkidle');
    await ap.route('**/result-templates?*', async (r) => {
      if (r.request().method() !== 'GET') return r.fallback();
      const res = await r.fetch();
      const json = await res.json();
      json.data.items = json.data.items.map((t) => (t.measureKind === 'FOLLICLE' ? { ...t, technicalServiceId: null, technicalServiceName: null, isDefault: false } : t));
      return r.fulfill({ response: res, json });
    });
    const catalog = async (p) => {
      await p.goto(`${WEB}/admin/catalog-paraclinical`);
      await p.getByRole('button', { name: 'Mẫu kết quả', exact: true }).click();
      await p.locator('tbody tr').first().waitFor();
    };
    await catalog(ap);
    check('danh mục: đủ cột, mẫu chưa gắn có nút Chọn dịch vụ', has(await text(ap), ['Tên mẫu', 'Bộ ô số', 'Dịch vụ dùng mẫu', 'Trạng thái', 'Tăng trưởng thai', 'Đang dùng', 'Chưa gắn', 'Chưa dùng', 'Chọn dịch vụ']), await text(ap));
    for (const [w, h] of sizes) {
      await ap.setViewportSize({ width: w, height: h });
      await ap.waitForTimeout(250);
      check(`danh mục không tràn ngang ở ${w}`, await noOverflow(ap));
      await shot(`6-danh-muc-${w}`, ap);
    }
    await ap.setViewportSize({ width: 1440, height: 900 });
    await ap.getByLabel('Tìm mẫu').fill('tang truong');
    await ap.waitForTimeout(200);
    check('tìm không dấu', (await ap.locator('tbody tr').count()) >= 1 && (await ap.locator('tbody tr').allInnerTexts()).every((t) => /Tăng trưởng/i.test(t)));
    await ap.getByRole('button', { name: /^Sửa mẫu/ }).first().click();
    const td = ap.getByRole('dialog', { name: 'Sửa mẫu' });
    await td.locator('#rt-concl').waitFor();
    await ap.waitForTimeout(500);
    await shot('7-sua-mau', ap);
    const conclusion = await td.locator('#rt-concl').inputValue();
    await td.locator('#rt-concl').press('Control+End');
    await td.getByRole('button', { name: 'Tim thai', exact: true }).click();
    check('chèn ô tự điền vào đúng ô chữ', (await td.locator('#rt-concl').inputValue()) === `${conclusion}[tim thai]`, await td.locator('#rt-concl').inputValue());
    await td.locator('#rt-concl').fill('Thai là bé gái');
    await td.locator('button[type=submit]').click();
    await ap.waitForTimeout(400);
    check('mẫu có chữ giới tính: không lưu, chỉ đúng chữ', (await td.count()) === 1 && /giới tính/.test(await td.innerText()), await td.innerText());
    await shot('8-mau-gioi-tinh', ap);
    await td.locator('#rt-concl').fill(conclusion);
    await td.locator('#rt-name').fill('');
    await td.locator('#rt-name').press('Enter');
    check('thiếu tên: báo tại ô', /Nhập tên mẫu/.test(await td.innerText()));
    await td.locator('#rt-name').fill('Tăng trưởng thai, từ 22 tuần');
    await failApi(ap, /\/result-templates\/[0-9a-f-]+$/, 'PATCH');
    await td.locator('button[type=submit]').click();
    await ap.waitForTimeout(700);
    const failure = ap.locator('[aria-labelledby="system-failure-title"]');
    if (await failure.count()) await button('Đóng', failure).last().click();
    check('lưu lỗi: hộp còn mở, giữ dữ liệu, không lộ mã', (await td.locator('#rt-concl').inputValue()) === conclusion && !RAW.test(await td.innerText()));
    await ap.unroute(/\/result-templates\/[0-9a-f-]+$/);
    await td.locator('#rt-name').press('Enter');
    await td.waitFor({ state: 'detached' });
    await ap.getByRole('button', { name: 'Thêm mẫu' }).click();
    await shot('9-them-mau', ap);
    await catalog(page);
    check('bác sĩ: mẫu có ô số chỉ xem, vẫn thêm được mẫu chữ', (await page.getByRole('button', { name: /^Xem mẫu Tăng trưởng/ }).count()) >= 1 && (await button('Thêm mẫu').count()) === 1, await text());
    await page.getByRole('button', { name: /^Xem mẫu Tăng trưởng/ }).first().click();
    await page.waitForTimeout(500);
    await shot('10-bac-si-xem-mau');
    check('bác sĩ xem mẫu: không có nút Lưu', (await page.getByRole('dialog', { name: 'Mẫu kết quả' }).locator('button[type=submit]').count()) === 0);

    // (6) Quyền từng vai trò, gọi thẳng máy chủ
    const listUrl = `/paraclinical/imaging/patients/${mai.id}/care-episodes/${maiEpisode.id}/ultrasounds`;
    const growthTemplate = oldTemplates.find((t) => t.measureKind === 'FETAL_GROWTH');
    const codes = {};
    for (const [name, user] of Object.entries({ nurse, tech, desk })) {
      const item = `/paraclinical/imaging/items/${scanItem}/result`;
      codes[name] = [(await raw('GET', listUrl, undefined, user.token)).status, (await raw('POST', `${item}/approve`, { sections: [{ itemId: scanItem, values: [], descriptionText: null, conclusionText: 'x', measurements: null }] }, user.token)).status, (await raw('PATCH', `/result-templates/${growthTemplate.id}`, { version: 1, name: 'x' }, user.token)).status];
    }
    const doctorEdit = (await raw('PATCH', `/result-templates/${growthTemplate.id}`, { version: 99999, name: 'x' }, doctor.token)).status;
    console.log('quyền', JSON.stringify(codes), doctorEdit);
    check('điều dưỡng, kỹ thuật viên xem được, không duyệt, không sửa mẫu', [codes.nurse, codes.tech].every((c) => c.join() === '200,403,403'), JSON.stringify(codes));
    check('lễ tân không xem được số đo; không duyệt, không sửa mẫu', codes.desk.join() === '403,403,403', codes.desk.join());
    check('bác sĩ không sửa được mẫu có ô số', doctorEdit === 403, String(doctorEdit));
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
