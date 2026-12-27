/* global require, process, console, document, window, fetch, crypto, Buffer */
// KIỂM đơn “N” trên Chrome thật qua IP LAN HTTP (docs/product/prescription-tt26-plan.md, Đợt 3 lát 3): điều kiện ký, đợt, cam kết, ba liên, đính chính.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/narcotic-prescription-check.cjs
// Công tắc và danh sách người được kê sửa ngay trên màn “Loại đơn thuốc”, xong trả lại như cũ.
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
const vnDay = (days) => new Date(Date.now() + days * 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 10);
const vi = (iso) => iso.split('-').reverse().join('/');
const stamp = Date.now() % 1000000;
const RAW = /PRESCRIPTION_|NARCOTIC_|INTERNAL|VALIDATION|_ERROR|Exception|undefined|\bnull\b/;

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
  const doctor = await api('POST', '/users', { username: doctorName, password: PASS, fullName: 'KIEMTT26 Phạm Minh Đức', displayName: 'BS. KIEMTT26 Minh Đức', licenseNo: `${stamp}/HCM-CCHN`, roleIds: [doctorRole.id] });
  const doctorToken = await signIn(doctorName, PASS);
  const mine = (method, url, body) => api(method, url, body, doctorToken);

  const CONFIG = '/clinic-settings/narcotic-prescription';
  const before = await api('GET', CONFIG);
  await api('PUT', CONFIG, { enabled: false, addUserIds: [], removeUserIds: [] });

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    // ------------------------------------------------------------ Dữ liệu
    const sample = (await api('GET', '/drugs?itemType=MEDICINE&limit=1')).items[0];
    const [dosageForm, country, manufacturer] = [(await first('DOSAGE_FORM')).code, (await first('COUNTRY_OF_ORIGIN')).code, (await first('MANUFACTURER')).code];
    const newDrug = (no, name, controlType = 'NORMAL') =>
      api('POST', '/drugs', {
        code: `KIEMTN${stamp}-${no}`, name: `KIEMTT26 ${name} ${stamp}`, itemType: 'MEDICINE', isBatchManaged: true, baseUnitCode: sample.baseUnitCode, defaultSellPrice: 2000, unitPricingEnabled: false, internalUseOnly: false,
        drugGroupCode: sample.drugGroupCode, routeCode: sample.routeCode, manufacturerCode: manufacturer, controlType, isPrescriptionOnly: true, isSplittable: true, isTraditional: false, doseMode: 'SCHEDULED',
        registrationNumber: `KIEMTN${stamp}${no}`, dosageForm, countryOfOrigin: country, units: [],
        ingredients: sample.ingredients.map((i) => ({ activeIngredientCode: i.activeIngredientCode, strengthValue: i.strengthValue, strengthUnitCode: i.strengthUnitCode })),
      });
    const [morphin, para] = [await newDrug(1, 'Morphin 10mg', 'NARCOTIC'), await newDrug(2, 'Panadol 500mg')];
    const warehouse = (await api('GET', '/warehouses')).items[0];
    const receipt = await api('POST', '/inventory/receipts', { warehouseId: warehouse.id, receiptType: 'OPENING_BALANCE', lines: [morphin, para].map((d, i) => ({ drugId: d.id, unitCode: d.baseUnitCode, quantity: 500, unitCost: 1000, batchNo: `KTN${stamp}${i}`, expiryDate: '2099-01-01' })) });
    await api('POST', `/inventory/receipts/${receipt.id}/approve`, { version: receipt.version });
    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const visit = async (label, icd10Code, items) => {
      const patient = await api('POST', '/patients', {
        fullName: `KIEMTT26 ${label} ${stamp}`, dob: '1963-03-12', gender: 'male', phone: '09' + String(Math.floor(10000000 + Math.random() * 89999999)), nationalId: `079${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`,
        address: { street: '15 Lý Thường Kiệt' }, relativeFullName: 'KIEMTT26 Trần Thị Lan', relativeRelationship: 'Vợ',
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
      return { id, patient };
    };
    const day = (drug, m, e, days) => ({ drugId: drug.id, doseMode: 'SCHEDULED', doseMorning: m, doseNoon: 0, doseAfternoon: 0, doseEvening: e, durationDays: days, usageTiming: 'AFTER_MEAL' });
    const cancer = await visit('Ung thư', 'C34.9', [day(morphin, 1, 1, 30), day(para, 1, 1, 10)]);
    const pain = await visit('Đau cấp', 'K29.7', [day(morphin, 1, 0, 5)]);
    const plain = await visit('Đơn thường', 'K29.7', [day(para, 1, 0, 5)]);

    // ------------------------------------------------------------ Trình duyệt
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    // Thay hộp in bằng ảnh chụp mã trang đúng lúc in, để dựng lại thành PDF.
    await ctx.addInitScript(() => {
      window.prints = [];
      window.print = () => window.prints.push(document.documentElement.outerHTML);
    });
    const errors = [];
    const openAs = async (context, username) => {
      const p = await context.newPage();
      p.setDefaultTimeout(10000);
      p.on('pageerror', (e) => errors.push(e.message));
      await p.goto(`${WEB}/login`);
      await p.locator('input[autocomplete="username"], #username').first().fill(username);
      await p.locator('input[type="password"]').first().fill(PASS);
      await p.keyboard.press('Enter');
      await p.waitForURL((u) => !u.pathname.startsWith('/login'));
      return p;
    };
    const page = await openAs(ctx, doctorName);
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    await adminCtx.addInitScript(() => {
      window.prints = [];
      window.print = () => window.prints.push(document.documentElement.outerHTML);
    });
    const admin1 = await openAs(adminCtx, USER);

    const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
    const closeFailure = async (p = page) => {
      const box = p.getByRole('dialog', { name: /Hệ thống đang gặp sự cố|Hệ thống tạm thời chưa dùng được|Chưa kết nối được máy chủ/ });
      await p.waitForTimeout(300);
      if (await box.count()) await box.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    };
    const openRx = async (v) => {
      await page.goto(`${WEB}/encounters/${v.id}`);
      await page.getByRole('button', { name: /Kê đơn thuốc/ }).first().click();
      await page.getByRole('button', { name: 'Ký đơn' }).waitFor();
      await page.waitForTimeout(500);
    };
    const blockList = page.getByRole('alert').filter({ hasText: 'Chưa ký được' });
    const signBtn = page.getByRole('button', { name: 'Ký đơn' });
    const saved = () => page.waitForResponse((r) => r.request().method() === 'PUT' && /prescription/.test(r.url()));
    /** Chờ lần in kế tiếp, trả chữ của từng tờ và dựng PDF. */
    const nextPrint = async (action, file, p = page) => {
      await p.evaluate(() => (window.prints = []));
      await action();
      // Phòng khám có nhiều khổ giấy thì phải chọn khổ trước.
      const paperDialog = p.getByRole('dialog').filter({ hasText: 'Chọn khổ giấy' });
      await p.waitForTimeout(300);
      if (await paperDialog.count()) await paperDialog.getByRole('button', { name: 'In', exact: true }).click();
      await p.waitForFunction(() => window.prints.length > 0);
      const html = await p.evaluate(() => window.prints[0]);
      const paper = await browser.newPage();
      await paper.goto(`${WEB}/login`);
      await paper.setContent(html.replace(/<script[\s\S]*?<\/script>/g, ''));
      const sheets = await paper.locator('.print-sheet').evaluateAll((els) => els.map((el) => el.textContent));
      await paper.pdf({ path: path.join(OUT, `${file}.pdf`), preferCSSPageSize: true, printBackground: true });
      await paper.close();
      return sheets;
    };

    // (1) Chưa bật, rồi không có trong danh sách
    await openRx(cancer);
    let text = await blockList.innerText();
    check('chưa bật: nêu tên thuốc, "cần xử lý", Ký khoá', /cần xử lý/.test(text) && /Morphin.*phòng khám chưa bật kê đơn thuốc gây nghiện/.test(text) && (await signBtn.isDisabled()) && !RAW.test(text), text);
    check('nhãn N trên dòng thuốc dù chưa bật mã chuẩn', (await page.locator('[data-rx-line]').first().getByLabel(/Đơn loại N/).count()) === 1 && (await page.locator('[data-rx-line]').nth(1).getByLabel(/Đơn loại/).count()) === 0);
    await blockList.scrollIntoViewIfNeeded();
    await shot('1-chua-bat');
    // Màn cấu hình: bật công tắc
    const configUrl = /\/clinic-settings\/narcotic-prescription$/;
    await admin1.route(configUrl, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await admin1.goto(`${WEB}/admin/system-config`);
    await admin1.getByRole('button', { name: 'Loại đơn thuốc' }).or(admin1.getByRole('tab', { name: 'Loại đơn thuốc' })).first().click();
    await admin1.getByText('Không tải được cấu hình đơn “N”.').waitFor({ timeout: 20000 });
    await closeFailure(admin1);
    check('cấu hình tải lỗi: báo riêng, bảng phân loại vẫn dùng được', (await admin1.getByRole('table', { name: 'Loại đơn thuốc' }).count()) === 1);
    await admin1.unroute(configUrl);
    await admin1.getByRole('button', { name: 'Thử lại' }).click();
    const toggle = admin1.getByRole('checkbox', { name: 'Được kê đơn “N”' });
    const saveBtn = admin1.getByRole('button', { name: 'Lưu cấu hình' });
    const people = admin1.getByRole('table', { name: 'Người được kê đơn “N”' });
    await people.waitFor();
    check('cấu hình: đang tắt, chưa sửa thì chưa lưu được', !(await toggle.isChecked()) && (await saveBtn.isDisabled()));
    text = await admin1.getByRole('table', { name: 'Số liên khi in' }).innerText();
    check('số liên: đơn N, H 3 liên có tên', (text.match(/Lưu tại phòng khám; Lưu hồ sơ bệnh án; Nơi cấp, bán thuốc/g) ?? []).length === 2, text);
    await toggle.check({ force: true });
    await admin1.route(configUrl, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
    await saveBtn.click();
    await admin1.getByRole('alert').first().waitFor();
    await closeFailure(admin1);
    check('cấu hình lưu lỗi: báo tại chỗ, giữ thay đổi', (await toggle.isChecked()) && (await admin1.getByText('Có thay đổi chưa lưu.').count()) === 1 && !RAW.test(await admin1.locator('main').innerText()));
    await admin1.unroute(configUrl);
    await saveBtn.click();
    await admin1.getByText('Đã lưu. Áp dụng cho đơn ký từ bây giờ.').waitFor();
    await openRx(cancer);
    text = await blockList.innerText();
    check('không có trong danh sách: nêu rõ', /tài khoản của bạn chưa được phép kê thuốc gây nghiện/.test(text), text);
    // Màn cấu hình: thêm người, in danh sách chữ ký mẫu
    const personRow = people.getByRole('row').filter({ hasText: `${stamp}/HCM-CCHN` });
    const addDialog = admin1.getByRole('dialog', { name: 'Thêm người được kê đơn “N”' });
    const printList = admin1.getByRole('button', { name: 'In danh sách chữ ký mẫu' });
    const addPerson = async () => {
      await admin1.getByRole('button', { name: 'Thêm người' }).click();
      await addDialog.locator('#narcotic-prescriber-search').fill('zzzz');
      const none = (await addDialog.getByText('Không tìm thấy ai.').count()) === 1;
      await addDialog.locator('#narcotic-prescriber-search').fill(`minh duc ${stamp}`);
      return none;
    };
    const none = await addPerson();
    await admin1.screenshot({ path: path.join(OUT, '10-them-nguoi.png') });
    await addDialog.getByRole('checkbox').first().check();
    await addDialog.locator('#narcotic-prescriber-search').press('Enter');
    check('thêm người: tìm không dấu, Enter để thêm, chưa lưu thì chưa in được', none && (await personRow.count()) === 1 && (await printList.isDisabled()));
    await personRow.getByRole('button', { name: /^Bỏ/ }).click();
    check('bỏ người vừa thêm thì về như cũ', (await personRow.count()) === 0 && (await saveBtn.isDisabled()));
    await addPerson();
    await addDialog.getByRole('checkbox').first().check();
    await addDialog.getByRole('button', { name: 'Thêm 1 người' }).click();
    await saveBtn.click();
    await admin1.getByText('Đã lưu. Áp dụng cho đơn ký từ bây giờ.').waitFor();
    await admin1.screenshot({ path: path.join(OUT, '11-cau-hinh.png') });
    await admin1.setViewportSize({ width: 2560, height: 1300 });
    await admin1.screenshot({ path: path.join(OUT, '11b-man-27.png') });
    const list = await nextPrint(() => printList.click(), 'chu-ky-mau', admin1);
    check('in danh sách chữ ký mẫu: một tờ, có tên và số giấy phép', list.length === 1 && /Danh sách chữ ký mẫu/.test(list[0]) && list[0].includes('BS. KIEMTT26 Minh Đức') && list[0].includes(`${stamp}/HCM-CCHN`) && /Người đứng đầu cơ sở\(Ký, đóng dấu, ghi rõ họ tên\)/.test(list[0]), list.join('|'));

    // (2) Đợt điều trị
    await openRx(cancer);
    text = await blockList.innerText();
    check('còn thiếu cam kết và loại điều trị', /còn 2 mục cần bổ sung/.test(text) && /Lập cam kết/.test(text) && /Chọn ngay/.test(text), text);
    await blockList.scrollIntoViewIfNeeded();
    await shot('2-thieu-hai-muc');
    let wait = saved();
    await page.locator('#rx-term-N').getByRole('button', { name: 'Dài ngày' }).click();
    await wait;
    const table = page.locator('#rx-term-N table');
    await table.waitFor();
    text = await table.innerText();
    check('bảng ba đợt, mỗi đợt 10 ngày 20 đơn vị', (text.match(/Đợt \d/g) ?? []).length === 3 && (text.match(/\b20 /g) ?? []).length === 3 && text.includes(vi(vnDay(0))) && text.includes(vi(vnDay(29))), text);
    await page.getByRole('button', { name: 'Đặt lại ngày' }).click();
    const dateDialog = page.getByRole('dialog', { name: 'Đặt lại ngày bắt đầu' });
    await dateDialog.locator('#rx-narcotic-start').fill(vi(vnDay(6)));
    await dateDialog.locator('#rx-narcotic-start').press('Enter');
    check('ngày bắt đầu quá 5 ngày: báo khoảng hợp lệ, hộp còn mở', /Chọn từ .* đến /.test(await dateDialog.innerText()));
    await dateDialog.locator('#rx-narcotic-start').fill(vi(vnDay(1)));
    await shot('3-dat-lai-ngay');
    const infoUrl = /\/prescription\/required-info$/;
    await page.route(infoUrl, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
    await dateDialog.locator('#rx-narcotic-start').press('Enter');
    await dateDialog.getByRole('alert').waitFor();
    await closeFailure();
    check('lưu ngày lỗi: báo trong hộp, giữ ngày đã chọn', (await dateDialog.locator('#rx-narcotic-start').inputValue()) === vi(vnDay(1)) && !RAW.test(await dateDialog.innerText()));
    await page.unroute(infoUrl);
    await dateDialog.getByRole('button', { name: 'Lưu', exact: true }).click();
    await dateDialog.waitFor({ state: 'detached' });
    check('đợt dời theo ngày đã đặt', (await table.innerText()).includes(vi(vnDay(30))), await table.innerText());

    // (3) Cam kết
    const commitUrl = /\/prescription\/narcotic-commitment$/;
    const dialog = page.getByRole('dialog', { name: 'Cam kết sử dụng thuốc gây nghiện' });
    await page.route(commitUrl, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await blockList.getByRole('button', { name: 'Lập cam kết' }).click();
    await dialog.getByText('Không tải được thông tin cam kết.').waitFor({ timeout: 20000 });
    await closeFailure();
    await page.unroute(commitUrl);
    await dialog.getByRole('button', { name: 'Thử lại' }).click();
    const value = (id) => dialog.locator(id).inputValue();
    await dialog.locator('#commit-name').waitFor();
    check('tải lỗi có Thử lại; điền sẵn từ hồ sơ', (await value('#commit-name')) === cancer.patient.fullName && /^079\d{9}$/.test(await value('#commit-id-no')) && /15 Lý Thường Kiệt/.test(await value('#commit-address')) && (await value('#commit-date')) === vi(vnDay(0)));
    await dialog.locator('#commit-phone').fill('0900 000 002');
    await dialog.getByRole('button', { name: 'Người đại diện' }).click();
    check('người đại diện: lấy người thân, số giấy tờ để trống', (await value('#commit-name')) === 'KIEMTT26 Trần Thị Lan' && (await value('#commit-id-no')) === '');
    await dialog.getByRole('button', { name: 'In 2 bản' }).click();
    check('thiếu số giấy tờ: báo tại ô, chưa in', (await dialog.getByText('Nhập số CCCD hoặc hộ chiếu').count()) === 1 && (await page.evaluate(() => window.prints.length)) === 0);
    await dialog.getByRole('button', { name: 'Người bệnh', exact: true }).click();
    check('đổi lại người bệnh: giữ số điện thoại đã sửa', (await value('#commit-phone')) === '0900 000 002');
    let sheets = await nextPrint(() => dialog.getByRole('button', { name: 'In 2 bản' }).click(), 'cam-ket');
    check('in đúng 2 bản, đủ 5 điều, đúng người và thuốc', sheets.length === 2 && sheets.every((s) => s.includes(cancer.patient.fullName) && s.includes(cancer.patient.patientCode) && /Tôi xin hoàn toàn chịu trách nhiệm/.test(s) && /gây nghiện [^:]*KIEMTT26|gây nghiện [^:]+:/.test(s) && !RAW.test(s)), sheets[0]);
    check('in xong hộp còn nguyên', (await value('#commit-phone')) === '0900 000 002');
    await dialog.locator('input[type="file"]').setInputFiles({ name: 'loi.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
    check('tệp sai loại: báo tại chỗ', (await dialog.getByText('Chỉ nhận ảnh JPG, PNG').count()) === 1);
    await dialog.locator('input[type="file"]').setInputFiles({ name: 'ban ky.pdf', mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n%${stamp}\n%%EOF`) });
    await dialog.getByText(/Cam kết thuốc gây nghiện .*\.pdf/).waitFor();
    await dialog.locator('#commit-received').check();
    await shot('4-cam-ket');
    let uploads = 0;
    page.on('request', (r) => (uploads += r.method() === 'POST' && /\/patients\/[^/]+\/documents$/.test(r.url()) ? 1 : 0));
    await page.route(commitUrl, (r) => (r.request().method() === 'PUT' ? r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }) : r.continue()));
    await dialog.locator('#commit-name').press('Enter');
    await dialog.getByRole('alert').waitFor();
    await closeFailure();
    check('lưu lỗi: báo trong hộp, giữ dữ liệu', (await value('#commit-phone')) === '0900 000 002' && (await dialog.locator('#commit-received').isChecked()));
    await page.unroute(commitUrl);
    await dialog.getByRole('button', { name: 'Lưu cam kết' }).click();
    await dialog.waitFor({ state: 'detached' });
    check('lưu lại không tải tệp lần hai', uploads === 1, String(uploads));
    const files = (await mine('GET', `/patients/${cancer.patient.id}/documents`)).items;
    check('bản đã ký có ở Hình ảnh & Tài liệu', files.some((f) => /^Cam kết thuốc gây nghiện/.test(f.displayName)), JSON.stringify(files.map((f) => f.displayName)));
    await page.getByText('Đã có cam kết sử dụng thuốc gây nghiện').waitFor();
    await blockList.waitFor({ state: 'detached' });
    check('đủ điều kiện: ký được, nêu số tờ', (await signBtn.isEnabled()) && (await page.getByText('Khi ký, đơn tách thành 2 tờ: đơn thường (1 thuốc) và đơn “N” (1 thuốc).').count()) === 1);
    await signBtn.scrollIntoViewIfNeeded();
    await shot('5-san-sang-ky');
    await page.setViewportSize({ width: 2560, height: 1300 });
    await shot('5b-man-27');
    await page.setViewportSize({ width: 1280, height: 900 });
    sheets = await nextPrint(() => page.getByRole('button', { name: 'In lại' }).click(), 'cam-ket-in-lai');
    check('In lại: 2 bản có số giấy tờ', sheets.length === 2 && /079\d{9}/.test(sheets[0]));
    await page.getByRole('button', { name: 'Xem', exact: true }).click();
    await dialog.getByText(/Cam kết thuốc gây nghiện .*\.pdf/).waitFor();
    check('Xem: hiện lại tệp và ô đã nhận', await dialog.locator('#commit-received').isChecked());
    await dialog.getByRole('button', { name: 'Huỷ' }).click();

    // (4) Ký và in
    await signBtn.click();
    await page.getByRole('button', { name: 'Sửa đơn' }).waitFor();
    await page.waitForTimeout(500);
    check('đã ký: tổng 2 tờ, 4 liên; tờ N 3 đợt', (await page.getByRole('button', { name: /In tất cả \(2 tờ, 4 liên\)/ }).count()) === 1 && (await page.getByText(/Thuốc gây nghiện · 1 thuốc · 3 đợt/).count()) === 1 && (await page.getByText('3 liên', { exact: true }).count()) === 1);
    await page.getByRole('button', { name: 'Sửa đơn' }).scrollIntoViewIfNeeded();
    await shot('6-da-ky');
    sheets = await nextPrint(() => page.getByRole('button', { name: /In tất cả/ }).click(), 'don');
    const n = sheets.filter((s) => /Đơn thuốc “N”/.test(s));
    check('in tất cả: 1 tờ thường, 3 liên đơn N đúng tên liên', sheets.length === 4 && n.length === 3 && ['Liên 1: Lưu tại phòng khám', 'Liên 2: Lưu hồ sơ bệnh án', 'Liên 3: Nơi cấp, bán thuốc'].every((l, i) => n[i].includes(l)) && !/Liên \d/.test(sheets[0]), sheets.join('\n---\n').slice(0, 900));
    check('đơn N in đủ ba đợt và câu dặn lĩnh thuốc', (n[0].match(/Đợt \d: Từ ngày/g) ?? []).length === 3 && /Đợt 2 và đợt 3 lĩnh thuốc trước ngày bắt đầu từ 1 đến 3 ngày/.test(n[0]) && /Sáu mươi/.test(n[0]), n[0]);
    const strip = page.locator('div', { hasText: /^Cam kết sử dụng thuốc gây nghiện/ }).last().locator('xpath=ancestor::div[.//button][1]');
    sheets = await nextPrint(() => strip.getByRole('button', { name: 'In', exact: true }).first().click(), 'cam-ket-da-ky');
    check('in cam kết sau ký: chỉ có 2 bản cam kết, không lẫn đơn', sheets.length === 2 && sheets.every((s) => !/Đơn thuốc “N”/.test(s)));

    // (5) Dài ngày mà không phải ung thư
    await openRx(pain);
    wait = saved();
    await page.locator('#rx-term-N').getByRole('button', { name: 'Dài ngày' }).click();
    await wait;
    await blockList.getByRole('button', { name: 'Đổi sang Cấp tính' }).waitFor();
    await blockList.scrollIntoViewIfNeeded();
    await shot('7-khong-phai-ung-thu');
    wait = saved();
    await blockList.getByRole('button', { name: 'Đổi sang Cấp tính' }).click();
    await wait;
    await page.waitForTimeout(500);
    check('bấm nút thì đổi sang cấp tính, hết báo', (await page.locator('#rx-term-N').getByRole('button', { name: 'Cấp tính' }).getAttribute('aria-pressed')) === 'true' && !/ung thư/.test(await blockList.innerText()));

    // (6) Đính chính thêm thuốc gây nghiện vào đơn đã ký
    await openRx(plain);
    await signBtn.click();
    await page.getByRole('button', { name: 'Sửa đơn' }).click();
    const picker = page.getByPlaceholder(/^Gõ tên thuốc/).last();
    await picker.fill(`Morphin 10mg ${stamp}`);
    await page.getByText(`KIEMTT26 Morphin 10mg ${stamp}`).last().click();
    await page.locator('input[id^="amend-dose-"][id$="-doseEvening"]').last().fill('1');
    await page.locator('.fixed').getByRole('button', { name: 'Sau ăn', exact: true }).last().click();
    await page.fill('#amend-reason', 'KIEMTT26 thêm thuốc');
    await page.getByRole('button', { name: 'Lưu bản đính chính' }).click();
    const amendList = page.getByRole('alert').filter({ hasText: 'Chưa lưu được' });
    await amendList.waitFor();
    await shot('8-dinh-chinh');
    await page.locator('#amend-rx-term-N').getByRole('button', { name: 'Cấp tính' }).click();
    await amendList.getByRole('button', { name: 'Lập cam kết' }).click();
    await dialog.locator('#commit-name').waitFor();
    await dialog.getByRole('button', { name: 'Lưu cam kết' }).click();
    check('đơn đã ký: phải đánh dấu đã nhận mới lưu', (await dialog.getByText('Đơn đã ký nên phải đánh dấu ô này mới lưu được.').count()) === 1);
    await shot('9-cam-ket-dinh-chinh');
    await dialog.locator('#commit-received').check();
    await dialog.getByRole('button', { name: 'Lưu cam kết' }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'Lưu bản đính chính' }).click();
    await page.getByRole('button', { name: 'Lưu bản đính chính' }).waitFor({ state: 'detached' });
    await page.getByText(/Thuốc gây nghiện · 1 thuốc/).waitFor();
    check('đính chính xong có thêm tờ N', true);
    check('không có lỗi trang', errors.length === 0, errors.join(' | '));
  } catch (err) {
    failed++;
    console.log('LỖI  dừng giữa chừng → ' + String(err.message).slice(0, 700));
    for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await p.screenshot({ path: path.join(OUT, `dung-${i}.png`) }).catch(() => undefined);
  } finally {
    await browser.close();
    await api('PUT', CONFIG, { enabled: before.enabled, addUserIds: [], removeUserIds: [doctor.id] });
    const accounts = (await api('GET', `/users?limit=100&q=${doctorName}`)).items.filter((u) => u.username?.startsWith('kiemtt26.bs.') && u.isActive);
    for (const u of accounts) await api('PATCH', `/users/${u.id}`, { isActive: false, version: u.version }).catch((e) => check('khoá bác sĩ tạm', false, e.message));
  }
  console.log(failed === 0 ? 'TẤT CẢ ĐẠT' : `${failed} LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})();
