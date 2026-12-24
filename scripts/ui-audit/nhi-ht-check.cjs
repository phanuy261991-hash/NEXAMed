/* global require, process, console, document, window, getComputedStyle */
// KIỂM gói Nhi N-HT (#339) trên Chrome thật qua IP LAN HTTP (`pnpm dev:lan`, API chạy bản build mới):
//   A. Tiếp nhận: dải "Trẻ dưới 2 tháng tuổi, nên ưu tiên khám" — CHỈ hiện khi công tắc BẬT; "Đặt ưu tiên" tick ưu tiên + chọn lý do; "Bỏ qua"; người lớn không có dải.
//   B. Cấu hình chung: công tắc gợi ý ưu tiên (tự lưu) — lỗi lưu hiện thông báo cụ thể, bật được sau đó.
//   C. Lịch hẹn: trường "Loại lịch hẹn" ở Đặt lịch nhanh (5 loại seed), lỗi máy chủ giữ nguyên dữ liệu đang nhập, cột "Loại" + bộ lọc ở chế độ Danh sách.
//   D. Chỉ số xét nghiệm: ô Ngày/Tháng/Năm cạnh tuổi của khoảng tham chiếu.
// KHÔNG GHI vào CSDL: mọi yêu cầu ghi (POST/PATCH/PUT) tới /api/v1 (trừ đăng nhập/làm mới) là PHẢN HỒI GIẢ chặn ngay trong trình duyệt; yêu cầu ghi lạ → script dừng (exit 2).
// Sau khi chạy hãy đếm lại bảng appointment của công ty mẫu — phải bằng số cũ.
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty> UI_AUDIT_USER=giamdoc UI_AUDIT_PASS=... node scripts/ui-audit/nhi-ht-check.cjs
const os = require('os');
const path = require('path');
const fs = require('fs');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((infos) => infos ?? []).filter((i) => i.family === 'IPv4' && !i.internal);
  const rank = (a) => (/^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : 9);
  return all.map((i) => i.address).filter((a) => rank(a) < 9).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const TENANT = process.env.UI_AUDIT_TENANT || '01a262f6-34b8-7c05-bf6b-abd42fa13055';
const USER = process.env.UI_AUDIT_USER || 'giamdoc';
const PASS = process.env.UI_AUDIT_PASS || 'HoaHung@2026';
const LIST_DATE = process.env.UI_AUDIT_LIST_DATE || '2026-12-12'; // ngày công ty mẫu có nhiều lịch hẹn
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'nhi-ht-check');
fs.mkdirSync(OUT, { recursive: true });
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|\b50[0-4]\b|\b404\b|stack|UnprocessableEntity|NaN|APPOINTMENT_INVALID/;
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
const json = (status, data) => ({ status, contentType: 'application/json', body: JSON.stringify(status < 400 ? { data, meta: {} } : { error: data }) });

