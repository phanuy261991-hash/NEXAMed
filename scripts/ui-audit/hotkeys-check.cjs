/* global window, document */
// KIỂM PHÍM TẮT 6 màn dùng cả ngày (docs/DECISIONS.md #346) trên Chrome qua IP LAN HTTP, CÔNG TY THỬ (bản ghi KIEM346P*).
//  bác sĩ: Hàng đợi khám F9 → Khám bệnh F8, F9 (hỏi lại), Ctrl+P in đơn;
//  quầy: Tiếp nhận F3/F9, Bệnh nhân trong ngày F3, Thu ngân và Phát thuốc F3 ↑ ↓ Enter F9; phím không lọt qua hộp thoại đang mở.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP>:5174 [SHOT_DIR=<thư mục tạm>] node scripts/ui-audit/hotkeys-check.cjs
const crypto = require('crypto');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5174';
const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';
const SHOT_DIR = process.env.SHOT_DIR;
const stamp = String(Date.now()).slice(-6);
const DOC = { username: `kiem346p.bs.${stamp}`, password: 'Kiem@346Doc!' };
let failed = 0;
let total = 0;
function check(label, ok, extra = '') {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${!ok && extra !== '' ? `  → ${extra}` : ''}`);
}

async function call(method, url, token, json) {
  const res = await fetch(`${WEB}/api/v1${url}`, {
    method,
    headers: {
      ...(json ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(method !== 'GET' ? { 'idempotency-key': crypto.randomUUID() } : {}),
    },
    body: json ? JSON.stringify(json) : undefined,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body?.data;
}
const login = async (u) => (await call('POST', '/auth/login', null, { tenantId: TENANT, ...u })).accessToken;
const ADMIN = { username: 'dev.admin', password: 'Dev@12345' };

(async () => {
  const admin = await login(ADMIN);
  const api = (method, url, json) => call(method, url, admin, json);
  const settings = await api('GET', '/clinic-settings');
  const wanted = { deferredPaymentEnabled: true, requirePreviousShiftClosed: false };
  const restore = Object.fromEntries(Object.keys(wanted).map((k) => [k, settings[k]]));
  await api('PATCH', '/clinic-settings', wanted);
  const doctor = await api('POST', '/users', {
    ...DOC,
    fullName: `KIEM346P Bác sĩ ${stamp}`,
    displayName: `BS. KIEM346P ${stamp}`,
    roleIds: [(await api('GET', '/roles')).items.find((r) => r.name === 'doctor').id],
  });
  const doc = await login(DOC);
  const asDoc = (method, url, json) => call(method, url, doc, json);

  // Công ty thử không có sẵn loại khám kèm đơn giá: tạo một loại cho ca tiếp nhận, ngưng dùng khi xong.
  const examType = await api('POST', '/reference-catalog', { category: 'EXAM_TYPE', name: `KIEM346P Khám ${stamp}`, examTypePrices: [{ priceTypeCode: 'THUONG', unitCode: 'LUOT', amount: 150000, effectiveFrom: '2020-01-01' }] });

  const newVisit = async (label) => {
    const name = `KIEM346P ${label} ${stamp}`;
    const patient = await api('POST', '/patients', {
      fullName: name,
      dob: '1985-01-01',
      gender: 'female',
      phone: `09${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
      nationalId: `079${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`,
      address: { street: '12 Nguyễn Huệ' },
    });
    const enc = await api('POST', '/reception/direct', {
      patientId: patient.id,
      doctorId: doctor.id,
      services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150000, quantity: 1 }],
      receptionTypeCode: 'RT_NEW',
      examFormCode: 'EF_NORMAL',
      allowsDeferredPayment: true,
      checkedInAt: new Date().toISOString(),
    });
    return { id: enc.id, name, code: patient.patientCode };
  };
  const statusOf = async (id) => (await asDoc('GET', `/encounters/${id}/consultation`)).encounter.status;

  // Đơn thuốc đã ký, còn chờ phát.
  const warehouse = (await api('GET', '/warehouses')).items[0];
  const first = async (category) => (await api('GET', `/reference-catalog/${category}?limit=5`)).items[0]?.code;
  const [drugGroupCode, routeCode, activeIngredientCode] = await Promise.all(['DRUG_GROUP', 'DRUG_ROUTE', 'ACTIVE_INGREDIENT'].map(first));
  const drug = await api('POST', '/drugs', {
    code: `KIEM346P-${stamp}`, name: `KIEM346P Paracetamol ${stamp}`, itemType: 'MEDICINE', baseUnitCode: 'VIEN', concentration: '500mg', manufacturerCode: 'TEST_MANUFACTURER', defaultSellPrice: 3000,
    registrationNumber: 'VD-KIEM346', dosageForm: 'Viên nén', countryOfOrigin: 'Việt Nam', drugGroupCode, routeCode,
    ingredients: [{ activeIngredientCode, strengthValue: 500000, strengthUnitCode: 'MG' }], units: [], isBatchManaged: true, isPrescriptionOnly: true,
  });
  const receipt = await api('POST', '/inventory/receipts', { warehouseId: warehouse.id, receiptType: 'OPENING_BALANCE', lines: [{ drugId: drug.id, unitCode: 'VIEN', quantity: 100, unitCost: 1000, batchNo: `K346P${stamp}`, expiryDate: '2099-01-01' }] });
  await api('POST', `/inventory/receipts/${receipt.id}/approve`, { version: receipt.version });
  const rxVisit = await newVisit('Đơn thuốc');
  await asDoc('POST', `/encounters/${rxVisit.id}/start`, { version: 1 });
  await asDoc('PUT', `/encounters/${rxVisit.id}/diagnoses`, { diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
  const rx = await asDoc('PUT', `/encounters/${rxVisit.id}/prescription-items`, { items: [{ drugId: drug.id, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, durationDays: 5 }] });
  await asDoc('POST', `/encounters/${rxVisit.id}/prescription/sign`, { version: rx.version });
  const q1 = await newVisit('Chờ một');
  const q2 = await newVisit('Chờ hai');

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const crashes = [];
  const openCase = async (name, user, run) => {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await ctx.addInitScript(() => {
      window.__prints = 0;
      window.print = () => window.__prints++;
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', (e) => crashes.push(e.message.split('\n')[0]));
    await page.route(/\/config\.json/, (r) => r.fulfill({ json: { apiBaseUrl: '', tenantId: TENANT } }));
    const shot = (n) => SHOT_DIR && page.screenshot({ path: path.join(SHOT_DIR, `hk-${n}.png`) });
    const go = async (url, ready) => {
      await page.goto(`${WEB}${url}`);
      await ready.waitFor({ timeout: 20000 });
      await page.waitForLoadState('networkidle').catch(() => {});
    };
    const press = (key) => page.keyboard.press(key);
    const shown = (loc, timeout = 6000) => loc.first().waitFor({ timeout }).then(() => true, () => false);
    try {
      await page.goto(`${WEB}/login`);
      await page.locator('#username').waitFor({ timeout: 30000 });
      await page.fill('#username', user.username);
      await page.fill('#password', user.password);
      await page.press('#password', 'Enter');
      await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
      await run({ page, go, press, shown, shot });
    } catch (err) {
      check(`${name}: kịch bản chạy hết`, false, String(err.stack || err).split('\n').filter((l, i) => i < 3 || /hotkeys-check/.test(l)).slice(0, 5).join(' '));
      await shot(`loi-${name}`);
    } finally {
      await ctx.close();
    }
  };

  const doctorCase = async ({ page, go, press, shown, shot }) => {
    const start = page.getByRole('button', { name: /^(Bắt đầu khám|Gọi khám)/ });
    await go('/reception/doctor-queue', start.first());
    // Công ty thử có nhiều phòng: phải chọn phòng trước.
    const room = page.getByRole('button', { name: 'Xác nhận', exact: true });
    if (await room.isVisible()) {
      await press('F9');
      await page.waitForTimeout(500);
      check('Hàng đợi: đang mở hộp chọn phòng thì F9 không gọi khám', page.url().endsWith('/doctor-queue'));
      await page.locator('.fixed.inset-0 button:has-text("Tầng"), .fixed.inset-0 [role=radio]').first().click();
      await room.click();
      await room.waitFor({ state: 'hidden' });
    }
    const keyed = page.locator('article', { has: page.locator('kbd') });
    check('Hàng đợi: chỉ thẻ đầu có nhãn F9', (await keyed.count()) === 1 && (await page.locator('article').first().locator('kbd').count()) === 1);
    const firstName = (await keyed.first().innerText()).includes(q1.name) ? q1 : q2;
    await shot('hang-doi');
    await press('F9');
    await page.waitForURL(/\/encounters\//);
    check('Hàng đợi: F9 mở đúng người đầu hàng', page.url().includes(firstName.id), page.url());

    const reason = page.getByLabel(/^Lý do khám/).first();
    await reason.waitFor();
    await page.waitForLoadState('networkidle').catch(() => {});
    await reason.fill('KIEM346P đau đầu');
    await page.getByLabel(/^Chẩn đoán/).first().fill('KIEM346P theo dõi');
    await press('F9');
    check('Khám: F9 khi chưa có chẩn đoán chính → báo thiếu, không hỏi', await shown(page.getByText('Phải có ít nhất một chẩn đoán chính')) && (await page.getByRole('dialog', { name: 'Hoàn tất khám' }).count()) === 0);
    await asDoc('PUT', `/encounters/${firstName.id}/diagnoses`, { diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
    await page.reload();
    await reason.waitFor();
    await page.waitForLoadState('networkidle').catch(() => {});
    await reason.fill('KIEM346P đau đầu hai ngày');
    const saved = page.waitForResponse((r) => /clinical-note/.test(r.url()) && r.request().method() === 'PUT', { timeout: 8000 }).then((r) => r.ok(), () => false);
    await press('F8');
    check('Khám: F8 lưu khi con trỏ còn trong ô, giữ nguyên con trỏ', (await saved) && (await shown(page.getByText('Đã lưu', { exact: true }))) && (await reason.evaluate((e) => e === document.activeElement)));
    await shot('kham');
    const confirm = page.getByRole('dialog', { name: 'Hoàn tất khám' });
    await press('F9');
    check('Khám: F9 hỏi lại, có tên bệnh nhân', (await shown(confirm)) && (await confirm.innerText()).includes(firstName.name));
    await shot('kham-hoi-lai');
    await press('F9');
    await press('Escape');
    await confirm.waitFor({ state: 'hidden' });
    check('Khám: Esc đóng hộp, lượt khám vẫn đang khám', (await statusOf(firstName.id)) === 'IN_CONSULTATION');
    await press('F9');
    await confirm.waitFor();
    await press('Enter');
    check('Khám: F9 rồi Enter → hoàn tất', (await shown(page.getByText('Hoàn tất khám thành công'), 12000)) && (await statusOf(firstName.id)) === 'COMPLETED');

    const rxTab = page.getByText('Kê đơn thuốc', { exact: true }).first();
    await go(`/encounters/${rxVisit.id}`, rxTab);
    await rxTab.click();
    const print = page.getByRole('button', { name: /^In đơn/ });
    await print.waitFor();
    await shot('in-don');
    await press('Control+p');
    const paper = page.getByRole('dialog');
    if (await shown(paper, 1500)) await paper.locator('button').last().click();
    check('Kê đơn: Ctrl+P in đơn', await page.waitForFunction(() => window.__prints > 0, null, { timeout: 10000 }).then(() => true, () => false));
  };

  const listCase = async ({ page, go, press, shown, shot }) => {
    const current = page.locator('[aria-current="true"]').filter({ hasText: /KIEM|BN|LK|PT/ });
    const search = page.getByPlaceholder('Tìm theo tên, mã bệnh nhân, mã phiếu thu...');
    await go('/billing', page.getByRole('table', { name: 'Danh sách thu ngân' }));
    await press('Enter');
    check('Thu ngân: Enter khi chưa chọn dòng không mở gì', page.url().endsWith('/billing'));
    await page.getByRole('button', { name: /^Tạo phiếu thu\/chi/ }).click();
    await page.waitForTimeout(400);
    await press('F3');
    check('Thu ngân: đang mở hộp thoại thì F3 không nhảy ra ô tìm', !(await search.evaluate((e) => e === document.activeElement)));
    await page.locator('.fixed.inset-0').getByRole('button', { name: /^Hu[ỷý]|^Đóng/ }).first().click();
    await press('ArrowDown');
    await press('ArrowDown');
    check('Thu ngân: ↓ ↓ chọn đúng một dòng, dòng thứ hai', (await current.count()) === 1 && (await page.locator('tbody tr').nth(1).getAttribute('aria-current')) === 'true');
    await shot('thu-ngan');
    for (let i = 0; i < 14; i++) await press('ArrowDown');
    const inView = await current.evaluate((r) => {
      const box = r.closest('.overflow-auto').getBoundingClientRect();
      const row = r.getBoundingClientRect();
      return row.top >= box.top && row.bottom <= box.bottom + 1;
    });
    check('Thu ngân: đi xuống tiếp thì bảng cuộn theo', inView);
    await press('F3');
    await page.keyboard.type(rxVisit.name);
    await page.waitForFunction((n) => { const r = [...document.querySelectorAll('tbody tr')]; return r.length > 0 && r.every((x) => x.textContent.includes(n)); }, rxVisit.name);
    await press('ArrowDown');
    await press('Enter');
    await page.waitForURL(/\/billing\/[0-9a-f-]{36}/);
    check('Thu ngân: F3 tìm tên, ↓ Enter mở đúng phiếu', page.url().includes(rxVisit.id), page.url());

    await go('/inventory/dispense', page.getByRole('table', { name: 'Hàng đợi phát thuốc' }));
    await shot('phat-thuoc');
    await press('F3');
    await page.keyboard.type(rxVisit.name);
    await page.waitForFunction((n) => { const r = [...document.querySelectorAll('[role=row][data-index]')]; return r.length === 1 && r[0].textContent.includes(n); }, rxVisit.name);
    await press('ArrowDown');
    await press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Phát thuốc' });
    check('Phát thuốc: F3 tìm, ↓ Enter mở đúng đơn', (await shown(dialog.getByText(rxVisit.name))));
    await dialog.getByRole('button', { name: /^Xác nhận phát thuốc/ }).and(page.locator(':enabled')).waitFor();
    await shot('phat-thuoc-hop');
    const issues = [];
    page.on('request', (r) => r.method() === 'POST' && /inventory\/issues$/.test(r.url()) && issues.push(1));
    await press('F9');
    await press('F9');
    check('Phát thuốc: F9 phát xong, bấm hai lần chỉ một phiếu', (await shown(page.getByText('Đã phát thuốc thành công'), 12000)) && issues.length === 1, `${issues.length} lần gửi`);
    await press('Enter');
    await dialog.waitFor({ state: 'hidden' });
    check('Phát thuốc: Enter quay lại hàng đợi', true);
    await page.getByText('Đã phát hôm nay', { exact: true }).click();
    await press('F3');
    check('Phát thuốc: F3 vào ô tìm ở tab Đã phát hôm nay', await page.getByPlaceholder('Tìm theo số phiếu, tên, mã bệnh nhân...').evaluate((e) => e === document.activeElement));

    await go('/reception', page.getByRole('table', { name: 'Bệnh nhân trong ngày' }));
    await shot('trong-ngay');
    await press('F3');
    await page.keyboard.type(q2.name);
    check('Bệnh nhân trong ngày: F3 mở ô tìm và gõ được ngay', (await page.getByPlaceholder('Tìm tên, mã LK, SĐT...').inputValue()) === q2.name);
  };

  const intakeCase = async ({ page, go, press, shown, shot }) => {
    await go('/reception/new', page.locator('#fullName'));
    await shot('tiep-nhan');
    await press('F9');
    await press('F3');
    await page.getByRole('dialog').waitFor();
    await page.keyboard.type(q2.name);
    const pick = page.getByRole('dialog').getByRole('button', { name: 'Chọn', exact: true });
    await pick.first().waitFor();
    check('Tiếp nhận: F3 mở hộp tìm, gõ được ngay vào ô Họ tên', (await page.locator('#search-fullname').inputValue()) === q2.name);
    await pick.first().click();
    check('Tiếp nhận: chọn xong hiện hồ sơ cũ, nhãn F3 nhường chỗ cho mã', (await shown(page.getByText('Đã khớp hồ sơ cũ'))) && (await page.locator('#patientCode').inputValue()) === q2.code && (await page.locator('#patientCode + span kbd').count()) === 0);
    for (const [id, name] of [['intake-reception-type'], ['intake-exam-form'], ['intake-exam-type', examType.name]]) {
      await page.click(`#${id}`);
      await page.locator('[role="option"]').filter({ hasText: name ?? '' }).first().click();
    }
    await page.click('#intake-service-add');
    const save = page.getByRole('button', { name: /^Lưu tiếp nhận/ });
    await page.locator('button', { hasText: doctor.displayName ?? `BS. KIEM346P ${stamp}` }).first().click();
    const anyway = page.getByRole('dialog').getByRole('button', { name: 'Vẫn chọn' });
    if (await shown(anyway, 1500)) await anyway.click();
    await save.and(page.locator(':enabled')).waitFor();
    await save.scrollIntoViewIfNeeded();
    await shot('tiep-nhan-cuoi');
    const sent = [];
    page.on('request', (r) => r.method() === 'POST' && /reception\/direct$/.test(r.url()) && sent.push(1));
    await press('F9');
    await save.click({ force: true, timeout: 1000 }).catch(() => {}); // bấm chuột chen ngang
    await press('F9');
    check('Tiếp nhận: F9 lưu, bấm dồn vẫn chỉ một lượt', (await shown(page.getByText('Tiếp nhận thành công'), 12000)) && sent.length === 1, `${sent.length} lần gửi`);
    await press('Enter');
    check('Tiếp nhận: Enter → phiếu trống cho người kế tiếp', (await page.locator('#fullName').inputValue()) === '');
  };

  try {
    await Promise.all([openCase('bác sĩ', DOC, doctorCase), openCase('danh sách', ADMIN, listCase)]);
    await openCase('tiếp nhận', ADMIN, intakeCase);
    check('không có lỗi JavaScript trên trang', crashes.length === 0, crashes.join(' | '));
  } finally {
    await browser.close();
    await api('PATCH', '/clinic-settings', restore);
    // Khoá bác sĩ thử, ẩn thuốc và loại khám thử.
    const retire = async (url, version) => api('PATCH', url, { isActive: false, version }).catch((e) => console.log('GHI CHÚ  chưa ẩn được:', e.message.slice(0, 160)));
    await retire(`/users/${doctor.id}`, (await api('GET', `/users/${doctor.id}`)).version);
    await retire(`/drugs/${drug.id}`, (await api('GET', `/drugs/${drug.id}`)).version);
    await retire(`/reference-catalog/${examType.id}`, examType.version);
  }
  console.log(`\n${total - failed}/${total} đạt`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
