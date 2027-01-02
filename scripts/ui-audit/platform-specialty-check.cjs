/* global require, process, console, sessionStorage */
// KIỂM "Loại phòng khám" ở trang THÊM CÔNG TY của khu quản trị nền tảng (docs/DECISIONS.md #329/#330, mockup N0b) trên Chrome thật qua IP LAN HTTP. Không cần dựng cả hệ thống SaaS:
// máy chủ được GIẢ bằng route của Playwright (tenant-context = platform, phiên người vận hành, POST /platform/tenants), nên script KHÔNG ghi dữ liệu nào. Kiểm: khối hiện đúng chỗ,
// Khám tổng quát chọn sẵn, chọn Nhi khoa gửi đúng `specialty`, lỗi máy chủ giữ nguyên dữ liệu + không lộ mã thô, nhiều cỡ màn hình không cuộn ngang, phông/độ đậm đúng chuẩn.
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 node scripts/ui-audit/platform-specialty-check.cjs
const os = require('os');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((infos) => infos ?? []).filter((i) => i.family === 'IPv4' && !i.internal);
  const rank = (a) => (/^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : 9);
  return all.map((i) => i.address).filter((a) => rank(a) < 9).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
let failed = 0;
let passed = 0;
function check(label, ok, extra = '') {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${extra ? '  → ' + extra : ''}`);
}
const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => {
    sessionStorage.setItem('nexamed.platform.session', JSON.stringify({ token: 'fake-token', operator: { id: '11111111-2222-4333-8444-555555555555', username: 'vanhanh', fullName: 'Người vận hành' } }));
  });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  const posts = [];
  let mode = 'fail'; // lần gửi đầu giả lỗi máy chủ, lần sau thành công
  await page.route('**/config.json', (r) => json(r, 200, { apiBaseUrl: '' }));
  await page.route('**/api/v1/public/tenant-context', (r) => json(r, 200, { data: { kind: 'platform' } }));
  await page.route('**/api/v1/platform/tenants', (r) => {
    if (r.request().method() !== 'POST') return json(r, 200, { data: { items: [], total: 0 } });
    posts.push(JSON.parse(r.request().postData() || '{}'));
    if (mode === 'fail') return json(r, 503, { error: { code: 'SERVICE_UNAVAILABLE', message: 'ECONNREFUSED 10.0.0.1:5432' } });
    return json(r, 200, { data: { tenant: { id: '99999999-2222-4333-8444-555555555555', name: 'Phòng khám Nhi Sao Mai', loginUrl: 'https://saomai.example.vn' }, adminUsername: 'an.nguyen', temporaryPassword: 'AAAA-BBBB-CCCC' } });
  });

  try {
    await page.goto(`${WEB}/tenants/new`);
    await page.getByText('Thông tin công ty').first().waitFor({ timeout: 25000 });
    const group = page.getByRole('radiogroup', { name: 'Loại phòng khám' });
    check('có khối "Loại phòng khám" với 3 lựa chọn', (await group.count()) === 1 && (await group.getByRole('radio').count()) === 3);
    check('Khám tổng quát chọn sẵn, Nhi khoa chưa', (await group.getByRole('radio', { name: /Khám tổng quát/ }).getAttribute('aria-checked')) === 'true' && (await group.getByRole('radio', { name: /Nhi khoa/ }).getAttribute('aria-checked')) === 'false');
    const order = await page.evaluate(() => [...document.querySelectorAll('form span')].filter((e) => /^(Thông tin công ty|Loại phòng khám|Tài khoản quản trị đầu tiên|Ghi chú nội bộ)$/i.test(e.textContent.trim()) && e.className.includes('uppercase')).map((e) => e.textContent.trim().toLowerCase()));
    check('thứ tự khối: công ty → loại phòng khám → tài khoản quản trị → ghi chú', order.join('|') === 'thông tin công ty|loại phòng khám|tài khoản quản trị đầu tiên|ghi chú nội bộ', order.join('|'));

    await page.fill('#t-name', 'Phòng khám Nhi Sao Mai');
    await page.fill('#t-code', 'saomai');
    await page.fill('#t-contact', 'Nguyễn Văn An');
    await page.fill('#t-phone', '0903123456');
    await page.fill('#a-name', 'Nguyễn Văn An');
    await page.fill('#a-user', 'an.nguyen');
    await group.getByRole('radio', { name: /Nhi khoa/ }).click();
    check('chọn Nhi khoa: thẻ Nhi khoa được chọn, Khám tổng quát bỏ chọn', (await group.getByRole('radio', { name: /Nhi khoa/ }).getAttribute('aria-checked')) === 'true' && (await group.getByRole('radio', { name: /Khám tổng quát/ }).getAttribute('aria-checked')) === 'false');

    // Phông/độ đậm: cùng chuẩn với phần còn lại của trang (Be Vietnam Pro, tối đa 600)
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    await page.evaluate(() => document.fonts.ready);
    async function fontOf(selector, nth = 0) {
      const { result } = await cdp.send('Runtime.evaluate', { expression: `document.querySelectorAll(${JSON.stringify(selector)})[${nth}]` });
      await cdp.send('DOM.getDocument', { depth: 0 });
      const { nodeId } = await cdp.send('DOM.requestNode', { objectId: result.objectId });
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
      const st = await cdp.send('Runtime.callFunctionOn', { objectId: result.objectId, returnByValue: true, functionDeclaration: `function(){const s=getComputedStyle(this);return {size:s.fontSize,weight:s.fontWeight};}` });
      return { ...st.result.value, fonts: fonts.map((f) => f.postScriptName || f.familyName) };
    }
    for (const [label, sel, nth, want] of [['tên thẻ "Khám tổng quát"', '[role=radio] span.font-semibold', 0, '15px'], ['tên thẻ "Nhi khoa"', '[role=radio] span.font-semibold', 1, '15px']]) {
      const f = await fontOf(sel, nth);
      check(`phông ${label}: Be Vietnam Pro, ${want}, đậm ≤ 600`, f.fonts.every((x) => /BeVietnamPro/i.test(x)) && f.size === want && Number(f.weight) <= 600, `${f.size}/${f.weight} ${f.fonts.join('+')}`);
    }

    // Lỗi máy chủ: giữ nguyên dữ liệu, không lộ mã thô
    await page.getByRole('button', { name: 'Tạo công ty' }).click();
    await page.waitForTimeout(1500);
    const body = await page.evaluate(() => document.body.innerText);
    check('lỗi 503 không lộ mã/thông điệp thô', !/ECONNREFUSED|SERVICE_UNAVAILABLE|5432/.test(body));
    check('lỗi 503 giữ nguyên dữ liệu đã nhập và lựa chọn Nhi khoa', (await page.inputValue('#t-name')) === 'Phòng khám Nhi Sao Mai' && (await page.inputValue('#a-user')) === 'an.nguyen' && (await group.getByRole('radio', { name: /Nhi khoa/ }).getAttribute('aria-checked')) === 'true');

    // Gửi lại thành công
    mode = 'ok';
    const submit = page.getByRole('button', { name: 'Tạo công ty' });
    if (await submit.count()) await submit.click();
    else await page.getByRole('button', { name: /Thử lại|Đóng/ }).first().click().then(() => submit.click());
    await page.getByText('Đã tạo công ty').waitFor({ timeout: 10000 });
    check('gửi thành công: lần gửi cuối mang specialty = pediatric', posts.length >= 2 && posts[posts.length - 1].specialty === 'pediatric', JSON.stringify(posts.map((p) => p.specialty)));

    // Mặc định: không đụng vào ô chọn thì gửi general
    mode = 'ok';
    await page.goto(`${WEB}/tenants/new`);
    await page.getByText('Thông tin công ty').first().waitFor({ timeout: 25000 });
    await page.fill('#t-name', 'Phòng khám Đa khoa B');
    await page.fill('#t-code', 'dakhoab');
    await page.fill('#t-contact', 'Liên hệ B');
    await page.fill('#t-phone', '0900000002');
    await page.fill('#a-name', 'Quản trị B');
    await page.fill('#a-user', 'quantri-b');
    await page.getByRole('button', { name: 'Tạo công ty' }).click();
    await page.getByText('Đã tạo công ty').waitFor({ timeout: 10000 });
    check('không đổi ô chọn: gửi specialty = general', posts[posts.length - 1].specialty === 'general', String(posts[posts.length - 1].specialty));

    // Nhiều cỡ màn hình
    await page.goto(`${WEB}/tenants/new`);
    await page.getByRole('radiogroup', { name: 'Loại phòng khám' }).waitFor({ timeout: 25000 });
    for (const [w, h] of [[1280, 800], [1440, 900], [1920, 969], [2560, 1300]]) {
      await page.setViewportSize({ width: w, height: h });
      const m = await page.evaluate(() => ({ overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth, cards: [...document.querySelectorAll('[role=radio]')].map((e) => Math.round(e.getBoundingClientRect().width)) }));
      check(`${w}×${h}: không cuộn ngang, ba thẻ cùng rộng`, !m.overflowX && m.cards.length === 3 && Math.max(...m.cards) - Math.min(...m.cards) <= 1, m.cards.join('/'));
    }
    check('không có ngoại lệ JavaScript', jsErrors.length === 0, jsErrors.join('; '));
  } catch (e) {
    failed++;
    console.log('LỖI KỊCH BẢN:', e.message);
  } finally {
    await browser.close();
  }
  console.log(failed === 0 ? `\nTẤT CẢ ĐẠT (${passed})` : `\n${failed} MỤC LỖI / ${passed} đạt`);
  process.exit(failed === 0 ? 0 : 1);
})();
