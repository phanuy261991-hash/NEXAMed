/* global require, process, console, document, window, fetch, crypto */
// KIỂM quầy thuốc phát đơn “N” theo đợt trên Chrome thật qua IP LAN HTTP (docs/product/prescription-tt26-plan.md, Đợt 3 lát 5): bảng đợt, người nhận, lý do ngoài ngày, kho mặc định là kho chính, lô hết hạn không phát được, đổi kho, phiếu và bản in.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/narcotic-dispense-check.cjs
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
  const doctorName = `kiemphatn.bs.${stamp}`;
  const doctorRole = (await api('GET', '/roles')).items.find((x) => x.name === 'doctor');
  const doctor = await api('POST', '/users', { username: doctorName, password: PASS, fullName: 'KIEMPN Phạm Minh Đức', displayName: 'BS. KIEMPN Minh Đức', licenseNo: `${stamp}/HCM-CCHN`, roleIds: [doctorRole.id] });
  const doctorToken = await signIn(doctorName, PASS);
  const mine = (method, url, body) => api(method, url, body, doctorToken);
  const CONFIG = '/clinic-settings/narcotic-prescription';
  const before = await api('GET', CONFIG);
  await api('PUT', CONFIG, { enabled: true, addUserIds: [doctor.id], removeUserIds: [] });

  let browser;
  let side;
  try {
    // ------------------------------------------------------------ Dữ liệu
    const sample = (await api('GET', '/drugs?itemType=MEDICINE&limit=1')).items[0];
    const [dosageForm, country, manufacturer] = [(await first('DOSAGE_FORM')).code, (await first('COUNTRY_OF_ORIGIN')).code, (await first('MANUFACTURER')).code];
    const newDrug = (no, name, controlType = 'NORMAL') =>
      api('POST', '/drugs', {
        code: `KIEMPN${stamp}-${no}`, name: `KIEMPN ${name} ${stamp}`, itemType: 'MEDICINE', isBatchManaged: true, baseUnitCode: sample.baseUnitCode, defaultSellPrice: 2000, unitPricingEnabled: false, internalUseOnly: false,
        drugGroupCode: sample.drugGroupCode, routeCode: sample.routeCode, manufacturerCode: manufacturer, controlType, isPrescriptionOnly: true, isSplittable: true, isTraditional: false, doseMode: 'SCHEDULED',
        registrationNumber: `KIEMPN${stamp}${no}`, dosageForm, countryOfOrigin: country, units: [],
        ingredients: sample.ingredients.map((i) => ({ activeIngredientCode: i.activeIngredientCode, strengthValue: i.strengthValue, strengthUnitCode: i.strengthUnitCode })),
      });
    const [morphin, para, fentanyl] = [await newDrug(1, 'Morphin 10mg', 'NARCOTIC'), await newDrug(2, 'Panadol 500mg'), await newDrug(3, 'Fentanyl 5mg', 'NARCOTIC')];
    // Kho phụ và kho ngừng có tên đứng trước kho chính theo A–Z.
    side = await api('POST', '/warehouses', { name: `A KIEMPN phụ ${stamp}` });
    const closed = await api('POST', '/warehouses', { name: `A KIEMPN ngừng ${stamp}` });
    await api('PATCH', `/warehouses/${closed.id}`, { isActive: false, version: closed.version });
    const main = (await api('GET', '/warehouses')).items.find((w) => w.isDefault);
    const mainLabel = main.name;
    const receipt = await api('POST', '/inventory/receipts', {
      warehouseId: main.id, receiptType: 'OPENING_BALANCE',
      // Lô A hết hạn trước nhưng chỉ còn 12 viên nên một đợt phải lấy hai lô.
      lines: [[morphin, 'A', 12, '2098-01-01'], [morphin, 'B', 500, '2099-01-01'], [para, 'C', 500, '2099-01-01'], [morphin, 'E', 30, '2026-01-01'], [para, 'F', 40, '2026-01-01'], [fentanyl, 'D', 5, '2099-01-01']].map(([d, lot, quantity, expiryDate]) => ({ drugId: d.id, unitCode: d.baseUnitCode, quantity, unitCost: 1000, batchNo: `PN${stamp}${lot}`, expiryDate })),
    });
    await api('POST', `/inventory/receipts/${receipt.id}/approve`, { version: receipt.version });
    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const day = (drug, days) => ({ drugId: drug.id, doseMode: 'SCHEDULED', doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 1, durationDays: days, usageTiming: 'AFTER_MEAL' });
    const visit = async (label, items) => {
      const patient = await api('POST', '/patients', {
        fullName: `KIEMPN ${label} ${stamp}`, dob: '1963-03-12', gender: 'male', phone: '09' + String(Math.floor(10000000 + Math.random() * 89999999)), nationalId: `079${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`, address: { street: '15 Lý Thường Kiệt' },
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
      await mine('PUT', `/encounters/${id}/prescription/narcotic-commitment`, { signerType: 'PATIENT', signerName: patient.fullName, signerIdNo: '079063000000', signedDate: vnDay(0), signedCopyReceived: true });
      const draft = await mine('PUT', `/encounters/${id}/prescription/required-info`, { treatmentTermN: 'LONG_TERM' });
      const rx = await mine('POST', `/encounters/${id}/prescription/sign`, { version: draft.version });
      return { id, patient, rx };
    };
    const cancer = await visit('Trần Văn Nam', [day(morphin, 30), day(para, 10)]);
    const short = await visit('Thiếu hàng', [day(morphin, 10), day(fentanyl, 10)]);

    // ------------------------------------------------------------ Trình duyệt
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    await ctx.addInitScript(() => {
      window.prints = [];
      window.print = () => window.prints.push(document.documentElement.outerHTML);
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && /validateDOMNesting|unique "key"/.test(m.text()) && errors.push(m.text().slice(0, 200)));
    await page.goto(`${WEB}/login`);
    await page.locator('input[autocomplete="username"], #username').first().fill(USER);
    await page.locator('input[type="password"]').first().fill(PASS);
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
    const closeFailure = async () => {
      const box = page.getByRole('dialog', { name: /Hệ thống đang gặp sự cố|Hệ thống tạm thời chưa dùng được|Chưa kết nối được máy chủ/ });
      await page.waitForTimeout(300);
      if (await box.count()) await box.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    };
    const dialog = page.getByRole('dialog', { name: 'Phát thuốc' });
    const coursesTable = dialog.getByRole('table', { name: 'Các đợt của đơn “N”' });
    const search = async (v) => {
      await page.goto(`${WEB}/inventory/dispense`);
      await page.getByPlaceholder(/Tìm theo tên, SĐT/).fill(v.patient.patientCode);
      await page.getByText(v.patient.fullName).first().waitFor();
      await page.waitForTimeout(400);
    };
    const open = async () => {
      await page.getByRole('button', { name: 'Phát thuốc', exact: true }).last().click();
      await dialog.waitFor();
    };
    const name = dialog.locator('#narcotic-recipient-name');
    const idNo = dialog.locator('#narcotic-recipient-id');
    const reason = dialog.locator('#narcotic-off-reason');
    const submit = dialog.getByRole('button', { name: /^Phát đợt/ });

    // (1) Hàng đợi và hộp phát
    await search(cancer);
    let text = await page.getByRole('table').first().innerText().catch(() => page.locator('main').innerText());
    check('hàng đợi nêu đợt sắp phát và ngày lĩnh', text.includes(`Đợt 1: ${vi(vnDay(0))}`) && /0 \/ 80/.test(text), text);
    await shot('1-hang-doi');
    const statusUrl = /\/dispense-status/;
    await page.route(statusUrl, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await page.getByRole('button', { name: 'Phát thuốc', exact: true }).last().click();
    await dialog.getByRole('button', { name: 'Thử lại' }).waitFor({ timeout: 20000 });
    await closeFailure();
    check('tải lỗi: báo trong hộp, có Thử lại, không lộ mã', !RAW.test(await dialog.innerText()));
    await page.unroute(statusUrl);
    await dialog.getByRole('button', { name: 'Thử lại' }).click();
    await coursesTable.waitFor();
    text = await coursesTable.innerText();
    check('bảng ba đợt đúng ngày, số lượng, trạng thái', (text.match(/20 /g) ?? []).length >= 3 && text.includes(`${vi(vnDay(10))} – ${vi(vnDay(19))}`) && /Đang phát/.test(text) && (text.match(/Chưa tới ngày/g) ?? []).length === 2 && (await coursesTable.getByRole('button', { name: 'Xem phiếu' }).count()) === 0, text);
    text = await dialog.innerText();
    check('đầu hộp: mã đơn “N”, người bệnh, bác sĩ', text.includes(`-N · ${cancer.patient.fullName} · `) && /KIEMPN/.test(text) && !RAW.test(text), text.slice(0, 200));
    check('đợt 1 tự lấy hai lô: 12 rồi 8', new RegExp(`PN${stamp}B · 01/01/2099`).test(text) && /\b12 /.test(text) && /\b8 /.test(text), text);
    const warehouseBox = dialog.locator('#dispense-warehouse');
    const warehouseText = await warehouseBox.evaluate((el) => el.value || el.textContent);
    check('kho mặc định là kho chính dù kho phụ đứng trước theo tên', warehouseText.includes(mainLabel), warehouseText);
    check('lô hết hạn không được gợi ý cho đơn “N”', !text.includes(`PN${stamp}E`), text);
    check('điền sẵn tên người bệnh, số giấy tờ để trống, không đòi lý do', (await name.inputValue()) === cancer.patient.fullName && (await idNo.inputValue()) === '' && (await reason.count()) === 0);
    await submit.click();
    check('thiếu số giấy tờ: báo tại ô, chưa phát', (await dialog.getByText('Nhập số CCCD hoặc hộ chiếu').count()) === 1);
    await idNo.fill('12-3');
    check('số giấy tờ sai dạng: nêu cách sửa', (await dialog.getByText('Số này gồm 6 đến 20 chữ, số').count()) === 1);
    await shot('2-thieu-giay-to');
    const pick = async (id, label) => {
      await dialog.locator(id).click();
      await page.getByText(label, { exact: true }).last().click();
    };
    await pick('#narcotic-recipient-relation', 'Con');
    check('đổi sang người khác: xoá tên và số giấy tờ người bệnh', (await name.inputValue()) === '' && (await idNo.inputValue()) === '');
    await name.fill('KIEMPN Trần Thị Lan');
    await idNo.fill(ID_NO);
    {
      await pick('#dispense-warehouse', side.name);
      await dialog.getByText(/^Kho này thiếu/).first().waitFor();
      check('kho không có thuốc: nói rõ, khoá nút, giữ người nhận', (await submit.isDisabled()) && (await name.inputValue()) === 'KIEMPN Trần Thị Lan' && (await idNo.inputValue()) === ID_NO);
      await pick('#dispense-warehouse', mainLabel);
      await dialog.getByText(/^Kho này thiếu/).first().waitFor({ state: 'detached' });
    }
    await warehouseBox.click();
    await page.waitForTimeout(200);
    text = await page.locator('body').innerText();
    check('danh sách kho có kho phụ, không có kho đã ngừng', text.includes(side.name) && !text.includes('A KIEMPN ngừng') && !text.includes('KIEM297'));
    await shot('2b-chon-kho');
    await page.getByText(mainLabel, { exact: true }).last().click();
    const batch = dialog.locator('[id^="narcotic-batch-"]').first();
    await batch.click();
    check('ô chọn lô không có lô hết hạn', (await page.getByText(new RegExp(`PN${stamp}E`)).count()) === 0);
    await page.getByText(new RegExp(`PN${stamp}B`)).last().click();
    await page.waitForTimeout(200);
    text = await dialog.getByRole('table', { name: 'Thuốc phát đợt 1' }).innerText();
    check('chọn lô khác: lấy đủ 20 từ lô đó', !text.includes(`PN${stamp}A`) && /20 \S+\s*$/.test(text.trim()), text);
    const issueUrl = /\/inventory\/issues$/;
    await page.route(issueUrl, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
    await idNo.press('Enter');
    await dialog.getByRole('alert').first().waitFor();
    await closeFailure();
    check('phát lỗi: báo trong hộp, giữ dữ liệu', (await name.inputValue()) === 'KIEMPN Trần Thị Lan' && (await idNo.inputValue()) === ID_NO && !RAW.test(await dialog.innerText()));
    await page.unroute(issueUrl);
    await submit.click();
    await dialog.getByText('Đã phát đợt 1').waitFor();
    text = await dialog.innerText();
    check('phát xong: số phiếu, tiền theo số phát thật', /PX\S+/.test(text) && /40[.,]000/.test(text), text.slice(0, 300));
    await shot('3-da-phat');
    await dialog.getByRole('button', { name: 'Xong, quay lại hàng đợi' }).click();

    // (2) Phần thuốc khác, rồi đợt 2 sớm ngày
    await page.waitForTimeout(600);
    text = await page.locator('main').innerText();
    check('hàng đợi chuyển sang đợt 2', text.includes(`Đợt 2: ${vi(vnDay(7)).slice(0, 5)}`) && /20 \/ 80/.test(text), text);
    await open();
    await dialog.getByRole('button', { name: /Xác nhận phát thuốc/ }).waitFor();
    text = await dialog.innerText();
    check('đợt 2 chưa tới ngày: mở sẵn phần thuốc khác, không lẫn thuốc “N”', text.includes('Panadol') && !text.includes('Morphin'), text);
    check('thuốc thường: tồn phát được 500, ghi riêng 40 hết hạn, lô gợi ý còn hạn', /Tồn kho\s+500\s+· Hết hạn 40/.test(text) && !text.includes(`PN${stamp}F`), text);
    await page.waitForTimeout(300);
    await shot('4-thuoc-khac');
    await dialog.getByRole('button', { name: 'Đơn “N”' }).click();
    await coursesTable.waitFor();
    text = await dialog.innerText();
    check('đợt 2: báo sớm ngày, đòi lý do', text.includes(`Hôm nay ${vi(vnDay(0))}, sớm hơn ngày được lĩnh của đợt 2.`) && (await reason.count()) === 1, text);
    await coursesTable.getByRole('button', { name: 'Xem phiếu' }).click();
    const detail = page.getByRole('dialog', { name: 'Chi tiết phiếu xuất kho' });
    await detail.getByText('KIEMPN Trần Thị Lan').waitFor();
    text = await detail.innerText();
    check('phiếu đợt 1: đợt, người nhận, quan hệ, số giấy tờ', /Đợt 1 · Người nhận KIEMPN Trần Thị Lan \(Con\)/.test(text) && text.includes(ID_NO) && !RAW.test(text), text);
    await shot('5-xem-phieu');
    await page.evaluate(() => (window.prints = []));
    await detail.getByRole('button', { name: 'In phiếu' }).click();
    const paperDialog = page.getByRole('dialog').filter({ hasText: 'Chọn khổ giấy' });
    await page.waitForTimeout(300);
    if (await paperDialog.count()) await paperDialog.getByRole('button', { name: 'In', exact: true }).click();
    await page.waitForFunction(() => window.prints.length > 0);
    const html = await page.evaluate(() => window.prints[0]);
    const paper = await browser.newPage();
    await paper.goto(`${WEB}/login`);
    await paper.setContent(html.replace(/<script[\s\S]*?<\/script>/g, ''));
    const sheet = await paper.locator('.print-sheet').first().textContent();
    await paper.pdf({ path: path.join(OUT, 'phieu-xuat.pdf'), preferCSSPageSize: true, printBackground: true });
    await paper.close();
    check('phiếu đợt chỉ ghi mã tờ “N”', sheet.includes(`Theo đơn thuốc: ${cancer.rx.prescriptionNo}-N`), sheet);
    check('bản in phiếu có người nhận, số giấy tờ, đợt', sheet.includes('KIEMPN Trần Thị Lan') && sheet.includes(ID_NO) && /Đợt điều trị: 1/.test(sheet) && !RAW.test(sheet), sheet);
    await detail.getByRole('button', { name: 'Đóng' }).last().click();
    await idNo.fill('b1234567');
    await page.setViewportSize({ width: 1280, height: 640 });
    await submit.click();
    const box = await reason.boundingBox();
    check('thiếu lý do: báo tại ô, màn thấp tự cuộn tới ô', (await dialog.getByText('Nhập lý do', { exact: true }).count()) === 1 && (await reason.evaluate((el) => el === document.activeElement)) && box.y + box.height < 560, JSON.stringify(box));
    await page.setViewportSize({ width: 1280, height: 900 });
    await reason.fill('KIEMPN nghỉ Tết Dương lịch');
    await shot('6-dot-2-som');
    await page.setViewportSize({ width: 2560, height: 1300 });
    await shot('6b-man-27');
    await page.setViewportSize({ width: 1280, height: 720 });
    await shot('6c-man-thap');
    await page.setViewportSize({ width: 1280, height: 900 });
    // Quầy khác vừa phát đợt 2 trong lúc hộp còn mở.
    const status = await api('GET', `/inventory/prescriptions/${cancer.rx.id}/dispense-status?warehouseId=${main.id}`);
    const line = status.narcoticCourses[1].lines[0];
    const stock = status.lines.find((l) => l.prescriptionItemId === line.prescriptionItemId);
    const lot = stock.suggestedBatches.find((b) => b.quantityOnHand >= 20);
    await api('POST', '/inventory/issues', { prescriptionId: cancer.rx.id, warehouseId: main.id, lines: [{ prescriptionItemId: line.prescriptionItemId, drugId: stock.drugId, batchId: lot.batchId, quantity: 20 }], narcotic: { courseNo: 2, recipientName: 'KIEMPN Quầy khác', recipientIdNo: ID_NO, offScheduleReason: 'KIEMPN' } });
    await submit.click();
    await dialog.getByText(/^Đợt 2 đã phát ở phiếu/).waitFor();
    await dialog.getByRole('button', { name: 'Phát đợt 3' }).waitFor();
    check('quầy khác vừa phát: nói rõ số phiếu, bảng chuyển sang đợt 3', (await coursesTable.getByText('Đã phát', { exact: true }).count()) === 2 && !RAW.test(await dialog.innerText()));
    await shot('7-quay-khac');
    await dialog.getByRole('button', { name: 'Đóng' }).last().click();

    // (3) Hai thuốc gây nghiện, một thuốc thiếu hàng
    await search(short);
    await open();
    await coursesTable.waitFor();
    text = await dialog.innerText();
    check('hai thuốc: bảng đợt ghi tên từng thuốc; thuốc thiếu nêu số thiếu, khoá nút', /Morphin[^\n]*: 20/.test(text) && /Fentanyl[^\n]*: 20/.test(text) && /Kho này thiếu 15 .*Fentanyl/.test(text) && (await submit.isDisabled()), text);
    check('không có thuốc khác thì không hiện nút chọn phần', (await dialog.getByRole('button', { name: 'Thuốc khác' }).count()) === 0);
    await shot('8-thieu-hang');
    check('không có lỗi trang', errors.length === 0, errors.join(' | '));
  } catch (err) {
    failed++;
    console.log('LỖI  dừng giữa chừng → ' + String(err.message).slice(0, 700));
    for (const [i, p] of (browser?.contexts() ?? []).flatMap((c) => c.pages()).entries()) await p.screenshot({ path: path.join(OUT, `dung-${i}.png`) }).catch(() => undefined);
  } finally {
    await browser?.close();
    if (side) await api('PATCH', `/warehouses/${side.id}`, { isActive: false, version: side.version }).catch((e) => check('ngừng kho phụ tạm', false, e.message));
    await api('PUT', CONFIG, { enabled: before.enabled, addUserIds: [], removeUserIds: [doctor.id] });
    const accounts = (await api('GET', `/users?limit=100&q=${doctorName}`)).items.filter((u) => u.username?.startsWith('kiemphatn.bs.') && u.isActive);
    for (const u of accounts) await api('PATCH', `/users/${u.id}`, { isActive: false, version: u.version }).catch((e) => check('khoá bác sĩ tạm', false, e.message));
  }
  console.log(failed === 0 ? 'TẤT CẢ ĐẠT' : `${failed} LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})();
