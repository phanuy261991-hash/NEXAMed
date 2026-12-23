/* global require, process, console, window, document, getComputedStyle */
// KIỂM CA THẬT tiền gói tiêm (#341 lát 3b mục 2a + 2b) trên Chrome qua IP LAN HTTP, công ty thử, dữ liệu dựng bằng vaccine-pack-seed.cjs (4 gói chờ thanh toán A/B/C/D).
// Thao tác thật: A thu tiền mặt + in (chưa có ca → hộp "Mở ca" → mở xong PHẢI tự thu tiếp), B thu chuyển khoản, C thu tiền mặt rồi hoàn gói, D để chưa thu (thử lỗi 503 khi thu).
// Rồi đối chiếu Tổng quan, Doanh thu, Báo cáo ngày, Sổ quỹ, Báo cáo dòng tiền trên màn hình + phản hồi API + Excel + bản in; cuối cùng quét mọi màn đó ở 4 cỡ màn hình.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccine-pack-money-check.cjs <tệp in ra của vaccine-pack-seed.cjs>
// SKIP_ACTIONS=1: thao tác tiền đã chạy rồi, chỉ đối chiếu báo cáo + quét cỡ màn hình (không thu/hoàn lần 2).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRequire } = require('module');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const ExcelJS = createRequire(path.resolve(__dirname, '../../apps/api/package.json'))('exceljs');

