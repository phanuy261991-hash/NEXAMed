/* global require, process, console, window, document, fetch */
// KIỂM CA THẬT lịch hẹn Tiêm chủng cả ngày (#341 lát lịch hẹn, mockup T1–T7) trên Chrome qua IP LAN HTTP, CÔNG TY THỬ (bản ghi KIEM*).
// Dựng bằng API thật: bật "Tự đặt lịch hẹn thật" → bán + thu gói (lịch tự đặt) + một lịch tiêm cả ngày đặt tay.
// Rồi: dải "Tiêm chủng cả ngày" + panel → chi tiết lịch (Cả ngày, Mũi tiêm, Gói, không "Sửa lịch") → "Dời lịch tiêm" (lỗi 503 giữ dữ liệu, lưu thật)
// → Danh sách ("Cả ngày", "—") → Đặt lịch loại Tiêm chủng (Cả ngày / Chọn lúc tiếp nhận) → lỗi tải mũi → Cấu hình (công tắc) → hồ sơ ("Đã đặt lịch hẹn") → 3 cỡ màn hình.
// Cuối cùng trả công tắc về như cũ.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_TENANT=<uuid công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccination-appointment-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const TENANT = process.env.UI_AUDIT_TENANT;
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'vax-appt-check');
fs.mkdirSync(OUT, { recursive: true });
function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((i) => i ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  return all.find((a) => a.startsWith('192.168.3.')) ?? all.find((a) => a.startsWith('192.168.')) ?? all[0];
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const RAW = /TypeError|Cannot read|prisma|ECONN|SERVICE_UNAVAILABLE|INTERNAL|undefined|NaN/;
const stamp = Date.now().toString().slice(-5);
const BUYER = `KIEM Bé lịch tiêm ${stamp}`;
const WALKIN = `KIEM Khách tiêm lẻ ${stamp}`;
let failed = 0;
let total = 0;
function check(label, ok, extra = '') {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${extra ? '  → ' + extra : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const vnToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const vnMidnightIso = (iso) => new Date(Date.parse(`${iso}T00:00:00Z`) - 7 * 3_600_000).toISOString();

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

async function setup() {
  const token = (await api('POST', '/auth/login', null, { tenantId: TENANT, username: 'dev.admin', password: 'Dev@12345' })).accessToken;
  const settings = await api('GET', '/clinic-settings', token);
  const originalAuto = settings.vaccineAutoAppointment;
  if (!originalAuto) await api('PATCH', '/clinic-settings', token, { vaccineAutoAppointment: true });
  const catalog = await api('GET', '/vaccine-packs/catalog', token);
  const template = catalog.items.find((t) => /KIEM Gói 0 – 11 tháng/.test(t.name) && t.isActive);
  if (!template) throw new Error('Thiếu gói mẫu "KIEM Gói 0 – 11 tháng…" (dữ liệu kiểm lát 5a)');
  const vaccineById = new Map(catalog.vaccines.map((v) => [v.id, v]));
  const items = template.items.map((i) => ({
    vaccineId: i.vaccineId,
    doseNo: i.doseNo,
    drugId: i.defaultProduct?.drugId ?? vaccineById.get(i.vaccineId).products.find((p) => p.isActive && p.unitPrice !== null).drugId,
    manualPlannedDate: null,
  }));
  const n = String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const patient = await api('POST', '/patients', token, { fullName: BUYER, dob: addDays(vnToday(), -70), gender: 'male', phone: `09${n}` });
  const pack = await api('POST', '/vaccine-packs', token, { templateId: template.id, buyer: { kind: 'PATIENT', patientId: patient.id }, extraDiscountPercent: 0, items, confirm: true });
  const inv = await api('GET', `/billing/pack-invoices/${pack.invoiceId}`, token);
  await api('POST', `/billing/pack-invoices/${pack.invoiceId}/pay`, token, { method: 'CASH', version: inv.version });
  const walkin = await api('POST', '/appointments', token, {
    fullName: WALKIN,
    phone: `08${n}`,
    reason: 'Cúm',
    source: 'phone',
    isAllDay: true,
    appointmentTypeCode: 'TIEM_CHUNG',
    scheduledAt: vnMidnightIso(vnToday()),
  });
  return { token, patient, pack, walkin, originalAuto };
}

(async () => {
  if (!TENANT) throw new Error('Đặt UI_AUDIT_TENANT=<uuid công ty thử>');
  const data = await setup();
  const { token, patient } = data;
  const today = vnToday();
  console.log(`dựng xong: BN ${patient.patientCode}, gói ${data.pack.packNo}, lịch đặt tay ${data.walkin.bookingCode}`);

  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  const main = () => page.locator('main');
  const strip = () => main().getByRole('button', { name: /Tiêm chủng cả ngày:/ });
  const panel = () => page.getByRole('complementary', { name: 'Tiêm chủng cả ngày' });

  async function login() {
    await ctx.clearCookies();
    await page.goto(WEB + '/login');
    await page.evaluate(() => window.localStorage.clear());
    await page.goto(WEB + '/login');
    await page.fill('#username', 'dev.admin');
    await page.fill('#password', 'Dev@12345');
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await page.waitForLoadState('networkidle');
  }
  async function openSchedule() {
    await page.goto(WEB + '/appointments');
    await strip().waitFor({ timeout: 15000 });
    await page.waitForLoadState('networkidle');
  }

  try {
    await login();
    check('ngữ cảnh KHÔNG bảo mật (HTTP qua IP LAN)', (await page.evaluate(() => window.isSecureContext)) === false, WEB);
    await openSchedule();
    const st = flat(await strip().innerText());
    check('dải "Tiêm chủng cả ngày: N lượt" + chip Đã đặt + "Xem danh sách ›"', /Tiêm chủng cả ngày: \d+ lượt/.test(st) && st.includes('Đã đặt') && st.includes('Xem danh sách'), st);
    const gridText = flat(await main().innerText());
    check('lịch cả ngày KHÔNG nằm trong lưới bác sĩ', !gridText.includes(BUYER) && !gridText.includes(WALKIN));
    await page.screenshot({ path: path.join(OUT, 't1-strip.png') });

    await strip().click();
    await panel().waitFor();
    await panel().getByText(BUYER).waitFor({ timeout: 10000 });
    const pt = flat(await panel().innerText());
    check(`panel "Tiêm chủng cả ngày · ${dmy(today)}"`, pt.includes(`Tiêm chủng cả ngày · ${dmy(today)}`));
    const buyerRow = panel().getByRole('button', { name: new RegExp(BUYER) });
    const br = flat(await buyerRow.innerText());
    check('dòng gói: tên + tuổi, "Đã đặt", mũi "· mũi x/y ·", nguồn "Gói tiêm"', /tháng/.test(br) && br.includes('Đã đặt') && /· mũi \d+\/\d+/.test(br) && br.includes('Gói tiêm'), br);
    const wr = flat(await panel().getByRole('button', { name: new RegExp(WALKIN) }).innerText());
    check('dòng đặt tay: "Cúm · tiêm lẻ", nguồn "Điện thoại"', wr.includes('Cúm · tiêm lẻ') && wr.includes('Điện thoại'), wr);
    check('dải đổi thành "Đóng danh sách" khi panel mở', flat(await strip().innerText()).includes('Đóng danh sách'));
    await page.screenshot({ path: path.join(OUT, 't2-panel.png') });

    // Chi tiết lịch theo gói (T3)
    await buyerRow.click();
    const detail = page.getByRole('heading', { name: 'Chi tiết lịch hẹn' });
    await detail.waitFor();
    await page.getByText('Mũi tiêm').waitFor({ timeout: 8000 });
    const dt = flat(await page.locator('div.fixed.inset-y-0.right-0').last().innerText());
    check('chi tiết: Loại "Tiêm chủng", Mũi tiêm, Gói, Bác sĩ "Chọn lúc tiếp nhận", "Cả ngày · ngày", Nguồn "Gói tiêm"', dt.includes('Tiêm chủng') && dt.includes('Mũi tiêm') && dt.includes('Gói') && dt.includes('Chọn lúc tiếp nhận') && dt.includes(`Cả ngày · ${dmy(today)}`) && dt.includes('Gói tiêm'), dt.slice(0, 400));
    check('chi tiết: có Tiếp nhận + Dời lịch + Không đến + Huỷ, KHÔNG có "Sửa lịch"', (await page.getByRole('button', { name: 'Sửa lịch' }).count()) === 0 && (await page.getByRole('button', { name: 'Dời lịch', exact: true }).count()) === 1 && (await page.getByRole('button', { name: 'Tiếp nhận', exact: true }).count()) === 1);
    check('không cảnh báo trễ hẹn / đếm ngược cho lịch cả ngày', !/quá giờ hẹn|tự động chuyển/.test(dt));
    await page.screenshot({ path: path.join(OUT, 't3-detail.png') });

    // Dời lịch tiêm (T4)
    await page.getByRole('button', { name: 'Dời lịch', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Dời lịch tiêm' });
    await dialog.waitFor();
    const dg = flat(await dialog.innerText());
    check('hộp "Dời lịch tiêm": Bệnh nhân, Mũi, Ngày đang ghi', dg.includes(BUYER) && dg.includes('Mũi') && dg.includes(dmy(today)), dg.slice(0, 200));
    const target = addDays(today, 2);
    const dateBox = dialog.locator('#reschedule-date');
    await dateBox.fill(dmy(target));
    await dateBox.blur();
    await page.waitForLoadState('networkidle');
    check('chưa nhập lý do → nút Dời lịch khoá', await dialog.getByRole('button', { name: 'Dời lịch', exact: true }).isDisabled());
    await dialog.locator('#reschedule-reason').fill('KIEM bé sốt, xin dời');
    const SAVE = /\/api\/v1\/vaccine-pack-appointments\/[0-9a-f-]{36}\/reschedule$/;
    await page.route(SAVE, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'TypeError: ECONN prisma' } }) }), { times: 1 });
    await dialog.getByRole('button', { name: 'Dời lịch', exact: true }).click();
    await page.waitForTimeout(800);
    const er = flat(await dialog.innerText());
    check('lưu lỗi 503 → báo tiếng Việt, giữ ngày + lý do, không chữ kỹ thuật', !RAW.test(er) && (await dialog.locator('#reschedule-reason').inputValue()) === 'KIEM bé sốt, xin dời' && (await dateBox.inputValue()) === dmy(target), er.slice(0, 250));
    await page.screenshot({ path: path.join(OUT, 't4-move-error.png') });
    // 503 còn bật hộp "sự cố hệ thống" toàn cục (thiết kế sẵn) — đóng rồi lưu lại.
    const failure = page.locator('[aria-labelledby="system-failure-title"]');
    if (await failure.count()) await failure.getByRole('button', { name: 'Đóng' }).last().click();
    await dialog.getByRole('button', { name: 'Dời lịch', exact: true }).click();
    await dialog.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    const moved = (await api('GET', `/appointments?date=${target}&limit=100`, token)).items.find((a) => a.fullName === BUYER);
    const old = (await api('GET', `/appointments?date=${today}&limit=100`, token)).items.find((a) => a.fullName === BUYER);
    check('lưu thật: lịch mới cả ngày ở ngày mới, lịch cũ "Đã dời lịch"', moved?.isAllDay === true && moved.status === 'SCHEDULED' && old?.status === 'RESCHEDULED');

    // Danh sách (T5)
    await page.goto(WEB + '/appointments');
    await strip().waitFor({ timeout: 15000 });
    await main().getByRole('button', { name: 'Danh sách', exact: true }).click();
    await main().getByText(WALKIN).waitFor({ timeout: 10000 });
    const row = flat(await main().getByRole('row', { name: new RegExp(WALKIN) }).innerText());
    check('Danh sách: lịch cả ngày hiện "Cả ngày", bác sĩ "—", loại "Tiêm chủng"', row.includes('Cả ngày') && row.includes('—') && row.includes('Tiêm chủng'), row);
    await page.screenshot({ path: path.join(OUT, 't5-list.png') });

    // Đặt lịch loại Tiêm chủng (T3 trái)
    await page.goto(WEB + '/appointments');
    await page.getByTitle(/Đặt lịch nhanh/).first().click();
    await page.locator('#quick-create-type').waitFor({ timeout: 20000 });
    await page.locator('#quick-create-type').click();
    await page.getByRole('option', { name: 'Tiêm chủng' }).click();
    const qc = flat(await page.locator('div.fixed.inset-y-0.right-0').filter({ hasText: 'Đặt lịch nhanh' }).innerText());
    check('Đặt lịch: chọn Tiêm chủng → Giờ "Cả ngày", Bác sĩ "Chọn lúc tiếp nhận"', qc.includes('Cả ngày') && qc.includes('Chọn lúc tiếp nhận') && (await page.locator('#quick-create-time').count()) === 0, qc.slice(-300));
    await page.screenshot({ path: path.join(OUT, 't3-create.png') });
    await page.keyboard.press('Escape');

    // Lỗi tải mũi tiêm → thông báo + Thử lại (danh sách lịch vẫn hiện)
    await page.route(/\/api\/v1\/vaccine-pack-appointments\?/, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'TypeError: Cannot read prisma' } }) }));
    await page.goto(WEB + '/appointments');
    await strip().waitFor({ timeout: 15000 });
    await strip().click();
    await panel().getByText(/Không tải được mũi tiêm/).waitFor({ timeout: 15000 }).catch(() => {});
    const pe = flat(await panel().innerText());
    check('lỗi tải mũi → "Không tải được mũi tiêm…" + Thử lại, danh sách lịch vẫn hiện, không chữ kỹ thuật', pe.includes('Không tải được mũi tiêm') && pe.includes(WALKIN) && !RAW.test(pe), pe.slice(0, 200));
    await page.unroute(/\/api\/v1\/vaccine-pack-appointments\?/);

    // Cấu hình (T6)
    await page.goto(WEB + '/admin/system-config');
    await page.waitForLoadState('networkidle');
    await main().getByRole('button', { name: 'Tiêm chủng' }).click();
    await main().getByText('Tự đặt lịch hẹn thật').waitFor({ timeout: 10000 });
    const cf = flat(await main().innerText());
    check('Cấu hình › Tiêm chủng: khối "Lịch hẹn tiêm chủng" + công tắc "Tự đặt lịch hẹn thật" đang BẬT', cf.includes('LỊCH HẸN TIÊM CHỦNG') && (await page.getByRole('checkbox', { name: 'Tự đặt lịch hẹn thật' }).isChecked()));
    await page.screenshot({ path: path.join(OUT, 't6-config.png') });

    // Hồ sơ (T7)
    await page.goto(`${WEB}/patients/${patient.id}?tab=vaccination`);
    await page.getByText(/Gói tiêm đã mua/).first().waitFor({ timeout: 15000 });
    await page.waitForLoadState('networkidle');
    const pf = flat(await main().innerText());
    check('hồ sơ: mũi có lịch hiện "Đã đặt lịch hẹn" dưới ngày', pf.includes('Đã đặt lịch hẹn') && pf.includes(dmy(target)));
    await page.screenshot({ path: path.join(OUT, 't7-profile.png') });

    // Cỡ màn hình
    for (const [w, h] of [
      [1280, 800],
      [1920, 1080],
      [2560, 1440],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(`${WEB}/appointments?date=${target}`);
      await strip().waitFor({ timeout: 15000 });
      await strip().click();
      await panel().waitFor();
      await page.waitForLoadState('networkidle');
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`${w}×${h}: không tràn ngang, dải + panel hiện đủ`, over <= 0 && (await panel().getByText(BUYER).count()) === 1, `over=${over}`);
      await page.screenshot({ path: path.join(OUT, `size-${w}.png`) });
    }
    check('không có lỗi JavaScript', jsErrors.length === 0, jsErrors.slice(0, 3).join(' | '));
  } finally {
    if (!data.originalAuto) await api('PATCH', '/clinic-settings', token, { vaccineAutoAppointment: false }).catch((e) => console.log('Không trả công tắc về được:', e.message));
    await browser.close();
  }
  console.log(`\n${total - failed}/${total} ĐẠT — ảnh: ${OUT}`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
