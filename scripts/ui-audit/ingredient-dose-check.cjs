/* global require, process, console, document, window, fetch, crypto, Buffer */
// KIỂM liều trẻ em theo hoạt chất trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #366, mockup 14 màn): danh mục, form, Excel, duyệt bộ mặc định, form thuốc, kê đơn, chặn ký,
// lỗi, quyền, nhiều cỡ màn hình. Công ty THỬ: tự tạo hoạt chất, thuốc, quy tắc giả (số liều không phải dữ liệu y khoa) rồi dọn và trả cấu hình khi xong. Bộ mặc định dùng dữ liệu giả ở trình duyệt.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/ingredient-dose-check.cjs
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const ExcelJS = require(path.join(__dirname, '../../apps/api/node_modules/exceljs'));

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
const RAW = /PER_KG|FIXED_PER|CONTRAINDICATED|OVER_MAX|ABOVE_RULE|INTERNAL|_ERROR|Exception|undefined|\bnull\b|NaN|boom/;
const digits = (n) => String(Math.floor(Math.random() * 10 ** n)).padStart(n, '0');
const RULES = '/ingredient-dose-rules';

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
  const before = await api('GET', '/clinic-settings');
  const FLAGS = ['prescriptionDoseControlEnabled', 'prescriptionDoseBlockEnabled'];
  const tempUsers = [];
  const tempIngredients = [];
  const tempDrugs = [];
  const errors = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    // ------------------------------------------------------------ Dữ liệu
    await api('PATCH', '/clinic-settings', { prescriptionDoseControlEnabled: true, prescriptionDoseBlockEnabled: false });
    const roles = (await api('GET', '/roles')).items;
    const temp = async (role) => {
      const username = `kiemlte.${role.slice(0, 4)}.${stamp}`;
      const user = await api('POST', '/users', { username, password: PASS, fullName: `KIEMLTE ${role}`, displayName: `BS. KIEMLTE ${role}`, roleIds: [roles.find((r) => r.name === role).id] });
      tempUsers.push(user.id);
      return { username, id: user.id, token: await signIn(username, PASS) };
    };
    const [doctor, nurse, desk] = [await temp('doctor'), await temp('nurse'), await temp('receptionist')];
    const catalog = async (c) => (await api('GET', `/reference-catalog/${c}`)).items;
    const first = async (c) => (await catalog(c))[0];
    const units = await catalog('UNIT');
    const unit = (...names) => names.map((n) => units.find((u) => u.name.toLowerCase() === n)).find(Boolean)?.code;
    const [mg, base] = [unit('mg') ?? 'MG', unit('gói', 'viên')];
    if (!base) throw new Error('Danh mục Đơn vị tính thiếu Gói hoặc Viên');
    const sample = (await api('GET', '/drugs?itemType=MEDICINE&limit=1')).items[0];
    const [dosageForm, country, manufacturer] = [(await first('DOSAGE_FORM')).code, (await first('COUNTRY_OF_ORIGIN')).code, (await first('MANUFACTURER')).code];
    const ING = (k) => `KIEMLTE hoạt chất ${k} ${stamp}`;
    const DRUG = (k) => `KIEMLTE Thuốc ${k} ${stamp}`;
    const codes = {};
    for (const k of ['A', 'B', 'C']) {
      const it = await api('POST', '/reference-catalog', { category: 'ACTIVE_INGREDIENT', name: ING(k), sortOrder: 9999 });
      tempIngredients.push(it.id);
      codes[k] = it.code;
    }
    const newDrug = async (k, ingredients) => {
      const drug = await api('POST', '/drugs', {
        code: `KIEMLTE${stamp}-${k}`, name: DRUG(k), itemType: 'MEDICINE', isBatchManaged: true, baseUnitCode: base, defaultSellPrice: 2000, unitPricingEnabled: false, internalUseOnly: false,
        drugGroupCode: sample.drugGroupCode, routeCode: sample.routeCode, manufacturerCode: manufacturer, controlType: 'NORMAL', isPrescriptionOnly: true, isSplittable: true, isTraditional: false, doseMode: 'SCHEDULED', doseStep: 0.5,
        registrationNumber: `KIEMLTE${stamp}${k}`, dosageForm, countryOfOrigin: country, packagingSpec: 'Hộp 24 gói', units: [],
        ingredients: ingredients.map(([i, strength]) => ({ activeIngredientCode: codes[i], strengthValue: strength * 1000, strengthUnitCode: mg })),
      });
      tempDrugs.push(drug.id);
      return drug;
    };
    const [A, AB] = [await newDrug('A', [['A', 150]]), await newDrug('AB', [['A', 150], ['B', 30]])];
    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const mine = (m, u, b) => api(m, u, b, doctor.token);
    const year = new Date(Date.now() + 7 * 3600e3).getUTCFullYear();
    const newPatient = (name, age) =>
      api('POST', '/patients', { fullName: `KIEMLTE ${name} ${stamp}`, dob: `${year - age}-01-01`, gender: 'male', phone: '09' + digits(8), nationalId: '079' + digits(9), ethnicity: '1', nationality: 'VNM', address: { street: '12', neighborhood: 'Nguyễn Huệ', province: '29' } });
    const line = (drug, amount, times) => ({ drugId: drug.id, doseMode: 'SCHEDULED', doseMorning: amount, doseNoon: times > 1 ? amount : 0, doseAfternoon: times > 2 ? amount : 0, doseEvening: times > 3 ? amount : 0, durationDays: 3, usageTiming: 'AFTER_MEAL' });
    const visit = async (patient, weightKg, items) => {
      const rec = await api('POST', '/reception/direct', {
        isPriority: false, allowsDeferredPayment: true, receptionTypeCode: receptionType.code, examFormCode: examForm.code, patientId: patient.id, checkedInAt: new Date().toISOString(), doctorId: doctor.id,
        services: [{ examTypeCode: examType.code, examTypeName: 'Khám', examTypePrice: 150000, quantity: 1 }],
      });
      const id = rec.encounterId ?? rec.id;
      if (weightKg) await api('POST', `/reception/encounters/${id}/vital-signs`, { weightGram: weightKg * 1000 }, nurse.token);
      const bill = await api('GET', `/billing/invoices/${id}`);
      await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: (bill.invoice ?? bill).version });
      await mine('POST', `/encounters/${id}/start`, { version: (await mine('GET', `/encounters/${id}/consultation`)).encounter.version });
      await mine('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'J06.9', type: 'PRIMARY' }] });
      await mine('PUT', `/encounters/${id}/prescription-items`, { items });
      return id;
    };
    const SIZES = [[1280, 720], [1440, 900], [1920, 1080], [2560, 1440]];

    // ------------------------------------------------------------ Trình duyệt
    const open = async (username, password = PASS, width = 1440, height = 900) => {
      const ctx = await browser.newContext({ viewport: { width, height }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', acceptDownloads: true });
      const p = await ctx.newPage();
      p.setDefaultTimeout(12000);
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('console', (m) => m.type() === 'error' && /validateDOMNesting|unique "key"/.test(m.text()) && errors.push(m.text().slice(0, 200)));
      await p.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
      await p.goto(`${WEB}/login`);
      await p.fill('#username', username);
      await p.fill('#password', password);
      await p.press('#password', 'Enter');
      await p.waitForURL((u) => !u.pathname.startsWith('/login'));
      return p;
    };
    const shot = (p, name) => p.screenshot({ path: path.join(OUT, `${name}.png`) });
    const text = (p) => p.locator('main').first().innerText();
    const btn = (scope, name) => scope.getByRole('button', { name, exact: true });
    const dlg = (p, name) => p.getByRole('dialog', { name, exact: true });
    const has = (all, parts) => parts.every((t) => all.includes(t));
    const fitsPage = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    const closeFailure = async (p) => {
      const box = p.getByRole('dialog', { name: /Hệ thống đang gặp sự cố|Hệ thống tạm thời chưa dùng được|Chưa kết nối được máy chủ/ });
      await p.waitForTimeout(500);
      if (await box.count()) await btn(box, 'Đóng').last().click();
    };
    const fail500 = (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL","message":"boom"}}' });

    // (1) Danh mục và form
    const ad = await open(USER);
    const CAT = `${WEB}/admin/catalog-clinical?pill=ingredient-dose`;
    await ad.goto(CAT);
    await ad.getByText('Áp cho trẻ dưới 16 tuổi, với thuốc chưa có quy tắc liều riêng.').waitFor();
    const add = dlg(ad, 'Thêm quy tắc liều trẻ em');
    await btn(ad, 'Thêm quy tắc').first().click();
    await btn(add, 'Lưu').click();
    check('chưa nhập gì mà Lưu: báo từng ô', has(await add.innerText(), ['Chọn hoạt chất.', 'Nhập tuổi “đến”.', 'Nhập liều thấp.', 'Nhập nguồn.']), await add.innerText());
    const pick = async (scope, ...names) => {
      await scope.locator('#ingredient-dose-names').click();
      for (const n of names) {
        await scope.getByPlaceholder('Tìm hoạt chất').fill(n);
        await scope.getByRole('option', { name: n, exact: true }).click();
      }
      await scope.getByPlaceholder('Tìm hoạt chất').press('Escape');
    };
    const fill = async (scope, values) => {
      for (const [id, v] of Object.entries(values)) await scope.locator(id.startsWith('[') ? id : `#${id}`).fill(v);
    };
    const AGE_FROM = '[aria-labelledby="dose-rule-age-from-label"]';
    const AGE_TO = '[aria-labelledby="dose-rule-age-to-label"]';
    await pick(add, ING('A'));
    check('một hoạt chất: không hỏi tính liều theo', (await add.locator('#ingredient-dose-basis').count()) === 0);
    await fill(add, { [AGE_FROM]: '1', [AGE_TO]: '17', 'dose-rule-dose-low': '10', 'dose-rule-dose-high': '15', 'dose-rule-max-day': '60', 'ingredient-dose-source': 'Nguồn thử' });
    await btn(add, 'Lưu').click();
    check('tuổi đến quá 16: báo lỗi', /tối đa 16 tuổi/.test(await add.innerText()), await add.innerText());
    await fill(add, { [AGE_TO]: '12' });
    await shot(ad, '1-them-quy-tac');
    await ad.route(/\/ingredient-dose-rules$/, (r) => (r.request().method() === 'POST' ? fail500(r) : r.fallback()));
    await btn(add, 'Lưu').click();
    await closeFailure(ad);
    check('lưu lỗi: hộp còn mở, giữ dữ liệu, không lộ mã', (await add.locator('#ingredient-dose-source').inputValue()) === 'Nguồn thử' && !RAW.test(await add.innerText()), await add.innerText());
    await ad.unroute(/\/ingredient-dose-rules$/);
    await btn(add, 'Lưu và nhập tiếp').click();
    await ad.waitForFunction(() => document.querySelector('#dose-rule-dose-low')?.value === '');
    check('Lưu và nhập tiếp: giữ hoạt chất, nguồn, tuổi nối tiếp', (await add.locator('#ingredient-dose-names').innerText()).includes(ING('A')) && (await add.locator('#ingredient-dose-source').inputValue()) === 'Nguồn thử' && (await add.locator(AGE_FROM).inputValue()) === '12');
    await fill(add, { [AGE_FROM]: '11', [AGE_TO]: '16', 'dose-rule-dose-low': '10', 'dose-rule-dose-high': '15' });
    await btn(add, 'Lưu').click();
    await add.getByText(/từ 1 tuổi đến dưới 12 tuổi/).waitFor().catch(() => {});
    check('chồng khoảng tuổi: báo cụ thể', /từ 1 tuổi đến dưới 12 tuổi/.test(await add.innerText()), await add.innerText());
    await pick(add, ING('B'), ING('C'));
    await add.locator('#ingredient-dose-basis').waitFor();
    check('nhiều hoạt chất: hỏi tính liều theo', has(await add.innerText(), ['Tính liều theo', 'Chỉ áp cho thuốc có đúng các hoạt chất này.']));
    await add.locator('#ingredient-dose-basis').click();
    await ad.getByRole('option', { name: ING('B'), exact: true }).last().click();
    await btn(add, 'mg/kg/ngày chia N lần').or(add.getByRole('button', { name: /mg\/kg\/ngày chia N lần/ })).first().click();
    await fill(add, { 'dose-rule-doses-per-day': '2' });
    await shot(ad, '2-quy-tac-phoi-hop');
    await add.locator('#ingredient-dose-source').press('Enter');
    await add.waitFor({ state: 'detached' });
    const search = ad.getByLabel('Tìm quy tắc');
    const rows = ad.getByRole('table', { name: 'Danh sách quy tắc liều trẻ em' }).locator('tbody tr');
    await search.fill(`hoat chat a ${stamp}`);
    await ad.waitForTimeout(400);
    const rowTexts = (await rows.allInnerTexts()).join('\n');
    check('danh mục đủ hai dòng, đúng câu chữ', (await rows.count()) === 2 && has(rowTexts, ['1 đến dưới 12 tuổi', '10 đến 15 mg/kg/lần', '60 mg/kg/ngày', 'chia 2 lần', `tính theo ${ING('B')}`, 'Phòng khám']), rowTexts);
    await btn(rows.filter({ hasText: '10 đến 15 mg/kg/lần' }).first(), 'Sửa').click();
    const edit = dlg(ad, 'Sửa quy tắc liều trẻ em');
    await edit.waitFor();
    check('hộp sửa điền sẵn', (await edit.locator('#ingredient-dose-names').innerText()).includes(ING('A')) && (await edit.locator('#dose-rule-max-day').inputValue()) === '60' && (await edit.locator(AGE_TO).inputValue()) === '12');
    await edit.locator('#dose-rule-interval').fill('6');
    await edit.locator('#dose-rule-interval').press('Enter');
    await edit.waitFor({ state: 'detached' });
    await rows.filter({ hasText: '6 giờ' }).first().waitFor();

    // (2) Excel
    const [dl] = await Promise.all([ad.waitForEvent('download'), (async () => { await btn(ad, 'Nhập Excel').click(); await ad.getByRole('button', { name: /mẫu/ }).first().click(); })()]);
    const file = path.join(OUT, 'mau.xlsx');
    await dl.saveAs(file);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(fs.readFileSync(file)));
    const sheet = wb.getWorksheet('Liều trẻ em');
    let header = 1;
    sheet.eachRow((r, n) => r.values.some((v) => String(v).startsWith('Kiểu liều')) && (header = n));
    const cols = Array.from(sheet.getRow(header).values, (v) => String(v ?? ''));
    const put = (n, values) => {
      const row = sheet.getRow(n);
      row.values = [];
      for (const [k, v] of Object.entries(values)) row.getCell(cols.findIndex((c) => c.startsWith(k))).value = v;
    };
    const base0 = { 'Đơn vị tuổi đến': 'tuổi', 'Kiểu liều': 'mg/kg/lần', 'Liều thấp': 5, 'Liều cao': 10, Nguồn: 'Nguồn thử' };
    put(header + 1, { ...base0, 'Hoạt chất': ING('C'), 'Tuổi đến': 12 });
    put(header + 2, { ...base0, 'Hoạt chất': ING('C'), 'Tuổi từ': 2, 'Đơn vị tuổi từ': 'tuổi', 'Tuổi đến': 5 });
    put(header + 3, { ...base0, 'Hoạt chất': ING('B'), 'Tuổi đến': 6, Nguồn: '' });
    await wb.xlsx.writeFile(file);
    await ad.locator('input[type=file]').setInputFiles(file);
    await ad.waitForTimeout(1500);
    const next = ad.getByRole('button', { name: /^(Tiếp tục|Kiểm tra|Xem trước)/ });
    if (await next.count()) await next.first().click();
    await ad.getByText('Hợp lệ (1)').waitFor();
    check('nhập Excel: báo chồng khoảng và thiếu nguồn', has(await ad.locator('body').innerText(), ['Chồng khoảng tuổi với dòng 2.']) && /nguồn/i.test(await ad.locator('body').innerText()), (await ad.locator('body').innerText()).slice(-900));
    await shot(ad, '3-nhap-excel-loi');
    await ad.getByText('Hợp lệ (1)').click();
    await ad.getByText('Dưới 12 tuổi').first().waitFor();
    await shot(ad, '3b-nhap-excel');
    await ad.getByRole('button', { name: /^(Nhập|Lưu|Thêm) .*1 quy tắc/ }).click();
    await ad.waitForTimeout(1200);
    const listed = (await api('GET', RULES)).items;
    check('nhập Excel: đã lưu', listed.filter((r) => r.names.length === 1 && r.names[0] === ING('C')).length === 1);
    await ad.goto(CAT);
    const [out] = await Promise.all([ad.waitForEvent('download'), btn(ad, 'Xuất Excel').click()]);
    check('xuất Excel tải được', out.suggestedFilename() === 'lieu-tre-em.xlsx', out.suggestedFilename());

    // (3) Bộ mặc định: dữ liệu giả ở trình duyệt, không ghi vào máy chủ
    const mk = (i, over) => ({ id: `00000000-0000-7000-8000-00000000000${i}`, tier: 'DEFAULT', sourceVersion: 'Bản thử, 01/2027', names: [`Mặc định thử ${i}`], basisName: `Mặc định thử ${i}`, ageFrom: { value: 1, unit: 'MONTH' }, ageTo: { value: 12, unit: 'YEAR' }, weightFromKg: null, weightToKg: null, kind: 'PER_KG_PER_DOSE', doseLow: 10, doseHigh: 15, dosesPerDayMin: null, dosesPerDayMax: null, minIntervalHours: 6, maxPerDoseMg: null, maxPerDay: 60, source: 'Nguồn thử', approval: null, version: 1, ...over });
    let approved = null;
    const ok = { approval: { at: '2027-01-04T02:00:00.000Z', reviewerName: 'BS. Thử', note: null } };
    const list = () => [mk(1, approved ? ok : {}), mk(2, { kind: 'CONTRAINDICATED', ageFrom: null, ageTo: { value: 2, unit: 'YEAR' }, doseLow: null, doseHigh: null, minIntervalHours: null, maxPerDay: null }), mk(3, ok)];
    await ad.route(/\/ingredient-dose-rules(\/approve)?$/, (r) => {
      if (r.request().method() === 'POST') approved = JSON.parse(r.request().postData());
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: r.request().method() === 'POST' ? { approvedCount: 1 } : { items: list() } }) });
    });
    await ad.goto(CAT);
    await ad.getByText('Còn 2 quy tắc mặc định chờ duyệt.').waitFor();
    check('quy tắc mặc định chỉ có nút Xem', (await btn(rows, 'Sửa').count()) === 0 && (await btn(rows, 'Xem').count()) === 3);
    for (const [w, h] of SIZES) {
      await ad.setViewportSize({ width: w, height: h });
      await ad.waitForTimeout(300);
      check(`danh mục vừa màn ${w}`, await fitsPage(ad));
      await shot(ad, `4-danh-muc-${w}`);
    }
    await ad.setViewportSize({ width: 1440, height: 900 });
    await btn(rows.nth(2), 'Xem').click();
    const view = dlg(ad, 'Mặc định thử 3');
    check('xem mặc định: đủ thông tin', has(await view.innerText(), ['1 tháng đến dưới 12 tuổi', '10 đến 15 mg/kg/lần', '60 mg/kg/ngày', '6 giờ', 'Nguồn thử', 'Bản thử, 01/2027', 'BS. Thử, 04/01/2027']), await view.innerText());
    await shot(ad, '5-xem-mac-dinh');
    await btn(view, 'Đóng').last().click();
    await btn(ad, 'Xem và duyệt').click();
    const ap = dlg(ad, 'Duyệt bộ quy tắc mặc định');
    await ap.waitFor();
    check('hộp duyệt: chưa chọn người duyệt thì khoá', await btn(ap, 'Duyệt và kích hoạt 2 quy tắc').isDisabled());
    await ap.getByLabel('Chọn Mặc định thử 2, Dưới 2 tuổi').click();
    await ap.locator('#approve-reviewer').click();
    await ad.getByRole('option').first().click();
    await shot(ad, '6-duyet');
    await btn(ap, 'Duyệt và kích hoạt 1 quy tắc').click();
    await ap.waitFor({ state: 'detached' });
    check('duyệt: chỉ gửi dòng đã chọn', approved?.ids.length === 1 && approved.ids[0] === mk(1).id && !!approved.reviewerId, JSON.stringify(approved));
    await ad.unroute(/\/ingredient-dose-rules(\/approve)?$/);
    await ad.route(/\/ingredient-dose-rules$/, fail500);
    await ad.goto(CAT);
    await ad.getByText('Không tải được danh mục liều trẻ em.').waitFor({ timeout: 25000 }).catch(() => {});
    check('danh mục tải lỗi: báo cụ thể, không lộ mã', /Không tải được danh mục liều trẻ em/.test(await text(ad)) && !RAW.test(await text(ad)), (await text(ad)).slice(0, 300));
    await ad.unroute(/\/ingredient-dose-rules$/);
    await closeFailure(ad);
    await btn(ad, 'Mở cấu hình').click();
    await ad.getByText(/Kiểm soát liều|Kiểm liều/).first().waitFor();
    check('Mở cấu hình: tới Cấu hình thanh toán', /liều/i.test(await text(ad)));

    // (4) Form thuốc
    await ad.goto(`${WEB}/admin/catalog-pharmacy`);
    await ad.getByPlaceholder(/Tìm/).first().fill(DRUG('A'));
    await ad.waitForTimeout(1200);
    await btn(ad, 'Sửa').first().click();
    const section = ad.getByLabel('Kiểm soát liều', { exact: true });
    await section.waitFor();
    await section.scrollIntoViewIfNeeded();
    await section.getByText(/Thuốc này chưa có quy tắc riêng/).waitFor();
    check('form thuốc: đang theo quy tắc hoạt chất nào', has(await section.innerText(), [`Trẻ dưới 16 tuổi đang được kiểm theo quy tắc của hoạt chất ${ING('A')}.`, 'Thêm quy tắc riêng thì thuốc này không dùng quy tắc của hoạt chất nữa.', 'Thêm quy tắc riêng']), await section.innerText());
    await shot(ad, '7-form-thuoc');
    await btn(section, 'Xem quy tắc').click();
    const fromDrug = dlg(ad, ING('A'));
    await fromDrug.waitFor();
    await shot(ad, '7b-xem-tu-form-thuoc');
    await btn(fromDrug, 'Đóng').last().click();
    check('đóng hộp xem: form thuốc còn mở', await section.isVisible());

    // (5) Kê đơn
    const page = await open(doctor.username);
    const goRx = async (id, p = page) => {
      await p.goto(`${WEB}/encounters/${id}`);
      await p.getByRole('tab', { name: 'Kê đơn thuốc' }).or(btn(p, 'Kê đơn thuốc')).first().click();
      await p.getByText('Mã đơn thuốc').first().waitFor().catch(() => {});
    };
    const kid = await newPatient('Khôi', 3);
    const v1 = await visit(kid, 14, [line(A, 2, 1), line(AB, 1, 1)]);
    await goRx(v1);
    await page.getByText(/cao hơn mức 10 đến 15 mg\/kg\/lần/).waitFor();
    let t = await text(page);
    check('cao hơn mức: câu cảnh báo, gợi ý, đang theo quy tắc nào', has(t, [`${ING('A')}: 21,4 mg/kg/lần, cao hơn mức 10 đến 15 mg/kg/lần cho trẻ từ 1 tuổi đến dưới 12 tuổi.`, 'Gợi ý: 1', `Theo quy tắc phòng khám của hoạt chất ${ING('A')}.`]), t.slice(0, 2500));
    check('thuốc phối hợp chưa có quy tắc: nói rõ', t.includes(`Chưa có quy tắc liều trẻ em cho ${ING('A')} và ${ING('B')}. Không có cảnh báo không có nghĩa là liều đúng.`));
    check('màn kê đơn không lộ mã', !RAW.test(t), t.match(RAW)?.[0]);
    for (const [w, h] of SIZES) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      check(`kê đơn vừa màn ${w}`, await fitsPage(page));
      await page.getByText(/cao hơn mức/).first().scrollIntoViewIfNeeded();
      await shot(page, `8-canh-bao-${w}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route(/\/ingredient-dose-rules$/, fail500);
    await btn(page, 'Xem quy tắc').click();
    await page.getByText(/Không tải được quy tắc/).waitFor({ timeout: 25000 }).catch(() => {});
    await closeFailure(page);
    check('xem quy tắc lỗi: báo ngay tại dòng', /Không tải được quy tắc/.test(await text(page)) && !RAW.test(await text(page)));
    await page.unroute(/\/ingredient-dose-rules$/);
    await btn(page, 'Xem quy tắc').click();
    const rv = dlg(page, ING('A'));
    await rv.waitFor();
    check('bác sĩ xem quy tắc', has(await rv.innerText(), ['Quy tắc của phòng khám', '10 đến 15 mg/kg/lần', 'Nguồn thử']));
    await shot(page, '9-xem-quy-tac');
    await btn(rv, 'Đóng').last().click();
    await page.getByRole('button', { name: /^Áp dụng 1/ }).click();
    await page.getByText(/trong khoảng quy tắc của hoạt chất/).waitFor();
    t = await text(page);
    check('áp dụng gợi ý: dòng xanh, hết dòng theo quy tắc', has(t, [`10,7 mg/kg/lần, trong khoảng quy tắc của hoạt chất ${ING('A')}.`]) && !t.includes('Theo quy tắc phòng khám'));
    await shot(page, '10-trong-khoang');

    // (6) Chặn ký
    await api('PATCH', '/clinic-settings', { prescriptionDoseBlockEnabled: true });
    await mine('PUT', `/encounters/${v1}/prescription-items`, { items: [line(A, 2, 4)] });
    await goRx(v1);
    await page.getByText('Có liều vượt mức tối đa. Sửa liều trước khi ký.').waitFor();
    check('bật chặn: nút ký mờ, dòng đỏ', (await btn(page, 'Ký đơn').isDisabled()) && has(await text(page), ['85,7 mg/kg/ngày, vượt mức tối đa 60 mg/kg/ngày.', 'Phòng khám đang chặn ký']));
    await page.getByText(/85,7/).first().scrollIntoViewIfNeeded();
    await shot(page, '11-chan-ky');
    const version = (await mine('GET', `/encounters/${v1}/consultation`)).prescription.version;
    check('gọi thẳng máy chủ để ký cũng bị chặn', (await raw('POST', `/encounters/${v1}/prescription/sign`, { version }, doctor.token)).status === 422);
    await api('PATCH', '/clinic-settings', { prescriptionDoseBlockEnabled: false });

    // (7) Thiếu cân nặng, chờ duyệt bộ mặc định, 16 tuổi
    const v2 = await visit(await newPatient('Thiếu cân', 4), null, [line(A, 1, 1)]);
    await page.route(/\/consultation$/, async (r) => {
      const res = await r.fetch();
      const json = await res.json();
      if (json.data.prescription?.doseCheck) json.data.prescription.doseCheck.defaultRulesPending = true;
      await r.fulfill({ response: res, json });
    });
    await goRx(v2);
    await page.getByText(/chưa duyệt bộ quy tắc liều trẻ em/).waitFor();
    check('thiếu cân nặng: có nút nhập', await btn(page, 'Nhập cân nặng').isVisible());
    await shot(page, '12-thieu-can-chua-duyet');
    const [cat] = await Promise.all([page.context().waitForEvent('page'), btn(page, 'Xem danh mục').click()]);
    await cat.getByLabel('Tìm quy tắc').waitFor({ timeout: 20000 });
    check('bác sĩ xem được danh mục, không có nút thêm, sửa, cấu hình', (await btn(cat, 'Thêm quy tắc').count()) + (await btn(cat, 'Nhập Excel').count()) + (await btn(cat, 'Sửa').count()) + (await btn(cat, 'Mở cấu hình').count()) === 0);
    await cat.close();
    await page.unroute(/\/consultation$/);
    await goRx(await visit(await newPatient('Người lớn', 16), 50, [line(A, 2, 1)]));
    await page.getByText(DRUG('A')).first().waitFor();
    check('đủ 16 tuổi: không kiểm theo hoạt chất', !/hoạt chất KIEMLTE hoạt chất|mg\/kg\/lần/.test(await text(page)));

    // (8) Quyền
    const bodyOf = { names: [ING('C')], basisName: ING('C'), ageFrom: null, ageTo: { value: 6, unit: 'YEAR' }, weightFromKg: null, weightToKg: null, kind: 'CONTRAINDICATED', doseLow: null, doseHigh: null, dosesPerDayMin: null, dosesPerDayMax: null, minIntervalHours: null, maxPerDoseMg: null, maxPerDay: null, source: 'x' };
    const statuses = async (token) => [(await raw('GET', RULES, undefined, token)).status, (await raw('POST', RULES, bodyOf, token)).status, (await raw('PATCH', '/clinic-settings', { prescriptionDoseBlockEnabled: true }, token)).status].join();
    const got = [await statuses(doctor.token), await statuses(nurse.token), await statuses(desk.token)].join(' | ');
    check('gọi thẳng máy chủ: bác sĩ, điều dưỡng chỉ xem; lễ tân không xem', got === '200,403,403 | 200,403,403 | 403,403,403', got);
    const dp = await open(desk.username);
    await dp.goto(CAT);
    await dp.waitForTimeout(1500);
    check('lễ tân: không thấy mục Liều trẻ em', !(await dp.locator('body').innerText()).includes('Liều trẻ em'));

    // (9) Xoá quy tắc bằng giao diện
    await ad.goto(CAT);
    await search.fill(ING('C'));
    await btn(rows.filter({ hasText: 'Dưới 12 tuổi' }).first(), 'Xoá').click();
    await shot(ad, '13-xoa');
    await btn(ad, 'Xoá quy tắc').click();
    await rows.filter({ hasText: 'Dưới 12 tuổi' }).waitFor({ state: 'detached' });
    check('xoá quy tắc phòng khám', (await api('GET', RULES)).items.filter((r) => r.names.length === 1 && r.names[0] === ING('C')).length === 0);
  } catch (e) {
    // Chụp mọi trang đang mở để biết kịch bản dừng ở đâu.
    let n = 0;
    for (const p of browser.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: path.join(OUT, `loi-${++n}.png`) }).catch(() => {});
    throw e;
  } finally {
    const cleanup = async (name, fn) => fn().catch((e) => console.log(`LƯU Ý  chưa dọn được ${name}: ${e.message.slice(0, 160)}`));
    await cleanup('cấu hình', () => api('PATCH', '/clinic-settings', Object.fromEntries(FLAGS.map((k) => [k, before[k]]))));
    for (const r of (await api('GET', RULES).catch(() => ({ items: [] }))).items.filter((x) => x.names.some((n) => n.startsWith('KIEMLTE')))) await cleanup('quy tắc', () => api('DELETE', `${RULES}/${r.id}?version=${r.version}`));
    for (const id of tempDrugs) await cleanup('thuốc', async () => api('PATCH', `/drugs/${id}`, { isActive: false, version: (await api('GET', `/drugs/${id}`)).version }));
    for (const id of tempIngredients) await cleanup('hoạt chất', async () => { const it = (await api('GET', '/reference-catalog/ACTIVE_INGREDIENT')).items.find((x) => x.id === id); await api('PATCH', `/reference-catalog/${id}`, { isActive: false, version: it.version }); });
    for (const id of tempUsers) await cleanup('tài khoản', async () => { const u = await api('GET', `/users/${id}`).catch(() => null); await api('PATCH', `/users/${id}`, { isActive: false, version: (u?.user ?? u)?.version }); });
    await browser.close();
  }
  check('không có lỗi JavaScript', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(failed === 0 ? '\nTẤT CẢ ĐẠT' : `\n${failed} MỤC LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('LỖI KỊCH BẢN:', e.message);
  process.exit(2);
});
