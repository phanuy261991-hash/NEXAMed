/* global require, process, console, window, document, getComputedStyle */
// KIỂM hai báo cáo "Mùa bệnh" (Báo cáo › Chuyên môn) và "Tỷ lệ quay lại" (Báo cáo › Bệnh nhân) — gói Nhi N7, docs/DECISIONS.md #352 — trên Chrome thật qua địa chỉ IP LAN (HTTP thường, #257).
// Gồm: tab đúng chỗ, dữ liệu thật, đối chiếu cộng dọc/ngang, dữ liệu giả lập đủ 12 tháng (so mockup), bấm hàng đổi biểu đồ, bộ lọc gửi đúng tham số, mặc định nhóm tuổi theo loại phòng khám,
// chưa có cùng kỳ, chưa đủ ngày theo dõi, Excel thật, In, lỗi 500, vài cỡ màn hình, phân quyền. CHỈ ĐỌC, không ghi dữ liệu.
// Chạy: PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/season-return-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5173';
const TENANT = process.env.UI_AUDIT_TENANT; // có thì ghi đè công ty trong config.json
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'season-return-check');
fs.mkdirSync(OUT, { recursive: true });
const FORBIDDEN = /TypeError|undefined|NaN|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|SERVICE_UNAVAILABLE|stack/;
const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
/** Trang cuộn trong khung riêng nên phải nới chiều cao cửa sổ mới chụp được trọn trang. */
async function shot(page, name) {
  const size = page.viewportSize();
  await page.setViewportSize({ width: size.width, height: 1650 });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  await page.setViewportSize(size);
}
const sum = (a) => a.reduce((s, v) => s + v, 0);
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

async function login(page, user, pass) {
  if (TENANT) await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  await page.goto(WEB + '/login');
  await page.fill('#username', user);
  await page.fill('#password', pass);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  await page.waitForLoadState('networkidle');
}

const NAMES = [
  ['J00-J06', 'Nhiễm trùng đường hô hấp trên cấp tính', [148, 131, 126, 98, 84, 79, 88, 104, 139, 162, 171, 142], 0.92],
  ['J20-J22', 'Nhiễm trùng đường hô hấp dưới cấp tính khác', [52, 44, 41, 33, 29, 31, 42, 58, 74, 83, 79, 56], 0.91],
  ['A00-A09', 'Bệnh truyền nhiễm đường ruột', [38, 35, 33, 39, 47, 52, 49, 41, 34, 30, 33, 29], 1.07],
  ['B00-B09', 'Nhiễm virus có đặc điểm tổn thương tại da và niêm mạc', [14, 18, 31, 58, 72, 49, 22, 19, 38, 57, 41, 17], 0.75],
  ['J09-J18', 'Cúm và viêm phổi', [31, 28, 24, 17, 13, 12, 15, 21, 29, 35, 38, 27], 0.9],
  ['A92-A99', 'Bệnh sốt virus và sốt xuất huyết virus do tiết túc truyền', [6, 4, 3, 4, 9, 17, 28, 34, 37, 31, 22, 9], 0.7],
  ['J40-J47', 'Bệnh đường hô hấp dưới mạn tính', [19, 16, 15, 12, 10, 9, 11, 14, 18, 22, 23, 17], 0.97],
  ['L20-L30', 'Viêm da và chàm', [16, 13, 12, 13, 15, 17, 18, 16, 14, 13, 14, 12], 0.95],
];
const YEAR = new Date().getFullYear();
const MONTHS = Array.from({ length: 12 }, (_, i) => `${YEAR}-${String(i + 1).padStart(2, '0')}`);

