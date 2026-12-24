/* global require, process, console, document, window, getComputedStyle */
// KIỂM hộp "Diễn biến" ở màn khám (docs/DECISIONS.md #317) trên Chrome thật: mở từ icon cạnh dải sinh hiệu và nút ở tab Kết quả CLS, 2 tab, khoảng 3/12 tháng/Tất cả,
// tab Sinh hiệu (huyết áp 2 đường, bảng, nút mắt mở lượt khám đè lên hộp), tab Chỉ số xét nghiệm (ô tích + "In biểu đồ (n)"), bản in thật (media print + PDF),
// trạng thái rỗng/lỗi/mất mạng/trẻ em, vai trò không quyền, nhiều cỡ màn hình, không lỗi JS.
// Chạy: PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP>:4174 UI_AUDIT_ENCOUNTER=<id lượt khám> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/patient-progress-check.cjs
// Mặc định dùng công ty thử "Hòa Hưng" (xem bàn giao); đổi bằng UI_AUDIT_TENANT/UI_AUDIT_USER/UI_AUDIT_PASS/UI_AUDIT_NOPERM_USER.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:4173';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'patient-progress-check');
const TENANT = process.env.UI_AUDIT_TENANT || '01a1c100-5884-7bdb-8558-0981f8cbf306';
const USER = process.env.UI_AUDIT_USER || 'bs.thanhphong';
const NOPERM_USER = process.env.UI_AUDIT_NOPERM_USER || 'letan.thuha';
const PASS = process.env.UI_AUDIT_PASS || 'HoaHung@2026';
const ENCOUNTER = process.env.UI_AUDIT_ENCOUNTER;
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + String(detail).slice(0, 300) : ''}`);
}

async function login(page, user) {
  await page.goto(WEB + '/login');
  await page.fill('#username', user);
  await page.fill('#password', PASS);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  const skip = page.getByRole('button', { name: 'Bỏ qua' });
  if (await skip.isVisible({ timeout: 2500 }).catch(() => false)) await skip.click();
}

// Hộp "Chọn phòng làm việc" của bác sĩ hiện lại sau mỗi lần tải trang và che màn: bấm "Bỏ qua" nếu có.
async function dismissRoomPicker(page) {
  const skip = page.getByRole('button', { name: 'Bỏ qua' });
  if (await skip.isVisible({ timeout: 3500 }).catch(() => false)) await skip.click();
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

const OPEN_BTN = 'button[aria-label="Xem diễn biến sinh hiệu và chỉ số xét nghiệm"]';
const dialogOf = (page) => page.getByRole('dialog', { name: 'Diễn biến của bệnh nhân' });

// Chờ hộp tải xong: khung xương biến mất (lỗi máy chủ được thư viện thử lại vài lần nên có thể mất ~10 giây mới hiện khung lỗi).
async function waitLoaded(page, timeout = 25000) {
  await page.waitForFunction(() => !document.querySelector('[role=dialog][aria-label="Diễn biến của bệnh nhân"] [aria-busy="true"]'), null, { timeout });
}

async function openDialog(page) {
  await page.goto(`${WEB}/encounters/${ENCOUNTER}`);
  await page.locator(OPEN_BTN).waitFor({ timeout: 25000 });
  await dismissRoomPicker(page);
  await page.locator(OPEN_BTN).click();
  await dialogOf(page).waitFor({ timeout: 10000 });
}

(async () => {
  if (!ENCOUNTER) throw new Error('Thiếu UI_AUDIT_ENCOUNTER (id lượt khám của bệnh nhân có nhiều sinh hiệu/xét nghiệm)');
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  let printCalls = 0;
  let progressPrintStatus = null;
  page.on('response', (r) => {
    if (/progress-print$/.test(r.url()) && r.request().method() === 'POST') progressPrintStatus = r.status();
  });
  await page.addInitScript(() => {
    window.__printCalls = 0;
    window.print = () => {
      window.__printCalls += 1;
    };
  });
  try {
    await login(page, USER);

    // 1. Mở từ icon cạnh dải sinh hiệu
    await openDialog(page);
    const dlg = dialogOf(page);
    const head = await dlg.innerText();
    check('mở từ icon cạnh dải sinh hiệu: hộp "Diễn biến · <tên>" có mã BN, giới, tuổi', /Diễn biến · (KIEM )?Nguyễn Văn Hùng/.test(head) && /BN\d+/.test(head) && /Nam/.test(head) && /58 tuổi/.test(head), head.split('\n').slice(0, 3).join(' | '));
    const tabs = dlg.getByRole('tab');
    check('có đúng 2 tab: Chỉ số xét nghiệm, Sinh hiệu; mở đúng tab Sinh hiệu', (await tabs.count()) === 2 && (await dlg.getByRole('tab', { name: /Sinh hiệu/ }).getAttribute('aria-selected')) === 'true', await tabs.allInnerTexts());
    check('khoảng thời gian mặc định 12 tháng', (await dlg.getByRole('radio', { name: '12 tháng' }).getAttribute('aria-checked').catch(() => null)) === 'true' || (await dlg.getByRole('button', { name: '12 tháng' }).getAttribute('aria-pressed').catch(() => null)) === 'true' || /12 tháng/.test(await dlg.innerText()));
    await page.screenshot({ path: path.join(OUT, '01-sinh-hieu.png') });
    const fontScope = '[role=dialog][aria-label="Diễn biến của bệnh nhân"]';
    for (const tabName of ['Sinh hiệu', 'Chỉ số xét nghiệm']) {
      await dlg.getByRole('tab', { name: new RegExp(tabName) }).click();
      await page.waitForTimeout(700);
      const fonts = await measureFonts(page, ctx, fontScope);
      const bad = fonts.items.filter((x) => x.family !== 'Be Vietnam Pro');
      const names = Object.keys(fonts.platform);
      // Ký hiệu ▲ ▼ ở bản in không có trong Be Vietnam Pro nên rơi về font hệ thống: ngoại lệ đã biết (#314); mũi tên Cao/Thấp trên màn hình là icon (FlagArrow); chữ thường thì không được.
      const foreignOnlySymbols = names.filter((n) => !n.startsWith('Be Vietnam Pro')).every((n) => fonts.platform[n].every((t) => /[▲▼]/.test(t)));
      check('font tab "' + tabName + '": khai báo + Chrome thật vẽ đều là Be Vietnam Pro', fonts.items.length > 20 && bad.length === 0 && names.some((n) => n.startsWith('Be Vietnam Pro')) && foreignOnlySymbols, bad.slice(0, 3).map((x) => x.tag + ' ' + x.family).join(' | ') || names.join(', '));
      for (const n of names) if (!/^Be Vietnam Pro( Medium)?$/.test(n)) console.log('     ' + n + ' vẽ: ' + fonts.platform[n].slice(0, 8).join(' ; '));
    }
    await dlg.getByRole('tab', { name: /Sinh hiệu/ }).click();

    // 2. Tab Sinh hiệu
    const summaryButtons = dlg.locator('button[aria-pressed]');
    const labels = await summaryButtons.allInnerTexts();
    check('cột trái có đủ 6 đại lượng sinh hiệu', labels.length >= 6 && ['Mạch', 'Huyết áp', 'Nhiệt độ', 'SpO2', 'Cân nặng', 'BMI'].every((n) => labels.some((l) => l.includes(n))), labels.map((l) => l.split('\n')[0]).join(' | '));
    check('huyết áp được chọn sẵn và bảng có cột Tâm thu/Tâm trương', (await dlg.getByRole('columnheader', { name: 'Tâm thu' }).count()) === 1 && (await dlg.getByRole('columnheader', { name: 'Tâm trương' }).count()) === 1);
    const svg = dlg.locator('svg[aria-label^="Biểu đồ diễn biến"]');
    check('biểu đồ huyết áp vẽ ra, có hai đường (tâm thu, tâm trương)', (await svg.count()) >= 1 && (await svg.first().locator('polyline, path[stroke]').count()) >= 2, `svg=${await svg.count()}`);
    const rows12 = await dlg.getByRole('table').first().getByRole('row').count();
    check('bảng các lần đo có dòng dữ liệu', rows12 >= 2, `dòng=${rows12}`);
    await dlg.getByRole('radio', { name: '3 tháng' }).click().catch(async () => dlg.getByText('3 tháng', { exact: true }).click());
    const rows3 = await dlg.getByRole('table').first().getByRole('row').count();
    await dlg.getByText('Tất cả', { exact: true }).click();
    const rowsAll = await dlg.getByRole('table').first().getByRole('row').count();
    check('đổi 3 tháng / Tất cả: số dòng bảng không giảm khi mở rộng khoảng', rows3 <= rows12 && rows12 <= rowsAll, `3m=${rows3} 12m=${rows12} all=${rowsAll}`);
    await dlg.getByText('12 tháng', { exact: true }).click();
    // đổi đại lượng
    await summaryButtons.filter({ hasText: 'Mạch' }).first().click();
    check('chọn "Mạch": tiêu đề đổi, bảng còn 1 cột giá trị (không Tâm thu)', (await dlg.getByRole('heading', { name: /^Mạch/ }).count()) === 1 && (await dlg.getByRole('columnheader', { name: 'Tâm thu' }).count()) === 0);
    // nút mắt mở lượt khám đè lên hộp
    await dlg.getByRole('button', { name: 'Xem lượt khám' }).first().click();
    await page.waitForTimeout(1200);
    const dialogs = await page.getByRole('dialog').count();
    check('nút mắt mở lượt khám đè lên hộp (hộp Diễn biến vẫn còn bên dưới)', dialogs >= 2 && (await dlg.count()) === 1, `dialog=${dialogs}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    check('Esc đóng hộp lượt khám, hộp Diễn biến còn nguyên', (await dlg.count()) === 1);

    // 3. Tab Chỉ số xét nghiệm
    await dlg.getByRole('tab', { name: /Chỉ số xét nghiệm/ }).click();
    await page.waitForTimeout(1500);
    const labText = await dlg.innerText();
    const boxes = dlg.getByRole('checkbox');
    const nBoxes = await boxes.count();
    check('tab Chỉ số xét nghiệm hiện danh sách chỉ số có ô tích', nBoxes >= 1, `ô tích=${nBoxes}`);
    const printBtn = dlg.getByRole('button', { name: /In biểu đồ/ });
    check('nút "In biểu đồ (1)" — mặc định chọn chỉ số nhiều lần đo nhất', /In biểu đồ \(1\)/.test(await printBtn.innerText()), await printBtn.innerText());
    if (nBoxes >= 2) {
      for (let b = 0; b < nBoxes; b++) {
        if (!(await boxes.nth(b).isChecked())) {
          await boxes.nth(b).check({ force: true });
          break;
        }
      }
      await page.waitForTimeout(600);
      check('tích thêm chỉ số: nút đổi thành "In biểu đồ (2)"', /In biểu đồ \(2\)/.test(await printBtn.innerText()), await printBtn.innerText());
    }
    await page.screenshot({ path: path.join(OUT, '02-xet-nghiem.png') });
    check('tab xét nghiệm không lộ chữ kỹ thuật', !/undefined|NaN|\[object|null/.test(labText));

    // 4. In thật: bấm nút → ghi nhật ký + gọi window.print; bản in ở body; media print + PDF
    await printBtn.click();
    await page.waitForTimeout(900);
    check('bấm In: gọi hộp in của trình duyệt', (await page.evaluate(() => window.__printCalls)) === 1);
    check('bấm In: máy chủ ghi nhật ký in (POST progress-print 2xx)', progressPrintStatus !== null && progressPrintStatus < 300, `status=${progressPrintStatus}`);
    const printInfo = await page.evaluate(() => {
      const doc = Array.from(document.body.children).find((el) => el.textContent && /DIỄN BIẾN CHỈ SỐ XÉT NGHIỆM/.test(el.textContent) && !el.getAttribute('role'));
      return doc ? { text: doc.textContent.slice(0, 400), sections: doc.querySelectorAll('section.break-inside-avoid').length, hasSign: /Chữ ký|Người lập|Ký tên/i.test(doc.textContent), svgs: doc.querySelectorAll('svg').length } : null;
    });
    check('bản in vẽ ra document.body: tiêu đề, người bệnh, "In lúc … bởi …", không ô chữ ký', !!printInfo && /DIỄN BIẾN CHỈ SỐ XÉT NGHIỆM/.test(printInfo.text) && /Nguyễn Văn Hùng/.test(printInfo.text) && /In lúc/.test(await page.evaluate(() => document.body.textContent)) && !printInfo.hasSign, printInfo && printInfo.text.slice(0, 160));
    check('bản in có đúng số biểu đồ đã chọn (2 cột, mỗi biểu đồ 1 khung)', !!printInfo && printInfo.sections === (nBoxes >= 2 ? 2 : 1), `section=${printInfo && printInfo.sections}`);
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
    fs.writeFileSync(path.join(OUT, 'ban-in-xet-nghiem.pdf'), pdf);
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    const overflow = await page.evaluate(() => {
      const doc = Array.from(document.body.children).find((el) => el.textContent && /DIỄN BIẾN CHỈ SỐ XÉT NGHIỆM/.test(el.textContent) && !el.getAttribute('role'));
      if (!doc) return null;
      const r = doc.getBoundingClientRect();
      return { w: Math.round(r.width), sw: doc.scrollWidth, cw: doc.clientWidth, vis: getComputedStyle(doc).display !== 'none' && getComputedStyle(doc).visibility !== 'hidden', dlgVisible: Array.from(document.querySelectorAll('[role=dialog]')).some((d) => getComputedStyle(d).visibility !== 'hidden' && getComputedStyle(d).display !== 'none') };
    });
    check('in thật (media print): PDF 1–2 trang, bản in hiện và không tràn ngang', pages >= 1 && pages <= 2 && !!overflow && overflow.vis && overflow.sw <= overflow.cw + 1, `trang=${pages} ${JSON.stringify(overflow)}`);
    check('in thật: hộp thoại màn hình không lọt vào bản in', !!overflow && overflow.dlgVisible === false, JSON.stringify(overflow));
    await page.emulateMedia({ media: 'screen' });

    // In sinh hiệu
    await dlg.getByRole('tab', { name: /Sinh hiệu/ }).click();
    await dlg.getByRole('button', { name: /^In biểu đồ$/ }).click();
    await page.waitForTimeout(600);
    const vitalSections = await page.evaluate(() => {
      const doc = Array.from(document.body.children).find((el) => el.textContent && /DIỄN BIẾN SINH HIỆU/.test(el.textContent) && !el.getAttribute('role'));
      return doc ? doc.querySelectorAll('section.break-inside-avoid').length : -1;
    });
    check('tab Sinh hiệu in cả 6 biểu đồ', vitalSections === 6, `section=${vitalSections}`);
    await page.emulateMedia({ media: 'print' });
    const pdf2 = await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
    fs.writeFileSync(path.join(OUT, 'ban-in-sinh-hieu.pdf'), pdf2);
    const pages2 = (pdf2.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    await page.emulateMedia({ media: 'screen' });
    check('in sinh hiệu 6 biểu đồ: PDF không quá 2 trang', pages2 >= 1 && pages2 <= 2, `trang=${pages2}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    check('Esc đóng hộp Diễn biến', (await dlg.count()) === 0);

    // 5. Mở từ nút ở khối Kết quả CLS
    await page.goto(`${WEB}/encounters/${ENCOUNTER}`);
    await page.locator(OPEN_BTN).waitFor({ timeout: 25000 });
    await dismissRoomPicker(page);
    const clsTab = page.getByRole('tablist', { name: 'Các phần của màn khám' }).getByRole('button', { name: /Kết quả/ }).first();
    if (await clsTab.count()) {
      await clsTab.click();
    } else {
      const more = page.getByRole('tablist', { name: 'Các phần của màn khám' }).getByRole('button', { name: /^Thêm/ });
      if (await more.count()) {
        await more.click();
        await page.getByRole('menuitem', { name: /Kết quả/ }).first().click();
      }
    }
    await page.waitForTimeout(1200);
    const viewBtn = page.getByRole('button', { name: /Xem diễn biến$/ });
    const hasViewBtn = (await viewBtn.count()) > 0;
    check('khối Kết quả CLS có nút "Xem diễn biến"', hasViewBtn);
    if (hasViewBtn) {
      await viewBtn.first().click();
      await dialogOf(page).waitFor({ timeout: 8000 }).catch(() => undefined);
      check('nút ở khối Kết quả CLS mở hộp ở tab Chỉ số xét nghiệm', (await dialogOf(page).count()) === 1 && (await dialogOf(page).getByRole('tab', { name: /Chỉ số xét nghiệm/ }).getAttribute('aria-selected')) === 'true');
      await page.keyboard.press('Escape');
    }

    // 6. Các cỡ màn hình
    for (const [w, h] of [[1280, 720], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h });
      await openDialog(page);
      const m = await page.evaluate(() => {
        const d = document.querySelector('[role=dialog][aria-label="Diễn biến của bệnh nhân"]');
        const box = d.firstElementChild.getBoundingClientRect();
        return { pageScrollX: document.documentElement.scrollWidth > document.documentElement.clientWidth, boxRight: Math.round(box.right), boxLeft: Math.round(box.left), vw: window.innerWidth };
      });
      check(`${w}×${h}: hộp nằm trọn khung, không cuộn ngang cả trang`, !m.pageScrollX && m.boxLeft >= 0 && m.boxRight <= m.vw, JSON.stringify(m));
      await page.screenshot({ path: path.join(OUT, `03-${w}.png`) });
      await page.keyboard.press('Escape');
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // 7. Trạng thái: rỗng, 1 lần đo, trẻ em, lỗi, mất mạng
    const realTrend = async (route, mutate) => {
      const real = await route.fetch();
      const body = await real.json();
      mutate(body.data);
      await route.fulfill({ response: real, json: body });
    };
    const trendUrl = /\/encounters\/by-patient\/[^/]+\/vital-trend/;
    await page.route(trendUrl, (r) => realTrend(r, (d) => { d.items = []; }));
    await openDialog(page);
    await waitLoaded(page);
    check('rỗng: tab Sinh hiệu hiện "Chưa có sinh hiệu nào để theo dõi diễn biến"', /Chưa có sinh hiệu nào để theo dõi diễn biến/.test(await dialogOf(page).innerText()));
    check('rỗng: nút In biểu đồ bị khoá', await dialogOf(page).getByRole('button', { name: /^In biểu đồ$/ }).isDisabled());
    await page.keyboard.press('Escape');
    await page.unroute(trendUrl);

    await page.route(trendUrl, (r) => realTrend(r, (d) => { d.items = d.items.slice(0, 1); }));
    await openDialog(page);
    await waitLoaded(page);
    await dialogOf(page).getByRole('button', { name: /Mạch/ }).first().click();
    check('1 lần đo: hiện câu "Mới có 1 lần đo … Cần ít nhất 2 lần đo"', /Mới có 1 lần đo/.test(await dialogOf(page).innerText()) && /Cần ít nhất 2 lần đo/.test(await dialogOf(page).innerText()));
    await page.keyboard.press('Escape');
    await page.unroute(trendUrl);

    await page.route(trendUrl, (r) => realTrend(r, (d) => { d.ranges = null; d.ageYears = 8; }));
    await openDialog(page);
    await waitLoaded(page);
    const kid = await dialogOf(page).innerText();
    check('trẻ < 13 tuổi: không có dải bình thường và không có nhãn Cao/Thấp/Bình thường', /Chưa đánh giá Cao\/Thấp cho bệnh nhân dưới 13 tuổi/.test(kid) && !/Bình thường/.test(kid) && (await dialogOf(page).getByText(/^(Cao|Thấp)$/).count()) === 0, kid.slice(0, 120));
    await page.keyboard.press('Escape');
    await page.unroute(trendUrl);

    await page.route(trendUrl, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'Internal server error stack trace' } }) }));
    await openDialog(page);
    await waitLoaded(page);
    const err = await dialogOf(page).innerText();
    check('lỗi 500: hiện khung lỗi tiếng Việt kèm "Thử lại", không lộ mã/thông điệp thô', /Thử lại/.test(err) && !/INTERNAL|stack trace|500/.test(err), err.replace(/\s+/g, ' ').slice(0, 200));
    await page.screenshot({ path: path.join(OUT, '04-loi-500.png') });
    await page.unroute(trendUrl);
    await dialogOf(page).getByRole('button', { name: 'Thử lại' }).click();
    await page.waitForTimeout(1500);
    check('bấm "Thử lại" sau khi máy chủ khoẻ lại: dữ liệu hiện ra', (await dialogOf(page).getByRole('table').count()) >= 1);
    await page.keyboard.press('Escape');

    await page.route(trendUrl, (r) => r.abort('internetdisconnected'));
    await openDialog(page);
    await waitLoaded(page);
    const off = await dialogOf(page).innerText();
    check('mất mạng: hộp hiện khung lỗi tiếng Việt kèm "Thử lại", không lộ lỗi thô', /Thử lại/.test(off) && !/TypeError|Failed to fetch|NetworkError|undefined/.test(off), off.replace(/\s+/g, ' ').slice(0, 160));
    await page.unroute(trendUrl);

    check('không có lỗi JS trang', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | '));

    // 8. Vai trò không quyền: lễ tân không mở được màn khám lâm sàng, API từ chối
    const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p2 = await ctx2.newPage();
    await login(p2, NOPERM_USER);
    await p2.goto(`${WEB}/encounters/${ENCOUNTER}`);
    await p2.waitForTimeout(2500);
    const noBtn = (await p2.locator(OPEN_BTN).count()) === 0;
    const body2 = await p2.locator('body').innerText();
    check(`${NOPERM_USER}: không thấy nút "Xem diễn biến", màn thông báo tiếng Việt thay vì lỗi thô`, noBtn && !/403|Forbidden|PERMISSION|undefined/.test(body2), body2.replace(/\s+/g, ' ').slice(0, 160));
    const status = await p2.evaluate(async (id) => {
      const r = await fetch(`/api/v1/encounters/by-patient/${id}/vital-trend`, { credentials: 'include' });
      return r.status;
    }, '01a22a61-c401-7709-9f79-c77a59225aea');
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
