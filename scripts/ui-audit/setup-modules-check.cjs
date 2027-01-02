/* global require, process, console, __dirname, document, getComputedStyle */
// KIỂM "Gói chức năng bổ sung" ở TRÌNH CÀI ĐẶT (docs/DECISIONS.md #341, mockup N4 màn 6) trên Chrome thật qua IP LAN HTTP: máy chủ cài đặt THẬT (`apps/setup/dist`) với dịch vụ giả
// (không chạm Docker, không ghi dữ liệu). Hai phần:
//  A. Luồng CÀI MỚI: bước mới nằm giữa "Thông tin" và "Sao lưu" ở LAN/VPS, KHÔNG có ở SaaS; không chọn sẵn gói nào; chọn/bỏ chọn; quay lại giữ nguyên; "Xem lại" có dòng;
//     bấm Cài đặt gửi đúng `modules`; không cuộn ngang ở nhiều cỡ màn hình.
//  B. "Cấu hình gói" ở bước "Bản đang chạy" (hệ thống đã cài): đọc gói đang bật, đổi + Lưu (nút chỉ sáng khi có thay đổi), "Đã lưu", lỗi đọc → banner + Thử lại,
//     lỗi lưu → giữ nguyên lựa chọn + thông báo, không áp dụng (SaaS/chưa cài) → ẩn khối, Enter không vô tình nâng cấp.
// Cần build trước: `pnpm --filter @nexamed/setup build`.
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core node scripts/ui-audit/setup-modules-check.cjs
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const dist = path.join(__dirname, '../../apps/setup/dist');
const { createSetupServer } = require(path.join(dist, 'server.js'));
const { validateAnswers, buildPlan } = require(path.join(dist, 'lib/profiles.js'));

function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((infos) => infos ?? []).filter((i) => i.family === 'IPv4' && !i.internal);
  const rank = (a) => (/^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : 9);
  return all.map((i) => i.address).filter((a) => rank(a) < 9).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
