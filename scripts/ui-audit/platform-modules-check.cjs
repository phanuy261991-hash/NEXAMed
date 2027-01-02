/* global require, process, console, sessionStorage, getComputedStyle */
// KIỂM panel "Gói chức năng bổ sung" ở TRANG CHI TIẾT CÔNG TY của khu quản trị nền tảng (docs/DECISIONS.md #341, mockup N4 màn 7) trên Chrome thật qua IP LAN HTTP.
// Không dựng cả hệ thống SaaS: máy chủ được GIẢ bằng route của Playwright (tenant-context = platform, phiên người vận hành, GET/PUT /platform/tenants/:id), nên script KHÔNG ghi dữ liệu nào.
// Kiểm: khối hiện đúng; chưa đổi gì thì nút Lưu khoá; bật + Lưu gửi đúng `{ enabled: ['vaccination'] }`; "Đã lưu."; lỗi máy chủ → thông báo tiếng Việt cụ thể, KHÔNG lộ mã thô,
// giữ nguyên công tắc, Lưu lại được; tắt + Lưu gửi danh sách rỗng; mở lại trang đọc đúng trạng thái; lỗi tải trang → banner + Thử lại; nhiều cỡ màn hình không cuộn ngang; phông/độ đậm.
// Cần máy chủ web (không cần API): `pnpm --filter @nexamed/web exec vite --host 0.0.0.0 --port 5174 --strictPort`.
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 node scripts/ui-audit/platform-modules-check.cjs
const os = require('os');
const path = require('path');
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