/** dd/MM/yyyy của ngày cách hôm nay `days` ngày (giờ Việt Nam). */
function vnDate(daysAgo) {
  const d = new Date(Date.now() + 7 * 3600_000 - daysAgo * 86_400_000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.route('**/config.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));

  // ── Trạng thái GIẢ (chỉ trong trình duyệt) ──
  const state = { infantEnabled: false, patchFails: true, createFails: true, writes: [] };
  await page.route(/\/api\/v1\/.*/, async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();
    if (method === 'GET' && /\/clinic-settings\/reception-infant-priority-suggestion$/.test(url)) return route.fulfill(json(200, { enabled: state.infantEnabled }));
    if (method === 'GET' && /\/clinic-settings$/.test(url)) {
      const res = await route.fetch();
      const body = await res.json();
      body.data.receptionInfantPrioritySuggestionEnabled = state.infantEnabled;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (method === 'GET') return route.fallback();
    if (/\/auth\/(login|refresh|logout)(\?|$)/.test(url)) return route.fallback();
    if (method === 'PATCH' && /\/clinic-settings$/.test(url)) {
      state.writes.push('PATCH clinic-settings');
      if (state.patchFails) return route.fulfill(json(500, { code: 'INTERNAL_ERROR', message: 'Internal Server Error' }));
      state.infantEnabled = JSON.parse(req.postData() ?? '{}').receptionInfantPrioritySuggestionEnabled ?? state.infantEnabled;
      return route.fulfill(json(200, { ok: true }));
    }
    if (method === 'POST' && /\/appointments$/.test(url)) {
      state.writes.push('POST appointments');
      const body = JSON.parse(req.postData() ?? '{}');
      state.lastCreate = body;
      if (state.createFails) return route.fulfill(json(422, { code: 'APPOINTMENT_INVALID_TYPE', message: 'Loại lịch hẹn không có trong danh mục hoặc đã bị ẩn.' }));
      return route.fulfill(
        json(200, { id: '99999999-9999-4999-8999-999999999999', bookingCode: 'LH0000000001', patientId: null, fullName: body.fullName, phone: body.phone, reason: body.reason ?? null, appointmentTypeCode: body.appointmentTypeCode ?? null, doctorId: body.doctorId, roomId: null, scheduledAt: body.scheduledAt, durationMinutes: body.durationMinutes, status: 'SCHEDULED', source: body.source, cancelReason: null, rescheduledFromId: null, noShowAutoMarked: false, version: 1 }),
      );
    }
    console.log('NGUY HIỂM: yêu cầu ghi lạ bị dừng:', method, url);
    await browser.close();
    process.exit(2);
  });
  page.on('requestfinished', (r) => {
    if (r.method() !== 'GET' && !/\/auth\//.test(r.url()) && !/\/(clinic-settings|appointments)$/.test(r.url())) {
      console.log('NGUY HIỂM: yêu cầu ghi lọt qua bộ chặn', r.method(), r.url());
      process.exit(2);
    }
  });

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', USER);
    await page.fill('#password', PASS);
    await page.locator('button[type=submit]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

    // ═══ A. Tiếp nhận — dải gợi ý ưu tiên ═══
    for (const enabled of [false, true]) {
      state.infantEnabled = enabled;
      await page.goto(`${WEB}/reception/new`);
      await page.locator('#fullName').waitFor({ timeout: 20000 });
      await page.fill('#fullName', 'Trẻ Kiểm Thử');
      await page.fill('#dob', vnDate(20));
      await page.waitForTimeout(600);
      const banner = page.getByRole('region', { name: 'Gợi ý ưu tiên khám cho trẻ sơ sinh' });
      const shown = (await banner.count()) > 0;
      check(`công tắc ${enabled ? 'BẬT' : 'TẮT'}, trẻ 20 ngày tuổi → ${enabled ? 'có' : 'KHÔNG có'} dải gợi ý`, shown === enabled);
      if (!enabled) continue;
      const text = await banner.innerText();
      check('dải ghi rõ tuổi + lý do gợi ý, không lộ mã thô', text.includes('Trẻ dưới 2 tháng tuổi, nên ưu tiên khám.') && text.includes('Lý do gợi ý: Trẻ em dưới 6 tuổi.') && !FORBIDDEN.test(text));
      await page.screenshot({ path: path.join(OUT, 'reception-banner.png') });
      check('chưa bấm thì chưa tự tick "Có ưu tiên" (chỉ gợi ý)', !(await page.locator('#intake-priority').isChecked()));
      await page.locator('#intake-infant-priority-apply').click();
      check('bấm "Đặt ưu tiên" → tick ưu tiên + dải biến mất', (await page.locator('#intake-priority').isChecked()) && (await banner.count()) === 0);
      const reason = await page.locator('#intake-priority-reason').inputValue();
      check('lý do ưu tiên tự điền "Trẻ em dưới 6 tuổi"', reason.includes('Trẻ em dưới 6 tuổi'), reason);
      // Bỏ qua
      await page.goto(`${WEB}/reception/new`);
      await page.locator('#fullName').waitFor();
      await page.fill('#dob', vnDate(20));
      await page.waitForTimeout(500);
      await page.locator('#intake-infant-priority-dismiss').click();
      check('bấm "Bỏ qua" → dải ẩn, chưa tick ưu tiên', (await banner.count()) === 0 && !(await page.locator('#intake-priority').isChecked()));
      // Người lớn / trẻ lớn hơn 2 tháng
      await page.fill('#dob', vnDate(120));
      await page.waitForTimeout(500);
      await page.goto(`${WEB}/reception/new`);
      await page.locator('#fullName').waitFor();
      await page.fill('#dob', vnDate(365 * 30));
      await page.waitForTimeout(500);
      check('người lớn → không có dải', (await banner.count()) === 0);
    }

    // ═══ B. Cấu hình chung — công tắc ═══
    state.infantEnabled = false;
    await page.goto(`${WEB}/admin/system-config`);
    await page.getByText('Cấu hình chung', { exact: true }).first().click();
    const toggle = page.getByRole('checkbox', { name: 'Gợi ý ưu tiên khám cho trẻ dưới 2 tháng tuổi' });
    await toggle.waitFor({ timeout: 20000 });
    check('công tắc hiện, mặc định TẮT, có mô tả "Mặc định tắt"', !(await toggle.isChecked()) && (await page.locator('body').innerText()).includes('Mặc định tắt.'));
    await toggle.click({ force: true });
    await page.waitForTimeout(800);
    const afterFail = await page.locator('body').innerText();
    check('lưu lỗi → có thông báo, không lộ "Internal Server"/mã thô', !FORBIDDEN.test(afterFail), afterFail.match(FORBIDDEN)?.[0]);
    await page.screenshot({ path: path.join(OUT, 'config-toggle-error.png') });
    state.patchFails = false;
    await page.reload();
    await page.getByText('Cấu hình chung', { exact: true }).first().click();
    await toggle.waitFor();
    await toggle.click({ force: true });
    await page.waitForTimeout(800);
    check('lưu được → công tắc BẬT', await toggle.isChecked());

    // ═══ C. Lịch hẹn ═══
    await page.goto(`${WEB}/appointments`);
    await page.getByTitle(/Đặt lịch nhanh/).first().click();
    const typeInput = page.locator('#quick-create-type');
    await typeInput.waitFor({ timeout: 20000 });
    check('trường "Loại lịch hẹn" hiện, mặc định "Khám bệnh"', (await typeInput.inputValue()) === 'Khám bệnh');
    const panel = typeInput.locator('xpath=ancestor::div[contains(@class,"fixed")][1]');
    await typeInput.click();
    const optionsText = await page.locator('body').innerText();
    check('5 loại seed có trong danh sách chọn', ['Khám bệnh', 'Tái khám', 'Dinh dưỡng', 'Tiêm chủng', 'Khác'].every((n) => optionsText.includes(n)));
    await page.screenshot({ path: path.join(OUT, 'appointment-type-options.png') });
    await page.getByRole('option', { name: 'Tiêm chủng' }).click();
    await panel.locator('#quick-create-phone').fill('0900123456');
    await panel.locator('#quick-create-fullname').fill('Bé Kiểm Thử');
    await panel.getByRole('button', { name: 'Điện thoại', exact: true }).click();
    await panel.locator('button.justify-between:not([disabled])').first().click();
    const submit = panel.getByRole('button', { name: 'Lưu lịch hẹn' });
    if (await submit.isEnabled()) {
      await submit.click();
      await page.waitForTimeout(800);
      const errText = await page.locator('body').innerText();
      check('máy chủ từ chối → hiện thông báo tiếng Việt cụ thể, không lộ mã', errText.includes('Loại lịch hẹn không có trong danh mục hoặc đã bị ẩn.') && !/APPOINTMENT_INVALID/.test(errText));
      check('giữ nguyên loại đã chọn sau lỗi', (await typeInput.inputValue()) === 'Tiêm chủng');
      state.createFails = false;
      await submit.click();
      await page.waitForTimeout(800);
      check('đặt lại thành công → gửi đúng mã TIEM_CHUNG lên máy chủ', state.lastCreate?.appointmentTypeCode === 'TIEM_CHUNG', JSON.stringify(state.lastCreate?.appointmentTypeCode));
    } else {
      check('nút đặt lịch bật được sau khi nhập đủ (xem lại bộ chọn bác sĩ trong script)', false);
    }
    await page.keyboard.press('Escape');

    await page.goto(`${WEB}/appointments?date=${LIST_DATE}`);
    await page.getByRole('button', { name: 'Danh sách' }).click();
    await page.locator('#appointment-type-filter').waitFor({ timeout: 20000 });
    await page.getByRole('table', { name: 'Danh sách lịch hẹn' }).waitFor({ timeout: 20000 });
    const headers = await page.getByRole('columnheader').allInnerTexts();
    check('danh sách có cột "Loại"', headers.some((h) => h.trim().toLowerCase().startsWith('loại')), headers.join('|'));
    await page.screenshot({ path: path.join(OUT, 'appointment-list.png') });
    for (const width of [1280, 1920, 2560]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(300);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      const chipVisible = await page.getByText('Khám bệnh', { exact: true }).first().isVisible();
      check(`danh sách lịch hẹn rộng ${width}px: không tràn ngang, chip Loại hiện`, !overflow && chipVisible);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('#appointment-type-filter').click();
    await page.getByRole('option', { name: 'Tiêm chủng' }).click();
    await page.waitForTimeout(800);
    const listText = await page.locator('body').innerText();
    check('lọc theo Tiêm chủng → hiện danh sách hoặc thông báo trống cụ thể, không lỗi thô', !FORBIDDEN.test(listText) && (listText.includes('Không có lịch hẹn thuộc loại này') || /Tiêm chủng/.test(listText)));
    await page.screenshot({ path: path.join(OUT, 'appointment-list-filtered.png') });

    // ═══ D. Chỉ số xét nghiệm — ô Ngày/Tháng/Năm ═══
    await page.goto(`${WEB}/admin/catalog-paraclinical`);
    await page.getByText('Chỉ số xét nghiệm', { exact: true }).first().click();
    await page.getByRole('button', { name: 'Thêm chỉ số' }).click();
    await page.getByRole('button', { name: /Thêm khoảng tham chiếu/ }).first().click();
    const unitSelects = await page.locator('select[aria-label*="Đơn vị tuổi"]').count();
    check('khoảng tham chiếu có ô chọn Ngày/Tháng/Năm cạnh tuổi', unitSelects >= 2, `thấy ${unitSelects} ô`);
    await page.screenshot({ path: path.join(OUT, 'lab-reference-units.png') });
  } catch (err) {
    failed++;
    console.log('LỖI script:', err && err.message);
    await page.screenshot({ path: path.join(OUT, 'script-error.png') }).catch(() => {});
  }

  console.log(`\nGhi giả bị chặn: ${state.writes.join(', ') || '(không)'}`);
  await browser.close();
  console.log(failed === 0 ? '\nTẤT CẢ ĐẠT' : `\n${failed} MỤC LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})();
