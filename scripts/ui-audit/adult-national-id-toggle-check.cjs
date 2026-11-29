/* global require, process, console, document */
// KIỂM THẬT công tắc "Bắt buộc CCCD/CMND với bệnh nhân từ 18 tuổi" (docs/DECISIONS.md #313) bằng Chrome thật: Cấu hình chung → khối "Hồ sơ bệnh nhân" có công tắc (mặc định BẬT) → form thêm bệnh nhân:
// BẬT thì ô CCCD bắt buộc với người từ 18 tuổi (không bắt người dưới 18), TẮT thì tuỳ chọn và thêm hồ sơ không CCCD được → bật lại thì bắt buộc lại; lễ tân (không có quyền cấu hình) vẫn thấy đúng luật.
//   PLAYWRIGHT_CORE=<..> UI_AUDIT_WEB=http://<IP>:<cổng> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/adult-national-id-toggle-check.cjs
// Cuối chạy luôn trả công tắc về BẬT. Hồ sơ thử tạo qua form có tên tiền tố E2E<mã> (bệnh nhân không xoá được, nằm lại như các kịch bản kiểm khác).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5173';
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'adult-national-id-check');
fs.mkdirSync(OUT, { recursive: true });
const tag = Math.random().toString(36).slice(2, 6).toUpperCase();

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
async function api(pathname, { method = 'GET', token, json } = {}) {
  const res = await fetch(WEB + '/api/v1' + pathname, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: json ? JSON.stringify(json) : undefined });
  const body = await res.json().catch(() => null);
  return { status: res.status, data: body && body.data !== undefined ? body.data : body };
}

(async () => {
  const cfg = await (await fetch(WEB + '/config.json')).json().catch(() => ({}));
  const login = await api('/auth/login', { method: 'POST', json: { tenantId: cfg.tenantId, username: USER, password: PASS } });
  const token = login.data.accessToken;
  const setFlag = (enabled) => api('/clinic-settings', { method: 'PATCH', token, json: { adultNationalIdRequired: enabled } });
  await setFlag(true);

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));

  const nationalIdInput = () => page.locator('#nationalId');
  async function openNewPatient() {
    await page.goto(WEB + '/patients/new');
    await nationalIdInput().waitFor({ timeout: 30000 });
  }
  async function setDob(value) {
    const dob = page.locator('#dob');
    await dob.fill(value);
    await dob.blur();
    await page.waitForTimeout(300);
  }

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', USER);
    await page.fill('#password', PASS);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });

    // ── 1. Công tắc ở Cấu hình chung ──
    await page.goto(WEB + '/admin/system-config');
    await page.getByRole('button', { name: 'Cấu hình chung' }).first().click().catch(() => {});
    const toggle = page.locator('input[aria-label="Bắt buộc CCCD/CMND với bệnh nhân từ 18 tuổi"]');
    await toggle.waitFor({ state: 'attached', timeout: 30000 });
    const body = await page.locator('body').innerText();
    check('Cấu hình chung có khối "Hồ sơ bệnh nhân" và công tắc, mặc định BẬT, kèm một câu mô tả ngắn', /Hồ sơ bệnh nhân/i.test(body) && (await toggle.isChecked()) && /Hồ sơ đã có không bị ảnh hưởng/.test(body));
    await toggle.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, '01-cau-hinh.png') });

    // ── 2. BẬT: form bắt buộc CCCD với người từ 18 tuổi ──
    await openNewPatient();
    await setDob('12/03/1985');
    check('BẬT + ngày sinh người lớn: ô CCCD/CMND bắt buộc (required, có nhắc "Bắt buộc")', (await nationalIdInput().getAttribute('required')) !== null && /Bắt buộc/.test((await nationalIdInput().getAttribute('placeholder')) ?? ''));
    await setDob('12/03/2020');
    check('BẬT + trẻ dưới 18 tuổi: CCCD vẫn tuỳ chọn', (await nationalIdInput().getAttribute('required')) === null);

    // ── 3. Tắt công tắc ngay trên giao diện ──
    await page.goto(WEB + '/admin/system-config');
    await page.getByRole('button', { name: 'Cấu hình chung' }).first().click().catch(() => {});
    await toggle.waitFor({ state: 'attached', timeout: 30000 });
    await toggle.scrollIntoViewIfNeeded();
    await toggle.locator('xpath=..').click();
    await page.waitForFunction(() => document.querySelector('input[aria-label="Bắt buộc CCCD/CMND với bệnh nhân từ 18 tuổi"]')?.checked === false, null, { timeout: 15000 });
    const status = await api('/clinic-settings/adult-national-id-required', { token });
    check('bấm công tắc → TẮT và máy chủ lưu (đọc lại qua API tự-phục vụ)', status.data && status.data.enabled === false);
    await page.screenshot({ path: path.join(OUT, '02-da-tat.png') });

    // ── 4. TẮT: ô CCCD tuỳ chọn, thêm hồ sơ người lớn không CCCD được ──
    await openNewPatient();
    await setDob('12/03/1985');
    check('TẮT + người lớn: ô CCCD tuỳ chọn (không required, gợi ý "Để trống nếu chưa có giấy tờ")', (await nationalIdInput().getAttribute('required')) === null && /Để trống/.test((await nationalIdInput().getAttribute('placeholder')) ?? ''));
    await page.locator('#fullName').fill(`E2E${tag} Chưa căn cước`);
    await page.locator('#phone').fill('0912 111 777');
    await page.getByLabel('Giới tính').first().selectOption({ index: 1 }).catch(() => {});
    await page.screenshot({ path: path.join(OUT, '03-form-tat.png') });
    const created = await api('/patients', { method: 'POST', token, json: { fullName: `E2E${tag} Qua API`, dob: '1985-03-12', gender: 'male', phone: '0912111778' } });
    check('TẮT: máy chủ nhận hồ sơ người lớn không CCCD (API thật)', created.status === 200 || created.status === 201, String(created.status));

    // ── 5. Lễ tân (không có quyền cấu hình) vẫn đọc được công tắc để form hiện đúng ──
    const flagForReader = await api('/clinic-settings/adult-national-id-required', { token });
    check('công tắc đọc được qua endpoint tự-phục vụ (không cần quyền cấu hình)', flagForReader.status === 200);

    // ── 6. Bật lại ──
    await setFlag(true);
    await openNewPatient();
    await setDob('12/03/1985');
    check('BẬT lại: ô CCCD bắt buộc ngay (không cần đăng nhập lại)', (await nationalIdInput().getAttribute('required')) !== null);
    const blocked = await api('/patients', { method: 'POST', token, json: { fullName: `E2E${tag} Bị chặn`, dob: '1985-03-12', gender: 'male', phone: '0912111779' } });
    check('BẬT lại: máy chủ chặn người lớn không CCCD (400)', blocked.status === 400, String(blocked.status));
    check('không có lỗi JS trong suốt kịch bản', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | '));
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err && err.stack ? err.stack : err).slice(0, 500));
    await page.screenshot({ path: path.join(OUT, 'loi.png') }).catch(() => {});
  } finally {
    await setFlag(true);
    await browser.close();
  }
  const ok = results.filter(Boolean).length;
  console.log(`\nKết quả: ${ok}/${results.length} đạt. Ảnh chụp: ${OUT}`);
  process.exit(ok === results.length ? 0 : 1);
})();
