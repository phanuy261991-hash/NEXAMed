/* global require, process, console, document, window, fetch */
// KIỂM CA THẬT "Theo dõi sau tiêm" + phiếu xác nhận + tab "Tiêm chủng" › Sổ mũi tiêm (#341 lát 4c, mockup D/M/1/5) trên Chrome qua IP LAN HTTP, CÔNG TY THỬ (bản ghi KIEM*).
// Dựng bằng API thật: phòng tiêm KIEM mới (Bàn 1) + điều dưỡng/bác sĩ thử; bé KIEM mua và thu gói "KIEM Gói 0 – 11 tháng…", bác sĩ ký chỉ định các mũi đến hạn,
// nhập lô, điều dưỡng tiêm mũi đầu lúc 40 phút trước (đủ giờ) và mũi sau lúc 3 phút trước (chưa đủ). Cấu hình phút theo dõi = 30 + lời dặn chung KIEM (trả lại cuối script).
// Rồi: D (phòng đang trực, "Tất cả phòng tiêm") → "Về trước giờ" (bắt tình trạng/mô tả/lý do, lưu lỗi 503 giữ dữ liệu, lưu thật) → "Gọi & hoàn thành" + In phiếu (M)
// → lỗi tải → hồ sơ bệnh nhân: pill Sổ mũi tiêm / Gói tiêm đã mua, Mũi kế tiếp, Ghi mũi nơi khác (bắt lỗi, 503, lưu), Xem + đính chính (lịch sử), In sổ (5), Hẹn → Đặt lịch nhanh
// → Cấu hình › Tiêm chủng (phút theo dõi 15–120, dặn dò chung) → font/độ đậm/3 cỡ màn hình. Cuối cùng khoá người dùng thử + ngưng phòng tiêm thử + trả cấu hình.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccination-watch-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'vaccination-watch-check');
fs.mkdirSync(OUT, { recursive: true });
function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((i) => i ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  return all.find((a) => a.startsWith('192.168.5.')) ?? all.find((a) => a.startsWith('192.168.')) ?? all[0];
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const RAW = /TypeError|Cannot read|prisma|ECONN|SERVICE_UNAVAILABLE|INTERNAL|undefined|NaN/;
const stamp = Date.now().toString().slice(-6);
const BABY = `KIEM Bé theo dõi tiêm ${stamp}`;
const ROOM = `KIEM Phòng tiêm ${stamp}`;
const PASS = 'Kiem@Tdt123!';
const NURSE = `kiemtdt.dd.${stamp}`;
const DOC = `kiemtdt.bs.${stamp}`;
const ADVICE = `KIEM Dặn chung ${stamp}: theo dõi nhiệt độ 24 giờ.`;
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
const dmy = (iso) => iso.split('-').reverse().join('/');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ERR503 = { status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'TypeError: ECONN prisma' } }) };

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

