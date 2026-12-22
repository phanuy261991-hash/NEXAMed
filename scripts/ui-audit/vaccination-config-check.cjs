/* global require, process, console, window, document, fetch, getComputedStyle */
// KIỂM mục "Tiêm chủng" của Cấu hình phòng khám + ngày tự huỷ trên giao diện (#341 mục 6) trên Chrome qua IP LAN HTTP, CÔNG TY THỬ (bản ghi KIEM*).
// Dựng bằng API thật: một gói chờ thu + một gói đã thu có lần đổi sản phẩm chờ thu thêm (cùng bệnh nhân KIEM).
// Rồi: mục "Tiêm chủng" (2 khối, sửa, ô sai, Enter lưu, lỗi lưu 503 giữ số đang nhập) → hồ sơ + màn Bán gói tiêm hiện "Tự huỷ" theo số ngày mới
// → gói Tiêm chủng tắt (giả lập) thì mục ẩn → cỡ màn hình. Cuối cùng trả số ngày về như cũ.
// Cần gói mẫu "KIEM Gói 0 – 11 tháng…" (dữ liệu kiểm lát 5a) có vắc-xin với sản phẩm đắt hơn sản phẩm mặc định (dữ liệu kiểm lát 5c).
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_TENANT=<uuid công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccination-config-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { sweepScreens } = require('./lib-screen-sweep.cjs');

const TENANT = process.env.UI_AUDIT_TENANT;
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'vaccination-config-check');
fs.mkdirSync(OUT, { recursive: true });
function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((i) => i ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  return all.find((a) => a.startsWith('192.168.3.')) ?? all.find((a) => a.startsWith('192.168.')) ?? all[0];
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const RAW = /TypeError|Cannot read|prisma|ECONN|SERVICE_UNAVAILABLE|INTERNAL|CONCURRENT|undefined|NaN/;
const stamp = Date.now().toString().slice(-5);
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
const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const dm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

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
  const patient = await api('POST', '/patients', token, { fullName: `KIEM Bé tự huỷ ${stamp}`, dob: addDays(vnToday(), -70), gender: 'female', phone: `09${n}` });
  const sell = (confirm) => api('POST', '/vaccine-packs', token, { templateId: template.id, buyer: { kind: 'PATIENT', patientId: patient.id }, extraDiscountPercent: 0, items, confirm });
  const paid = await sell(true);
  const inv = await api('GET', `/billing/pack-invoices/${paid.invoiceId}`, token);
  await api('POST', `/billing/pack-invoices/${paid.invoiceId}/pay`, token, { method: 'CASH', version: inv.version });
  const pending = await sell(true);
  // Lần đổi sản phẩm chờ thu thêm: mũi đầu sang sản phẩm đắt hơn cùng vắc-xin.
  const packs = await api('GET', `/vaccine-packs/patient/${patient.id}`, token);
  const paidPack = packs.items.find((p) => p.id === paid.id);
  let changed = null;
  for (const item of paidPack.items) {
    const preview = await api('GET', `/vaccine-packs/${paidPack.id}/items/${item.id}/change-preview`, token);
    const dearer = preview.products.find((p) => p.unitPrice !== null && p.unitPrice > (item.unitPrice ?? 0));
    if (preview.blockedReason === null && dearer) {
      changed = await api('POST', `/vaccine-packs/${paidPack.id}/items/${item.id}/change`, token, { version: paidPack.version, toDrugId: dearer.drugId, includeLater: false, reason: 'KIEM tự huỷ' });
      break;
    }
  }
  if (!changed?.invoiceId) throw new Error('Không tạo được lần đổi chờ thu thêm (cần sản phẩm đắt hơn ở dữ liệu kiểm lát 5c)');
  return { token, settings, patient, paid, pending };
}

