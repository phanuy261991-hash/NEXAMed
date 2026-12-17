/* global require, process, console, window, document, fetch */
// KIỂM CA THẬT "Đổi sản phẩm" một mũi của gói đã thu (#341 lát 3b mục 5c, mockup I2/I3/I4) trên Chrome qua IP LAN HTTP, CÔNG TY THỬ (bản ghi KIEM*).
// Dựng bằng API thật: 2 sản phẩm KIEM mới cho vắc-xin Viêm gan B của gói mẫu kiểm (đắt 390.000 đ, rẻ 180.000 đ), 2 gói đã thu cùng bệnh nhân.
// Rồi: hộp Đổi sản phẩm (chênh từng mũi, ô "đổi cả các mũi sau", lỗi xem trước 500, lỗi lưu 503 / 409) → lưu thật → mũi "Chờ thu thêm" → phiếu thu thêm ở Thu ngân
// (nhãn, dòng giá lúc bán/giá hiện tại, phiếu gốc, không chiết khấu) → thu → mũi đổi sản phẩm → hộp Hoàn tiền gói liệt kê phiếu thu thêm → đổi sang sản phẩm rẻ (đổi ngay)
// → Huỷ đổi (lỗi 409, huỷ thật) → điều dưỡng chỉ xem → cỡ màn hình.
// Cần gói mẫu "KIEM Gói 0 – 11 tháng…" (dữ liệu kiểm lát 5a) và tài khoản rl.nurse (mật khẩu 12345678).
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_TENANT=<uuid công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccine-pack-change-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const TENANT = process.env.UI_AUDIT_TENANT;
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'pack-change-check');
fs.mkdirSync(OUT, { recursive: true });
function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((i) => i ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  return all.find((a) => a.startsWith('192.168.3.')) ?? all.find((a) => a.startsWith('192.168.')) ?? all[0];
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const RAW = /TypeError|Cannot read|prisma|ECONN|SERVICE_UNAVAILABLE|INTERNAL|VACCINE_PACK_|CONCURRENT|undefined|NaN/;
const stamp = Date.now().toString().slice(-5);
const BUYER = `KIEM Bé đổi sản phẩm ${stamp}`;
let failed = 0;
let total = 0;
function check(label, ok, extra = '') {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${extra ? '  → ' + extra : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const vnd = (n) => `${n.toLocaleString('vi-VN').replace(/,/g, '.')} đ`;
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const vnToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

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
  let catalog = await api('GET', '/vaccine-packs/catalog', token);
  const template = catalog.items.find((t) => /KIEM Gói 0 – 11 tháng/.test(t.name) && t.isActive);
  if (!template) throw new Error('Thiếu gói mẫu "KIEM Gói 0 – 11 tháng…" (dữ liệu kiểm lát 5a)');
  const hepB = template.items.find((i) => i.defaultProduct);
  const base = await api('GET', `/drugs/${hepB.defaultProduct.drugId}`, token);
  // Sản phẩm mới cùng vắc-xin, chép thông tin hãng/nước của sản phẩm mặc định.
  const newDrug = async (label, price) => {
    const drug = await api('POST', '/drugs', token, {
      code: `KIEM-VX-${stamp}-${price / 1000}`,
      name: `KIEM ${label} ${stamp}`,
      itemType: 'VACCINE',
      baseUnitCode: base.baseUnitCode,
      manufacturerCode: base.manufacturerCode,
      countryOfOrigin: base.countryOfOrigin,
      registrationNumber: base.registrationNumber ?? 'QLVX-KIEM-0001',
      defaultSellPrice: price,
      ingredients: [],
      units: [],
      isBatchManaged: true,
    });
    await api('POST', `/vaccines/${hepB.vaccineId}/products`, token, { drugId: drug.id });
    return drug;
  };
  const dear = await newDrug('Engerix-B đắt', 390_000);
  const cheap = await newDrug('Euvax rẻ', 180_000);
  catalog = await api('GET', '/vaccine-packs/catalog', token);
  const vaccineById = new Map(catalog.vaccines.map((v) => [v.id, v]));
  const items = template.items.map((i) => ({
    vaccineId: i.vaccineId,
    doseNo: i.doseNo,
    drugId: i.defaultProduct?.drugId ?? vaccineById.get(i.vaccineId).products.find((p) => p.isActive && p.unitPrice !== null && !p.name.includes(stamp)).drugId,
    manualPlannedDate: null,
  }));
  const n = String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const patient = await api('POST', '/patients', token, { fullName: BUYER, dob: addDays(vnToday(), -70), gender: 'male', phone: `09${n}` });
  const sellAndPay = async () => {
    const pack = await api('POST', '/vaccine-packs', token, { templateId: template.id, buyer: { kind: 'PATIENT', patientId: patient.id }, extraDiscountPercent: 0, items, confirm: true });
    const inv = await api('GET', `/billing/pack-invoices/${pack.invoiceId}`, token);
    await api('POST', `/billing/pack-invoices/${pack.invoiceId}/pay`, token, { method: 'CASH', version: inv.version });
    return api('GET', `/vaccine-packs/${pack.id}`, token);
  };
  const packA = await sellAndPay();
  const packB = await sellAndPay();
  return { token, patient, hepB, base, dear, cheap, packA, packB };
}

(async () => {
  if (!TENANT) throw new Error('Đặt UI_AUDIT_TENANT=<uuid công ty thử>');
  const data = await setup();
  const { token, patient, hepB, base, dear, cheap, packA, packB } = data;
  const vaccineName = packA.items.find((i) => i.vaccineId === hepB.vaccineId).vaccineName;
  const baseName = base.name;
  console.log(`dựng xong: BN ${patient.patientCode}, gói A ${packA.packNo} (HĐ ${packA.invoiceNo}), gói B ${packB.packNo}, SP đắt ${dear.name}, rẻ ${cheap.name}`);

  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  const main = () => page.locator('main');
  const PROFILE = `${WEB}/patients/${patient.id}?tab=vaccination`;

  async function login(username, password) {
    await ctx.clearCookies();
    await page.goto(WEB + '/login');
    await page.evaluate(() => window.localStorage.clear());
    await page.goto(WEB + '/login');
    await page.fill('#username', username);
    await page.fill('#password', password);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await page.waitForLoadState('networkidle');
  }
  async function openTab() {
    await page.goto(PROFILE);
    await page.getByText(/Gói tiêm đã mua/).first().waitFor({ timeout: 15000 });
    await page.waitForLoadState('networkidle');
  }
  // Thẻ gói không in số phiếu — phân biệt 2 gói theo thứ tự (gói chốt sau đứng trước).
  const cards = () => main().locator('section[aria-label^="Gói "]');
  const cardA = () => cards().nth(1);
  const cardB = () => cards().nth(0);
  const dialog = () => page.getByRole('dialog', { name: 'Đổi sản phẩm' });
  const PREVIEW = /\/api\/v1\/vaccine-packs\/[0-9a-f-]{36}\/items\/[0-9a-f-]{36}\/change-preview/;
  const CHANGE = /\/api\/v1\/vaccine-packs\/[0-9a-f-]{36}\/items\/[0-9a-f-]{36}\/change$/;
  const CANCEL = /\/api\/v1\/vaccine-packs\/[0-9a-f-]{36}\/items\/[0-9a-f-]{36}\/cancel-change$/;
  async function pickProduct(name) {
    await dialog().getByRole('combobox').click();
    const opt = page.getByRole('option', { name }).first();
    await opt.waitFor({ timeout: 8000 });
    await opt.click();
    await page.waitForLoadState('networkidle');
  }

  try {
    await login('dev.admin', 'Dev@12345');
    check('ngữ cảnh KHÔNG bảo mật (HTTP qua IP LAN)', (await page.evaluate(() => window.isSecureContext)) === false, WEB);
    await openTab();
    const ac = flat(await cardA().innerText());
    check('mũi của gói đã thu: thao tác "Đổi ngày · Đổi sản phẩm"', ac.includes('Đổi ngày · Đổi sản phẩm') && (await cardA().getByRole('button', { name: /^Đổi sản phẩm / }).count()) === packA.items.length, ac.slice(0, 160));

    // ── Hộp Đổi sản phẩm (mockup I2) ──
    await cardA().getByRole('button', { name: `Đổi sản phẩm ${vaccineName} mũi 1` }).click();
    await dialog().waitFor();
    await dialog().getByRole('combobox').waitFor({ timeout: 10000 });
    let d = flat(await dialog().innerText());
    check('hộp: Mũi "… 1/2" + tên gói, Sản phẩm đang ghi + "Đơn giá lúc bán 250.000 đ"', d.includes(`${vaccineName} 1/2`) && d.includes(baseName) && d.includes('Đơn giá lúc bán 250.000 đ'), d.slice(0, 260));
    check('ô "Đổi cả các mũi sau cùng vắc-xin (2/2)" bật sẵn', d.includes('Đổi cả các mũi sau cùng vắc-xin (2/2)') && (await dialog().getByRole('checkbox').isChecked()));
    check('chưa chọn sản phẩm → nút chính khoá', await dialog().getByRole('button', { name: /^Đổi/ }).last().isDisabled());
    await dialog().getByRole('combobox').click();
    const opts = flat(await page.getByRole('listbox').innerText().catch(() => ''));
    check('danh sách sản phẩm có giá hôm nay, không có sản phẩm đang ghi', opts.includes(`${dear.name}`) && opts.includes(vnd(390_000)) && opts.includes(vnd(180_000)) && !opts.includes(baseName), opts.slice(0, 260));
    await page.keyboard.press('Escape');
    check('Esc khi danh sách đang mở chỉ đóng danh sách, hộp Đổi sản phẩm còn mở', (await dialog().count()) === 1);
    await pickProduct(new RegExp(dear.name));
    await dialog().getByText('Thu thêm').first().waitFor({ timeout: 8000 });
    d = flat(await dialog().innerText());
    check('chọn sản phẩm đắt: bảng Mũi/Giá cũ/Giá mới/Chênh 2 dòng "+ 140.000", Thu thêm 280.000 đ', /Mũi.*Giá cũ.*Giá mới.*Chênh/.test(d) && (d.match(/\+ 140\.000/g) ?? []).length === 2 && d.includes('Thu thêm 280.000 đ'), d.slice(200, 520));
    await page.screenshot({ path: path.join(OUT, 'hop-doi-san-pham.png') });
    check('khung vàng "Tạo phiếu thu thêm 280.000 đ ở Thu ngân. Sản phẩm mới dùng được khi thu xong."', d.includes('Tạo phiếu thu thêm 280.000 đ ở Thu ngân. Sản phẩm mới dùng được khi thu xong.'));
    check('nút "Đổi & chuyển Thu ngân", khoá khi chưa nhập lý do', (await dialog().getByRole('button', { name: 'Đổi & chuyển Thu ngân' }).isDisabled()) === true);
    await dialog().getByRole('checkbox').uncheck();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
    d = flat(await dialog().innerText());
    check('bỏ "đổi cả các mũi sau" → còn 1 dòng, Thu thêm 140.000 đ', (d.match(/\+ 140\.000/g) ?? []).length === 1 && d.includes('Thu thêm 140.000 đ'), d.slice(200, 480));
    // Xem trước lỗi 500 → khung lỗi tiếng Việt + Thử lại
    await page.route(PREVIEW, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'TypeError: Cannot read prisma' } }) }), { times: 1 });
    await dialog().getByRole('checkbox').check();
    await dialog().getByRole('button', { name: /Thử lại/ }).waitFor({ timeout: 8000 }).catch(() => {});
    d = flat(await dialog().innerText());
    check('xem trước lỗi 500 → khung lỗi tiếng Việt + "Thử lại", không chữ kỹ thuật', !RAW.test(d) && (await dialog().getByRole('button', { name: /Thử lại/ }).count()) === 1, d.slice(0, 220));
    await dialog().getByRole('button', { name: /Thử lại/ }).click();
    await dialog().getByText('Thu thêm 280.000 đ').waitFor({ timeout: 8000 }).catch(() => {});
    check('"Thử lại" → xem trước chạy lại', flat(await dialog().innerText()).includes('Thu thêm 280.000 đ'));
    await dialog().locator('#change-reason').fill('KIEM người nhà muốn hãng châu Âu');
    // Lưu lỗi 503 (regex, KHÔNG ghi thật) → giữ lựa chọn + lý do
    await page.route(CHANGE, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'ECONNREFUSED prisma.vaccinePackChange' } }) }), { times: 1 });
    await dialog().getByRole('button', { name: 'Đổi & chuyển Thu ngân' }).click();
    await page.waitForTimeout(800);
    const failure = page.locator('[role="dialog"][aria-labelledby="system-failure-title"]');
    const errText = flat(await dialog().innerText()) + ' ' + ((await failure.count()) ? flat(await failure.innerText()) : '');
    check('lưu lỗi 503 → thông báo tiếng Việt, hộp còn mở, giữ sản phẩm + lý do', !RAW.test(errText) && (await dialog().locator('#change-reason').inputValue()) === 'KIEM người nhà muốn hãng châu Âu' && flat(await dialog().innerText()).includes('Thu thêm 280.000 đ'), errText.slice(-200));
    if (await failure.count()) await failure.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    await page.unroute(CHANGE);
    await page.route(CHANGE, (r) => r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'CONCURRENT_MODIFICATION', message: 'version mismatch' } }) }), { times: 1 });
    await dialog().getByRole('button', { name: 'Đổi & chuyển Thu ngân' }).click();
    await dialog().getByRole('button', { name: 'Tải lại dữ liệu mới' }).waitFor({ timeout: 8000 }).catch(() => {});
    const cf = flat(await dialog().innerText());
    check('lưu gặp 409 → câu báo tiếng Việt + "Tải lại dữ liệu mới", giữ lý do', !RAW.test(cf) && !cf.includes('version mismatch') && (await dialog().getByRole('button', { name: 'Tải lại dữ liệu mới' }).count()) === 1 && (await dialog().locator('#change-reason').inputValue()) !== '', cf.slice(0, 220));
    await page.unroute(CHANGE);
    // Lưu thật
    const [saveRes] = await Promise.all([
      page.waitForResponse((r) => CHANGE.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: 15000 }),
      dialog().getByRole('button', { name: 'Đổi & chuyển Thu ngân' }).click(),
    ]);
    const saved = (await saveRes.json()).data;
    check('lưu thật → 200, có phiếu thu thêm', saveRes.status() === 200 && !!saved?.invoiceId, String(saveRes.status()));
    await dialog().waitFor({ state: 'detached', timeout: 8000 });
    await page.waitForLoadState('networkidle');
    const pa = flat(await cardA().innerText());
    check('thẻ gói: "+280.000 đ chờ thu" dưới Giá gói', pa.includes('+280.000 đ chờ thu'), pa.slice(0, 200));
    check('2 mũi: giữ sản phẩm cũ + dòng "→ … khi thu thêm 140.000 đ", badge "Chờ thu thêm", thao tác "Đổi ngày · Huỷ đổi"', (pa.match(/khi thu thêm 140\.000 đ/g) ?? []).length === 2 && (pa.match(/Chờ thu thêm/g) ?? []).length === 2 && (pa.match(/Đổi ngày · Huỷ đổi/g) ?? []).length === 2 && pa.includes(`→ ${dear.name}`), pa.slice(150, 600));
    const amberRows = await cardA().locator('tr.bg-amber-50').count();
    check('dòng chờ thu nền vàng nhạt', amberRows === 2, String(amberRows));
    await page.screenshot({ path: path.join(OUT, 'cho-thu-them.png'), fullPage: true });

    // ── Thu ngân: phiếu thu thêm (mockup I4) ──
    await page.goto(`${WEB}/billing/pack/${saved.invoiceId}`);
    await page.getByText('Đổi sản phẩm trong gói').first().waitFor({ timeout: 15000 });
    await page.waitForLoadState('networkidle');
    const topUp = await api('GET', `/billing/pack-invoices/${saved.invoiceId}`, token);
    const bill = flat(await main().innerText());
    check('tiêu đề "Phiếu thu gói tiêm <số>" + nhãn Gói tiêm · Thu thêm · Chờ thu', bill.includes(`Phiếu thu gói tiêm ${topUp.invoiceNo}`) && /Gói tiêm\s*Thu thêm\s*Chờ thu/.test(bill), bill.slice(0, 260));
    check(`dải khách: "Gói tiêm: ${packA.packNo} · …" + "Đổi sản phẩm ngày dd/mm/yyyy · phiếu gốc ${packA.invoiceNo}"`, bill.includes(`Gói tiêm: ${packA.packNo}`) && bill.includes(`Đổi sản phẩm ngày ${dmy(vnToday())} · phiếu gốc ${packA.invoiceNo}`));
    check('bảng "Đổi sản phẩm trong gói": dòng "… 1/2: cũ → mới" + "Giá lúc bán 250.000 đ · giá hiện tại 390.000 đ"', bill.includes(`${vaccineName} 1/2: ${baseName} → ${dear.name}`) && bill.includes('Giá lúc bán 250.000 đ · giá hiện tại 390.000 đ'));
    check('không có chiết khấu / "Lý do chiết khấu"; Cần thu 280.000 đ', !bill.includes('Lý do chiết khấu') && !/Chiết khấu/i.test(bill.replace('Đã chiết khấu', '')) && bill.includes('280.000 đ'));
    check('khối phiếu khác: "Phiếu thu gói <số phiếu gốc>"', bill.includes(`Phiếu thu gói ${packA.invoiceNo}`));
    await page.screenshot({ path: path.join(OUT, 'phieu-thu-them.png'), fullPage: true });
    await main().getByRole('button', { name: new RegExp(`Phiếu thu gói ${packA.invoiceNo}`) }).click();
    await page.waitForURL(new RegExp(`/billing/pack/${packA.invoiceId}`), { timeout: 10000 });
    await main().getByText(`Phiếu thu gói tiêm ${packA.invoiceNo}`).waitFor({ timeout: 10000 }).catch(() => {});
    await page.waitForLoadState('networkidle');
    const orig = flat(await main().innerText());
    check('bấm phiếu gốc → mở /billing/pack/<phiếu gốc>, khối "Phiếu thu thêm <số>"', orig.includes(`Phiếu thu thêm ${topUp.invoiceNo}`), orig.slice(0, 260));

    // Thu phiếu thu thêm (API) → mũi đổi sản phẩm
    await api('POST', `/billing/pack-invoices/${saved.invoiceId}/pay`, token, { method: 'CASH', version: topUp.version });
    await page.reload();
    await page.waitForLoadState('networkidle');
    await main().getByRole('button', { name: 'Hoàn tiền gói' }).click();
    const refundDlg = page.getByRole('dialog', { name: 'Hoàn tiền' });
    await refundDlg.waitFor();
    const rf = flat(await refundDlg.innerText());
    check('hộp Hoàn tiền gói: dòng "Phiếu thu gói", "Phiếu thu thêm 280.000 đ", "Trả lại khách" = tổng', rf.includes('Phiếu thu gói') && rf.includes('Phiếu thu thêm') && rf.includes(vnd(280_000)) && rf.includes(`Trả lại khách ${vnd(packA.totalAmount + 280_000)}`) && rf.includes('và phiếu thu thêm'), rf.slice(0, 300));
    await refundDlg.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    await page.goto(`${WEB}/billing/pack/${saved.invoiceId}`);
    await page.getByText('Đổi sản phẩm trong gói').first().waitFor({ timeout: 15000 });
    await page.waitForLoadState('networkidle');
    check('phiếu thu thêm đã thu: KHÔNG có "Hoàn tiền gói" (hoàn kèm phiếu gói)', (await main().getByRole('button', { name: /Hoàn tiền/ }).count()) === 0);

    await openTab();
    const pb = flat(await cardA().innerText());
    check('sau khi thu: 2 mũi ghi sản phẩm mới + "đổi từ <cũ> ngày dd/mm/yyyy", hết "Chờ thu thêm"', (pb.match(new RegExp(`đổi từ ${baseName} ngày ${dmy(vnToday()).replace(/\//g, '\\/')}`, 'g')) ?? []).length === 2 && !pb.includes('Chờ thu thêm') && !pb.includes('chờ thu'), pb.slice(150, 600));

    // ── Đổi sang sản phẩm rẻ hơn: đổi ngay ──
    await cardA().getByRole('button', { name: `Đổi sản phẩm ${vaccineName} mũi 1` }).click();
    await dialog().waitFor();
    await page.waitForLoadState('networkidle');
    await dialog().getByRole('checkbox').uncheck();
    await pickProduct(new RegExp(cheap.name));
    await dialog().getByText('Không thu thêm').waitFor({ timeout: 8000 }).catch(() => {});
    d = flat(await dialog().innerText());
    check('sản phẩm rẻ hơn: chênh "− 210.000", khung "Không thu thêm, không hoàn tiền…", nút "Đổi sản phẩm"', d.includes('− 210.000') && d.includes('Không thu thêm, không hoàn tiền. Mũi đổi sang sản phẩm mới ngay.') && (await dialog().getByRole('button', { name: 'Đổi sản phẩm', exact: true }).count()) === 1, d.slice(200, 520));
    await dialog().locator('#change-reason').fill('KIEM hết hàng');
    await dialog().getByRole('button', { name: 'Đổi sản phẩm', exact: true }).click();
    await dialog().waitFor({ state: 'detached', timeout: 8000 });
    await page.waitForLoadState('networkidle');
    const pc = flat(await cardA().innerText());
    check('đổi ngay: mũi 1 ghi sản phẩm rẻ + "đổi từ <đắt>", không phiếu thu thêm', pc.includes(cheap.name) && pc.includes(`đổi từ ${dear.name}`) && !pc.includes('chờ thu'), pc.slice(150, 600));

    // ── Huỷ đổi (gói B có lần đổi chờ thu dựng qua API) ──
    const packBNow = (await api('GET', `/vaccine-packs/patient/${patient.id}`, token)).items.find((p) => p.id === packB.id);
    const b1 = packBNow.items.find((i) => i.vaccineId === hepB.vaccineId && i.doseNo === 1);
    await api('POST', `/vaccine-packs/${packB.id}/items/${b1.id}/change`, token, { toDrugId: dear.id, includeLater: true, reason: 'KIEM đổi để thử huỷ', version: packBNow.version });
    await openTab();
    await cardB().getByRole('button', { name: `Huỷ đổi ${vaccineName} mũi 1` }).click();
    const cancelDlg = page.getByRole('dialog', { name: 'Huỷ đổi sản phẩm' });
    await cancelDlg.waitFor();
    const cd = flat(await cancelDlg.innerText());
    check('hộp Huỷ đổi: Mũi "… 1/2, 2/2", "Phiếu thu thêm 280.000 đ ở Thu ngân huỷ theo; các mũi giữ <cũ>."', cd.includes(`${vaccineName} 1/2, 2/2`) && cd.includes(`Phiếu thu thêm 280.000 đ ở Thu ngân huỷ theo; các mũi giữ ${baseName}.`), cd.slice(0, 260));
    await page.screenshot({ path: path.join(OUT, 'hop-huy-doi.png') });
    check('chưa nhập lý do → "Xác nhận huỷ đổi" khoá', await cancelDlg.getByRole('button', { name: 'Xác nhận huỷ đổi' }).isDisabled());
    await cancelDlg.locator('#cancel-change-reason').fill('KIEM khách đổi ý');
    await page.route(CANCEL, (r) => r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'VACCINE_PACK_STATE', message: 'VaccinePackStateError' } }) }), { times: 1 });
    await cancelDlg.getByRole('button', { name: 'Xác nhận huỷ đổi' }).click();
    await cancelDlg.getByRole('button', { name: 'Tải lại dữ liệu mới' }).waitFor({ timeout: 8000 }).catch(() => {});
    const cc = flat(await cancelDlg.innerText());
    check('huỷ đổi gặp 409 → câu báo tiếng Việt + "Tải lại dữ liệu mới", giữ lý do', !RAW.test(cc) && (await cancelDlg.getByRole('button', { name: 'Tải lại dữ liệu mới' }).count()) === 1 && (await cancelDlg.locator('#cancel-change-reason').inputValue()) === 'KIEM khách đổi ý', cc.slice(0, 220));
    await page.unroute(CANCEL);
    // Enter trong ô lý do (textarea) không gửi — bấm nút.
    await cancelDlg.getByRole('button', { name: 'Xác nhận huỷ đổi' }).click();
    await cancelDlg.waitFor({ state: 'detached', timeout: 8000 });
    await page.waitForLoadState('networkidle');
    const pd = flat(await cardB().innerText());
    check('huỷ xong: hết "Chờ thu thêm", thao tác về "Đổi ngày · Đổi sản phẩm"', !pd.includes('Chờ thu thêm') && !pd.includes('chờ thu') && (pd.match(/Đổi ngày · Đổi sản phẩm/g) ?? []).length === packB.items.length, pd.slice(0, 300));

    // ── Cỡ màn hình (gói B có lần đổi chờ thu để xem dòng dài) ──
    await api('POST', `/vaccine-packs/${packB.id}/items/${b1.id}/change`, token, {
      toDrugId: dear.id,
      includeLater: true,
      reason: 'KIEM đổi để xem cỡ màn hình',
      version: (await api('GET', `/vaccine-packs/patient/${patient.id}`, token)).items.find((p) => p.id === packB.id).version,
    });
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [2560, 1440],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await openTab();
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`${w}×${h}: không cuộn ngang trang`, over <= 1, `${over}px`);
      await page.screenshot({ path: path.join(OUT, `doi-san-pham-${w}.png`), fullPage: true });
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // ── Vai trò ──
    await login('rl.nurse', '12345678');
    await openTab();
    const nurse = flat(await main().innerText());
    check('điều dưỡng: thấy "Chờ thu thêm", KHÔNG có "Đổi sản phẩm"/"Huỷ đổi"', nurse.includes('Chờ thu thêm') && (await main().getByRole('button', { name: /^Đổi sản phẩm |^Huỷ đổi / }).count()) === 0);
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err && err.message ? err.message : err).slice(0, 400));
    await page.screenshot({ path: path.join(OUT, 'loi.png'), fullPage: true }).catch(() => undefined);
  }

  check('không có lỗi JS trên trang', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | '));
  console.log(`\n${total - failed}/${total} đạt · ảnh ở ${OUT}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('LỖI', e.message);
  process.exit(1);
});
