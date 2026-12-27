/* global require, process, console, document, window, fetch, crypto */
// KIỂM kê đơn theo Thông tư 26/2025 (docs/product/prescription-tt26-plan.md, Đợt 1 và 2) trên Chrome thật qua IP LAN HTTP. UI_AUDIT_PART=1|2 chạy riêng từng đợt.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/prescription-compliance-check.cjs
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const { UI_AUDIT_WEB: WEB, UI_AUDIT_TENANT: TENANT, UI_AUDIT_OUT: OUT } = process.env;
if (!WEB || !TENANT || !OUT) {
  console.error('Thiếu UI_AUDIT_WEB, UI_AUDIT_TENANT hoặc UI_AUDIT_OUT');
  process.exit(2);
}
const PART = process.env.UI_AUDIT_PART;
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
fs.mkdirSync(OUT, { recursive: true });

let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${!ok && detail ? '  → ' + detail : ''}`);
}
const vnDay = (days) => new Date(Date.now() + days * 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 10);
const stamp = Date.now() % 1000000;
const RAW = /PRESCRIPTION_NOT|INTERNAL|VALIDATION|_ERROR|Exception|undefined|\bnull\b/;

(async () => {
  const signIn = async (username, password) => (await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username, password }) })).json()).data.accessToken;
  const admin = await signIn(USER, PASS);
  const api = async (method, url, body, token = admin) => {
    const res = await fetch(`${WEB}/api/v1${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'idempotency-key': crypto.randomUUID() }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(json).slice(0, 400)}`);
    return json.data;
  };
  const first = async (category) => (await api('GET', `/reference-catalog/${category}`)).items[0];
  const doctorName = `kiemtt26.bs.${stamp}`;
  const doctorRole = (await api('GET', '/roles')).items.find((x) => x.name === 'doctor');
  const doctor = await api('POST', '/users', { username: doctorName, password: PASS, fullName: 'KIEMTT26 Trần Minh Khoa', displayName: 'BS. KIEMTT26 Minh Khoa', roleIds: [doctorRole.id] });
  const doctorToken = await signIn(doctorName, PASS);
  const mine = (method, url, body) => api(method, url, body, doctorToken);
  const restore = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    // ------------------------------------------------------------ Dữ liệu
    const sample = (await api('GET', '/drugs?itemType=MEDICINE&limit=1')).items[0];
    const [dosageForm, country, manufacturer] = [(await first('DOSAGE_FORM')).code, (await first('COUNTRY_OF_ORIGIN')).code, (await first('MANUFACTURER')).code];
    const newDrug = (no, name, controlType = 'NORMAL') =>
      api('POST', '/drugs', {
        code: `KIEMTT26${stamp}-${no}`, name: `KIEMTT26 ${name}`, itemType: 'MEDICINE', isBatchManaged: true, baseUnitCode: sample.baseUnitCode, defaultSellPrice: 2000, unitPricingEnabled: false, internalUseOnly: false,
        drugGroupCode: sample.drugGroupCode, routeCode: sample.routeCode, manufacturerCode: manufacturer, controlType, isPrescriptionOnly: true, isSplittable: true, isTraditional: false, doseMode: 'SCHEDULED',
        registrationNumber: `KIEMTT${stamp}${no}`, dosageForm, countryOfOrigin: country, units: [],
        ingredients: sample.ingredients.map((i) => ({ activeIngredientCode: i.activeIngredientCode, strengthValue: i.strengthValue, strengthUnitCode: i.strengthUnitCode })),
      });
    const [amox, para, morphin, seduxen] = [await newDrug(1, 'Amoxicillin 250mg'), await newDrug(2, 'Paracetamol 150mg'), await newDrug(3, 'Morphin 10mg', 'NARCOTIC'), await newDrug(4, 'Diazepam 5mg', 'PSYCHOTROPIC')];
    const warehouse = (await api('GET', '/warehouses')).items[0];
    const receipt = await api('POST', '/inventory/receipts', { warehouseId: warehouse.id, receiptType: 'OPENING_BALANCE', lines: [amox, para, morphin, seduxen].map((d, i) => ({ drugId: d.id, unitCode: d.baseUnitCode, quantity: 500, unitCost: 1000, batchNo: `KTT${stamp}${i}`, expiryDate: '2099-01-01' })) });
    await api('POST', `/inventory/receipts/${receipt.id}/approve`, { version: receipt.version });

    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const visit = async (label, dob, icd10Code, items, extra = {}) => {
      const patient = await api('POST', '/patients', {
        fullName: `KIEMTT26 ${label} ${stamp}`, dob, gender: 'male', phone: '09' + String(Math.floor(10000000 + Math.random() * 89999999)),
        ...(dob < '2008' ? { nationalId: `079${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}` } : {}), ...extra,
      });
      const rec = await api('POST', '/reception/direct', {
        isPriority: false, allowsDeferredPayment: true, receptionTypeCode: receptionType.code, examFormCode: examForm.code, patientId: patient.id, checkedInAt: new Date().toISOString(), doctorId: doctor.id,
        services: [{ examTypeCode: examType.code, examTypeName: 'Khám', examTypePrice: 150000, quantity: 1 }],
      });
      const id = rec.encounterId ?? rec.id;
      const billed = await api('GET', `/billing/invoices/${id}`);
      await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: (billed.invoice ?? billed).version });
      await mine('POST', `/encounters/${id}/start`, { version: (await mine('GET', `/encounters/${id}/consultation`)).encounter.version });
      await mine('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code, type: 'PRIMARY' }] });
      await mine('PUT', `/encounters/${id}/prescription-items`, { items });
      return { id, patientId: patient.id };
    };
    const day = (drug, m, e, days) => ({ drugId: drug.id, doseMode: 'SCHEDULED', doseMorning: m, doseNoon: 0, doseAfternoon: 0, doseEvening: e, durationDays: days, usageTiming: 'AFTER_MEAL' });
    const address = { street: '12 Nguyễn Huệ' };
    // ------------------------------------------------------------ Trình duyệt
    const open = async (username) => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
      const page = await ctx.newPage();
      page.setDefaultTimeout(10000);
      page.errors = [];
      page.on('pageerror', (e) => page.errors.push(e.message));
      await page.addInitScript(() => { window.print = () => { window.printed = [...document.querySelectorAll('.print-area')].map((el) => el.textContent).join('\n'); }; });
      await page.route(/\/config\.json/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
      await page.goto(`${WEB}/login`);
      await page.fill('#username', username);
      await page.fill('#password', PASS);
      await page.press('#password', 'Enter');
      await page.waitForURL((u) => !u.pathname.startsWith('/login'));
      return page;
    };
    /** Lỗi 5xx hoặc mất mạng mở thêm hộp báo sự cố của toàn ứng dụng: đóng để thao tác tiếp. */
    const closeFailure = async (p) => {
      const box = p.getByRole('dialog', { name: /Hệ thống đang gặp sự cố|Chưa kết nối được máy chủ/ });
      if (await box.count()) await box.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    };
    const page = await open(doctorName);
    const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
    const openRx = async (visitOf) => {
      await page.goto(`${WEB}/encounters/${visitOf.id}`);
      await page.getByRole('button', { name: /Kê đơn thuốc/ }).first().click();
      await page.getByRole('button', { name: /^Ký/ }).waitFor();
      await page.waitForTimeout(500);
    };
    const blockList = page.getByRole('alert').filter({ hasText: 'Chưa ký được' });
    const signBtn = page.getByRole('button', { name: /^Ký( \d+)? đơn/ });
    const focusedId = () => page.evaluate(() => document.activeElement?.id ?? '');
    const saved = () => page.waitForResponse((r) => r.request().method() === 'PUT' && /prescription/.test(r.url()));

    if (PART !== '2') {
    const child = await visit('Bé Gia Bảo', vnDay(-34 * 30.5), 'J06.9', [day(amox, 1, 1, 7), { drugId: para.id, doseMode: 'AS_NEEDED', singleDose: 1, quantity: 10, instruction: 'Uống khi sốt trên 38,5 °C.' }], { relativeFullName: 'Trần Thị Lan', relativeRelationship: 'Mẹ' });
    const stomach = await visit('Dạ dày', '1980-05-01', 'K29.7', [day(amox, 1, 0, 45), day(para, 1, 0, 45)], { address });
    const pressure = await visit('Huyết áp', '1970-05-01', 'I10', [day(amox, 1, 0, 60)], { address });
    const special = await visit('Đơn N và H', '1975-05-01', 'K29.7', [day(morphin, 1, 0, 10), day(seduxen, 0, 1, 10)], { address });

    // (1) Trẻ dưới 72 tháng thiếu mọi thứ
    await openRx(child);
    check('trẻ thiếu 4 mục, nút Ký khoá', /còn 4 mục/.test(await blockList.innerText()) && (await signBtn.isDisabled()), await blockList.innerText());
    check('nhắc số giấy phép; bác sĩ không có quyền thì không hiện nút', (await page.getByText('Nhờ quản trị khai giúp').count()) === 1 && (await page.getByRole('button', { name: 'Khai số giấy phép' }).count()) === 0);
    check('ô "Dùng tối đa" trống báo lỗi tại chỗ', (await page.getByText('Nhập số ngày dùng tối đa').count()) === 1);
    await blockList.scrollIntoViewIfNeeded();
    await shot('1-chua-ky-duoc');
    await blockList.getByRole('button', { name: 'Nhập ngay' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Bổ sung thông tin để ký đơn' });
    await dialog.locator('#rx-street').waitFor();
    check('người đưa trẻ điền sẵn từ Người thân', (await dialog.locator('#rx-escort').inputValue()) === 'Trần Thị Lan' && (await dialog.locator('#rx-escort-relation').inputValue()) === 'Mẹ');
    await dialog.locator('#rx-street').press('Enter');
    let text = await dialog.innerText();
    check('Enter khi còn trống: báo đủ ba ô, chưa gửi', ['Chọn tỉnh, thành phố', 'Chọn phường, xã', 'Nhập cân nặng'].every((x) => text.includes(x)), text);
    await shot('2-hop-bo-sung-trong');
    const pick = async (id, query) => {
      await dialog.locator(id).click();
      await dialog.locator(id).fill(query);
      await page.getByRole('option').first().click();
    };
    await pick('#rx-province', 'Hồ Chí Minh');
    await page.waitForTimeout(400);
    await pick('#rx-ward', 'Bến Thành');
    await dialog.locator('#rx-street').fill('12 Nguyễn Trãi');
    await dialog.locator('#rx-weight').fill('13,5');
    await dialog.locator('#rx-escort').click();
    await dialog.locator('#rx-escort').fill('Lê Văn Tám');
    await page.getByRole('option', { name: /Thêm mới/ }).click();
    const target = /\/prescription\/required-info/;
    await page.route(target, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } }) }));
    await dialog.locator('#rx-street').press('Enter');
    await dialog.getByRole('alert').waitFor();
    text = await dialog.innerText();
    check('lỗi 500: báo tiếng Việt, không lộ mã, giữ dữ liệu', !RAW.test(text) && !/Internal/.test(text) && (await dialog.locator('#rx-weight').inputValue()) === '13,5', text);
    await closeFailure(page);
    await page.unroute(target);
    await page.route(target, (r) => r.abort());
    await dialog.getByRole('button', { name: 'Lưu' }).click();
    await page.waitForTimeout(600);
    text = await dialog.innerText();
    check('mất mạng: báo không kết nối được, giữ dữ liệu', /[Kk]hông kết nối/.test(text) && (await dialog.locator('#rx-escort').inputValue()) === 'Lê Văn Tám', text);
    await closeFailure(page);
    await shot('3-hop-bo-sung-loi');
    await page.unroute(target);
    await dialog.getByRole('button', { name: 'Lưu' }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.waitForTimeout(500);
    check('lưu xong còn 1 mục, hiện người đưa trẻ kèm nút Sửa', /còn 1 mục/.test(await blockList.innerText()) && (await page.getByText(/Người đưa trẻ:/).innerText()).includes('Lê Văn Tám'), await blockList.innerText());
    const patient = await api('GET', `/patients/${child.patientId}`);
    const consult = await mine('GET', `/encounters/${child.id}/consultation`);
    check('địa chỉ vào hồ sơ, cân nặng vào sinh hiệu', patient.address?.street === '12 Nguyễn Trãi' && patient.address?.residenceType === 'PERMANENT' && JSON.stringify(consult).includes('"weightGram":13500'));
    await blockList.getByRole('button', { name: 'Tới dòng thuốc' }).click();
    check('"Tới dòng thuốc" đặt con trỏ vào ô Dùng tối đa', /-max-days$/.test(await focusedId()), await focusedId());
    let wait = saved();
    await page.keyboard.type('3');
    await page.keyboard.press('Tab');
    await wait;
    await blockList.waitFor({ state: 'detached' });
    check('đủ thông tin: khung báo mất, nút Ký mở', await signBtn.isEnabled());
    await shot('4-du-thong-tin');
    await signBtn.click();
    await page.getByRole('button', { name: /In đơn|In tất cả/ }).waitFor();
    check('đơn đã ký ghi "tối đa 03"', (await page.getByRole('table', { name: 'Thuốc trong đơn' }).innerText()).includes('tối đa 03'));
    await page.waitForTimeout(1500);
    const sheet = await page.locator('.print-area').first().evaluate((el) => el.textContent);
    check('bản in có tháng tuổi, nơi thường trú, cân nặng, người đưa trẻ, tối đa 03', ['tháng)', 'Nơi thường trú', '12 Nguyễn Trãi', '13,5', 'Họ và tên người đưa trẻ đến khám bệnh, chữa bệnh: Lê Văn Tám', 'tối đa 03', 'Hướng dẫn: Uống sau ăn'].every((x) => sheet.includes(x)), sheet.slice(0, 900));
    await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: path.join(OUT, 'don-tre.pdf'), preferCSSPageSize: true, printBackground: true });
    await page.emulateMedia({ media: 'screen' });

    // (2) Bệnh ngoài danh mục, kê 45 ngày
    await openRx(stomach);
    const apply = page.getByRole('button', { name: 'Đặt 30 ngày' });
    check('45 ngày: báo ở từng dòng thuốc, Ký khoá', (await apply.count()) === 2 && (await signBtn.isDisabled()));
    await shot('5-vuot-30-ngay');
    wait = saved();
    await apply.first().click();
    await wait;
    await blockList.waitFor({ state: 'detached' });
    check('"Đặt 30 ngày" ở thuốc đầu: thuốc theo số ngày chung đổi theo, ký được', (await signBtn.isEnabled()) && (await page.locator('input[id$="-days"]').evaluateAll((els) => els.filter((e) => /^dose-.*(?<!quick)-days$/.test(e.id)).map((e) => e.value))).every((v) => v === '30'));
    await signBtn.click();
    await page.getByRole('button', { name: 'Sửa đơn' }).click();
    const amendDays = page.locator('input[id^="amend-dose-"][id$="-days"]').first();
    await amendDays.fill('45');
    await page.fill('#amend-reason', 'KIEMTT26 thử vượt số ngày');
    await page.getByRole('button', { name: 'Lưu bản đính chính' }).click();
    const amendList = page.getByRole('alert').filter({ hasText: 'Chưa lưu được' });
    await amendList.waitFor();
    check('Sửa đơn vượt số ngày: khung báo thiếu trong hộp, không lộ mã', /chỉ được kê tối đa 30 ngày/.test(await amendList.innerText()) && !RAW.test(await amendList.innerText()));
    await shot('6-sua-don');
    await amendList.getByRole('button', { name: 'Tới dòng thuốc' }).click();
    check('Sửa đơn: "Tới dòng thuốc" vào đúng ô số ngày', /^amend-dose-.*-days$/.test(await focusedId()));
    await amendDays.fill('20');
    await page.getByRole('button', { name: 'Lưu bản đính chính' }).click();
    await page.getByRole('button', { name: 'Lưu bản đính chính' }).waitFor({ state: 'detached' });
    check('Sửa đơn hợp lệ thì lưu được', true);

    // (3) Bệnh trong danh mục, kê 60 ngày
    await openRx(pressure);
    const stable = page.locator('#rx-stable');
    check('60 ngày: hiện ô bệnh ổn định, chưa đánh dấu, Ký khoá', !(await stable.isChecked()) && (await signBtn.isDisabled()));
    check('ô ổn định ghi đúng tên chẩn đoán', !/có biến chứng/.test(await page.locator('label[for="rx-stable"]').innerText()));
    await blockList.getByRole('button', { name: 'Chọn ngay' }).click();
    check('"Chọn ngay" đặt con trỏ vào ô xác nhận', (await focusedId()) === 'rx-stable');
    await page.route(target, (r) => r.abort());
    await stable.click();
    await page.getByRole('alert').filter({ hasText: 'Không kết nối' }).waitFor();
    await closeFailure(page);
    check('mất mạng khi đánh dấu: báo lỗi, ô không giả vờ đã lưu', !(await stable.isChecked()));
    await page.unroute(target);
    await stable.click();
    await blockList.waitFor({ state: 'detached' });
    check('đánh dấu ổn định thì ký được', (await stable.isChecked()) && (await signBtn.isEnabled()));
    await stable.scrollIntoViewIfNeeded();
    await shot('7-benh-on-dinh');

    // (4) Đơn N, H
    await openRx(special);
    // Công tắc kê thuốc gây nghiện, danh sách người được kê và cam kết: narcotic-prescription-check.cjs.
    check('đơn N, H: chưa chọn loại điều trị thì khoá, mỗi loại một mục', (await blockList.getByRole('button', { name: 'Chọn ngay' }).count()) === 2 && (await signBtn.isDisabled()), await blockList.innerText());
    wait = saved();
    await page.locator('#rx-term-N').getByRole('button', { name: 'Cấp tính' }).click();
    await wait;
    await page.getByRole('button', { name: 'Đặt 07 ngày' }).waitFor();
    check('thuốc N cấp tính 10 ngày: báo tối đa 07', (await page.getByText('Bệnh cấp tính: tối đa 07 ngày.').count()) === 1);
    wait = saved();
    await page.locator('#rx-term-H').getByRole('button', { name: 'Cấp tính' }).click();
    await wait;
    await page.getByText('Đúng giới hạn: cấp tính tối đa 10 ngày.').waitFor();
    await page.locator('#rx-term-N').scrollIntoViewIfNeeded();
    await shot('8-don-N-H');
    wait = saved();
    await page.locator('#rx-term-N').getByRole('button', { name: 'Dài ngày' }).click();
    await wait;
    await blockList.getByText(/ung thư/).waitFor();
    check('đơn N dài ngày mà không phải ung thư: vẫn khoá, nêu lý do', await signBtn.isDisabled());
    check('màn khám không có lỗi trang', page.errors.length === 0, page.errors.join(' | '));

    // (5) Danh mục Phụ lục VII
    const adminPage = await open(USER);
    const listUrl = /\/icd10\/long-term-diseases/;
    await adminPage.route(listUrl, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await adminPage.goto(`${WEB}/admin/catalog-clinical`);
    await adminPage.getByRole('button', { name: 'Bệnh được kê trên 30 ngày' }).or(adminPage.getByRole('tab', { name: 'Bệnh được kê trên 30 ngày' })).first().click();
    await adminPage.getByText('Không tải được danh mục bệnh').waitFor({ timeout: 20000 });
    await closeFailure(adminPage);
    await adminPage.unroute(listUrl);
    await adminPage.getByRole('button', { name: 'Thử lại' }).click();
    await adminPage.getByText('Đang hiện 252 trong 252 dòng.').waitFor();
    check('danh mục: lỗi tải có Thử lại, đủ 252 dòng', true);
    await adminPage.screenshot({ path: path.join(OUT, '9-danh-muc.png') });
    await adminPage.fill('#long-term-search', 'tang huyet ap');
    check('tìm không dấu ra Tăng huyết áp', (await adminPage.getByRole('table').innerText()).includes('Tăng huyết áp'));
    await adminPage.fill('#long-term-search', 'zzzz');
    check('không có kết quả thì nói rõ', (await adminPage.getByText('Không tìm thấy bệnh nào').count()) === 1);
    check('màn danh mục không có lỗi trang', adminPage.errors.length === 0, adminPage.errors.join(' | '));
    }

    if (PART !== '1') {
    // (6) Tên trên đơn, đường dùng, thời điểm dùng, thứ tự thuốc
    const settings = await api('GET', '/clinic-settings');
    if (!settings.allowFreeTextPrescriptionEnabled) {
      await api('PATCH', '/clinic-settings', { allowFreeTextPrescriptionEnabled: true });
      restore.push(() => api('PATCH', '/clinic-settings', { allowFreeTextPrescriptionEnabled: false }));
    }
    const toxic = await newDrug(5, 'Tamoxifen 20mg', 'TOXIC');
    const bare = (drug, m, days) => ({ ...day(drug, m, 0, days), usageTiming: undefined });
    const adult = await visit('Nội dung đơn', '1968-06-04', 'K29.7', [bare(amox, 1, 5), { freeTextDrugName: `Siro ho ${stamp}`, doseMode: 'SCHEDULED', doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, durationDays: 5 }, bare(toxic, 1, 5)], { address: { ...address, residenceType: 'TEMPORARY' } });
    await openRx(adult);
    const rows = page.locator('[data-rx-line]');
    const names = async () => (await rows.evaluateAll((els) => els.map((el) => /(Tamoxifen|Amoxicillin|Siro ho)/.exec(el.textContent)[1]))).join(',');
    const stored = async () => (await mine('GET', `/encounters/${adult.id}/consultation`)).prescription.items;
    check('thuốc độc đứng đầu, có nhãn Độc và số thứ tự', (await names()) === 'Tamoxifen,Amoxicillin,Siro ho' && (await rows.first().getByText('Độc', { exact: true }).count()) === 1 && /^1\. /.test(await rows.first().locator('p').first().innerText()), await names());
    const listText = await blockList.innerText();
    check('khung báo: ba thuốc thiếu thời điểm, một thuốc thiếu đường dùng', (listText.match(/chưa chọn thời điểm dùng/g) ?? []).length === 3 && (listText.match(/chưa chọn đường dùng/g) ?? []).length === 1, listText);
    check('thuốc trong danh mục có sẵn đường dùng; thuốc tự do báo "Chọn đường dùng"', (await rows.first().locator('input[id$="-route"]').inputValue()) !== '' && (await rows.nth(2).getByText('Chọn đường dùng').count()) === 1);
    await rows.nth(2).scrollIntoViewIfNeeded();
    await shot('10-thieu-duong-dung');
    await blockList.locator('li', { hasText: 'chưa chọn đường dùng' }).getByRole('button', { name: 'Tới dòng thuốc' }).click();
    check('"Tới dòng thuốc" vào ô Đường dùng', /-route$/.test(await focusedId()), await focusedId());
    await page.keyboard.type('Uống');
    let wait = saved();
    await page.getByRole('option', { name: 'Uống', exact: true }).first().click();
    await wait;
    for (let i = 0; i < 3; i += 1) {
      wait = saved();
      await rows.nth(i).getByRole('button', { name: ['Sau ăn', 'Trước ăn', 'Trước khi ngủ'][i], exact: true }).click();
      await wait;
    }
    await blockList.waitFor({ state: 'detached' });
    check('chọn đủ thì ký được; xem trước ghép đúng câu', (await signBtn.isEnabled()) && /Uống sau ăn · Sáng 1 · 05 ngày/.test(await rows.first().innerText()), await rows.first().innerText());
    // Đổi thứ tự: phím mũi tên và kéo thả
    wait = saved();
    await rows.nth(1).locator('[id$="-grip"]').focus();
    await page.keyboard.press('ArrowDown');
    await wait;
    await page.waitForTimeout(300);
    check('mũi tên xuống đổi chỗ, tay nắm giữ con trỏ, máy chủ lưu đúng thứ tự', (await names()) === 'Tamoxifen,Siro ho,Amoxicillin' && /-grip$/.test(await focusedId()) && /Siro/.test((await stored())[1].drugName), `${await names()} ${await focusedId()}`);
    // Màn cao để mọi dòng cùng nằm trong khung: cuộn giữa lúc kéo làm Chrome bỏ thao tác.
    await page.setViewportSize({ width: 1280, height: 1900 });
    await page.waitForTimeout(300);
    wait = saved();
    await rows.nth(2).locator('[id$="-grip"]').dragTo(rows.nth(1));
    await wait;
    check('kéo thả đổi chỗ', (await names()) === 'Tamoxifen,Amoxicillin,Siro ho', await names());
    await rows.nth(1).locator('[id$="-grip"]').dragTo(rows.first());
    await page.waitForTimeout(400);
    check('không kéo được thuốc thường lên trên thuốc độc', (await names()) === 'Tamoxifen,Amoxicillin,Siro ho', await names());
    await page.setViewportSize({ width: 1280, height: 900 });
    // Hướng dẫn thêm: Enter về ô tìm thuốc; lỗi lưu thì báo, giữ nội dung
    const extra = rows.nth(1).locator('input[id$="-instruction"]');
    const itemsUrl = /\/prescription-items$/;
    await page.route(itemsUrl, (r) => r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { code: 'VALIDATION_ERROR', message: 'Đường dùng đã chọn không có trong danh mục.' } }) }));
    await extra.fill('Uống nhiều nước');
    await extra.press('Enter');
    const saveAlert = page.getByRole('alert').filter({ hasText: 'Chưa lưu được đơn nháp' });
    await saveAlert.waitFor();
    check('lưu nháp lỗi: báo ngay trong đơn, giữ nội dung, không lộ mã', !RAW.test(await saveAlert.innerText()) && (await extra.inputValue()) === 'Uống nhiều nước', await saveAlert.innerText());
    await page.unroute(itemsUrl);
    wait = saved();
    await page.getByRole('button', { name: 'Lưu đơn nháp' }).click();
    await wait;
    await saveAlert.waitFor({ state: 'detached' });
    await page.waitForTimeout(400);
    await rows.first().scrollIntoViewIfNeeded();
    await shot('11-dong-thuoc');
    // Lưu thành đơn mẫu
    await page.getByRole('button', { name: 'Đơn mẫu' }).click();
    await page.getByRole('button', { name: 'Lưu đơn hiện tại thành mẫu mới' }).click();
    await page.fill('#template-name', `KIEMTT26 mẫu ${stamp}`);
    await page.press('#template-name', 'Enter');
    await page.locator('#template-name').waitFor({ state: 'detached' });
    const template = (await api('GET', '/prescription-templates')).items.find((x) => x.name === `KIEMTT26 mẫu ${stamp}`);
    check('đơn mẫu giữ thứ tự, thời điểm, hướng dẫn thêm', template?.items.map((i) => i.usageTiming).join() === 'AFTER_MEAL,BEFORE_MEAL' && template.items[1].instruction === 'Uống nhiều nước', JSON.stringify(template?.items));
    // Mẫu in: lưu bản mẫu đổi khuyến cáo còn 3 ngày rồi in thật
    const saveTemplate = async (patch) => {
      const now = (await api('GET', '/print-templates')).items.find((x) => x.documentType === 'PRESCRIPTION' && x.isDefault);
      const config = { ...now.config, prescriptionInfo: { ...now.config.prescriptionInfo, ...patch } };
      return { now, res: now.id ? await api('PATCH', `/print-templates/${now.id}`, { version: now.version, config }) : await api('POST', '/print-templates', { documentType: 'PRESCRIPTION', name: 'KIEMTT26 Đơn thuốc', paperSize: now.paperSize, config, isDefault: true }) };
    };
    const changed = await saveTemplate({ purchaseWithinDays: 3, showWeight: false });
    restore.push(async () => {
      if (changed.now.id) await saveTemplate({ purchaseWithinDays: changed.now.config.prescriptionInfo.purchaseWithinDays, showWeight: changed.now.config.prescriptionInfo.showWeight });
      else await api('DELETE', `/print-templates/${changed.res.id}`, { version: changed.res.version });
    });
    await openRx(adult);
    await signBtn.click();
    await page.getByRole('button', { name: /In đơn|In tất cả/ }).waitFor();
    const signedText = await page.getByRole('table', { name: 'Thuốc trong đơn' }).innerText();
    check('bảng đơn đã ký: tên trên đơn và câu hướng dẫn', / \(KIEMTT26 Tamoxifen[^)]*\)/.test(signedText) && signedText.includes('Uống sau ăn') && signedText.includes('Uống trước ăn. Uống nhiều nước'), signedText);
    await page.waitForTimeout(1500);
    const sheet = await page.locator('.print-area').first().evaluate((el) => el.textContent);
    check('bản in đủ mục theo Phụ lục I, dùng cấu hình vừa lưu', ['Mã đơn thuốc', 'Họ tên: ', 'Số định danh cá nhân: ', 'Nơi tạm trú', 'Hướng dẫn: Uống trước ăn. Uống nhiều nước', '05 ', 'Nên mua thuốc trong 03 ngày', 'Bác sỹ khám bệnh', '(Ký, ghi rõ họ tên)', '- Khám bệnh lại xin mang theo đơn này.', '- Số điện thoại liên hệ: 09'].every((x) => sheet.includes(x)) && !sheet.includes('Họ và tên người đưa trẻ') && !/undefined|null/.test(sheet), sheet);
    await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: path.join(OUT, 'don-nguoi-lon.pdf'), preferCSSPageSize: true, printBackground: true });
    await page.emulateMedia({ media: 'screen' });
    await page.getByRole('button', { name: 'Sửa đơn' }).click();
    await page.locator('[id^="amend-dose-"][id$="-route"]').first().waitFor();
    await shot('12-sua-don');
    check('màn khám không có lỗi trang (đợt 2)', page.errors.length === 0, page.errors.join(' | '));
    // Màn cấu hình mẫu in và đơn mẫu
    const config = await open(USER);
    await config.setViewportSize({ width: 1440, height: 1000 });
    await config.goto(`${WEB}/admin/print-templates`);
    await config.getByText('Đơn thuốc', { exact: true }).first().click();
    const daysInput = config.locator('#pt-rx-purchaseWithinDays');
    await daysInput.waitFor();
    check('mẫu in: 8 mục bắt buộc bị khoá', (await config.getByText('Bắt buộc', { exact: true }).count()) === 8 && (await config.locator('input[type=checkbox][disabled][aria-label$="luôn in"]').count()) === 8);
    await daysInput.fill('9');
    check('số ngày ngoài 1–5: báo lỗi, xem trước giữ giá trị cũ', (await config.getByText('Nên mua thuốc trong 03 ngày').count()) >= 1 && (await daysInput.getAttribute('class')).includes('rose'));
    await daysInput.fill('2');
    check('đổi số ngày: xem trước đổi theo', (await config.getByText('Nên mua thuốc trong 02 ngày').count()) >= 1);
    await daysInput.scrollIntoViewIfNeeded();
    await config.screenshot({ path: path.join(OUT, '13-mau-in.png') });
    await config.goto(`${WEB}/admin/prescription-templates`);
    await config.waitForTimeout(1500);
    await config.screenshot({ path: path.join(OUT, '14-don-mau.png') });
    check('màn cấu hình không có lỗi trang', config.errors.length === 0, config.errors.join(' | '));
    if (template) await api('PATCH', `/prescription-templates/${template.id}`, { version: template.version, isActive: false });
    }
  } catch (err) {
    failed++;
    console.log('LỖI  dừng giữa chừng → ' + String(err.message).slice(0, 700));
    for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: path.join(OUT, `dung-${i}.png`) }).catch(() => undefined);
  } finally {
    await browser.close();
    for (const undo of restore.reverse()) await undo().catch((e) => check('trả lại cấu hình', false, e.message));
    const accounts = (await api('GET', `/users?limit=100&q=${doctorName}`)).items.filter((u) => u.username?.startsWith('kiemtt26.bs.') && u.isActive);
    for (const u of accounts) await api('PATCH', `/users/${u.id}`, { isActive: false, version: u.version }).catch((e) => check('khoá bác sĩ tạm', false, e.message));
  }
  console.log(failed === 0 ? 'TẤT CẢ ĐẠT' : `${failed} LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})();