(async () => {
  if (!TENANT) throw new Error('Đặt UI_AUDIT_TENANT=<uuid công ty thử>');
  const { token, settings, patient, pending } = await setup();
  const original = { vaccinePackHoldDays: settings.vaccinePackHoldDays, vaccineDoseSoonDays: settings.vaccineDoseSoonDays, vaccineStockHoldDays: settings.vaccineStockHoldDays };
  console.log(`dựng xong: BN ${patient.patientCode}, gói chờ thu ${pending.packNo}, cấu hình hiện tại ${JSON.stringify(original)}`);

  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  const main = () => page.locator('main');
  const SETTINGS = /\/api\/v1\/clinic-settings$/;
  const MODULES = /\/api\/v1\/clinic\/modules$/;

  async function login() {
    await page.goto(WEB + '/login');
    await page.evaluate(() => window.localStorage.clear());
    await page.goto(WEB + '/login');
    await page.fill('#username', 'dev.admin');
    await page.fill('#password', 'Dev@12345');
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await page.waitForLoadState('networkidle');
  }
  async function openPane() {
    await page.goto(WEB + '/admin/system-config');
    await page.waitForLoadState('networkidle');
    await main().getByRole('button', { name: 'Tiêm chủng' }).click();
    await main().getByText('Tự huỷ gói chưa thu').waitFor({ timeout: 10000 });
  }

  try {
    await login();
    check('ngữ cảnh KHÔNG bảo mật (HTTP qua IP LAN)', (await page.evaluate(() => window.isSecureContext)) === false, WEB);
    await openPane();
    let t = flat(await main().innerText());
    check('mục "Tiêm chủng" có 2 khối "Tự huỷ gói chưa thu" + "Tình trạng mũi tiêm" (nhãn khối in hoa bằng CSS)', t.includes('TỰ HUỶ GÓI CHƯA THU') && t.includes('TÌNH TRẠNG MŨI TIÊM'));
    check('dòng "Số ngày giữ gói chờ thanh toán" + "Báo "Sắp đến" trước ngày dự kiến" kèm số ngày hiện tại', t.includes('Số ngày giữ gói chờ thanh toán') && t.includes('Báo "Sắp đến" trước ngày dự kiến') && t.includes(`${original.vaccinePackHoldDays} ngày`), t.slice(0, 300));
    check('mô tả ghi rõ áp cho cả gói đang chờ', t.includes('Đổi số ngày áp cho cả gói đang chờ.'));
    const font = await main().getByText('Số ngày giữ gói chờ thanh toán').evaluate((el) => getComputedStyle(el).fontFamily);
    check('font Be Vietnam Pro', /Be Vietnam Pro/.test(font), font);
    await page.screenshot({ path: path.join(OUT, 'cau-hinh-tiem-chung.png') });

    await main().getByRole('button', { name: /Sửa/ }).first().click();
    const hold = main().locator('#vaccine-pack-hold-days');
    const soon = main().locator('#vaccine-dose-soon-days');
    check('bấm bút chì → sửa cả 2 ô + nút Huỷ/Lưu', (await hold.count()) === 1 && (await soon.count()) === 1 && (await main().getByRole('button', { name: 'Lưu' }).count()) === 1);
    await hold.fill('31');
    t = flat(await main().innerText());
    check('nhập 31 → báo "Nhập số ngày từ 1 đến 30." + Lưu khoá', t.includes('Nhập số ngày từ 1 đến 30.') && (await main().getByRole('button', { name: 'Lưu' }).isDisabled()));
    await hold.fill('5');
    await soon.fill('10');
    const stockHold = main().locator('#vaccine-stock-hold-days');
    await stockHold.fill('181');
    check('giữ hàng 181 ngày → báo từ 1 đến 180 + Lưu khoá', flat(await main().innerText()).includes('Nhập số ngày giữ hàng từ 1 đến 180.') && (await main().getByRole('button', { name: 'Lưu' }).isDisabled()));
    await stockHold.fill('45');
    await page.screenshot({ path: path.join(OUT, 'cau-hinh-sua.png') });
    const cfgPr = await sweepScreens(page, { shotDir: OUT, name: 'cau-hinh' });
    check('10 cỡ màn hình · Cấu hình › Tiêm chủng', cfgPr.length === 0, cfgPr.slice(0, 12).join(' | '));
    // Lưu lỗi 503 (regex chỉ PATCH, KHÔNG ghi thật) → thông báo tiếng Việt, giữ số đang nhập.
    let blocked = 0;
    await page.route(SETTINGS, (r) => {
      if (r.request().method() !== 'PATCH') return r.continue();
      blocked++;
      return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'ECONNREFUSED prisma.tenantSetting' } }) });
    });
    await soon.press('Enter');
    await page.waitForTimeout(900);
    const failure = page.locator('[role="dialog"][aria-labelledby="system-failure-title"]');
    const errText = flat(await main().innerText()) + ' ' + ((await failure.count()) ? flat(await failure.innerText()) : '');
    check('Enter gửi lưu; lỗi 503 → thông báo tiếng Việt, không chữ kỹ thuật, giữ 5 / 10', blocked === 1 && !RAW.test(errText) && (await hold.inputValue()) === '5' && (await soon.inputValue()) === '10', errText.slice(-220));
    if (await failure.count()) await failure.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    await page.unroute(SETTINGS);
    await soon.press('Enter');
    await main().getByText('Đã lưu cấu hình tiêm chủng.').waitFor({ timeout: 8000 }).catch(() => {});
    t = flat(await main().innerText());
    check('Enter lưu thật → "Đã lưu cấu hình tiêm chủng.", hiện 5 ngày / 10 ngày', t.includes('Đã lưu cấu hình tiêm chủng.') && t.includes('5 ngày') && t.includes('10 ngày'), t.slice(t.indexOf('TỰ HUỶ')));
    const saved = await api('GET', '/clinic-settings', token);
    check('máy chủ đã lưu 5 / 10 / 45', saved.vaccinePackHoldDays === 5 && saved.vaccineDoseSoonDays === 10 && saved.vaccineStockHoldDays === 45);

    // Hồ sơ: gói chờ thu + lần đổi chờ thu thêm ghi ngày tự huỷ theo số ngày mới.
    const holdUntil = dmy(addDays(vnToday(), 5));
    await page.goto(`${WEB}/patients/${patient.id}?tab=vaccination`);
    await page.getByText(/Gói tiêm đã mua/).first().click({ timeout: 15000 });
    await page.waitForLoadState('networkidle');
    t = flat(await main().innerText());
    check(`hồ sơ: gói chờ thu "Tự huỷ ${holdUntil}"`, t.includes(`Tự huỷ ${holdUntil}`), t.slice(0, 200));
    const pendingRow = main().locator('tr', { hasText: 'Chờ thu thêm' }).first();
    check(`hồ sơ: mũi "Chờ thu thêm" ghi "Tự huỷ ${holdUntil}"`, flat(await pendingRow.innerText()).includes(`Tự huỷ ${holdUntil}`), flat(await pendingRow.innerText()));
    check('hồ sơ không có chữ kỹ thuật', !RAW.test(t));
    await page.screenshot({ path: path.join(OUT, 'ho-so-tu-huy.png'), fullPage: true });

    // Màn Bán gói tiêm › Gói chờ thanh toán.
    await page.goto(`${WEB}/vaccination/packs`);
    await page.waitForLoadState('networkidle');
    await main().getByRole('tab', { name: /Gói chờ thanh toán/ }).click();
    await page.waitForLoadState('networkidle');
    const row = main().locator('tr', { hasText: pending.packNo }).first();
    check(`Bán gói tiêm: gói chờ thu ghi "Tự huỷ ${dm(addDays(vnToday(), 5))}"`, flat(await row.innerText()).includes(`Tự huỷ ${dm(addDays(vnToday(), 5))}`), flat(await row.innerText()));

    // Gói Tiêm chủng tắt (giả lập GET /clinic/modules) → mục ẩn.
    await page.route(MODULES, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { enabled: [] } }) }));
    await page.goto(WEB + '/admin/system-config');
    await page.waitForLoadState('networkidle');
    check('gói Tiêm chủng tắt → không có mục "Tiêm chủng"', (await main().getByRole('button', { name: 'Tiêm chủng' }).count()) === 0);
    await page.unroute(MODULES);

    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [2560, 1080],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await openPane();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      check(`cỡ ${w}×${h}: không tràn ngang`, !overflow);
      await page.screenshot({ path: path.join(OUT, `cau-hinh-${w}.png`) });
    }
    check('không có lỗi JavaScript', jsErrors.length === 0, jsErrors.join(' | '));
  } finally {
    await api('PATCH', '/clinic-settings', token, original).catch((e) => console.log('KHÔNG trả lại được cấu hình: ' + e.message));
    const back = await api('GET', '/clinic-settings', token);
    check('trả cấu hình về như cũ', back.vaccinePackHoldDays === original.vaccinePackHoldDays && back.vaccineDoseSoonDays === original.vaccineDoseSoonDays && back.vaccineStockHoldDays === original.vaccineStockHoldDays, JSON.stringify(back).slice(0, 0));
    await browser.close();
    console.log(`\n${total - failed}/${total} ĐẠT${failed ? `, ${failed} LỖI` : ''}`);
    process.exit(failed ? 1 : 0);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
