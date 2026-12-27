/* global require, process, console, document, window, fetch */
// KIỂM CA THẬT "Liên thông tiêm chủng quốc gia" (gói Nhi N9, docs/DECISIONS.md #353) trên Chrome qua IP LAN HTTP, CÔNG TY THỬ (bản ghi KIEM*). Hệ thống quốc gia là MÁY CHỦ GIẢ do
// script tự mở ở 127.0.0.1, không bao giờ gọi hệ thống thật. API phải chạy trên cùng máy với script.
// Luồng: Cấu hình (bật, địa chỉ, tài khoản, kiểm tra kết nối bị từ chối rồi thành công, khoá/mở "Bật gửi") → Ghi mũi tiêm (dòng nhắc thiếu, Bổ sung, lưu lỗi giữ dữ liệu, ký) →
// menu Liên thông → danh sách (Cần bổ sung vắc-xin → danh mục nhập kháng nguyên → Chờ gửi, khoá Gửi ngay khi chưa bật) → gửi bị từ chối → Xem lỗi → Gửi lại → Đã gửi →
// khối ở hồ sơ bệnh nhân → lỗi tải → font/độ đậm/3 cỡ màn hình → tắt thì ẩn hết. Cuối cùng trả lại cấu hình, kháng nguyên, khoá người dùng thử, ngưng phòng thử.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccination-interop-check.cjs
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'vaccination-interop-check');
fs.mkdirSync(OUT, { recursive: true });
function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((i) => i ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  return all.find((a) => a.startsWith('192.168.5.')) ?? all.find((a) => a.startsWith('192.168.')) ?? all[0];
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const RAW = /TypeError|Cannot read|prisma|ECONN|SERVICE_UNAVAILABLE|INTERNAL|undefined|NaN/;
const stamp = Date.now().toString().slice(-6);
const BABY = `KIEM Bé liên thông ${stamp}`;
const ROOM = `KIEM Phòng tiêm ${stamp}`;
const PASS = 'Kiem@Hdt123!';
const NURSE = `kiemlt.dd.${stamp}`;
const DOC = `kiemlt.bs.${stamp}`;
let failed = 0;
let total = 0;
function check(label, ok, extra = '') {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${extra ? '  → ' + extra : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const vnToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

async function api(method, p, token, json) {
  const res = await fetch(`${WEB}/api/v1${p}`, {
    method,
    headers: { ...(json ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(method !== 'GET' ? { 'idempotency-key': crypto.randomUUID() } : {}) },
    body: json ? JSON.stringify(json) : undefined,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${p} → ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body.data;
}
const login = async (username, password) => (await api('POST', '/auth/login', null, { tenantId: TENANT, username, password })).accessToken;

async function startEncounter(admin, doc, doctorId, patientId) {
  const settings = await api('GET', '/clinic-settings', admin);
  const deferred = settings.deferredPaymentEnabled === true;
  const checkIn = await api('POST', '/reception/direct', admin, {
    patientId,
    doctorId,
    services: [{ examTypeCode: 'KT', examTypeName: 'Khám trước tiêm', examTypePrice: 0, quantity: 1 }],
    receptionTypeCode: 'RT_NEW',
    examFormCode: 'EF_NORMAL',
    allowsDeferredPayment: deferred,
    checkedInAt: new Date().toISOString(),
  });
  if (!deferred) {
    const exam = await api('GET', `/billing/invoices/${checkIn.id}`, admin).catch(() => null);
    if (exam?.status === 'UNPAID') await api('POST', `/billing/invoices/${checkIn.id}/pay`, admin, { method: 'CASH', version: exam.version });
  }
  await api('POST', `/encounters/${checkIn.id}/start`, doc, { version: 1 });
  await api('PUT', `/encounters/${checkIn.id}/diagnoses`, doc, { diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
  return checkIn.id;
}

async function orderAndSign(doc, encounterId, items) {
  const saved = await api('PUT', `/encounters/${encounterId}/vaccination-orders/draft`, doc, { version: null, items });
  const draft = saved.orders.find((o) => o.status === 'DRAFT');
  return (await api('POST', `/encounters/${encounterId}/vaccination-orders/draft/sign`, doc, { version: draft.version })).orders.find((o) => o.id === draft.id);
}

const newPhone = () => `09${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

async function setup() {
  const admin = await login('dev.admin', 'Dev@12345');
  const roles = (await api('GET', '/roles', admin)).items;
  const roleId = (name) => roles.find((r) => r.name === name).id;
  await api('POST', '/users', admin, { username: NURSE, password: PASS, fullName: `KIEMLT Điều dưỡng ${stamp}`, displayName: `Đd. KIEM ${stamp}`, roleIds: [roleId('nurse')] });
  const doctor = await api('POST', '/users', admin, { username: DOC, password: PASS, fullName: `KIEMLT Bác sĩ ${stamp}`, displayName: `BS. KIEMLT ${stamp}`, roleIds: [roleId('doctor')] });
  const doc = await login(DOC, PASS);

  // Phòng tiêm thử mới mỗi lượt (bàn trực tính theo ngày nên lượt chạy trước không chiếm bàn của lượt này).
  const room = await api('POST', '/rooms', admin, { name: ROOM, roomKind: 'VACCINATION' });
  const desk = await api('POST', '/exam-stations', admin, { roomId: room.id, name: 'Bàn 1' });
  const nurse = await login(NURSE, PASS);
  await api('POST', '/vaccination-queue/session', nurse, { roomId: room.id, stationId: desk.id });

  // Bé 1: gói đã thu + chỉ định ký các mũi đến hạn.
  const catalog = await api('GET', '/vaccine-packs/catalog', admin);
  const template = catalog.items.find((t) => /KIEM Gói 0 – 11 tháng/.test(t.name) && t.isActive);
  if (!template) throw new Error('Thiếu gói mẫu "KIEM Gói 0 – 11 tháng…" (dữ liệu kiểm lát 5a)');
  const vaccineById = new Map(catalog.vaccines.map((v) => [v.id, v]));
  const items = template.items.map((i) => ({ vaccineId: i.vaccineId, doseNo: i.doseNo, drugId: i.defaultProduct?.drugId ?? vaccineById.get(i.vaccineId).products.find((p) => p.isActive && p.unitPrice !== null).drugId, manualPlannedDate: null }));
  const patient = await api('POST', '/patients', admin, { fullName: BABY, dob: addDays(vnToday(), -70), gender: 'male', phone: newPhone() });
  const pack = await api('POST', '/vaccine-packs', admin, { templateId: template.id, buyer: { kind: 'PATIENT', patientId: patient.id }, extraDiscountPercent: 0, items, confirm: true });
  const inv = await api('GET', `/billing/pack-invoices/${pack.invoiceId}`, admin);
  await api('POST', `/billing/pack-invoices/${pack.invoiceId}/pay`, admin, { method: 'CASH', version: inv.version });
  const encounterId = await startEncounter(admin, doc, doctor.id, patient.id);
  const view = await api('GET', `/encounters/${encounterId}/vaccination-orders`, doc);
  const due = view.packDoses.filter((d) => d.eligibleToday && (d.scheduleTag === 'DUE' || d.scheduleTag === 'OVERDUE'));
  if (due.length === 0) throw new Error('Gói mẫu không có mũi đến hạn cho bé 70 ngày tuổi');
  const order = await orderAndSign(
    doc,
    encounterId,
    due.map((d) => ({ kind: 'PACK', packItemId: d.packItemId })),
  );

  const item = order.items[0];
  const warehouses = (await api('GET', '/warehouses', admin)).items;
  const main = warehouses.find((w) => w.isDefault) ?? warehouses[0];
  const drug = await api('GET', `/drugs/${item.product.drugId}`, admin);
  const receipt = await api('POST', '/inventory/receipts', admin, { warehouseId: main.id, receiptType: 'OPENING_BALANCE', lines: [{ drugId: item.product.drugId, unitCode: drug.baseUnitCode, quantity: 5, unitCost: 150000, batchNo: `KIEMLT${stamp}`, expiryDate: addDays(vnToday(), 365) }] });
  await api('POST', `/inventory/receipts/${receipt.id}/approve`, admin, { version: receipt.version });
  return { admin, nurse, encounterId, patientId: patient.id, item };
}

/** Hệ thống quốc gia giả: `mode.auth` / `mode.submit` quyết định nhận hay từ chối. */
const mode = { auth: 'reject', submit: 'reject' };
const received = [];
function fakeGateway() {
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const reply = (status, body) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (req.url === '/auth') return mode.auth === 'ok' ? reply(200, { token: 'kiem-token' }) : reply(401, { message: 'Sai tài khoản hoặc mật khẩu' });
      received.push({ auth: req.headers.authorization, body: JSON.parse(raw || '{}') });
      return mode.submit === 'ok' ? reply(200, { message: 'OK' }) : reply(400, { message: 'KIEM Mã phường không hợp lệ' });
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` })));
}

(async () => {
  const s = await setup();
  const gateway = await fakeGateway();
  const before = await api('GET', '/vaccination-interop/settings', s.admin);
  const vaccineId = s.item.vaccineId;
  const vaccineOf = async () => (await api('GET', '/vaccines', s.admin)).items.find((v) => v.id === vaccineId);
  const vaccineBefore = await vaccineOf();
  // Lượt chạy hỏng trước có thể để lại giá trị thử.
  if (/^KIEM/.test(vaccineBefore.interopAntigen ?? '')) vaccineBefore.interopAntigen = null;
  const saveAntigen = async (interopAntigen) => {
    const v = await vaccineOf();
    if ((v.interopAntigen ?? null) !== interopAntigen) await api('PATCH', `/vaccines/${v.id}`, s.admin, { version: v.version, name: v.name, disease: v.disease, postVaccinationAdvice: v.postVaccinationAdvice, isActive: v.isActive, interopAntigen });
  };
  await saveAntigen(null);
  // Bắt đầu từ trạng thái TẮT.
  await api('PATCH', '/vaccination-interop/settings', s.admin, { enabled: false, sendEnabled: false, gatewayUrl: 'https://kiem.invalid' });

  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const jsErrors = [];
  async function open(username, password) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (e) => jsErrors.push(e.message));
    await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
    await page.goto(WEB + '/login');
    await page.fill('#username', username);
    await page.fill('#password', password);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    return page;
  }
  const shot = (page, name) => page.screenshot({ path: path.join(OUT, name) });
  const mainText = async (page) => flat(await page.locator('main').last().innerText());
  const navText = async (page) => flat(await page.locator('nav').first().innerText());
  const closeFailure = async (page) => {
    const failure = page.locator('[aria-labelledby="system-failure-title"]');
    if (await failure.count()) await failure.getByRole('button', { name: 'Đóng' }).last().click();
  };
  const pick = async (page, scope, id, text) => {
    await scope.locator(`#${id}`).click();
    await scope.locator(`#${id}`).fill(text);
    await page.getByRole('option').first().click();
  };

  try {
    const page = await open('dev.admin', 'Dev@12345');
    check('đang tắt: không có mục Liên thông › Tiêm chủng', !/Liên thông/.test(await navText(page)) || (await page.locator('a[href="/vaccination-interop/submissions"]').count()) === 0);
    await page.goto(`${WEB}/vaccination-interop/submissions`);
    await page.getByText('Liên thông tiêm chủng đang tắt').waitFor();
    check('đang tắt: mở thẳng đường dẫn thì báo cách bật', true);

    // ── Cấu hình ──
    await page.goto(`${WEB}/admin/system-config`);
    const pills = page.getByRole('button', { name: /^Liên thông (đơn thuốc|tiêm chủng)$/ });
    await pills.nth(1).waitFor();
    check('pill "Liên thông tiêm chủng" ngay sau "Liên thông đơn thuốc"', (await pills.allInnerTexts()).join('|') === 'Liên thông đơn thuốc|Liên thông tiêm chủng');
    await pills.nth(1).click();
    await page.getByRole('button', { name: 'Có liên thông', exact: true }).click();
    const sendOn = page.getByRole('button', { name: 'Bật, tự gửi sau khi ký' });
    check('"Bật, tự gửi sau khi ký" khoá khi chưa kết nối được', await sendOn.isDisabled());
    await page.fill('#vi-url', 'ftp://sai');
    check('địa chỉ sai → báo tại chỗ, khoá Lưu', (await page.getByText('Địa chỉ phải bắt đầu bằng https://.').count()) === 1 && (await page.getByRole('button', { name: 'Lưu', exact: true }).isDisabled()));
    await page.fill('#vi-url', gateway.url);
    const SETTINGS = /\/api\/v1\/vaccination-interop\/settings$/;
    await page.route(SETTINGS, (r) => (r.request().method() === 'PATCH' ? r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'TypeError: ECONN prisma' } }) }) : r.continue()));
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    await page.waitForTimeout(700);
    await closeFailure(page);
    check('lưu cấu hình lỗi 503 → tiếng Việt, giữ địa chỉ đang nhập', !RAW.test(await mainText(page)) && (await page.inputValue('#vi-url')) === gateway.url);
    await page.unroute(SETTINGS);
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    await page.getByText('Đã lưu.').waitFor();
    const table = page.getByRole('table', { name: 'Tài khoản liên thông tiêm chủng' });
    const branchRow = table.locator('tbody tr').first();
    await branchRow.getByRole('button', { name: /Nhập tài khoản|Sửa/ }).click();
    const acc = page.getByRole('dialog', { name: 'Tài khoản liên thông' });
    await acc.locator('#vi-facility').fill('KIEM Phòng khám Nhi');
    await acc.locator('#vi-username').fill('kiem.antam');
    await acc.locator('#vi-password').fill('kiem-mat-khau');
    await shot(page, 'a-tai-khoan.png');
    await acc.locator('#vi-password').press('Enter');
    await acc.waitFor({ state: 'detached' });
    await branchRow.getByText('kiem.antam').waitFor();
    check('Enter lưu tài khoản; "Đã lưu", "Chưa kết nối"', /kiem\.antam.*Đã lưu.*Chưa kết nối/.test(flat(await branchRow.innerText())), flat(await branchRow.innerText()));
    await branchRow.getByRole('button', { name: 'Kiểm tra kết nối' }).click();
    await page.getByText('Sai tài khoản hoặc mật khẩu').waitFor();
    check('kết nối bị từ chối → nguyên văn lỗi, vẫn khoá "Bật gửi"', await sendOn.isDisabled());
    mode.auth = 'ok';
    await branchRow.getByRole('button', { name: 'Kiểm tra kết nối' }).click();
    await page.getByText('Đã đăng nhập được bằng tài khoản kiem.antam. Chưa gửi mũi tiêm nào.').waitFor();
    await branchRow.getByText('Đã kết nối').waitFor();
    check('kết nối được → "Đã kết nối" + giờ, mở khoá "Bật gửi", chưa gửi gì', (await sendOn.isEnabled()) && received.length === 0);
    await shot(page, 'a-cau-hinh.png');

    // ── Ghi mũi tiêm ──
    const nurse = await open(NURSE, PASS);
    await nurse.goto(`${WEB}/vaccination/queue`);
    const row = nurse.locator('tr', { hasText: BABY }).first();
    await row.getByRole('button', { name: 'Gọi vào' }).click();
    await row.getByRole('button', { name: 'Tiêm' }).click();
    const adm = nurse.getByRole('dialog', { name: 'Ghi mũi tiêm' });
    const warn = adm.getByText(/Thiếu \d+ mục để gửi hệ thống tiêm chủng quốc gia\. Vẫn tiêm được\./);
    await warn.waitFor();
    const n0 = Number(/Thiếu (\d+)/.exec(await warn.innerText())[1]);
    await shot(nurse, 'b-ghi-mui.png');
    await adm.getByRole('button', { name: 'Bổ sung' }).click();
    const prof = nurse.getByRole('dialog', { name: 'Thông tin tiêm chủng quốc gia' });
    await prof.getByText(/Còn thiếu \d+ mục bắt buộc/).waitFor();
    await shot(nurse, 'b-bo-sung.png');
    await prof.locator('#ip-national-id').fill('12');
    await prof.getByRole('button', { name: 'Lưu' }).click();
    check('số định danh sai định dạng → báo tại ô', (await prof.getByText('Số định danh gồm 9 đến 12 ký tự.').count()) === 1);
    const NID = `0792${Date.now().toString().slice(-8)}`;
    await prof.locator('#ip-national-id').fill(NID);
    await pick(nurse, prof, 'ip-ethnicity', 'Kinh');
    await pick(nurse, prof, 'ip-permanent-province', 'Hồ Chí Minh');
    await pick(nurse, prof, 'ip-permanent-ward', 'Bàn Cờ');
    for (const name of ['Quê quán', 'Nơi sinh', 'Nơi khai sinh']) {
      const g = prof.getByRole('group', { name, exact: true });
      await g.locator('input').nth(0).click();
      await g.locator('input').nth(0).fill('Đồng Tháp');
      await nurse.getByRole('option').first().click();
      await g.locator('input').nth(1).click();
      await nurse.getByRole('option').first().click();
    }
    await prof.locator('#ip-mother-name').fill('KIEM Mẹ');
    await prof.locator('#ip-mother-year').fill('1994');
    const PROFILE = /\/api\/v1\/patients\/[^/]+\/immunization-profile$/;
    await nurse.route(PROFILE, (r) => (r.request().method() === 'PUT' ? r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'TypeError: ECONN prisma' } }) }) : r.continue()));
    await prof.getByRole('button', { name: 'Lưu' }).click();
    await nurse.waitForTimeout(700);
    await closeFailure(nurse);
    check('lưu hồ sơ lỗi 503 → tiếng Việt, giữ dữ liệu', !RAW.test(flat(await prof.innerText())) && (await prof.locator('#ip-national-id').inputValue()) === NID);
    await nurse.unroute(PROFILE);
    await shot(nurse, 'b-bo-sung-du.png');
    await prof.locator('#ip-mother-year').press('Enter');
    await prof.waitFor({ state: 'detached' });
    await adm.getByText(/Thiếu 2 mục|Thiếu 1 mục/).waitFor();
    check('Enter lưu hộp bổ sung, KHÔNG ký mũi tiêm; số mục thiếu giảm', (await adm.count()) === 1, `${n0} → ${flat(await warn.innerText())}`);
    const profile = await api('GET', `/patients/${s.patientId}/immunization-profile`, s.admin);
    check('máy chủ lưu đúng: số định danh, mẹ, 4 địa chỉ', profile.nationalId === NID && profile.mother.birthYear === 1994 && ['permanent', 'hometown', 'birth', 'birthRegistration'].every((k) => profile[k].wardCode), JSON.stringify(profile.missing));
    // Nơi ở hiện tại nằm ở hồ sơ bệnh nhân: bổ sung ở đó.
    const pt = await api('GET', `/patients/${s.patientId}`, s.admin);
    await api('PATCH', `/patients/${s.patientId}`, s.admin, { version: pt.version, address: { province: profile.permanent.provinceCode, ward: profile.permanent.wardCode, street: '214 KIEM' } });
    await adm.locator('#vx-site').click();
    await nurse.getByRole('option', { name: 'Đùi trái' }).click();
    await adm.getByRole('button', { name: 'Ký & bắt đầu theo dõi' }).click();
    await adm.waitFor({ state: 'detached' });
    check('thiếu dữ liệu vẫn ký được mũi tiêm', true);

    // ── Danh sách ──
    await page.goto(`${WEB}/vaccination-interop/submissions`);
    const line = page.locator('tr', { hasText: BABY }).first();
    await line.waitFor();
    check('menu nhóm "Liên thông" có "Tiêm chủng", hết mục "Đơn thuốc liên thông" trong Quản trị', /Liên thông Tiêm chủng|Liên thông Đơn thuốc Tiêm chủng/.test(await navText(page)) && !/Đơn thuốc liên thông/.test(await navText(page)), (await navText(page)).slice(0, 300));
    check('thiếu kháng nguyên → "Cần bổ sung, thiếu 1 mục", báo chưa bật gửi', /Cần bổ sung thiếu 1 mục/.test(flat(await line.innerText())) && /Chưa bật gửi lên hệ thống/.test(await mainText(page)), flat(await line.innerText()));
    await shot(page, 'c-can-bo-sung.png');
    await line.getByRole('button', { name: 'Bổ sung' }).click();
    const view = page.getByRole('dialog', { name: 'Mũi tiêm liên thông' });
    await shot(page, 'c-thieu-khang-nguyen.png');
    await view.getByRole('button', { name: 'Mở danh mục Vắc-xin' }).click();
    await page.getByText('Vắc-xin & lịch tiêm').first().waitFor();
    await page.getByRole('button', { name: new RegExp('^' + vaccineBefore.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).first().click();
    await page.locator('#vaccine-detail-interop-antigen').fill('KIEM kháng nguyên');
    await shot(page, 'd-danh-muc.png');
    await page.locator('#vaccine-detail-interop-antigen').press('Enter');
    await page.waitForTimeout(900);
    check('danh mục Vắc-xin lưu kháng nguyên', (await vaccineOf()).interopAntigen === 'KIEM kháng nguyên');
    await page.goto(`${WEB}/vaccination-interop/submissions`);
    await line.getByText('Chờ gửi').waitFor();
    check('đủ dữ liệu → "Chờ gửi"; chưa bật gửi thì khoá "Gửi ngay"', await line.getByRole('button', { name: 'Gửi ngay' }).isDisabled());
    await api('PATCH', '/vaccination-interop/settings', s.admin, { enabled: true, sendEnabled: true, gatewayUrl: gateway.url });
    await page.reload();
    await line.waitFor();
    // Bộ gửi nền chạy mỗi phút nên có thể đã gửi trước khi bấm.
    if (await line.getByRole('button', { name: 'Gửi ngay' }).count()) await line.getByRole('button', { name: 'Gửi ngay' }).click();
    await line.getByRole('button', { name: 'Xem lỗi' }).waitFor();
    check('hệ thống từ chối → "Lỗi, thử 1 lần"', /Lỗi thử 1 lần/.test(flat(await line.innerText())), flat(await line.innerText()));
    await line.getByRole('button', { name: 'Xem lỗi' }).click();
    const err = page.getByRole('dialog', { name: 'Lỗi gửi mũi tiêm' });
    check('Xem lỗi: nguyên văn + 3 nút', (await err.getByText('KIEM Mã phường không hợp lệ').count()) === 1 && (await err.getByRole('button', { name: /^(Đóng|Mở thông tin tiêm chủng|Gửi lại)$/ }).count()) >= 3);
    await shot(page, 'c-loi.png');
    mode.submit = 'ok';
    await err.getByRole('button', { name: 'Gửi lại' }).click();
    await line.getByText('Đã gửi').waitFor();
    const last = received.at(-1);
    check('Gửi lại → "Đã gửi"; gói tin có Bearer và kháng nguyên', last.auth === 'Bearer kiem-token' && JSON.stringify(last.body).includes('KIEM kháng nguyên'), Object.keys(last.body).join(','));
    await page.getByRole('button', { name: /^Lỗi/ }).click();
    await page.waitForTimeout(700);
    check('ô đếm lọc: "Lỗi" không còn mũi này', (await page.locator('tr', { hasText: BABY }).count()) === 0);
    await page.getByRole('button', { name: /^Tất cả/ }).click();
    await page.getByLabel('Tìm bệnh nhân').fill(BABY);
    await page.waitForTimeout(900);
    check('tìm theo tên', (await page.locator('tbody tr').count()) === 1);
    await shot(page, 'c-danh-sach.png');

    // ── Hồ sơ bệnh nhân ──
    await page.goto(`${WEB}/patients/${s.patientId}`);
    const card = page.locator('section', { hasText: 'Thông tin tiêm chủng quốc gia' }).last();
    await card.waitFor();
    check('hồ sơ: khối "Thông tin tiêm chủng quốc gia" đủ dữ liệu, không báo thiếu', flat(await card.innerText()).includes(NID) && !/Còn thiếu/.test(await card.innerText()), flat(await card.innerText()).slice(0, 260));
    await card.scrollIntoViewIfNeeded();
    await shot(page, 'e-ho-so.png');

    // ── Lỗi tải + cỡ màn hình ──
    const LIST = /\/api\/v1\/vaccination-interop\/submissions\?/;
    await page.route(LIST, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'TypeError: Cannot read prisma' } }) }));
    await page.goto(`${WEB}/vaccination-interop/submissions`);
    await page.getByRole('button', { name: 'Thử lại' }).first().waitFor({ timeout: 20000 });
    await closeFailure(page);
    check('lỗi tải → tiếng Việt + Thử lại', !RAW.test(await mainText(page)));
    await page.unroute(LIST);
    const measure = () =>
      page.evaluate(() => {
        const els = Array.from(document.querySelector('main')?.querySelectorAll('*') ?? []).filter((e) => e.childElementCount === 0 && e.textContent.trim() !== '');
        return {
          fonts: [...new Set(els.map((e) => window.getComputedStyle(e).fontFamily.split(',')[0].replace(/"/g, '').trim()))],
          heavy: els.filter((e) => Number(window.getComputedStyle(e).fontWeight) > 600).map((e) => e.textContent.trim()).slice(0, 5),
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        };
      });
    for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1300]]) {
      await page.setViewportSize({ width: w, height: h });
      for (const [name, url] of [['danh-sach', '/vaccination-interop/submissions'], ['cau-hinh', '/admin/system-config']]) {
        await page.goto(WEB + url);
        if (name === 'cau-hinh') {
          await pills.nth(1).click();
          await table.waitFor();
        } else await line.waitFor();
        const m = await measure();
        check(`${w}×${h} ${name}: font Be Vietnam Pro, độ đậm ≤ 600, không tràn ngang`, m.fonts.every((f) => f === 'Be Vietnam Pro') && m.heavy.length === 0 && !m.overflow, JSON.stringify(m));
        await shot(page, `cỡ-${w}-${name}.png`.replace('cỡ', 'co'));
      }
    }

    // ── Tắt lại ──
    await page.getByRole('button', { name: 'Không liên thông', exact: true }).click();
    await page.getByRole('button', { name: 'Lưu', exact: true }).click();
    await page.getByText('Đã lưu.').waitFor();
    await page.waitForTimeout(500);
    check('tắt liên thông → mục menu mất ngay', (await page.locator('a[href="/vaccination-interop/submissions"]').count()) === 0);
    await page.goto(`${WEB}/patients/${s.patientId}`);
    await page.getByText('Thông tin hành chính').first().waitFor();
    await page.waitForTimeout(600);
    check('tắt liên thông → hồ sơ không còn khối', (await page.getByText('Thông tin tiêm chủng quốc gia').count()) === 0);
    check('không có lỗi JavaScript trên trang', jsErrors.length === 0, jsErrors.join(' || ').slice(0, 300));
  } catch (e) {
    check('chạy hết luồng', false, e.message.slice(0, 600));
    for (const [i, p] of browser.contexts().flatMap((c) => c.pages()).entries()) await shot(p, `loi-${i}.png`).catch(() => undefined);
  } finally {
    await browser.close();
    gateway.server.close();
    await saveAntigen(vaccineBefore.interopAntigen ?? null).catch((e) => console.log('CẢNH BÁO chưa trả lại kháng nguyên', e.message));
    await api('PATCH', '/vaccination-interop/settings', s.admin, { enabled: before.enabled, sendEnabled: false, gatewayUrl: before.gatewayUrl }).catch((e) => console.log('CẢNH BÁO chưa trả lại cấu hình', e.message));
    const users = (await api('GET', '/users?limit=100&q=kiemlt.', s.admin)).items ?? [];
    for (const u of users.filter((x) => typeof x.username === 'string' && x.username.startsWith('kiemlt.') && x.isActive !== false)) {
      await api('PATCH', `/users/${u.id}`, s.admin, { isActive: false, version: u.version }).catch((e) => console.log('CẢNH BÁO không khoá được', u.username, e.message));
    }
    for (const room of (await api('GET', '/rooms', s.admin)).items.filter((r) => r.isActive && r.name.startsWith('KIEM Phòng tiêm '))) {
      await api('PATCH', `/rooms/${room.id}`, s.admin, { isActive: false, version: room.version }).catch((e) => console.log('CẢNH BÁO không ngưng được phòng thử', e.message));
    }
  }
  console.log(`\nTổng: ${total - failed}/${total} đạt. Ảnh ở ${OUT}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('LỖI chạy script:', e.message);
  process.exit(1);
});
