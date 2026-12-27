/* global require, process, console, document, window, fetch */
// KIỂM CA THẬT "Hoàn tiền tiêm chủng" ở Thu ngân (#341 lát 4d, mockup E) trên Chrome qua IP LAN HTTP, CÔNG TY THỬ (bản ghi KIEM*).
// Dựng bằng API thật: 2 vắc-xin KIEM (1 mũi, 320.000 / 280.000 đ) + sản phẩm; điều dưỡng + bác sĩ thử; phòng tiêm KIEM mới (1 bàn, điều dưỡng đã trực);
// bé KIEM có phiếu chỉ định 2 mũi tiêm lẻ đã ký, hoá đơn "Tiêm chủng" thu tiền mặt. Bước đầu mũi nào cũng còn chờ tiêm (chưa hoàn được).
// Rồi: điều dưỡng ghi "Không tiêm được" mũi A (API) → Thu ngân: danh sách có nhãn "Chờ hoàn tiền", chi tiết hoá đơn có nhãn trên dòng + nút "Hoàn tiền tiêm chủng"
// → hộp thoại (bảng 4 cột, dòng mũi B bị khoá "Chưa ghi…", số tiền hoàn, ô "Hoàn về", không chữ chú thích mockup) → lỗi tải 500 → Thử lại → hoàn lỗi 503 / 409 giữ lựa chọn
// → hoàn thật (máy chủ 200, hoá đơn còn Đã thu, nhãn danh sách biến mất, dòng "Không tiêm · đã hoàn") → font/độ đậm/3 cỡ màn hình. Cuối cùng khoá người dùng + ngưng phòng thử.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccination-refund-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'vaccination-refund-check');
fs.mkdirSync(OUT, { recursive: true });
function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((i) => i ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  return all.find((a) => a.startsWith('192.168.5.')) ?? all.find((a) => a.startsWith('192.168.')) ?? all[0];
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const RAW = /TypeError|Cannot read|prisma|ECONN|SERVICE_UNAVAILABLE|INTERNAL|undefined|NaN|VACCINATION_REFUND|CONCURRENT_MODIFICATION/;
const stamp = Date.now().toString().slice(-6);
const BABY = `KIEM Bé hoàn tiêm ${stamp}`;
const ROOM = `KIEM Phòng tiêm HT ${stamp}`;
const PASS = 'Kiem@Hft123!';
const NURSE = `kiemhft.dd.${stamp}`;
const DOC = `kiemhft.bs.${stamp}`;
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
const money = (n) => new Intl.NumberFormat('vi-VN').format(n);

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

async function makeVaccine(admin, label, price) {
  const vac = await api('POST', '/vaccines', admin, { name: `KIEM ${label} ${stamp}` });
  await api('PUT', `/vaccines/${vac.id}/doses`, admin, { version: vac.version, doses: [{ doseNo: 1, isBooster: false, minAge: { value: 0, unit: 'DAY' }, minInterval: null }] });
  const drug = await api('POST', '/drugs', admin, {
    code: `KIEMHT${label.slice(0, 1)}${stamp}`,
    name: `KIEM ${label} SP ${stamp}`,
    itemType: 'VACCINE',
    baseUnitCode: 'LIEU',
    manufacturerCode: 'TEST_MANUFACTURER',
    defaultSellPrice: price,
    registrationNumber: 'QLVX-KIEM-0002',
    countryOfOrigin: 'Pháp',
    ingredients: [],
    units: [],
    isBatchManaged: true,
  });
  await api('POST', `/vaccines/${vac.id}/products`, admin, { drugId: drug.id });
  return { vaccineId: vac.id, drugId: drug.id, name: `KIEM ${label} ${stamp}` };
}

async function setup() {
  const admin = await login('dev.admin', 'Dev@12345');
  const roles = (await api('GET', '/roles', admin)).items;
  const roleId = (name) => roles.find((r) => r.name === name).id;
  await api('POST', '/users', admin, { username: NURSE, password: PASS, fullName: `KIEMHFT Điều dưỡng ${stamp}`, displayName: `Đd. KIEMHFT ${stamp}`, roleIds: [roleId('nurse')] });
  const doctor = await api('POST', '/users', admin, { username: DOC, password: PASS, fullName: `KIEMHFT Bác sĩ ${stamp}`, displayName: `BS. KIEMHFT ${stamp}`, roleIds: [roleId('doctor')] });
  const doc = await login(DOC, PASS);
  const nurse = await login(NURSE, PASS);

  const room = await api('POST', '/rooms', admin, { name: ROOM, roomKind: 'VACCINATION' });
  const desk = await api('POST', '/exam-stations', admin, { roomId: room.id, name: 'Bàn 1' });
  await api('POST', '/vaccination-queue/session', nurse, { roomId: room.id, stationId: desk.id });

  const A = await makeVaccine(admin, 'Cúm A', 320000);
  const B = await makeVaccine(admin, 'Viêm gan B', 280000);

  const patient = await api('POST', '/patients', admin, { fullName: BABY, dob: addDays(vnToday(), -100), gender: 'female', phone: `09${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}` });
  const settings = await api('GET', '/clinic-settings', admin);
  const deferred = settings.deferredPaymentEnabled === true;
  const checkIn = await api('POST', '/reception/direct', admin, {
    patientId: patient.id,
    doctorId: doctor.id,
    services: [{ examTypeCode: 'KT', examTypeName: 'Khám trước tiêm', examTypePrice: 0, quantity: 1 }],
    receptionTypeCode: 'RT_NEW',
    examFormCode: 'EF_NORMAL',
    allowsDeferredPayment: deferred,
    checkedInAt: new Date().toISOString(),
  });
  const encounterId = checkIn.id;
  if (!deferred) {
    const exam = await api('GET', `/billing/invoices/${encounterId}`, admin).catch(() => null);
    if (exam?.status === 'UNPAID') await api('POST', `/billing/invoices/${encounterId}/pay`, admin, { method: 'CASH', version: exam.version });
  }
  await api('POST', `/encounters/${encounterId}/start`, doc, { version: 1 });
  await api('PUT', `/encounters/${encounterId}/diagnoses`, doc, { diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
  const saved = await api('PUT', `/encounters/${encounterId}/vaccination-orders/draft`, doc, {
    version: null,
    items: [A, B].map((v) => ({ kind: 'SINGLE', vaccineId: v.vaccineId, drugId: v.drugId, doseNo: 1 })),
  });
  const draft = saved.orders.find((o) => o.status === 'DRAFT');
  const order = (await api('POST', `/encounters/${encounterId}/vaccination-orders/draft/sign`, doc, { version: draft.version })).orders.find((o) => o.id === draft.id);

  // Hoá đơn "Tiêm chủng" riêng của lượt khám (khám đã thu) → thu tiền mặt.
  const listed = (await api('GET', '/billing/invoices?limit=200', admin)).items.filter((i) => i.encounterId === encounterId);
  const vacc = listed.find((i) => i.invoiceType === 'VACCINATION');
  if (!vacc) throw new Error('Thiếu hoá đơn "Tiêm chủng" của lượt khám');
  const inv = await api('GET', `/billing/invoices/${encounterId}?invoiceId=${vacc.invoiceId}`, admin);
  await api('POST', `/billing/invoices/${encounterId}/pay`, admin, { invoiceId: vacc.invoiceId, method: 'CASH', version: inv.version });
  const itemA = order.items.find((i) => i.vaccineId === A.vaccineId);
  return { admin, nurse, room, patient, encounterId, invoiceId: vacc.invoiceId, itemA, A, B };
}

(async () => {
  const s = await setup();
  const priceA = 320000;
  check('dữ liệu thử: hoá đơn "Tiêm chủng" 2 mũi lẻ đã thu tiền mặt, điều dưỡng đã trực bàn', !!s.itemA && !!s.invoiceId);

  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  const shot = (name) => page.screenshot({ path: path.join(OUT, name), fullPage: false });
  const failure = page.locator('[aria-labelledby="system-failure-title"]');
  const closeFailure = async () => {
    if (await failure.first().waitFor({ timeout: 2500 }).then(() => true, () => false)) await failure.getByRole('button', { name: /Đóng|Tải lại trang/ }).first().click().catch(() => {});
  };
  const detailUrl = `${WEB}/billing/${s.encounterId}?invoiceId=${s.invoiceId}`;
  const dlg = page.getByRole('dialog', { name: 'Hoàn tiền tiêm chủng' });
  const REFUND = /\/api\/v1\/billing\/invoices\/[^/]+\/vaccination-refund(\?.*)?$/;
  const listRow = () => page.locator('main table tbody tr', { hasText: BABY });
  const openList = async () => {
    await page.goto(`${WEB}/billing`);
    await page.getByText(/^Tất cả \(/).first().click();
    await page.getByPlaceholder('Tìm theo tên, mã bệnh nhân, mã phiếu thu...').fill(BABY);
    await listRow().first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(400);
  };

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', 'dev.admin');
    await page.fill('#password', 'Dev@12345');
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

    // ── Chưa ghi "Không tiêm được": không có nhãn, không có nút ──
    await openList();
    const rowBefore = flat(await listRow().first().innerText());
    check('danh sách Thu ngân: mũi còn chờ tiêm → KHÔNG có nhãn "Chờ hoàn tiền"', !rowBefore.includes('Chờ hoàn tiền'), rowBefore.slice(0, 200));
    await page.goto(detailUrl);
    await page.getByText('Tiêm lẻ').first().waitFor({ timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(600);
    const before = flat(await page.locator('main').last().innerText());
    check('chi tiết hoá đơn: chưa có nút "Hoàn tiền tiêm chủng" khi chưa mũi nào "Không tiêm"', (await page.getByRole('button', { name: 'Hoàn tiền tiêm chủng' }).count()) === 0 && !before.includes('chờ hoàn tiền'));

    // ── Điều dưỡng ghi "Không tiêm được" mũi A ──
    await api('POST', `/vaccination-queue/items/${s.itemA.id}/not-given`, s.nurse, { reason: 'FEVER', note: 'Sốt 38,2' });
    await openList();
    const rowAfter = flat(await listRow().first().innerText());
    check('danh sách Thu ngân: có nhãn "Chờ hoàn tiền" cạnh "Đã thu"', rowAfter.includes('Chờ hoàn tiền') && rowAfter.includes('Đã thu'), rowAfter.slice(0, 220));
    await shot('a-list.png');

    await page.goto(detailUrl);
    await page.getByRole('button', { name: 'Hoàn tiền tiêm chủng' }).waitFor({ timeout: 20000 });
    const detail = flat(await page.locator('main').last().innerText());
    check('chi tiết: dòng mũi A có nhãn "Không tiêm · chờ hoàn tiền"; mũi B không có nhãn', detail.includes('Không tiêm · chờ hoàn tiền') && (detail.match(/Không tiêm/g) ?? []).length === 1, detail.slice(0, 300));
    await shot('b-detail.png');

    // ── Hộp thoại: lỗi tải → Thử lại ──
    await page.route(REFUND, (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'TypeError: Cannot read prisma' } }) }) : r.continue()));
    await page.getByRole('button', { name: 'Hoàn tiền tiêm chủng' }).click();
    // Mở ca nếu chưa có.
    if (await page.getByText('Mở ca làm việc').waitFor({ timeout: 3000 }).then(() => true, () => false)) {
      if (await page.locator('#open-reason').count()) await page.fill('#open-reason', 'KIEM mở ca kiểm hoàn tiền tiêm');
      await page.getByRole('button', { name: 'Xác nhận mở ca' }).click();
      await page.getByText('Mở ca làm việc').waitFor({ state: 'detached', timeout: 15000 });
      console.log('GHI CHÚ  chưa có ca → đã mở ca; hộp hoàn tiền tự mở sau khi mở ca');
    }
    await dlg.waitFor({ timeout: 15000 });
    await dlg.getByRole('button', { name: 'Thử lại' }).waitFor({ timeout: 15000 });
    await closeFailure();
    const loadErr = flat(await dlg.innerText());
    check('hộp thoại: lỗi tải 500 → báo tiếng Việt + "Thử lại", không chữ kỹ thuật', !RAW.test(loadErr) && !/dịch vụ|Prisma/i.test(loadErr.replace('Hoàn tiền tiêm chủng', '')), loadErr.slice(0, 220));
    await shot('c-load-error.png');
    await page.unroute(REFUND);
    await dlg.getByRole('button', { name: 'Thử lại' }).click();
    await closeFailure();
    await dlg.locator('th', { hasText: 'Mũi tiêm' }).waitFor({ timeout: 15000 });
    await page.waitForTimeout(400);

    // ── Hộp thoại (mockup E, panel 2) ──
    const dText = flat(await dlg.innerText());
    check('E: tiêu đề "Hoàn tiền tiêm chủng" + dòng "số phiếu … · tên bé · Đã thu 600.000 đ"', dText.includes('Hoàn tiền tiêm chủng') && dText.includes(BABY) && dText.includes(`Đã thu ${money(priceA + 280000)}`), dText.slice(0, 220));
    const heads = await dlg.locator('th').allInnerTexts();
    check('E: bảng đủ 4 cột (chọn) / Mũi tiêm / Lý do không tiêm / Tiền hoàn', JSON.stringify(heads.map(flat)) === JSON.stringify(['Chọn', 'Mũi tiêm', 'Lý do không tiêm', 'Tiền hoàn']), heads.join(' | '));
    const rowA = dlg.locator('tr', { hasText: s.A.name.replace(/^KIEM /, '').split(' ')[0] === 'Cúm' ? 'Cúm A' : s.A.name });
    const rowAText = flat(await rowA.first().innerText());
    check('E: mũi A — "Không tiêm", lý do "Sốt", 320.000 đ, ô "Hoàn tiền" đã tích sẵn', rowAText.includes('Không tiêm') && rowAText.includes('Sốt') && rowAText.includes(money(priceA)) && (await rowA.first().getByRole('checkbox', { name: /Hoàn tiền/ }).isChecked()), rowAText);
    const rowB = dlg.locator('tr', { hasText: 'Viêm gan B' });
    const rowBText = flat(await rowB.first().innerText());
    check('E: mũi B còn chờ tiêm — "Chờ tiêm", khoá, nói rõ vì sao ("Chưa ghi …")', rowBText.includes('Chờ tiêm') && /Chưa ghi .Không tiêm được./.test(rowBText) && (await rowB.first().getByRole('checkbox').count()) === 0, rowBText);
    const submit = dlg.locator('button[type=submit]');
    const total = await dlg.locator('[aria-live="polite"]').first().innerText();
    check('E: "Trả lại khách" = 320.000 đ (chỉ mũi A đã tích)', flat(total).includes(money(priceA)), flat(total));
    const methodVal = flat(await dlg.locator('label', { has: page.locator('input[name=vaccination-refund-method]:checked') }).innerText());
    check('E: ô "Hoàn về" mặc định "Tiền mặt" (phiếu thu tiền mặt)', /Tiền mặt/i.test(methodVal), methodVal);
    check('E: nút "Đóng" + "Hoàn 320.000 đ"; không chữ chú thích mockup / "máy chủ tự tính"', (await dlg.getByRole('button', { name: `Hoàn ${money(priceA)}` }).count()) === 1 && !/máy chủ tự tính|Ghi chú mockup|không chép vào sản phẩm|quyền hoàn tiền riêng/i.test(dText), dText.slice(-160));
    await shot('d-dialog.png');

    check('chưa ghi lý do → nút hoàn khoá', await submit.isDisabled());
    await dlg.locator('#vaccination-refund-reason').fill('KIEM trẻ sốt, hoãn tiêm');

    // Bỏ tích → nút khoá + số tiền 0; tích lại.
    const boxA = rowA.first().getByRole('checkbox', { name: /Hoàn tiền/ });
    await boxA.uncheck();
    check('bỏ tích mũi A → nút hoàn khoá', await submit.isDisabled());
    await boxA.check();

    // ── Hoàn lỗi 503 → báo tiếng Việt, giữ lựa chọn ──
    await page.route(REFUND, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'TypeError: ECONN prisma' } }) }) : r.continue()), { times: 1 });
    await submit.click();
    await page.waitForTimeout(800);
    await closeFailure();
    const e503 = flat(await dlg.innerText());
    check('hoàn lỗi 503 → báo tiếng Việt, hộp còn mở, giữ nguyên lựa chọn', !RAW.test(e503) && (await dlg.locator('[role="alert"]').count()) > 0 && (await boxA.isChecked()) && (await dlg.locator('#vaccination-refund-reason').inputValue()) !== '', e503.slice(-200));
    await shot('e-refund-503.png');

    // ── Hoàn lỗi 409 (ai đó vừa hoàn) → câu của máy chủ, tải lại phiên bản ──
    await page.route(REFUND, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'CONCURRENT_MODIFICATION', message: 'Phiếu thu vừa được cập nhật bởi người khác. Hãy tải lại rồi thử lại.' } }) }) : r.continue()), { times: 1 });
    await submit.click();
    await dlg.getByText('Phiếu thu vừa được cập nhật bởi người khác').waitFor({ timeout: 8000 });
    check('hoàn lỗi 409 → hiện đúng câu tiếng Việt của máy chủ, không hiện mã', !/CONCURRENT_MODIFICATION/.test(await dlg.innerText()));

    // ── Hoàn thật ──
    const refundRes = page.waitForResponse((r) => REFUND.test(r.url()) && r.request().method() === 'POST', { timeout: 25000 });
    await submit.click();
    const res = await refundRes;
    check('hoàn thật → máy chủ 200', res.status() === 200, String(res.status()));
    await dlg.waitFor({ state: 'detached', timeout: 15000 });
    await page.waitForTimeout(800);
    const done = flat(await page.locator('main').last().innerText());
    check('sau hoàn: hoá đơn vẫn "Đã thu" (còn mũi B), dòng mũi A "Không tiêm · đã hoàn", hết nút "Hoàn tiền tiêm chủng"', done.includes('Đã thu') && done.includes('Không tiêm · đã hoàn') && (await page.getByRole('button', { name: 'Hoàn tiền tiêm chủng' }).count()) === 0, done.slice(0, 300));
    await shot('f-after.png');
    const inv = await api('GET', `/billing/invoices/${s.encounterId}?invoiceId=${s.invoiceId}`, s.admin);
    check('máy chủ: hoá đơn PAID, đã hoàn 320.000 đ; ví/sổ quỹ không lệch (một lần hoàn)', inv.status === 'PAID' && inv.refundedAmount === priceA, `${inv.status} ${inv.refundedAmount}`);
    await openList();
    const rowDone = flat(await listRow().first().innerText());
    check('danh sách Thu ngân: nhãn "Chờ hoàn tiền" biến mất, cột "Đã hoàn" hiện -320.000', !rowDone.includes('Chờ hoàn tiền') && rowDone.includes(`-${money(priceA)}`), rowDone.slice(0, 240));

    // ── Phân quyền: điều dưỡng không gọi được API hoàn ──
    const nurseTry = await fetch(`${WEB}/api/v1/billing/invoices/${s.encounterId}/vaccination-refund?invoiceId=${s.invoiceId}`, { headers: { authorization: `Bearer ${s.nurse}` } });
    check('điều dưỡng (không có quyền Thu ngân) gọi API hoàn → 403', nurseTry.status === 403, String(nurseTry.status));

    // ── Font + độ đậm + cỡ màn hình (hộp thoại mở lại trên hoá đơn còn mũi B: không hoàn được → hộp chỉ-xem) ──
    await page.goto(detailUrl);
    await page.getByText('Không tiêm · đã hoàn').waitFor({ timeout: 20000 });
    // Dựng lại một dòng chờ hoàn để đo hộp thoại: ghi "Không tiêm được" mũi B rồi mở hộp.
    const itemB = (await api('GET', `/encounters/${s.encounterId}/vaccination-orders`, s.admin)).orders.flatMap((o) => o.items).find((i) => i.vaccineId === s.B.vaccineId);
    await api('POST', `/vaccination-queue/items/${itemB.id}/not-given`, s.nurse, { reason: 'REFUSED' });
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [2560, 1300],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(detailUrl);
      await page.getByRole('button', { name: 'Hoàn tiền tiêm chủng' }).click();
      await dlg.locator('th', { hasText: 'Mũi tiêm' }).waitFor({ timeout: 20000 });
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const root = document.querySelector('[role="dialog"]');
        const els = Array.from(root?.querySelectorAll('*') ?? []).filter((e) => e.childElementCount === 0 && e.textContent.trim() !== '');
        const fonts = new Set(els.map((e) => getComputedStyle(e).fontFamily.split(',')[0].replace(/"/g, '').trim()));
        const heavy = els.filter((e) => Number(getComputedStyle(e).fontWeight) > 600).map((e) => e.textContent.trim()).slice(0, 5);
        const box = root.firstElementChild.getBoundingClientRect();
        return { fonts: [...fonts], heavy, fits: box.left >= 0 && box.right <= window.innerWidth && box.top >= 0 && box.bottom <= window.innerHeight + 1, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
      });
      check(`${w}×${h}: hộp thoại dùng Be Vietnam Pro, độ đậm ≤ 600, nằm gọn trong màn hình`, m.fonts.every((f) => f === 'Be Vietnam Pro') && m.heavy.length === 0 && m.fits && !m.overflow, JSON.stringify(m));
      await shot(`size-${w}.png`);
      await dlg.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    }
    check('không có lỗi JavaScript trên trang', jsErrors.length === 0, jsErrors.join(' || ').slice(0, 300));
  } catch (e) {
    await shot('fail.png').catch(() => {});
    const texts = await page.locator('[role="dialog"], [role="alert"]').allInnerTexts().catch(() => []);
    console.log('CHẨN ĐOÁN khi lỗi:', texts.map(flat).join(' || ').slice(0, 600));
    throw e;
  } finally {
    await browser.close();
    const users = (await api('GET', '/users?limit=100&q=kiemhft.', s.admin)).items ?? [];
    for (const u of users.filter((x) => typeof x.username === 'string' && x.username.startsWith('kiemhft.'))) {
      if (u.isActive === false) continue;
      await api('PATCH', `/users/${u.id}`, s.admin, { isActive: false, version: u.version }).catch((e) => console.log('CẢNH BÁO không khoá được', u.username, e.message));
    }
    for (const room of (await api('GET', '/rooms', s.admin)).items.filter((r) => r.isActive && r.name.startsWith('KIEM Phòng tiêm HT '))) {
      await api('PATCH', `/rooms/${room.id}`, s.admin, { isActive: false, version: room.version }).catch((e) => console.log('CẢNH BÁO không ngưng được phòng thử', e.message));
    }
  }
  console.log(`\nTổng: ${total - failed}/${total} đạt. Ảnh ở ${OUT}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('LỖI chạy script:', e.message);
  process.exit(1);
});
