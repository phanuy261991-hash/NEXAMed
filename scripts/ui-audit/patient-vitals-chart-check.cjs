/* global require, process, console, window, document, getComputedStyle */
// KIỂM thẻ "Sinh hiệu theo lượt khám" ở hồ sơ bệnh nhân có chế độ Biểu đồ (docs/DECISIONS.md #319) trên Chrome thật: nút chuyển Bảng / Biểu đồ, chỉ tải dữ liệu khi bấm Biểu đồ,
// khoảng thời gian, đổi đại lượng, nút mắt mở lượt khám, In biểu đồ (media print + PDF + nhật ký in), rỗng/lỗi/trẻ em, người không có quyền (chỉ bảng), cỡ màn hình, đo font thật.
// Chạy: PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP>:4174 UI_AUDIT_PATIENT=<id bệnh nhân nhiều lần đo> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/patient-vitals-chart-check.cjs
// Mặc định dùng công ty thử "Hòa Hưng" (bác sĩ `bs.thanhphong`, lễ tân `letan.thuha`, mật khẩu HoaHung@2026).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:4173';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'patient-vitals-chart-check');
const USER = process.env.UI_AUDIT_USER || 'bs.thanhphong';
const NOPERM_USER = process.env.UI_AUDIT_NOPERM_USER || 'letan.thuha';
const PASS = process.env.UI_AUDIT_PASS || 'HoaHung@2026';
const PATIENT = process.env.UI_AUDIT_PATIENT;
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + String(detail).slice(0, 260) : ''}`);
}

async function login(page, user) {
  await page.goto(WEB + '/login');
  await page.fill('#username', user);
  await page.fill('#password', PASS);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
}
async function dismissRoomPicker(page) {
  const skip = page.getByRole('button', { name: 'Bỏ qua' });
  if (await skip.isVisible({ timeout: 3000 }).catch(() => false)) await skip.click();
}
async function waitLoaded(page, scope = 'section', timeout = 25000) {
  await page.waitForFunction((sel) => !document.querySelector(sel + ' [aria-busy="true"]'), scope, { timeout });
}

// Font Chrome THẬT SỰ vẽ (CDP CSS.getPlatformFontsForNode) cho mọi phần tử có chữ trong khung `scope`; phải là Be Vietnam Pro (docs/DECISIONS.md #314).
async function measureFonts(page, ctx, scope) {
  const items = await page.evaluate((sel) => {
    const root = document.querySelector(sel);
    const out = [];
    let i = 0;
    for (const el of root.querySelectorAll('*')) {
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      const field = (el.tagName === 'INPUT') && (el.value || el.placeholder);
      if (!own && !field) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      el.setAttribute('data-fa', String(i));
      out.push({ i, tag: el.tagName.toLowerCase(), text: (el.innerText || el.value || el.placeholder || '').replace(/s+/g, ' ').trim().slice(0, 28), family: cs.fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, ''), weight: cs.fontWeight, size: cs.fontSize });
      i++;
    }
    return out;
  }, scope);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { root } = await cdp.send('DOM.getDocument', { depth: 0 });
  const platform = {};
  for (const it of items) {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '[data-fa="' + it.i + '"]' });
    if (!nodeId) continue;
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    for (const fnt of fonts) (platform[fnt.familyName] ??= []).push(it.tag + ' "' + it.text + '"');
  }
  await cdp.detach();
  return { items, platform };
}



const trendUrl = /\/encounters\/by-patient\/[^/]+\/vital-trend/;
const card = (page) => page.getByRole('heading', { name: 'Sinh hiệu theo lượt khám' }).locator('xpath=ancestor::section[1]');

async function openProfile(page) {
  await page.goto(`${WEB}/patients/${PATIENT}`);
  await page.getByRole('heading', { name: 'Sinh hiệu theo lượt khám' }).waitFor({ timeout: 25000 });
  await dismissRoomPicker(page);
}

(async () => {
  if (!PATIENT) throw new Error('Thiếu UI_AUDIT_PATIENT (id bệnh nhân có nhiều lần đo sinh hiệu)');
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  let trendCalls = 0;
  let printLog = null;
  page.on('request', (r) => { if (trendUrl.test(r.url())) trendCalls += 1; });
  page.on('response', (r) => { if (/progress-print$/.test(r.url()) && r.request().method() === 'POST') printLog = r.status(); });
  await page.addInitScript(() => { window.__printCalls = 0; window.print = () => { window.__printCalls += 1; }; });
  try {
    await login(page, USER);
    await openProfile(page);
    // Tên bệnh nhân lấy từ trang (tiêu đề ẩn "Hồ sơ bệnh nhân <tên>") để kịch bản dùng được với mọi công ty.
    const patientName = ((await page.locator('h1').first().textContent()) || '').replace(/^Hồ sơ bệnh nhân\s*/, '').trim();
    const c = card(page);
    const toggle = c.getByRole('group', { name: 'Cách xem sinh hiệu' });
    check('có nút chuyển Bảng / Biểu đồ trong thẻ, mặc định đang ở Bảng', (await toggle.count()) === 1 && (await toggle.getByRole('button', { name: 'Bảng' }).getAttribute('aria-pressed')) === 'true' && (await toggle.getByRole('button', { name: 'Biểu đồ' }).getAttribute('aria-pressed')) === 'false');
    check('mở hồ sơ: bảng sinh hiệu hiện, CHƯA tải dữ liệu biểu đồ', (await c.locator('th', { hasText: /^ngày khám$/i }).count()) === 1 && trendCalls === 0, `vital-trend gọi ${trendCalls} lần`);
    check('chế độ Bảng không có khoảng thời gian / In biểu đồ', (await c.getByRole('button', { name: /In biểu đồ/ }).count()) === 0 && (await c.getByRole('group', { name: 'Khoảng thời gian' }).count()) === 0);
    await page.screenshot({ path: path.join(OUT, '01-bang.png') });

    // Biểu đồ
    await toggle.getByRole('button', { name: 'Biểu đồ' }).click();
    await c.locator('svg[aria-label^="Biểu đồ diễn biến"]').first().waitFor({ timeout: 20000 });
    check('bấm Biểu đồ: tải dữ liệu (1 lần), hiện 6 đại lượng + biểu đồ huyết áp + bảng các lần đo', trendCalls === 1 && (await c.locator('button[aria-pressed]').filter({ hasText: /lần đo/ }).count()) === 6 && (await c.getByRole('columnheader', { name: 'Tâm thu' }).count()) === 1, `gọi ${trendCalls}`);
    check('có khoảng 3 tháng / 12 tháng / Tất cả (mặc định 12 tháng) và nút In biểu đồ', (await c.getByRole('group', { name: 'Khoảng thời gian' }).getByRole('button', { name: '12 tháng' }).getAttribute('aria-pressed')) === 'true' && (await c.getByRole('button', { name: /In biểu đồ/ }).count()) === 1);
    const rows12 = await c.getByRole('table').first().getByRole('row').count();
    await c.getByRole('group', { name: 'Khoảng thời gian' }).getByRole('button', { name: '3 tháng' }).click();
    const rows3 = await c.getByRole('table').first().getByRole('row').count();
    await c.getByRole('group', { name: 'Khoảng thời gian' }).getByRole('button', { name: 'Tất cả' }).click();
    const rowsAll = await c.getByRole('table').first().getByRole('row').count();
    check('đổi khoảng 3 tháng / Tất cả: số dòng không giảm khi mở rộng', rows3 <= rows12 && rows12 <= rowsAll, `3m=${rows3} 12m=${rows12} all=${rowsAll}`);
    await c.getByRole('group', { name: 'Khoảng thời gian' }).getByRole('button', { name: '12 tháng' }).click();
    await c.locator('button[aria-pressed]').filter({ hasText: 'Mạch' }).first().click();
    check('chọn "Mạch": tiêu đề đổi, bảng bỏ cột Tâm thu', (await c.getByRole('heading', { name: /^Mạch/ }).count()) === 1 && (await c.getByRole('columnheader', { name: 'Tâm thu' }).count()) === 0);
    await page.screenshot({ path: path.join(OUT, '02-bieu-do.png') });

    // Nút mắt
    await c.getByRole('button', { name: 'Xem lượt khám' }).first().click();
    await page.waitForTimeout(1500);
    check('nút mắt mở lượt khám (hộp thoại) đè lên trang; Esc đóng', (await page.getByRole('dialog').count()) >= 1);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    check('đóng hộp lượt khám: về thẻ, vẫn ở chế độ Biểu đồ', (await page.getByRole('dialog').count()) === 0 && (await toggle.getByRole('button', { name: 'Biểu đồ' }).getAttribute('aria-pressed')) === 'true');

    // In
    await c.getByRole('button', { name: /In biểu đồ/ }).click();
    await page.waitForTimeout(900);
    check('bấm In: gọi hộp in + ghi nhật ký in (POST progress-print 2xx)', (await page.evaluate(() => window.__printCalls)) === 1 && printLog !== null && printLog < 300, `print=${await page.evaluate(() => window.__printCalls)} log=${printLog}`);
    const pv = await page.evaluate(() => {
      const doc = Array.from(document.body.children).find((el) => el.textContent && /DIỄN BIẾN SINH HIỆU/.test(el.textContent) && !el.getAttribute('role') && el.tagName !== 'MAIN' && !el.querySelector('#root'));
      return doc ? { sections: doc.querySelectorAll('section.break-inside-avoid').length, text: doc.textContent, sign: /Chữ ký|Người lập|Ký tên/i.test(doc.textContent) } : null;
    });
    check('bản in vẽ ra body: tiêu đề, người bệnh, "In lúc … bởi …", đủ 6 biểu đồ, không ô chữ ký', !!pv && pv.sections === 6 && pv.text.includes(patientName) && /Mã BN:/.test(pv.text) && /In lúc/.test(pv.text) && !pv.sign, pv && `${pv.sections} biểu đồ; ${pv.text.slice(0, 160)}`);
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
    fs.writeFileSync(path.join(OUT, 'ban-in-sinh-hieu.pdf'), pdf);
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    const hidden = await page.evaluate(() => {
      const heading = Array.from(document.querySelectorAll('h2')).find((h) => /Sinh hiệu theo lượt khám/.test(h.textContent));
      const tab = document.querySelector('button[aria-pressed]');
      return { headingVisible: heading ? getComputedStyle(heading).visibility !== 'hidden' : null, tabVisible: tab ? getComputedStyle(tab).visibility !== 'hidden' : null };
    });
    await page.emulateMedia({ media: 'screen' });
    check('in thật (media print): PDF 1–2 trang, nội dung hồ sơ trên màn hình không lọt vào bản in', pages >= 1 && pages <= 2 && hidden.headingVisible === false, `trang=${pages} ${JSON.stringify(hidden)}`);

    // Font thật
    const fonts = await measureFonts(page, ctx, 'section:has(h2)');
    const names = Object.keys(fonts.platform);
    const foreignOk = names.filter((n) => !n.startsWith('Be Vietnam Pro')).every((n) => fonts.platform[n].every((t) => /[▲▼]/.test(t)));
    check('font Chrome THẬT SỰ vẽ trong thẻ chỉ là Be Vietnam Pro (Regular/Medium)', fonts.items.every((x) => x.family === 'Be Vietnam Pro') && names.some((n) => n.startsWith('Be Vietnam Pro')) && foreignOk, names.join(', '));

    // Trở lại Bảng
    await toggle.getByRole('button', { name: 'Bảng' }).click();
    check('quay lại Bảng: bảng hiện, khoảng + In biểu đồ ẩn', (await c.locator('th', { hasText: /^ngày khám$/i }).count()) === 1 && (await c.getByRole('button', { name: /In biểu đồ/ }).count()) === 0);

    // Cỡ màn hình
    await toggle.getByRole('button', { name: 'Biểu đồ' }).click();
    for (const [w, h] of [[1280, 720], [1920, 1080], [768, 1024]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => ({ scrollX: document.documentElement.scrollWidth > document.documentElement.clientWidth }));
      check(`${w}×${h}: không cuộn ngang cả trang`, !m.scrollX);
      await page.screenshot({ path: path.join(OUT, `03-${w}.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // Trạng thái rỗng / 1 lần đo / trẻ em / lỗi / mất mạng: mỗi lần tải lại trang để bỏ bộ nhớ đệm
    const real = async (route, mutate) => { const r = await route.fetch(); const b = await r.json(); mutate(b.data); await route.fulfill({ response: r, json: b }); };
    async function openChart() { await openProfile(page); await card(page).getByRole('group', { name: 'Cách xem sinh hiệu' }).getByRole('button', { name: 'Biểu đồ' }).click(); await waitLoaded(page); }
    await page.route(trendUrl, (r) => real(r, (d) => { d.items = []; }));
    await openChart();
    check('rỗng: câu "Chưa có sinh hiệu nào để theo dõi diễn biến", không có In biểu đồ', /Chưa có sinh hiệu nào để theo dõi diễn biến/.test(await card(page).innerText()) && (await card(page).getByRole('button', { name: /In biểu đồ/ }).count()) === 0);
    await page.unroute(trendUrl);
    await page.route(trendUrl, (r) => real(r, (d) => { d.items = d.items.slice(0, 1); }));
    await openChart();
    await card(page).locator('button[aria-pressed]').filter({ hasText: 'Mạch' }).first().click();
    check('1 lần đo: câu "Mới có 1 lần đo … Cần ít nhất 2 lần đo"', /Mới có 1 lần đo[\s\S]*Cần ít nhất 2 lần đo/.test(await card(page).innerText()));
    await page.unroute(trendUrl);
    await page.route(trendUrl, (r) => real(r, (d) => { d.ranges = null; d.ageYears = 8; }));
    await openChart();
    const kid = await card(page).innerText();
    check('trẻ < 13 tuổi: không dải bình thường, không nhãn Cao/Thấp/Bình thường', /Chưa đánh giá Cao\/Thấp cho bệnh nhân dưới 13 tuổi/.test(kid) && !/Bình thường/.test(kid) && (await card(page).getByText(/^(Cao|Thấp)$/).count()) === 0);
    await page.unroute(trendUrl);
    await page.route(trendUrl, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'Internal server error stack trace' } }) }));
    await openChart();
    const err = await card(page).innerText();
    check('lỗi 500: khung lỗi tiếng Việt kèm "Thử lại", không lộ mã/thông điệp thô', /Thử lại/.test(err) && !/INTERNAL|stack trace|500/.test(err), err.replace(/\s+/g, ' ').slice(0, 160));
    await page.screenshot({ path: path.join(OUT, '04-loi-500.png') });
    await page.unroute(trendUrl);
    await card(page).getByRole('button', { name: 'Thử lại' }).click();
    await card(page).locator('svg[aria-label^="Biểu đồ diễn biến"]').first().waitFor({ timeout: 20000 }).catch(() => undefined);
    check('"Thử lại" sau khi máy chủ khoẻ lại: biểu đồ hiện ra', (await card(page).locator('svg[aria-label^="Biểu đồ diễn biến"]').count()) >= 1);
    await page.route(trendUrl, (r) => r.abort('internetdisconnected'));
    await openChart();
    const off = await card(page).innerText();
    check('mất mạng: khung lỗi tiếng Việt kèm "Thử lại", không lộ lỗi thô', /Thử lại/.test(off) && !/TypeError|Failed to fetch|NetworkError|undefined/.test(off), off.replace(/\s+/g, ' ').slice(0, 160));
    await page.unroute(trendUrl);
    check('không có lỗi JS trang', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | '));

    // Người không có quyền xem lâm sàng
    const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p2 = await ctx2.newPage();
    let calls2 = 0;
    p2.on('request', (r) => { if (trendUrl.test(r.url())) calls2 += 1; });
    await login(p2, NOPERM_USER);
    await p2.goto(`${WEB}/patients/${PATIENT}`);
    await p2.waitForTimeout(3500);
    const hasCard = (await p2.getByRole('heading', { name: 'Sinh hiệu theo lượt khám' }).count()) === 1;
    const sect = hasCard ? card(p2) : null;
    check(`${NOPERM_USER}: thẻ vẫn là bảng "Chỉ xem…", KHÔNG có nút chuyển và không gọi dữ liệu biểu đồ`, hasCard && (await sect.getByRole('group', { name: 'Cách xem sinh hiệu' }).count()) === 0 && /Chỉ xem/.test(await sect.innerText()) && calls2 === 0, hasCard ? `gọi ${calls2}` : 'không thấy thẻ (không vào được hồ sơ?)');
    const status = await p2.evaluate(async (id) => (await fetch(`/api/v1/encounters/by-patient/${id}/vital-trend`, { credentials: 'include' })).status, PATIENT);
    check(`${NOPERM_USER}: API vital-trend bị từ chối (401/403)`, status === 401 || status === 403, `status=${status}`);
    await ctx2.close();
  } catch (e) {
    check('kịch bản chạy hết không ngoại lệ', false, String(e.stack || e).slice(0, 500));
    await page.screenshot({ path: path.join(OUT, 'loi-kich-ban.png') }).catch(() => undefined);
  }
  await browser.close();
  const bad = results.filter((r) => !r).length;
  console.log(`\n${results.length - bad}/${results.length} đạt  (ảnh + PDF ở ${OUT})`);
  process.exit(bad === 0 ? 0 : 1);
})();