const TENANT_ID = '99999999-2222-4333-8444-555555555555';
const tenant = {
  id: TENANT_ID, name: 'Phòng khám Sao Mai', code: 'saomai', loginUrl: 'https://saomai.example.vn', status: 'active',
  contactName: 'Nguyễn Văn An', contactPhone: '0903123456', contactEmail: null, createdAt: '2026-11-01T03:00:00.000Z',
  activeUserCount: 4, branchCount: 1, lastLoginAt: null, version: 1, operatorNote: null, suspendedAt: null, suspendedReason: null, suspendedByName: null,
  enabledModules: [],
};
const state = { tenant: { ...tenant }, puts: [], putFails: false, inUse: null, getFails: false, audit: [] };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => {
    sessionStorage.setItem('nexamed.platform.session', JSON.stringify({ token: 'fake-token', operator: { id: '11111111-2222-4333-8444-555555555555', username: 'vanhanh', fullName: 'Người vận hành' } }));
  });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route('**/config.json', (r) => json(r, 200, { apiBaseUrl: '' }));
  await page.route('**/api/v1/public/tenant-context', (r) => json(r, 200, { data: { kind: 'platform' } }));
  await page.route('**/api/v1/platform/audit-logs**', (r) => json(r, 200, { data: { items: state.audit, nextCursor: null } }));
  await page.route(`**/api/v1/platform/tenants/${TENANT_ID}/modules`, (r) => {
    const body = JSON.parse(r.request().postData() || '{}');
    state.puts.push(body);
    if (state.inUse) return json(r, 409, { error: { code: 'MODULE_IN_USE', message: state.inUse } });
    if (state.putFails) return json(r, 503, { error: { code: 'SERVICE_UNAVAILABLE', message: 'ECONNREFUSED 10.0.0.1:5432 prisma.tenantModule.upsert' } });
    state.tenant = { ...state.tenant, enabledModules: body.enabled, version: state.tenant.version + 1 };
    state.audit = [{ id: '33333333-2222-4333-8444-555555555555', occurredAt: '2026-12-12T03:00:00.000Z', operatorName: 'Người vận hành', action: 'platform.tenant_modules_changed', actionLabel: 'Đổi gói chức năng bổ sung của công ty', targetTenantId: TENANT_ID, targetTenantName: tenant.name, note: null }];
    return json(r, 200, { data: state.tenant });
  });
  await page.route(`**/api/v1/platform/tenants/${TENANT_ID}`, (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    if (state.getFails) return json(r, 500, { error: { code: 'INTERNAL', message: 'TypeError: Cannot read properties of undefined' } });
    return json(r, 200, { data: state.tenant });
  });

  const url = `${WEB}/tenants/${TENANT_ID}`;
  const toggleLabel = 'Bật gói Tiêm chủng & vắc-xin';
  const toggle = () => page.getByRole('checkbox', { name: toggleLabel });
  // Công tắc là checkbox ẩn (sr-only) trong <label>: bấm vào nhãn như người dùng thật.
  const clickToggle = () => page.locator(`label:has(input[aria-label="${toggleLabel}"])`).click();
  const save = () => page.locator('form:has(input[aria-label^="Bật gói"])').getByRole('button', { name: 'Lưu', exact: true });
  // `index.html` có sẵn một khối `role=alert` ẨN (boot-fallback): chỉ đếm khối đang hiển thị.
  const alerts = () => page.locator('[role=alert]:not([hidden])');

  try {
    // ===== 1. Hiển thị =====
    await page.goto(url);
    await page.getByText('Gói chức năng bổ sung (nhà vận hành bật theo hợp đồng)').waitFor({ timeout: 25000 });
    check('Có khối "Gói chức năng bổ sung" ở trang chi tiết công ty', true);
    check('Đủ 3 gói, "Tiêm chủng & vắc-xin" kèm mô tả', (await page.locator('input[aria-label^="Bật gói"]').count()) === 3 && (await toggle().count()) === 1 && (await page.getByText('Sổ tiêm chủng, kho vắc-xin theo lô').count()) === 1);
    check('Công ty chưa bật gói nào: công tắc TẮT', !(await toggle().isChecked()));
    check('Chưa đổi gì: nút "Lưu" bị khoá, chưa có chữ "Đã lưu."', (await save().isDisabled()) && (await page.getByText('Đã lưu.').count()) === 0);
    check('Có chú thích về nhật ký quản trị', (await page.getByText(/Ghi nhật ký quản trị/).count()) === 1);

    // ===== 2. Bật + Lưu =====
    await clickToggle();
    check('Bật công tắc: nút "Lưu" sáng', (await toggle().isChecked()) && (await save().isEnabled()));
    await clickToggle();
    check('Bật rồi tắt lại về như cũ: nút "Lưu" khoá lại', await save().isDisabled());
    await clickToggle();
    await save().click();
    await page.getByText('Đã lưu.').waitFor({ timeout: 10000 });
    check('Lưu: máy chủ nhận đúng { enabled: ["vaccination"] }', state.puts.length === 1 && JSON.stringify(state.puts[0]) === '{"enabled":["vaccination"]}', JSON.stringify(state.puts));
    check('Sau khi lưu: công tắc vẫn BẬT (không nháy về giá trị cũ), nút "Lưu" khoá lại', (await toggle().isChecked()) && (await save().isDisabled()));
    await page.waitForTimeout(500);
    check('Nhật ký của công ty hiện dòng "Đổi gói chức năng bổ sung của công ty" ngay sau khi lưu', (await page.getByText('Đổi gói chức năng bổ sung của công ty').count()) >= 1);
    if (process.env.UI_AUDIT_OUT) await page.screenshot({ path: path.join(process.env.UI_AUDIT_OUT, 'platform-modules-saved.png'), fullPage: true });

    // ===== 3. Lỗi lưu: giữ nguyên, không lộ mã thô, lưu lại được =====
    await clickToggle(); // tắt
    state.putFails = true;
    await save().click();
    await page.waitForTimeout(1200);
    const body = await page.evaluate(() => document.body.innerText);
    check('Lỗi 503: không lộ mã/thông điệp thô (ECONNREFUSED, prisma, SERVICE_UNAVAILABLE)', !/ECONNREFUSED|SERVICE_UNAVAILABLE|5432|prisma|tenantModule/i.test(body));
    check('Lỗi 503: có thông báo lỗi tiếng Việt (role=alert)', (await alerts().count()) === 1, (await alerts().first().innerText().catch(() => '')).slice(0, 120));
    check('Lỗi 503: công tắc vẫn ở vị trí vừa chọn (TẮT) và nút "Lưu" bấm lại được', !(await toggle().isChecked()) && (await save().isEnabled()));
    check('Lỗi 503: không hiện "Đã lưu."', (await page.getByText('Đã lưu.').count()) === 0);
    if (process.env.UI_AUDIT_OUT) await page.screenshot({ path: path.join(process.env.UI_AUDIT_OUT, 'platform-modules-error.png'), fullPage: true });
    // Gói còn việc dở dang (#378): máy chủ từ chối, thông báo nói rõ còn bao nhiêu phiếu.
    state.putFails = false;
    state.inUse = 'Chưa tắt được gói Xét nghiệm: còn 4 phiếu chưa xong. Báo phòng khám hoàn tất hoặc huỷ trước.';
    await save().click();
    await page.getByText(state.inUse).waitFor({ timeout: 10000 });
    check('Còn phiếu dở dang: hiện đúng thông báo, công tắc giữ nguyên chỗ vừa chọn', !(await toggle().isChecked()) && !/MODULE_IN_USE/.test(await page.evaluate(() => document.body.innerText)));
    state.inUse = null;
    await save().click();
    await page.getByText('Đã lưu.').waitFor({ timeout: 10000 });
    check('Bấm Lưu lại sau lỗi: thành công, danh sách rỗng', JSON.stringify(state.puts.at(-1)) === '{"enabled":[]}' && (await alerts().count()) === 0, JSON.stringify(state.puts.at(-1)));

    // ===== 4. Mở lại trang đọc đúng trạng thái =====
    state.tenant = { ...state.tenant, enabledModules: ['vaccination'] };
    await page.reload();
    await toggle().waitFor({ state: 'attached', timeout: 25000 });
    check('Mở lại trang: gói đang bật hiện công tắc BẬT, nút "Lưu" khoá', (await toggle().isChecked()) && (await save().isDisabled()));

    // ===== 5. Lỗi tải trang =====
    state.getFails = true;
    await page.reload();
    await page.getByText('Không tải được thông tin công ty.').waitFor({ timeout: 25000 });
    const errBody = await page.evaluate(() => document.body.innerText);
    check('Lỗi tải: banner tiếng Việt + nút "Thử lại", không lộ "TypeError"', !/TypeError|INTERNAL|undefined/.test(errBody) && (await page.getByRole('button', { name: /Thử lại/ }).count()) === 1);
    state.getFails = false;
    await page.getByRole('button', { name: /Thử lại/ }).click();
    await toggle().waitFor({ state: 'attached', timeout: 25000 });
    check('Thử lại thành công: panel hiện lại với trạng thái đúng', await toggle().isChecked());

    // ===== 6. Phông/độ đậm =====
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    await page.evaluate(() => document.fonts.ready);
    const { result } = await cdp.send('Runtime.evaluate', { expression: `[...document.querySelectorAll('div')].find((e) => e.textContent === 'Tiêm chủng & vắc-xin' && e.children.length === 0)` });
    await cdp.send('DOM.getDocument', { depth: 0 });
    const { nodeId } = await cdp.send('DOM.requestNode', { objectId: result.objectId });
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    const st = await cdp.send('Runtime.callFunctionOn', { objectId: result.objectId, returnByValue: true, functionDeclaration: 'function(){const s=getComputedStyle(this);return {size:s.fontSize,weight:s.fontWeight};}' });
    const names = fonts.map((f) => f.postScriptName || f.familyName);
    check('Phông tên gói: Be Vietnam Pro, 15px, đậm ≤ 600', names.length > 0 && names.every((x) => /BeVietnamPro/i.test(x)) && st.result.value.size === '15px' && Number(st.result.value.weight) <= 600, `${st.result.value.size}/${st.result.value.weight} ${names.join('+')}`);

    // ===== 7. Nhiều cỡ màn hình =====
    for (const [w, h] of [[1280, 800], [1440, 900], [1920, 969], [2560, 1300], [900, 700]]) {
      await page.setViewportSize({ width: w, height: h });
      const m = await page.evaluate(() => {
        const row = document.querySelector('input[aria-label^="Bật gói"]').closest('li');
        const sw = row.querySelector('label').getBoundingClientRect();
        return { overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth, rowCut: row.scrollWidth > row.clientWidth + 1, switchInside: sw.right <= row.getBoundingClientRect().right + 1 };
      });
      check(`${w}×${h}: không cuộn ngang, hàng gói không bị cắt, công tắc nằm trong khung`, !m.overflowX && !m.rowCut && m.switchInside);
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