function mockSeason(state) {
  const counts = (months, factor) => {
    const previous = months.map((v) => Math.round(v * factor));
    const [total, before] = [sum(months), sum(previous)];
    return { months, previousMonths: state === 'NONE' ? null : previous, total, previousTotal: state === 'NONE' ? null : before, changePercent: state === 'FULL' ? pct(total - before, before) : null };
  };
  const rows = NAMES.map(([code, name, months, factor]) => ({ code, name, ...counts(months, factor) }));
  const other = { groupCount: 23, ...counts([70, 61, 64, 59, 60, 58, 63, 66, 71, 74, 72, 53], 0.96) };
  const all = [...rows, other];
  const months = MONTHS.map((_, i) => sum(all.map((r) => r.months[i])));
  const previousMonths = state === 'NONE' ? null : MONTHS.map((_, i) => sum(all.map((r) => r.previousMonths[i])));
  const total = sum(months);
  const previousTotal = previousMonths ? sum(previousMonths) : null;
  const totals = { months, previousMonths, total, previousTotal, changePercent: state === 'FULL' ? pct(total - previousTotal, previousTotal) : null };
  return {
    generatedAt: new Date().toISOString(), from: `${YEAR}-01-01`, to: `${YEAR}-12-25`, branchCount: 1, ageGroup: 'UNDER_16Y', groupBy: 'BLOCK', months: MONTHS,
    previous: { from: `${YEAR - 1}-01-01`, to: `${YEAR - 1}-12-25`, state, firstVisitDate: state === 'PARTIAL' ? `${YEAR - 1}-07-15` : state === 'NONE' ? `${YEAR}-01-05` : '2020-01-01' },
    summary: { visits: total, previousVisits: previousTotal, changePercent: totals.changePercent, withoutDiagnosis: 12, peakMonth: { month: `${YEAR}-10`, visits: months[9] }, topGroup: { name: rows[0].name, percent: pct(rows[0].total, total) }, fastestGroup: state === 'FULL' ? { name: rows[5].name, changePercent: rows[5].changePercent } : null },
    rows, other, totals,
  };
}

function mockReturn(windowDays) {
  const counts = (patients, matured, returned, scheduled) => {
    const [r, s] = [pct(returned, matured), pct(scheduled, matured)];
    return { patients, matured, returned, scheduled, self: returned - scheduled, returnedPercent: r, scheduledPercent: s, selfPercent: r === null ? null : Math.round((r - s) * 10) / 10 };
  };
  const ready = [[212, 112, 40], [186, 94, 33], [185, 101, 35], [169, 92, 30], [168, 90, 33], [165, 84, 30], [175, 96, 34], [180, 102, 34], [164, 91, 39]];
  const byMonth = MONTHS.map((month, i) => ({ month, ...(ready[i] ? counts(ready[i][0], ...ready[i]) : counts(250 + i, 0, 0, 0)) }));
  const total = (k) => sum(byMonth.map((m) => m[k]));
  const age = [['Dưới 2 tháng', 80, 57, 26], ['2 đến dưới 12 tháng', 337, 212, 81], ['1 đến dưới 6 tuổi', 754, 407, 142], ['6 đến dưới 12 tuổi', 321, 132, 44], ['12 đến dưới 16 tuổi', 112, 54, 15]];
  const disease = [[0, 545, 283, 88], [1, 225, 137, 63], [2, 176, 74, 24], [3, 144, 56, 17], [6, 80, 59, 34]];
  return {
    generatedAt: new Date().toISOString(), from: `${YEAR}-01-01`, to: `${YEAR}-12-25`, branchCount: 1, ageGroup: 'UNDER_16Y', windowDays,
    summary: counts(total('patients'), total('matured'), total('returned'), total('scheduled')), byMonth,
    byAge: age.map(([name, m, r, s], i) => ({ code: String(i), name, ...counts(m + 10, m, r, s) })),
    byDisease: disease.map(([i, m, r, s]) => ({ code: NAMES[i][0], name: NAMES[i][1], ...counts(m + 10, m, r, s) })),
    diseaseGroupCount: 14,
  };
}

