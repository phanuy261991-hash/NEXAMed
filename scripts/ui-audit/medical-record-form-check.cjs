/* global require, process, console, document, fetch, crypto */
// KIỂM Gói Nhi N5 — in bệnh án một lượt khám ĐÚNG mẫu MS 15/BV-01 (docs/DECISIONS.md #348) trên Chrome thật qua IP LAN HTTP: dựng một bệnh nhi có tiền sử sinh + mũi tiêm (trước, sau ngày khám),
// khám xong rồi: (1) tab Hồ sơ bệnh án hiện "Tiền sử sinh" + "Đã tiêm chủng tới ngày khám"; (2) Quản lý mẫu in: khai Sở Y tế/người ký → xem trước đổi theo, lưu, in thử;
// (3) PDF thật mang đúng cấu hình vừa lưu (ghi ra UI_AUDIT_OUT để so với mẫu giấy). Dữ liệu thử có tiền tố KIEMBA; cấu hình mẫu in, loại phòng khám trả về như cũ khi xong.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/medical-record-form-check.cjs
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
const dayAt = (days, time = '08:30') => `${new Date(Date.now() + days * 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 10)}T${time}:00+07:00`;

(async () => {
  const signIn = async (username, password) => (await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username, password }) })).json()).data.accessToken;
  const admin = await signIn(USER, PASS);
  const raw = (method, url, body, token = admin) =>
    fetch(`${WEB}/api/v1${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'idempotency-key': crypto.randomUUID() }, body: body ? JSON.stringify(body) : undefined });
  const api = async (method, url, body, token) => {
    const res = await raw(method, url, body, token);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(json).slice(0, 300)}`);
    return json.data;
  };
  const defaultBranch = async () => (await api('GET', '/branches?includeInactive=true')).items.find((b) => b.isDefault);
  const setSpecialties = async (ids) => {
    const b = await defaultBranch();
    if (b.enabledSpecialties.join() !== ids.join()) await api('PATCH', `/branches/${b.id}`, { enabledSpecialties: ids, version: b.version });
  };
  const first = async (category) => (await api('GET', `/reference-catalog/${category}`)).items[0];
  const template = async () => (await api('GET', '/print-templates')).items.find((t) => t.documentType === 'MEDICAL_RECORD' && t.isDefault);

  const oldSpecialties = (await defaultBranch()).enabledSpecialties;
  const oldTemplate = await template();
  // Bác sĩ tạm (quản trị không khám được); khoá lại khi xong.
  const doctorName = `kiemba.bs.${Date.now() % 1000000}`;
  const doctorRole = (await api('GET', '/roles')).items.find((x) => x.name === 'doctor');
  const doctor = await api('POST', '/users', { username: doctorName, password: PASS, fullName: 'KIEMBA Trần Minh Khoa', displayName: 'BS. KIEMBA Trần Minh Khoa', roleIds: [doctorRole.id] });
  const doctorToken = await signIn(doctorName, PASS);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    // ------------------------------------------------------------ Dữ liệu: bệnh nhi 14 tháng
    await setSpecialties(['pediatric']);
    const birthMonth = new Date(Date.now() - 14 * 30.5 * 86_400_000).toISOString().slice(0, 10);
    const patient = await api('POST', '/patients', {
      fullName: `KIEMBA Bé An ${Date.now() % 100000}`,
      dob: birthMonth,
      gender: 'female',
      phone: '09' + String(Math.floor(10000000 + Math.random() * 89999999)),
      ethnicity: '1',
      nationality: 'VNM',
      address: { street: '12', neighborhood: 'Nguyễn Huệ', province: '29' },
      relativeFullName: 'Trần Thị Mai',
      relativeRelationship: 'mẹ',
      relativePhone: '0900000001',
    });
    await api('PUT', `/patients/${patient.id}/birth-history`, { gestationalAgeWeeks: 39, birthWeightGram: 3200, birthLengthMm: 500, birthHeadCircumferenceMm: 340, apgar1: 8, apgar5: 9 });
    const packOn = (await api('GET', '/clinic/modules')).enabled.includes('vaccination');
    let vaccine = null;
    if (packOn) {
      const book = await api('GET', `/vaccination-records/patient/${patient.id}`);
      vaccine = book.vaccines.find((v) => v.doseCount >= 2) ?? null;
      for (const [doseNo, days] of vaccine ? [[1, -300], [2, -200]] : []) await api('POST', `/vaccination-records/patient/${patient.id}`, { vaccineId: vaccine.id, doseNo, administeredDate: dayAt(days).slice(0, 10), place: 'Trạm y tế' });
    }
    const rec = await api('POST', '/reception/direct', {
      isPriority: false,
      allowsDeferredPayment: true,
      receptionTypeCode: (await first('RECEPTION_TYPE')).code,
      examFormCode: (await first('EXAM_FORM')).code,
      patientId: patient.id,
      checkedInAt: new Date().toISOString(),
      doctorId: doctor.id,
      services: [{ examTypeCode: (await first('EXAM_TYPE')).code, examTypeName: 'Khám Nhi', examTypePrice: 150000, quantity: 1 }],
      weightGram: 9800,
      heightMm: 770,
      headCircumferenceMm: 460,
      temperatureC: 38.2,
      pulse: 118,
      bpSystolic: 105,
      bpDiastolic: 65,
      respiratoryRate: 32,
    });
    const id = rec.encounterId ?? rec.id;
    const asDoctor = (method, url, body) => api(method, url, body, doctorToken);
    const version = async () => (await api('GET', `/encounters/${id}/consultation`, undefined, doctorToken)).encounter.version;
    const billed = await api('GET', `/billing/invoices/${id}`);
    await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: (billed.invoice ?? billed).version });
    await asDoctor('POST', `/encounters/${id}/start`, { version: await version() });
    const note = (content) => ({ content });
    await asDoctor('PUT', `/encounters/${id}/clinical-note`, {
      reasonForVisit: note('Sốt, ho ngày thứ 2'),
      illnessProgress: note('Bé sốt cao nhất 38,5 °C, ho khan, chảy mũi trong. Bú và ăn giảm, không nôn, không tiêu chảy, không co giật. Đã uống hạ sốt ở nhà, sốt giảm rồi tái lại.'),
      preliminaryDiagnosis: note('Viêm đường hô hấp trên cấp'),
      generalExam: note('Bé tỉnh, môi hồng, không phát ban, không dấu mất nước.'),
      regionalExam: note('Tai Mũi Họng: họng đỏ, không mủ, màng nhĩ hai bên bình thường.\nHô hấp: phổi trong, không ran, không rút lõm ngực.\nTuần hoàn: tim đều, không âm thổi.\nTiêu hoá: bụng mềm.'),
      plan: note(''),
      summary: note('Bé 14 tháng sốt, ho ngày thứ 2, họng đỏ, phổi trong, không dấu nguy hiểm.'),
      prognosis: note('Tỉnh, chơi được, sốt nhẹ.'),
      doctorAdvice: note('Cho bú, uống nước nhiều lần. Khám lại ngay nếu thở nhanh, bỏ bú, co giật.'),
    });
    await asDoctor('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'J06.9', type: 'PRIMARY' }] });
    const drug = (await api('GET', '/drugs?page=1&pageSize=50')).items.find((d) => d.routeCode);
    const saved = await asDoctor('PUT', `/encounters/${id}/prescription-items`, { items: [{ drugId: drug.id, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 1, durationDays: 5, usageTiming: 'AFTER_MEAL' }] });
    // Trẻ dưới 72 tháng phải ghi người đưa trẻ mới ký được (TT 26/2025).
    if (saved.escortName === null) await asDoctor('PUT', `/encounters/${id}/prescription/required-info`, { escortName: 'Trần Thị Mai', escortRelation: 'Mẹ' });
    const rxVersion = (await asDoctor('GET', `/encounters/${id}/consultation`)).prescription.version;
    await asDoctor('POST', `/encounters/${id}/prescription/sign`, { version: rxVersion });
    await asDoctor('POST', `/encounters/${id}/complete`, { version: await version() });
    if (vaccine && vaccine.doseCount >= 3) await api('POST', `/vaccination-records/patient/${patient.id}`, { vaccineId: vaccine.id, doseNo: 3, administeredDate: dayAt(0).slice(0, 10), place: 'Trạm y tế' });
    check('dựng bệnh nhi + tiền sử sinh + mũi tiêm + lượt khám đã hoàn tất', true, id);

    // ------------------------------------------------------------ Màn hình
    const open = async (width, height) => {
      const ctx = await browser.newContext({ viewport: { width, height }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
      const page = await ctx.newPage();
      page.errors = [];
      page.on('pageerror', (e) => page.errors.push(e.message));
      await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
      await page.goto(`${WEB}/login`);
      await page.fill('#username', USER);
      await page.fill('#password', PASS);
      await page.press('#password', 'Enter');
      await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
      return page;
    };
    const page = await open(1440, 1000);
    const openRecord = async (p) => {
      await p.goto(`${WEB}/patients/${patient.id}`);
      await p.getByRole('button', { name: 'Hồ sơ bệnh án', exact: true }).click({ timeout: 20000 });
      await p.getByText('2. Tiền sử bệnh').waitFor({ timeout: 20000 });
      await p.waitForLoadState('networkidle');
    };
    await openRecord(page);
    const box = page.getByText('2. Tiền sử bệnh').locator('..');
    const seen = (await box.innerText()).replace(/\s+/g, ' ');
    check('tab Hồ sơ bệnh án có Tiền sử sinh đủ 6 ô', /Tiền sử sinh Tuổi thai 39 tuần Cách sinh — Cân nặng 3,2 kg Chiều dài 50 cm Vòng đầu 34 cm Apgar 8\/9/.test(seen), seen);
    if (vaccine) check('mũi đã tiêm tới ngày khám (gồm mũi trong ngày)', seen.includes(`${vaccine.name}: ${vaccine.doseCount >= 3 ? 3 : 2} mũi`));
    else console.log('BỎ QUA mũi tiêm: gói Tiêm chủng đang tắt hoặc chưa có vắc-xin');
    await box.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, 'man-hinh.png') });
    for (const [w, h] of [[1280, 800], [390, 800], [2560, 1300]]) {
      await page.setViewportSize({ width: w, height: h });
      check(`khối tiền sử không tràn ngang ở ${w}px`, await box.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      if (w === 390) await box.screenshot({ path: path.join(OUT, 'man-hinh-390.png') });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.route('**/birth-history', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await openRecord(page);
    await page.getByText('Không tải được tiền sử sinh của bệnh nhân.').waitFor({ timeout: 20000 });
    check('lỗi tải tiền sử sinh: báo tiếng Việt tại chỗ, phần còn lại của phiếu vẫn đọc được', (await box.innerText()).includes('Gia đình'));
    await page.unroute('**/birth-history');

    // ------------------------------------------------------------ Quản lý mẫu in
    await page.goto(`${WEB}/admin/print-templates`);
    await page.getByRole('button', { name: /^Bệnh án/ }).first().click();
    const sheet = page.locator('.ms15').first();
    await sheet.waitFor({ timeout: 20000 });
    await page.fill('#pt-record-healthDepartment', 'TP. Hồ Chí Minh');
    await page.fill('#pt-record-leftSignerRole', 'Bác sỹ phụ trách chuyên môn');
    await page.fill('#pt-record-leftSignerName', 'BS. Lê Thu Hà');
    await page.waitForTimeout(600);
    const previewText = (await sheet.innerText()).replace(/\s+/g, ' ');
    check('xem trước đổi theo ô đang khai', ['TP. Hồ Chí Minh', 'Bác sỹ phụ trách chuyên môn', 'BS. Lê Thu Hà'].every((s) => previewText.includes(s)));
    check('xem trước dùng font Tinos', await page.evaluate(() => document.fonts.check('15px Tinos')));
    await page.screenshot({ path: path.join(OUT, 'quan-ly-mau-in.png') });
    await page.pdf({ path: path.join(OUT, 'in-thu.pdf'), preferCSSPageSize: true, printBackground: true });
    await page.getByRole('button', { name: /^Lưu/ }).first().click();
    await page.waitForTimeout(1500);
    check('đã lưu ô khai của mẫu', (await template()).config.recordForm?.healthDepartment === 'TP. Hồ Chí Minh');

    await page.screenshot({ path: path.join(OUT, 'quan-ly-mau-in-sau-luu.png') });

    // ------------------------------------------------------------ PDF thật
    const pdf = await raw('POST', `/encounters/${id}/medical-record/export`, { reason: 'Kiểm bản in' });
    const bytes = Buffer.from(await pdf.arrayBuffer());
    fs.writeFileSync(path.join(OUT, 'benh-an.pdf'), bytes);
    check('PDF thật dựng được', pdf.status === 200 && bytes.subarray(0, 4).toString() === '%PDF', `${pdf.status}, ${bytes.length} byte`);
    check('không lỗi JavaScript trên trang', page.errors.length === 0, page.errors.join(' | '));
  } catch (e) {
    check('chạy hết kịch bản', false, e.stack);
  } finally {
    await browser.close();
    const now = await template();
    if (now?.id && oldTemplate) await api('PATCH', `/print-templates/${now.id}`, { config: oldTemplate.config, version: now.version }).catch((e) => check('trả mẫu in về như cũ', false, e.message));
    await setSpecialties(oldSpecialties);
    const users = (await api('GET', '/users?limit=100&q=kiemba.bs.')).items.filter((x) => x.username?.startsWith('kiemba.bs.') && x.isActive);
    for (const u of users) await api('PATCH', `/users/${u.id}`, { isActive: false, version: u.version }).catch((e) => check('khoá bác sĩ tạm', false, e.message));
  }
  console.log(failed === 0 ? '\nTẤT CẢ ĐẠT' : `\n${failed} LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('DỪNG:', e.stack);
  process.exit(1);
});
