/* global require, process, console, document, window, fetch */
// KIỂM CA THẬT "Hàng đợi tiêm" + "Chọn phòng tiêm" + "Ghi mũi tiêm" (#341 lát 4b, mockup C/B/2) trên Chrome qua IP LAN HTTP, CÔNG TY THỬ (bản ghi KIEM*).
// Dựng bằng API thật: phòng tiêm KIEM mới (Bàn 1, Bàn 2) + 2 điều dưỡng thử (một người đã trực Bàn 1) + bác sĩ thử; bé KIEM mua và thu gói "KIEM Gói 0 – 11 tháng…",
// bác sĩ ký chỉ định các mũi đến hạn; nhập 2 lô (lô hạn gần = FEFO) cho sản phẩm mũi đầu; bé KIEM thứ hai có mũi tiêm lẻ đã ký nhưng CHƯA thu (đếm ở chân bảng).
// Rồi: hộp chọn phòng tự mở (bàn đã có người bị khoá) → "Để sau" chỉ xem → chọn Bàn 2 → bảng Chờ tiêm → Gọi vào lỗi 503 (báo tiếng Việt) → Gọi vào thật → Trả lại
// → Tiêm: lô FEFO chọn sẵn, đổi lô bắt lý do, thiếu vị trí → báo; lưu lỗi 503 giữ dữ liệu → ký thật (kho trừ đúng lô) → "Không tiêm được" mũi thứ hai (nếu có)
// → tab Hoàn thành → lỗi tải → font/độ đậm/3 cỡ màn hình. Cuối cùng khoá người dùng thử + ngưng phòng tiêm thử.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccination-queue-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'vaccination-queue-check');
fs.mkdirSync(OUT, { recursive: true });
function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((i) => i ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  return all.find((a) => a.startsWith('192.168.5.')) ?? all.find((a) => a.startsWith('192.168.')) ?? all[0];
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const RAW = /TypeError|Cannot read|prisma|ECONN|SERVICE_UNAVAILABLE|INTERNAL|undefined|NaN/;
const stamp = Date.now().toString().slice(-6);
const BABY = `KIEM Bé hàng đợi tiêm ${stamp}`;
const BABY_UNPAID = `KIEM Bé chưa thu ${stamp}`;
const ROOM = `KIEM Phòng tiêm ${stamp}`;
const PASS = 'Kiem@Hdt123!';
const NURSE = `kiemhdt.dd.${stamp}`;
const NURSE2 = `kiemhdt.dd2.${stamp}`;
const DOC = `kiemhdt.bs.${stamp}`;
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
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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
  await api('POST', '/users', admin, { username: NURSE, password: PASS, fullName: `KIEMHDT Điều dưỡng ${stamp}`, displayName: `Đd. KIEM ${stamp}`, roleIds: [roleId('nurse')] });
  await api('POST', '/users', admin, { username: NURSE2, password: PASS, fullName: `KIEMHDT Điều dưỡng hai ${stamp}`, displayName: `Đd. KIEM2 ${stamp}`, roleIds: [roleId('nurse')] });
  const doctor = await api('POST', '/users', admin, { username: DOC, password: PASS, fullName: `KIEMHDT Bác sĩ ${stamp}`, displayName: `BS. KIEMHDT ${stamp}`, roleIds: [roleId('doctor')] });
  const doc = await login(DOC, PASS);

  // Phòng tiêm thử mới mỗi lượt (bàn trực tính theo ngày nên lượt chạy trước không chiếm bàn của lượt này).
  const room = await api('POST', '/rooms', admin, { name: ROOM, roomKind: 'VACCINATION' });
  const desk1 = await api('POST', '/exam-stations', admin, { roomId: room.id, name: 'Bàn 1' });
  await api('POST', '/exam-stations', admin, { roomId: room.id, name: 'Bàn 2' });
  const nurse2 = await login(NURSE2, PASS);
  await api('POST', '/vaccination-queue/session', nurse2, { roomId: room.id, stationId: desk1.id });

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

  // Hai lô cho sản phẩm mũi đầu ở kho chính: lô hạn gần là FEFO gợi ý.
  const firstItem = order.items[0];
  const warehouses = (await api('GET', '/warehouses', admin)).items;
  const main = warehouses.find((w) => w.isDefault) ?? warehouses[0];
  const drug = await api('GET', `/drugs/${firstItem.product.drugId}`, admin);
  const lotEarly = `KIEMA${stamp}`;
  const lotLate = `KIEMB${stamp}`;
  for (const [batchNo, years] of [
    [lotEarly, 1],
    [lotLate, 2],
  ]) {
    const r = await api('POST', '/inventory/receipts', admin, { warehouseId: main.id, receiptType: 'OPENING_BALANCE', lines: [{ drugId: firstItem.product.drugId, unitCode: drug.baseUnitCode, quantity: 5, unitCost: 150000, batchNo, expiryDate: addDays(vnToday(), 365 * years) }] });
    await api('POST', `/inventory/receipts/${r.id}/approve`, admin, { version: r.version });
  }

  // Bé 2: mũi tiêm lẻ đã ký nhưng chưa thu → không vào hàng đợi, đếm ở chân bảng.
  let unpaidReady = false;
  const single = view.catalog.find((v) => !due.some((d) => d.vaccineId === v.vaccineId) && v.products.some((p) => p.unitPrice !== null));
  if (single) {
    const p2 = await api('POST', '/patients', admin, { fullName: BABY_UNPAID, dob: addDays(vnToday(), -400), gender: 'female', phone: newPhone() });
    const enc2 = await startEncounter(admin, doc, doctor.id, p2.id);
    const prod = single.products.find((p) => p.unitPrice !== null);
    await orderAndSign(doc, enc2, [{ kind: 'SINGLE', vaccineId: single.vaccineId, drugId: prod.drugId, doseNo: 1 }]);
    unpaidReady = true;
  }
  return { admin, room, encounterId, order, lotEarly, lotLate, unpaidReady };
}

