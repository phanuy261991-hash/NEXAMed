/* global require, process, console, document, window, fetch, crypto */
// KIỂM Gói Nhi N8 — "Phiếu hướng dẫn dùng thuốc" chữ lớn (docs/DECISIONS.md #351) trên Chrome thật qua IP LAN HTTP: dựng một bệnh nhi và một người lớn có đơn đã ký, rồi in ở
// (1) màn khám, (2) màn phát thuốc xong (khổ A5 và A4); (3) Quản lý mẫu in: tích/bỏ mục, soạn dấu hiệu, lưu, bản in đổi theo; (4) lỗi tải phiếu; (5) công tắc tắt thì hết nút.
// Dữ liệu thử có tiền tố KIEMHD; cấu hình mẫu in, công tắc trả về như cũ khi xong. PDF và ảnh ghi ra UI_AUDIT_OUT.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/medication-guide-check.cjs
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
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
const vnDay = (days) => new Date(Date.now() + days * 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 10);
const pdfPages = (file) => (fs.readFileSync(file, 'latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
const stamp = Date.now() % 1000000;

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
  const template = async () => (await api('GET', '/print-templates')).items.find((t) => t.documentType === 'MEDICATION_GUIDE' && t.isDefault);
  const oldTemplate = await template();
  const oldSettings = await api('GET', '/clinic-settings');

  const doctorName = `kiemhd.bs.${stamp}`;
  const doctorRole = (await api('GET', '/roles')).items.find((x) => x.name === 'doctor');
  const doctor = await api('POST', '/users', { username: doctorName, password: PASS, fullName: 'KIEMHD Trần Minh Khoa', displayName: 'BS. KIEMHD Minh Khoa', roleIds: [doctorRole.id] });
  const doctorToken = await signIn(doctorName, PASS);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    await api('PATCH', '/clinic-settings', { medicationGuideEnabled: true, pharmacyStockTrackingEnabled: true });
    // ------------------------------------------------------------ Dữ liệu
    const sample = (await api('GET', '/drugs?itemType=MEDICINE&limit=1')).items[0];
    const units = (await api('GET', '/reference-catalog/UNIT')).items;
    const unitCode = async (name) => {
      const found = units.find((u) => u.name.toLowerCase() === name.toLowerCase());
      if (found) return found.code;
      const code = `KHD-${name.length}-${stamp}`;
      await api('POST', '/reference-catalog', { category: 'UNIT', code, name, sortOrder: 99 });
      return code;
    };
    const [ml, drop] = [await unitCode('ml'), await unitCode('giọt')];
    const [dosageForm, country, manufacturer] = [(await first('DOSAGE_FORM')).code, (await first('COUNTRY_OF_ORIGIN')).code, (await first('MANUFACTURER')).code];
    const newDrug = (no, name, extra = {}) =>
      api('POST', '/drugs', {
        code: `KIEMHD${stamp}-${no}`, name, itemType: 'MEDICINE', isBatchManaged: true, baseUnitCode: sample.baseUnitCode, defaultSellPrice: 2000, unitPricingEnabled: false, internalUseOnly: false,
        drugGroupCode: sample.drugGroupCode, routeCode: sample.routeCode, manufacturerCode: manufacturer, controlType: 'NORMAL', isPrescriptionOnly: true, isSplittable: true, isTraditional: false, doseMode: 'SCHEDULED',
        registrationNumber: `KIEMHD${stamp}${no}`, dosageForm, countryOfOrigin: country, units: [],
        ingredients: sample.ingredients.map((i) => ({ activeIngredientCode: i.activeIngredientCode, strengthValue: i.strengthValue, strengthUnitCode: i.strengthUnitCode })),
        ...extra,
      });
    const drugs = [
      await newDrug(1, 'KIEMHD Amoxicillin 250 mg/5 ml, hỗn dịch', { doseUnitCode: ml, dosePerBaseUnit: 60 }),
      await newDrug(2, 'KIEMHD Cetirizin 1 mg/ml, dung dịch uống', { doseUnitCode: ml, dosePerBaseUnit: 60, doseStep: 0.1 }),
      await newDrug(3, 'KIEMHD Natri clorid 0,9%, nhỏ mũi', { doseUnitCode: drop, dosePerBaseUnit: 200 }),
      await newDrug(4, 'KIEMHD Paracetamol 500 mg, viên nén'),
    ];
    const warehouse = (await api('GET', '/warehouses')).items.find((w) => w.isDefault);
    const receipt = await api('POST', '/inventory/receipts', { warehouseId: warehouse.id, receiptType: 'OPENING_BALANCE', lines: drugs.map((d, i) => ({ drugId: d.id, unitCode: d.baseUnitCode, quantity: 100, unitCost: 1000, batchNo: `KHD${stamp}${i}`, expiryDate: '2099-01-01' })) });
    await api('POST', `/inventory/receipts/${receipt.id}/approve`, { version: receipt.version });

    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const visit = async (fullName, dob, items, extra = {}) => {
      const patient = await api('POST', '/patients', {
        fullName, dob, gender: 'female', phone: '09' + String(Math.floor(10000000 + Math.random() * 89999999)), relativeFullName: 'Trần Thị Mai', relativeRelationship: 'mẹ', relativePhone: '0900000001', address: { street: '12 Nguyễn Huệ' },
        ...(dob < '2008' ? { nationalId: `079${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}` } : {}),
      });
      const rec = await api('POST', '/reception/direct', {
        isPriority: false, allowsDeferredPayment: true, receptionTypeCode: receptionType.code, examFormCode: examForm.code, patientId: patient.id, checkedInAt: new Date().toISOString(), doctorId: doctor.id,
        services: [{ examTypeCode: examType.code, examTypeName: 'Khám', examTypePrice: 150000, quantity: 1 }], ...extra,
      });
      const id = rec.encounterId ?? rec.id;
      const mine = (method, url, body) => api(method, url, body, doctorToken);
      const billed = await api('GET', `/billing/invoices/${id}`);
      await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: (billed.invoice ?? billed).version });
      await mine('POST', `/encounters/${id}/start`, { version: (await mine('GET', `/encounters/${id}/consultation`)).encounter.version });
      const note = (content) => ({ content });
      await mine('PUT', `/encounters/${id}/clinical-note`, {
        reasonForVisit: note('Sốt, ho'), illnessProgress: note(''), preliminaryDiagnosis: note('Viêm hô hấp trên'), generalExam: note(''), regionalExam: note(''), plan: note(''),
        doctorAdvice: note('Cho uống nhiều nước, ăn lỏng, chia nhiều bữa.'), treatmentPlan: { directions: ['FOLLOW_UP'], followUpDate: vnDay(5) },
      });
      await mine('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'J06.9', type: 'PRIMARY' }] });
      const saved = await mine('PUT', `/encounters/${id}/prescription-items`, { items: items.map((i) => ({ usageTiming: 'AFTER_MEAL', ...i })) });
      // Trẻ dưới 72 tháng phải ghi người đưa trẻ mới ký được (TT 26/2025).
      if (extra.weightGram) await mine('PUT', `/encounters/${id}/prescription/required-info`, { escortName: 'Trần Thị Mai', escortRelation: 'Mẹ' });
      const signed = await mine('POST', `/encounters/${id}/prescription/sign`, { version: extra.weightGram ? (await mine('GET', `/encounters/${id}/consultation`)).prescription.version : saved.version });
      return { id, fullName, prescriptionId: signed.id };
    };
    const childName = `KIEMHD Bé Gia Bảo ${stamp}`;
    const day = (drug, m, n, a, e, days, instruction) => ({ drugId: drug.id, doseMode: 'SCHEDULED', doseMorning: m, doseNoon: n, doseAfternoon: a, doseEvening: e, durationDays: days, instruction });
    const child = await visit(childName, vnDay(-14 * 30.5), [
      day(drugs[0], 5, 0, 0, 5, 5, 'Uống sau ăn. Lắc đều chai trước khi rót.'),
      { drugId: drugs[3].id, doseMode: 'AS_NEEDED', singleDose: 0.5, quantity: 6, durationDays: 3, instruction: 'Uống khi sốt từ 38,5 °C. Hai lần uống cách nhau ít nhất 4 đến 6 giờ, không quá 4 lần một ngày.' },
      day(drugs[1], 0, 0, 0, 2.5, 5, 'Uống trước khi đi ngủ.'),
      day(drugs[2], 2, 2, 0, 2, 5, 'Nhỏ mỗi bên mũi, lau sạch mũi trước khi nhỏ.'),
    ], { weightGram: 9800, heightMm: 770 });
    const adult = await visit(`KIEMHD Người lớn ${stamp}`, '1980-05-01', [day(drugs[3], 1, 0, 0, 1, 5, 'Uống sau ăn.')]);
    check('dựng bệnh nhi và người lớn có đơn đã ký', true, `${child.id} ${adult.id}`);

    // ------------------------------------------------------------ Trình duyệt
    const open = async (username) => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
      const page = await ctx.newPage();
      page.errors = [];
      page.on('pageerror', (e) => page.errors.push(e.message));
      // Giữ tờ in đứng yên lúc "in" để chụp: chặn window.print, đánh dấu rồi khoá việc gỡ tờ in trong lúc xuất PDF.
      await page.addInitScript(() => {
        window.prints = [];
        window.print = () => {
          const areas = [...document.querySelectorAll('.print-area')].filter((el) => el.textContent.trim() !== '');
          const pageRules = [...document.querySelectorAll('style')].map((s) => s.textContent).filter((t) => t.includes('@page'));
          window.prints.push({ count: areas.length, text: areas.map((el) => el.innerText || el.textContent).join('\n'), html: areas.map((el) => el.outerHTML).join(''), pageRules });
        };
      });
      await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
      await page.goto(`${WEB}/login`);
      await page.fill('#username', username);
      await page.fill('#password', PASS);
      await page.press('#password', 'Enter');
      await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 10000 });
      return page;
    };
    /** Bấm "In hướng dẫn", chọn khổ, trả về nội dung tờ in; dựng lại đúng HTML + luật @page đó trên một trang trống cùng CSS để xuất PDF. */
    const printGuide = async (page, paper, name, fullHeader = false) => {
      await page.getByRole('button', { name: 'In hướng dẫn', exact: true }).click({ timeout: 10000 });
      const dialog = page.getByRole('dialog', { name: 'Chọn khổ giấy để in' });
      await dialog.waitFor({ timeout: 10000 });
      const chosen = await dialog.locator('input:checked').getAttribute('value');
      await dialog.locator('label', { has: page.locator(`input[value="${paper}"]`) }).click();
      const before = await page.evaluate(() => window.prints.length);
      await dialog.getByRole('button', { name: 'In', exact: true }).click();
      await page.waitForFunction((n) => window.prints.length > n, before, { timeout: 10000 });
      const result = await page.evaluate(() => window.prints.at(-1));
      const sheet = await page.context().newPage();
      await sheet.goto(`${WEB}/login`);
      await sheet.evaluate(({ html, pageRules }) => {
        document.body.innerHTML = html;
        for (const css of pageRules) document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
      }, result);
      // Phòng khám khai đủ địa chỉ, mã số thuế, điện thoại thì đầu trang cao hơn.
      if (fullHeader)
        await sheet.evaluate(() => {
          const head = document.querySelector('.print-sheet .items-start .items-center > div');
          head.insertAdjacentHTML('beforeend', '<p>Số 128 đường Nguyễn Thị Minh Khai, phường Xuân Hòa, Thành phố Hồ Chí Minh</p><p>Mã số thuế: 0312345678</p>');
          head.parentElement.parentElement.insertAdjacentHTML('beforeend', '<div class="flex-shrink-0 text-right"><p>Điện thoại</p><p class="whitespace-nowrap text-[16px] font-semibold">028 3930 1234</p></div>');
        });
      await sheet.evaluate(() => document.fonts.ready);
      await sheet.waitForTimeout(400);
      const file = path.join(OUT, `${name}-${paper}.pdf`);
      await sheet.pdf({ path: file, preferCSSPageSize: true, printBackground: true });
      await sheet.close();
      return { ...result, text: result.text.replace(/\s+/g, ' '), pages: pdfPages(file), chosen };
    };
    const openPrescription = async (page, id) => {
      await page.goto(`${WEB}/encounters/${id}`);
      await page.locator('[role="tablist"][aria-label="Các phần của màn khám"]').getByRole('button', { name: /Kê đơn thuốc/ }).click({ timeout: 10000 });
      await page.getByRole('button', { name: /^In đơn/ }).waitFor({ timeout: 10000 });
      await page.waitForLoadState('networkidle');
    };

    // ------------------------------------------------------------ (1) Màn khám
    const doc = await open(doctorName);
    await openPrescription(doc, child.id);
    await doc.screenshot({ path: path.join(OUT, 'man-kham.png') });
    const a5 = await printGuide(doc, 'A5', 'man-kham');
    check('khổ mặc định là A5', a5.chosen === 'A5', a5.chosen);
    check('màn khám: chỉ một tờ được in, không lẫn đơn thuốc', a5.count === 1 && !a5.text.includes('ĐƠN THUỐC'), `${a5.count} tờ`);
    const wants = [`Bé ${childName}, `, '9,8 kg', '1. KIEMHD Amoxicillin', '2. KIEMHD Cetirizin', '3. KIEMHD Natri clorid', '4. KIEMHD Paracetamol', '5 ngày', '5 ml', '2,5 ml', '2 giọt', 'Chỉ dùng khi cần', 'mỗi lần', 'Lắc đều chai', 'Lời dặn: Cho uống nhiều nước', 'Khám lại:', vnDay(5).split('-').reverse().join('/'), 'KIEMHD Minh Khoa'];
    const missing = wants.filter((w) => !a5.text.includes(w));
    check('phiếu đủ nội dung theo đơn', missing.length === 0, missing.length ? `thiếu ${missing.join(' | ')} — ${a5.text}` : undefined);
    check('chưa soạn dấu hiệu thì không in mục đó', !a5.text.includes('đi khám ngay'));
    check('4 thuốc vừa một tờ A5', a5.pages === 1, `${a5.pages} trang`);
    check('từ 4 thuốc chữ thu còn 92%', /zoom:\s*0\.92/.test(a5.html));
    const full = await printGuide(doc, 'A5', 'man-kham-dau-trang-du', true);
    check('4 thuốc, đầu trang đủ địa chỉ và điện thoại: vẫn một tờ A5', full.pages === 1, `${full.pages} trang`);
    const a4 = await printGuide(doc, 'A4', 'man-kham');
    check('A4 một trang', a4.pages === 1, `${a4.pages} trang`);
    await doc.waitForTimeout(400);
    check('in xong tờ đơn thuốc trở lại, phiếu được gỡ', await doc.evaluate(() => ![...document.querySelectorAll('.print-area')].some((e) => e.textContent.includes('Hướng dẫn dùng thuốc')) && document.querySelectorAll('.print-area').length >= 1));
    for (const w of [1280, 2560]) {
      await doc.setViewportSize({ width: w, height: 900 });
      check(`màn khám ${w}px: nút không tràn trang`, await doc.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
      await doc.screenshot({ path: path.join(OUT, `man-kham-${w}.png`) });
    }
    await doc.setViewportSize({ width: 1440, height: 1000 });
    await openPrescription(doc, adult.id);
    const grown = await printGuide(doc, 'A5', 'nguoi-lon');
    check('đơn ít thuốc giữ nguyên cỡ chữ', /zoom:\s*1[;"]/.test(grown.html), grown.html.slice(0, 300));
    check('người lớn ghi "Bệnh nhân", chưa cân thì bỏ trống cân nặng', grown.text.includes('Bệnh nhân KIEMHD Người lớn') && !grown.text.includes(' kg'), grown.text.slice(0, 260));

    // ------------------------------------------------------------ (2) Quầy phát thuốc
    const desk = await open(USER);
    const dispense = async (visitData) => {
      await desk.goto(`${WEB}/inventory/dispense`);
      await desk.getByPlaceholder(/Tìm theo/).fill(visitData.fullName);
      // Chờ danh sách lọc xong, không thì bấm nhầm đơn của người khác.
      await desk.waitForFunction((name) => [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === 'Phát thuốc').length === 1 && document.body.innerText.includes(name), visitData.fullName, { timeout: 10000 });
      await desk.getByRole('button', { name: 'Phát thuốc', exact: true }).last().click({ timeout: 10000 });
      await desk.getByRole('button', { name: /Xác nhận phát thuốc/ }).click({ timeout: 10000 });
      await desk.getByRole('button', { name: /Xong, quay lại/ }).waitFor({ timeout: 10000 });
    };
    await dispense(child);
    await desk.getByRole('button', { name: 'In hướng dẫn', exact: true }).waitFor({ timeout: 10000 });
    await desk.screenshot({ path: path.join(OUT, 'phat-thuoc.png') });
    const counter = await printGuide(desk, 'A5', 'phat-thuoc');
    check('quầy phát thuốc: một tờ, nội dung giống hệt màn khám', counter.count === 1 && counter.text === a5.text, counter.text === a5.text ? undefined : `QUẦY: ${counter.text}\nKHÁM: ${a5.text}`);

    await desk.route('**/medication-guide', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await dispense(adult);
    const alert = desk.getByRole('alert').first();
    await alert.waitFor({ timeout: 30000 });
    const alertText = await alert.innerText();
    check('lỗi tải phiếu: báo tiếng Việt có nút thử lại, màn phát xong vẫn dùng được', /Thử lại|Tải lại/.test(alertText) && !/500|Error/.test(alertText) && (await desk.getByRole('button', { name: /Xong, quay lại/ }).isEnabled()), alertText.replace(/\n/g, ' | '));
    await desk.unroute('**/medication-guide');

    // ------------------------------------------------------------ (3) Quản lý mẫu in
    await desk.goto(`${WEB}/admin/print-templates`);
    await desk.getByRole('button', { name: /^Phiếu hướng dẫn dùng thuốc/ }).first().click({ timeout: 10000 });
    await desk.locator('#pt-guide-danger').waitFor({ timeout: 10000 });
    await desk.fill('#pt-guide-danger', 'KIEMHD thở nhanh, bỏ bú.');
    await desk.locator('#pt-guide-showWeight').click({ force: true });
    await desk.waitForTimeout(500);
    await desk.screenshot({ path: path.join(OUT, 'quan-ly-mau-in.png') });
    const preview = (await desk.locator('body').innerText()).replace(/\s+/g, ' ');
    check('xem trước đổi theo ô đang khai', preview.includes('Đưa bé đi khám ngay khi: KIEMHD thở nhanh'));
    await desk.getByRole('button', { name: /^Lưu/ }).first().click();
    await desk.waitForTimeout(1500);
    const savedOptions = (await template())?.config.medicationGuide;
    check('đã lưu cấu hình phiếu', savedOptions?.dangerSigns === 'KIEMHD thở nhanh, bỏ bú.' && savedOptions.showWeight === false, JSON.stringify(savedOptions));
    await openPrescription(doc, child.id);
    const tuned = await printGuide(doc, 'A5', 'sau-cau-hinh');
    check('bản in theo cấu hình vừa lưu (có dấu hiệu, bỏ cân nặng)', tuned.text.includes('Đưa bé đi khám ngay khi: KIEMHD thở nhanh, bỏ bú.') && !tuned.text.includes('9,8 kg'));
    const tunedA4 = await printGuide(doc, 'A4', 'sau-cau-hinh');
    check('khổ A4 cũng theo cấu hình đó', tunedA4.text.includes('Đưa bé đi khám ngay khi: KIEMHD thở nhanh, bỏ bú.') && !tunedA4.text.includes('9,8 kg'));

    // ------------------------------------------------------------ (4) Công tắc
    await api('PATCH', '/clinic-settings', { medicationGuideEnabled: false });
    await openPrescription(doc, child.id);
    check('tắt công tắc: hết nút "In hướng dẫn", nút in đơn vẫn còn', (await doc.getByRole('button', { name: 'In hướng dẫn', exact: true }).count()) === 0);
    check('không lỗi JavaScript trên trang', doc.errors.length + desk.errors.length === 0, [...doc.errors, ...desk.errors].join(' | '));
  } catch (e) {
    check('chạy hết kịch bản', false, e.stack);
    for (const [i, page] of browser.contexts().flatMap((c) => c.pages()).entries()) await page.screenshot({ path: path.join(OUT, `loi-${i}.png`) }).catch(() => undefined);
  } finally {
    await browser.close();
    const now = await template();
    if (now?.id && oldTemplate) await api('PATCH', `/print-templates/${now.id}`, { config: oldTemplate.config, version: now.version }).catch((e) => check('trả mẫu in về như cũ', false, e.message));
    await api('PATCH', '/clinic-settings', { medicationGuideEnabled: oldSettings.medicationGuideEnabled, pharmacyStockTrackingEnabled: oldSettings.pharmacyStockTrackingEnabled }).catch((e) => check('trả công tắc về như cũ', false, e.message));
    const users = (await api('GET', '/users?limit=100&q=kiemhd.bs.')).items.filter((x) => x.username?.startsWith('kiemhd.bs.') && x.isActive);
    for (const u of users) await api('PATCH', `/users/${u.id}`, { isActive: false, version: u.version }).catch((e) => check('khoá bác sĩ tạm', false, e.message));
  }
  console.log(failed === 0 ? '\nTẤT CẢ ĐẠT' : `\n${failed} LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('DỪNG:', e.stack);
  process.exit(1);
});
