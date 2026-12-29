/* global require, process, console, document, window, fetch, crypto, Buffer */
// KIỂM thuốc cho thai phụ và người cho con bú trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #364, mockup S5): danh mục, duyệt bộ mặc định, Excel, hỏi mang thai,
// cảnh báo, chặn ký, lỗi, quyền, nhiều cỡ màn hình. Công ty THỬ: tự tạo hoạt chất, thuốc, quy tắc giả rồi dọn và trả cấu hình khi xong. Bộ mặc định dùng dữ liệu giả ở trình duyệt.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/pregnancy-drug-check.cjs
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
const RAW = /TRIMESTER|CONTRAINDICATED|CAUTION|PREGNAN|BREASTFEED|INTERNAL|_ERROR|Exception|undefined|\bnull\b|NaN|boom/;
const digits = (n) => String(Math.floor(Math.random() * 10 ** n)).padStart(n, '0');
const RULES = '/pregnancy-drug-rules';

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
  // Mở hồ sơ thai kỳ cần chi nhánh có loại Sản phụ khoa.
  const branch = async () => (await api('GET', '/branches?includeInactive=true')).items.find((b) => b.isDefault);
  const setSpecialties = async (ids) => {
    const b = await branch();
    if (b.enabledSpecialties.join() !== ids.join()) await api('PATCH', `/branches/${b.id}`, { enabledSpecialties: ids, version: b.version });
  };
  const originalSpecialties = (await branch()).enabledSpecialties;
  const FLAGS = ['prescriptionPregnancyControlEnabled', 'prescriptionPregnancyBlockEnabled', 'prescriptionPregnancyCurrentMedsEnabled'];
  const tempUsers = [];
  const tempIngredients = [];
  const tempDrugs = [];
  const errors = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    // ------------------------------------------------------------ Dữ liệu
    await setSpecialties([...new Set([...originalSpecialties, 'obstetric'])]);
    await api('PATCH', '/clinic-settings', { prescriptionPregnancyControlEnabled: true, prescriptionPregnancyBlockEnabled: false, prescriptionPregnancyCurrentMedsEnabled: true });
    const roles = (await api('GET', '/roles')).items;
    const temp = async (role) => {
      const username = `kiemtp.${role.slice(0, 4)}.${stamp}`;
      const user = await api('POST', '/users', { username, password: PASS, fullName: `KIEMTP ${role}`, displayName: `BS. KIEMTP ${role}`, roleIds: [roles.find((r) => r.name === role).id] });
      tempUsers.push(user.id);
      return { username, id: user.id, token: await signIn(username, PASS) };
    };
    const doctor = await temp('doctor');
    const [nurse, desk] = [await temp('nurse'), await temp('receptionist')];
    const first = async (c) => (await api('GET', `/reference-catalog/${c}`)).items[0];
    const sample = (await api('GET', '/drugs?itemType=MEDICINE&limit=1')).items[0];
    const [dosageForm, country, manufacturer] = [(await first('DOSAGE_FORM')).code, (await first('COUNTRY_OF_ORIGIN')).code, (await first('MANUFACTURER')).code];
    const ING = (k) => `KIEMTP hoạt chất ${k} ${stamp}`;
    const DRUG = (k) => `KIEMTP Thuốc ${k} ${stamp}`;
    const newDrug = async (k) => {
      const ingredient = await api('POST', '/reference-catalog', { category: 'ACTIVE_INGREDIENT', name: ING(k), sortOrder: 9999 });
      tempIngredients.push(ingredient.id);
      const drug = await api('POST', '/drugs', {
        code: `KIEMTP${stamp}-${k}`, name: DRUG(k), itemType: 'MEDICINE', isBatchManaged: true, baseUnitCode: sample.baseUnitCode, defaultSellPrice: 2000, unitPricingEnabled: false, internalUseOnly: false,
        drugGroupCode: sample.drugGroupCode, routeCode: sample.routeCode, manufacturerCode: manufacturer, controlType: 'NORMAL', isPrescriptionOnly: true, isSplittable: true, isTraditional: false, doseMode: 'SCHEDULED',
        registrationNumber: `KIEMTP${stamp}${k}`, dosageForm, countryOfOrigin: country, packagingSpec: 'Hộp 3 vỉ x 10 viên', units: [],
        ingredients: [{ activeIngredientCode: ingredient.code, strengthValue: sample.ingredients[0].strengthValue, strengthUnitCode: sample.ingredients[0].strengthUnitCode }],
      });
      tempDrugs.push(drug.id);
      return drug;
    };
    const [A, B, C] = [await newDrug('A'), await newDrug('B'), await newDrug('C')];
    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const mine = (m, u, b) => api(m, u, b, doctor.token);
    const VN_NOW = new Date(Date.now() + 7 * 3600e3);
    const ago = (days) => new Date(VN_NOW.getTime() - days * 864e5).toISOString().slice(0, 10);
    const vi = (iso) => iso.split('-').reverse().join('/');
    const newPatient = (name, gender = 'female') =>
      api('POST', '/patients', { fullName: `KIEMTP ${name} ${stamp}`, dob: `${VN_NOW.getUTCFullYear() - 28}-01-05`, gender, phone: '09' + digits(8), nationalId: '079' + digits(9), ethnicity: '1', nationality: 'VNM', address: { street: '12', neighborhood: 'Nguyễn Huệ', province: '29' } });
    const line = (drug) => ({ drugId: drug.id, doseMode: 'SCHEDULED', doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 1, durationDays: 5, usageTiming: 'AFTER_MEAL' });
    const visit = async (patient, drugs) => {
      const rec = await api('POST', '/reception/direct', {
        isPriority: false, allowsDeferredPayment: true, receptionTypeCode: receptionType.code, examFormCode: examForm.code, patientId: patient.id, checkedInAt: new Date().toISOString(), doctorId: doctor.id,
        services: [{ examTypeCode: examType.code, examTypeName: 'Khám', examTypePrice: 150000, quantity: 1 }],
      });
      const id = rec.encounterId ?? rec.id;
      const bill = await api('GET', `/billing/invoices/${id}`);
      await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: (bill.invoice ?? bill).version });
      await mine('POST', `/encounters/${id}/start`, { version: (await mine('GET', `/encounters/${id}/consultation`)).encounter.version });
      await mine('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'J06.9', type: 'PRIMARY' }] });
      if (drugs) await mine('PUT', `/encounters/${id}/prescription-items`, { items: drugs.map(line) });
      return id;
    };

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

    // (1) Danh mục
    const ad = await open(USER);
    await ad.goto(`${WEB}/admin/catalog-clinical?pill=pregnancy-drug`);
    const conf = ad.getByRole('region', { name: 'Cấu hình cảnh báo cho thai phụ và người cho con bú' });
    await conf.waitFor();
    check('thẻ cấu hình có 3 công tắc', (await conf.locator('input[type=checkbox], [role=switch]').count()) === 3);
    await btn(ad, 'Thêm quy tắc').first().click();
    const add = dlg(ad, 'Thêm quy tắc');
    const save = btn(add, 'Lưu');
    check('thêm quy tắc: chưa đủ thì Lưu bị khoá', await save.isDisabled());
    const choose = async (scope, name) => {
      await scope.locator('#pregnancy-drug-target').click();
      await scope.getByPlaceholder('Tìm hoạt chất, nhóm').fill(name);
      await scope.getByRole('option', { name, exact: true }).click();
    };
    const level = (scope, stage, name) => scope.getByRole('group', { name: stage }).getByText(name, { exact: true }).click();
    await choose(add, ING('A'));
    await level(add, /3 tháng đầu/, 'Thận trọng');
    await level(add, /3 tháng giữa/, 'Thận trọng');
    await level(add, /3 tháng cuối/, 'Chống chỉ định');
    await level(add, 'Cho con bú', 'Thận trọng');
    await add.locator('#pregnancy-drug-reason').fill('Lý do thử.');
    await add.locator('#pregnancy-drug-alternative').fill('Thuốc thử khác');
    check('thiếu nguồn thì Lưu còn khoá', await save.isDisabled());
    await add.locator('#pregnancy-drug-source').fill('Nguồn thử');
    check('ba mức nằm trên một hàng', await add.getByRole('group').first().evaluate((g) => new Set([...g.querySelectorAll('label')].map((l) => l.getBoundingClientRect().top)).size === 1));
    await shot(ad, '1-them-quy-tac');
    await ad.route(/\/pregnancy-drug-rules$/, (r) => (r.request().method() === 'POST' ? fail500(r) : r.fallback()));
    await save.click();
    await closeFailure(ad);
    check('lưu lỗi: hộp còn mở, giữ dữ liệu, không lộ mã', (await add.locator('#pregnancy-drug-source').inputValue()) === 'Nguồn thử' && !RAW.test(await add.innerText()), await add.innerText());
    await ad.unroute(/\/pregnancy-drug-rules$/);
    await btn(add, 'Lưu và nhập tiếp').click();
    await ad.waitForFunction(() => document.querySelector('#pregnancy-drug-reason')?.value === '');
    check('Lưu và nhập tiếp: xoá ô, giữ Nguồn', (await add.locator('#pregnancy-drug-source').inputValue()) === 'Nguồn thử');
    await choose(add, ING('A'));
    await level(add, 'Cho con bú', 'Thận trọng');
    await save.click();
    await add.getByText('đã có quy tắc').waitFor().catch(() => {});
    check('trùng hoạt chất: báo cụ thể', /đã có quy tắc/.test(await add.innerText()), await add.innerText());
    await choose(add, ING('B'));
    await add.locator('#pregnancy-drug-source').press('Enter');
    await add.waitFor({ state: 'detached' });
    const search = ad.getByLabel('Tìm quy tắc');
    await search.fill(`hoat chat a ${stamp}`);
    const rows = ad.getByRole('table', { name: 'Danh sách quy tắc thuốc cho thai phụ' }).locator('tbody tr');
    await ad.waitForTimeout(300);
    check('tìm không dấu ra đúng 1 dòng, đủ mức', (await rows.count()) === 1 && has(await rows.first().innerText(), ['Chống chỉ định', 'Thận trọng', 'Lý do thử.', 'Phòng khám']), await rows.allInnerTexts().then((x) => x.join('|').slice(0, 300)));
    await btn(rows.first(), 'Sửa').click();
    const edit = dlg(ad, 'Sửa quy tắc');
    await edit.waitFor();
    check('hộp sửa điền sẵn hoạt chất và mức', (await edit.locator('#pregnancy-drug-target').innerText()).includes(ING('A')) && (await edit.locator('input[type=radio]:checked').count()) === 4);
    await btn(edit, 'Huỷ').click();
    await search.fill('zzzkhongco');
    check('tìm không thấy: có câu báo', await ad.getByText('Không có quy tắc nào khớp.').isVisible());
    await search.fill('');

    // (2) Excel
    const [dl] = await Promise.all([
      ad.waitForEvent('download'),
      (async () => {
        await btn(ad, 'Nhập Excel').click();
        await ad.getByRole('button', { name: /mẫu/ }).first().click();
      })(),
    ]);
    const file = path.join(OUT, 'mau.xlsx');
    await dl.saveAs(file);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(fs.readFileSync(file)));
    const sheet = wb.getWorksheet('Thuốc cho thai phụ');
    let header = 1;
    sheet.eachRow((r, n) => r.values.some((v) => String(v).startsWith('3 tháng đầu')) && (header = n));
    const cols = Array.from(sheet.getRow(header).values, (v) => String(v ?? ''));
    const col = (label) => cols.findIndex((c) => c.startsWith(label));
    const put = (n, values) => {
      const row = sheet.getRow(n);
      row.values = [];
      for (const [k, v] of Object.entries(values)) row.getCell(col(k)).value = v;
    };
    put(header + 1, { 'Hoạt chất': ING('C'), '3 tháng cuối': 'Chống chỉ định', Nguồn: 'Nguồn thử' });
    put(header + 2, { 'Hoạt chất': ING('A'), '3 tháng cuối': 'Thận trọng', Nguồn: 'Nguồn thử' });
    put(header + 3, { 'Hoạt chất': `Không có ${stamp}`, '3 tháng cuối': 'Thận trọng', Nguồn: 'Nguồn thử' });
    await wb.xlsx.writeFile(file);
    await ad.locator('input[type=file]').setInputFiles(file);
    await ad.waitForTimeout(1500);
    const next = ad.getByRole('button', { name: /^(Tiếp tục|Kiểm tra|Xem trước)/ });
    if (await next.count()) await next.first().click();
    await ad.getByText('Hợp lệ (1)').click();
    await ad.getByText(ING('C')).first().waitFor();
    await shot(ad, '2-nhap-excel');
    const commit = ad.getByRole('button', { name: /^(Nhập|Lưu|Thêm) .*1 quy tắc/ });
    check('nhập Excel: 1 dòng thêm mới, có nút lưu 1 quy tắc', (await commit.count()) === 1, (await ad.locator('body').innerText()).slice(-900));
    if (await commit.count()) {
      await commit.click();
      await ad.waitForTimeout(1200);
      await shot(ad, '2b-nhap-xong');
    }
    const listed = (await api('GET', RULES)).items;
    check('nhập Excel: đã lưu đúng mức, không đè quy tắc cũ', listed.find((r) => r.label === ING('C'))?.trimester3 === 'CONTRAINDICATED' && listed.find((r) => r.label === ING('A'))?.trimester1 === 'CAUTION', JSON.stringify(listed).slice(0, 300));

    // (3) Bộ mặc định: dữ liệu giả ở trình duyệt, không ghi vào máy chủ
    const mk = (i, over) => ({ id: `00000000-0000-7000-8000-00000000000${i}`, tier: 'DEFAULT', sourceVersion: 'Bản thử, 01/2027', label: `Mặc định thử ${i}`, names: [`Mặc định thử ${i}`], groupCodes: [], trimester1: 'CAUTION', trimester2: null, trimester3: 'CONTRAINDICATED', breastfeeding: null, reason: 'Lý do thử', alternative: null, source: 'Nguồn thử', approval: null, version: 1, ...over });
    let approved = null;
    const list = () => [mk(1, approved ? { approval: { at: new Date().toISOString(), reviewerName: 'BS. Thử', note: null } } : {}), mk(2), mk(3, { approval: { at: '2027-01-04T02:00:00.000Z', reviewerName: 'BS. Thử', note: null } })];
    await ad.route(/\/pregnancy-drug-rules(\/approve)?$/, (r) => {
      if (r.request().method() === 'POST') approved = JSON.parse(r.request().postData());
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: r.request().method() === 'POST' ? { approvedCount: 1 } : { items: list() } }) });
    });
    await ad.goto(`${WEB}/admin/catalog-clinical?pill=pregnancy-drug`);
    await ad.getByText('Còn 2 quy tắc mặc định chờ duyệt.').waitFor();
    check('quy tắc mặc định chỉ có nút Xem', (await btn(rows, 'Sửa').count()) === 0 && (await btn(rows, 'Xem').count()) === 3);
    for (const [w, h] of [[1280, 720], [1440, 900], [1920, 1080], [2560, 1440]]) {
      await ad.setViewportSize({ width: w, height: h });
      await ad.waitForTimeout(300);
      check(`danh mục vừa màn ${w}`, await fitsPage(ad));
      await shot(ad, `3-danh-muc-${w}`);
    }
    await ad.setViewportSize({ width: 1440, height: 900 });
    await btn(rows.nth(2), 'Xem').click();
    const view = dlg(ad, 'Mặc định thử 3');
    check('xem mặc định: đủ mức, nguồn, bản, người duyệt', has(await view.innerText(), ['Chống chỉ định', 'Không khai', 'Nguồn thử', 'Bản thử, 01/2027', 'BS. Thử, 04/01/2027']), await view.innerText());
    await shot(ad, '4-xem-mac-dinh');
    await btn(view, 'Đóng').last().click();
    await btn(ad, 'Xem và duyệt').click();
    const ap = dlg(ad, 'Duyệt bộ quy tắc mặc định');
    await ap.waitFor();
    check('hộp duyệt: chọn sẵn tất cả, chưa chọn người duyệt thì khoá', await btn(ap, 'Duyệt và kích hoạt 2 quy tắc').isDisabled());
    await ap.getByLabel('Chọn Mặc định thử 2').click();
    await ap.locator('#approve-reviewer').click();
    await ad.getByRole('option').first().click();
    await shot(ad, '5-duyet');
    await btn(ap, 'Duyệt và kích hoạt 1 quy tắc').click();
    await ap.waitFor({ state: 'detached' });
    check('duyệt: chỉ gửi dòng đã chọn', approved?.ids.length === 1 && approved.ids[0] === mk(1).id && !!approved.reviewerId, JSON.stringify(approved));
    await ad.unroute(/\/pregnancy-drug-rules(\/approve)?$/);
    await ad.route(/\/pregnancy-drug-rules$/, fail500);
    await ad.goto(`${WEB}/admin/catalog-clinical?pill=pregnancy-drug`);
    await ad.getByText('Không tải được danh mục thuốc cho thai phụ.').waitFor({ timeout: 25000 }).catch(() => {});
    check('danh mục tải lỗi: báo cụ thể, không lộ mã', /Không tải được danh mục thuốc cho thai phụ/.test(await text(ad)) && !RAW.test(await text(ad)), (await text(ad)).slice(0, 300));
    await ad.unroute(/\/pregnancy-drug-rules$/);

    // (4) Kê đơn: hỏi nhanh rồi nhập tuổi thai
    const page = await open(doctor.username);
    const goRx = async (id, p = page) => {
      await p.goto(`${WEB}/encounters/${id}`);
      await p.getByRole('tab', { name: 'Kê đơn thuốc' }).or(btn(p, 'Kê đơn thuốc')).first().click();
      await p.getByText('Mã đơn thuốc').first().waitFor().catch(() => {});
    };
    const block = page.getByRole('region', { name: 'Mang thai, cho con bú' });
    const ha = await newPatient('Hà');
    const v1 = await visit(ha, null);
    await goRx(v1);
    check('đơn trống: không hỏi', (await block.count()) === 0);
    const picker = page.getByPlaceholder(/Gõ tên thuốc/);
    const addDrug = async (k) => {
      await picker.fill(DRUG(k));
      await page.getByRole('option', { name: new RegExp(DRUG(k)) }).or(page.locator('[role=listbox] li', { hasText: DRUG(k) })).first().click();
      await page.waitForTimeout(700);
    };
    await addDrug('A');
    await block.waitFor();
    check('thêm thuốc cần kiểm thì hỏi, đủ ba nút', has(await block.innerText(), ['Người bệnh đang mang thai hoặc cho con bú?', 'Không', 'Đang mang thai', 'Đang cho con bú']), await block.innerText());
    await shot(page, '6-hoi-nhanh');
    await btn(block, 'Đang mang thai').click();
    const pd = dlg(page, 'Đang mang thai');
    await btn(pd, 'Lưu').click();
    check('chưa nhập kinh cuối: lỗi dưới ô', /Nhập ngày đầu kinh cuối/.test(await pd.innerText()));
    await pd.locator('#pregnant-lmp').fill(vi(ago(57)));
    check('tính ngay tuổi thai và dự sinh', has(await pd.innerText(), ['8 tuần 1 ngày', vi(ago(57 - 280))]), await pd.innerText());
    await shot(page, '7-dang-mang-thai');
    await page.route(/\/pregnancy-status$/, fail500);
    await pd.locator('#pregnant-lmp').press('Enter');
    await closeFailure(page);
    check('lưu lỗi: hộp còn mở, giữ ngày đã nhập', (await pd.locator('#pregnant-lmp').inputValue()) === vi(ago(57)) && !RAW.test(await pd.innerText()), await pd.innerText());
    await page.unroute(/\/pregnancy-status$/);
    await btn(pd, 'Lưu').click();
    await pd.waitFor({ state: 'detached' });
    await block.getByText(/Đang mang thai, 8 tuần 1 ngày/).waitFor();
    check('trạng thái ghi giai đoạn và người trả lời', /3 tháng đầu/.test(await block.innerText()) && /BS\. KIEMTP doctor ghi lúc \d\d:\d\d/.test(await block.innerText()), await block.innerText());
    check('3 tháng đầu: thận trọng, đủ lý do, thay bằng, nguồn', has(await text(page), [`Thận trọng khi mang thai: ${DRUG('A')}`, 'Lý do thử. Thay bằng: Thuốc thử khác. Nguồn: Nguồn thử.']), (await text(page)).slice(0, 1500));
    await btn(block, 'Đổi').click();
    await btn(block, 'Đang mang thai').click();
    await pd.getByText('Tuổi thai', { exact: true }).click();
    await pd.locator('#pregnant-weeks').fill('42');
    await btn(pd, 'Lưu').click();
    check('tuổi thai 42 tuần: báo lỗi', /từ 0 đến 41/.test(await pd.innerText()));
    await pd.locator('#pregnant-weeks').fill('34');
    await pd.locator('#pregnant-days').fill('2');
    await pd.locator('#pregnant-days').press('Enter');
    await pd.waitFor({ state: 'detached' });
    await page.getByText(`Không dùng cho thai 3 tháng cuối: ${DRUG('A')}`).waitFor();
    await addDrug('B');
    await page.getByText(/Chưa có quy tắc:/).waitFor();
    check('thuốc chưa khai mức: có dòng nhắc, không nói là an toàn', has(await text(page), [`Chưa có quy tắc: ${DRUG('B')}`, 'Không có cảnh báo không có nghĩa là an toàn cho thai phụ.']));
    check('màn kê đơn không lộ mã', !RAW.test(await text(page)), (await text(page)).match(RAW)?.[0]);
    for (const [w, h] of [[1280, 720], [1440, 900], [1920, 1080], [2560, 1440]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      check(`kê đơn vừa màn ${w}`, await fitsPage(page));
      await page.getByText('Mã đơn thuốc').first().scrollIntoViewIfNeeded();
      await shot(page, `8-canh-bao-${w}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // (5) Chặn ký
    await api('PATCH', '/clinic-settings', { prescriptionPregnancyBlockEnabled: true });
    await mine('PUT', `/encounters/${v1}/prescription-items`, { items: [A, B].map(line) });
    await goRx(v1);
    await page.getByText('Có thuốc không dùng cho thai phụ. Đổi thuốc hoặc bỏ qua kèm lý do.').waitFor();
    const signBtn = btn(page, 'Ký đơn');
    check('bật chặn: nút ký mờ', await signBtn.isDisabled());
    await shot(page, '9-chan-ky');
    const version = (await mine('GET', `/encounters/${v1}/consultation`)).prescription.version;
    const forced = await raw('POST', `/encounters/${v1}/prescription/sign`, { version }, doctor.token);
    check('gọi thẳng máy chủ để ký cũng bị chặn', forced.status === 422, String(forced.status));
    const warn = page.locator('div.rounded-lg', { hasText: 'Không dùng cho thai 3 tháng cuối' }).last();
    await btn(warn, 'Bỏ qua cảnh báo này').click();
    const reason = page.getByLabel('Lý do bỏ qua cảnh báo (bắt buộc)');
    await btn(page, 'Bỏ qua cho đơn này').click();
    check('bỏ qua không lý do: không gửi', await reason.isVisible());
    await reason.fill('Lý do thử của bác sĩ');
    await reason.press('Enter');
    await page.getByText(/Đã bỏ qua · Không dùng cho thai 3 tháng cuối/).waitFor();
    check('bỏ qua kèm lý do: ký được', await signBtn.isEnabled());
    await shot(page, '10-da-bo-qua');
    await signBtn.click();
    await page.getByText(/Đã ký lúc/).waitFor();
    check('ký xong: khối trạng thái ẩn', (await block.count()) === 0);
    await api('PATCH', '/clinic-settings', { prescriptionPregnancyBlockEnabled: false });

    // (6) Lượt sau nhắc câu trả lời cũ; thuốc đang dùng cũng kiểm
    const v2 = await visit(ha, [C]);
    await goRx(v2);
    await block.waitFor();
    check('lượt sau nhắc lại lần khám trước', has(await block.innerText(), ['Đang mang thai?', `Lần khám ${vi(ago(0))}: đang mang thai.`, 'Vẫn mang thai']), await block.innerText());
    await shot(page, '11-nhac-lan-truoc');
    await btn(block, 'Vẫn mang thai').click();
    await block.getByText(/34 tuần 2 ngày/).waitFor();
    check('thuốc đang dùng ghi rõ lấy từ đơn trước', new RegExp(`Không dùng cho thai 3 tháng cuối: ${DRUG('A')} \\(.+\\)`).test(await text(page)), (await text(page)).slice(0, 1400));
    await shot(page, '12-thuoc-dang-dung');
    await btn(block, 'Đổi').click();
    await btn(block, 'Đang cho con bú').click();
    await btn(block, 'Đổi').waitFor();
    await page.getByText(/Thận trọng khi cho con bú/).first().waitFor();
    check('cho con bú: đổi câu cảnh báo', /Thận trọng khi cho con bú/.test(await text(page)) && /an toàn cho người cho con bú/.test(await text(page)), (await text(page)).slice(0, 1400));
    await shot(page, '13-cho-con-bu');

    // (7) Có hồ sơ thai kỳ thì không hỏi
    const van = await newPatient('Vân');
    await mine('POST', `/patients/${van.id}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ kiểm', openedOn: ago(200), dating: { method: 'LMP', referenceOn: ago(240), referenceDays: null, embryoDay: null }, fetusCount: 1 });
    const v3 = await visit(van, [A]);
    await goRx(v3);
    await block.waitFor();
    check('theo hồ sơ thai kỳ: tuổi thai và dự sinh', has(await block.innerText(), ['Đang mang thai, 34 tuần 2 ngày (3 tháng cuối)', `Theo hồ sơ thai kỳ, dự sinh ${vi(ago(-40))}`, 'Xem hồ sơ thai kỳ']) && (await btn(block, 'Đổi').count()) === 0, await block.innerText());
    const [tab] = await Promise.all([page.context().waitForEvent('page'), btn(block, 'Xem hồ sơ thai kỳ').click()]);
    await tab.getByText('Thai kỳ kiểm').first().waitFor({ timeout: 20000 }).catch(() => {});
    check('nút Xem hồ sơ thai kỳ mở đúng hồ sơ', (await tab.locator('body').innerText()).includes('Thai kỳ kiểm'), tab.url());
    await tab.close();
    await shot(page, '14-theo-ho-so');

    // (8) Bộ mặc định chưa duyệt
    await page.route(/\/consultation$/, async (r) => {
      const res = await r.fetch();
      const json = await res.json();
      json.data.prescription.warnings = [];
      json.data.prescription.pregnancyCheck.defaultRulesPending = true;
      await r.fulfill({ response: res, json });
    });
    await goRx(v3);
    await page.getByText(/chưa duyệt bộ quy tắc mặc định/).waitFor();
    const [cat] = await Promise.all([page.context().waitForEvent('page'), btn(page, 'Xem danh mục').click()]);
    await cat.getByLabel('Tìm quy tắc').waitFor({ timeout: 20000 });
    check('bác sĩ xem được danh mục, không có nút thêm, sửa, cấu hình', (await btn(cat, 'Thêm quy tắc').count()) + (await btn(cat, 'Nhập Excel').count()) + (await btn(cat, 'Sửa').count()) + (await cat.getByText('Chặn ký khi có thuốc chống chỉ định').count()) === 0);
    await cat.close();
    await shot(page, '15-chua-duyet');
    await page.unroute(/\/consultation$/);

    // (9) Nam giới, tắt kiểm, quyền
    const v4 = await visit(await newPatient('Nam', 'male'), [A]);
    await goRx(v4);
    await page.getByText(DRUG('A')).first().waitFor();
    check('người bệnh nam: không hỏi', (await block.count()) === 0);
    await api('PATCH', '/clinic-settings', { prescriptionPregnancyControlEnabled: false });
    await goRx(v3);
    await page.getByText(DRUG('A')).first().waitFor();
    check('tắt kiểm: không còn khối và cảnh báo', (await block.count()) === 0 && !/3 tháng cuối:/.test(await text(page)));
    await api('PATCH', '/clinic-settings', { prescriptionPregnancyControlEnabled: true });
    const statuses = async (token) => [
      (await raw('GET', RULES, undefined, token)).status,
      (await raw('POST', RULES, { label: 'x', names: ['x'], groupCodes: [], trimester1: 'CAUTION', trimester2: null, trimester3: null, breastfeeding: null, source: 'x' }, token)).status,
      (await raw('PATCH', '/clinic-settings', { prescriptionPregnancyBlockEnabled: true }, token)).status,
    ].join();
    check('gọi thẳng máy chủ: bác sĩ, điều dưỡng chỉ xem; lễ tân không xem', (await statuses(doctor.token)) === '200,403,403' && (await statuses(nurse.token)) === '200,403,403' && (await statuses(desk.token)) === '403,403,403', [await statuses(doctor.token), await statuses(nurse.token), await statuses(desk.token)].join(' | '));
    check('điều dưỡng không trả lời thay bác sĩ', (await raw('PUT', `/encounters/${v3}/pregnancy-status`, { status: 'NONE' }, nurse.token)).status === 403);
    const dp = await open(desk.username);
    await dp.goto(`${WEB}/admin/catalog-clinical?pill=pregnancy-drug`);
    await dp.waitForTimeout(1500);
    check('lễ tân: không thấy mục Thuốc cho thai phụ', !(await dp.locator('body').innerText()).includes('Thuốc cho thai phụ'));

    // (10) Xoá quy tắc bằng giao diện
    await ad.goto(`${WEB}/admin/catalog-clinical?pill=pregnancy-drug`);
    await search.fill(`KIEMTP hoạt chất B ${stamp}`);
    await btn(rows.first(), 'Xoá').click();
    await btn(ad, 'Xoá quy tắc').click();
    await ad.getByText('Không có quy tắc nào khớp.').waitFor();
    check('xoá quy tắc phòng khám', !(await api('GET', RULES)).items.some((r) => r.label === ING('B')));
  } catch (e) {
    // Chụp mọi trang đang mở để biết kịch bản dừng ở đâu.
    let n = 0;
    for (const p of browser.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: path.join(OUT, `loi-${++n}.png`) }).catch(() => {});
    throw e;
  } finally {
    const cleanup = async (name, fn) => fn().catch((e) => console.log(`LƯU Ý  chưa dọn được ${name}: ${e.message.slice(0, 160)}`));
    await cleanup('loại phòng khám', () => setSpecialties(originalSpecialties));
    await cleanup('cấu hình', () => api('PATCH', '/clinic-settings', Object.fromEntries(FLAGS.map((k) => [k, before[k]]))));
    for (const r of (await api('GET', RULES).catch(() => ({ items: [] }))).items.filter((x) => x.label.startsWith('KIEMTP'))) await cleanup('quy tắc', () => api('DELETE', `${RULES}/${r.id}?version=${r.version}`));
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