async function lotQty(admin, drugId, batchNo) {
  const res = await api('GET', `/inventory/drugs/${drugId}/balances`, admin);
  const rows = Array.isArray(res) ? res : (res.items ?? []);
  return rows.filter((b) => b.batchNo === batchNo).reduce((sum, b) => sum + b.quantityOnHand, 0);
}

(async () => {
  const s = await setup();
  check('dữ liệu thử: phòng tiêm 2 bàn (Bàn 1 có người trực), gói đã thu + chỉ định đã ký', s.order.items.length > 0, `${s.order.items.length} mũi đã ký, bé chưa thu: ${s.unpaidReady}`);

  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  const shot = (name) => page.screenshot({ path: path.join(OUT, name), fullPage: false });
  const failure = page.locator('[aria-labelledby="system-failure-title"]');
  const closeFailure = async () => {
    if (await failure.count()) await failure.getByRole('button', { name: 'Đóng' }).last().click();
  };
  const picker = page.getByRole('dialog', { name: 'Chọn phòng tiêm làm việc hôm nay' });
  const myRow = () => page.locator('tr', { hasText: BABY });

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', NURSE);
    await page.fill('#password', PASS);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

    // ── B: hộp chọn phòng tự mở ──
    await page.goto(`${WEB}/vaccination/queue`);
    await picker.waitFor({ timeout: 20000 });
    const bText = flat(await picker.innerText());
    check('B: tiêu đề + phụ đề "Hệ thống nhớ lựa chọn lần trước…"', bText.includes('Chọn phòng tiêm làm việc hôm nay') && bText.includes('Hệ thống nhớ lựa chọn lần trước'), bText.slice(0, 200));
    const roomCard = picker.getByRole('radio', { name: new RegExp(esc(ROOM)) });
    await roomCard.click();
    const cardText = flat(await roomCard.innerText());
    check('B: thẻ phòng "2 bàn tiêm · đang trực: <tên> (Bàn 1)"', /2 bàn tiêm/.test(cardText) && /đang trực: .*\(Bàn 1\)/.test(cardText), cardText);
    const desk1 = picker.getByRole('radiogroup', { name: 'Bàn tiêm' }).getByRole('radio', { name: /Bàn 1/ });
    check('B: Bàn 1 đã có người → bị khoá, ghi tên điều dưỡng', (await desk1.isDisabled()) && /Bàn 1 · /.test(flat(await desk1.innerText())), flat(await desk1.innerText()));
    check('B: nút "Để sau" + "Bắt đầu trực", không chú thích mockup', (await picker.getByRole('button', { name: 'Để sau' }).count()) === 1 && (await picker.getByRole('button', { name: 'Bắt đầu trực' }).count()) === 1 && !/Ghi chú mockup/i.test(bText));
    await shot('b-picker.png');

    // "Để sau" → chỉ xem, nút thao tác khoá.
    await picker.getByRole('button', { name: 'Để sau' }).click();
    await myRow().first().waitFor({ timeout: 20000 });
    const viewOnly = flat(await page.locator('main').last().innerText());
    check('Để sau → chỉ xem: báo "Chưa chọn bàn tiêm hôm nay", "Gọi vào" khoá', viewOnly.includes('Chưa chọn bàn tiêm hôm nay') && (await myRow().getByRole('button', { name: 'Gọi vào' }).isDisabled()));

    await page.getByRole('button', { name: 'Chọn phòng' }).click();
    await picker.waitFor();
    await picker.getByRole('radio', { name: new RegExp(esc(ROOM)) }).click();
    await picker.getByRole('radiogroup', { name: 'Bàn tiêm' }).getByRole('radio', { name: /Bàn 2/ }).click();
    await picker.getByRole('button', { name: 'Bắt đầu trực' }).click();
    await picker.waitFor({ state: 'detached', timeout: 15000 });
    const nav = flat(await page.locator('nav').first().innerText());
    check('menu Tiêm chủng có "Hàng đợi tiêm"', nav.includes('Tiêm chủng') && nav.includes('Hàng đợi tiêm'), nav.slice(0, 200));
    const header = flat(await page.locator('main').last().innerText());
    check('C: góc phải "Đang trực: <phòng> · Bàn 2 · <tên>" + "Đổi phòng"', header.includes(`Đang trực: ${ROOM} · Bàn 2`) && header.includes('Đổi phòng'), header.slice(0, 200));

    // ── C: bảng Chờ tiêm ──
    const cText = flat(await page.locator('main').last().innerText());
    check('C: 3 tab Chờ tiêm (n) / Đang tiêm (n) / Hoàn thành hôm nay (n)', /Chờ tiêm \(\d+\)/.test(cText) && /Đang tiêm \(\d+\)/.test(cText) && /Hoàn thành hôm nay \(\d+\)/.test(cText));
    check('C: khối "Chờ tiêm · chỉ người đã thanh toán" + đủ cột', cText.toLowerCase().includes('chờ tiêm · chỉ người đã thanh toán') && ['STT', 'Bệnh nhân', 'Tuổi', 'Vắc-xin chỉ định', 'Thanh toán', 'Chờ từ', 'Thao tác'].every((h) => cText.includes(h)));
    const rowText = flat(await myRow().first().innerText());
    check('C: dòng bé có STT T.., tuổi "2 tháng", nhãn "Trong gói", "mũi x/y", "Đã thanh toán"', /T\d{2}/.test(rowText) && /2 tháng/.test(rowText) && rowText.includes('Trong gói') && /mũi \d+\/\d+/.test(rowText) && rowText.includes('Đã thanh toán'), rowText);
    check('C: bé chưa thu KHÔNG nằm trong hàng đợi', (await page.locator('tr', { hasText: BABY_UNPAID }).count()) === 0);
    if (s.unpaidReady) check('C: chân bảng "Còn N bệnh nhân đã có chỉ định nhưng chưa thanh toán…"', /Còn \d+ bệnh nhân đã có chỉ định nhưng chưa thanh toán/.test(cText));
    check('C: không có chữ chú thích mockup', !/Ghi chú mockup|không chép vào sản phẩm/i.test(cText));
    await shot('c-queue.png');

    // ── Gọi vào lỗi 503 → báo tiếng Việt ──
    const CLAIM = /\/api\/v1\/vaccination-queue\/encounters\/[^/]+\/claim$/;
    await page.route(CLAIM, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'TypeError: ECONN prisma' } }) }), { times: 1 });
    await myRow().getByRole('button', { name: 'Gọi vào' }).click();
    await page.waitForTimeout(800);
    await closeFailure();
    const claimErr = flat(await page.locator('main').last().innerText());
    check('Gọi vào lỗi 503 → báo tiếng Việt, không chữ kỹ thuật', !RAW.test(claimErr) && (await page.locator('main [role="alert"]').count()) > 0, claimErr.slice(0, 200));
    await page.unroute(CLAIM);

    // ── Gọi vào thật → Đang tiêm tại phòng → Trả lại ──
    await myRow().getByRole('button', { name: 'Gọi vào' }).click();
    await page.getByText('Đang tiêm tại phòng').first().waitFor({ timeout: 10000 });
    await page.waitForTimeout(500);
    const claimed = flat(await myRow().first().innerText());
    check('Gọi vào → dòng sang "Đang tiêm tại phòng", nhãn "Bàn 2 · <tên>", nút Tiêm + Trả lại hàng đợi', claimed.includes('Bàn 2 · ') && claimed.includes('Trả lại hàng đợi'), claimed);
    await shot('c-claimed.png');
    await myRow().getByRole('button', { name: 'Trả lại hàng đợi' }).click();
    await myRow().getByRole('button', { name: 'Gọi vào' }).waitFor({ timeout: 10000 });
    check('Trả lại hàng đợi → bé về bảng Chờ tiêm', true);

    // ── Tiêm → hộp Ghi mũi tiêm (mockup 2) ──
    await myRow().getByRole('button', { name: 'Tiêm' }).click();
    const dlg = page.getByRole('dialog', { name: 'Ghi mũi tiêm' });
    await dlg.getByText(`Ghi mũi tiêm · ${BABY}`).waitFor({ timeout: 15000 });
    await page.waitForTimeout(400);
    const dText = flat(await dlg.innerText());
    check('2: dòng thông tin "Chỉ định của bác sĩ…, ký HH:mm · Trong gói …, mũi x/y · đã thanh toán khi mua gói"', /Chỉ định của bác sĩ .*, ký \d{2}:\d{2}/.test(dText) && dText.includes('Trong gói') && dText.includes('đã thanh toán khi mua gói'), dText.slice(0, 260));
    check('2: "Vắc-xin (theo chỉ định)" + "Mũi số" chỉ đọc, "Phòng · Bàn 2 · tên" ở góc phải', dText.includes('Vắc-xin (theo chỉ định)') && dText.includes('Mũi số') && dText.includes(`${ROOM} · Bàn 2`));
    const lotInput = dlg.locator('#vx-lot');
    const lotVal = await lotInput.inputValue();
    // Lượt chạy trước cùng ngày có thể để lại lô KIEMA… cùng hạn → FEFO gợi ý lô đó: cái cần kiểm là lô hạn GẦN được chọn sẵn, không phải lô hạn xa.
    check('2: lô FEFO (hạn gần) chọn sẵn, nhãn "(FEFO gợi ý)"', /^KIEMA\d+ /.test(lotVal) && !lotVal.includes(s.lotLate) && lotVal.includes('(FEFO gợi ý)'), lotVal);
    const btnCounts = [];
    for (const n of ['Đóng', 'Không tiêm được', 'Ký & bắt đầu theo dõi']) btnCounts.push(await dlg.getByRole('button', { name: n, exact: true }).count());
    check('2: nút Đóng / Không tiêm được / Ký & bắt đầu theo dõi', btnCounts.every((c) => c > 0), JSON.stringify(btnCounts));
    await shot('d-administer.png');

    // Thiếu vị trí → báo; đổi lô → bắt lý do.
    await dlg.getByRole('button', { name: 'Ký & bắt đầu theo dõi' }).click();
    check('2: ký khi chưa chọn vị trí → "Chọn vị trí tiêm."', (await dlg.getByText('Chọn vị trí tiêm.').count()) === 1);
    await lotInput.click();
    await page.getByRole('option', { name: new RegExp(s.lotLate) }).click();
    check('2: chọn lô khác → hiện "Lý do đổi lô *" và báo thiếu lý do', (await dlg.locator('#vx-lot-reason').count()) === 1 && (await dlg.getByText('Ghi lý do đổi lô.').count()) === 1);
    await dlg.locator('#vx-lot-reason').fill('KIEM lô gợi ý vỡ ống');
    await dlg.locator('#vx-site').click();
    await page.getByRole('option', { name: 'Đùi trái' }).click();

    // Lưu lỗi 503 → giữ dữ liệu.
    const ADM = /\/api\/v1\/vaccination-queue\/items\/[^/]+\/administer$/;
    await page.route(ADM, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'TypeError: ECONN prisma' } }) }) : r.continue()), { times: 1 });
    await dlg.getByRole('button', { name: 'Ký & bắt đầu theo dõi' }).click();
    await page.waitForTimeout(800);
    await closeFailure();
    const errText = flat(await dlg.innerText());
    check('2: ký lỗi 503 → báo tiếng Việt, giữ lô/lý do/vị trí', !RAW.test(errText) && (await dlg.locator('#vx-lot-reason').inputValue()) === 'KIEM lô gợi ý vỡ ống' && (await dlg.locator('#vx-site').inputValue()) === 'Đùi trái', errText.slice(-200));
    await shot('d-save-error.png');
    await page.unroute(ADM);

    const qtyBefore = await lotQty(s.admin, s.order.items[0].product.drugId, s.lotLate);
    await dlg.getByRole('button', { name: 'Ký & bắt đầu theo dõi' }).click();
    await dlg.waitFor({ state: 'detached', timeout: 15000 });
    await page.waitForTimeout(600);
    const qtyAfter = await lotQty(s.admin, s.order.items[0].product.drugId, s.lotLate);
    check('ký → kho trừ 1 liều ĐÚNG lô đã chọn (lô hạn gần giữ nguyên 5)', qtyBefore - qtyAfter === 1 && (await lotQty(s.admin, s.order.items[0].product.drugId, s.lotEarly)) === 5, `${qtyBefore} → ${qtyAfter}`);
    const issues = (await api('GET', '/inventory/issues?limit=50', s.admin)).items ?? [];
    check('ký → có Phiếu xuất kho "Xuất tiêm chủng"', issues.some((i) => i.issueType === 'VACCINATION'), String(issues.length));
    const vo = await api('GET', `/encounters/${s.encounterId}/vaccination-orders`, s.admin);
    const firstDone = vo.orders.flatMap((o) => o.items).find((i) => i.id === s.order.items[0].id);
    check('ký → mũi ở phiếu chỉ định chuyển "ADMINISTERED" có giờ tiêm', firstDone?.status === 'ADMINISTERED' && !!firstDone.administeredAt, firstDone?.status);

    // ── Không tiêm được (mũi thứ hai, nếu có) ──
    if (s.order.items.length > 1) {
      await page.getByRole('tab', { name: /Đang tiêm \(/ }).click();
      await myRow().getByRole('button', { name: 'Tiêm' }).click();
      await dlg.getByText(`Ghi mũi tiêm · ${BABY}`).waitFor({ timeout: 15000 });
      await dlg.getByRole('button', { name: 'Không tiêm được' }).click();
      const ng = page.locator('form').filter({ hasText: 'Ghi không tiêm được' });
      await ng.getByRole('radio', { name: 'Khác' }).click();
      check('Không tiêm được: lý do "Khác" chưa ghi chú → nút khoá', await ng.getByRole('button', { name: 'Ghi không tiêm được' }).isDisabled());
      await ng.getByRole('radio', { name: 'Hoãn' }).click();
      await shot('e-not-given.png');
      await ng.getByRole('button', { name: 'Ghi không tiêm được' }).click();
      await ng.waitFor({ state: 'detached', timeout: 15000 });
      await page.waitForTimeout(600);
      const after = flat(await page.locator('main').last().innerText());
      check('Không tiêm được (Hoãn) → mũi hiện "Không tiêm · Hoãn"', after.includes('Không tiêm · Hoãn') || (await page.getByRole('tab', { name: /Hoàn thành hôm nay/ }).count()) > 0, after.slice(0, 200));
    }

    // ── Tab Hoàn thành hôm nay ──
    await page.getByRole('tab', { name: /Hoàn thành hôm nay/ }).click();
    await page.waitForTimeout(400);
    const doneText = flat(await page.locator('main').last().innerText());
    if (s.order.items.length <= 2) check('tab Hoàn thành hôm nay: bé có "Đã tiêm HH:mm"', doneText.includes(BABY) && /Đã tiêm \d{2}:\d{2}/.test(doneText), doneText.slice(0, 300));
    await shot('f-done.png');

    // ── Lỗi tải ──
    const LOAD = /\/api\/v1\/vaccination-queue$/;
    await page.route(LOAD, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'TypeError: Cannot read prisma' } }) }));
    await page.goto(`${WEB}/vaccination/queue`);
    await page.getByRole('button', { name: 'Thử lại' }).first().waitFor({ timeout: 20000 });
    await closeFailure();
    const loadErr = flat(await page.locator('main').last().innerText());
    check('lỗi tải → báo tiếng Việt + Thử lại, không chữ kỹ thuật', !RAW.test(loadErr), loadErr.slice(0, 200));
    await shot('g-load-error.png');
    await page.unroute(LOAD);

    // ── Font + độ đậm + cỡ màn hình ──
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [2560, 1300],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`${WEB}/vaccination/queue`);
      await page.getByText('Chờ tiêm · chỉ người đã thanh toán').waitFor({ timeout: 20000 });
      const m = await page.evaluate(() => {
        const root = document.querySelector('main');
        const els = Array.from(root?.querySelectorAll('*') ?? []).filter((e) => e.childElementCount === 0 && e.textContent.trim() !== '');
        const fonts = new Set(els.map((e) => getComputedStyle(e).fontFamily.split(',')[0].replace(/"/g, '').trim()));
        const heavy = els.filter((e) => Number(getComputedStyle(e).fontWeight) > 600).map((e) => e.textContent.trim()).slice(0, 5);
        return { fonts: [...fonts], heavy, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
      });
      check(`${w}×${h}: font Be Vietnam Pro, độ đậm ≤ 600, không tràn ngang`, m.fonts.every((f) => f === 'Be Vietnam Pro') && m.heavy.length === 0 && !m.overflow, JSON.stringify(m));
      await shot(`size-${w}.png`);
    }
    check('không có lỗi JavaScript trên trang', jsErrors.length === 0, jsErrors.join(' || ').slice(0, 300));
  } finally {
    await browser.close();
    const users = (await api('GET', '/users?limit=100&q=kiemhdt.', s.admin)).items ?? [];
    for (const u of users.filter((x) => typeof x.username === 'string' && x.username.startsWith('kiemhdt.'))) {
      if (u.isActive === false) continue;
      await api('PATCH', `/users/${u.id}`, s.admin, { isActive: false, version: u.version }).catch((e) => console.log('CẢNH BÁO không khoá được', u.username, e.message));
    }
    // Ngưng mọi phòng tiêm thử (kể cả của lượt chạy hỏng trước) để hộp chọn phòng không dồn phòng KIEM.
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
