/* global require, process, console, document, fetch, window, getComputedStyle, crypto */
// KIỂM Gói N3 — "Kiểm soát liều khi kê đơn" (docs/DECISIONS.md #334) trên Chrome thật qua IP LAN HTTP: khối "Kiểm soát liều" ở form Thuốc (hàm lượng, bước liều, hộp "Thêm quy tắc liều", chồng khoảng, bảng quy tắc),
// hai công tắc ở Cấu hình thanh toán, cảnh báo/gợi ý/"Áp dụng"/"Bỏ qua cảnh báo này"/khung chặn ở màn kê đơn, nhắc cân nặng thiếu, độ đậm chữ, nhiều cỡ màn hình.
// Chạy trên công ty THỬ; dữ liệu thử có tiền tố KIEMLIEU. Xong (kể cả khi lỗi giữa chừng) thì trả hai công tắc về mặc định, ngưng thuốc và khoá tài khoản thử.
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/dose-control-check.cjs
const os = require('os');
const path = require('path');
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((infos) => infos ?? []).filter((i) => i.family === 'IPv4' && !i.internal);
  const rank = (a) => (/^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : 9);
  return all.map((i) => i.address).filter((a) => rank(a) < 9).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const TENANT = process.env.UI_AUDIT_TENANT || '01a23273-51f5-78ff-a4bd-3643591a2b40';
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'dose-control-check');
fs.mkdirSync(OUT, { recursive: true });
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|\b50[0-4]\b|\b404\b|stack|UnprocessableEntity|NaN/;
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
const stamp = `KIEMLIEU${Date.now() % 100000}`;
const pad = (n) => String(n).padStart(2, '0');
function dateAgo(years, days = 0) {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

let teardown = async () => {};

(async () => {
  const login = await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: USER, password: PASS }) })).json();
  const token = login.data?.accessToken;
  const apiWith = (bearer) => async (method, url, body) => {
    const res = await fetch(`${WEB}/api/v1${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}`, 'idempotency-key': crypto.randomUUID() }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json.data, raw: json };
  };
  const api = apiWith(token);
  check('đăng nhập tài khoản thử', Boolean(token));

  // ---------------------------------------------------------------- dựng dữ liệu: thuốc viên 250 mg, bệnh nhân 6 tuổi nặng 20 kg và bệnh nhân chưa cân
  const resetSettings = () => api('PATCH', '/clinic-settings', { prescriptionDoseControlEnabled: true, prescriptionDoseBlockEnabled: false });
  await resetSettings();
  const template = (await api('GET', '/drugs?itemType=MEDICINE&limit=1')).body.items[0];
  const ensureCatalog = async (category, code, name) => {
    const list = (await api('GET', `/reference-catalog/${category}`)).body?.items ?? [];
    if (list.length === 0) await api('POST', '/reference-catalog', { category, code, name, sortOrder: 1 });
    return ((await api('GET', `/reference-catalog/${category}`)).body?.items ?? [])[0]?.code ?? code;
  };
  const dosageFormCode = await ensureCatalog('DOSAGE_FORM', 'VIEN_NEN', 'Viên nén');
  const countryCode = await ensureCatalog('COUNTRY_OF_ORIGIN', 'VN', 'Việt Nam');
  const manufacturerCode = await ensureCatalog('MANUFACTURER', 'KIEM_HANG', 'Hãng kiểm');
  const drugBody = {
    code: stamp, name: `${stamp} Thuốc viên 250 mg`, itemType: 'MEDICINE', isBatchManaged: false, baseUnitCode: 'DV00003', defaultSellPrice: 2000, unitPricingEnabled: false, internalUseOnly: false,
    drugGroupCode: template.drugGroupCode, routeCode: template.routeCode, manufacturerCode, controlType: 'NORMAL', isPrescriptionOnly: true, isSplittable: true, isTraditional: false,
    doseMode: 'SCHEDULED', registrationNumber: `${stamp}-SDK`, dosageForm: dosageFormCode, countryOfOrigin: countryCode,
    ingredients: template.ingredients.map((i) => ({ activeIngredientCode: i.activeIngredientCode, strengthValue: i.strengthValue, strengthUnitCode: i.strengthUnitCode })), units: [],
  };
  const created = await api('POST', '/drugs', drugBody);
  check('tạo thuốc thử qua API', created.status === 200 || created.status === 201, String(created.status));
  const drug = created.body;
  const tempUsers = [];
  teardown = async () => {
    await resetSettings();
    const version = async (url) => { const { body } = await api('GET', url); return (body?.user ?? body)?.version; };
    for (const url of [`/drugs/${drug.id}`, ...tempUsers.map((id) => `/users/${id}`)]) {
      const res = await api('PATCH', url, { isActive: false, version: await version(url) });
      if (res.status !== 200) console.error('Chưa dọn được', url, res.status);
    }
  };

  const doctorRole = ((await api('GET', '/roles')).body?.items ?? []).find((r) => r.name === 'doctor');
  const docUser = `kiemlieu.bs.${Date.now() % 100000}`;
  const docPass = 'Kiem@Lieu123!';
  const docCreated = await api('POST', '/users', { username: docUser, password: docPass, fullName: `${stamp} Bác sĩ`, displayName: `BS. ${stamp}`, roleIds: [doctorRole.id] });
  check('tạo bác sĩ thử', docCreated.status === 200, String(JSON.stringify(docCreated.raw?.error ?? '')));
  const doctor = docCreated.body;
  tempUsers.push(doctor.id);
  const docLogin = await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: docUser, password: docPass }) })).json();
  const docApi = apiWith(docLogin.data.accessToken);
  const phone = () => '09' + String(Math.floor(10000000 + Math.random() * 89999999));
  const newPatient = async (name, dob) => {
    const adult = Number(dob.slice(0, 4)) <= new Date().getFullYear() - 18 ? { nationalId: '079' + String(Math.floor(100000000 + Math.random() * 899999999)) } : {};
    return (await api('POST', '/patients', { fullName: `${stamp} ${name}`, dob, gender: 'male', phone: phone(), address: { street: '12 Nguyễn Huệ' }, ...adult })).body;
  };
  /** Lượt khám đang khám, có (hoặc không có) cân nặng; trả về id lượt khám. */
  const encounterFor = async (patient, weightKg) => {
    const res = await api('POST', '/reception/direct', {
      patientId: patient.id, doctorId: doctor.id, services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150000, quantity: 1 }],
      receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL', allowsDeferredPayment: true, checkedInAt: new Date().toISOString(),
      ...(weightKg ? { weightGram: Math.round(weightKg * 1000), heightMm: 1100 } : {}),
    });
    if (res.status !== 200) throw new Error(`Không tạo được lượt khám: ${res.status} ${String(JSON.stringify(res.raw)).slice(0, 300)}`);
    const id = res.body.id;
    const pay = await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: 1 });
    if (pay.status !== 200) console.log('thu tiền lỗi', pay.status, JSON.stringify(pay.raw?.error));
    const start = await docApi('POST', `/encounters/${id}/start`, { version: 1 });
    await docApi('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
    if (start.status !== 200) console.log('start lỗi', start.status, JSON.stringify(start.raw?.error), JSON.stringify(res.body).slice(0, 300));
    return { id, start: start.status };
  };
  const child = await newPatient('Bé 6 tuổi', dateAgo(6));
  const noWeight = await newPatient('Chưa cân', dateAgo(6));
  const enc = await encounterFor(child, 20);
  const encNoWeight = await encounterFor(noWeight, null);
  check('dựng 2 lượt khám đang khám (có / chưa có cân nặng)', enc.start === 200 && encNoWeight.start === 200, `${enc.start} ${encNoWeight.start}`);

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const newSession = async (user, pass, size = { width: 1440, height: 900 }) => {
    const ctx = await browser.newContext({ viewport: size });
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    await page.route('**/config.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
    await page.goto(WEB + '/login');
    await page.fill('#username', user);
    await page.fill('#password', pass);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    return { ctx, page };
  };
  const { page: adminPage } = await newSession(USER, PASS);
  let page = adminPage;
  const text = (p = page) => p.evaluate(() => document.body.innerText);
  const shot = (name, p = page) => p.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
  const weights = (p, selector) => p.evaluate((sel) => [...document.querySelectorAll(sel)].map((e) => Number(getComputedStyle(e).fontWeight)), selector);

  // ---------------------------------------------------------------- A. Form Thuốc: khối "Kiểm soát liều"
  await page.goto(`${WEB}/admin/catalog-pharmacy`);
  await page.getByPlaceholder(/Tìm/).first().fill(stamp);
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: 'Sửa', exact: true }).first().click();
  await page.getByLabel('Kiểm soát liều', { exact: true }).waitFor({ timeout: 15000 });
  const section = page.getByLabel('Kiểm soát liều', { exact: true });
  await section.scrollIntoViewIfNeeded();
  let t = await text();
  check('khối "Kiểm soát liều" có hàm lượng, bước liều và ghi chú nguồn nhập', t.includes('Hàm lượng') && t.includes('Bước liều') && t.includes('Nhập theo tờ hướng dẫn sử dụng của thuốc.'));
  check('chưa có quy tắc: hiện trạng thái trống', t.includes('Thuốc này chưa có quy tắc liều'));
  check('hoạt chất tính liều chỉ đọc', t.includes('Hoạt chất tính liều'));
  await shot('A1-khoi-kiem-soat-lieu');
  await page.fill('#drug-dose-strength', '250');
  await page.fill('#drug-dose-strength-per', '1');
  await page.getByRole('button', { name: 'Thêm quy tắc riêng' }).click();
  const dialog = page.getByRole('dialog', { name: 'Thêm quy tắc liều' });
  await dialog.waitFor({ timeout: 10000 });
  t = await dialog.innerText();
  check('hộp "Thêm quy tắc liều": đủ trường và 4 thẻ kiểu liều', ['Tên nhóm', 'Tuổi từ', 'Đến (không tính)', 'Cân nặng từ', 'mg/kg/ngày chia N lần', 'mg/kg/lần, cách giờ', 'Liều cố định mỗi lần', 'Không dùng (chống chỉ định theo tuổi)', 'Liều thấp', 'Liều cao', 'Xem thử'].every((s) => t.includes(s)));
  check('hộp có nút Huỷ, Lưu và nhập tiếp, Lưu', (await dialog.getByRole('button', { name: 'Lưu và nhập tiếp' }).count()) === 1 && (await dialog.getByRole('button', { name: 'Lưu', exact: true }).count()) === 1);
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click();
  await page.waitForTimeout(300);
  check('lưu khi thiếu liều: báo lỗi từng ô, hộp vẫn mở', (await dialog.getByText('Nhập liều thấp.').count()) === 1 && (await dialog.count()) === 1);
  await dialog.locator('#dose-rule-label').fill('Trẻ 1 tháng – dưới 12 tuổi');
  await dialog.getByLabel('Tuổi từ').fill('1');
  await dialog.locator('#dose-rule-age-from-unit').click();
  await page.getByRole('option', { name: 'tháng' }).click();
  await dialog.getByLabel('Đến (không tính)').fill('12');
  await dialog.locator('#dose-rule-dose-low').fill('10');
  await dialog.locator('#dose-rule-dose-high').fill('15');
  await dialog.locator('#dose-rule-interval').fill('4');
  await dialog.locator('#dose-rule-doses-per-day').fill('4');
  await dialog.locator('#dose-rule-max-day').fill('60');
  t = await dialog.innerText();
  check('"Xem thử" tính theo cân nặng mẫu 20 kg: 200 – 300 mg, đổi sang viên', /200 – 300 mg\/lần/.test(t) && /0,8 – 1,2/.test(t) && /tối đa 1\.200 mg\/ngày/.test(t), t.match(/Xem thử[\s\S]{0,260}/)?.[0]?.replace(/\n/g, ' '));
  await shot('A2-hop-quy-tac');
  check('hộp quy tắc không tràn ngang', await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click();
  await dialog.waitFor({ state: 'detached', timeout: 8000 });
  t = await section.innerText();
  check('bảng quy tắc hiện đúng dòng vừa nhập', t.includes('Trẻ 1 tháng – dưới 12 tuổi') && t.includes('1 tháng – dưới 12 tuổi') && t.includes('10 – 15 mg/kg') && t.includes('Cách ≥ 4 giờ, tối đa 4 lần/ngày') && t.includes('60 mg/kg/ngày'));
  // Thêm dòng chồng khoảng → cảnh báo vàng, không lưu được
  await page.getByRole('button', { name: 'Thêm quy tắc riêng' }).click();
  await dialog.waitFor();
  await dialog.getByLabel('Tuổi từ').fill('5');
  await dialog.getByLabel('Đến (không tính)').fill('15');
  await dialog.locator('#dose-rule-dose-low').fill('5');
  await dialog.locator('#dose-rule-dose-high').fill('6');
  await page.waitForTimeout(200);
  check('dòng chồng khoảng: khung vàng nêu dòng bị chồng', /chồng lên dòng/.test(await dialog.innerText()));
  await dialog.getByRole('button', { name: 'Lưu', exact: true }).click();
  await page.waitForTimeout(300);
  check('chồng khoảng: không lưu, hộp vẫn mở', (await dialog.count()) === 1);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('Esc đóng hộp quy tắc, không đóng form Thuốc', (await dialog.count()) === 0 && (await section.count()) === 1);
  // thêm quy tắc "Không dùng" cho dưới 1 tháng bằng Enter để lưu
  await page.getByRole('button', { name: 'Thêm quy tắc riêng' }).click();
  await dialog.waitFor();
  await dialog.getByRole('button', { name: /Không dùng/ }).click();
  await dialog.getByLabel('Đến (không tính)').fill('1');
  await dialog.locator('#dose-rule-age-to-unit').click();
  await page.getByRole('option', { name: 'tháng' }).click();
  await dialog.locator('#dose-rule-label').fill('Sơ sinh');
  await dialog.locator('#dose-rule-label').press('Enter');
  await dialog.waitFor({ state: 'detached', timeout: 8000 });
  check('Enter trong hộp lưu quy tắc (không lưu cả thuốc): có chip đỏ "Không dùng"', (await section.innerText()).includes('Không dùng') && (await page.getByLabel('Kiểm soát liều', { exact: true }).count()) === 1);
  await shot('A3-bang-quy-tac');
  await shot('A3b-truoc-luu');
  await page.getByRole('button', { name: /^Lưu$/ }).last().click();
  await page.waitForTimeout(2000);
  await shot('A3c-sau-luu');
  const saved = (await api('GET', `/drugs/${drug.id}`)).body;
  check('lưu thuốc: máy chủ nhận hàm lượng và 2 quy tắc', saved.doseStrengthMg === 250 && saved.doseStrengthPer === 1 && saved.doseRules.length === 2, JSON.stringify({ mg: saved.doseStrengthMg, rules: saved.doseRules.length }));
  // chi tiết thuốc: bảng chỉ đọc
  await page.goto(`${WEB}/admin/catalog-pharmacy`);
  await page.getByPlaceholder(/Tìm/).first().fill(stamp);
  await page.waitForTimeout(1200);
  await page.getByText(drug.code, { exact: false }).first().click();
  await page.waitForTimeout(800);
  t = await text();
  check('chi tiết thuốc có khối "Kiểm soát liều" chỉ đọc kèm hàm lượng và bước liều', t.includes('Kiểm soát liều') && /Hàm lượng 250 mg mỗi 1/.test(t) && t.includes('Bước liều') && t.includes('Trẻ 1 tháng – dưới 12 tuổi'));
  await shot('A4-chi-tiet-thuoc');

  // ---------------------------------------------------------------- B. Hai công tắc ở Cấu hình thanh toán
  await page.goto(`${WEB}/admin/system-config`);
  await page.getByText('Cấu hình thanh toán', { exact: true }).first().click();
  await page.waitForTimeout(800);
  const ctl = page.getByRole('checkbox', { name: 'Kiểm soát liều khi kê đơn', exact: true });
  const blk = page.getByRole('checkbox', { name: 'Chặn ký khi liều vi phạm quy tắc', exact: true });
  await ctl.waitFor({ timeout: 15000 });
  check('hai công tắc có mặt, mặc định: kiểm soát BẬT, chặn ký TẮT', (await ctl.isChecked()) && !(await blk.isChecked()));
  await ctl.evaluate((e) => e.scrollIntoView({ block: 'center' }));
  await shot('B1-cong-tac');
  await ctl.click({ force: true });
  await page.waitForTimeout(800);
  check('tắt kiểm soát: công tắc chặn ký bị khoá', await blk.isDisabled());
  check('tắt kiểm soát: máy chủ nhận', (await api('GET', '/clinic-settings')).body.prescriptionDoseControlEnabled === false);
  await ctl.click({ force: true });
  await page.waitForTimeout(800);
  // lỗi lưu: công tắc giữ vị trí cũ + khung lỗi có Thử lại
  await page.route('**/api/v1/clinic-settings', (route) => (route.request().method() === 'PATCH' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'x' } }) }) : route.continue()));
  await blk.click({ force: true });
  await page.waitForTimeout(1200);
  t = await text();
  check('lưu lỗi: công tắc giữ vị trí cũ + "Chưa lưu được cấu hình" + Thử lại', !(await blk.isChecked()) && t.includes('Chưa lưu được cấu hình') && (await page.getByRole('button', { name: 'Thử lại' }).count()) >= 1);
  check('lưu lỗi: không lộ mã/thông điệp thô', !FORBIDDEN.test(t));
  await shot('B2-loi-luu');
  await page.unroute('**/api/v1/clinic-settings');

  // ---------------------------------------------------------------- C. Màn kê đơn (đăng nhập bằng bác sĩ thử: kê đơn chỉ phạm vi cá nhân)
  page = (await newSession(docUser, docPass)).page;
  const items = (qty) => [{ drugId: drug.id, doseMode: 'SCHEDULED', doseMorning: qty, doseNoon: qty, doseAfternoon: qty, doseEvening: qty, durationDays: 3, usageTiming: 'AFTER_MEAL' }];
  const openRx = async (encounterId, p = page) => {
    await p.goto(`${WEB}/encounters/${encounterId}`);
    await p.getByRole('button', { name: /Kê đơn thuốc/ }).first().click({ timeout: 20000 });
    await p.waitForTimeout(1500);
  };
  const saveItems = (encounterId, qty) => docApi('PUT', `/encounters/${encounterId}/prescription-items`, { items: items(qty) });
  const s1 = await saveItems(enc.id, 2); // 2 viên × 4 buổi = 8 viên = 2.000 mg / 20 kg = 100 mg/kg/ngày > 60
  check('lưu đơn nháp 2 viên × 4 buổi qua API', s1.status === 200, String(s1.status));
  await openRx(enc.id);
  t = await text();
  check('đơn vượt liều: cảnh báo vàng nêu mg/kg/ngày vượt trần + nút "Bỏ qua cảnh báo này"', /mg\/kg\/ngày/.test(t) && (await page.getByRole('button', { name: 'Bỏ qua cảnh báo này' }).count()) >= 1, (t.match(/[^\n]*mg\/kg\/ngày[^\n]*/) ?? [])[0]);
  check('có gợi ý liều + nút "Áp dụng"', t.includes('Gợi ý theo') && (await page.getByRole('button', { name: /^Áp dụng/ }).count()) === 1, (t.match(/Gợi ý theo[^\n]*/) ?? [])[0]);
  check('không lộ mã/thông điệp thô ở màn kê đơn', !FORBIDDEN.test(t));
  await shot('C1-canh-bao-vang');
  const signBtn = page.getByRole('button', { name: /^Ký đơn/ });
  check('chế độ mặc định chỉ cảnh báo: nút Ký đơn vẫn bật', await signBtn.isEnabled(), (t.match(/Chưa ký được[\s\S]{0,250}/) ?? [])[0]);
  await page.getByRole('button', { name: 'Bỏ qua cảnh báo này' }).first().click();
  await page.waitForTimeout(1200);
  t = await text();
  check('bỏ qua cảnh báo: dòng xám "Đã bỏ qua cảnh báo liều" + "Hiện lại"', t.includes('Đã bỏ qua cảnh báo liều cho thuốc này') && (await page.getByRole('button', { name: 'Hiện lại' }).count()) >= 1);
  await shot('C2-da-bo-qua');
  await page.getByRole('button', { name: 'Hiện lại' }).first().click();
  await page.waitForTimeout(1200);
  check('"Hiện lại": cảnh báo vàng trở về', (await page.getByRole('button', { name: 'Bỏ qua cảnh báo này' }).count()) >= 1);
  const before = (await docApi('GET', `/encounters/${enc.id}/consultation`)).body.prescription;
  await page.getByRole('button', { name: /^Áp dụng/ }).click();
  await page.waitForTimeout(1800);
  const after = (await docApi('GET', `/encounters/${enc.id}/consultation`)).body.prescription;
  const doses = (rx) => rx.items[0] && [rx.items[0].doseMorning, rx.items[0].doseNoon, rx.items[0].doseAfternoon, rx.items[0].doseEvening];
  check('"Áp dụng": liều trên đơn đổi theo gợi ý (đủ 4 buổi vì đã có liều ở 4 buổi)', JSON.stringify(doses(before)) !== JSON.stringify(doses(after)) && doses(after).every((d) => d > 0 && d < 2), JSON.stringify([doses(before), doses(after)]));
  t = await text();
  check('sau "Áp dụng": dòng xanh "trong khoảng" hoặc không còn cảnh báo vượt liều', !(await page.getByRole('button', { name: 'Bỏ qua cảnh báo này' }).count()) || /trong khoảng|đạt/i.test(t));
  await shot('C3-sau-ap-dung');

  // chế độ chặn
  await api('PATCH', '/clinic-settings', { prescriptionDoseBlockEnabled: true });
  await saveItems(enc.id, 2);
  await openRx(enc.id);
  t = await text();
  const redBox = page.locator('[role="alert"]', { hasText: 'Phòng khám đang chặn ký' });
  check('chế độ chặn: khung đỏ vượt trần ngày, KHÔNG có nút "Bỏ qua cảnh báo này" trong khung đó', (await redBox.count()) === 1 && (await redBox.getByRole('button').count()) === 0);
  await redBox.scrollIntoViewIfNeeded();
  check('chế độ chặn: Ký đơn khoá + nêu lý do', (await signBtn.isDisabled()) && /Có (liều vượt mức tối đa|thuốc không dùng cho tuổi này)/.test(t));
  await shot('C4-khung-do');
  await api('PATCH', '/clinic-settings', { prescriptionDoseBlockEnabled: false });

  // thiếu cân nặng
  await saveItems(encNoWeight.id, 1);
  await openRx(encNoWeight.id);
  t = await text();
  check('chưa có cân nặng: dòng nhắc + nút "Nhập cân nặng"', /Chưa có cân nặng/.test(t) && (await page.getByRole('button', { name: 'Nhập cân nặng' }).count()) === 1);
  await shot('C5-thieu-can-nang');
  await page.getByRole('button', { name: 'Nhập cân nặng' }).click();
  await page.waitForTimeout(700);
  check('nút mở hộp Sinh hiệu', (await page.locator('[role="dialog"]').count()) >= 1);
  await page.keyboard.press('Escape');

  // lỗi kiểm liều (máy chủ không trả được) → báo, không chặn ký: giả lập bằng cách tắt hẳn kiểm liều
  await api('PATCH', '/clinic-settings', { prescriptionDoseControlEnabled: false });
  await openRx(enc.id);
  t = await text();
  check('tắt kiểm soát liều: màn kê đơn không còn cảnh báo/gợi ý liều', !t.includes('Gợi ý theo') && (await page.getByRole('button', { name: /^Áp dụng/ }).count()) === 0);
  await resetSettings();

  // ---------------------------------------------------------------- D. Độ đậm chữ + cỡ màn hình
  await openRx(enc.id);
  await saveItems(enc.id, 2);
  await openRx(enc.id);
  const w = await weights(page, '[role="alert"], [role="alert"] *');
  check('màn kê đơn: độ đậm chữ ≤ 600', w.every((x) => x <= 600), JSON.stringify([...new Set(w)]));
  for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }, { width: 2560, height: 1080 }]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    check(`kê đơn ${size.width}×${size.height}: không cuộn ngang`, !overflow);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  check('không có lỗi JS trên trang', page.errors.length === 0, page.errors.join(' | ').slice(0, 200));

  await teardown();
  await browser.close();
  console.log(failed === 0 ? '\nTẤT CẢ ĐẠT' : `\n${failed} MỤC LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('LỖI KỊCH BẢN:', e);
  await teardown().catch((err) => console.error('Chưa dọn được', err.message));
  process.exit(2);
});