const HOST = process.env.UI_AUDIT_HOST || lanIPv4() || '127.0.0.1';
let failed = 0;
let passed = 0;
function check(label, ok, extra = '') {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${extra ? '  → ' + extra : ''}`);
}

const ok = (id, title) => ({ id, title, detail: 'Đạt', status: 'ok', value: 'ok' });
const installs = [];
const upgrades = [];
// Trạng thái dịch vụ giả, đổi theo từng kịch bản.
const state = { mode: 'install', modules: { available: true, enabled: [], error: null }, applyFails: false, applied: [], modulesReads: 0 };

const service = {
  detect: async () => ({ mode: state.mode, setupVersion: '0.9.9', installedVersion: state.mode === 'upgrade' ? '0.9.9' : null, packageVersion: '0.9.9', services: [], upToDate: state.mode === 'upgrade', releaseNotes: null, incompleteInstall: false, lastUpgrade: null, hostInstallDir: 'C:\\NEXAMed', hostIps: [HOST] }),
  jobView: () => null,
  preflight: async () => [ok('docker', 'Docker'), ok('disk', 'Dung lượng ổ đĩa')],
  checkPort: async () => ok('port', 'Cổng truy cập'),
  checkBackupDir: async () => ok('backup', 'Thư mục sao lưu'),
  checkDns: async () => ok('dns', 'Tên miền'),
  validate: (body) => validateAnswers(body),
  review: (value) => { const plan = buildPlan(value); return { summary: [...plan.summary, ['Phiên bản', 'NEXAMed 0.9.9']], publicUrl: plan.publicUrl }; },
  startInstall: (body) => { const v = validateAnswers(body); if (v.ok) installs.push(v.value); return v.ok ? { ok: true } : { ok: false, errors: v.errors }; },
  beginUpgrade: async () => { upgrades.push(1); return { ok: true }; },
  cleanupView: async () => null,
  modulesView: async () => { state.modulesReads++; return state.modules; },
  applyModules: async (input) => {
    if (state.applyFails) return { ok: false, error: 'Không đổi được gói chức năng: Không tìm thấy công ty với TENANT_ID này.' };
    state.applied.push(input);
    state.modules = { ...state.modules, enabled: input };
    return { ok: true, enabled: input };
  },
};

(async () => {
  const server = createSetupServer({ service, publicDir: path.join(dist, 'public'), key: '', onFinish: () => undefined });
  await new Promise((r) => server.listen(0, '0.0.0.0', r));
  const base = `http://${HOST}:${server.address().port}`;
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  const next = () => page.getByRole('button', { name: /Tiếp tục/ }).click();
  const pack = () => page.getByRole('checkbox', { name: /Tiêm chủng/ });
  const steps = () => page.evaluate(() => [...document.querySelectorAll('#steps .step')].map((e) => e.textContent.replace(/^\s*[✓\d]+\s*/, '').trim()));

  try {
    // ===== A. Luồng cài mới =====
    state.mode = 'install';
    await page.goto(base);
    await page.getByRole('button', { name: /Tiếp tục/ }).waitFor({ timeout: 20000 });
    await next(); // → Kiểu triển khai
    check('LAN: thanh bước có "Gói chức năng bổ sung" giữa "Thông tin" và "Sao lưu"', JSON.stringify((await steps()).slice(2, 5)) === JSON.stringify(['Thông tin', 'Gói chức năng bổ sung', 'Sao lưu']), (await steps()).join(' > '));
    await page.locator('[data-profile="saas"]').click();
    check('SaaS: thanh bước KHÔNG có bước gói (nhà vận hành bật ở khu quản trị)', !(await steps()).includes('Gói chức năng bổ sung'), (await steps()).join(' > '));
    await page.locator('[data-profile="vps"]').click();
    check('VPS: thanh bước có bước gói', (await steps()).includes('Gói chức năng bổ sung'));
    await page.locator('[data-profile="lan"]').click();
    await next(); // → Thông tin
    await page.getByText('Thông tin phòng khám').waitFor({ timeout: 10000 });
    await page.fill('#f_clinicName', 'Phòng khám Sao Mai');
    await page.fill('#f_adminFullName', 'Nguyễn Văn An');
    await page.fill('#f_adminUsername', 'an.nguyen');
    await next(); // → Gói chức năng bổ sung
    await page.getByRole('heading', { name: 'Gói chức năng bổ sung' }).waitFor({ timeout: 10000 });
    check('Bước gói: lời dẫn đúng mockup', (await page.getByText('Gói không chọn sẽ không hiển thị bất cứ thứ gì trong phần mềm.').count()) === 1);
    check('Bước gói: có thẻ "Tiêm chủng & vắc-xin" và thẻ chỗ giữ "Các gói khác"', (await pack().count()) === 1 && (await page.getByText('Các gói khác').count()) === 1);
    check('Bước gói: mặc định KHÔNG chọn gói nào', (await pack().getAttribute('aria-checked')) === 'false');
    check('Bước gói: thẻ liệt kê 4 mục chức năng', (await page.locator('[data-module="vaccination"] li').count()) === 4);
    check('Bước gói: có chú thích "Cấu hình gói"', (await page.getByText(/chế độ "Cấu hình gói"/).count()) === 1);

    await pack().click();
    if (process.env.UI_AUDIT_OUT) await page.screenshot({ path: path.join(process.env.UI_AUDIT_OUT, 'setup-modules-install.png') });
    check('Bấm thẻ: được chọn (aria-checked=true, có dấu tích)', (await pack().getAttribute('aria-checked')) === 'true' && (await page.locator('[data-module="vaccination"] .tick').innerText()) === '✓');
    await pack().click();
    check('Bấm lần nữa: bỏ chọn', (await pack().getAttribute('aria-checked')) === 'false' && (await page.locator('[data-module="vaccination"] .tick').innerText()) === '');
    await pack().click();
    await next(); // → Sao lưu
    await page.fill('#f_backupDir', 'D:\\NEXAMed-backup');
    await page.locator('#back').click(); // → Gói
    check('Quay lại bước gói: vẫn đang chọn', (await pack().getAttribute('aria-checked')) === 'true');
    await page.locator('#back').click(); // → Thông tin
    check('Quay lại Thông tin: chữ đã nhập còn nguyên', (await page.inputValue('#f_clinicName')) === 'Phòng khám Sao Mai' && (await page.inputValue('#f_adminUsername')) === 'an.nguyen');
    await next();
    await next(); // → Sao lưu
    await next(); // → Xem lại
    await page.getByText('Xem lại trước khi cài').waitFor({ timeout: 10000 });
    const rows = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('table.sum tr')].map((tr) => [tr.querySelector('th').textContent.trim(), tr.querySelector('td').textContent.trim()])));
    check('Xem lại: dòng "Gói chức năng bổ sung" = Tiêm chủng & vắc-xin', rows['Gói chức năng bổ sung'] === 'Tiêm chủng & vắc-xin', JSON.stringify(rows['Gói chức năng bổ sung']));
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await page.waitForTimeout(1200);
    check('Bấm Cài đặt: máy chủ nhận modules = [vaccination]', installs.length === 1 && JSON.stringify(installs[0].modules) === '["vaccination"]', JSON.stringify(installs[0]?.modules));

    // Không chọn gói nào → "Không chọn gói nào", gửi mảng rỗng.
    await page.goto(base);
    await page.getByRole('button', { name: /Tiếp tục/ }).waitFor({ timeout: 20000 });
    await next();
    await next();
    await page.fill('#f_clinicName', 'Phòng khám Không Gói');
    await page.fill('#f_adminFullName', 'Trần Thu Hà');
    await page.fill('#f_adminUsername', 'thu.ha');
    await next();
    await next(); // gói: bỏ qua, không chọn gì
    await page.fill('#f_backupDir', 'D:\\NEXAMed-backup');
    await next();
    await page.getByText('Xem lại trước khi cài').waitFor({ timeout: 10000 });
    const rows2 = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('table.sum tr')].map((tr) => [tr.querySelector('th').textContent.trim(), tr.querySelector('td').textContent.trim()])));
    check('Không chọn gói: "Xem lại" nói rõ "Không chọn gói nào"', rows2['Gói chức năng bổ sung'] === 'Không chọn gói nào', JSON.stringify(rows2['Gói chức năng bổ sung']));
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await page.waitForTimeout(1200);
    check('Không chọn gói: máy chủ nhận modules rỗng', installs.length === 2 && JSON.stringify(installs[1].modules) === '[]', JSON.stringify(installs[1]?.modules));

    // Nhiều cỡ màn hình ở bước gói.
    await page.goto(base);
    await page.getByRole('button', { name: /Tiếp tục/ }).waitFor({ timeout: 20000 });
    await next();
    await next();
    await page.fill('#f_clinicName', 'Phòng khám Cỡ Màn');
    await page.fill('#f_adminFullName', 'Lê Văn Bình');
    await page.fill('#f_adminUsername', 'binh.le');
    await next();
    await page.getByRole('heading', { name: 'Gói chức năng bổ sung' }).waitFor({ timeout: 10000 });
    for (const [w, h] of [[1280, 800], [1536, 864], [1920, 969], [900, 700]]) {
      await page.setViewportSize({ width: w, height: h });
      const m = await page.evaluate(() => {
        const r = document.querySelector('[data-module]').getBoundingClientRect();
        const cut = [...document.querySelectorAll('[data-module], .card.more')].some((e) => e.scrollWidth > e.clientWidth + 1);
        return { overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth, w: Math.round(r.width), cut };
      });
      check(`${w}×${h}: không cuộn ngang, chữ trong thẻ không bị cắt`, !m.overflowX && !m.cut, `thẻ rộng ${m.w}px`);
    }

    // ===== B. "Cấu hình gói" ở hệ thống đã cài =====
    await page.setViewportSize({ width: 1280, height: 900 });
    state.mode = 'upgrade';
    state.modules = { available: true, enabled: [], error: null };
    await page.goto(base);
    await page.getByRole('button', { name: /Tiếp tục/ }).waitFor({ timeout: 20000 });
    await next(); // Kiểm tra máy → Bản đang chạy
    await page.getByText('Bản đang chạy và bản mới').waitFor({ timeout: 10000 });
    await pack().waitFor({ timeout: 10000 });
    check('Hệ thống đã cài: có khối "Gói chức năng bổ sung", chưa bật gói nào', (await pack().getAttribute('aria-checked')) === 'false');
    const save = () => page.locator('#modsSave');
    check('Chưa đổi gì: nút "Lưu gói" bị khoá', await save().isDisabled());
    await pack().click();
    check('Bật gói: nút "Lưu gói" sáng, chưa có chữ "Đã lưu"', (await save().isEnabled()) && (await page.getByText('Đã lưu.').count()) === 0);
    await pack().click();
    check('Bật rồi bỏ lại về như cũ: nút khoá lại', await save().isDisabled());
    await pack().click();
    await save().click();
    await page.getByText('Đã lưu.').waitFor({ timeout: 10000 });
    if (process.env.UI_AUDIT_OUT) await page.screenshot({ path: path.join(process.env.UI_AUDIT_OUT, 'setup-modules-config.png'), fullPage: true });
    check('Lưu: máy chủ nhận đúng danh sách [vaccination], hiện "Đã lưu", nút khoá lại', JSON.stringify(state.applied.at(-1)) === '["vaccination"]' && (await save().isDisabled()));
    check('Lưu không kích hoạt nâng cấp', upgrades.length === 0);
    await pack().click();
    check('Đổi tiếp: "Đã lưu" biến mất, nút sáng lại', (await page.getByText('Đã lưu.').count()) === 0 && (await save().isEnabled()));
    await save().click();
    await page.getByText('Đã lưu.').waitFor({ timeout: 10000 });
    check('Tắt gói rồi Lưu: máy chủ nhận danh sách rỗng', JSON.stringify(state.applied.at(-1)) === '[]');

    // Mở lại trang: đọc đúng trạng thái đang bật từ máy chủ.
    state.modules = { available: true, enabled: ['vaccination'], error: null };
    await page.reload();
    await page.getByRole('button', { name: /Tiếp tục/ }).waitFor({ timeout: 20000 });
    await next();
    await pack().waitFor({ timeout: 10000 });
    check('Mở lại: gói đang bật được hiện đã chọn', (await pack().getAttribute('aria-checked')) === 'true' && (await save().isDisabled()));

    // Enter trong trang không vô tình nâng cấp.
    await pack().focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    check('Nhấn Enter trên thẻ gói chỉ bật/tắt gói, KHÔNG nâng cấp', upgrades.length === 0 && (await pack().getAttribute('aria-checked')) === 'false');
    await pack().click();

    // Lỗi lưu: giữ nguyên lựa chọn, báo cụ thể.
    state.applyFails = true;
    await pack().click();
    await save().click();
    await page.getByText(/Không tìm thấy công ty/).waitFor({ timeout: 10000 });
    check('Lỗi lưu: hiện thông báo tiếng Việt cụ thể, lựa chọn đang chọn còn nguyên, nút Lưu vẫn bấm lại được', (await pack().getAttribute('aria-checked')) === 'false' && (await save().isEnabled()));
    check('Lỗi lưu: không lộ mã/stack thô', !/Error|undefined|\bat \w+\.|prisma/i.test(await page.locator('.box.col').first().innerText()));
    state.applyFails = false;
    await save().click();
    await page.getByText('Đã lưu.').waitFor({ timeout: 10000 });
    check('Sau lỗi, bấm Lưu lại thành công', JSON.stringify(state.applied.at(-1)) === '[]');

    // Lỗi đọc: banner + Thử lại.
    state.modules = { available: true, enabled: [], error: 'Không đọc/đổi được gói chức năng: Docker chưa sẵn sàng.' };
    await page.reload();
    await page.getByRole('button', { name: /Tiếp tục/ }).waitFor({ timeout: 20000 });
    await next();
    await page.locator('#modsReload').waitFor({ timeout: 10000 });
    check('Lỗi đọc: có thông báo + nút "Thử lại", không có thẻ gói', (await page.getByText(/Docker chưa sẵn sàng/).count()) === 1 && (await pack().count()) === 0);
    state.modules = { available: true, enabled: ['vaccination'], error: null };
    await page.locator('#modsReload').click();
    await pack().waitFor({ timeout: 10000 });
    check('Thử lại thành công: hiện thẻ gói với trạng thái đúng', (await pack().getAttribute('aria-checked')) === 'true');

    // Không áp dụng (SaaS hoặc chưa cài): ẩn hẳn khối.
    state.modules = { available: false, enabled: [], error: null };
    await page.reload();
    await page.getByRole('button', { name: /Tiếp tục/ }).waitFor({ timeout: 20000 });
    await next();
    await page.getByText('Bản đang chạy và bản mới').waitFor({ timeout: 10000 });
    await page.waitForTimeout(600);
    check('Không áp dụng: không có khối "Gói chức năng bổ sung" ở bước Bản đang chạy', (await page.getByText('Gói chức năng bổ sung').count()) === 0 && (await pack().count()) === 0);

    check('không có ngoại lệ JavaScript', jsErrors.length === 0, jsErrors.join('; '));
  } catch (e) {
    failed++;
    console.log('LỖI KỊCH BẢN:', e.message);
  } finally {
    await browser.close();
    server.close();
  }
  console.log(failed === 0 ? `\nTẤT CẢ ĐẠT (${passed})` : `\n${failed} MỤC LỖI / ${passed} đạt`);
  process.exit(failed === 0 ? 0 : 1);
})();
