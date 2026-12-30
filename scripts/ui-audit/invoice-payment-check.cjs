/* global window, document */
// KIỂM CA THẬT màn thanh toán chi tiết hoá đơn (docs/DECISIONS.md #346) trên Chrome qua IP LAN HTTP, CÔNG TY THỬ (bản ghi KIEM346*), đối chiếu tiền qua API.
// 4 lượt khám, mỗi lượt 2 phiếu chờ thu (khám 150.000 + cận lâm sàng 250.000):
//  1. tiền mặt thu gộp: chọn/bỏ phiếu, chiết khấu, mệnh giá, Lưu tạm, lỗi 500 giữ dữ liệu, bản in gộp, phiếu đã đóng, đánh dấu chưa thu;
//  2. ví thiếu: nạp thêm rồi thu;  3. thu từng phần bằng chuyển khoản, "Thu tiếp", ví + tiền mặt;  4. xung đột phiên bản, bỏ dịch vụ, huỷ lượt khám, hoàn tiền.
//  5. chốt ca rồi thu: hộp "Mở ca" hiện, mở xong tự thu tiếp; hoàn tiền thuốc một phần có nhập lại kho.
// Quét 10 cỡ màn. Cuối cùng trả công tắc cũ, khoá bác sĩ thử, ẩn dịch vụ thử.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP>:5174 [SHOT_DIR=<thư mục tạm>] node scripts/ui-audit/invoice-payment-check.cjs
const crypto = require('crypto');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { sweepScreens } = require('./lib-screen-sweep.cjs');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5174';
const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';
const SHOT_DIR = process.env.SHOT_DIR;
const RAW = /TypeError|undefined|NaN|CONCURRENT|INTERNAL|Internal Server|\b500\b|\b409\b/;
const stamp = String(Date.now()).slice(-6);
const DOC = `kiem346.bs.${stamp}`;
const PASS = 'Kiem@346Doc!';
let failed = 0;
let total = 0;
function check(label, ok, extra = '') {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${extra !== '' ? `  → ${extra}` : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ').trim();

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
const login = async (username, password) => (await call('POST', '/auth/login', null, { tenantId: TENANT, username, password })).accessToken;

(async () => {
  const admin = await login('dev.admin', 'Dev@12345');
  const api = (method, url, json) => call(method, url, admin, json);
  const settings = await api('GET', '/clinic-settings');
  const wanted = { deferredPaymentEnabled: true, requirePreviousShiftClosed: false, walletMixedPaymentEnabled: true };
  const restore = Object.fromEntries(Object.keys(wanted).map((k) => [k, settings[k]]));
  await api('PATCH', '/clinic-settings', wanted);
  const roles = (await api('GET', '/roles')).items;
  const doctor = await api('POST', '/users', {
    username: DOC,
    password: PASS,
    fullName: `KIEM346 Bác sĩ ${stamp}`,
    displayName: `BS. KIEM346 ${stamp}`,
    roleIds: [roles.find((r) => r.name === 'doctor').id],
  });
  const doc = await login(DOC, PASS);
  const svc = await api('POST', '/technical-services', {
    name: `KIEM346 Siêu âm ổ bụng ${stamp}`,
    serviceKind: 'IMAGING',
    isPerformedInHouse: true,
    prices: [{ priceTypeCode: 'THUONG', unitCode: 'LUOT', amount: 250000, effectiveFrom: '2020-01-01' }],
  });

  const invoicesOf = async (encounterId) => {
    const first = await api('GET', `/billing/invoices/${encounterId}`);
    const others = await Promise.all(first.otherInvoices.map((o) => api('GET', `/billing/invoices/${encounterId}?invoiceId=${o.invoiceId}`)));
    return Object.fromEntries([first, ...others].map((i) => [i.invoiceType, i]));
  };
  // Phiếu khám đã thu thì chỉ định sinh phiếu riêng; đánh dấu lại phiếu khám "chưa thu" là có 2 phiếu cùng chờ thu.
  const newVisit = async (label, walletAmount = 0) => {
    const patient = await api('POST', '/patients', {
      fullName: `KIEM346 ${label} ${stamp}`,
      dob: '1985-01-01',
      gender: 'female',
      phone: `09${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`,
      nationalId: `079${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`,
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
    const paid = await api('POST', `/billing/invoices/${enc.id}/pay`, { method: 'CASH', version: 1 });
    await call('POST', `/encounters/${enc.id}/start`, doc, { version: 1 });
    await call('PUT', `/encounters/${enc.id}/clinical-orders`, doc, { items: [{ performance: 'IN_HOUSE', technicalServiceId: svc.id, quantity: 1 }] });
    await api('POST', `/billing/invoices/${enc.id}/revert-payment`, { reason: 'KIEM346 dựng 2 phiếu chờ thu', version: paid.version });
    if (walletAmount) await api('POST', '/wallet/topup', { patientId: patient.id, amount: walletAmount, paymentMethodCode: 'CASH' });
    return { id: enc.id, patientId: patient.id, name: `KIEM346 ${label} ${stamp}`, inv: await invoicesOf(enc.id) };
  };
  const drugVisit = async () => {
    const patient = await api('POST', '/patients', { fullName: `KIEM346 Mua thuốc ${stamp}`, dob: '1985-01-01', address: { street: '12 Nguyễn Huệ' }, gender: 'female', phone: `09${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`, nationalId: `079${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}` });
    const warehouse = (await api('GET', '/warehouses')).items.find((w) => w.isDefault);
    const drug = await api('POST', '/drugs', { code: `KIEM346-${stamp}`, name: `KIEM346 Paracetamol ${stamp}`, itemType: 'MEDICINE', baseUnitCode: 'VIEN', concentration: '500mg', manufacturerCode: 'TEST_MANUFACTURER', defaultSellPrice: 3000, registrationNumber: 'VD-KIEM346', dosageForm: 'Viên nén', countryOfOrigin: 'Việt Nam', ...(await drugCodes()), units: [], isBatchManaged: true, isPrescriptionOnly: true });
    drugId = drug.id;
    const receipt = await api('POST', '/inventory/receipts', { warehouseId: warehouse.id, receiptType: 'OPENING_BALANCE', lines: [{ drugId, unitCode: 'VIEN', quantity: 100, unitCost: 1000, batchNo: `K346${stamp}`, expiryDate: '2099-01-01' }] });
    await api('POST', `/inventory/receipts/${receipt.id}/approve`, { version: receipt.version });
    const { batchId } = (await api('GET', `/inventory/drugs/${drugId}/balances?warehouseId=${warehouse.id}`)).items[0];
    const enc = await api('POST', '/reception/direct', { patientId: patient.id, doctorId: doctor.id, services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150000, quantity: 1 }], receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL', allowsDeferredPayment: true, checkedInAt: new Date().toISOString() });
    await call('POST', `/encounters/${enc.id}/start`, doc, { version: 1 });
    await call('PUT', `/encounters/${enc.id}/diagnoses`, doc, { diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
    const rx = await call('PUT', `/encounters/${enc.id}/prescription-items`, doc, { items: [{ drugId, doseMorning: 20, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, durationDays: 1, usageTiming: 'AFTER_MEAL' }] });
    const signed = await call('POST', `/encounters/${enc.id}/prescription/sign`, doc, { version: rx.version });
    await api('POST', '/inventory/issues', { prescriptionId: signed.id, warehouseId: warehouse.id, lines: [{ prescriptionItemId: signed.items[0].id, drugId, batchId, quantity: 20 }] });
    return { id: enc.id, warehouseId: warehouse.id, drugId };
  };
  /** Mã nhóm, đường dùng, hoạt chất đầu tiên trong danh mục của công ty thử. */
  const drugCodes = async () => {
    const first = async (category) => (await api('GET', `/reference-catalog/${category}?limit=5`)).items[0]?.code;
    const [drugGroupCode, routeCode, activeIngredientCode] = await Promise.all(['DRUG_GROUP', 'DRUG_ROUTE', 'ACTIVE_INGREDIENT'].map(first));
    return { drugGroupCode, routeCode, ingredients: [{ activeIngredientCode, strengthValue: 500000, strengthUnitCode: 'MG' }] };
  };
  let drugId = null;
  // Nạp ví bằng chuyển khoản cần quỹ ngân hàng mặc định.
  if (!(await api('GET', '/cash-accounts')).items.some((a) => a.type === 'BANK' && a.isDefault && a.isActive)) {
    await api('POST', '/cash-accounts', { name: `KIEM346 Quỹ ngân hàng ${stamp}`, type: 'BANK', bankName: 'KIEM346', bankAccountNo: `0${stamp}`, openingBalanceAt: new Date().toISOString(), isDefault: true });
  }
  const v1 = await newVisit('Tiền mặt gộp');
  const v2 = await newVisit('Ví thiếu', 100000);
  const v3 = await newVisit('Thu từng phần', 100000);
  const v4 = await newVisit('Bỏ dịch vụ');
  const v6 = await newVisit('Chưa có ví');
  const v7 = await newVisit('Phím tắt');
  check(
    'dữ liệu thử: mỗi lượt có 2 phiếu chờ thu 150.000 + 250.000',
    [v1, v2, v3, v4, v6, v7].every((v) => v.inv.SERVICE?.dueAmount === 150000 && v.inv.PARACLINICAL?.dueAmount === 250000 && v.inv.SERVICE.status === 'UNPAID'),
  );

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const crashes = [];
  /** Mỗi ca một trang riêng (đăng nhập riêng) để ca 2–4 chạy song song. */
  const openCase = async (name, run) => {
    if (process.env.CASE && process.env.CASE !== name) return; // CASE="ca 4": chạy lại một ca
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await ctx.addInitScript(() => {
      window.__prints = [];
      window.print = () => window.__prints.push([...document.querySelectorAll('.print-area')].map((e) => e.textContent));
    });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => crashes.push(e.message.split('\n')[0]));
    await page.route(/\/config\.json/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
    const shot = (name) => SHOT_DIR && page.screenshot({ path: path.join(SHOT_DIR, `tt-${name}.png`) });
    const cash = page.locator('#invoice-cash-received');
    const cashIs = (value) =>
      page
        .waitForFunction((v) => document.querySelector('#invoice-cash-received')?.value === v, value, { timeout: 5000 })
        .then(
          () => true,
          () => false,
        );
    const main = page.locator('main');
    const panel = page.getByRole('region', { name: 'Thanh toán' });
    const text = async (loc) => flat(await loc.innerText());
    const waitText = (loc, re) => loc.filter({ hasText: re }).first().waitFor({ timeout: 15000 });
    const btn = (name, scope = page) => scope.getByRole('button', { name });
    const open = async (visit, query = '') => {
      await page.goto(`${WEB}/billing/${visit.id}${query}`);
      await panel.waitFor({ timeout: 20000 });
      await page.waitForLoadState('networkidle');
    };
    const sweep = async (name) => {
      const problems = await sweepScreens(page, { shotDir: SHOT_DIR, name });
      check(`10 cỡ màn: ${name}`, problems.length === 0, problems.slice(0, 6).join(' | '));
      // Bảng tự cuộn ngang bên trong thì bộ quét không thấy: cột tiền không được bị khuất.
      const hidden = [];
      for (const width of [768, 1024, 1279, 1280, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForTimeout(150);
        const over = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('main .overflow-x-auto')].map((e) => e.scrollWidth - e.clientWidth)));
        if (over > 1) hidden.push(`${width}: khuất ${over}px`);
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      check(`cột tiền không bị khuất: ${name}`, hidden.length === 0, hidden.join(' | '));
    };
    /** Bấm thu; chưa có ca thì mở ca trong hộp thoại rồi thao tác phải tự chạy tiếp. */
    const passShift = async () => {
      const shift = page.getByRole('dialog', { name: /Mở ca/ });
      if (
        await shift.waitFor({ timeout: 1500 }).then(
          () => true,
          () => false,
        )
      ) {
        const reason = shift.locator('textarea');
        if (await reason.count()) await reason.fill('KIEM346');
        await shift.locator('button[type=submit]').click();
        check('chưa có ca → mở ca xong tự chạy tiếp thao tác đang dở', true);
      }
    };

    try {
      await page.goto(`${WEB}/login`);
      await page.locator('#username').waitFor({ timeout: 30000 });
      await page.fill('#username', 'dev.admin');
      await page.fill('#password', 'Dev@12345');
      await page.press('#password', 'Enter');
      await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
      await run({ page, cash, cashIs, main, panel, text, waitText, btn, open, sweep, passShift, shot });
    } catch (err) {
      check(
        `${name}: kịch bản chạy hết`,
        false,
        String(err.stack || err)
          .split('\n')
          .filter((l, i) => i < 3 || /invoice-payment-check/.test(l))
          .slice(0, 3)
          .join(' '),
      );
      await shot(`loi-${name}`);
    } finally {
      await ctx.close();
    }
  };

  const cashCase = async ({ page, cash, cashIs, main, panel, text, waitText, btn, open, sweep, passShift, shot }) => {
    check('ngữ cảnh KHÔNG bảo mật (HTTP qua IP LAN)', (await page.evaluate(() => window.isSecureContext)) === false, WEB);
    await open(v1);
    const S = v1.inv.SERVICE;
    const P = v1.inv.PARACLINICAL;
    let t = await text(main);
    check(
      '1: một bảng 2 phiếu, chọn sẵn cả hai, Cần thu 400.000',
      t.includes(S.invoiceNo) && t.includes(P.invoiceNo) && t.includes('Tạm tính 2 phiếu') && t.includes('Cộng 2 phiếu đang chọn') && /Cần thu 400\.000 đ/.test(t),
      t.slice(0, 500),
    );
    check('1: đầu trang có tên, mã BN, lượt khám, khoa, giờ tiếp nhận', t.includes(v1.name) && t.includes(S.patientCode) && t.includes(S.encounterNo) && t.includes('Tiếp nhận'));
    await sweep('cho-thu');
    const tickP = page.getByRole('checkbox', { name: new RegExp(P.invoiceNo) });
    await tickP.click();
    check('1: bỏ chọn một phiếu → Cần thu 150.000', /Cần thu 150\.000 đ/.test(await text(panel)));
    await tickP.click();

    await btn('Chiết khấu', main).first().click();
    await page.locator(`#discount-${S.id}`).fill('10');
    await btn('Áp dụng').click();
    check('1: chiết khấu thiếu lý do → báo tại chỗ', (await text(main)).includes('Nhập lý do chiết khấu.'));
    await page.getByLabel('Lý do chiết khấu').fill('KIEM346 khách quen');
    await shot('chiet-khau');
    await page.getByLabel('Lý do chiết khấu').press('Enter');
    await waitText(main, /Đã giảm 15\.000 đ/);
    check('1: Enter áp dụng → Đã giảm 15.000, Cần thu 385.000', /Chiết khấu -15\.000 đ Cần thu 385\.000 đ/.test(await text(panel)), (await text(panel)).slice(0, 160));

    await btn('Cộng 200.000 đồng').click();
    check('1: đưa 200.000 → Còn thiếu 185.000, nút thu khoá', /Còn thiếu 185\.000 đ/.test(await text(panel)) && (await btn(/^Thu 385\.000 đ và in/).isDisabled()));
    await btn('Cộng 200.000 đồng').click();
    check('1: bấm mệnh giá cộng dồn 400.000 → Trả lại 15.000', (await cashIs('400.000')) && /Trả lại 15\.000 đ/.test(await text(panel)));
    await shot('tien-mat');
    await btn('Vừa đủ').click();
    check('1: "Vừa đủ" = 385.000', await cashIs('385.000'));
    await btn('Xoá').click();
    check('1: "Xoá" làm trống ô', await cashIs(''));
    await cash.fill('500000');
    await btn('Lưu tạm').click();
    await btn('Đã lưu tạm').waitFor({ timeout: 10000 });
    await open(v1);
    check('1: Lưu tạm → tải lại trang còn 500.000 và 2 phiếu', (await cashIs('500.000')) && (await text(panel)).includes('Tạm tính 2 phiếu'));

    await page.route(/pay-batch/, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL","message":"Internal Server Error"}}' }), { times: 1 });
    await btn(/^Thu 385\.000 đ và in/).click();
    await passShift();
    await panel.getByRole('alert').waitFor({ timeout: 15000 });
    const alert = await text(panel.getByRole('alert'));
    check('1: máy chủ lỗi 500 → báo tiếng Việt, giữ tiền khách đưa', !RAW.test(alert) && (await cashIs('500.000')), alert);
    await shot('loi-500');
    // Hộp "Hệ thống đang gặp sự cố" chung của app hiện với mọi lỗi 5xx.
    const failure = page.getByRole('dialog', { name: /gặp sự cố/ });
    if (
      await failure.waitFor({ timeout: 3000 }).then(
        () => true,
        () => false,
      )
    )
      await failure.locator('button').last().click();
    await cash.press('Enter');
    await panel.getByRole('status').waitFor({ timeout: 20000 });
    t = await text(panel);
    check('1: Enter thu gộp → Đã thu 385.000, Trả lại khách 115.000', /Đã thu 385\.000 đ/.test(t) && /Trả lại khách 115\.000 đ/.test(t), t);
    await page.waitForFunction(() => window.__prints.length > 0);
    const printed = await page.evaluate(() => window.__prints.at(-1));
    check('1: in MỘT chứng từ gộp có cả 2 số phiếu', printed.length === 1 && printed[0].includes(S.invoiceNo) && printed[0].includes(P.invoiceNo), `${printed.length} vùng in`);
    let now = await invoicesOf(v1.id);
    check(
      '1: máy chủ ghi 2 khoản thu riêng, tiền mặt 135.000 + 250.000',
      now.SERVICE.status === 'PAID' &&
        now.PARACLINICAL.status === 'PAID' &&
        JSON.stringify([now.SERVICE.payments, now.PARACLINICAL.payments]) === JSON.stringify([[{ method: 'CASH', amount: 135000 }], [{ method: 'CASH', amount: 250000 }]]),
      JSON.stringify([now.SERVICE.payments, now.PARACLINICAL.payments]),
    );
    await sweep('vua-thu-xong');
    await btn('Về danh sách cần thu').click();
    await page.waitForURL(/\/billing$/);
    check('1: "Về danh sách cần thu" về Thu ngân', true);

    await open(v1, `?invoiceId=${S.id}`);
    t = await text(panel);
    check('1: phiếu đã đóng: Đã thu 135.000, Tiền mặt, Người thu', /Đã thu 135\.000 đ/.test(t) && t.includes('Tiền mặt') && t.includes('Người thu') && t.includes('In lại phiếu thu'), t);
    await sweep('da-thu');
    await btn('Đánh dấu chưa thu').click();
    await page.getByRole('dialog').locator('textarea').fill('KIEM346 bấm nhầm');
    await page.getByRole('dialog').locator('button[type=submit]').click();
    await waitText(panel, /Cần thu\s*135\.000 đ/);
    check('1: đánh dấu chưa thu → quay lại Chờ thu', (await invoicesOf(v1.id)).SERVICE.status === 'UNPAID');
  };

  const topUpCase = async ({ page, panel, text, btn, open, sweep, passShift, shot }) => {
    await open(v2);
    await btn('Ví tạm ứng').click();
    const t = await text(panel);
    check(
      '2: ví 100.000, cần 400.000 → còn thiếu 300.000, gợi ý 300.000 và 1.000.000',
      /Ví còn thiếu 300\.000 đ/.test(t) && t.includes('1.000.000 đ') && t.includes('Trừ hết ví, thu phần còn thiếu'),
      t,
    );
    await sweep('vi-thieu');
    await page.locator('#invoice-custom-topup').fill('200000');
    check('2: nạp ít hơn phần thiếu → khoá nút, nói mức tối thiểu', (await btn(/và thu$/).isDisabled()) && (await text(panel)).includes('Nạp ít nhất 300.000 đ'));
    await btn('300.000 đ', panel).click();
    const by = panel.getByRole('group', { name: 'Nạp bằng' });
    check('2: "Nạp bằng" mặc định tiền mặt, không có Ví tạm ứng', (await btn('Tiền mặt', by).getAttribute('aria-pressed')) === 'true' && !(await text(by)).includes('Ví tạm ứng'), await text(by));
    await btn('Chuyển khoản', by).click();
    await sweep('vi-nap-chuyen-khoan');
    await btn('Nạp 300.000 đ và thu').click();
    await passShift();
    const confirm = page.getByRole('dialog', { name: 'Nạp tiền & thu ngay' });
    await confirm.waitFor({ timeout: 10000 });
    await shot('nap-va-thu');
    check('2: hộp xác nhận nêu phương thức nạp đã chọn', (await text(confirm)).includes('Chuyển khoản') && !(await text(confirm)).includes('iền mặt'), await text(confirm));
    await btn('Nạp và thu', confirm).click();
    await panel.getByRole('status').waitFor({ timeout: 20000 });
    const now = await invoicesOf(v2.id);
    const wallet2 = await api('GET', `/wallet?patientId=${v2.patientId}`).catch(() => null);
    const topUp = (await api('GET', `/wallet/transactions?patientId=${v2.patientId}&limit=20`)).items.find((i) => i.type === 'TOPUP' && i.amount === 300000);
    const voucher = (await api('GET', '/cash-vouchers?limit=20')).items.find((i) => i.voucherNo === topUp?.voucherNo);
    const account = (await api('GET', '/cash-accounts')).items.find((i) => i.id === voucher?.cashAccountId);
    check('2: phiếu thu nạp ví ghi Chuyển khoản, vào quỹ ngân hàng', voucher?.paymentMethodCode === 'BANK_TRANSFER' && voucher.amount === 300000 && account?.type === 'BANK', JSON.stringify([topUp?.voucherNo, voucher?.paymentMethodCode, account?.type]));
    check(
      '2: cả 2 phiếu trừ ví 150.000 + 250.000, ví về 0',
      now.SERVICE.payments[0]?.method === 'WALLET' && now.SERVICE.payments[0]?.amount === 150000 && now.PARACLINICAL.payments[0]?.amount === 250000 && (wallet2 === null || wallet2.balance === 0),
      JSON.stringify([now.SERVICE.payments, now.PARACLINICAL.payments, wallet2?.balance]),
    );
  };

  const noWalletCase = async ({ panel, text, btn, open, sweep, passShift, page }) => {
    await open(v6);
    await btn('Ví tạm ứng', panel).click();
    const t = await text(panel);
    check('6: chưa có ví vẫn chọn được, thiếu đủ 400.000, không mời trừ hết ví', /Ví còn thiếu 400\.000 đ/.test(t) && !t.includes('Trừ hết ví'), t);
    await sweep('chua-co-vi');
    await btn('Nạp 400.000 đ và thu').click();
    await passShift();
    await btn('Nạp và thu', page.getByRole('dialog', { name: 'Nạp tiền & thu ngay' })).click();
    await panel.getByRole('status').waitFor({ timeout: 20000 });
    const wallet = await api('GET', `/wallet?patientId=${v6.patientId}`);
    const now = await invoicesOf(v6.id);
    check('6: tự tạo ví, nạp 400.000 rồi trừ hết, 2 phiếu đã thu', wallet?.status === 'ACTIVE' && wallet.balance === 0 && wallet.totalToppedUp === 400000 && now.SERVICE.status === 'PAID' && now.PARACLINICAL.status === 'PAID', JSON.stringify(wallet));
    // Tất toán rồi mở lượt khác: nút mờ kèm lý do.
    await api('POST', '/wallet/settle', { patientId: v6.patientId, reason: 'KIEM346', version: wallet.version });
    await api('POST', `/billing/invoices/${v6.id}/revert-payment`, { invoiceId: now.SERVICE.id, reason: 'KIEM346', version: now.SERVICE.version });
    await open(v6, `?invoiceId=${now.SERVICE.id}`);
    check('6: ví đã tất toán → nút mờ, nói chỗ mở lại', (await btn('Ví tạm ứng', panel).isDisabled()) && (await text(panel)).includes('đã tất toán'), await text(panel));
  };

  const keyboardCase = async ({ page, cash, cashIs, panel, text, btn, open, sweep, passShift, shot }) => {
    const pays = [];
    page.on('request', (r) => r.method() === 'POST' && /\/pay-batch$/.test(r.url()) && pays.push(r.url()));
    await open(v7);
    const press = (key) => page.keyboard.press(key);
    const picked = async (name) => (await btn(name, panel).getAttribute('aria-pressed')) === 'true';
    const boxes = await Promise.all(['Tiền mặt', 'Chuyển khoản', 'Ví tạm ứng'].map((n) => btn(n, panel).boundingBox()));
    check('7: ba nút phương thức một hàng, cao 48px', boxes.every((b) => Math.round(b.height) === 48 && b.y === boxes[0].y), JSON.stringify(boxes.map((b) => [b.width, b.height, b.y])));
    await press('F3');
    const byF3 = await picked('Chuyển khoản');
    await press('F4');
    const byF4 = await picked('Ví tạm ứng');
    await press('F2');
    check('7: F3, F4, F2 chọn phương thức; F2 đưa con trỏ vào ô tiền', byF3 && byF4 && (await picked('Tiền mặt')) && (await cash.evaluate((e) => e === document.activeElement)));
    await page.keyboard.type('300000');
    await press('F2');
    await page.keyboard.type('500000');
    check('7: F2 lần nữa bôi đen số cũ, gõ đè 500.000', await cashIs('500.000'));
    await press('F7');
    check('7: F7 = vừa đủ 400.000', await cashIs('400.000'));
    await btn('Xoá', panel).click();
    const key200 = btn('Cộng 200.000 đồng', panel);
    const plain = await key200.evaluate((e) => getComputedStyle(e).backgroundColor);
    await key200.click();
    await key200.click();
    await btn('Cộng 50.000 đồng', panel).click();
    await page.mouse.move(5, 5);
    await page.waitForTimeout(250);
    const tinted = await key200.evaluate((e) => getComputedStyle(e).backgroundColor);
    check('7: bấm 2 tờ 200.000 và 1 tờ 50.000 → 450.000, hiện ×2 và ×1, ô đổi màu', (await cashIs('450.000')) && (await text(key200)).includes('×2') && (await text(btn('Cộng 50.000 đồng', panel))).includes('×1') && plain !== tinted, `${plain} → ${tinted}`);
    await sweep('phim-tat');
    await press('F2');
    await page.keyboard.type('500000');
    check('7: tự gõ số thì bỏ số tờ', !(await text(panel)).includes('×'));
    await press('F1');
    const help = page.getByRole('dialog', { name: 'Phím tắt màn thanh toán' });
    await help.waitFor({ timeout: 5000 });
    await shot('bang-phim-tat');
    await press('F3');
    await press('F9');
    await press('Escape');
    await help.waitFor({ state: 'detached', timeout: 5000 });
    check('7: mở bảng phím tắt thì F3, F9 không chạy; Esc đóng', (await picked('Tiền mặt')) && pays.length === 0);
    await press('F8');
    await page.waitForFunction(() => document.body.innerText.includes('Đã lưu tạm'), null, { timeout: 8000 });
    check('7: F8 lưu tạm', (await invoicesOf(v7.id)).SERVICE.pendingCashReceivedAmount === 500000);
    check('7: lưu tạm xong còn nguyên 500.000 và 2 phiếu', (await cashIs('500.000')) && /Tạm tính 2 phiếu/.test(await text(panel)), await cash.inputValue());
    await Promise.all([press('F9'), press('F9')]);
    // Ca 1 đã mở ca thu ngân; chạy riêng ca này thì qua hộp "Mở ca".
    const quick = await panel.getByRole('status').waitFor({ timeout: 4000 }).then(() => true, () => false);
    if (!quick) await passShift();
    await panel.getByRole('status').waitFor({ timeout: 20000 });
    await press('Enter');
    check('7: F9 hai lần liền chỉ thu một lần, trả lại 100.000; Enter bấm liền chưa rời màn', pays.length === 1 && /Trả lại khách 100\.000 đ/.test(await text(panel)) && page.url().includes(v7.id), `${pays.length} lần gọi · ${await text(panel)} · ${page.url()}`);
    await page.waitForTimeout(1200);
    const prints = await page.evaluate(() => window.__prints.length);
    await press('Control+p');
    const paper = page.getByRole('dialog');
    if (await paper.waitFor({ timeout: 1000 }).then(() => true, () => false)) await paper.locator('button').last().click();
    check('7: Ctrl+P in lại', await page.waitForFunction((n) => window.__prints.length === n + 1, prints, { timeout: 5000 }).then(() => true, () => false));
    await page.locator('body').click({ position: { x: 640, y: 700 } });
    await press('Enter');
    await page.waitForURL((u) => u.pathname === '/billing', { timeout: 8000 });
    check('7: Enter về danh sách cần thu', true);
  };

  const partialCase = async ({ page, panel, text, waitText, btn, open, passShift }) => {
    await open(v3);
    await page.getByRole('checkbox', { name: new RegExp(v3.inv.SERVICE.invoiceNo) }).click();
    await btn('Chuyển khoản').click();
    check('3: chuyển khoản có câu nhắc kiểm tiền', (await text(panel)).includes('Kiểm tra tiền đã vào tài khoản'));
    await btn(/^Thu 250\.000 đ và in/).click();
    await passShift();
    await panel.getByRole('status').waitFor({ timeout: 20000 });
    const single = await page.waitForFunction(() => window.__prints.at(-1)).then((h) => h.jsonValue());
    check(
      '3: thu 1 phiếu → in phiếu lẻ, còn "Thu tiếp 1 phiếu"',
      single.length === 1 && single[0].includes(v3.inv.PARACLINICAL.invoiceNo) && !single[0].includes(v3.inv.SERVICE.invoiceNo) && (await btn(/Thu tiếp 1 phiếu/).count()) === 1,
    );
    await btn(/Thu tiếp 1 phiếu/).click();
    await waitText(panel, /Cần thu\s*150\.000 đ/);
    await btn('Ví tạm ứng').click();
    await page.getByLabel('Trừ hết ví, thu phần còn thiếu').click();
    await btn('Tiền mặt', panel).last().click();
    await btn(/^Thu 150\.000 đ và in/).click();
    await panel.getByRole('status').waitFor({ timeout: 20000 });
    const now = await invoicesOf(v3.id);
    check(
      '3: chuyển khoản 250.000; phiếu khám = ví 100.000 + tiền mặt 50.000',
      now.PARACLINICAL.payments[0]?.method === 'BANK_TRANSFER' &&
        now.SERVICE.payments.length === 2 &&
        now.SERVICE.payments.some((p) => p.method === 'WALLET' && p.amount === 100000) &&
        now.SERVICE.payments.some((p) => p.method === 'CASH' && p.amount === 50000),
      JSON.stringify([now.SERVICE.payments, now.PARACLINICAL.payments]),
    );
    await open(v3, `?invoiceId=${v3.inv.SERVICE.id}`);
    check('3: phiếu trả hỗn hợp hiện đủ 2 phương thức', /Ví tạm ứng 100\.000 đ/.test(await text(panel)) && /Tiền mặt 50\.000 đ/.test(await text(panel)), await text(panel));
  };

  const declineCase = async ({ page, main, panel, text, waitText, btn, open, sweep, passShift, shot }) => {
    await open(v4);
    await api('POST', `/billing/invoices/${v4.id}/save-draft`, { invoiceId: v4.inv.SERVICE.id, pendingPaymentMethod: null, pendingCashReceivedAmount: null, version: v4.inv.SERVICE.version });
    await btn(/^Thu 400\.000 đ và in/).click();
    await passShift();
    await panel.getByRole('alert').waitFor({ timeout: 15000 });
    const conflict = await text(panel.getByRole('alert'));
    let now = await invoicesOf(v4.id);
    check('4: người khác vừa sửa phiếu → báo rõ, KHÔNG phiếu nào bị thu', !RAW.test(conflict) && now.SERVICE.status === 'UNPAID' && now.PARACLINICAL.status === 'UNPAID', conflict);
    await page.waitForLoadState('networkidle');

    await btn('Thao tác khác').click();
    const menu = await text(page.getByRole('menu'));
    check('4: menu "Thao tác khác" đủ 3 mục', menu.includes('In gộp 2 phiếu') && menu.includes('Khách không làm dịch vụ') && menu.includes('Hủy lượt khám'), menu);
    await shot('menu');
    await page.getByRole('menuitem', { name: 'Khách không làm dịch vụ' }).click();
    const decline = page.getByRole('dialog', { name: 'Khách không làm dịch vụ' });
    await decline.getByRole('checkbox', { name: /Chọn bỏ KIEM346/ }).check();
    await waitText(decline, /Giảm tiền phải thu\s*250\.000 đ/);
    check(
      '4: bỏ dịch vụ: "Giảm tiền phải thu" 250.000, "Còn phải thu phiếu này" 0, nút "Bỏ 1 dịch vụ"',
      /Còn phải thu phiếu này\s*0 đ/.test(await text(decline)) && (await btn('Bỏ 1 dịch vụ', decline).count()) === 1,
      (await text(decline)).slice(0, 400),
    );
    await decline.locator('#service-decline-reason').click();
    await page.getByRole('option').first().click();
    await sweep('bo-dich-vu');
    await btn('Bỏ 1 dịch vụ', decline).click();
    await decline.waitFor({ state: 'detached', timeout: 15000 });
    await page.waitForLoadState('networkidle');
    const t = await text(main);
    check('4: bỏ xong: còn thu 150.000', /Cần thu 150\.000 đ/.test(t), t.slice(0, 500));
    await btn(/^Thu 150\.000 đ và in/).click();
    await panel.getByRole('status').waitFor({ timeout: 20000 });
    await btn('Thao tác khác').click();
    await page.getByRole('menuitem', { name: 'Hủy lượt khám' }).click();
    await page.getByRole('dialog').locator('textarea').fill('KIEM346 khách bỏ về');
    await page.getByRole('dialog').locator('button[type=submit]').click();
    await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 15000 });
    await open(v4, `?invoiceId=${v4.inv.SERVICE.id}`);
    check('4: lượt khám đã huỷ, phiếu đã thu → nhãn "Cần hoàn tiền"', (await text(main)).includes('Cần hoàn tiền'));
    await btn('Hoàn tiền', panel).click();
    const refund = page.getByRole('dialog', { name: 'Hoàn tiền' });
    await refund.locator('textarea').fill('KIEM346 khách bỏ về');
    await sweep('hoan-tien');
    await btn('Hoàn 150.000 đ', refund).click();
    await refund.waitFor({ state: 'detached', timeout: 15000 });
    await waitText(panel, /Đã hoàn\s*150\.000 đ/);
    now = await invoicesOf(v4.id);
    check('4: máy chủ: phiếu REFUNDED, đã hoàn 150.000', now.SERVICE.status === 'REFUNDED' && now.SERVICE.refundedAmount === 150000);
    await shot('da-hoan');
  };

  const drugCase = async ({ page, main, panel, text, waitText, btn, sweep, shot }) => {
    const v = await drugVisit();
    const { openShift } = await api('GET', '/cashier-shifts/current');
    if (openShift) {
      const { expectedCashAmount } = await api('GET', `/cashier-shifts/${openShift.id}/summary`);
      await api('POST', `/cashier-shifts/${openShift.id}/close`, { countedCashAmount: Math.max(0, expectedCashAmount), cashDiscrepancyReason: 'KIEM346', keepForNextAmount: 0, version: openShift.version });
    }
    await page.goto(`${WEB}/billing/${v.id}`);
    await panel.waitFor({ timeout: 20000 });
    await page.waitForLoadState('networkidle');
    await btn(/^Thu .* đ và in/).click();
    const shift = page.getByRole('dialog', { name: /Mở ca/ });
    await shift.waitFor({ timeout: 10000 });
    if (await shift.locator('#open-reason').count()) await shift.locator('#open-reason').fill('KIEM346');
    await btn('Xác nhận mở ca', shift).click();
    await panel.getByRole('status').waitFor({ timeout: 20000 });
    check('5: chưa có ca → mở ca xong TỰ thu tiếp, không bấm lại', (await page.waitForFunction(() => window.__prints.length).then((h) => h.jsonValue())) === 1, await text(panel));

    const sold = Object.values(await invoicesOf(v.id)).find((i) => i.lines.some((l) => l.lineSource === 'DRUG'));
    await page.goto(`${WEB}/billing/${v.id}?invoiceId=${sold.id}`);
    await btn('Hoàn tiền thuốc', panel).click();
    const dlg = page.getByRole('dialog', { name: 'Hoàn tiền thuốc' });
    await dlg.getByRole('checkbox', { name: /^Chọn hoàn/ }).check();
    await dlg.getByRole('spinbutton').fill('5');
    check('5: hoàn 5/20 viên → 15.000 đ, thiếu lý do thì khoá nút', /Trả lại khách\s*15\.000 đ/.test(await text(dlg)) && (await dlg.locator('button[type=submit]').isDisabled()), await text(dlg));
    await dlg.locator('textarea').fill('KIEM346 trả thuốc chưa dùng');
    const restocked = await dlg.getByRole('checkbox', { name: /^Nhập lại kho/ }).isChecked();
    await sweep('hoan-thuoc');
    await btn('Hoàn 15.000 đ', dlg).click();
    await dlg.waitFor({ state: 'detached', timeout: 15000 });
    await waitText(panel, /Đã hoàn\s*-15\.000 đ/);
    const after = (await invoicesOf(v.id))[sold.invoiceType];
    const stock = (await api('GET', `/inventory/balances?warehouseId=${v.warehouseId}`)).items.find((r) => r.drugId === v.drugId)?.quantityOnHand;
    check('5: máy chủ: đã hoàn 15.000, kho còn 100 − 20 + 5 (nếu nhập lại)', after.status === 'PAID' && after.refundedAmount === 15000 && stock === (restocked ? 85 : 80), `${after.status} ${after.refundedAmount} tồn ${stock} nhập lại ${restocked}`);
    check('5: khung phiếu hiện "Đã hoàn" và "Thực thu"', (await text(panel)).includes('Thực thu') && !RAW.test(await text(main)), await text(panel));
    await shot('hoan-thuoc-xong');
  };

  const loadErrorCase = async ({ page, main, panel, text, btn }) => {
    await page.route(/\/billing\/invoices\/[0-9a-f-]{36}/, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL","message":"boom"}}' }));
    await page.goto(`${WEB}/billing/${v2.id}`);
    await btn('Thử lại').waitFor({ timeout: 30000 });
    const loadErr = await text(main);
    check('tải lỗi 500 → thông báo tiếng Việt + Thử lại', !RAW.test(loadErr) && !loadErr.includes('boom'), loadErr.slice(-160));
    await page.unroute(/\/billing\/invoices\/[0-9a-f-]{36}/);
    const failure = page.getByRole('dialog', { name: /gặp sự cố/ });
    if (
      await failure.waitFor({ timeout: 1500 }).then(
        () => true,
        () => false,
      )
    )
      await failure.locator('button').last().click();
    await btn('Thử lại', main).click();
    await panel.waitFor({ timeout: 15000 });
    check('bấm Thử lại → tải được', true);
  };

  try {
    await openCase('ca 1', cashCase); // chạy trước: mở ca thu ngân nếu chưa có
    await Promise.all([openCase('ca 2', topUpCase), openCase('ca 3', partialCase), openCase('ca 4', declineCase)]);
    // Chia hai lượt: năm trang cùng lúc của một tài khoản dễ chạm giới hạn làm mới phiên.
    await Promise.all([openCase('ca 6', noWalletCase), openCase('ca 7', keyboardCase)]);
    await openCase('ca 5', drugCase); // chạy riêng: có chốt ca đang mở
    await openCase('lỗi tải', loadErrorCase);
  } finally {
    check('không có lỗi JS trên trang', crashes.length === 0, crashes.join(' | '));
    await browser.close();
    await api('PATCH', '/clinic-settings', restore);
    const u = await api('GET', `/users/${doctor.id}`);
    await api('PATCH', `/users/${doctor.id}`, { version: u.version, isActive: false });
    if (drugId) {
      const d = await api('GET', `/drugs/${drugId}`);
      await api('PATCH', `/drugs/${drugId}`, { version: d.version, isActive: false }).catch((e) => console.log('GHI CHÚ  chưa ẩn được thuốc thử:', e.message));
    }
    const s = await api('GET', `/technical-services/${svc.id}`);
    await api('PATCH', `/technical-services/${svc.id}`, { version: s.version, isActive: false });
  }
  console.log(`\n${total - failed}/${total} ĐẠT`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('LỖI dựng dữ liệu:', e.message);
  process.exit(1);
});
