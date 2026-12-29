/* global require, process, console, document, window, fetch, crypto, getComputedStyle, innerWidth, FormData, Blob */
// KIỂM nhập kết quả siêu âm sản phụ khoa trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #363, mockup S4). Công ty THỬ: đổi loại phòng khám của chi nhánh mặc định rồi trả lại khi xong;
// mẫu siêu âm có ô số được gắn sang dịch vụ kiểm và để nguyên.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/ultrasound-check.cjs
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
    // Mai: thai 28 tuần, đã siêu âm hai lần. Dung: thai sớm, siêu âm lệch ngày dự sinh. Hương: 22 tuần, hình thái. Ngân: song thai. Thơ: phụ khoa.
    const [growthS, earlyS, nuchalS, morphS, gynS, folS] = [await bound('FETAL_GROWTH', 'thai'), await bound('EARLY_PREGNANCY', 'thai sớm'), await bound('NUCHAL', 'da gáy'), await bound('MORPHOLOGY', 'hình thái'), await bound('GYNECOLOGY', 'phụ khoa'), await bound('FOLLICLE', 'nang noãn')];
    const mai = await newPatient('Mai', born(28), 'female');
    await openEpisode(mai, 150, 196);
    for (const [daysAgo, f] of [[56, { bpd: 48, hc: 178, ac: 152, fl: 33 }], [28, { bpd: 60, hc: 222, ac: 195, fl: 43 }]]) await done((await order(await visit(mai, true), growthS))[0], daysAgo, scanBody('FETAL_GROWTH', [{ ...fetus, ...f, heartRate: 150 }]));
    const [growthItem] = await order(await visit(mai, true), growthS);
    const dung = await newPatient('Dung', born(27), 'female');
    await openEpisode(dung, 5, 60);
    const [earlyItem, nuchalItem] = await order(await visit(dung, true), earlyS, nuchalS);
    const huong = await newPatient('Hương', born(30), 'female');
    await openEpisode(huong, 60, 154);
    const [morphItem] = await order(await visit(huong, true), morphS);
    const ngan = await newPatient('Ngân', born(29), 'female');
    await openEpisode(ngan, 100, 196, 2);
    const [twinItem] = await order(await visit(ngan, true), growthS);
    const tho = await newPatient('Thơ', born(35), 'female');
    const [gynItem, folItem] = await order(await visit(tho, true), gynS, folS);
    for (const ids of [[growthItem], [earlyItem, nuchalItem], [morphItem], [twinItem], [gynItem, folItem]]) await start(...ids);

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
    const at = (itemId, field) => page.locator(`#us-${itemId}-${field}`);
    const fill = async (itemId, values) => {
      for (const [field, value] of Object.entries(values)) await at(itemId, field).fill(value);
    };
    const go = async (itemId, wait = `#pr-concl-${itemId}`) => {
      await page.goto(resultUrl(itemId));
      await page.locator(wait).waitFor();
      await page.waitForTimeout(500);
    };
    const approve = page.locator('button[type=submit]', { hasText: /duyệt/i }).last();

    // (1) Theo dõi tăng trưởng: mẫu mặc định, số đo, bách phân vị, câu tự cập nhật
    await go(growthItem);
    check('mở phiếu trống: tự dùng mẫu mặc định, có tuổi thai và ngày dự sinh', has(await text(), ['28 tuần', 'Ngày dự sinh', 'Cân nặng ước tính']), await text());
    await fill(growthItem, { 'bpd-0': '71,5', 'hc-0': '262', 'ac-0': '210', 'fl-0': '50', 'heartRate-0': '148', afiCm: '11,2' });
    await pick(page, `us-${growthItem}-presentation-0`, 'Đầu');
    await pick(page, `us-${growthItem}-placenta`, 'Mặt sau');
    await pick(page, `us-${growthItem}-amniotic`, 'Bình thường');
    check('ngoài khoảng 10 đến 90: báo dưới bách phân vị 10', has(await text(), ['dưới bách phân vị 10']), await text());
    const concl = page.locator(`#pr-concl-${growthItem}`);
    check('câu theo mẫu tự lấy số vừa gõ, không còn ngoặc vuông', !/\[/.test(await concl.inputValue()) && /28 tuần/.test(await concl.inputValue()), await concl.inputValue());
    check('màn nhập không lộ mã', !RAW.test(await text()), (RAW.exec(await text()) ?? [''])[0]);
    await shot('1-tang-truong');
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      check(`màn nhập không tràn ngang ở ${w}`, await noOverflow());
      await shot(`1-tang-truong-${w}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await at(growthItem, 'bpd-0').press('Enter');
    check('Enter trong ô số sang ô kế, không ký', (await page.evaluate(() => document.activeElement.id)) === `us-${growthItem}-hc-0` && (await approve.isVisible()), await page.evaluate(() => document.activeElement.id));
    await at(growthItem, 'bpd-0').fill('7150');
    await approve.click();
    await page.waitForTimeout(400);
    check('gõ nhầm: báo tại ô, chưa duyệt', /Từ \d+ đến \d+ mm/.test(await text()) && (await approve.isVisible()), await text());
    await at(growthItem, 'bpd-0').fill('71,5');

    // (2) Biểu đồ
    await page.getByRole('button', { name: /biểu đồ/i }).first().click();
    const chart = page.getByRole('dialog', { name: /Biểu đồ/ });
    await chart.locator('svg[role=img]').nth(4).waitFor();
    check('biểu đồ: 5 hình, 3 lần siêu âm kể cả lần đang nhập, có nguồn WHO', (await chart.locator('svg[role=img]').count()) === 5 && (await chart.locator('tbody tr').count()) === 3 && /CC BY 4\.0/.test(await chart.innerText()), await chart.innerText());
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      check(`biểu đồ vừa màn ${w}`, await noOverflow());
      await shot(`2-bieu-do-${w}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    const chartPaper = await printed(page, '2-bieu-do', () => chart.getByRole('button', { name: /^In/ }).first().click());
    check('in biểu đồ: có tờ in và nguồn', chartPaper.pages === 1 && /Tổ chức Y tế Thế giới/.test(chartPaper.text), JSON.stringify([chartPaper.pages]));
    await button('Đóng', chart).last().click();

    // (3) Chữ giới tính, ảnh chưa xác nhận
    const before = await concl.inputValue();
    await concl.fill(`${before} Bé trai.`);
    await page.waitForTimeout(300);
    check('chữ chỉ giới tính: báo đỏ, khoá nút duyệt', /giới tính/.test(await text()) && (await approve.isDisabled()), await text());
    await shot('3-chan-chu');
    const mineRes = await mine('POST', `/paraclinical/imaging/items/${growthItem}/result/approve`, { sections: [{ itemId: growthItem, values: [], descriptionText: null, conclusionText: 'Thai là con gái', measurements: scanBody('FETAL_GROWTH', [{ ...fetus, bpd: 70 }]) }] }).catch((e) => e.message);
    check('máy chủ cũng chặn chữ giới tính', /→ 4\d\d/.test(String(mineRes)) && /giới tính/.test(String(mineRes)), String(mineRes));
    await concl.fill(before);
    const pic = await browser.newPage({ viewport: { width: 640, height: 480 } });
    const images = [];
    for (const [x, y] of [[40, 50], [60, 40], [50, 60], [45, 45]]) {
      await pic.setContent(`<body style="margin:0;height:100vh;background:radial-gradient(circle at ${x}% ${y}%,#ddd,#555 25%,#111 60%,#000)"></body>`);
      images.push({ name: `sa-${x}.png`, mimeType: 'image/png', buffer: await pic.screenshot() });
    }
    await pic.close();
    for (const image of images) {
      const count = await page.getByRole('button', { name: /^Gỡ ảnh/ }).count();
      await page.locator('input[type=file]').first().setInputFiles(image);
      await page.getByRole('button', { name: /^Gỡ ảnh/ }).nth(count).waitFor();
    }
    await approve.click();
    await page.waitForTimeout(500);
    check('có ảnh mà chưa xác nhận: không duyệt được', await page.getByRole('alert').getByText('Kiểm ảnh và tệp rồi đánh dấu').isVisible());
    await shot('4-chua-xac-nhan');
    await page.locator(`#pr-no-sex-${growthItem}`).check();
    await failApi(page, '**/result/approve', 'POST');
    await approve.click();
    await page.waitForTimeout(700);
    await closeFailure();
    check('duyệt lỗi: giữ số đang nhập, không lộ mã', (await at(growthItem, 'hc-0').inputValue()) === '262' && !RAW.test(await text()), (RAW.exec(await text()) ?? [''])[0]);
    await page.unroute('**/result/approve');
    await approve.click();
    await approve.waitFor({ state: 'detached' });
    await page.goto(resultUrl(growthItem));
    await page.locator(`#pr-concl-${growthItem}`).waitFor();
    await page.waitForTimeout(500);
    check('đã duyệt: ô số khoá, số còn nguyên', (await at(growthItem, 'bpd-0').isDisabled()) && (await at(growthItem, 'bpd-0').inputValue()) === '71,5');
    await shot('5-da-duyet');

    // (4) In kèm
    await button('In phiếu kết quả').click();
    const paperSize = lastDialog('Chọn khổ giấy để in');
    if (await paperSize.count()) await paperSize.locator('button[type=submit]').click();
    const pd = page.getByRole('dialog', { name: 'In phiếu kết quả' });
    await pd.waitFor();
    await shot('6-chon-in');
    const paper = await printed(page, '6-phieu', () => button('In', pd).click());
    check('in phiếu: số đo, bách phân vị, ảnh, biểu đồ', paper.pages === 2 && has(paper.text, ['Chu vi bụng', '210', 'Tổ chức Y tế Thế giới']), `${paper.pages} ${paper.text.slice(0, 600)}`);
    check('tờ in không lộ mã', !RAW.test(paper.text), (RAW.exec(paper.text) ?? [''])[0]);

    // (5) Thai sớm, độ mờ da gáy, cập nhật ngày dự sinh
    await go(earlyItem);
    await fill(earlyItem, { 'crl-0': '35', sac: '40', 'heartRate-0': '165' });
    await page.getByText('Tuổi thai theo CRL', { exact: true }).waitFor();
    check('thai sớm: lệch quá mức thì gợi ý', /Lệch \d+ ngày, quá mức \d+ ngày/.test(await text()), await text());
    check('kết luận tự điền tuổi thai theo CRL', /10 tuần 2 ngày/.test(await page.locator(`#pr-concl-${earlyItem}`).inputValue()), await page.locator(`#pr-concl-${earlyItem}`).inputValue());
    await shot('7-thai-som');
    await button('Cập nhật ngày dự sinh').click();
    const up = page.getByRole('dialog').last();
    await up.waitFor();
    await page.waitForTimeout(500);
    await shot('8-cap-nhat-du-sinh');
    await up.locator('#dating-reason').fill('Siêu âm thai sớm lệch 12 ngày');
    await up.locator('button[type=submit]').click();
    await up.waitFor({ state: 'detached' });
    await page.waitForTimeout(1200);
    check('cập nhật xong: hết gợi ý, phiếu chưa bị ký, giữ số đang nhập', !/quá mức/.test(await text()) && (await at(earlyItem, 'crl-0').inputValue()) === '35' && (await approve.isVisible()), await text());
    await go(nuchalItem);
    await fill(nuchalItem, { 'crl-0': '62', 'nt-0': '1,4' });
    await pick(page, `us-${nuchalItem}-nasalBone-0`, 'Thấy rõ');
    await shot('9-da-gay');

    // (6) Hình thái
    await go(morphItem);
    check('hình thái: đủ các phần khảo sát', (await page.getByRole('table', { name: 'Khảo sát hình thái' }).locator('tbody tr').count()) >= 8);
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      check(`hình thái không tràn ngang ở ${w}`, await noOverflow());
      await shot(`10-hinh-thai-${w}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // (7) Song thai
    await go(twinItem);
    for (const [i, ac] of [['0', '240'], ['1', '205']]) await fill(twinItem, { [`bpd-${i}`]: '71', [`hc-${i}`]: '262', [`ac-${i}`]: ac, [`fl-${i}`]: '53' });
    check('song thai: hai cột tên thai, chênh cân nặng', has(await text(), ['Thai A', 'Thai B']) && /[Cc]hênh/.test(await text()), await text());
    await shot('11-song-thai');
    await page.getByRole('button', { name: /biểu đồ/i }).first().click();
    await chart.locator('svg[role=img]').nth(4).waitFor();
    await shot('12-song-thai-bieu-do');
    await button('Đóng', chart).last().click();

    // (8) Phụ khoa, nang noãn: không xét giới tính, không có tuổi thai
    await go(gynItem);
    await fill(gynItem, { uterusLength: '62', uterusWidth: '45', uterusDepth: '38', endometrium: '8,5', rightOvary: '30 x 18', leftOvary: '28' });
    await page.getByRole('button', { name: /Thêm khối/ }).click();
    await at(gynItem, 'mass-loc-0').fill('Buồng trứng phải');
    await at(gynItem, 'mass-size-0').fill('28 x 24');
    await approve.click();
    await page.waitForTimeout(400);
    check('phụ khoa: thiếu loại khối, kích thước sai thì báo', has(await text(), ['Chọn loại', 'Ghi dài x rộng']), await text());
    await shot('13-phu-khoa');
    await go(folItem);
    await at(folItem, 'cycleStartOn').pressSequentially(vi(ago(12)));
    await fill(folItem, { endometrium: '9', rightFollicles: '19, 12', leftFollicles: '9,5' });
    await page.waitForTimeout(300);
    check('nang noãn: ngày của chu kỳ', /13/.test(await at(folItem, 'cycle-day').innerText()), await at(folItem, 'cycle-day').innerText());
    await shot('14-nang-noan');

    // (9) Vai trò và tải lỗi
    const np = await open(nurse.username);
    await np.waitForLoadState('networkidle');
    await np.goto(resultUrl(twinItem));
    await np.waitForTimeout(2000);
    await shot('15-dieu-duong', np);
    check('điều dưỡng: không có nút duyệt', (await np.locator('button', { hasText: /^Duyệt/ }).count()) === 0, await text(np));
    await failApi(page, '**/result-templates*', 'GET');
    await page.goto(resultUrl(twinItem));
    await page.getByText('Không tải được mẫu kết quả').waitFor({ timeout: 25000 }).catch(() => {});
    await closeFailure();
    await shot('16-mau-loi');
    check('mẫu tải lỗi: báo tại chỗ, không lộ mã', /Không tải được mẫu kết quả/.test(await text()) && !RAW.test(await text()), (RAW.exec(await text()) ?? [''])[0]);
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