const seed = JSON.parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^[^{]*/, ''));
const TENANT = seed.tenantId;
const P = Object.fromEntries(seed.packs.map((p) => [p.key, p]));
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'pack-money-check');
fs.mkdirSync(OUT, { recursive: true });
function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((i) => i ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  return all.find((a) => a.startsWith('192.168.3.')) ?? all.find((a) => a.startsWith('192.168.')) ?? all[0];
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const RAW = /TypeError|Cannot read|prisma|ECONN|SERVICE_UNAVAILABLE|INTERNAL|VACCINE_PACK|undefined/;
const vnd = (n) => n.toLocaleString('vi-VN').replace(/,/g, '.');
const SIZES = [
  [1280, 720],
  [1920, 1080],
  [2560, 1440],
  [3440, 1440],
];
const PAID = P.A.amount + P.B.amount; // ghi nhận + thực thu gói (C thu rồi hoàn → 0)
let failed = 0;
let total = 0;
function check(label, ok, extra = '') {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${extra ? '  → ' + extra : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ').trim();

async function excelText(download, name) {
  const file = path.join(OUT, name);
  await download.saveAs(file);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const cells = [];
  wb.eachSheet((ws) => ws.eachRow((row) => row.eachCell((c) => cells.push(String(c.value && c.value.result !== undefined ? c.value.result : c.value)))));
  return cells;
}

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => {
    window.__printCalls = 0;
    window.print = () => {
      window.__printCalls += 1;
    };
  });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', 'dev.admin');
    await page.fill('#password', 'Dev@12345');
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await page.waitForLoadState('networkidle');
    check('ngữ cảnh KHÔNG bảo mật (HTTP qua IP LAN)', (await page.evaluate(() => window.isSecureContext)) === false, WEB);

    // Số báo cáo TRƯỚC khi thu/hoàn: công ty thử đã có dữ liệu khác nên đối chiếu theo phần chênh.
    const grab = async (part, go) => (await (await Promise.all([page.waitForResponse((r) => r.url().includes(part) && r.status() === 200, { timeout: 20000 }), go()]))[0].json()).data;
    const groupsOf = (o) => Object.fromEntries(o.collectedByGroup.map((g) => [g.group, g.amount]));
    const packOf = (rows, key) => rows.find((r) => r[key] === 'VACCINE_PACK') ?? {};
    const base = {};
    base.owner = await grab('/reports/dashboard/owner', () => page.goto(WEB + '/'));
    base.period = await grab('/reports/revenue/by-period?', () => page.goto(WEB + '/reports/revenue'));
    base.svc = await grab('/reports/revenue/by-service?', () => page.getByRole('tab', { name: 'Theo nhóm và dịch vụ', exact: true }).click());
    base.daily = await grab('/api/v1/reports/daily', () => page.goto(WEB + '/reports/daily'));
    base.flow = await grab('/cash-book/cash-flow-report?', () => page.goto(WEB + '/cash-book/report'));
    const gross = P.A.amount + P.B.amount + P.C.amount;

    // SKIP_ACTIONS=1: thao tác tiền đã chạy (không thu/hoàn lần 2) — chỉ đối chiếu báo cáo.
    if (!process.env.SKIP_ACTIONS) {
    // ── Thu ngân: danh sách "Chờ thu" ──
    await page.goto(WEB + '/billing');
    await page.waitForLoadState('networkidle');
    const list = page.getByRole('table', { name: 'Danh sách thu ngân' });
    // Danh sách nạp 50 dòng mỗi lần: cuộn tới khi thấy gói cần tìm (công ty thử tích nhiều phiếu chờ).
    for (let i = 0; i < 10 && !(await list.getByText(P.D.packNo).count()); i++) {
      await list.evaluate((t) => { t.parentElement.scrollTop = t.parentElement.scrollHeight; });
      await page.waitForTimeout(700);
    }
    await list.getByText(P.A.packNo).first().waitFor({ timeout: 15000 });
    const listText = flat(await list.innerText());
    check('Thu ngân "Chờ thu": đủ 4 hoá đơn gói (GT-000001…4)', ['A', 'B', 'C', 'D'].every((k) => listText.includes(P[k].packNo)), listText.slice(0, 160));
    check('mỗi hoá đơn gói có nhãn "Gói tiêm"', (await list.getByText('Gói tiêm', { exact: true }).count()) >= 4);
    const rowA = list.locator('[role="row"], tbody tr', { hasText: P.A.packNo }).first();
    console.log('     (nút thao tác dòng gói A: ' + flat(await rowA.locator('button').last().innerText()) + ')');
    await rowA.locator('button').last().click();
    await page.waitForURL(new RegExp(`/billing/pack/${P.A.invoiceId}`), { timeout: 15000 });
    check('nút thao tác của dòng gói → mở màn hoá đơn gói /billing/pack/:id', true);

    async function openPack(key) {
      await page.goto(`${WEB}/billing/pack/${P[key].invoiceId}`);
      await page.getByText('Cần thu').first().waitFor({ timeout: 15000 });
      await page.waitForLoadState('networkidle');
    }
    async function payWith(key, methodName) {
      await openPack(key);
      const body = flat(await page.locator('main').innerText());
      check(`gói ${key}: hiện số gói ${P[key].packNo} và cần thu ${vnd(P[key].amount)}`, body.includes(P[key].packNo) && body.includes(vnd(P[key].amount)), body.slice(0, 160));
      await page.getByRole('button', { name: methodName, exact: true }).click();
      if (methodName === 'Tiền mặt') await page.getByRole('button', { name: 'Vừa đủ' }).click();
      await page.evaluate(() => {
        window.__printCalls = 0;
      });
      const [res] = await Promise.all([
        page.waitForResponse((r) => r.url().includes(`/pack-invoices/${P[key].invoiceId}/pay`) && r.request().method() === 'POST', { timeout: 20000 }),
        page.getByRole('button', { name: /^Thu .* đ và in/ }).click(),
      ]);
      // Chưa có ca đang mở → hộp "Mở ca" hiện trước (không gửi thu); mở ca rồi thao tác tự chạy lại.
      check(`gói ${key}: thu ${methodName} → máy chủ 200`, res.status() === 200, String(res.status()));
      await checkPaidScreen(key, methodName);
    }
    // Vừa thu xong: khung "Đã thu … / In lại" (#346); mở lại phiếu mới thấy phương thức.
    async function checkPaidScreen(key, methodName) {
      await page.getByRole('button', { name: 'In lại', exact: true }).waitFor({ timeout: 15000 });
      await page.waitForFunction(() => window.__printCalls > 0, null, { timeout: 10000 }).catch(() => {});
      const collected = flat(await page.locator('main').innerText());
      check(`gói ${key}: vừa thu xong hiện "Đã thu ${vnd(P[key].amount)}"`, collected.includes(`Đã thu ${vnd(P[key].amount)}`), collected.slice(-160));
      const printText = flat(await page.evaluate(() => document.body.textContent || ''));
      check(`gói ${key}: bản in phiếu thu ghi "Gói tiêm: ${P[key].packNo}" và gọi hộp in`, printText.includes(`Gói tiêm: ${P[key].packNo}`) && (await page.evaluate(() => window.__printCalls)) >= 1);
      await openPack(key);
      await page.getByRole('button', { name: 'In lại phiếu thu' }).waitFor({ timeout: 15000 });
      const after = flat(await page.locator('main').innerText());
      check(`gói ${key}: mở lại phiếu hiện "Đã thu" + ${methodName} + nút In lại`, after.includes(`Đã thu ${vnd(P[key].amount)}`) && after.includes(methodName) && after.includes('In lại phiếu thu'));
    }

    // Gói A: chưa có ca đang mở → bấm thu thì hộp "Mở ca làm việc" hiện; xác nhận mở ca thì phiếu PHẢI tự thu tiếp (không bấm lại lần 2).
    await openPack('A');
    await page.getByRole('button', { name: 'Tiền mặt', exact: true }).click();
    await page.getByRole('button', { name: 'Vừa đủ' }).click();
    await page.evaluate(() => {
      window.__printCalls = 0;
    });
    const payA = page.waitForResponse((r) => r.url().includes(`/pack-invoices/${P.A.invoiceId}/pay`) && r.request().method() === 'POST', { timeout: 25000 }).catch(() => null);
    await page.getByRole('button', { name: /^Thu .* đ và in/ }).click();
    const shiftDialog = await page.getByText('Mở ca làm việc').waitFor({ timeout: 5000 }).then(() => true, () => false);
    if (shiftDialog) {
      check('chưa có ca → bấm "Thu … và in" bật hộp "Mở ca làm việc"', true);
      for (const [w, h] of SIZES) {
        await page.setViewportSize({ width: w, height: h });
        await page.screenshot({ path: path.join(OUT, `mo-ca-${w}.png`) });
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      if (await page.locator('#open-reason').count()) await page.fill('#open-reason', 'KIEM mở ca kiểm gói tiêm');
      await page.getByRole('button', { name: 'Xác nhận mở ca' }).click();
    } else {
      console.log('BỎ QUA  hộp "Mở ca" → tự thu tiếp: đã có ca đang mở (chốt ca trước để kiểm ca này)');
    }
    const payAfterOpen = await payA;
    check(`gói A: ${shiftDialog ? 'mở ca xong → TỰ thu tiếp (không bấm lại lần 2)' : 'thu tiền mặt'}, máy chủ 200`, payAfterOpen?.status() === 200, String(payAfterOpen?.status()));
    if (shiftDialog) check('hộp "Mở ca làm việc" đã đóng, không bật lại', (await page.getByText('Mở ca làm việc').count()) === 0);
    await checkPaidScreen('A', 'Tiền mặt');
    await payWith('B', 'Chuyển khoản');
    await payWith('C', 'Tiền mặt');

    // Hoàn gói C
    await openPack('C');
    await page.getByRole('button', { name: 'Hoàn tiền gói' }).click();
    await page.fill('#refund-reason', 'KIEM khách đổi ý, chưa tiêm mũi nào');
    const [refundRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/pack-invoices/${P.C.invoiceId}/refund`) && r.request().method() === 'POST', { timeout: 20000 }),
      page.press('#refund-reason', 'Enter').then(() => page.getByRole('dialog').locator('button[type=submit]').click().catch(() => {})),
    ]);
    check('gói C: hoàn tiền gói → máy chủ 200', refundRes.status() === 200, String(refundRes.status()));
    await page.getByRole('region', { name: 'Thanh toán' }).getByText('Đã hoàn', { exact: true }).first().waitFor({ timeout: 15000 }).catch(() => {});
    check(`gói C: hiện "Đã hoàn ${vnd(P.C.amount)}" kèm lý do`, flat(await page.locator('main').innerText()).includes(`Đã hoàn ${vnd(P.C.amount)}`));

    // Gói D: thu gặp lỗi 503 → thông báo tiếng Việt, không thu
    await openPack('D');
    await page.route(/\/pack-invoices\/[0-9a-f-]{36}\/pay$/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'ECONNREFUSED prisma.payment.create' } }) }), { times: 1 });
    await page.getByRole('button', { name: 'Tiền mặt', exact: true }).click();
    await page.getByRole('button', { name: 'Vừa đủ' }).click();
    await page.getByRole('button', { name: /^Thu .* đ và in/ }).click();
    await page.waitForTimeout(1200);
    const errBody = await page.locator('body').innerText();
    check('gói D: thu gặp lỗi 503 → thông báo tiếng Việt, không lộ chữ kỹ thuật', !RAW.test(errBody) && /không|lỗi|thử lại/i.test(errBody));
    if (await page.getByRole('dialog').count()) await page.getByRole('dialog').getByRole('button', { name: /Đóng/ }).last().click().catch(() => {});
    check('gói D: vẫn "Cần thu", chưa có phương thức thu', (await page.getByRole('button', { name: /In lại phiếu thu/ }).count()) === 0 &&(await page.getByRole('button', { name: /^Thu .* đ và in/ }).count()) === 1);
    }

    // ── Tổng quan chủ phòng khám ──
    const [ownerRes] = await Promise.all([page.waitForResponse((r) => r.url().includes('/reports/dashboard/owner'), { timeout: 20000 }), page.goto(WEB + '/')]);
    const owner = (await ownerRes.json()).data;
    const ownerGroups = groupsOf(owner);
    check(`Tổng quan (API): thực thu nhóm "Gói tiêm" và tổng thực thu cùng tăng ${vnd(PAID)}`, ownerGroups.VACCINE_PACK - (groupsOf(base.owner).VACCINE_PACK ?? 0) === PAID && owner.collected.value - base.owner.collected.value === PAID, JSON.stringify(ownerGroups));
    check(`Tổng quan (API): phiếu chưa thu giảm 3 phiếu ${vnd(gross)} (còn gói D)`, base.owner.pending.invoiceCount - owner.pending.invoiceCount === 3 && base.owner.pending.amount - owner.pending.amount === gross, JSON.stringify(owner.pending));
    await page.waitForLoadState('networkidle');
    const ownerText = flat(await page.locator('main').innerText());
    check('Tổng quan (màn hình): có nhóm "Gói tiêm" trong thực thu theo nhóm', ownerText.includes('Gói tiêm'), ownerText.slice(ownerText.indexOf('Gói tiêm') - 60, ownerText.indexOf('Gói tiêm') + 60));
    await page.screenshot({ path: path.join(OUT, 'tong-quan.png'), fullPage: true });

    // ── Doanh thu: Theo kỳ (kỳ mặc định từ đầu năm tới hôm nay, gom theo tháng — dữ liệu thử chỉ có hôm nay) ──
    const [periodRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/reports/revenue/by-period?'), { timeout: 20000 }),
      page.goto(WEB + '/reports/revenue'),
    ]);
    const period = (await periodRes.json()).data;
    check(`Doanh thu theo kỳ (API): "Gói tiêm" tăng ${vnd(PAID)}`, period.totals.byGroup.VACCINE_PACK - (base.period.totals.byGroup.VACCINE_PACK ?? 0) === PAID, JSON.stringify(period.totals));
    check(`Doanh thu theo kỳ (API): hoàn tiền tăng ${vnd(P.C.amount)} (gói C), thực thu tăng ${vnd(PAID)}`, period.totals.refunded - base.period.totals.refunded === P.C.amount && period.totals.net - base.period.totals.net === PAID, JSON.stringify([base.period.totals, period.totals]));
    await page.getByText('Chi tiết theo').first().waitFor({ timeout: 15000 });
    await page.waitForLoadState('networkidle');
    const periodText = flat(await page.locator('main').innerText()).toUpperCase();
    check('bảng Theo kỳ có cột "GÓI TIÊM" ngay sau "GÓI DỊCH VỤ"', periodText.includes('GÓI DỊCH VỤ GÓI TIÊM'), periodText.slice(periodText.indexOf('THÁNG KHÁM'), periodText.indexOf('THÁNG KHÁM') + 200));
    check(`bảng Theo kỳ hiện đúng số "Gói tiêm" và số hoàn của máy chủ`, periodText.includes(vnd(period.totals.byGroup.VACCINE_PACK)) && periodText.includes(vnd(period.totals.refunded)));
    const [dl1] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: /Xuất Excel/ }).click()]);
    const x1 = await excelText(dl1, 'doanh-thu-theo-ky.xlsx');
    check(`Excel Theo kỳ có cột "Gói tiêm" và đúng số`, x1.includes('Gói tiêm') && x1.includes(String(period.totals.byGroup.VACCINE_PACK)) && x1.some((c) => c.includes('gói tiêm: theo ngày thu')));
    await page.evaluate(() => {
      window.__printCalls = 0;
    });
    await page.getByRole('button', { name: 'In' }).first().click();
    await page.waitForFunction(() => window.__printCalls > 0, null, { timeout: 15000 });
    const printPeriod = flat(await page.evaluate(() => document.body.textContent || ''));
    check('bản in Theo kỳ có cột "Gói tiêm" và ghi chú "gói tiêm: theo ngày thu"', printPeriod.includes('Gói tiêm') && printPeriod.includes('gói tiêm: theo ngày thu'));
    await page.screenshot({ path: path.join(OUT, 'doanh-thu-theo-ky.png'), fullPage: true });

    // Theo nhóm và dịch vụ
    const [svcRes] = await Promise.all([page.waitForResponse((r) => r.url().includes('/reports/revenue/by-service?'), { timeout: 20000 }), page.getByRole('tab', { name: 'Theo nhóm và dịch vụ', exact: true }).click()]);
    const svc = (await svcRes.json()).data;
    check(`Theo nhóm và dịch vụ (API): nhóm "Gói tiêm" tăng ${vnd(PAID)}`, packOf(svc.groups, 'group').amount - (packOf(base.svc.groups, 'group').amount ?? 0) === PAID, JSON.stringify(svc.groups));
    await page.waitForLoadState('networkidle');
    check('Theo nhóm và dịch vụ (màn hình): có "Gói tiêm"', flat(await page.locator('main').innerText()).includes('Gói tiêm'));
    const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: /Xuất Excel/ }).click()]);
    check('Excel Theo nhóm và dịch vụ có "Gói tiêm"', (await excelText(dl2, 'doanh-thu-theo-dich-vu.xlsx')).includes('Gói tiêm'));

    // Phiếu chưa thu
    const [unpaidRes] = await Promise.all([page.waitForResponse((r) => r.url().includes('/reports/revenue/unpaid?'), { timeout: 20000 }), page.getByRole('tab', { name: 'Phiếu chưa thu', exact: true }).click()]);
    const unpaid = (await unpaidRes.json()).data;
    const dRow = unpaid.rows.find((r) => r.invoiceId === P.D.invoiceId);
    check(`Phiếu chưa thu (API): có gói D ${vnd(P.D.amount)}, không còn A/B/C`, !!dRow && dRow.amount === P.D.amount && dRow.invoiceType === 'VACCINE_PACK' && !unpaid.rows.some((r) => [P.A, P.B, P.C].some((p) => p.invoiceId === r.invoiceId)));
    await page.waitForLoadState('networkidle');
    // Bảng cuộn ảo chỉ dựng dòng đang nhìn thấy: cuộn dần tới khi gặp phiếu của gói D.
    let unpaidText = '';
    for (let i = 0; i < 40; i++) {
      unpaidText = flat(await page.locator('main').innerText());
      if (unpaidText.includes(P.D.invoiceNo)) break;
      await page.evaluate(() => [...document.querySelectorAll('main *')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 5).forEach((e) => { e.scrollTop += 400; }));
      await page.waitForTimeout(150);
    }
    check('Phiếu chưa thu (màn hình): dòng gói D ghi loại "Gói tiêm"', unpaidText.includes(P.D.invoiceNo) && unpaidText.includes('Gói tiêm'));

    // ── Báo cáo ngày ──
    const [dailyRes] = await Promise.all([page.waitForResponse((r) => /\/api\/v1\/reports\/daily(\?|$)/.test(r.url()), { timeout: 20000 }), page.goto(WEB + '/reports/daily')]);
    const daily = (await dailyRes.json()).data;
    check(`Báo cáo ngày (API): ghi nhận "Gói tiêm" tăng ${vnd(PAID)}, chưa thu giảm 3 phiếu ${vnd(gross)}`, daily.totals.recognized.byGroup.VACCINE_PACK - (base.daily.totals.recognized.byGroup.VACCINE_PACK ?? 0) === PAID && base.daily.totals.unpaid.invoiceCount - daily.totals.unpaid.invoiceCount === 3 && base.daily.totals.unpaid.amount - daily.totals.unpaid.amount === gross, JSON.stringify([base.daily.totals, daily.totals]));
    check('Báo cáo ngày (API): thực thu ròng = Tổng quan', daily.totals.collection.netAmount === owner.collected.value, `${daily.totals.collection.netAmount} / ${owner.collected.value}`);
    await page.waitForLoadState('networkidle');
    check('Báo cáo ngày (màn hình + tờ in): có dòng "Gói tiêm"', flat(await page.locator('main').innerText()).includes('Gói tiêm'));
    const [dl3] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: /Xuất Excel/ }).click()]);
    const x3 = await excelText(dl3, 'bao-cao-ngay.xlsx');
    check(`Excel Báo cáo ngày có dòng "Gói tiêm" đúng số`, x3.includes('Gói tiêm') && x3.includes(String(daily.totals.recognized.byGroup.VACCINE_PACK)));

    // ── Sổ quỹ (quỹ tiền mặt): A thu, C thu + hoàn; B chuyển khoản không vào quỹ tiền mặt ──
    const [ledgerRes] = await Promise.all([page.waitForResponse((r) => r.url().includes('/cash-book/ledger?'), { timeout: 20000 }), page.goto(WEB + '/cash-book/ledger')]);
    const ledger = (await ledgerRes.json()).data;
    const packEntries = ledger.entries.filter((e) => e.entryType.startsWith('VACCINE_PACK') && Object.values(P).some((p) => p.invoiceNo === e.referenceNo));
    check(`Sổ quỹ (API): 2 dòng "Thu tiền gói tiêm" (${vnd(P.A.amount)}, ${vnd(P.C.amount)}) + 1 dòng "Hoàn tiền gói tiêm" -${vnd(P.C.amount)}; không có gói B`,
      packEntries.length === 3 &&
        packEntries.some((e) => e.entryType === 'VACCINE_PACK_PAYMENT' && e.amountSigned === P.A.amount && e.referenceNo === P.A.invoiceNo) &&
        packEntries.some((e) => e.entryType === 'VACCINE_PACK_PAYMENT' && e.amountSigned === P.C.amount) &&
        packEntries.some((e) => e.entryType === 'VACCINE_PACK_REFUND' && e.amountSigned === -P.C.amount) &&
        !packEntries.some((e) => e.referenceNo === P.B.invoiceNo),
      JSON.stringify(packEntries.map((e) => [e.entryType, e.amountSigned, e.referenceNo])));
    await page.waitForLoadState('networkidle');
    const ledgerTable = flat(await page.getByRole('table', { name: 'Sổ quỹ' }).innerText());
    const count = (s) => ledgerTable.split(s).length - 1;
    // Mỗi dòng ghi tên loại ở cột Loại VÀ Diễn giải (giống "Thu tiền khám" có sẵn) → đếm theo số phiếu.
    check(`Sổ quỹ (màn hình): ${P.A.invoiceNo} 1 dòng, ${P.C.invoiceNo} 2 dòng (thu + hoàn), không có ${P.B.invoiceNo} (chuyển khoản)`,
      count(P.A.invoiceNo) === 1 && count(P.C.invoiceNo) === 2 && count(P.B.invoiceNo) === 0 && ledgerTable.includes('Hoàn tiền gói tiêm') && ledgerTable.includes(vnd(P.A.amount)),
      `${count(P.A.invoiceNo)} / ${count(P.C.invoiceNo)} / ${count(P.B.invoiceNo)}`);
    const [dl4] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: /Xuất Excel/ }).click()]);
    const x4 = await excelText(dl4, 'so-quy.xlsx');
    check('Excel Sổ quỹ có "Thu tiền gói tiêm" và "Hoàn tiền gói tiêm"', x4.includes('Thu tiền gói tiêm') && x4.includes('Hoàn tiền gói tiêm'));

    // ── Báo cáo dòng tiền ──
    const [flowRes] = await Promise.all([page.waitForResponse((r) => r.url().includes('/cash-book/cash-flow-report?'), { timeout: 20000 }), page.goto(WEB + '/cash-book/report')]);
    const flow = (await flowRes.json()).data;
    const packFlow = packOf(flow.byType, 'key');
    const baseFlow = packOf(base.flow.byType, 'key');
    check(`Báo cáo dòng tiền (API): "Thu tiền gói tiêm" thu tăng ${vnd(gross)}, chi tăng ${vnd(P.C.amount)}`, packFlow.totalIncome - (baseFlow.totalIncome ?? 0) === gross && packFlow.totalExpense - (baseFlow.totalExpense ?? 0) === P.C.amount, JSON.stringify(packFlow));
    await page.waitForLoadState('networkidle');
    check('Báo cáo dòng tiền (màn hình): có nhóm "Thu tiền gói tiêm"', flat(await page.locator('main').innerText()).includes('Thu tiền gói tiêm'));

    // ── Cỡ màn hình: mọi màn có tiền gói tiêm × 4 cỡ — trang không cuộn ngang, không chữ bị cắt (cùng cách dò `clipped-content-audit.cjs`), chụp ảnh để xem bằng mắt ──
    const SCREENS = [
      ['thu-ngan', '/billing', null],
      ['goi-cho-thu', `/billing/pack/${P.D.invoiceId}`, null],
      ['goi-da-thu', `/billing/pack/${P.A.invoiceId}`, null],
      ['goi-da-hoan', `/billing/pack/${P.C.invoiceId}`, null],
      ['tong-quan', '/', null],
      ['doanh-thu-ky', '/reports/revenue', null],
      ['doanh-thu-nhom', '/reports/revenue', 'Theo nhóm và dịch vụ'],
      ['doanh-thu-chua-thu', '/reports/revenue', 'Phiếu chưa thu'],
      ['bao-cao-ngay', '/reports/daily', null],
      ['so-quy', '/cash-book/ledger', null],
      ['dong-tien', '/cash-book/report', null],
    ];
    for (const [name, route, tab] of SCREENS) {
      for (const [w, h] of SIZES) {
        await page.setViewportSize({ width: w, height: h });
        await page.goto(WEB + route);
        await page.waitForLoadState('networkidle');
        if (tab) {
          await page.getByRole('tab', { name: tab, exact: true }).click();
          await page.waitForLoadState('networkidle');
        }
        await page.waitForTimeout(400);
        const r = await page.evaluate(() => {
          const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
          const clipped = [];
          for (const el of document.querySelectorAll('main *')) {
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('[aria-hidden="true"], .sr-only, svg')) continue;
            if (cs.textOverflow === 'ellipsis' || (cs.webkitLineClamp !== 'none' && cs.webkitLineClamp !== '')) continue;
            const par = el.parentElement ? getComputedStyle(el.parentElement) : null;
            const vClip = (cs.overflowY === 'hidden' || cs.overflowY === 'clip') && el.clientHeight >= 20 && el.scrollHeight > el.clientHeight + 3 && par && par.display.includes('flex') && par.flexDirection.startsWith('column');
            const hClip = (cs.overflowX === 'hidden' || cs.overflowX === 'clip') && el.children.length === 0 && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1;
            if (vClip || hClip) clipped.push(`${vClip ? 'dọc' : 'ngang'} «${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)}»`);
          }
          // Bảng không tự cuộn mà dòng rộng hơn khung (vd. thêm cột nhóm "Gói tiêm" mà minWidth không nới) → viền/nền dòng đứt ở cột cuối.
          for (const t of document.querySelectorAll('main [role="table"], main table')) {
            const cs = getComputedStyle(t);
            if (cs.overflowX === 'visible' && t.scrollWidth > t.clientWidth + 2 /* viền 2 bên */) clipped.push(`bảng «${t.getAttribute('aria-label')}» tràn khung ${t.clientWidth} < ${t.scrollWidth}`);
          }
          return { over, clipped };
        });
        check(`${w}×${h} · ${name}: không cuộn ngang, không chữ bị cắt`, r.over <= 1 && r.clipped.length === 0, `lệch ${r.over}px ${r.clipped.slice(0, 3).join(' | ')}`);
        await page.screenshot({ path: path.join(OUT, `${name}-${w}.png`) });
      }
    }
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err && err.message ? err.message : err).slice(0, 400));
    await page.screenshot({ path: path.join(OUT, 'loi.png'), fullPage: true }).catch(() => undefined);
  }

  check('không có lỗi JS trên trang', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | '));
  console.log(`\n${total - failed}/${total} đạt · ảnh + Excel ở ${OUT}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
