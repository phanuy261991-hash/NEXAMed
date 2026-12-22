/* global require, process, console, window, document */
// KIỂM "Kế hoạch vắc-xin" (docs/DECISIONS.md #345) trên Chrome thật qua IP LAN (HTTP thường, #257). KHÔNG GHI: mọi lệnh ghi ngoài đăng nhập bị chặn hoặc trả lời giả lập.
// Gồm: menu, dữ liệu thật của công ty thử, rồi dữ liệu giả lập đúng mockup: nhu cầu, chi tiết, tạo đơn, danh sách và chi tiết dự toán, in, lỗi 500/403/404/409, kỳ nhập sai, không quyền, gói tắt, 4 cỡ màn hình.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccine-plan-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { sweepScreens } = require('./lib-screen-sweep.cjs');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5174';
const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'vaccine-plan-check');
fs.mkdirSync(OUT, { recursive: true });
const RAW = /TypeError|Cannot read|prisma|ECONN|INTERNAL|undefined|NaN|\[object|FORBIDDEN|MODULE_NOT|VACCINE_ESTIMATE/;
let failed = 0;
let total = 0;
function check(label, ok, extra = '') {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${!ok && extra ? '  → ' + extra : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const json = (data, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(status === 200 ? { data } : { error: data }) });
const API = (p) => new RegExp(`/api/v1/${p}(\\?.*)?$`);

// ── Dữ liệu đúng số trong mockup ──
const FROM = '2026-12-22';
const S1 = id(901);
const S2 = id(902);
const row = (n, vaccineName, drugName, stock, incoming, incomingDate, pack, single, reserve, order, runOutDate, unitCost, supplierId) => ({ drugId: id(n), vaccineId: id(100 + n), vaccineName, drugName, stock, expiring: vaccineName === 'Cúm' ? 5 : 0, incoming, incomingDate, pack, single, reserve, order, runOutDate, unitCost, supplierId });
const ROWS = [
  row(1, 'Sởi, quai bị, rubella', 'MMR II', 0, 0, null, 5, 12, 2, 19, FROM, 265000, S1),
  row(2, 'Phế cầu', 'Prevenar 13', 3, 10, '2027-01-05', 14, 12, 3, 16, '2026-12-31', 1077000, S2),
  row(3, 'Rota', 'Rotarix', 5, 0, null, 9, 12, 3, 19, '2027-01-09', 700000, S2),
  row(4, 'Thuỷ đậu', 'Varivax', 4, 0, null, 3, 15, 2, 16, '2027-01-11', 765000, S1),
  row(5, '6 trong 1', 'Infanrix Hexa', 9, 0, null, 15, 15, 3, 24, '2027-01-15', 865000, S2),
  row(6, 'Viêm não Nhật Bản', 'Imojev', 6, 0, null, 5, 9, 2, 10, '2027-01-27', 565000, S1),
  row(7, 'Viêm gan B', 'Engerix-B 10 mcg', 12, 20, '2027-01-05', 2, 24, 3, 0, null, 82000, S1),
  row(8, 'Cúm', 'Vaxigrip Tetra', 28, 60, '2027-01-01', 2, 63, 7, 0, null, 255000, S2),
];
const PLAN = { generatedAt: '2026-12-22T02:14:00.000Z', from: FROM, to: '2027-03-21', branchId: id(1), branchName: 'Quận 1', isCurrentBranch: true, summary: { pack: 55, stock: 67, expiring: 5, incoming: 90, single: 162, reserve: 25, order: 104, orderVaccines: 6, amount: 74217000, unpricedVaccines: 0 }, rows: ROWS };
const SLICES = [{ from: FROM, to: '2027-01-20' }, { from: '2027-01-21', to: '2027-02-19' }, { from: '2027-02-20', to: '2027-03-21' }];
const DETAIL = {
  drugId: id(2), drugName: 'Prevenar 13', vaccineName: 'Phế cầu', heldTotal: 14, expiring: 0,
  slices: [[3, 10, 6, 4, 3, 0], [3, 0, 5, 4, 0, 6], [0, 0, 3, 4, 0, 13]].map(([opening, arriving, pack, single, closing, shortage], i) => ({ ...SLICES[i], opening, arriving, pack, single, expiring: 0, closing, shortage })),
  lots: [{ batchId: id(1), batchNo: 'PC26-0412', warehouseName: 'Kho Quận 1', expiryDate: '2027-08-31', quantity: 3 }],
  held: [['Trương Mỹ Ánh', 3, '2026-12-22', null], ['Lâm Quốc Bảo', 2, '2026-12-24', '2026-12-24'], ['Lê Minh Khôi', 1, '2026-12-28', null]].map(([patientName, doseNo, plannedDate, appointmentDate], i) => ({ packItemId: id(i), patientName, patientCode: `BN00021${i}`, doseNo, packName: 'Gói 0-12 tháng', plannedDate, appointmentDate })),
};
const line = (n, vaccineName, drugName, sliceNeeds, reserve, supply, orderQuantity, unitCost, supplierId) => ({ id: id(500 + n), drugId: id(n), vaccineId: id(100 + n), vaccineName, drugName, sliceNeeds, reserve, need: sliceNeeds.reduce((a, b) => a + b, 0) + reserve, supply, orderQuantity, unitCost, amount: orderQuantity * unitCost, supplierId });
const LINES = [
  line(5, '6 trong 1', 'Infanrix Hexa', [11, 10, 9], 3, 9, 24, 865000, S2), line(8, 'Cúm', 'Vaxigrip Tetra', [22, 22, 21], 7, 88, 0, 255000, S2), line(2, 'Phế cầu', 'Prevenar 13', [10, 9, 7], 3, 13, 16, 1077000, S2),
  line(3, 'Rota', 'Rotarix', [8, 7, 6], 3, 5, 19, 700000, S2), line(1, 'Sởi, quai bị, rubella', 'MMR II', [6, 6, 5], 2, 0, 19, 265000, S1), line(4, 'Thuỷ đậu', 'Varivax', [6, 6, 6], 2, 4, 16, 765000, S1),
  line(7, 'Viêm gan B', 'Engerix-B 10 mcg', [9, 9, 8], 3, 32, 0, 82000, S1), line(6, 'Viêm não Nhật Bản', 'Imojev', [5, 5, 4], 2, 6, 10, 565000, S1),
];
const est = (n, no, name, from, to, status, orderQuantity, amount) => ({ id: id(n), estimateNo: no, name, from, to, status, orderQuantity, amount, createdByName: 'Quản lý phòng khám', createdAt: '2026-12-22T02:14:00.000Z' });
const ESTIMATE = { ...est(4, 'DT000004', 'Dự toán vắc-xin 3 tháng, quý I/2027', FROM, '2027-03-21', 'DRAFT', 104, 74217000), note: null, branchId: id(1), branchName: 'Quận 1', isCurrentBranch: true, slices: SLICES, lines: LINES, version: 1 };
const LIST = { branchId: id(1), branchName: 'Quận 1', total: 4, items: [ESTIMATE, est(3, 'DT000003', 'Dự toán tháng 12', '2026-12-01', '2026-12-30', 'ORDERED', 42, 28500000), est(2, 'DT000002', 'Dự toán 3 tháng, quý IV/2026', '2026-10-01', '2026-12-29', 'ORDERED', 96, 61200000), est(1, 'DT000001', 'Dự toán tháng 9', '2026-09-01', '2026-09-30', 'ORDERED', 30, 19800000)] };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, acceptDownloads: true });
  await ctx.addInitScript(() => {
    window.__print = 0;
    window.print = () => { window.__print += 1; };
  });
  const page = await ctx.newPage();
  const jsErrors = [];
  const blocked = [];
  const sent = [];
  const planUrls = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route(/\/api\/v1\//, (r) => {
    if (r.request().method() === 'GET' || /\/auth\//.test(r.request().url())) return r.fallback();
    blocked.push(`${r.request().method()} ${r.request().url()}`);
    return r.abort();
  });
  await page.route(/\/config\.json/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  const main = async () => flat(await page.locator('main').last().innerText());
  const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
  /** Giữ nguyên trạng thái đang mở, đo ở 10 cỡ màn hình. */
  const sweep = async (name, label) => {
    const problems = await sweepScreens(page, { shotDir: OUT, name });
    check(`10 cỡ màn hình · ${label}`, problems.length === 0, problems.slice(0, 12).join(' | '));
  };
  const settle = async () => {
    await page.waitForTimeout(450);
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 30000 });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(150);
  };
  const open = async (url) => {
    await page.goto(WEB + url);
    await page.getByRole('heading', { name: 'Kế hoạch vắc-xin', level: 1 }).waitFor({ timeout: 20000 });
    await settle();
  };
  const dialog = () => page.getByRole('dialog').last();
  const print = async (name) => {
    await page.evaluate(() => { window.__print = 0; });
    await page.getByRole('button', { name: 'In', exact: true }).first().click();
    await page.waitForFunction(() => window.__print > 0, null, { timeout: 30000 });
    const pdf = await page.pdf({ path: path.join(OUT, `${name}.pdf`), preferCSSPageSize: true, printBackground: true });
    const box = /MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(pdf.toString('latin1'));
    const size = page.viewportSize();
    await page.emulateMedia({ media: 'print' });
    await page.setViewportSize({ width: 1032, height: 794 });
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    await page.emulateMedia({ media: null });
    await page.setViewportSize(size);
    return { landscape: box ? Number(box[1]) > Number(box[2]) : null, text: flat(await page.locator('.print-area').first().evaluate((e) => e.textContent)) };
  };

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', process.env.UI_AUDIT_USER || 'dev.admin');
    await page.fill('#password', process.env.UI_AUDIT_PASS || 'Dev@12345');
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    check('ngữ cảnh không bảo mật (LAN HTTP)', (await page.evaluate(() => window.isSecureContext)) === false, WEB);

    // ── Dữ liệu thật của công ty thử ──
    await open('/vaccination/plan');
    const links = (await page.locator('aside a[href^="/vaccination"]').allInnerTexts()).map(flat);
    check('menu Tiêm chủng: "Kế hoạch vắc-xin" đứng cuối, sau Theo dõi sau tiêm', links.at(-1) === 'Kế hoạch vắc-xin' && links.at(-2) === 'Theo dõi sau tiêm', links.join(' | '));
    let t = await main();
    check('dữ liệu thật: hiện được, không chữ kỹ thuật, không khung lỗi', t.includes('Nhu cầu theo vắc-xin') && !RAW.test(t) && !t.includes('Thử lại'), t.slice(0, 400));
    await shot('that-1');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: 'Xuất Excel' }).click()]);
    await dl.saveAs(path.join(OUT, dl.suggestedFilename()));
    check('dữ liệu thật: tải Excel', /^nhu-cau-vac-xin-.*\.xlsx$/.test(dl.suggestedFilename()) && fs.statSync(path.join(OUT, dl.suggestedFilename())).size > 2000);
    const firstVaccine = page.locator('[role="table"][aria-label="Nhu cầu theo vắc-xin"] [role="cell"] button').first();
    if (await firstVaccine.count()) {
      await firstVaccine.click();
      await settle();
      t = flat(await dialog().innerText());
      check('dữ liệu thật: hộp chi tiết mở được', t.includes('Lô đang có') && !RAW.test(t), t.slice(0, 300));
      await shot('that-2');
      await page.keyboard.press('Escape');
    }
    await page.getByRole('tab', { name: 'Bảng dự toán' }).click();
    await settle();
    t = await main();
    check('dữ liệu thật: tab Bảng dự toán', t.includes('Bảng dự toán đã lập') && !RAW.test(t), t.slice(0, 300));

    // ── Dữ liệu giả lập đúng mockup ──
    let planStatus = 200;
    let estimate = ESTIMATE;
    let detail = DETAIL;
    await page.route(API('vaccine-plan'), (r) => {
      planUrls.push(r.request().url());
      if (planStatus === 500) return r.fulfill(json({ code: 'INTERNAL', message: 'TypeError' }, 500));
      if (planStatus === 403) return r.fulfill(json({ code: 'PERMISSION_DENIED', message: 'Bạn không có quyền xem kế hoạch vắc-xin.' }, 403));
      return r.fulfill(json(PLAN));
    });
    await page.route(API('vaccine-plan/products/[^/]+'), (r) => r.fulfill(json(detail)));
    await page.route(API('vaccine-plan/estimates'), (r) => {
      if (r.request().method() === 'GET') return r.fulfill(json(LIST));
      sent.push(['estimate', r.request().postDataJSON()]);
      return r.fulfill(json(ESTIMATE));
    });
    let putStatus = 200;
    await page.route(API('vaccine-plan/estimates/[0-9a-f-]{36}'), (r) => {
      if (r.request().method() === 'GET') return r.fulfill(json(estimate));
      sent.push(['put', r.request().postDataJSON()]);
      if (putStatus === 409) return r.fulfill(json({ code: 'CONCURRENT_MODIFICATION', message: 'x' }, 409));
      const body = r.request().postDataJSON();
      estimate = { ...estimate, name: body.name, note: body.note, version: estimate.version + 1, lines: estimate.lines.map((l) => { const q = body.lines.find((x) => x.id === l.id).orderQuantity; return { ...l, orderQuantity: q, amount: q * l.unitCost }; }) };
      estimate.orderQuantity = estimate.lines.reduce((s, l) => s + l.orderQuantity, 0);
      estimate.amount = estimate.lines.reduce((s, l) => s + l.amount, 0);
      return r.fulfill(json(estimate));
    });
    let orderStatus = 200;
    await page.route(API('vaccine-plan/orders'), (r) => {
      const body = r.request().postDataJSON();
      sent.push(['orders', body]);
      if (orderStatus !== 200) return r.fulfill(json({ code: 'BRANCH_PURCHASING_DISABLED', message: 'Chi nhánh này chưa được phép đặt hàng.' }, orderStatus));
      if (body.estimateId && body.submit) estimate = { ...estimate, status: 'ORDERED' };
      return r.fulfill(json({ submitted: body.submit, orders: body.orders.map((_, i) => ({ id: id(700 + i), orderNo: `DDH00001${i}` })) }));
    });
    await page.route(API('suppliers'), (r) => r.fulfill(json({ items: [{ id: S1, name: 'Vắc-xin Minh Tâm', isActive: true }, { id: S2, name: 'Dược phẩm An Phú', isActive: true }] })));
    await page.route(API('warehouses'), (r) => r.fulfill(json({ items: [{ id: id(801), name: 'Kho Quận 1', isActive: true }] })));

    await open('/vaccination/plan');
    t = await main();
    check('KPI đúng mockup', ['Mũi của gói đã bán 55 Gói đã thu tiền, đến hạn trong kỳ', 'Tồn dùng được 67 Đang đặt thêm 90 liều', 'Cần đặt thêm 104 6 loại vắc-xin', 'Tiền dự kiến 74.217.000 Theo giá nhập gần nhất'].every((s) => t.includes(s)), t.slice(0, 700));
    check('bảng đúng mockup', ['Sởi, quai bị, rubella MMR II 0 – 5 12 2 19 Hôm nay Cần đặt', 'Phế cầu Prevenar 13 3 10 về 05/01/2027 14 12 3 16 31/12/2026 Cần đặt', 'Cúm Vaxigrip Tetra 28 5 sẽ hết hạn 60 về 01/01/2027 2 63 7 0 – Đủ', 'Tổng cộng 67 90 55 162 25 104', 'Đã chọn 6 vắc-xin, 104 liều'].every((s) => t.includes(s)), t.slice(700));
    check('kỳ và giờ', t.includes('22/12/2026 – 21/03/2027') && t.includes('Số lúc 09:14'));
    await shot('mock-1');
    await sweep('mock-1', 'Nhu cầu và đặt hàng');
    const boxes = page.locator('[role="table"][aria-label="Nhu cầu theo vắc-xin"] input[type="checkbox"]');
    check('tick sẵn 6 dòng cần đặt', (await boxes.evaluateAll((els) => els.map((e) => (e.checked ? 1 : 0)).join(''))) === '011111100');
    await boxes.nth(7).click();
    check('tick thêm đổi dòng tổng chọn', (await main()).includes('Đã chọn 7 vắc-xin, 104 liều'));
    await boxes.nth(0).click();
    check('chọn tất cả', (await main()).includes('Đã chọn 8 vắc-xin'));
    await boxes.nth(0).click();
    check('bỏ hết thì hai nút tắt', (await page.getByRole('button', { name: 'Tạo đơn đặt hàng' }).isDisabled()) && (await page.getByRole('button', { name: 'Lập bảng dự toán' }).isDisabled()));

    // Điều kiện tính
    await page.getByRole('button', { name: '6 tháng' }).click();
    await page.getByRole('button', { name: 'Không tính' }).click();
    await page.fill('#vaccine-plan-reserve', '15');
    await settle();
    check('đổi điều kiện thì gửi đúng tham số', /period=6M/.test(planUrls.at(-1)) && /single=NONE/.test(planUrls.at(-1)) && /reserve=15/.test(planUrls.at(-1)), planUrls.at(-1));
    await page.fill('#vaccine-plan-reserve', '101');
    check('dự phòng sai: báo cụ thể, không gọi máy chủ', (await main()).includes('Nhập dự phòng từ 0 đến 100%.'));
    await page.fill('#vaccine-plan-reserve', '10');
    await page.getByRole('button', { name: 'Tuỳ chọn' }).click();
    check('kỳ tuỳ chọn chưa có ngày: nhắc chọn ngày', (await main()).includes('Chọn ngày kết thúc của kỳ.'));
    await page.locator('#vaccine-plan-to').pressSequentially('01012020');
    await page.waitForTimeout(100);
    check('ngày đã qua bị báo', (await main()).includes('Ngày kết thúc phải từ hôm nay trở đi.'));
    await shot('ky-sai');
    await page.getByRole('button', { name: '3 tháng' }).click();
    await page.getByRole('button', { name: 'Theo 90 ngày qua' }).click();
    await settle();

    // Bộ lọc
    await page.getByRole('button', { name: /^Bộ lọc/ }).click();
    await page.locator('#vaccine-plan-status').click();
    await page.getByRole('option', { name: 'Cần đặt' }).click();
    await page.getByRole('button', { name: 'Xong' }).click();
    await settle();
    check('lọc tình trạng: gửi máy chủ và có chip', /status=NEED/.test(planUrls.at(-1)) && (await page.getByLabel('Bộ lọc đang bật').innerText()).includes('Cần đặt'));
    await page.getByRole('button', { name: 'Bỏ lọc Tình trạng' }).click();
    await settle();

    // Chi tiết
    await page.getByRole('button', { name: /^Phế cầu/ }).click();
    await settle();
    t = flat(await dialog().innerText());
    check('chi tiết đúng mockup', ['Phế cầu · Prevenar 13', '22/12 – 20/01 3 10 6 4 3', '21/01 – 19/02 3 0 5 4 Thiếu 6', '20/02 – 21/03 0 0 3 4 Thiếu 13', 'PC26-0412 Kho Quận 1 31/08/2027 3', '14 mũi', 'Đang hiện 3 trên 14 mũi', 'Chưa có'].every((s) => t.includes(s)), t);
    await shot('mock-2');
    await sweep('mock-2', 'hộp chi tiết vắc-xin');
    await page.keyboard.press('Escape');

    const p1 = await print('in-1');
    check('In nhu cầu: A4 ngang, đủ số', p1.landscape === true && ['Nhu cầu vắc-xin', 'Tổng cộng', 'Người duyệt', '104'].every((s) => p1.text.includes(s)), p1.text.slice(0, 300));

    // Tạo đơn (tick lại 6 dòng cần đặt đã bỏ ở trên)
    for (let i = 1; i <= 6; i++) await boxes.nth(i).click();
    await page.getByRole('button', { name: 'Tạo đơn đặt hàng' }).click();
    await page.getByText('Đơn 2').waitFor();
    await settle();
    t = flat(await dialog().innerText());
    check('tạo đơn: gom hai nhà cung cấp, tổng tiền đúng mockup', ['3 vắc-xin, 45 liều', '3 vắc-xin, 59 liều', '22.925.000', '51.292.000', 'Tổng 2 đơn: 74.217.000', 'Gửi duyệt 2 đơn'].every((s) => t.includes(s)), t);
    check('kho nhận chọn sẵn khi chỉ có một kho', (await page.locator('#plan-warehouse-0').inputValue()) === 'Kho Quận 1');
    await shot('mock-3');
    await sweep('mock-3', 'hộp tạo đơn đặt hàng');
    await page.getByLabel('Số đặt Rota').fill('');
    await page.getByRole('button', { name: 'Gửi duyệt 2 đơn' }).click();
    check('thiếu số đặt: báo đúng dòng, không gửi', flat(await dialog().innerText()).includes('nhập số đặt của Rota') && !sent.some((x) => x[0] === 'orders'));
    await page.getByLabel('Số đặt Rota').fill('20');
    orderStatus = 409;
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await settle();
    t = flat(await dialog().innerText());
    check('máy chủ từ chối: giữ hộp và số đang nhập, câu tiếng Việt', t.includes('Chi nhánh này chưa được phép đặt hàng.') && !RAW.test(t) && (await page.getByLabel('Số đặt Rota').inputValue()) === '20', t.slice(-300));
    await shot('don-loi');
    orderStatus = 200;
    sent.length = 0;
    await page.getByLabel('Số đặt Rota').press('Enter');
    await page.getByText('Đã gửi duyệt 2 đơn đặt hàng:').waitFor({ timeout: 10000 });
    check('Enter = gửi duyệt, gửi đúng nội dung', sent[0][1].submit === true && sent[0][1].orders.length === 2 && sent[0][1].orders.flatMap((o) => o.lines).find((l) => l.drugId === id(3)).quantity === 20, JSON.stringify(sent[0]));
    check('có đường tới đơn vừa tạo', (await page.locator(`a[href="/inventory/purchase-orders/${id(700)}"]`).count()) === 1);
    await settle();
    await shot('don-xong');

    // Lập dự toán từ nhu cầu → mở trang chi tiết
    sent.length = 0;
    await page.getByRole('button', { name: 'Lập bảng dự toán' }).click();
    await page.getByRole('heading', { name: 'DT000004' }).waitFor({ timeout: 10000 });
    await settle();
    check('lập dự toán gửi đúng 6 vắc-xin đã chọn', sent[0][0] === 'estimate' && sent[0][1].drugIds.length === 6 && sent[0][1].period === '3M', JSON.stringify(sent[0]));
    t = await main();
    check('chi tiết dự toán đúng mockup', ['Nháp', '6 trong 1 Infanrix Hexa 11 10 9 3 33 9', 'Tổng cộng 77 74 66 25 242 157 104 74.217.000'].every((s) => t.includes(s)), t);
    await shot('mock-4');
    await sweep('mock-4', 'chi tiết bảng dự toán');
    const p2 = await print('in-2');
    check('In dự toán: A4 ngang, số, ô ký', p2.landscape === true && ['Bảng dự toán vắc-xin', 'Số: DT000004', '22/12 – 20/01', '74.217.000', 'Người lập', 'Người duyệt'].every((s) => p2.text.includes(s)), p2.text.slice(0, 300));

    await page.getByLabel('Cần đặt Cúm, Vaxigrip Tetra').fill('10');
    t = await main();
    check('sửa số: tổng đổi ngay, khoá Excel và In tới khi lưu', t.includes('114') && t.includes('76.767.000') && (await page.getByRole('button', { name: 'Xuất Excel' }).isDisabled()));
    await page.getByRole('tab', { name: 'Nhu cầu và đặt hàng' }).click();
    check('rời trang khi chưa lưu: có hỏi lại', await page.getByRole('dialog', { name: 'Rời khỏi trang này?' }).waitFor({ timeout: 5000 }).then(() => true, () => false));
    await page.getByRole('button', { name: 'Ở lại' }).click();
    putStatus = 409;
    await page.getByRole('button', { name: 'Lưu dự toán' }).click();
    await page.getByRole('button', { name: /Tải lại/ }).first().waitFor({ timeout: 10000 });
    check('xung đột: giữ số đang nhập, có nút tải lại, không chữ kỹ thuật', (await page.getByLabel('Cần đặt Cúm, Vaxigrip Tetra').inputValue()) === '10' && !RAW.test(await main()));
    await shot('xung-dot');
    putStatus = 200;
    await page.getByLabel('Cần đặt Cúm, Vaxigrip Tetra').press('Enter');
    await page.getByText('Đã lưu bảng dự toán.').waitFor({ timeout: 10000 });
    check('Enter = lưu dự toán', (await main()).includes('114'));
    await page.getByRole('button', { name: 'Tạo đơn đặt hàng' }).click();
    await page.getByText('Đơn 2').waitFor();
    sent.length = 0;
    await page.getByRole('button', { name: 'Gửi duyệt 2 đơn' }).click();
    await page.getByText('Đã gửi duyệt 2 đơn đặt hàng:').waitFor({ timeout: 10000 });
    await settle();
    t = await main();
    check('đặt hàng từ dự toán: gửi id bảng, chuyển "Đã đặt hàng", khoá sửa', sent[0][1].estimateId === id(4) && t.includes('Đã đặt hàng') && (await page.getByRole('button', { name: 'Lưu dự toán' }).count()) === 0 && (await page.locator('#estimate-name').count()) === 0, t.slice(0, 300));
    await shot('da-dat');

    // Lô hết hạn giữa kỳ
    detail = { ...DETAIL, expiring: 2, slices: DETAIL.slices.map((s, i) => ({ ...s, expiring: i === 1 ? 2 : 0 })) };
    await open('/vaccination/plan');
    check('cột Tồn ghi số liều sẽ hết hạn', (await main()).includes('5 sẽ hết hạn'));
    await page.getByRole('button', { name: /^Phế cầu/ }).click();
    await page.getByText('2 liều sẽ hết hạn trước khi dùng tới.').waitFor({ timeout: 10000 });
    t = flat(await dialog().innerText());
    check('hộp chi tiết: báo liều hết hạn và cột Hết hạn', t.includes('Nên ưu tiên dùng hoặc đổi trả.') && /TIÊM LẺ HẾT HẠN CUỐI THÁNG/i.test(t), t.slice(0, 300));
    await shot('het-han');
    await sweep('het-han', 'hộp chi tiết có lô hết hạn');
    await page.keyboard.press('Escape');

    // Danh sách
    await page.getByRole('tab', { name: 'Bảng dự toán' }).click();
    await settle();
    t = await main();
    check('danh sách đúng mockup', ['4 bảng', 'DT000003', '01/12/2026 – 30/12/2026', '28.500.000', 'Đã đặt hàng'].every((s) => t.includes(s)), t);
    await shot('mock-5');
    await sweep('mock-5', 'danh sách dự toán');
    await page.getByRole('button', { name: 'Lập bảng dự toán' }).click();
    await shot('lap-du-toan');
    await sweep('lap-du-toan', 'hộp lập bảng dự toán');
    sent.length = 0;
    await page.locator('#vaccine-estimate-reserve').press('Enter');
    await page.getByRole('heading', { name: 'DT000004' }).waitFor({ timeout: 10000 });
    check('lập từ danh sách bằng Enter: mọi vắc-xin có nhu cầu', sent[0][0] === 'estimate' && sent[0][1].drugIds === undefined);

    // Lỗi
    planStatus = 500;
    await open('/vaccination/plan');
    t = await main();
    check('lỗi 500: có "Thử lại", không chữ kỹ thuật', (await page.getByRole('button', { name: 'Thử lại' }).count()) > 0 && !RAW.test(t), t.slice(0, 400));
    await shot('loi-500');
    planStatus = 403;
    await open('/vaccination/plan');
    check('lỗi 403: màn không có quyền', /Không có quyền/.test(await main()));
    planStatus = 200;
    await page.unroute(API('vaccine-plan/estimates/[0-9a-f-]{36}'));
    await open(`/vaccination/plan/estimates/${id(99)}`);
    t = await main();
    check('bảng không tồn tại (404 thật): có đường về danh sách', t.includes('Về danh sách bảng dự toán') && !RAW.test(t), t.slice(0, 300));
    await shot('loi-404');

    // Cỡ màn hình
    for (const [w, hh] of [[1280, 720], [1920, 1080], [2560, 1440]]) {
      await page.setViewportSize({ width: w, height: hh });
      await open('/vaccination/plan');
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const table = await page.locator('[role="table"][aria-label="Nhu cầu theo vắc-xin"]').evaluate((e) => e.parentElement.scrollWidth - e.parentElement.clientWidth);
      check(`${w}: không tràn ngang trang, bảng ${w === 1280 ? 'cuộn được trong khung' : 'vừa khung'}`, over <= 0 && (w === 1280 || table <= 0), `trang ${over}, bảng ${table}`);
      await shot(`co-${w}`);
    }

    // Gói Tiêm chủng tắt, rồi tài khoản không có quyền
    await page.setViewportSize({ width: 1440, height: 1100 });
    const MODULES = /\/api\/v1\/clinic\/modules$/;
    await page.route(MODULES, (r) => r.fulfill(json({ enabled: [] })));
    await page.goto(WEB + '/vaccination/plan');
    await page.getByText('Chức năng này chưa được cấp cho phòng khám').waitFor({ timeout: 20000 });
    check('gói tắt: màn thông báo, menu ẩn', (await page.locator('aside a[href="/vaccination/plan"]').count()) === 0);
    await page.unroute(MODULES);
    await page.route(/\/api\/v1\/(auth\/(me|refresh)|me)(\/.*)?(\?.*)?$/, async (r) => {
      const res = await r.fetch();
      await r.fulfill({ response: res, body: (await res.text()).replace(/"vaccine_plan\.(read|estimate)"/g, '"khong_co.$1"') });
    });
    await page.goto(WEB + '/vaccination/plan');
    await page.getByText(/không có quyền/i).first().waitFor({ timeout: 20000 });
    check('không quyền: màn thông báo, menu ẩn', (await page.locator('aside a[href="/vaccination/plan"]').count()) === 0);

    check('không lỗi JavaScript', jsErrors.length === 0, jsErrors.join(' | '));
    check('không có lệnh ghi nào lọt ra máy chủ thật', blocked.length === 0, blocked.join(' | '));
  } catch (e) {
    failed++;
    console.log('LỖI  script dừng: ' + e.message.split('\n').slice(0, 6).join(' | '));
    await shot('dung-lai').catch(() => {});
  } finally {
    await browser.close();
  }
  console.log(`\n${total - failed}/${total} đạt. Ảnh: ${OUT}`);
  process.exit(failed ? 1 : 0);
})();
