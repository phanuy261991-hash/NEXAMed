/* global require, process, console, document, window, fetch, crypto */
// KIỂM sổ thuốc nhận lại trên Chrome thật qua IP LAN HTTP (docs/product/prescription-tt26-plan.md, Đợt 3 lát 6): tìm đơn, nhận lại, biên bản in, ghi đã huỷ, lọc, Excel, trạng thái lỗi, phân quyền.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/controlled-return-check.cjs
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
const RAW = /NARCOTIC_|STOCK_|INTERNAL|VALIDATION|_ERROR|Exception|undefined|\bnull\b/;
const ID_NO = '079063000123';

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
  const doctorName = `kiemnl.bs.${stamp}`;
  const roles = (await api('GET', '/roles')).items;
  const doctor = await api('POST', '/users', { username: doctorName, password: PASS, fullName: 'KIEMNL Phạm Minh Đức', displayName: 'BS. KIEMNL Minh Đức', licenseNo: `${stamp}/HCM-CCHN`, roleIds: [roles.find((x) => x.name === 'doctor').id] });
  const doctorToken = await signIn(doctorName, PASS);
  const mine = (method, url, body) => api(method, url, body, doctorToken);
  const CONFIG = '/clinic-settings/narcotic-prescription';
  const before = await api('GET', CONFIG);
  await api('PUT', CONFIG, { enabled: true, addUserIds: [doctor.id], removeUserIds: [] });

  let browser;
  try {
    // ------------------------------------------------------------ Dữ liệu
    const sample = (await api('GET', '/drugs?itemType=MEDICINE&limit=1')).items[0];
    const [dosageForm, country, manufacturer] = [(await first('DOSAGE_FORM')).code, (await first('COUNTRY_OF_ORIGIN')).code, (await first('MANUFACTURER')).code];
    const newDrug = (no, name, controlType) =>
      api('POST', '/drugs', {
        code: `KIEMNL${stamp}-${no}`, name: `KIEMNL ${name} ${stamp}`, itemType: 'MEDICINE', isBatchManaged: true, baseUnitCode: sample.baseUnitCode, defaultSellPrice: 2000, unitPricingEnabled: false, internalUseOnly: false,
        drugGroupCode: sample.drugGroupCode, routeCode: sample.routeCode, manufacturerCode: manufacturer, controlType, isPrescriptionOnly: true, isSplittable: true, isTraditional: false, doseMode: 'SCHEDULED',
        registrationNumber: `KIEMNL${stamp}${no}`, dosageForm, countryOfOrigin: country, packagingSpec: 'Hộp 3 vỉ x 10 viên', units: [],
        ingredients: sample.ingredients.map((i) => ({ activeIngredientCode: i.activeIngredientCode, strengthValue: i.strengthValue, strengthUnitCode: i.strengthUnitCode })),
      });
    const [morphin, seduxen, rivotril] = await Promise.all([newDrug(1, 'Morphin 10mg', 'NARCOTIC'), newDrug(2, 'Seduxen 5mg', 'PSYCHOTROPIC'), newDrug(3, 'Rivotril 2mg', 'PSYCHOTROPIC')]);
    const main = (await api('GET', '/warehouses')).items.find((w) => w.isDefault);
    const receipt = await api('POST', '/inventory/receipts', {
      warehouseId: main.id, receiptType: 'OPENING_BALANCE',
      lines: [morphin, seduxen, rivotril].map((d, i) => ({ drugId: d.id, unitCode: d.baseUnitCode, quantity: 500, unitCost: 1000, batchNo: `NL${stamp}${'ABC'[i]}`, expiryDate: '2099-01-01' })),
    });
    await api('POST', `/inventory/receipts/${receipt.id}/approve`, { version: receipt.version });
    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const day = (drug, days) => ({ drugId: drug.id, doseMode: 'SCHEDULED', doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 1, durationDays: days, usageTiming: 'AFTER_MEAL' });
    const visit = async (label, items, narcotic) => {
      const patient = await api('POST', '/patients', {
        fullName: `${label} KIEM${stamp}`, dob: '1963-03-12', gender: 'male', phone: '09' + String(Math.floor(10000000 + Math.random() * 89999999)), nationalId: `079${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`, address: { street: '15 Lý Thường Kiệt' },
      });
      const rec = await api('POST', '/reception/direct', {
        isPriority: false, allowsDeferredPayment: true, receptionTypeCode: receptionType.code, examFormCode: examForm.code, patientId: patient.id, checkedInAt: new Date().toISOString(), doctorId: doctor.id,
        services: [{ examTypeCode: examType.code, examTypeName: 'Khám', examTypePrice: 150000, quantity: 1 }],
      });
      const id = rec.encounterId ?? rec.id;
      const billed = await api('GET', `/billing/invoices/${id}`);
      await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: (billed.invoice ?? billed).version });
      await mine('POST', `/encounters/${id}/start`, { version: (await mine('GET', `/encounters/${id}/consultation`)).encounter.version });
      await mine('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'C34.9', type: 'PRIMARY' }] });
      await mine('PUT', `/encounters/${id}/prescription-items`, { items });
      if (narcotic) await mine('PUT', `/encounters/${id}/prescription/narcotic-commitment`, { signerType: 'PATIENT', signerName: patient.fullName, signerIdNo: '079063000000', signedDate: vnDay(0), signedCopyReceived: true });
      const draft = await mine('PUT', `/encounters/${id}/prescription/required-info`, narcotic ? { treatmentTermN: 'LONG_TERM' } : { treatmentTermH: 'LONG_TERM' });
      const rx = await mine('POST', `/encounters/${id}/prescription/sign`, { version: draft.version });
      const status = await api('GET', `/inventory/prescriptions/${rx.id}/dispense-status?warehouseId=${main.id}`);
      const wanted = narcotic ? status.narcoticCourses[0].lines : status.lines.map((l) => ({ prescriptionItemId: l.prescriptionItemId, quantity: 20 }));
      await api('POST', '/inventory/issues', {
        prescriptionId: rx.id, warehouseId: main.id,
        lines: wanted.map((l) => {
          const stock = status.lines.find((s) => s.prescriptionItemId === l.prescriptionItemId);
          return { prescriptionItemId: l.prescriptionItemId, drugId: stock.drugId, batchId: stock.suggestedBatches[0].batchId, quantity: l.quantity };
        }),
        ...(narcotic ? { narcotic: { courseNo: 1, recipientName: patient.fullName, recipientIdNo: ID_NO, recipientRelation: 'Bản thân' } } : {}),
      });
      return { id, patient, rx };
    };
    const cancer = await visit('Trần Văn Nam', [day(morphin, 10)], true);
    const sleeper = await visit('Nguyễn Thị Sáu', [day(seduxen, 10), day(rivotril, 10)], false);
    const onHand = async () => (await api('GET', `/inventory/balances?limit=100&q=${encodeURIComponent(`Morphin 10mg ${stamp}`)}`)).items.map((i) => i.quantityOnHand ?? i.quantity).join();
    const stockBefore = await onHand();

    // ------------------------------------------------------------ Trình duyệt
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const errors = [];
    const login = async (user, pass) => {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', acceptDownloads: true });
      await ctx.addInitScript(() => {
        window.prints = [];
        window.print = () => window.prints.push(document.documentElement.outerHTML);
      });
      const p = await ctx.newPage();
      p.setDefaultTimeout(10000);
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('console', (m) => m.type() === 'error' && /validateDOMNesting|unique "key"/.test(m.text()) && errors.push(m.text().slice(0, 200)));
      await p.goto(`${WEB}/login`);
      await p.locator('input[autocomplete="username"], #username').first().fill(user);
      await p.locator('input[type="password"]').first().fill(pass);
      await p.keyboard.press('Enter');
      await p.waitForURL((u) => !u.pathname.startsWith('/login'));
      return p;
    };
    const page = await login(USER, PASS);
    const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
    const closeFailure = async () => {
      const box = page.getByRole('dialog', { name: /Hệ thống đang gặp sự cố|Hệ thống tạm thời chưa dùng được|Chưa kết nối được máy chủ/ });
      await page.waitForTimeout(300);
      if (await box.count()) await box.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    };
    /** Vẽ lại bản in cuối ra PDF, trả chữ của từng liên. */
    const paperOf = async (name) => {
      await page.waitForFunction(() => window.prints.length > 0);
      const html = await page.evaluate(() => window.prints.at(-1));
      await page.evaluate(() => (window.prints = []));
      const paper = await browser.newPage();
      await paper.goto(`${WEB}/login`);
      await paper.setContent(html.replace(/<script[\s\S]*?<\/script>/g, ''));
      const sheets = await paper.locator('.print-sheet').allTextContents();
      const areas = await paper.locator('.print-area').count();
      const pdf = await paper.pdf({ path: path.join(OUT, `${name}.pdf`), preferCSSPageSize: true, printBackground: true });
      await paper.close();
      return { sheets, areas, pages: (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length };
    };
    const URL_LIST = `${WEB}/inventory/controlled-returns`;
    const table = page.getByRole('table', { name: 'Sổ thuốc nhận lại' });
    const dialog = page.getByRole('dialog', { name: 'Nhận lại thuốc' });
    const submit = dialog.getByRole('button', { name: 'Lưu và in 2 bản' });
    const pick = async (query, option) => {
      await dialog.locator('#return-prescription').click();
      await dialog.getByPlaceholder('Tên, mã bệnh nhân hoặc mã đơn').fill(query);
      await dialog.getByRole('option', { name: option }).click();
      await submit.waitFor();
    };
    const qty = (name) => dialog.getByLabel(new RegExp(`^Số lượng nộp lại KIEMNL ${name}|^Số lượng nộp lại .*${name}`));
    const condition = (name) => dialog.getByLabel(new RegExp(`^Tình trạng .*${name}`));

    // (1) Danh sách: tải lỗi, rồi mở hộp
    const listUrl = /\/inventory\/controlled-returns\?/;
    await page.route(listUrl, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await page.goto(URL_LIST);
    await page.getByText('Không tải được sổ thuốc nhận lại.').waitFor({ timeout: 20000 });
    await closeFailure();
    check('tải sổ lỗi: thông báo tiếng Việt, có Thử lại', (await page.getByRole('button', { name: 'Thử lại' }).count()) > 0 && !RAW.test(await page.locator('main').innerText()));
    await page.unroute(listUrl);
    await page.goto(URL_LIST);
    await page.getByRole('button', { name: 'Nhận lại thuốc' }).waitFor();
    check('menu Quản lý kho có Thuốc nhận lại', (await page.getByRole('link', { name: 'Thuốc nhận lại' }).count()) === 1);
    await page.getByRole('button', { name: 'Nhận lại thuốc' }).click();
    await dialog.waitFor();
    await dialog.locator('#return-prescription').click();
    await dialog.getByPlaceholder('Tên, mã bệnh nhân hoặc mã đơn').fill(`khong-co-${stamp}`);
    await dialog.getByText('Không tìm thấy').waitFor();
    await page.keyboard.press('Escape');
    await dialog.locator('#return-prescription').click();
    const detailUrl = /\/controlled-returns\/prescriptions\/[0-9a-f-]{36}/;
    await page.route(detailUrl, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await dialog.locator('#return-prescription').click();
    await dialog.getByPlaceholder('Tên, mã bệnh nhân hoặc mã đơn').fill(cancer.patient.patientCode);
    await dialog.getByRole('option', { name: new RegExp(cancer.patient.fullName) }).click();
    await dialog.getByRole('button', { name: 'Thử lại' }).waitFor({ timeout: 20000 });
    await closeFailure();
    check('tải đơn lỗi: báo trong hộp, có Thử lại', !RAW.test(await dialog.innerText()));
    await page.unroute(detailUrl);
    await dialog.getByRole('button', { name: 'Thử lại' }).click();
    await submit.waitFor();
    let text = await dialog.innerText();
    check('đơn “N”: tên đơn, thuốc, quy cách, lô, hạn, đã cấp', text.includes(`· ${cancer.patient.fullName}`) && /-N ·/.test(text) && text.includes('Hộp 3 vỉ x 10 viên') && text.includes(`NL${stamp}A · 01/01/2099`) && /20 \S+/.test(text) && !RAW.test(text), text);
    check('điền sẵn người bệnh: tên, số giấy tờ, địa chỉ', (await dialog.locator('#return-name').inputValue()) === cancer.patient.fullName && (await dialog.locator('#return-id-no').inputValue()).startsWith('079') && (await dialog.locator('#return-address').inputValue()).includes('15 Lý Thường Kiệt'));

    // (2) Kiểm ô nhập
    await submit.click();
    check('chưa nhập thuốc: báo dưới bảng', (await dialog.getByText('Nhập số lượng nộp lại của ít nhất một thuốc').count()) === 1);
    await qty('Morphin').fill('21');
    check('quá số đã cấp, thiếu tình trạng: báo tại ô', (await dialog.getByText('Tối đa 20').count()) === 1 && (await dialog.getByText('Ghi tình trạng thuốc').count()) === 1);
    await dialog.getByRole('button', { name: 'Người đại diện' }).click();
    await dialog.locator('#return-id-no').fill('12-3');
    check('đại diện: ô riêng, số giấy tờ sai dạng được nêu', (await dialog.locator('#return-name').inputValue()) === '' && (await dialog.getByText('Số này gồm 6 đến 20 chữ, số').count()) === 1);
    await dialog.locator('#return-date').fill(vi(vnDay(-1)));
    await dialog.locator('#return-date').press('Tab');
    check('ngày trước lần cấp: nêu giờ cấp', (await dialog.getByText(/^Thuốc cấp lần đầu lúc/).count()) === 1, await dialog.innerText());
    await shot('1-loi-o-nhap');
    await dialog.getByRole('button', { name: 'Người bệnh', exact: true }).click();
    check('quay lại Người bệnh: chữ còn nguyên', (await dialog.locator('#return-name').inputValue()) === cancer.patient.fullName);
    await dialog.getByRole('button', { name: 'Người đại diện' }).click();
    await dialog.locator('#return-name').fill('KIEMNL Trần Thị Mai');
    await dialog.locator('#return-id-no').fill(ID_NO);
    await dialog.locator('#return-address').fill('15 Lý Thường Kiệt, TP. Hồ Chí Minh');
    await dialog.locator('#return-date').fill(vi(vnDay(0)));
    await dialog.locator('#return-date').press('Tab');
    await qty('Morphin').fill('6');
    await condition('Morphin').fill('Viên trắng, vỉ còn nguyên, nhãn rõ');
    await dialog.locator('#return-place').fill('Quầy thuốc, 25 Lê Lợi');
    await shot('2-hop-nhan-lai');
    await page.setViewportSize({ width: 2560, height: 1300 });
    await shot('2b-man-27');
    await page.setViewportSize({ width: 1280, height: 620 });
    await submit.scrollIntoViewIfNeeded();
    check('màn thấp: nút lưu vẫn tới được', await submit.isVisible());
    await shot('2c-man-thap');
    await page.setViewportSize({ width: 1280, height: 900 });
    const saveUrl = /\/inventory\/controlled-returns$/;
    await page.route(saveUrl, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
    await dialog.locator('#return-place').press('Enter');
    await dialog.getByRole('alert').first().waitFor();
    await closeFailure();
    check('lưu lỗi: báo trong hộp, giữ dữ liệu, chưa in', (await qty('Morphin').inputValue()) === '6' && (await dialog.locator('#return-id-no').inputValue()) === ID_NO && !RAW.test(await dialog.innerText()) && (await page.evaluate(() => window.prints.length)) === 0);
    await page.unroute(saveUrl);
    await submit.click();
    await dialog.waitFor({ state: 'detached' });

    // (3) Biên bản
    let doc = await paperOf('bien-ban');
    check('biên bản: 2 bản, mỗi bản một trang', doc.sheets.length === 2 && doc.pages === 2 && doc.areas === 1, JSON.stringify([doc.sheets.length, doc.pages, doc.areas]));
    const sheet = doc.sheets[0];
    const wanted = ['CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 'NHẬN LẠI THUỐC GÂY NGHIỆN, THUỐC HƯỚNG THẦN, THUỐC TIỀN CHẤT', 'KIEMNL Trần Thị Mai', '15 Lý Thường Kiệt', ID_NO, '☐ Là người bệnh', `☒ Là người đại diện của người bệnh ${cancer.patient.fullName}`, 'hộp 3 vỉ x 10 viên', '06', '01/01/2099', 'nhãn rõ', `Lô NL${stamp}A`, 'Quầy thuốc, 25 Lê Lợi', 'lập thành 02 bản, mỗi bên giữ 01 bản', 'BÊN GIAO', 'BÊN NHẬN'];
    const missing = wanted.filter((w) => !sheet.includes(w));
    check('biên bản đủ nội dung Phụ lục VI', missing.length === 0 && /\d{2} giờ \d{2} phút ngày \d{2} tháng \d{2} năm \d{4}/.test(sheet) && !RAW.test(sheet), missing.join(' | ') + sheet);
    check('không cộng vào tồn kho', stockBefore !== '' && (await onHand()) === stockBefore, stockBefore);

    // (4) Đơn “H” hai thuốc, người bệnh mất
    await page.getByRole('button', { name: 'Nhận lại thuốc' }).click();
    await pick(sleeper.patient.patientCode, new RegExp(sleeper.patient.fullName));
    await dialog.locator('#return-reason').click();
    await page.getByText('Tử vong', { exact: true }).last().click();
    check('tử vong: chỉ người đại diện nộp lại', (await dialog.getByRole('button', { name: 'Người bệnh', exact: true }).isDisabled()) && (await dialog.getByRole('button', { name: 'Người đại diện' }).getAttribute('aria-pressed')) === 'true');
    await dialog.locator('#return-name').fill('KIEMNL Lê Văn Bảy');
    await dialog.locator('#return-id-no').fill('B1234567');
    for (const [n, q] of [['Seduxen', '20'], ['Rivotril', '4']]) {
      await qty(n).fill(q);
      await condition(n).fill('Vỉ còn nguyên');
    }
    await submit.click();
    await dialog.waitFor({ state: 'detached' });
    doc = await paperOf('bien-ban-h');
    check('biên bản hai thuốc', /Seduxen/.test(doc.sheets[0]) && /Rivotril/.test(doc.sheets[0]));
    await page.getByRole('button', { name: 'Nhận lại thuốc' }).click();
    await pick(sleeper.patient.patientCode, new RegExp(sleeper.patient.fullName));
    text = await dialog.innerText();
    check('nộp hết thì khoá dòng, nộp một phần thì ghi số đã nộp', (await qty('Seduxen').isDisabled()) && (await qty('Rivotril').isEnabled()) && text.includes('Đã nộp 20') && text.includes('Đã nộp 4'), text);
    await dialog.getByRole('button', { name: 'Huỷ', exact: true }).click();

    // (5) Sổ: tìm, in, Excel, ghi đã huỷ
    await page.getByRole('button', { name: 'Tìm theo tên bệnh nhân, mã đơn, số biên bản' }).click().catch(() => undefined);
    await page.getByPlaceholder('Tên bệnh nhân, mã đơn, số biên bản').fill(String(stamp));
    await page.waitForTimeout(900);
    const searchBox = await page.getByPlaceholder('Tên bệnh nhân, mã đơn, số biên bản').boundingBox();
    check('ô tìm mở ra không khuất dưới menu trái', searchBox.x >= 240, JSON.stringify(searchBox));
    const lastButton = await table.getByRole('button', { name: 'Ghi đã huỷ' }).first().boundingBox();
    check('cỡ 1280: thấy đủ nút thao tác', lastButton.x + lastButton.width <= 1270, JSON.stringify(lastButton));
    text = await table.innerText();
    check('sổ: hai biên bản, số, thuốc, lô, số lượng, trạng thái', (text.match(/NL\d{9}/g) ?? []).length === 2 && /06 \S+/.test(text) && text.includes(`NL${stamp}B`) && (text.match(/Chờ huỷ/g) ?? []).length === 2 && !RAW.test(text), text);
    await shot('3-so');
    await page.setViewportSize({ width: 2560, height: 1300 });
    await shot('3b-so-27');
    await page.setViewportSize({ width: 1280, height: 900 });
    const choosePaper = async () => {
      const box = page.getByRole('dialog').filter({ hasText: 'Chọn khổ giấy' });
      await page.waitForTimeout(300);
      if (await box.count()) await box.getByRole('button', { name: 'In', exact: true }).click();
    };
    await page.getByRole('button', { name: 'In', exact: true }).first().click();
    await choosePaper();
    doc = await paperOf('so-in');
    check('in sổ: đủ ba dòng thuốc', ['Morphin', 'Seduxen', 'Rivotril'].every((n) => doc.sheets[0].includes(n)) && /Sổ thuốc nhận lại/i.test(doc.sheets[0]));
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Xuất Excel' }).click()]);
    await download.saveAs(path.join(OUT, 'so.xlsx'));
    check('xuất Excel', fs.statSync(path.join(OUT, 'so.xlsx')).size > 3000);
    const row = table.getByRole('row').filter({ hasText: cancer.patient.fullName });
    await row.getByRole('button', { name: 'In biên bản' }).click();
    doc = await paperOf('in-lai');
    check('in lại biên bản sau khi in sổ: không chồng hai bản in', doc.areas === 1 && doc.sheets[0].includes(ID_NO), String(doc.areas));
    await row.getByRole('button', { name: 'Ghi đã huỷ' }).click();
    const destroy = page.getByRole('dialog', { name: 'Ghi đã huỷ thuốc nhận lại' });
    await shot('4-ghi-da-huy');
    const destroyUrl = /\/destroy$/;
    await page.route(destroyUrl, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
    await destroy.locator('#destroy-return-note').fill('KIEMNL Biên bản huỷ 01');
    await destroy.locator('#destroy-return-note').press('Enter');
    await destroy.getByRole('alert').waitFor();
    await closeFailure();
    check('ghi huỷ lỗi: báo trong hộp, giữ ghi chú', (await destroy.locator('#destroy-return-note').inputValue()) === 'KIEMNL Biên bản huỷ 01' && !RAW.test(await destroy.innerText()));
    await page.unroute(destroyUrl);
    await destroy.getByRole('button', { name: 'Ghi đã huỷ' }).click();
    await destroy.waitFor({ state: 'detached' });
    await row.getByText('Đã huỷ', { exact: true }).waitFor();
    check('ghi xong: chuyển Đã huỷ, hết nút ghi huỷ, vẫn in được', (await row.getByRole('button', { name: 'Ghi đã huỷ' }).count()) === 0 && (await row.getByRole('button', { name: 'In biên bản' }).count()) === 1);
    await page.getByRole('button', { name: /^Bộ lọc|^Lọc/ }).first().click();
    await page.locator('#return-status').click();
    await page.getByText('Đã huỷ', { exact: true }).last().click();
    await page.getByRole('button', { name: 'Xong' }).click();
    await page.waitForTimeout(700);
    text = await table.innerText();
    check('lọc Đã huỷ', text.includes(cancer.patient.fullName) && !text.includes(sleeper.patient.fullName), text);
    await shot('5-loc');

    // (6) Phân quyền
    const nurse = await login(process.env.UI_AUDIT_NURSE || 'rl.nurse', process.env.UI_AUDIT_ROLE_PASS || '12345678');
    await nurse.goto(URL_LIST);
    await nurse.getByRole('button', { name: 'Nhận lại thuốc' }).waitFor();
    await nurse.getByRole('table', { name: 'Sổ thuốc nhận lại' }).waitFor();
    check('điều dưỡng: nhận lại được, không ghi huỷ được', (await nurse.getByRole('button', { name: 'Ghi đã huỷ' }).count()) === 0);
    const desk = await login(process.env.UI_AUDIT_DESK || 'rl.receptionist', process.env.UI_AUDIT_ROLE_PASS || '12345678');
    await desk.goto(URL_LIST);
    await desk.waitForTimeout(1500);
    check('lễ tân: không có menu, mở thẳng đường dẫn bị chặn', (await desk.getByRole('link', { name: 'Thuốc nhận lại' }).count()) === 0 && (await desk.getByRole('button', { name: 'Nhận lại thuốc' }).count()) === 0 && /quyền/.test(await desk.locator('body').innerText()));

    // (7) Hoàn tiền: thuốc “H” không có ô nhập lại kho, tiền vẫn hoàn, tồn kho giữ nguyên
    const bills = await api('GET', `/billing/invoices/${sleeper.id}`);
    const drugBill = await api('GET', `/billing/invoices/${sleeper.id}?invoiceId=${bills.otherInvoices[0].invoiceId}`);
    await api('POST', `/billing/invoices/${sleeper.id}/pay`, { method: 'CASH', version: drugBill.version, invoiceId: drugBill.id });
    await page.goto(`${WEB}/billing/${sleeper.id}?invoiceId=${drugBill.id}`);
    await page.getByText('Hoàn tiền thuốc', { exact: true }).first().click();
    const refund = page.getByRole('dialog', { name: 'Hoàn tiền thuốc' });
    await refund.getByRole('checkbox', { name: 'Chọn tất cả dòng thuốc' }).click();
    check('hoàn tiền thuốc H: ghi Chờ huỷ, không có ô nhập lại kho', (await refund.getByText('Chờ huỷ', { exact: true }).count()) === 2 && (await refund.getByRole('checkbox', { name: /^Nhập lại kho/ }).count()) === 0);
    await refund.locator('#refund-drug-reason').fill('KIEMNL khách trả thuốc');
    await shot('6-hoan-tien');
    const held = async () => (await api('GET', `/inventory/balances?limit=100&q=${encodeURIComponent(`Seduxen 5mg ${stamp}`)}`)).items.map((i) => i.quantityOnHand ?? i.quantity).join();
    const heldBefore = await held();
    await refund.getByRole('button', { name: /^Hoàn / }).click();
    await refund.waitFor({ state: 'detached' });
    check('hoàn tiền xong, tồn kho giữ nguyên', heldBefore !== '' && (await held()) === heldBefore, heldBefore);
    check('không có lỗi trang', errors.length === 0, errors.join(' | '));
  } catch (err) {
    failed++;
    console.log('LỖI  dừng giữa chừng → ' + String(err.message).slice(0, 700));
    for (const [i, p] of (browser?.contexts() ?? []).flatMap((c) => c.pages()).entries()) await p.screenshot({ path: path.join(OUT, `dung-${i}.png`) }).catch(() => undefined);
  } finally {
    await browser?.close();
    await api('PUT', CONFIG, { enabled: before.enabled, addUserIds: [], removeUserIds: [doctor.id] });
    const accounts = (await api('GET', `/users?limit=100&q=${doctorName}`)).items.filter((u) => u.username?.startsWith('kiemnl.bs.') && u.isActive);
    for (const u of accounts) await api('PATCH', `/users/${u.id}`, { isActive: false, version: u.version }).catch((e) => check('khoá bác sĩ tạm', false, e.message));
  }
  console.log(failed === 0 ? 'TẤT CẢ ĐẠT' : `${failed} LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})();
