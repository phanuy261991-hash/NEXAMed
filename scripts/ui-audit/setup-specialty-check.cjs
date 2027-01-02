/* global require, process, console, __dirname, document */
// KIỂM "Loại phòng khám" ở TRÌNH CÀI ĐẶT (docs/DECISIONS.md #329/#330, mockup N0b) trên Chrome thật qua IP LAN HTTP: máy chủ cài đặt THẬT (`apps/setup/dist`) với dịch vụ giả
// (không chạm Docker, không ghi dữ liệu): ô chọn hiện ở bước Thông tin của kiểu LAN và VPS (không có ở SaaS), Khám tổng quát chọn sẵn, đổi sang Nhi khoa giữ nguyên khi quay lại,
// "Xem lại" có dòng "Loại phòng khám", bấm Cài đặt gửi đúng `specialty`. Cần build trước: `pnpm --filter @nexamed/setup build`.
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core node scripts/ui-audit/setup-specialty-check.cjs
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

const installs = [];
const ok = (id, title) => ({ id, title, detail: 'Đạt', status: 'ok', value: 'ok' });
const service = {
  detect: async () => ({ mode: 'install', setupVersion: '0.9.9', installedVersion: null, packageVersion: '0.9.9', services: [], upToDate: false, releaseNotes: null, incompleteInstall: false, lastUpgrade: null, hostInstallDir: 'C:\\NEXAMed', hostIps: [HOST] }),
  jobView: () => null,
  preflight: async () => [ok('docker', 'Docker'), ok('disk', 'Dung lượng ổ đĩa')],
  checkPort: async () => ok('port', 'Cổng truy cập'),
  checkBackupDir: async () => ok('backup', 'Thư mục sao lưu'),
  checkDns: async () => ok('dns', 'Tên miền'),
  validate: (body) => validateAnswers(body),
  review: (value) => { const plan = buildPlan(value); return { summary: [...plan.summary, ['Phiên bản', 'NEXAMed 0.9.9']], publicUrl: plan.publicUrl }; },
  startInstall: (body) => { const v = validateAnswers(body); if (v.ok) installs.push(v.value); return v.ok ? { ok: true } : { ok: false, errors: v.errors }; },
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
  const radio = (name) => page.getByRole('radio', { name });

  try {
    await page.goto(base);
    await page.getByRole('button', { name: /Tiếp tục/ }).waitFor({ timeout: 20000 });
    await next(); // Kiểm tra máy → Kiểu triển khai
    await next(); // Kiểu Tại phòng khám (mặc định) → Thông tin
    await page.getByText('Thông tin phòng khám').waitFor({ timeout: 10000 });

    // — Kiểu Tại phòng khám —
    check('LAN: có khối "Loại phòng khám" với 3 lựa chọn', (await page.getByRole('radiogroup', { name: 'Loại phòng khám' }).count()) === 1 && (await page.getByRole('radiogroup', { name: 'Loại phòng khám' }).getByRole('radio').count()) === 3);
    check('LAN: Khám tổng quát chọn sẵn, Nhi khoa chưa', (await radio('Khám tổng quát Khám chung cho mọi lứa tuổi.').getAttribute('aria-checked')) === 'true' && (await radio(/Nhi khoa/).getAttribute('aria-checked')) === 'false');
    const order = await page.evaluate(() => [...document.querySelectorAll('.box > .t')].map((e) => e.textContent.trim()));
    check('LAN: khối nằm giữa "Phòng khám" và khối địa chỉ', order[0] === 'Phòng khám' && order[1] === 'Loại phòng khám' && /địa chỉ/i.test(order[2] || ''), order.join(' | '));

    await page.fill('#f_clinicName', 'Phòng khám Nhi Sao Mai');
    await page.fill('#f_adminFullName', 'Nguyễn Văn An');
    await page.fill('#f_adminUsername', 'an.nguyen');
    await radio(/Nhi khoa/).click();
    check('LAN: chọn Nhi khoa thì thẻ Nhi khoa được chọn, thẻ Khám tổng quát bỏ chọn', (await radio(/Nhi khoa/).getAttribute('aria-checked')) === 'true' && (await radio(/Khám tổng quát/).getAttribute('aria-checked')) === 'false');
    check('LAN: chọn thẻ không làm mất chữ đã nhập', (await page.inputValue('#f_clinicName')) === 'Phòng khám Nhi Sao Mai' && (await page.inputValue('#f_adminUsername')) === 'an.nguyen');
    const fam = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('[data-specialty] h3')); return { family: s.fontFamily, weight: s.fontWeight, size: s.fontSize }; });
    check('LAN: tên thẻ cùng họ phông với thẻ "Kiểu triển khai" của trình cài đặt (Segoe UI)', /Segoe UI/.test(fam.family), `${fam.size}/${fam.weight}`);

    await next(); // → Gói chức năng bổ sung
    await next(); // → Sao lưu
    await page.fill('#f_backupDir', 'D:\\NEXAMed-backup');
    await next(); // → Xem lại
    await page.getByText('Xem lại trước khi cài').waitFor({ timeout: 10000 });
    const rows = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('table.sum tr')].map((tr) => [tr.querySelector('th').textContent.trim(), tr.querySelector('td').textContent.trim()])));
    check('Xem lại: có dòng "Loại phòng khám" = Nhi khoa', rows['Loại phòng khám'] === 'Nhi khoa', JSON.stringify(rows['Loại phòng khám']));
    const keys = Object.keys(rows);
    check('Xem lại: dòng nằm ngay sau "Phòng khám"', keys.indexOf('Loại phòng khám') === keys.indexOf('Phòng khám') + 1, keys.join(' | '));

    // Quay lại giữ nguyên lựa chọn
    await page.locator('#back').click();
    await page.locator('#back').click();
    await page.locator('#back').click(); // Xem lại → Sao lưu → Gói chức năng bổ sung → Thông tin
    await page.getByRole('radiogroup', { name: 'Loại phòng khám' }).waitFor({ timeout: 10000 });
    check('Quay lại bước Thông tin: vẫn là Nhi khoa', (await radio(/Nhi khoa/).getAttribute('aria-checked')) === 'true');

    await next(); // → Gói chức năng bổ sung
    await next(); // → Sao lưu
    await next(); // → Xem lại
    await page.getByText('Xem lại trước khi cài').waitFor({ timeout: 10000 });
    await page.getByRole('button', { name: 'Cài đặt' }).click();
    await page.waitForTimeout(1200);
    check('Bấm Cài đặt: máy chủ nhận specialty = pediatric', installs.length === 1 && installs[0].specialty === 'pediatric', JSON.stringify(installs[0]?.specialty));

    // — Kiểu VPS —
    await page.goto(base);
    await page.getByRole('button', { name: /Tiếp tục/ }).waitFor({ timeout: 20000 });
    await next();
    await page.locator('[data-profile="vps"]').click();
    await next();
    await page.getByText('Thông tin phòng khám').waitFor({ timeout: 10000 });
    check('VPS: có khối "Loại phòng khám", Khám tổng quát chọn sẵn', (await page.getByRole('radiogroup', { name: 'Loại phòng khám' }).count()) === 1 && (await radio(/Khám tổng quát/).getAttribute('aria-checked')) === 'true');

    // — Kiểu SaaS —
    await page.locator('#back').click();
    await page.locator('[data-profile="saas"]').click();
    await next();
    await page.getByText('Thông tin hệ thống và người vận hành').waitFor({ timeout: 10000 });
    check('SaaS: KHÔNG có khối "Loại phòng khám"', (await page.getByRole('radiogroup', { name: 'Loại phòng khám' }).count()) === 0);

    // — Nhiều cỡ màn hình, không cuộn ngang —
    await page.locator('#back').click();
    await page.locator('[data-profile="lan"]').click();
    await next();
    await page.getByRole('radiogroup', { name: 'Loại phòng khám' }).waitFor({ timeout: 10000 });
    for (const [w, h] of [[1280, 800], [1536, 864], [1920, 969]]) {
      await page.setViewportSize({ width: w, height: h });
      const m = await page.evaluate(() => ({ overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth, cards: [...document.querySelectorAll('[data-specialty]')].map((e) => Math.round(e.getBoundingClientRect().width)) }));
      check(`${w}×${h}: không cuộn ngang, ba thẻ cùng rộng`, !m.overflowX && m.cards.length === 3 && Math.max(...m.cards) - Math.min(...m.cards) <= 1, m.cards.join('/'));
    }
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
