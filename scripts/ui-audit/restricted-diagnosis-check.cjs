/* global require, process, console, document, window, fetch, crypto */
// KIỂM che mã bệnh nhạy cảm và phiếu thủ thuật trong bệnh án in, Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #373, #374). Công ty THỬ: dịch vụ ngưng, tài khoản tạm khoá, mã thêm vào danh mục được bỏ khi xong.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/restricted-diagnosis-check.cjs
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
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${!ok && detail ? '  → ' + String(detail).slice(0, 300) : ''}`);
}
const stamp = Date.now() % 1000000;
const NOTICE = 'Có thông tin hạn chế';
const SECRET = /A51|A54|Z21|HIV|[Gg]iang mai/;
const vnDay = (days) => new Date(Date.now() + days * 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 10);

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
  const tempUsers = [];
  const tempServices = [];
  const errors = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    // ------------------------------------------------------------ Dữ liệu
    const roles = (await api('GET', '/roles')).items;
    const temp = async (role, tag, extraRoleId) => {
      const username = `kiemhc.${tag}.${stamp}`;
      const user = await api('POST', '/users', { username, password: PASS, fullName: `KIEMHC ${tag}`, displayName: `BS. KIEMHC ${tag}`, roleIds: [roles.find((r) => r.name === role).id, ...(extraRoleId ? [extraRoleId] : [])] });
      tempUsers.push(user.id);
      return { username, id: user.id, token: await signIn(username, PASS) };
    };
    const doctor = await temp('doctor', 'chinh');
    const viewer = await temp('clinic_admin', 'quanly');
    // Vai trò chỉ có quyền in đơn thuốc, dùng lại qua các lần chạy.
    const printRole = roles.find((r) => r.name === 'KIEMHCIN') ?? (await api('POST', '/roles', { name: 'KIEMHCIN' }));
    const matrix = await api('GET', `/roles/${printRole.id}/permissions`);
    await api('PUT', `/roles/${printRole.id}/permissions`, { version: matrix.role.version, entries: matrix.permissions.filter((p) => p.module === 'prescription' && p.action === 'print').map((p) => ({ permissionId: p.permissionId, dataScope: 'global' })) });
    const printer = await temp('clinic_admin', 'inan', printRole.id);
    const mine = (m, u, b) => api(m, u, b, doctor.token);
    const first = async (c) => (await api('GET', `/reference-catalog/${c}`)).items[0];
    const [receptionType, examForm, examType, unit] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE'), await first('UNIT')];
    const service = await api('POST', '/technical-services', { name: `KIEMHC Soi cổ tử cung ${stamp}`, isPerformedInHouse: true, serviceKind: 'PROCEDURE', procedureForm: 'COLPOSCOPY', riskText: 'Nguy cơ thử', adviceText: 'Dặn dò thử', prices: [{ priceTypeCode: 'THUONG', unitCode: unit.code, amount: 100000, effectiveFrom: '2026-01-01' }] });
    tempServices.push(service.id);
    const drug = (await api('GET', '/drugs?itemType=MEDICINE&limit=50')).items.find((d) => (d.controlType ?? 'NORMAL') === 'NORMAL' && d.isActive !== false);
    const patient = await api('POST', '/patients', { fullName: `KIEMHC Hà ${stamp}`, dob: '1997-01-05', gender: 'female', phone: '09' + String(Math.floor(10000000 + Math.random() * 89999999)), nationalId: '079' + String(Math.floor(100000000 + Math.random() * 899999999)), ethnicity: '1', nationality: 'VNM', address: { street: '12', neighborhood: 'Nguyễn Huệ', province: '29' }, conditionCodes: ['Z21', 'I10'] });
    const pay = async (id, invoiceId) => {
      const bill = await api('GET', `/billing/invoices/${id}${invoiceId ? `?invoiceId=${invoiceId}` : ''}`);
      await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: (bill.invoice ?? bill).version, ...(invoiceId ? { invoiceId } : {}) });
    };
    const rec = await api('POST', '/reception/direct', { isPriority: false, allowsDeferredPayment: true, receptionTypeCode: receptionType.code, examFormCode: examForm.code, patientId: patient.id, checkedInAt: new Date().toISOString(), doctorId: doctor.id, services: [{ examTypeCode: examType.code, examTypeName: examType.name, examTypePrice: 150000, quantity: 1 }] });
    const id = rec.encounterId ?? rec.id;
    await pay(id);
    const version = async () => (await mine('GET', `/encounters/${id}/consultation`)).encounter.version;
    await mine('POST', `/encounters/${id}/start`, { version: await version() });
    const { order } = await mine('PUT', `/encounters/${id}/clinical-orders`, { items: [{ performance: 'IN_HOUSE', technicalServiceId: service.id, quantity: 1 }] });
    await pay(id, order.invoices.find((i) => i.invoiceType === 'PARACLINICAL').invoiceId);
    const at = (minutes) => new Date(Date.now() - minutes * 60e3).toISOString();
    await mine('POST', `/procedures/${order.items[0].id}/sign`, {
      data: {
        consent: { signed: true, signedAt: at(30), documentIds: [] }, startedAt: at(20), endedAt: at(5), doctorId: doctor.id, overrideReason: '', indication: '', anesthesia: '', description: 'Biểu mô trắng mỏng ở vị trí 1 giờ và 3 giờ, bờ không đều.', complication: 'NONE', complicationNote: '', followUpOn: null, specimen: { sent: false, count: null }, device: null, treatment: null,
        colposcopy: { adequacy: 'ADEQUATE', junction: 'FULL', zone: 'TYPE1', impression: 'GRADE1', marks: [{ x: 150, y: 72 }, { x: 180, y: 124 }], biopsy: true, biopsyCount: 2, biopsySites: '1 giờ và 3 giờ', curettage: false },
      },
    });
    await mine('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'A51', type: 'PRIMARY' }, { icd10Code: 'K29.7', type: 'SECONDARY' }] });
    const note = (content) => ({ content });
    await mine('PUT', `/encounters/${id}/clinical-note`, { reasonForVisit: note('Khám kiểm tra'), illnessProgress: note('3 ngày'), preliminaryDiagnosis: note('Theo dõi'), generalExam: note('Tỉnh'), regionalExam: note('Bụng mềm'), plan: note('Kê đơn thuốc'), summary: note('Ổn định'), prognosis: note('Tốt'), doctorAdvice: note('Tái khám đúng hẹn'), treatmentPlan: { directions: ['FOLLOW_UP'], followUpDate: vnDay(1) } });
    await mine('PUT', `/encounters/${id}/prescription-items`, { items: [{ drugId: drug.id, doseMode: 'SCHEDULED', doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 1, durationDays: 5, usageTiming: 'AFTER_MEAL' }] });
    await mine('POST', `/encounters/${id}/prescription/sign`, { version: (await mine('GET', `/encounters/${id}/consultation`)).prescription.version });
    await mine('POST', `/encounters/${id}/complete`, { version: await version() });

    // ------------------------------------------------------------ Trình duyệt
    const open = async (username, width = 1440, height = 900) => {
      const ctx = await browser.newContext({ viewport: { width, height }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
      const p = await ctx.newPage();
      p.setDefaultTimeout(15000);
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
    const page = await open(viewer.username);
    const shot = (name, p = page) => p.screenshot({ path: path.join(OUT, `${name}.png`) });
    const body = (p = page) => p.locator('body').innerText();
    const masked = async (name, p = page) => {
      await p.getByText(NOTICE).first().waitFor().catch(() => undefined);
      const text = await body(p);
      check(name, text.includes(NOTICE) && !SECRET.test(text), text.match(SECRET)?.[0] ?? 'không thấy câu báo');
      return text;
    };
    const confirmPaper = (p) => p.getByRole('dialog').filter({ hasText: 'Chọn khổ giấy' }).getByRole('button', { name: 'In', exact: true }).click();
    /** Bấm in, trả chữ trên tờ máy in nhận được. */
    const printed = async (p, click) => {
      await p.evaluate(() => {
        window.__printed = null;
        window.print = () => (window.__printed = [...document.querySelectorAll('.print-area')].map((e) => e.textContent).join('\n'));
      });
      await click();
      await confirmPaper(p);
      await p.waitForFunction(() => window.__printed !== null);
      return p.evaluate(() => window.__printed);
    };

    await page.goto(`${WEB}/follow-ups?tab=all`);
    const search = page.getByPlaceholder(/Tìm/).first();
    await search.fill(patient.patientCode).catch(() => undefined);
    await page.waitForTimeout(1200);
    await masked('Hẹn tái khám: che');
    await shot('01-hen-tai-kham');

    await page.goto(`${WEB}/reports/operations?tab=visit-book`);
    const row = page.locator('tr', { hasText: patient.patientCode }).first();
    await row.waitFor();
    const rowText = await row.innerText();
    check('Sổ khám bệnh: dòng bị che ghi câu báo', rowText.includes(NOTICE) && !SECRET.test(rowText), rowText);
    await row.scrollIntoViewIfNeeded();
    await shot('02-so-kham-benh');

    await page.goto(`${WEB}/patients/${patient.id}`);
    let text = await masked('hồ sơ người bệnh: bệnh nền che HIV');
    check('hồ sơ người bệnh: bệnh nền khác vẫn hiện', /[Tt]ăng huyết áp/.test(text));
    await page.getByText(NOTICE).first().scrollIntoViewIfNeeded();
    await shot('03-ho-so');

    // Màn khám của lượt đã xong, người xem không phải bác sĩ khám.
    await page.goto(`${WEB}/encounters/${id}`);
    text = await masked('màn khám: chẩn đoán che');
    check('màn khám: bệnh kèm theo vẫn hiện', /K29\.7/.test(text));
    await page.getByLabel('Chẩn đoán đã chọn').scrollIntoViewIfNeeded();
    await shot('04-man-kham');

    await page.getByRole('button', { name: /Kê đơn thuốc/ }).first().click();
    await page.waitForTimeout(800);
    await masked('tab Kê đơn: chẩn đoán che');
    check('tab Kê đơn: tờ in ẩn trong trang cũng chưa có chẩn đoán đủ', !SECRET.test(await page.content()));
    const byDoctor = (t) => t.includes('BS. KIEMHC chinh') && !/BS\. KIEMHC (quanly|inan)/.test(t);
    check('đơn đã ký: "BS kê đơn" là người ký, không phải người xem', byDoctor(await page.locator('dl', { hasText: 'BS kê đơn' }).innerText()));
    const printRx = (p) => p.getByRole('button', { name: /^In (đơn|tất cả)/ }).first().click();
    await page.evaluate(() => (window.print = () => (window.__opened = true)));
    await printRx(page);
    await confirmPaper(page);
    await page.getByText(/Chưa in được đơn\./).waitFor();
    check('không có quyền in đơn: báo rõ, không mở tờ in, chẩn đoán vẫn che', !(await page.evaluate(() => window.__opened)) && !SECRET.test(await page.content()));
    await shot('04b-khong-duoc-in');
    const pp = await open(printer.username);
    await pp.goto(`${WEB}/encounters/${id}`);
    await pp.getByRole('button', { name: /Kê đơn thuốc/ }).first().click();
    await masked('người in đơn: màn hình vẫn che', pp);
    let paper = await printed(pp, () => printRx(pp));
    check('đơn thuốc in ghi đủ chẩn đoán', /A51/.test(paper) && /K29\.7/.test(paper) && !paper.includes(NOTICE), paper);
    check('đơn thuốc in ghi tên người ký', byDoctor(paper), paper);
    await pp.context().close();
    await page.goto(`${WEB}/encounters/${id}`);
    await page.getByRole('button', { name: /Chỉ định cận lâm sàng/ }).first().click();
    await page.waitForTimeout(800);
    paper = await printed(page, () => page.getByRole('button', { name: /^In/ }).first().click());
    check('phiếu chỉ định in ghi tên bác sĩ của lượt', byDoctor(paper), paper);
    check('phiếu chỉ định in ghi đủ chẩn đoán', /A51/.test(paper) && !paper.includes(NOTICE), paper);

    // Bệnh án in theo quyền của người in: mở hai tệp PDF ra xem (bản của quản lý che, có trang Phiếu thủ thuật).
    for (const [who, token] of [['quanly', viewer.token], ['bacsi', doctor.token]]) {
      const res = await raw('POST', `/encounters/${id}/medical-record/export`, { reason: 'Kiểm bản in' }, token);
      check(`xuất bệnh án (${who})`, res.ok, res.status);
      fs.writeFileSync(path.join(OUT, `benh-an-${who}.pdf`), Buffer.from(await res.arrayBuffer()));
    }

    // Mở khẩn: sai mật khẩu báo lỗi, đúng thì hiện ngay.
    await page.goto(`${WEB}/encounters/${id}`);
    await page.getByLabel('Chẩn đoán đã chọn').waitFor();
    await page.locator('div', { has: page.getByLabel('Chẩn đoán đã chọn') }).last().getByRole('button', { name: 'Xem', exact: true }).click();
    const box = page.getByRole('dialog', { name: 'Xem thông tin hạn chế' });
    await box.getByLabel(/Lý do/).fill('Kiểm mở khẩn');
    await box.locator('#restricted-password').fill('sai-mat-khau');
    await page.keyboard.press('Enter');
    await box.getByRole('alert').first().waitFor();
    check('sai mật khẩu: báo lỗi, giữ lý do', (await box.getByLabel(/Lý do/).inputValue()) === 'Kiểm mở khẩn');
    await shot('05-mo-khan-sai');
    await box.locator('#restricted-password').fill(PASS);
    await page.keyboard.press('Enter');
    await box.waitFor({ state: 'detached' });
    await page.getByLabel('Chẩn đoán đã chọn').getByText('A51').waitFor();
    text = await body();
    check('mở khẩn: chẩn đoán và bệnh nền hiện đủ ngay', /A51/.test(text) && !text.includes(NOTICE), text.includes(NOTICE));
    await shot('06-sau-mo-khan');

    // Bác sĩ đã khám người bệnh xem được, không cần mở.
    const dp = await open(doctor.username);
    await dp.goto(`${WEB}/patients/${patient.id}`);
    await dp.getByText(/[Tt]ăng huyết áp/).first().waitFor();
    check('bác sĩ từng khám thấy đủ', !(await body(dp)).includes(NOTICE));
    await dp.context().close();

    // ------------------------------------------------------------ Danh mục
    await page.goto(`${WEB}/admin/catalog-clinical?pill=restricted-icd10`);
    await page.getByRole('table', { name: 'Mã bệnh hạn chế xem' }).waitFor();
    await shot('07-danh-muc');
    check('mã mặc định không có nút Bỏ', (await page.locator('tr', { hasText: 'Mặc định' }).getByRole('button', { name: /Bỏ/ }).count()) === 0);
    await page.getByRole('button', { name: 'Thêm mã' }).click();
    const add = page.getByRole('dialog', { name: 'Thêm mã bệnh hạn chế xem' });
    await add.getByRole('button', { name: 'Lưu' }).click();
    check('chưa chọn mã thì nhắc', await add.getByText('Chọn một mã bệnh.').isVisible());
    await add.getByRole('searchbox').fill('K29.7');
    await add.getByRole('button', { name: /^K29\.7/ }).click();
    await shot('08-them-ma');
    await page.route('**/api/v1/restricted-icd10-codes', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL_ERROR","message":"boom"}}' }) : r.fallback()));
    await add.getByRole('button', { name: 'Lưu' }).click();
    await page.waitForTimeout(800);
    check('lưu lỗi: có thông báo, giữ mã đã chọn, không lộ mã lỗi', (await add.getByRole('alert').count()) > 0 && /K29\.7/.test(await add.innerText()) && !/boom|INTERNAL/.test(await body()));
    await page.unroute('**/api/v1/restricted-icd10-codes');
    const failure = page.getByRole('dialog', { name: /Hệ thống đang gặp sự cố/ });
    if (await failure.count()) await failure.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    await add.getByRole('button', { name: 'Lưu' }).click();
    await add.waitFor({ state: 'detached' });
    const added = page.locator('tr', { hasText: 'Phòng khám thêm' }).filter({ hasText: 'K29.7' });
    await added.waitFor();
    const other = (await api('GET', `/encounters/${id}/consultation`)).diagnoses.find((d) => d.type === 'SECONDARY');
    check('mã phòng khám thêm che ngay cả lượt cũ', other.icd10Code === '' && other.icd10Name === NOTICE, JSON.stringify(other));
    await added.getByRole('button', { name: /Bỏ/ }).click();
    await shot('09-bo-ma');
    await page.getByRole('dialog', { name: 'Bỏ mã bệnh hạn chế xem' }).getByRole('button', { name: 'Bỏ mã', exact: true }).click();
    await added.waitFor({ state: 'detached' });
    check('bỏ mã xong thì thấy lại', (await api('GET', `/encounters/${id}/consultation`)).diagnoses.some((d) => d.icd10Code === 'K29.7'));

    await page.route('**/api/v1/restricted-icd10-codes', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL_ERROR","message":"boom"}}' }));
    await page.reload();
    await page.getByText('Không tải được danh mục mã bệnh hạn chế xem.').waitFor();
    check('danh mục tải lỗi: có thông báo', !/boom|INTERNAL/.test(await body()));
    await page.unroute('**/api/v1/restricted-icd10-codes');
    for (const [width, height] of [[1280, 720], [2560, 1440]]) {
      await page.setViewportSize({ width, height });
      await page.goto(`${WEB}/admin/catalog-clinical?pill=restricted-icd10`);
      await page.getByRole('table', { name: 'Mã bệnh hạn chế xem' }).waitFor();
      check(`danh mục ${width}: không tràn ngang`, await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await shot(`10-danh-muc-${width}`);
    }
  } finally {
    const list = await api('GET', '/restricted-icd10-codes').catch(() => ({ items: [] }));
    for (const item of list.items.filter((i) => i.id && i.code === 'K29.7')) await raw('DELETE', `/restricted-icd10-codes/${item.id}`);
    for (const sid of tempServices) {
      const s = await api('GET', `/technical-services/${sid}`).catch(() => null);
      const res = await raw('PATCH', `/technical-services/${sid}`, { isActive: false, version: s?.version ?? s?.item?.version });
      if (!res.ok) console.log(`LƯU Ý  chưa ngưng được dịch vụ kiểm (${res.status})`);
    }
    for (const uid of tempUsers) {
      const u = await api('GET', `/users/${uid}`).catch(() => null);
      const res = await raw('PATCH', `/users/${uid}`, { isActive: false, version: (u?.user ?? u)?.version });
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