const json = (data) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ data }) });
const SEASON_URL = /\/reports\/clinical\/season\?/;
const RETURN_URL = /\/reports\/patients\/return-rate\?/;

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => {
    window.__printCalls = 0;
    window.print = () => { window.__printCalls += 1; };
  });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  const requests = [];
  page.on('request', (r) => { if (SEASON_URL.test(r.url()) || RETURN_URL.test(r.url())) requests.push(new URL(r.url()).searchParams); });
  const kpi = (name) => page.getByRole('group', { name });
  // Chờ ĐÚNG phản hồi rồi chờ vẽ lại: `networkidle` trả về ngay khi yêu cầu chưa kịp gửi, đọc bảng sẽ ra số cũ.
  const refresh = async () => {
    await Promise.all([page.waitForResponse((r) => SEASON_URL.test(r.url()) || RETURN_URL.test(r.url())), page.getByRole('button', { name: 'Làm mới' }).click()]);
    await page.waitForTimeout(400);
  };
  const openFilter = () => page.getByRole('button', { name: /^Bộ lọc/ }).first().click();
  const settle = async (name) => { await kpi(name).or(page.locator('h2:has-text("Không có")')).first().waitFor({ timeout: 20000 }); await page.waitForLoadState('networkidle'); };

  try {
    await login(page, process.env.UI_AUDIT_USER || 'dev.admin', process.env.UI_AUDIT_PASS || 'Dev@12345');
    check('ngữ cảnh KHÔNG bảo mật (mô hình on-prem LAN HTTP)', (await page.evaluate(() => window.isSecureContext)) === false, WEB);

    // ── Mùa bệnh, dữ liệu thật ──
    const seasonResponse = page.waitForResponse((r) => SEASON_URL.test(r.url()));
    await page.goto(WEB + '/reports/clinical?tab=season');
    const real = (await (await seasonResponse).json()).data;
    await settle('Số liệu mùa bệnh');
    const tabs = (await page.getByRole('tab').allInnerTexts()).map((t) => t.trim());
    check('tab "Mùa bệnh" ngay sau "Cơ cấu chẩn đoán ICD-10"', tabs[0] === 'Cơ cấu chẩn đoán ICD-10' && tabs[1] === 'Mùa bệnh', tabs.join(' | '));
    check('mở sẵn kỳ Năm nay', requests[0].get('from') === `${YEAR}-01-01`, requests[0].toString());
    const fits = (r) => sum(r.months) === r.total;
    check('dữ liệu thật: cộng ngang và cộng dọc khớp', [...real.rows, real.totals, ...(real.other ? [real.other] : [])].every(fits) && sum(real.rows.map((r) => r.total)) + (real.other ? real.other.total : 0) === real.totals.total && real.totals.total === real.summary.visits, `${real.summary.visits} lượt, ${real.rows.length} nhóm`);
    await shot(page, '1-mua-benh-that');
    const [seasonFile] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Xuất Excel' }).click()]);
    check('Mùa bệnh: tải được Excel thật', /^mua-benh-.*\.xlsx$/.test(seasonFile.suggestedFilename()) && fs.statSync(await seasonFile.path()).size > 4000, seasonFile.suggestedFilename());

    // ── Mùa bệnh, đủ 12 tháng ──
    let state = 'FULL';
    await page.route(SEASON_URL, (route) => route.fulfill(json(mockSeason(state))));
    await refresh();
    const table = page.getByRole('table', { name: 'Lượt khám theo tháng' });
    check('bảng 8 nhóm + "Nhóm khác" + dòng Cộng, 12 cột tháng', (await table.locator('tbody tr').count()) === 9 && (await table.locator('tfoot tr').count()) === 1 && (await table.locator('thead th').count()) === 16);
    const colors = await table.locator('tbody tr').first().locator('td').evaluateAll((tds) => tds.slice(0, 12).map((td) => getComputedStyle(td).backgroundColor));
    check('tô 5 bậc theo hàng: tháng 11 đậm nhất, tháng 6 trắng', colors[5] === 'rgb(255, 255, 255)' && new Set(colors).size >= 4 && colors[10] !== colors[5], `${new Set(colors).size} màu`);
    check('mở sẵn biểu đồ của nhóm nhiều nhất', (await page.getByRole('heading', { name: NAMES[0][1], level: 2 }).count()) === 1);
    await table.getByRole('button', { name: NAMES[3][1] }).click();
    check('bấm một hàng thì biểu đồ đổi theo, hàng được đánh dấu', (await page.getByRole('heading', { name: NAMES[3][1], level: 2 }).count()) === 1 && (await table.getByRole('button', { name: NAMES[3][1] }).getAttribute('aria-pressed')) === 'true');
    check('biểu đồ có hai đường và nhãn đỉnh 72 lượt', (await page.locator('svg[role="img"] > path').count()) === 2 && (await page.locator('svg[role="img"] >> text=72 lượt').count()) >= 1);
    check('ghi chú số lượt chưa có chẩn đoán', (await page.getByText('Chưa tính 12 lượt').count()) === 1);
    await shot(page, '2-mua-benh-du');
    await page.getByRole('button', { name: 'In', exact: true }).click();
    await page.waitForFunction(() => window.__printCalls > 0, undefined, { timeout: 15000 });
    check('Mùa bệnh: in được', true);
    await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: path.join(OUT, 'mua-benh.pdf'), preferCSSPageSize: true, printBackground: true }).catch(() => undefined);
    await page.emulateMedia({ media: null });
    state = 'NONE';
    await refresh();
    check('chưa có cùng kỳ: cột hiện "—", biểu đồ một đường', (await table.locator('tfoot td').nth(13).innerText()) === '—' && (await page.locator('svg[role="img"] > path').count()) === 1);
    state = 'PARTIAL';
    await refresh();
    check('năm trước chưa đủ kỳ: có ghi chú ngày bắt đầu, không có % thay đổi', (await page.getByText(`15/07/${YEAR - 1}`).count()) >= 1 && (await table.locator('tfoot td').nth(14).innerText()) === '—');
    state = 'FULL';
    await refresh();

    // ── Bộ lọc ──
    await openFilter();
    const box = page.getByRole('dialog', { name: 'Bộ lọc' });
    const kinds = (await box.getByRole('group', { name: 'Kỳ của báo cáo' }).getByRole('button').allInnerTexts()).join('|');
    check('các kỳ: Năm nay, Năm trước, 12 tháng gần nhất, Tuỳ chọn', kinds === 'Năm nay|Năm trước|12 tháng gần nhất|Tuỳ chọn', kinds);
    await box.getByRole('button', { name: 'Năm trước' }).click();
    await box.getByRole('button', { name: 'Từng mã bệnh' }).click();
    await box.locator('#report-age-group').click();
    await page.getByRole('option', { name: '2 đến dưới 12 tháng' }).click();
    await page.waitForLoadState('networkidle');
    const sent = requests.at(-1);
    check('đổi bộ lọc gửi đúng tham số', sent.get('from') === `${YEAR - 1}-01-01` && sent.get('to') === `${YEAR - 1}-12-31` && sent.get('groupBy') === 'CODE' && sent.get('ageGroup') === 'M2_TO_12M', sent.toString());
    await page.screenshot({ path: path.join(OUT, '3-bo-loc-mua-benh.png') });
    const kindTops = await box.getByRole('group', { name: 'Kỳ của báo cáo' }).getByRole('button').evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size);
    check('bốn nút kỳ nằm trên một dòng', kindTops === 1);
    await box.getByRole('button', { name: 'Đặt lại' }).click();
    await box.getByRole('button', { name: 'Xong' }).click();
    check('"Đặt lại" trả về Năm nay, Nhóm bệnh', (await page.getByLabel('Bộ lọc đang bật').innerText()).includes(`01/01/${YEAR}`) && !(await page.getByLabel('Bộ lọc đang bật').innerText()).includes('Từng mã'));

    // ── Cỡ màn hình ──
    for (const [w, h] of [[1280, 720], [768, 1024], [1920, 1080], [2560, 1440]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const cut = w < 1280 ? [] : await page.evaluate(() => [...document.querySelectorAll('.scroll-hover')].filter((e) => e.querySelector('table, [role="table"]') && e.scrollWidth > e.clientWidth + 1).map((e) => e.scrollWidth - e.clientWidth));
      const fontPx = await page.evaluate(() => { const t = document.querySelector('svg[role="img"] text'); return t.getBoundingClientRect().height; });
      check(`Mùa bệnh ${w}×${h}: trang không cuộn ngang, bảng không bị cắt cột, chữ biểu đồ đúng cỡ`, over <= 1 && cut.length === 0 && fontPx > 11 && fontPx < 22, `lệch ${over}px, cắt ${cut.join(',') || 0}, chữ cao ${Math.round(fontPx)}px`);
      if (w !== 1920) await shot(page, `4-mua-benh-${w}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // ── Lỗi máy chủ ──
    await page.unroute(SEASON_URL);
    await page.route(SEASON_URL, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'Internal Server Error TypeError' } }) }));
    await page.getByRole('button', { name: 'Làm mới' }).click();
    await page.getByRole('button', { name: 'Thử lại' }).waitFor({ timeout: 15000 });
    check('lỗi 500 → thông báo tiếng Việt có "Thử lại", không lộ chữ kỹ thuật', !FORBIDDEN.test(await page.locator('body').innerText()));
    await page.unroute(SEASON_URL);

    // ── Tỷ lệ quay lại, dữ liệu thật ──
    const returnResponse = page.waitForResponse((r) => RETURN_URL.test(r.url()));
    await page.goto(WEB + '/reports/patients?tab=return-rate');
    const rr = (await (await returnResponse).json()).data;
    await settle('Số liệu tỷ lệ quay lại');
    const patientTabs = (await page.getByRole('tab').allInnerTexts()).map((t) => t.trim());
    check('tab "Tỷ lệ quay lại" ngay sau "Bệnh nhân mới và cũ"', patientTabs[1] === 'Tỷ lệ quay lại', patientTabs.join(' | '));
    check('mặc định 90 ngày, chip luôn hiện', requests.at(-1).get('windowDays') === '90' && (await page.getByLabel('Bộ lọc đang bật').innerText()).includes('90 ngày'));
    const add = (rows, k) => sum(rows.map((r) => r[k]));
    check('dữ liệu thật: cộng theo tháng và theo tuổi khớp tổng', ['patients', 'matured', 'returned', 'scheduled', 'self'].every((k) => add(rr.byMonth, k) === rr.summary[k] && add(rr.byAge, k) === rr.summary[k]) && rr.summary.scheduled + rr.summary.self === rr.summary.returned, JSON.stringify(rr.summary));
    await shot(page, '5-quay-lai-that');
    const [returnFile] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Xuất Excel' }).click()]);
    check('Tỷ lệ quay lại: tải được Excel thật', /^ty-le-quay-lai-.*\.xlsx$/.test(returnFile.suggestedFilename()) && fs.statSync(await returnFile.path()).size > 4000, returnFile.suggestedFilename());

    // ── Tỷ lệ quay lại, đủ dữ liệu ──
    await page.route(RETURN_URL, (route) => route.fulfill(json(mockReturn(Number(new URL(route.request().url()).searchParams.get('windowDays'))))));
    await refresh();
    const chart = page.getByRole('img', { name: 'Tỷ lệ quay lại theo tháng' });
    check('9 tháng có cột, 3 tháng cuối ghi "chưa đủ 90 ngày"', (await chart.locator('path').count()) === 18 && (await chart.locator('text=chưa đủ').count()) === 3);
    check('bảng theo tuổi và theo bệnh 5 dòng', (await page.getByRole('table', { name: 'Theo nhóm tuổi' }).getByRole('row').count()) === 6 && (await page.getByRole('table', { name: 'Theo bệnh của lượt khám đầu' }).getByRole('row').count()) === 6);
    await shot(page, '6-quay-lai-du');
    await page.evaluate(() => { window.__printCalls = 0; });
    await page.getByRole('button', { name: 'In', exact: true }).click();
    await page.waitForFunction(() => window.__printCalls > 0, undefined, { timeout: 15000 });
    check('Tỷ lệ quay lại: in được', true);
    await page.emulateMedia({ media: 'print' });
    await page.pdf({ path: path.join(OUT, 'quay-lai.pdf'), preferCSSPageSize: true, printBackground: true }).catch(() => undefined);
    await page.emulateMedia({ media: null });
    await openFilter();
    await box.getByRole('button', { name: '180 ngày' }).click();
    await page.waitForLoadState('networkidle');
    check('đổi sang 180 ngày: gửi đúng và đầu bảng đổi theo', requests.at(-1).get('windowDays') === '180' && (await page.getByRole('columnheader', { name: 'Đủ 180 ngày' }).count()) === 2);
    await page.screenshot({ path: path.join(OUT, '7-bo-loc-quay-lai.png') });
    await box.getByRole('button', { name: 'Tuỳ chọn' }).click();
    await box.locator('#report-period-from').fill('30/09/2026');
    await box.locator('#report-period-to').fill('01/09/2026');
    await box.locator('#report-period-to').press('Tab');
    check('kỳ ngược báo lỗi tiếng Việt', /trước hoặc bằng/.test(await page.getByRole('alert').first().innerText()));
    await box.getByRole('button', { name: 'Đặt lại' }).click();
    await box.getByRole('button', { name: 'Xong' }).click();
    for (const [w, h] of [[1280, 720], [1440, 900], [768, 1024], [2560, 1440]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      const cut = w < 1280 ? [] : await page.evaluate(() => [...document.querySelectorAll('.scroll-hover')].filter((e) => e.querySelector('table, [role="table"]') && e.scrollWidth > e.clientWidth + 1).map((e) => e.scrollWidth - e.clientWidth));
      const fontPx = await page.evaluate(() => { const t = document.querySelector('svg[role="img"] text'); return t.getBoundingClientRect().height; });
      check(`Tỷ lệ quay lại ${w}×${h}: trang không cuộn ngang, bảng không bị cắt cột, chữ biểu đồ đúng cỡ`, over <= 1 && cut.length === 0 && fontPx > 11 && fontPx < 22, `lệch ${over}px, cắt ${cut.join(',') || 0}, chữ cao ${Math.round(fontPx)}px`);
      await shot(page, `8-quay-lai-${w}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // ── Nhóm tuổi mở sẵn theo loại phòng khám ──
    for (const [specialty, expected] of [['pediatric', 'UNDER_16Y'], ['general', 'ALL']]) {
      const auth = /\/api\/v1\/auth\//;
      await page.route(auth, async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: (await response.text()).replace(/"enabledSpecialties":\[[^\]]*\]/g, `"enabledSpecialties":["${specialty}"]`) });
      });
      await page.goto(WEB + '/reports/patients?tab=return-rate');
      await settle('Số liệu tỷ lệ quay lại');
      check(`chi nhánh ${specialty}: mở sẵn ${expected}`, requests.at(-1).get('ageGroup') === expected, requests.at(-1).get('ageGroup'));
      await page.unroute(auth);
    }

    // ── Trung tâm báo cáo ──
    await page.goto(WEB + '/reports');
    await page.waitForLoadState('networkidle');
    const center = await page.locator('body').innerText();
    check('Trung tâm báo cáo có "Mùa bệnh" và "Tỷ lệ quay lại"', center.includes('Mùa bệnh') && center.includes('Tỷ lệ quay lại'));
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err && err.message ? err.message : err).slice(0, 400));
    await page.screenshot({ path: path.join(OUT, 'loi.png') }).catch(() => undefined);
  }

  for (const user of ['rl.receptionist', 'rl.doctor']) {
    const p = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    try {
      await login(p, user, '12345678');
      for (const url of ['/reports/clinical?tab=season', '/reports/patients?tab=return-rate']) {
        await p.goto(WEB + url);
        await p.waitForLoadState('networkidle');
        check(`${user}: không mở được ${url}`, /không có quyền/i.test(await p.locator('body').innerText()));
      }
    } catch (e) {
      check(`${user}: kiểm quyền`, false, String(e.message).slice(0, 200));
    } finally {
      await p.context().close();
    }
  }
  check('không có lỗi JS trên trang', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | '));
  const ok = results.filter(Boolean).length;
  console.log(`\n${ok}/${results.length} ${ok === results.length ? 'TẤT CẢ ĐẠT' : 'CÓ LỖI'}`);
  await browser.close();
  process.exit(ok === results.length ? 0 : 1);
})();
