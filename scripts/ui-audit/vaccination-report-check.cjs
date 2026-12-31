/* global require, process, console, window, document */
// KIỂM trang báo cáo "Tiêm chủng" (docs/DECISIONS.md #344) trên Chrome thật qua IP LAN (HTTP thường, #257). CHỈ ĐỌC: mọi lệnh ghi ngoài đăng nhập bị chặn.
// Gồm: menu, Trung tâm báo cáo, 4 tab với dữ liệu thật của công ty thử (KPI/bảng/Excel/In) rồi dữ liệu giả lập đúng mockup (nhiều chi nhánh, đủ badge), bộ lọc + "Đặt lại",
// cuộn tải thêm, tải thêm lỗi, lỗi 500/403, kỳ nhập sai, khổ in ngang, gói tắt, không quyền, 4 cỡ màn hình.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccination-report-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { sweepScreens } = require('./lib-screen-sweep.cjs');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5174';
const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'vaccination-report-check');
fs.mkdirSync(OUT, { recursive: true });
const RAW = /TypeError|Cannot read|prisma|ECONN|INTERNAL|undefined|NaN|\[object|FORBIDDEN|MODULE_NOT/;
const TABS = ['Mũi đã tiêm', 'Sổ tiêm chi tiết', 'Không tiêm và phản ứng', 'Gói và mũi đến hạn'];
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
const API = (p) => new RegExp(`/api/v1/reports/vaccination/${p}(\\?.*)?$`);

// ── Dữ liệu giả lập đúng số trong mockup ──
const head = { generatedAt: '2026-12-22T02:14:00.000Z', from: '2026-12-01', to: '2026-12-22', branchCount: 2 };
const vac = (n, name, d, pack, single) => ({ vaccineId: id(n), vaccineName: name, dose1: d[0], dose2: d[1], dose3: d[2], dose4Plus: d[3], pack, single, total: pack + single });
const DOSES = {
  ...head,
  summary: { pack: 80, single: 41, total: 121, patients: 74, previousTotal: 112, changePercent: 8, packPercent: 66.1, singlePercent: 33.9, dosesPerPatient: 1.6 },
  byVaccine: [
    vac(1, '6 trong 1', [9, 8, 6, 3], 22, 4), vac(2, 'Phế cầu', [8, 7, 5, 2], 19, 3), vac(3, 'Rota', [9, 8, 3, 0], 17, 3), vac(4, 'Cúm', [14, 6, 0, 0], 4, 16),
    vac(5, 'Viêm gan B', [5, 3, 2, 0], 4, 6), vac(6, 'Sởi, quai bị, rubella', [6, 2, 0, 0], 5, 3), vac(7, 'Thuỷ đậu', [5, 3, 0, 0], 4, 4), vac(8, 'Viêm não Nhật Bản', [4, 2, 1, 0], 5, 2),
  ],
  byAge: [['UNDER_2M', 5, 6, 5], ['M2_TO_12M', 34, 62, 51.2], ['M12_TO_24M', 15, 24, 19.8], ['Y2_TO_5Y', 11, 15, 12.4], ['Y6_TO_17Y', 4, 5, 4.1], ['FROM_18Y', 5, 9, 7.4]].map(([group, patients, doses, percent]) => ({ group, patients, doses, percent })),
  byBranch: [{ branchId: id(1), branchName: 'Quận 1', pack: 56, single: 26, total: 82 }, { branchId: id(2), branchName: 'Quận 7', pack: 24, single: 15, total: 39 }],
};
const REACTIONS = [null, 'NORMAL', 'MILD', 'SEVERE'];
const regRow = (i) => ({
  recordId: id(i), administeredAt: new Date(Date.UTC(2026, 11, 22, 1, 42) - i * 3_600_000).toISOString(), patientId: id(i), patientCode: `BN${String(412 - i).padStart(6, '0')}`, patientName: `Nguyễn Bảo An ${i}`, patientDob: '2026-06-14',
  vaccineName: i % 5 === 3 ? 'Sởi, quai bị, rubella' : 'Phế cầu', doseNo: (i % 3) + 1, productName: 'Prevenar 13', batchNo: `PC26-0${400 + i}`, expiryDate: '2027-08-31', kind: i % 3 === 2 ? 'SINGLE' : 'PACK', nurseName: 'Trần Thu Hà', branchName: 'Quận 1', reaction: REACTIONS[i % 4],
});
const REG_ALL = Array.from({ length: 121 }, (_, i) => regRow(i));
function registerPage(url) {
  const q = new URL(url).searchParams;
  const start = Number(q.get('cursor') || 0);
  const limit = Number(q.get('limit') || 50);
  const kind = q.get('kind');
  const rows = REG_ALL.filter((r) => (!kind || r.kind === kind) && (!q.get('q') || r.batchNo.includes(q.get('q'))));
  return { items: rows.slice(start, start + limit), nextCursor: start + limit < rows.length ? String(start + limit) : null, total: rows.length, generatedAt: head.generatedAt, branchCount: 2 };
}
const ng = (i, date, name, vaccineName, kind, reason, note, money, amount) => ({ orderItemId: id(i), date, patientId: id(i), patientCode: `BN0004${10 + i}`, patientName: name, vaccineName, doseNo: 1, kind, reason, note, money, amount, branchName: 'Quận 1' });
const NOT_GIVEN = {
  ...head,
  summary: { notGiven: 5, notGivenPercent: 5.5, pendingRefundAmount: 500000, pendingRefundCount: 2, administered: 121, mild: 4, mildPercent: 3.3, severe: 1, severePercent: 0.8, earlyLeave: 3 },
  reasons: [['FEVER', 1, 2, 3], ['POSTPONED', 1, 0, 1], ['REFUSED', 0, 1, 1], ['OTHER', 0, 0, 0]].map(([reason, pack, single, t]) => ({ reason, pack, single, total: t })),
  reactions: [['NORMAL', 114, 94.2], ['MILD', 4, 3.3], ['SEVERE', 1, 0.8], [null, 2, 1.7]].map(([reaction, doses, percent]) => ({ reaction, doses, percent })),
  notGivenItems: [
    ng(1, '2026-12-22', 'Ngô Hải Đăng', 'Cúm', 'SINGLE', 'FEVER', 'Đo 38,2°C', 'PENDING', 320000), ng(2, '2026-12-21', 'Mai Phương Linh', 'Viêm gan B', 'SINGLE', 'REFUSED', 'Muốn hỏi lại bác sĩ', 'PENDING', 180000),
    ng(3, '2026-12-18', 'Lý Hoàng Nam', '6 trong 1', 'PACK', 'POSTPONED', 'Đang uống kháng sinh', 'RETURNED_TO_PACK', null), ng(4, '2026-12-16', 'Đinh Gia Bảo', 'Cúm', 'SINGLE', 'FEVER', null, 'REFUNDED', 320000),
    ng(5, '2026-12-15', 'Đinh Gia Bảo', 'Cúm', 'SINGLE', 'FEVER', null, 'NOT_COLLECTED', 320000),
  ],
  reactionItems: [['MILD', 'Sưng đỏ nhẹ chỗ tiêm'], ['SEVERE', 'Nổi mề đay toàn thân, bác sĩ đã xử trí']].map(([reaction, note], i) => ({ recordId: id(i), date: '2026-12-21', patientId: id(i), patientCode: 'BN000371', patientName: 'Phạm Gia Hân', vaccineName: 'Cúm', doseNo: 2, batchNo: 'CU26-0921', reaction, note, branchName: 'Quận 7' })),
};
const due = (i, name, planned, daysLeft, appointmentDate, guardianName = 'Chị Hồng') => ({ packItemId: id(i), patientId: id(i), patientCode: `BN0002${10 + i}`, patientName: name, patientDob: '2026-02-03', guardianName, phone: '0900000214', vaccineName: i === 1 ? 'Sởi, quai bị, rubella' : 'Phế cầu', doseNo: 3, packName: 'Gói 0-12 tháng', plannedDate: planned, daysLeft, appointmentDate, branchName: 'Quận 1' });
const PACKS = {
  ...head, today: '2026-12-22', dueUntil: '2027-01-21',
  summary: { packs: 12, amount: 221600000, doses: 184, given: 32, remaining: 152, overdue: 2, upcoming: 2 },
  packs: [['Gói 0-12 tháng', 7, 115500000, 98, 21, 77], ['Gói 0-24 tháng', 4, 99200000, 80, 10, 70], ['Gói tiền học đường', 1, 6900000, 6, 1, 5]].map(([name, packs, amount, doses, given, remaining]) => ({ name, packs, amount, doses, given, remaining })),
  dueTotal: 4,
  dueItems: [due(0, 'Trương Mỹ Ánh', '2026-12-08', -14, null), due(1, 'Lâm Quốc Bảo', '2026-12-18', -4, '2026-12-24'), due(2, 'Lê Minh Khôi', '2026-12-22', 0, '2026-12-22', null), due(3, 'Dương Nhã Uyên', '2026-12-25', 3, null)],
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => {
    window.__print = 0;
    window.print = () => { window.__print += 1; window.__paper = document.querySelector('.print-area')?.cloneNode(true); window.__page = [...document.querySelectorAll('style')].filter((s) => s.textContent.includes('@page')).map((s) => s.textContent).join('\n'); };
  });
  const page = await ctx.newPage();
  const jsErrors = [];
  const blocked = [];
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
  const tab = async (name) => {
    await page.getByRole('tab', { name, exact: true }).click();
    await page.waitForTimeout(100);
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 30000 });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(250);
  };
  const reload = async () => {
    await page.getByRole('button', { name: 'Làm mới' }).click();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
  };
  const closeFailure = async () => {
    const f = page.locator('[aria-labelledby="system-failure-title"]');
    if (await f.first().waitFor({ timeout: 1500 }).then(() => true, () => false)) await f.getByRole('button', { name: /Đóng|Tải lại trang/ }).first().click().catch(() => {});
  };
  /** Bấm In, vẽ PDF bằng chính Chrome (đúng @page) rồi trả về khổ trang + chữ của bản in. */
  const print = async (name) => {
    await page.evaluate(() => { window.__print = 0; });
    await page.getByRole('button', { name: 'In', exact: true }).first().click();
    await page.waitForFunction(() => window.__print > 0, null, { timeout: 30000 });
    // Bản in tải đủ trang tự gỡ ngay khi hộp in đóng (ReportPrintAction): dựng lại bản sao giữ từ lúc in để đọc.
    await page.evaluate(() => { if (!document.querySelector('.print-area') && window.__paper) { const style = document.createElement('style'); style.textContent = window.__page; window.__paper.append(style); document.body.append(window.__paper); } });
    const pdf = await page.pdf({ path: path.join(OUT, `${name}.pdf`), preferCSSPageSize: true, printBackground: true });
    const box = /MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(pdf.toString('latin1'));
    const size = page.viewportSize();
    await page.emulateMedia({ media: 'print' });
    await page.setViewportSize(box && Number(box[1]) > Number(box[2]) ? { width: 1032, height: 794 } : { width: 703, height: 1123 });
    await page.screenshot({ path: path.join(OUT, `${name}.png`) });
    await page.emulateMedia({ media: null });
    await page.setViewportSize(size);
    return { landscape: box ? Number(box[1]) > Number(box[2]) : null, text: flat(await page.locator('.print-area').first().evaluate((e) => { const t = [...e.childNodes].filter((n) => n.nodeName !== 'STYLE').map((n) => n.textContent).join(''); if (e === window.__paper) e.remove(); return t; })) };
  };

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', process.env.UI_AUDIT_USER || 'dev.admin');
    await page.fill('#password', process.env.UI_AUDIT_PASS || 'Dev@12345');
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    check('ngữ cảnh không bảo mật (LAN HTTP)', (await page.evaluate(() => window.isSecureContext)) === false, WEB);

    // ── Menu + Trung tâm báo cáo ──
    await page.goto(WEB + '/reports');
    await page.getByRole('heading', { name: 'Trung tâm báo cáo' }).waitFor({ timeout: 20000 });
    await page.waitForLoadState('networkidle');
    const links = (await page.locator('aside a[href^="/reports"]').allInnerTexts()).map(flat);
    const obgyn = links.indexOf('Sản phụ khoa'); // chỉ hiện khi chi nhánh bật Sản phụ khoa
    if (obgyn >= 0) links.splice(obgyn, 1);
    const at = links.indexOf('Tiêm chủng');
    check('menu Báo cáo: "Tiêm chủng" ngay sau Chuyên môn, trước Thuốc và vật tư', at > 0 && links[at - 1] === 'Chuyên môn' && links[at + 1] === 'Thuốc và vật tư', links.join(' | '));
    const center = await main();
    check('Trung tâm báo cáo: đủ 4 mục tiêm chủng', ['Số mũi theo vắc-xin, thứ tự mũi, hình thức, nhóm tuổi', 'Từng mũi kèm số lô, hạn dùng, điều dưỡng, tình trạng sau tiêm', 'Lý do không tiêm, tiền chờ hoàn, phản ứng sau tiêm', 'Gói bán trong kỳ, mũi quá hạn và sắp đến hạn để gọi nhắc'].every((s) => center.includes(s)));

    // ── Dữ liệu thật của công ty thử ──
    await page.locator('aside a[href="/reports/vaccination"]').click();
    await page.getByRole('heading', { name: 'Tiêm chủng', level: 1 }).waitFor({ timeout: 20000 });
    check('đủ 4 tab đúng thứ tự', JSON.stringify((await page.getByRole('tab').allInnerTexts()).map(flat)) === JSON.stringify(TABS));
    const real = {};
    for (const [i, t] of TABS.entries()) {
      await tab(t);
      real[t] = await main();
      check(`dữ liệu thật · ${t}: hiện được, không chữ kỹ thuật, không khung lỗi`, !RAW.test(real[t]) && !real[t].includes('Thử lại'), real[t].slice(0, 300));
      await shot(`that-${i + 1}`);
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: 'Xuất Excel' }).click()]);
      const f = path.join(OUT, dl.suggestedFilename());
      await dl.saveAs(f);
      check(`dữ liệu thật · ${t}: tải Excel`, fs.statSync(f).size > 2000 && /^(mui-da-tiem|so-tiem-chung|khong-tiem-va-phan-ung|goi-va-mui-den-han)-/.test(dl.suggestedFilename()), dl.suggestedFilename());
    }
    const kpiDoses = /Mũi đã tiêm (\d+)/.exec(real[TABS[0]].split('Số lúc')[1] ?? '');
    const regDoses = /Sổ tiêm chủng ([\d.]+) mũi/.exec(real[TABS[1]]);
    console.log(`GHI CHÚ  dữ liệu thật: KPI ${kpiDoses?.[1]} mũi, sổ tiêm ${regDoses?.[1]} mũi`);
    check('dữ liệu thật: số mũi ở KPI = tổng của sổ tiêm', !!kpiDoses && kpiDoses[1] === regDoses?.[1]);

    // ── Dữ liệu giả lập đúng mockup ──
    let failMore = false;
    await page.route(API('doses'), (r) => r.fulfill(json(DOSES)));
    await page.route(API('not-given'), (r) => r.fulfill(json(NOT_GIVEN)));
    await page.route(API('packs'), (r) => r.fulfill(json(PACKS)));
    await page.route(API('register'), (r) => (failMore && /cursor=/.test(r.request().url()) ? r.fulfill(json({ code: 'INTERNAL', message: 'TypeError' }, 500)) : r.fulfill(json(registerPage(r.request().url())))));

    await tab(TABS[0]);
    await reload();
    let t = await main();
    check('Mũi đã tiêm: KPI đúng mockup', ['121 ▲ 8,0% so với kỳ trước', '74 Trung bình 1,6 mũi mỗi người', '80 66,1% tổng số mũi', '41 33,9% tổng số mũi'].every((s) => t.includes(s)), t.slice(0, 400));
    check('Mũi đã tiêm: 3 bảng, dòng tổng, dấu –', ['Theo vắc-xin và mũi', 'Theo nhóm tuổi', 'Theo chi nhánh', 'Tổng cộng 60 39 17 5 80 41 121', 'Tổng cộng 74 121 100%', 'Dưới 2 tháng 5 6 5,0%', 'Quận 7 24 15 39', 'Cúm 14 6 – – 4 16 20'].every((s) => t.includes(s)), t.slice(400, 1500));
    await shot('mock-1');
    await sweep('mock-1', 'Mũi đã tiêm');
    let p = await print('in-1');
    check('In Mũi đã tiêm: A4 dọc, đúng tiêu đề và dòng tóm tắt', p.landscape === false && ['Báo cáo mũi đã tiêm', 'Mũi đã tiêm: 121 · Người tiêm: 74 · Trong gói: 80 · Tiêm lẻ: 41', 'In lúc'].every((s) => p.text.includes(s)), `${p.landscape} ${p.text.slice(0, 200)}`);

    await tab(TABS[1]);
    await reload();
    t = await main();
    check('Sổ tiêm: dòng đủ cột và badge', ['121 mũi', '22/12/2026 08:42', 'BN000412 · 14/06/2026', 'Phế cầu, mũi 1 Prevenar 13', 'PC26-0400 HSD 31/08/2027', 'Trong gói', 'Tiêm lẻ', 'Trần Thu Hà Quận 1', 'Đang theo dõi', 'Bình thường', 'Phản ứng nhẹ', 'Cần xử lý'].every((s) => t.includes(s)), t.slice(0, 600));
    await shot('mock-2');
    await sweep('mock-2', 'Sổ tiêm');
    const scroller = page.locator('table[aria-label="Sổ tiêm chủng"]').locator('..');
    failMore = true;
    await scroller.evaluate((e) => e.scrollTo(0, e.scrollHeight));
    await page.getByText('Không tải thêm được').waitFor({ timeout: 30000 });
    check('Sổ tiêm: tải thêm lỗi vẫn giữ dòng cũ, có "Thử lại"', (await main()).includes('Nguyễn Bảo An 0') && (await page.getByRole('button', { name: 'Thử lại' }).count()) > 0);
    await closeFailure();
    failMore = false;
    await page.getByRole('button', { name: 'Thử lại' }).first().click();
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(400);
      await scroller.evaluate((e) => e.scrollTo(0, e.scrollHeight));
    }
    check('Sổ tiêm: cuộn tải đủ 121 dòng', (await page.locator('table[aria-label="Sổ tiêm chủng"] tr').count()) === 122);
    p = await print('in-2');
    check('In Sổ tiêm: A4 ngang, đủ 121 mũi, đủ cột', p.landscape === true && ['Sổ tiêm chủng', 'STTNgày giờBệnh nhânNgày sinhVắc-xin và mũiSố lôHạn dùngHình thứcĐiều dưỡngSau tiêm', 'Nguyễn Bảo An 120', 'Tổng 121 mũi'].every((s) => p.text.includes(s)), `${p.landscape} ${p.text.slice(0, 300)}`);
    await page.getByLabel('Tìm số lô, tên hoặc mã bệnh nhân').fill('PC26-0405');
    await page.waitForTimeout(900);
    check('Sổ tiêm: tìm số lô', (await main()).includes('Sổ tiêm chủng 1 mũi'));
    await page.getByLabel('Tìm số lô, tên hoặc mã bệnh nhân').fill('khong-co');
    await page.waitForTimeout(900);
    check('Sổ tiêm: không khớp → thông báo rõ', (await main()).includes('Không có mũi tiêm nào khớp bộ lọc'));
    await page.getByLabel('Tìm số lô, tên hoặc mã bệnh nhân').fill('');
    await page.getByRole('button', { name: /^Bộ lọc/ }).click();
    const dlg = page.getByRole('dialog', { name: 'Bộ lọc' });
    const filterText = flat(await dlg.innerText());
    check('Bộ lọc Sổ tiêm: Kỳ, Vắc-xin, Hình thức, Đặt lại', ['Kỳ', 'Tháng này', 'Tháng trước', 'Quý', 'Tuỳ chọn', 'Vắc-xin', 'Hình thức', 'Đặt lại', 'Xong'].every((s) => filterText.includes(s)), filterText);
    await dlg.locator('#vaccination-report-kind').click();
    await page.getByRole('option', { name: 'Tiêm lẻ' }).click();
    await page.waitForTimeout(500);
    await shot('bo-loc');
    check('Hình thức = Tiêm lẻ: lọc + chip', /Hình thức ?Tiêm lẻ/.test(await main()) && (await main()).includes('Sổ tiêm chủng 40 mũi'), (await main()).slice(0, 250));
    await dlg.getByRole('button', { name: 'Đặt lại' }).click();
    await page.waitForTimeout(500);
    check('Đặt lại: bỏ hết bộ lọc', (await main()).includes('Sổ tiêm chủng 121 mũi'));
    await dlg.getByRole('button', { name: 'Tuỳ chọn' }).click();
    await dlg.locator('#report-period-from').fill('30/12/2026');
    await dlg.locator('#report-period-to').fill('01/12/2026');
    await page.waitForTimeout(600);
    check('kỳ ngược → báo lỗi tiếng Việt', /trước hoặc bằng/.test(await main()), (await main()).slice(0, 300));
    await dlg.getByRole('button', { name: 'Tháng này' }).click();
    await dlg.getByRole('button', { name: 'Xong' }).click();

    await tab(TABS[2]);
    await reload();
    t = await main();
    check('Không tiêm: KPI', ['Không tiêm 5 5,5% số mũi chỉ định', '500.000 2 mũi tiêm lẻ đã thu tiền', '4 3,3% số mũi đã tiêm', '1 0,8% số mũi đã tiêm'].every((s) => t.includes(s)), t.slice(0, 500));
    check('Không tiêm: bảng, thứ tự lý do, badge tiền', ['3 người về sớm hơn giờ theo dõi', 'Sốt 1 2 3 Hoãn 1 – 1 Người nhà từ chối – 1 1 Khác – – –', 'Đang theo dõi 2 1,7%', 'Sốt Đo 38,2°C Chờ hoàn 320.000', 'Trả về gói –', 'Đã hoàn 320.000', 'Chưa thu tiền', 'Cần xử lý Nổi mề đay'].every((s) => t.includes(s)), t.slice(500, 1800));
    await shot('mock-3');
    await sweep('mock-3', 'Không tiêm và phản ứng');
    p = await print('in-3');
    check('In Không tiêm: đúng tiêu đề, có danh sách', ['Không tiêm và phản ứng sau tiêm', 'Ngô Hải Đăng', 'Nổi mề đay'].every((s) => p.text.includes(s)));

    await tab(TABS[3]);
    await reload();
    t = await main();
    check('Gói: KPI', ['12 Đã thu tiền', '221.600.000 Không tính gói đã hoàn', 'Tính đến hôm nay', 'Đến 21/01/2027'].every((s) => t.includes(s)), t.slice(0, 500));
    check('Gói: bảng gói + mũi cần gọi + badge', ['Theo ngày thu tiền', 'Tổng cộng 12 221.600.000 184 32 152', '2 quá hạn, 2 đến hạn trong 30 ngày', 'Chị Hồng 0900000214', 'Quá hạn 14 ngày Chưa có', 'Hôm nay', 'Còn 3 ngày', 'Đang hiện 4 trên 4 mũi'].every((s) => t.includes(s)), t.slice(500, 1800));
    await shot('mock-4');
    await sweep('mock-4', 'Gói tiêm');
    p = await print('in-4');
    check('In Gói: có người nhà + số điện thoại', ['Mũi cần gọi nhắc', 'Chị Hồng', '0900000214', 'Quá hạn 14 ngày'].every((s) => p.text.includes(s)));

    // ── Độ đậm chữ + cỡ màn hình ──
    for (const [w, hgt] of [[1280, 720], [1440, 900], [1920, 1080], [2560, 1440]]) {
      await page.setViewportSize({ width: w, height: hgt });
      for (const [i, name] of TABS.entries()) {
        await tab(name);
        const m = await page.evaluate(() => {
          const root = document.querySelector('main:last-of-type') ?? document.body;
          const cut = [...root.querySelectorAll('[role="cell"],[role="columnheader"],td,th')].filter((e) => e.offsetParent && !e.closest('.print-area') && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.slice(0, 30));
          const bold = [...root.querySelectorAll('*')].filter((e) => e.offsetParent && !e.closest('.print-area') && Number(getComputedStyle(e).fontWeight) > 600).length;
          return { over: document.documentElement.scrollWidth - window.innerWidth, cut: cut.slice(0, 4), bold };
        });
        check(`${w}×${hgt} · ${name}: không tràn, không cắt chữ, không quá đậm`, m.over <= 1 && m.cut.length === 0 && m.bold === 0, JSON.stringify(m));
        if (w !== 1440) await shot(`${w}-${i + 1}`);
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // ── Lỗi ──
    for (const [i, api] of ['doses', 'register', 'not-given', 'packs'].entries()) {
      await page.route(API(api), (r) => r.fulfill(json({ code: 'INTERNAL', message: 'TypeError: Cannot read prisma' }, 500)));
      await page.goto(`${WEB}/reports/vaccination?tab=${api}`);
      await page.getByRole('button', { name: 'Thử lại' }).first().waitFor({ timeout: 30000 });
      await closeFailure();
      const e = await main();
      check(`lỗi 500 · ${TABS[i]}: báo tiếng Việt + Thử lại`, !RAW.test(e), e.slice(0, 250));
    }

    // ── Gói tắt ──
    await page.route(/\/api\/v1\/clinic\/modules$/, (r) => r.fulfill(json({ enabled: [] })));
    await page.goto(WEB + '/reports/vaccination');
    await page.getByText('Chức năng này chưa được cấp cho phòng khám').waitFor({ timeout: 20000 });
    check('gói tắt: màn thông báo, menu ẩn', (await page.locator('aside a[href="/reports/vaccination"]').count()) === 0);
    await page.goto(WEB + '/reports');
    await page.getByRole('heading', { name: 'Trung tâm báo cáo' }).waitFor();
    await page.waitForLoadState('networkidle');
    check('gói tắt: Trung tâm báo cáo không có mục tiêm chủng', !(await main()).includes('Sổ tiêm chi tiết'));
    await page.unroute(/\/api\/v1\/clinic\/modules$/);

    // ── Không có quyền ──
    await page.route(/\/api\/v1\/(auth\/(me|refresh)|me)(\/.*)?(\?.*)?$/, async (r) => {
      const res = await r.fetch();
      const body = (await res.text()).replace(/"vaccination_report\.read"/g, '"khong_co.read"').replace(/"module":"vaccination_report"/g, '"module":"khong_co"');
      await r.fulfill({ response: res, body });
    });
    await page.goto(WEB + '/reports/vaccination');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    const denied = flat(await page.locator('body').innerText());
    check('không có quyền: màn thông báo tiếng Việt, menu ẩn', /không có quyền/i.test(denied) && (await page.locator('aside a[href="/reports/vaccination"]').count()) === 0, denied.slice(0, 200));
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err?.message ?? err).slice(0, 400));
    await shot('loi').catch(() => undefined);
  }
  check('không có lỗi JS', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | '));
  check('không có lệnh ghi nào phát ra', blocked.length === 0, blocked.slice(0, 3).join(' | '));
  console.log(`\n${total - failed}/${total} đạt · ảnh: ${OUT}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
