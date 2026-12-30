/* global require, process, console, window, document, fetch */
// KIỂM CA THẬT tab "Chỉ định tiêm" ở màn khám (#341 lát 4a, mockup J/A/F/K) trên Chrome qua IP LAN HTTP, CÔNG TY THỬ (bản ghi KIEM*).
// Dựng bằng API thật: bác sĩ thử + bé KIEM mua và thu gói "KIEM Gói 0 – 11 tháng…" + lượt khám đang khám (đã có chẩn đoán chính).
// Rồi: màn J (mũi đến hạn, bỏ tick phải có lý do) → "Thêm vắc-xin ngoài gói" (màn A) → thêm mũi tiêm lẻ → "Hoàn tất khám" bị chặn
// → lưu nháp lỗi 503 giữ dữ liệu → lưu thật → "In & ký" (bản in F, tiền tiêm lẻ vào Thu ngân) → "Huỷ chỉ định" mũi lẻ → tạo gói nhanh (K)
// → lỗi tải → font/độ đậm → 3 cỡ màn hình. Cuối cùng khoá bác sĩ thử.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccination-order-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { sweepScreens } = require('./lib-screen-sweep.cjs');

const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'vaccination-order-check');
fs.mkdirSync(OUT, { recursive: true });
function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((i) => i ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  return all.find((a) => a.startsWith('192.168.5.')) ?? all.find((a) => a.startsWith('192.168.')) ?? all[0];
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const RAW = /TypeError|Cannot read|prisma|ECONN|SERVICE_UNAVAILABLE|INTERNAL|undefined|NaN/;
const stamp = Date.now().toString().slice(-6);
const BABY = `KIEM Bé chỉ định tiêm ${stamp}`;
const DOC_USER = `kiemcdt.bs.${stamp}`;
const DOC_PASS = 'Kiem@Cdt123!';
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

async function setup() {
  const admin = await login('dev.admin', 'Dev@12345');
  const roles = (await api('GET', '/roles', admin)).items;
  const doctor = await api('POST', '/users', admin, { username: DOC_USER, password: DOC_PASS, fullName: `KIEMCDT Bác sĩ ${stamp}`, displayName: `BS. KIEMCDT ${stamp}`, roleIds: [roles.find((r) => r.name === 'doctor').id] });
  const doc = await login(DOC_USER, DOC_PASS);

  const catalog = await api('GET', '/vaccine-packs/catalog', admin);
  const template = catalog.items.find((t) => /KIEM Gói 0 – 11 tháng/.test(t.name) && t.isActive);
  if (!template) throw new Error('Thiếu gói mẫu "KIEM Gói 0 – 11 tháng…" (dữ liệu kiểm lát 5a)');
  const vaccineById = new Map(catalog.vaccines.map((v) => [v.id, v]));
  const items = template.items.map((i) => ({ vaccineId: i.vaccineId, doseNo: i.doseNo, drugId: i.defaultProduct?.drugId ?? vaccineById.get(i.vaccineId).products.find((p) => p.isActive && p.unitPrice !== null).drugId, manualPlannedDate: null }));
  const n = String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const patient = await api('POST', '/patients', admin, { fullName: BABY, dob: addDays(vnToday(), -70), gender: 'male', phone: `09${n}` });
  const pack = await api('POST', '/vaccine-packs', admin, { templateId: template.id, buyer: { kind: 'PATIENT', patientId: patient.id }, extraDiscountPercent: 0, items, confirm: true });
  const inv = await api('GET', `/billing/pack-invoices/${pack.invoiceId}`, admin);
  await api('POST', `/billing/pack-invoices/${pack.invoiceId}/pay`, admin, { method: 'CASH', version: inv.version });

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
  // Vắc-xin tiêm lẻ (ngoài các mũi đến hạn): công ty thử chỉ có vắc-xin trong gói mẫu → dựng một lần "KIEM Cúm tiêm lẻ" 1 mũi, 320.000 đ.
  if (!catalog.vaccines.some((v) => v.name === 'KIEM Cúm tiêm lẻ')) {
    const vac = await api('POST', '/vaccines', admin, { name: 'KIEM Cúm tiêm lẻ' });
    await api('PUT', `/vaccines/${vac.id}/doses`, admin, { version: vac.version, doses: [{ doseNo: 1, isBooster: false, minAge: { value: 6, unit: 'MONTH' }, minInterval: null }] });
    const drug = await api('POST', '/drugs', admin, { code: `KIEMVX${stamp}`, name: 'KIEM Vaxigrip tiêm lẻ', itemType: 'VACCINE', baseUnitCode: 'LIEU', manufacturerCode: 'TEST_MANUFACTURER', defaultSellPrice: 320000, registrationNumber: 'QLVX-KIEM-0001', countryOfOrigin: 'Pháp', ingredients: [], units: [], isBatchManaged: true });
    await api('POST', `/vaccines/${vac.id}/products`, admin, { drugId: drug.id });
  }
  const orders = await api('GET', `/encounters/${encounterId}/vaccination-orders`, doc);
  const dueVaccines = new Set(orders.packDoses.filter((d) => d.eligibleToday && (d.scheduleTag === 'DUE' || d.scheduleTag === 'OVERDUE')).map((d) => d.vaccineId));
  const single = orders.catalog.find((v) => !dueVaccines.has(v.vaccineId) && v.products.some((p) => p.unitPrice !== null));
  return { admin, doc, doctor, patient, pack, encounterId, orders, single, template };
}

(async () => {
  const s = await setup();
  const due = s.orders.packDoses.filter((d) => d.eligibleToday && (d.scheduleTag === 'DUE' || d.scheduleTag === 'OVERDUE'));
  check('dữ liệu thử: gói đã thu có mũi đến hạn hôm nay + vắc-xin khác có giá để tiêm lẻ', due.length > 0 && !!s.single, `${due.length} mũi đến hạn, lẻ: ${s.single?.name}`);

  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  // Bắt bản in thay hộp thoại in của trình duyệt: chụp nội dung phiếu đang dựng rồi bắn afterprint.
  await page.addInitScript(() => {
    window.__prints = [];
    window.print = () => {
      const area = Array.from(document.querySelectorAll('.print-area')).map((el) => el.textContent).join(' | ');
      const bars = document.querySelectorAll('.print-area svg').length;
      window.__prints.push({ area, bars });
      setTimeout(() => window.dispatchEvent(new Event('afterprint')), 50);
    };
  });
  await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  const shot = (name) => page.screenshot({ path: path.join(OUT, name), fullPage: false });
  const tab = () => page.locator('[role="tablist"][aria-label="Các phần của màn khám"] button', { hasText: 'Chỉ định tiêm' }).first();
  async function openTab() {
    await page.goto(`${WEB}/encounters/${s.encounterId}`);
    await page.locator('[role="tablist"][aria-label="Các phần của màn khám"]').waitFor({ timeout: 20000 });
    const direct = tab();
    if (await direct.isVisible().catch(() => false)) await direct.click();
    else {
      await page.getByRole('button', { name: /Thêm/ }).last().click();
      await page.getByRole('menuitem', { name: /Chỉ định tiêm/ }).click();
    }
  }

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', DOC_USER);
    await page.fill('#password', DOC_PASS);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

    // ── J: mũi đến hạn hôm nay ──
    await openTab();
    await page.getByText('Có mũi đến ngày dự kiến hôm nay').waitFor({ timeout: 20000 });
    const jText = flat(await page.locator('main').last().innerText());
    check('J: tiêu đề + khối "Hôm nay · theo <gói>" + "Đã trả trong gói"', /Hôm nay · theo/i.test(jText) && jText.includes('Đã trả trong gói'), jText.slice(0, 200));
    check('J: đủ cột Tiêm | Vắc-xin | Sản phẩm (hãng · nước SX) | Mũi | Thanh toán', ['Tiêm', 'Vắc-xin', 'Sản phẩm (hãng · nước SX)', 'Mũi', 'Thanh toán'].every((h) => new RegExp(h.replace(/[()]/g, '.'), 'i').test(jText)));
    check('J: nút "Thêm vắc-xin ngoài gói" và "In & ký phiếu chỉ định tiêm"', (await page.getByRole('button', { name: 'Thêm vắc-xin ngoài gói' }).count()) === 1 && (await page.getByRole('button', { name: /In & ký phiếu chỉ định tiêm/ }).count()) === 1);
    check('J: không có chữ chú thích mockup', !/Ghi chú mockup|không chép vào sản phẩm/i.test(jText));
    await shot('j-due.png');

    const firstBox = page.getByRole('checkbox', { name: /Tiêm .* hôm nay/ }).first();
    await firstBox.uncheck();
    const reasonBox = page.getByPlaceholder('VD: bé đang sốt');
    check('J: bỏ tick → hiện ô "Lý do không tiêm hôm nay"', (await reasonBox.count()) === 1);
    await page.getByRole('button', { name: /In & ký phiếu chỉ định tiêm/ }).click();
    await page.waitForTimeout(400);
    const needReason = flat(await page.locator('main').last().locator('[role="alert"]').allInnerTexts().then((t) => t.join(' ')));
    check('J: ký khi thiếu lý do → báo "nhập lý do không tiêm hôm nay"', /nhập lý do không tiêm hôm nay/.test(needReason), needReason.slice(0, 200));
    // Đóng hộp chọn khổ giấy nếu có.
    if (await page.getByRole('dialog').count()) await page.keyboard.press('Escape');
    await firstBox.check();

    // ── A: thêm mũi tiêm lẻ ──
    await page.getByRole('button', { name: 'Thêm vắc-xin ngoài gói' }).click();
    await page.getByText('Vắc-xin chỉ định hôm nay').waitFor();
    await page.getByRole('button', { name: /Thêm mũi tiêm lẻ/ }).click();
    const pick = page.locator('#vaccination-add-single');
    await pick.fill(s.single.name.slice(0, 6));
    await page.getByRole('option', { name: new RegExp(s.single.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }).first().click();
    await page.waitForTimeout(300);
    const aText = flat(await page.locator('main').last().innerText());
    check('A: banner "Trong gói" + nhãn "Tiêm lẻ" + "Thu riêng ở Thu ngân" + "Tư vấn thêm"', /Trong gói/.test(aText) && /Tiêm lẻ/.test(aText) && aText.includes('Thu riêng ở Thu ngân') && aText.includes('Tư vấn thêm'), aText.slice(0, 300));
    check('A: đủ 7 cột theo mockup', ['Vắc-xin · sản phẩm', 'Hình thức', 'Theo lịch', 'Thu thêm', 'Ghi chú cho điều dưỡng', 'Thao tác'].every((h) => aText.toUpperCase().includes(h.toUpperCase())));
    check('A: tổng "Tiêm lẻ cần thu" > 0 đ', /Tiêm lẻ cần thu \(vào hoá đơn khám\) [1-9]/.test(aText), (aText.match(/Tiêm lẻ cần thu[^đ]*đ/) ?? [''])[0]);
    check('A: 4 đường thêm (lẻ / từ gói / tạo gói nhanh / Bán gói tiêm)', ['Thêm mũi tiêm lẻ', 'Thêm mũi từ gói đã mua', 'Tạo gói nhanh tại đây', 'Mở menu Bán gói tiêm ↗'].every((t) => aText.includes(t)));
    await page.getByLabel(/Ghi chú cho điều dưỡng/).first().fill('Tiêm đùi trái');
    await shot('a-order.png');

    // ── Hoàn tất khám bị chặn ──
    await page.getByRole('button', { name: 'Hoàn tất khám' }).click();
    await page.waitForTimeout(500);
    const blockText = flat(await page.locator('body').innerText());
    check('Hoàn tất khám khi còn mũi chưa ký → chặn, nhắc tab "Chỉ định tiêm"', /Còn chỉ định tiêm chưa ký/.test(blockText) && (await page.getByText('Vắc-xin chỉ định hôm nay').isVisible()), '');

    // ── Lưu nháp lỗi 503: giữ dữ liệu, báo tiếng Việt ──
    const DRAFT = /\/api\/v1\/encounters\/[^/]+\/vaccination-orders\/draft$/;
    await page.route(DRAFT, (r) => (r.request().method() === 'PUT' ? r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'TypeError: ECONN prisma' } }) }) : r.continue()), { times: 1 });
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await page.waitForTimeout(800);
    const failure = page.locator('[aria-labelledby="system-failure-title"]');
    if (await failure.count()) await failure.getByRole('button', { name: 'Đóng' }).last().click();
    const errText = flat(await page.locator('main').last().innerText());
    check('lưu nháp lỗi 503 → báo tiếng Việt, giữ mũi + ghi chú, không chữ kỹ thuật', !RAW.test(errText) && errText.includes('Có thay đổi chưa lưu') && (await page.getByLabel(/Ghi chú cho điều dưỡng/).first().inputValue()) === 'Tiêm đùi trái', errText.slice(-300));
    await shot('a-save-error.png');
    await page.unroute(DRAFT);
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await page.getByText('Đã lưu nháp').waitFor({ timeout: 10000 });
    check('lưu nháp thật → "Đã lưu nháp"', true);

    // ── Cảnh báo thiếu hàng (#345): chỉ báo, không chặn ──
    const signButton = page.getByRole('button', { name: /In & ký phiếu chỉ định tiêm/ });
    const stockDialog = page.getByRole('dialog', { name: 'Có thể thiếu vắc-xin' });
    await signButton.click();
    await stockDialog.waitFor({ timeout: 10000 });
    const stockText = flat(await stockDialog.innerText());
    check('ký mũi lẻ hết hàng → hộp "Có thể thiếu vắc-xin", có tên sản phẩm, 2 nút', /đã hết hàng\.|đang giữ cho gói đã bán\./.test(stockText) && stockText.includes('Quay lại') && stockText.includes('Vẫn chỉ định') && !RAW.test(stockText), stockText);
    await shot('stock-warning.png');
    const stockPr = await sweepScreens(page, { shotDir: OUT, name: 'stock-warning' });
    check('10 cỡ màn hình · hộp "Có thể thiếu vắc-xin"', stockPr.length === 0, stockPr.slice(0, 12).join(' | '));
    await stockDialog.getByRole('button', { name: 'Quay lại' }).click();
    check('"Quay lại" → đóng hộp, chưa ký', (await stockDialog.count()) === 0 && (await signButton.isEnabled()));

    // ── In & ký ──
    await signButton.click();
    await stockDialog.getByRole('button', { name: 'Vẫn chỉ định' }).click();
    await stockDialog.waitFor({ state: 'detached', timeout: 10000 });
    const paper = page.getByRole('dialog');
    if (await paper.count()) {
      const go = paper.getByRole('button', { name: /^In/ }).last();
      if (await go.count()) await go.click();
    }
    await page.getByText(/Phiếu chỉ định tiêm CĐT|Phiếu chỉ định tiêm /).first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(1200);
    const prints = await page.evaluate(() => window.__prints);
    const printed = prints.at(-1)?.area ?? '';
    check('ký → in phiếu F: tiêu đề, họ tên, "Trong gói", "Tiêm lẻ", mã vạch', /PHIẾU CHỈ ĐỊNH TIÊM CHỦNG/.test(printed) && printed.includes(BABY) && printed.includes('Trong gói') && printed.includes('Tiêm lẻ') && (prints.at(-1)?.bars ?? 0) > 0, printed.slice(0, 200));
    check('bản in có ghi chú của bác sĩ + cách thanh toán', printed.includes('Tiêm đùi trái') && /Thanh toán:/.test(printed));
    const signedText = flat(await page.locator('main').last().innerText());
    check('sau ký: khối phiếu đã ký + "Chờ thu" mũi lẻ + nút "Huỷ chỉ định" + khu phiếu bổ sung', /Đã ký/.test(signedText) && signedText.includes('Chờ thu') && signedText.includes('Huỷ chỉ định') && /Phiếu bổ sung/i.test(signedText), signedText.slice(0, 300));
    await shot('signed.png');
    // Khám trước tiêm 0 đ có thể không sinh hoá đơn khám → lấy mọi hoá đơn của lượt khám từ danh sách Thu ngân hôm nay.
    const listed = (await api('GET', `/billing/invoices?limit=200&q=${encodeURIComponent(BABY)}`, s.admin)).items.filter((i) => i.encounterId === s.encounterId);
    const all = await Promise.all(listed.map((i) => api('GET', `/billing/invoices/${s.encounterId}?invoiceId=${i.invoiceId}`, s.admin)));
    const vLine = all.flatMap((i) => i.lines.map((l) => ({ ...l, invoiceType: i.invoiceType }))).find((l) => l.lineSource === 'VACCINATION');
    check('Thu ngân: có dòng tiêm lẻ (nguồn VACCINATION) mang số phiếu CĐT', !!vLine && /CĐT/.test(vLine.vaccinationOrderNo ?? ''), JSON.stringify(vLine ? { type: vLine.invoiceType, total: vLine.lineTotal, no: vLine.vaccinationOrderNo } : null));

    // ── Huỷ chỉ định mũi lẻ ──
    await page.getByRole('button', { name: 'Huỷ chỉ định' }).last().click();
    const dlg = page.locator('form').filter({ hasText: 'Huỷ chỉ định tiêm' });
    await dlg.locator('#reason-confirm-text').fill('KIEM phụ huynh đổi ý');
    await dlg.getByRole('button', { name: 'Huỷ chỉ định' }).click();
    // Chờ hộp thoại đóng (đã lưu xong): `getByText` khớp ngay với chính ô nhập lý do nên không dùng làm mốc chờ được.
    await dlg.waitFor({ state: 'detached', timeout: 15000 });
    await page.getByText('KIEM phụ huynh đổi ý').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    const cancelText = flat(await page.locator('section[aria-label^="Phiếu chỉ định tiêm"]').first().innerText());
    check('huỷ chỉ định mũi lẻ → "Đã huỷ" + lý do', cancelText.includes('Đã huỷ') && cancelText.includes('KIEM phụ huynh đổi ý'), cancelText.slice(-200));

    // ── K: tạo gói nhanh ──
    await page.getByRole('button', { name: 'Tạo gói nhanh tại đây' }).click();
    const k = page.getByRole('form', { name: 'Tạo gói tiêm nhanh' });
    await k.getByText(/Tạo gói tiêm nhanh · /).waitFor();
    check('K: tiêu đề có tên + tuổi, link "Mở đầy đủ ở menu Bán gói tiêm ↗"', (await k.getByText(BABY).count()) > 0 && (await k.getByText('Mở đầy đủ ở menu Bán gói tiêm ↗').count()) === 1);
    await k.locator('#quick-pack-template').fill('KIEM Gói 0');
    await page.getByRole('option', { name: /KIEM Gói 0 – 11 tháng/ }).first().click();
    await page.waitForTimeout(400);
    const kText = flat(await k.innerText());
    check('K: bảng Chọn/Vắc-xin/Sản phẩm/Mũi/Lịch dự kiến/Đơn giá + khung giá gói', ['Chọn', 'Lịch dự kiến', 'Đơn giá', 'Tổng đơn giá', 'Giá gói'].every((t) => kText.includes(t)), kText.slice(0, 200));
    check('K: 3 nút Huỷ / Chuyển sang menu Bán gói tiêm / Chốt gói & thêm mũi hôm nay vào chỉ định', ['Huỷ', 'Chuyển sang menu Bán gói tiêm', 'Chốt gói & thêm mũi hôm nay vào chỉ định'].every((t) => kText.includes(t)));
    await shot('k-quick-pack.png');
    // Mũi "chọn khi bán" của gói mẫu: chốt khi chưa chọn sản phẩm → báo; chọn sản phẩm đầu tiên rồi chốt.
    await k.getByRole('button', { name: 'Chốt gói & thêm mũi hôm nay vào chỉ định' }).click();
    await page.waitForTimeout(400);
    const empties = await k.locator('input[id^="sale-"][id$="-product"]').evaluateAll((els) => els.filter((e) => e.value === '').map((e) => e.id));
    if (empties.length > 0) check('K: chốt khi còn mũi chưa chọn sản phẩm → báo "Chọn sản phẩm trước khi chốt gói"', (await k.getByText('Chọn sản phẩm trước khi chốt gói.').count()) > 0);
    for (const id of empties) {
      await k.locator('#' + id).click();
      await page.getByRole('option').first().click();
    }
    await k.getByRole('button', { name: 'Chốt gói & thêm mũi hôm nay vào chỉ định' }).click();
    await page.getByText(/Đã chốt gói \(chờ thanh toán\)/).waitFor({ timeout: 15000 });
    const afterK = flat(await page.locator('main').last().innerText());
    check('K chốt xong → báo đã chốt, mũi hôm nay vào phiếu bổ sung "Trong gói · chờ thanh toán"', afterK.includes('Trong gói · chờ thanh toán') || afterK.includes('Không có mũi nào có lịch hôm nay'), afterK.slice(0, 200));
    const vo = await api('GET', `/encounters/${s.encounterId}/vaccination-orders`, s.admin);
    const signedVax = new Set(vo.orders.filter((o) => o.status === 'SIGNED').flatMap((o) => o.items.filter((i) => i.status === 'ORDERED').map((i) => i.vaccineId)));
    const draftVax = (vo.orders.find((o) => o.status === 'DRAFT')?.items ?? []).map((i) => i.vaccineId);
    check('K: không thêm lại vắc-xin đã chỉ định ở phiếu đã ký hôm nay (tránh tiêm trùng)', draftVax.every((v) => !signedVax.has(v)), JSON.stringify({ signed: signedVax.size, draft: draftVax.length }));
    await shot('k-done.png');

    // ── Lỗi tải ──
    const LOAD = /\/api\/v1\/encounters\/[^/]+\/vaccination-orders$/;
    await page.route(LOAD, (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'TypeError: Cannot read prisma' } }) }) : r.continue()));
    await openTab();
    await page.getByText('Không tải được chỉ định tiêm của lượt khám.').waitFor({ timeout: 20000 });
    if (await failure.count()) await failure.getByRole('button', { name: 'Đóng' }).last().click();
    const loadErr = flat(await page.locator('main').last().innerText());
    check('lỗi tải → "Không tải được chỉ định tiêm…" + Thử lại, không chữ kỹ thuật', !RAW.test(loadErr) && /Thử lại/.test(loadErr), loadErr.slice(0, 200));
    await page.unroute(LOAD);

    // ── Font + độ đậm + cỡ màn hình ──
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [2560, 1300],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await openTab();
      await page.locator('section[aria-label^="Phiếu chỉ định tiêm"]').first().waitFor({ timeout: 20000 });
      const m = await page.evaluate(() => {
        const root = document.querySelector('section[aria-label^="Phiếu chỉ định tiêm"]')?.parentElement;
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
    const users = (await api('GET', '/users?limit=100&q=kiemcdt.bs.', s.admin)).items ?? [];
    for (const u of users.filter((x) => typeof x.username === 'string' && x.username.startsWith('kiemcdt.bs.'))) {
      await api('PATCH', `/users/${u.id}`, s.admin, { isActive: false, version: u.version }).catch((e) => console.log('CẢNH BÁO không khoá được', u.username, e.message));
    }
  }
  console.log(`\nTổng: ${total - failed}/${total} đạt. Ảnh ở ${OUT}`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('LỖI chạy script:', e.message);
  process.exit(1);
});