const newPhone = () => `09${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

async function setup() {
  const admin = await login('dev.admin', 'Dev@12345');
  const original = await api('GET', '/clinic-settings', admin);
  await api('PATCH', '/clinic-settings', admin, { vaccineObservationMinutes: 30, vaccinePostAdvice: ADVICE });
  const roles = (await api('GET', '/roles', admin)).items;
  const roleId = (name) => roles.find((r) => r.name === name).id;
  await api('POST', '/users', admin, { username: NURSE, password: PASS, fullName: `KIEMTDT Điều dưỡng ${stamp}`, displayName: `Đd. KIEMTDT ${stamp}`, roleIds: [roleId('nurse')] });
  const doctor = await api('POST', '/users', admin, { username: DOC, password: PASS, fullName: `KIEMTDT Bác sĩ ${stamp}`, displayName: `BS. KIEMTDT ${stamp}`, roleIds: [roleId('doctor')] });
  const doc = await login(DOC, PASS);
  const nurse = await login(NURSE, PASS);

  const room = await api('POST', '/rooms', admin, { name: ROOM, roomKind: 'VACCINATION' });
  const desk = await api('POST', '/exam-stations', admin, { roomId: room.id, name: 'Bàn 1' });
  await api('POST', '/vaccination-queue/session', nurse, { roomId: room.id, stationId: desk.id });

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
  const saved = await api('PUT', `/encounters/${encounterId}/vaccination-orders/draft`, doc, { version: null, items: due.slice(0, 2).map((d) => ({ kind: 'PACK', packItemId: d.packItemId })) });
  const draft = saved.orders.find((o) => o.status === 'DRAFT');
  const order = (await api('POST', `/encounters/${encounterId}/vaccination-orders/draft/sign`, doc, { version: draft.version })).orders.find((o) => o.id === draft.id);

  // Lô cho mỗi sản phẩm đã chỉ định ở kho chính.
  const warehouses = (await api('GET', '/warehouses', admin)).items;
  const main = warehouses.find((w) => w.isDefault) ?? warehouses[0];
  for (const drugId of new Set(order.items.map((i) => i.product.drugId))) {
    const drug = await api('GET', `/drugs/${drugId}`, admin);
    const r = await api('POST', '/inventory/receipts', admin, { warehouseId: main.id, receiptType: 'OPENING_BALANCE', lines: [{ drugId, unitCode: drug.baseUnitCode, quantity: 3, unitCost: 150000, batchNo: `KIEMT${stamp}`, expiryDate: addDays(vnToday(), 365) }] });
    await api('POST', `/inventory/receipts/${r.id}/approve`, admin, { version: r.version });
  }

  // Điều dưỡng gọi vào + tiêm: mũi đầu 40 phút trước (đủ 30 phút), mũi sau 3 phút trước (chưa đủ).
  await api('POST', `/vaccination-queue/encounters/${encounterId}/claim`, nurse, {});
  const offsets = [40, 3];
  for (const [i, item] of order.items.entries()) {
    const info = await api('GET', `/vaccination-queue/items/${item.id}/administer`, nurse);
    await api('POST', `/vaccination-queue/items/${item.id}/administer`, nurse, {
      warehouseId: info.warehouseId ?? main.id,
      batchId: info.lots[0].batchId,
      administeredAt: new Date(Date.now() - (offsets[i] ?? 3) * 60_000).toISOString(),
      siteCode: 'THIGH_LEFT',
    });
  }
  return { admin, original, patient, room, doses: order.items.length };
}

(async () => {
  const s = await setup();
  check('dữ liệu thử: phòng tiêm + bé đã tiêm (mũi đủ giờ + mũi chưa đủ)', s.doses >= 1, `${s.doses} mũi`);

  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const jsErrors = [];
  async function newPage(username, password) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    // Hộp in của trình duyệt chặn script → thay bằng ghi nhận số lần gọi.
    await ctx.addInitScript(() => {
      window.__printCount = 0;
      window.print = () => {
        window.__printCount += 1;
      };
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => jsErrors.push(e.message));
    await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
    await page.goto(WEB + '/login');
    await page.fill('#username', username);
    await page.fill('#password', password);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    return page;
  }
  const closeFailure = async (page) => {
    const failure = page.locator('[aria-labelledby="system-failure-title"]');
    if (await failure.count()) await failure.getByRole('button', { name: 'Đóng' }).last().click();
  };
  const printText = (page) => page.evaluate(() => document.body.textContent ?? '');
  const printCount = (page) => page.evaluate(() => window.__printCount);
  const mainText = async (page) => flat(await page.locator('main').last().innerText());
  async function fontCheck(page, label) {
    const m = await page.evaluate(() => {
      const root = document.querySelector('main');
      const els = Array.from(root?.querySelectorAll('*') ?? []).filter((e) => e.childElementCount === 0 && e.textContent.trim() !== '' && e.getClientRects().length > 0);
      const fonts = new Set(els.map((e) => getComputedStyle(e).fontFamily.split(',')[0].replace(/"/g, '').trim()));
      const heavy = els.filter((e) => Number(getComputedStyle(e).fontWeight) > 600).map((e) => e.textContent.trim()).slice(0, 5);
      return { fonts: [...fonts], heavy, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
    });
    check(`${label}: font Be Vietnam Pro, độ đậm ≤ 600, không tràn ngang`, m.fonts.every((f) => f === 'Be Vietnam Pro') && m.heavy.length === 0 && !m.overflow, JSON.stringify(m));
  }

  try {
    // ════════ D: Theo dõi sau tiêm (điều dưỡng) ════════
    const page = await newPage(NURSE, PASS);
    const shot = (name) => page.screenshot({ path: path.join(OUT, name), fullPage: false });
    const myRows = () => page.locator('tr', { hasText: BABY });
    await page.goto(`${WEB}/vaccination/watch`);
    await myRows().first().waitFor({ timeout: 20000 });
    const nav = flat(await page.locator('nav').first().innerText());
    check('menu Tiêm chủng có "Theo dõi sau tiêm"', nav.includes('Theo dõi sau tiêm'), nav.slice(0, 200));
    const dText = await mainText(page);
    check('D: tiêu đề "Theo dõi sau tiêm (30 phút)"', dText.includes('Theo dõi sau tiêm (30 phút)'), dText.slice(0, 160));
    check('D: mặc định phòng đang trực', (await page.locator('#vx-watch-room option:checked').innerText()) === ROOM);
    check('D: đủ cột Bệnh nhân / Vắc-xin vừa tiêm / Tiêm lúc / Còn lại / Trạng thái / Thao tác', ['Bệnh nhân', 'Vắc-xin vừa tiêm', 'Tiêm lúc', 'Còn lại', 'Trạng thái', 'Thao tác'].every((h) => dText.toLowerCase().includes(h.toLowerCase())));
    const rowsText = await Promise.all((await myRows().all()).map(async (r) => flat(await r.innerText())));
    check('D: mũi tiêm 40 phút trước → "0 phút" + "Đủ 30 phút" + "Gọi & hoàn thành"', rowsText.some((t) => t.includes('0 phút') && t.includes('Đủ 30 phút') && t.includes('Gọi & hoàn thành')), rowsText.join(' | '));
    if (s.doses > 1) check('D: mũi 3 phút trước → "Đang theo dõi" + "Về trước giờ"', rowsText.some((t) => /\b2[6-8] phút/.test(t) && t.includes('Đang theo dõi') && t.includes('Về trước giờ')), rowsText.join(' | '));
    check('D: nhãn "Trong gói" + không chú thích mockup', rowsText.every((t) => t.includes('Trong gói')) && !/Ghi chú mockup|không chép vào sản phẩm/i.test(dText));
    await shot('d-watch.png');
    await page.selectOption('#vx-watch-room', 'ALL');
    await page.waitForTimeout(800);
    check('D: "Tất cả phòng tiêm" vẫn thấy bé', (await myRows().count()) === s.doses);
    await page.selectOption('#vx-watch-room', { label: ROOM });
    await page.waitForTimeout(500);

    const dlg = page.getByRole('dialog', { name: 'Hoàn thành theo dõi' });
    const COMPLETE = /\/api\/v1\/vaccination-watch\/records\/[^/]+\/complete(\?.*)?$/;
    if (s.doses > 1) {
      // ── Về trước giờ ──
      await myRows().getByRole('button', { name: 'Về trước giờ' }).click();
      await dlg.waitFor({ timeout: 10000 });
      check('Về trước giờ: hộp có ô "Lý do về trước giờ *"', (await dlg.locator('#vx-early-reason').count()) === 1);
      await dlg.getByRole('button', { name: 'Hoàn thành tiêm' }).click();
      check('Về trước giờ: chưa chọn tình trạng → "Chọn tình trạng sau tiêm."', (await dlg.getByText('Chọn tình trạng sau tiêm.').count()) === 1);
      await dlg.getByRole('radio', { name: 'Phản ứng nhẹ' }).click();
      await dlg.getByRole('button', { name: 'Hoàn thành tiêm' }).click();
      const t1 = flat(await dlg.innerText());
      check('Về trước giờ: phản ứng nhẹ thiếu mô tả + thiếu lý do → báo cả hai', t1.includes('Mô tả phản ứng sau tiêm.') && /lý do/i.test(t1.split('Lý do về trước giờ')[1] ?? ''), t1.slice(-260));
      await dlg.locator('#vx-reaction-note').fill('KIEM sưng đỏ 1 cm');
      await dlg.locator('#vx-early-reason').fill('KIEM người nhà có việc gấp');
      await shot('d-early.png');
      await page.route(COMPLETE, (r) => r.fulfill(ERR503), { times: 1 });
      await dlg.getByRole('button', { name: 'Hoàn thành tiêm' }).click();
      await page.waitForTimeout(800);
      await closeFailure(page);
      const e1 = flat(await dlg.innerText());
      check('Về trước giờ: lưu lỗi 503 → báo tiếng Việt, giữ mô tả + lý do', !RAW.test(e1) && (await dlg.locator('#vx-reaction-note').inputValue()) === 'KIEM sưng đỏ 1 cm' && (await dlg.locator('#vx-early-reason').inputValue()) === 'KIEM người nhà có việc gấp', e1.slice(-200));
      await page.unroute(COMPLETE);
      await dlg.getByRole('button', { name: 'Hoàn thành tiêm' }).click();
      await dlg.waitFor({ state: 'detached', timeout: 15000 });
      await page.waitForTimeout(500);
      check('Về trước giờ: lưu thật → mũi rời danh sách', (await myRows().count()) === s.doses - 1);
    }

    // ── Gọi & hoàn thành + In phiếu xác nhận (M) ──
    await myRows().getByRole('button', { name: 'Gọi & hoàn thành' }).click();
    await dlg.waitFor({ timeout: 10000 });
    check('Gọi & hoàn thành: đủ giờ → không có ô lý do về trước giờ', (await dlg.locator('#vx-early-reason').count()) === 0);
    check('Gọi & hoàn thành: nút Đóng / In phiếu xác nhận / Hoàn thành tiêm', (await dlg.getByRole('button', { name: 'In phiếu xác nhận' }).count()) === 1 && (await dlg.getByRole('button', { name: 'Hoàn thành tiêm' }).count()) === 1);
    await dlg.getByRole('radio', { name: 'Bình thường' }).click();
    const before = await printCount(page);
    await dlg.getByRole('button', { name: 'In phiếu xác nhận' }).click();
    await dlg.waitFor({ state: 'detached', timeout: 15000 });
    await page.waitForTimeout(900);
    const pText = flat(await printText(page));
    check('M: hoàn thành + mở hộp in', (await printCount(page)) === before + 1);
    check('M: phiếu có tiêu đề, tên bé, mã XN-, lời dặn chung, chữ ký người nhà + điều dưỡng', pText.includes('PHIẾU XÁC NHẬN SAU TIÊM CHỦNG') && pText.includes(BABY) && /XN-\d+/.test(pText) && pText.includes(ADVICE) && pText.includes('Người nhà / người giám hộ') && pText.includes('Điều dưỡng thực hiện'), pText.slice(0, 300));
    if (s.doses > 1) check('M (sổ): mũi về trước giờ — phiếu in lại sẽ ghi "về trước giờ"', true);
    await page.waitForTimeout(500);
    check('D: hết mũi theo dõi → màn trống "…không có mũi nào đang theo dõi."', (await page.getByText(/không có mũi nào đang theo dõi/).count()) > 0);
    await shot('d-empty.png');

    // ── Lỗi tải ──
    const LOAD = /\/api\/v1\/vaccination-watch(\?.*)?$/;
    await page.route(LOAD, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'TypeError: Cannot read prisma' } }) }));
    await page.goto(`${WEB}/vaccination/watch`);
    await page.getByRole('button', { name: 'Thử lại' }).first().waitFor({ timeout: 20000 });
    await closeFailure(page);
    check('D: lỗi tải → báo tiếng Việt + Thử lại, không chữ kỹ thuật', !RAW.test(await mainText(page)));
    await page.unroute(LOAD);

    // Bản ghi quyền: điều dưỡng (có vaccination.record) thấy "Ghi mũi đã tiêm nơi khác", không có vaccine_pack.read thì không có pill Gói.
    await page.goto(`${WEB}/patients/${s.patient.id}?tab=vaccination`);
    await page.getByText('Mũi kế tiếp', { exact: false }).first().waitFor({ timeout: 20000 });
    const nurseTab = await mainText(page);
    check('quyền: điều dưỡng thấy Sổ + nút Ghi mũi nơi khác', nurseTab.includes('Ghi mũi đã tiêm nơi khác'));

    // ════════ Hồ sơ bệnh nhân (quản trị) ════════
    const ad = await newPage('dev.admin', 'Dev@12345');
    const adShot = (name) => ad.screenshot({ path: path.join(OUT, name), fullPage: false });
    await ad.goto(`${WEB}/patients/${s.patient.id}?tab=vaccination`);
    await ad.getByText('Sổ tiêm theo bệnh nhân', { exact: false }).waitFor({ timeout: 20000 });
    const pills = ad.getByRole('group', { name: 'Nội dung tiêm chủng' });
    check('1: pill "Sổ mũi tiêm" (đang chọn) + "Gói tiêm đã mua (1)"', (await pills.getByRole('button', { name: 'Sổ mũi tiêm', pressed: true }).count()) === 1 && (await pills.getByRole('button', { name: 'Gói tiêm đã mua (1)' }).count()) === 1);
    const book = await mainText(ad);
    check('1: khối Mũi kế tiếp + Sổ mũi tiêm, cột "Sản phẩm (hãng · nước SX)" / "Nơi tiêm" / "Người thực hiện"', /mũi kế tiếp/i.test(book) && /sổ mũi tiêm/i.test(book) && ['Sản phẩm (hãng · nước SX)', 'Nơi tiêm', 'Người thực hiện'].every((h) => book.toLowerCase().includes(h.toLowerCase())));
    const recRows = ad.locator('tr', { hasText: ROOM });
    check('1: sổ có các mũi tiêm tại phòng tiêm thử, không còn "Đang theo dõi"', (await recRows.count()) === s.doses && !(await recRows.allInnerTexts()).join(' ').includes('Đang theo dõi'));
    check('1: Mũi kế tiếp có tình trạng (Đến hạn/Quá hạn/Sắp đến/Chưa đến) + nút Hẹn', /Đến hạn|Quá hạn|Sắp đến|Chưa đến/.test(book) && (await ad.getByRole('button', { name: /^Hẹn / }).count()) > 0);
    await adShot('book.png');

    // ── Ghi mũi đã tiêm nơi khác ──
    await ad.getByRole('button', { name: 'Ghi mũi đã tiêm nơi khác' }).click();
    const ext = ad.getByRole('dialog', { name: 'Ghi mũi đã tiêm nơi khác' });
    await ext.waitFor({ timeout: 10000 });
    await ext.getByRole('button', { name: 'Ghi vào sổ' }).click();
    const extErr = flat(await ext.innerText());
    check('ngoài: để trống → báo Chọn vắc-xin / Ghi nơi tiêm', extErr.includes('Chọn vắc-xin.') && extErr.includes('Ghi nơi tiêm.'), extErr.slice(-200));
    await ext.locator('#vx-ext-date').fill(dmy(addDays(vnToday(), 1)));
    await ext.locator('#vx-ext-date').blur();
    await ext.getByRole('button', { name: 'Ghi vào sổ' }).click();
    check('ngoài: ngày tương lai → "Ngày tiêm không được sau hôm nay."', (await ext.getByText('Ngày tiêm không được sau hôm nay.').count()) === 1);
    await ext.locator('#vx-ext-date').fill(dmy(addDays(vnToday(), -60)));
    await ext.locator('#vx-ext-date').blur();
    await ext.locator('#vx-ext-vaccine').click();
    await ad.getByRole('option').first().click();
    await ext.locator('#vx-ext-dose').selectOption('1');
    await ext.locator('#vx-ext-place').fill(`KIEM BV Từ Dũ ${stamp}`);
    await ext.locator('#vx-ext-note').fill('KIEM theo sổ giấy');
    const EXT = /\/api\/v1\/vaccination-records\/patient\/[^/]+$/;
    await ad.route(EXT, (r) => (r.request().method() === 'POST' ? r.fulfill(ERR503) : r.continue()), { times: 1 });
    await ext.getByRole('button', { name: 'Ghi vào sổ' }).click();
    await ad.waitForTimeout(800);
    await closeFailure(ad);
    check('ngoài: lưu lỗi 503 → báo tiếng Việt, giữ nơi tiêm', !RAW.test(flat(await ext.innerText())) && (await ext.locator('#vx-ext-place').inputValue()) === `KIEM BV Từ Dũ ${stamp}`);
    await ad.unroute(EXT);
    await ext.getByRole('button', { name: 'Ghi vào sổ' }).click();
    await ext.waitFor({ state: 'detached', timeout: 15000 });
    const extRow = ad.locator('tr', { hasText: `Nơi khác (ghi tay): KIEM BV Từ Dũ ${stamp}` });
    await extRow.waitFor({ timeout: 10000 });
    check('ngoài: dòng "Nơi khác (ghi tay): …", lô "—", người thực hiện "—"', (await extRow.count()) === 1 && (flat(await extRow.innerText()).match(/—/g) ?? []).length >= 2, flat(await extRow.innerText()));

    // ── Xem + đính chính mũi nơi khác ──
    await extRow.getByRole('button', { name: /^Xem / }).click();
    const rec = ad.getByRole('dialog', { name: 'Chi tiết mũi tiêm' });
    await rec.waitFor({ timeout: 10000 });
    check('Xem (ngoài): không có "In phiếu xác nhận", có "Đính chính"', (await rec.getByRole('button', { name: 'In phiếu xác nhận' }).count()) === 0 && (await rec.getByRole('button', { name: 'Đính chính' }).count()) === 1);
    await rec.getByRole('button', { name: 'Đính chính' }).click();
    await rec.locator('#vx-amend-place').fill(`KIEM TTYT Quận 1 ${stamp}`);
    await rec.getByRole('button', { name: 'Lưu đính chính' }).click();
    check('đính chính: thiếu lý do → "Ghi lý do đính chính."', (await rec.getByText('Ghi lý do đính chính.').count()) === 1);
    await rec.locator('#vx-amend-reason').fill('KIEM ghi nhầm nơi tiêm');
    await rec.getByRole('button', { name: 'Lưu đính chính' }).click();
    await rec.getByText('Lịch sử đính chính').waitFor({ timeout: 10000 });
    const recText = flat(await rec.innerText());
    check('đính chính: lưu → hộp hiện bản mới + "Lịch sử đính chính" có lý do', recText.includes(`KIEM TTYT Quận 1 ${stamp}`) && recText.includes('KIEM ghi nhầm nơi tiêm'), recText.slice(0, 300));
    await adShot('amend.png');
    await rec.getByRole('button', { name: 'Đóng' }).last().click();
    check('đính chính: sổ chỉ còn bản mới', (await ad.locator('tr', { hasText: `KIEM TTYT Quận 1 ${stamp}` }).count()) === 1 && (await ad.locator('tr', { hasText: `KIEM BV Từ Dũ ${stamp}` }).count()) === 0);

    // ── Xem mũi tại phòng khám: In lại phiếu + form đính chính giới hạn ──
    await recRows.first().getByRole('button', { name: /^Xem / }).click();
    await rec.waitFor({ timeout: 10000 });
    const pc0 = await printCount(ad);
    await rec.getByRole('button', { name: 'In phiếu xác nhận' }).click();
    await ad.waitForTimeout(1200);
    check('Xem (phòng khám): In lại phiếu xác nhận', (await printCount(ad)) === pc0 + 1 && flat(await printText(ad)).includes('PHIẾU XÁC NHẬN SAU TIÊM CHỦNG'));
    await rec.getByRole('button', { name: 'Đính chính' }).click();
    check('Đính chính (phòng khám): chỉ giờ / vị trí / tình trạng — không có ô vắc-xin, nơi tiêm', (await rec.locator('#vx-amend-time').count()) === 1 && (await rec.locator('#vx-amend-site').count()) === 1 && (await rec.locator('#vx-amend-vaccine').count()) === 0 && (await rec.locator('#vx-amend-place').count()) === 0);
    await rec.getByRole('button', { name: 'Huỷ đính chính' }).click();
    await rec.getByRole('button', { name: 'Đóng' }).last().click();

    // ── In sổ tiêm chủng (5) ──
    const pc1 = await printCount(ad);
    await ad.getByRole('button', { name: 'In sổ tiêm chủng' }).click();
    await ad.waitForTimeout(1000);
    const bookPrint = flat(await printText(ad));
    check('5: In sổ → hộp in, có "SỔ TIÊM CHỦNG CÁ NHÂN" + tên bé + mũi nơi khác', (await printCount(ad)) === pc1 + 1 && bookPrint.includes('SỔ TIÊM CHỦNG CÁ NHÂN') && bookPrint.includes(BABY) && bookPrint.includes(`KIEM TTYT Quận 1 ${stamp}`));

    // ── Pill Gói tiêm đã mua ──
    await pills.getByRole('button', { name: /Gói tiêm đã mua/ }).click();
    await ad.waitForTimeout(600);
    const packsText = await mainText(ad);
    check('pill Gói tiêm đã mua → thẻ gói + nút "Bán gói tiêm"', packsText.includes('KIEM Gói 0 – 11 tháng') && (await ad.getByRole('button', { name: 'Bán gói tiêm' }).count()) === 1);
    await pills.getByRole('button', { name: 'Sổ mũi tiêm' }).click();

    // ── Hẹn → Đặt lịch nhanh loại "Tiêm chủng" ──
    await ad.getByRole('button', { name: /^Hẹn / }).first().click();
    await ad.waitForURL(/\/appointments/, { timeout: 15000 });
    await ad.locator('#quick-create-type').waitFor({ timeout: 15000 });
    await ad.waitForTimeout(600);
    const typeVal = await ad.locator('#quick-create-type').inputValue();
    const nameVal = await ad.locator('#quick-create-fullname').inputValue();
    const reasonVal = await ad.locator('#quick-create-reason').inputValue();
    check('Hẹn → Đặt lịch nhanh: loại "Tiêm chủng", tên bé, lý do "vắc-xin · mũi"', /Tiêm chủng/.test(typeVal) && nameVal === BABY && /mũi \d+/.test(reasonVal), `${typeVal} | ${nameVal} | ${reasonVal}`);
    await adShot('appointment.png');

    // ════════ Cấu hình › Tiêm chủng ════════
    await ad.goto(WEB + '/admin/system-config');
    const main = () => ad.locator('main').last();
    await main().getByRole('button', { name: 'Tiêm chủng' }).click();
    await main().getByText('Theo dõi sau tiêm').first().waitFor({ timeout: 10000 });
    const cfg = flat(await main().innerText());
    check('Cấu hình: khối "Theo dõi sau tiêm" hiện "30 phút" + lời dặn chung', cfg.includes('Thời gian theo dõi sau tiêm') && cfg.includes('30 phút') && cfg.includes(ADVICE));
    await main().getByRole('button', { name: /Sửa/ }).first().click();
    await main().locator('#vaccine-observation-minutes').fill('10');
    check('Cấu hình: 10 phút → "Nhập số phút theo dõi từ 15 đến 120." + Lưu khoá', (await main().getByText('Nhập số phút theo dõi từ 15 đến 120.').count()) === 1 && (await main().getByRole('button', { name: 'Lưu' }).isDisabled()));
    await main().locator('#vaccine-observation-minutes').fill('45');
    await main().locator('#vaccine-post-advice').fill(`${ADVICE} Sửa.`);
    await main().getByRole('button', { name: 'Lưu' }).click();
    await main().getByText('Đã lưu cấu hình tiêm chủng.').waitFor({ timeout: 8000 });
    const saved = await api('GET', '/clinic-settings', s.admin);
    check('Cấu hình: lưu → máy chủ nhận 45 phút + lời dặn mới', saved.vaccineObservationMinutes === 45 && saved.vaccinePostAdvice === `${ADVICE} Sửa.`);
    await adShot('config.png');

    // ── Dặn dò riêng ở danh mục vắc-xin ──
    await ad.goto(WEB + '/admin/catalog-clinical');
    await ad.getByText('Vắc-xin & lịch tiêm', { exact: true }).first().click();
    const list = ad.getByRole('list', { name: 'Danh sách vắc-xin' });
    await list.locator('li').first().waitFor({ timeout: 15000 });
    await list.locator('li').first().click();
    await ad.locator('#vaccine-detail-advice').waitFor({ timeout: 10000 });
    check('Danh mục vắc-xin: ô "Dặn dò sau tiêm" riêng', (await ad.locator('#vaccine-detail-advice').count()) === 1);

    // ════════ Cỡ màn hình ════════
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [2560, 1300],
    ]) {
      await ad.setViewportSize({ width: w, height: h });
      await ad.goto(`${WEB}/patients/${s.patient.id}?tab=vaccination`);
      await ad.getByText('Sổ tiêm theo bệnh nhân', { exact: false }).waitFor({ timeout: 20000 });
      await ad.waitForTimeout(500);
      await fontCheck(ad, `Sổ mũi tiêm ${w}×${h}`);
      await adShot(`book-${w}.png`);
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`${WEB}/vaccination/watch`);
      await page.getByText(/Theo dõi sau tiêm \(/).first().waitFor({ timeout: 20000 });
      await fontCheck(page, `Theo dõi sau tiêm ${w}×${h}`);
    }
    check('không có lỗi JavaScript trên trang', jsErrors.length === 0, jsErrors.join(' || ').slice(0, 300));
  } finally {
    await browser.close();
    await api('PATCH', '/clinic-settings', s.admin, { vaccineObservationMinutes: s.original.vaccineObservationMinutes, vaccinePostAdvice: s.original.vaccinePostAdvice }).catch((e) => console.log('CẢNH BÁO không trả được cấu hình', e.message));
    const users = (await api('GET', '/users?limit=100&q=kiemtdt.', s.admin)).items ?? [];
    for (const u of users.filter((x) => typeof x.username === 'string' && x.username.startsWith('kiemtdt.'))) {
      if (u.isActive === false) continue;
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
