/* global require, process, console, fetch */
// KIỂM THẬT "Lịch sử đăng nhập" (docs/DECISIONS.md #306 bổ sung, mockup chốt 27/11/2026) bằng Chrome thật:
//  - tạo tài khoản thử qua API; một trình duyệt THỨ HAI (cookie riêng) gõ sai mật khẩu 2 lần rồi đăng nhập đúng bằng form đăng nhập thật;
//  - trình duyệt quản trị mở Quản lý tài khoản → Sửa → tab "Lịch sử đăng nhập"; chính tài khoản đó xem khung "Đăng nhập gần đây";
//  - đối chiếu từng dòng với DB (chỉ ĐỌC), kiểm các trạng thái (tắt API thật nếu có OUTAGE_STOP/OUTAGE_START) và các cỡ màn hình.
//   PLAYWRIGHT_CORE=<..> UI_AUDIT_WEB=http://<IP>:<cổng> UI_AUDIT_USER=... UI_AUDIT_PASS=... PSQL="docker exec <pg> psql -U <u> -d <db> -At -c" node scripts/ui-audit/login-history-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5173';
const ADMIN = process.env.UI_AUDIT_USER || 'dev.admin';
const ADMIN_PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'login-history-check');
const PSQL = process.env.PSQL || 'docker exec nexamed-postgres-1 psql -U nexamed -d nexamed -At -c';
const OUTAGE_STOP = process.env.OUTAGE_STOP || '';
const OUTAGE_START = process.env.OUTAGE_START || '';
const EXPECT_UNKNOWN_IP = process.env.EXPECT_UNKNOWN_IP === '1'; // PC Windows/NAS không proxy: Docker che IP → "Không xác định"
fs.mkdirSync(OUT, { recursive: true });
const tag = Math.random().toString(36).slice(2, 8);
const TARGET = `lh.${tag}`;
const TARGET_PASS = 'Lh@12345678';
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|stack/;

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ');
const sh = (cmd) => execSync(cmd, { encoding: 'utf8', timeout: 120000 }).trim();
const sql = (q) => sh(`${PSQL} "${q.replace(/"/g, '\\"')}"`);

async function api(pathname, { method = 'GET', token, json } = {}) {
  const res = await fetch(WEB + '/api/v1' + pathname, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: json ? JSON.stringify(json) : undefined });
  const body = await res.json().catch(() => null);
  return { status: res.status, data: body && body.data !== undefined ? body.data : body };
}

async function uiLogin(page, username, password) {
  await page.goto(WEB + '/login');
  await page.fill('#username', username);
  await page.fill('#password', password);
  await page.press('#password', 'Enter');
}

(async () => {
  const cfg = await (await fetch(WEB + '/config.json')).json().catch(() => ({}));
  const adminLogin = await api('/auth/login', { method: 'POST', json: { tenantId: cfg.tenantId, username: ADMIN, password: ADMIN_PASS } });
  const adminToken = adminLogin.data.accessToken;
  const roles = (await api('/roles', { token: adminToken })).data;
  const doctorRole = (roles.items ?? roles).find((r) => /doctor|bác sĩ/i.test(`${r.code ?? ''} ${r.name}`));
  const me = (await api('/users/me', { token: adminToken })).data;
  // Danh sách tài khoản lọc theo chi nhánh: gán tài khoản thử vào chi nhánh của quản trị thì mới thấy trong danh sách.
  const created = await api('/users', { method: 'POST', token: adminToken, json: { username: TARGET, password: TARGET_PASS, fullName: `AAA Lịch sử ${tag}`, displayName: `AAA Lịch sử ${tag}`, roleIds: [doctorRole.id], ...(me.branchIds?.length ? { branchIds: me.branchIds.slice(0, 1) } : {}) } });
  check('tạo tài khoản thử qua API thật', created.status === 200 || created.status === 201, `${created.status}`);
  const targetId = created.data.id;

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const jsErrors = [];
  const newCtx = (size = { width: 1440, height: 900 }) => browser.newContext({ viewport: size, ignoreHTTPSErrors: process.env.UI_AUDIT_INSECURE_TLS === '1' });
  const adminCtx = await newCtx();
  const admin = await adminCtx.newPage();
  admin.on('pageerror', (e) => jsErrors.push(e.message));

  try {
    // ── 1. Quản trị: khung "Đăng nhập gần đây" của chính mình ──
    await uiLogin(admin, ADMIN, ADMIN_PASS);
    await admin.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
    await admin.waitForLoadState('networkidle');
    await admin.getByRole('button', { name: /Menu tài khoản/ }).click();
    await admin.getByRole('menuitem', { name: 'Thông tin tài khoản' }).click();
    const myDlg = admin.getByRole('dialog').first();
    await myDlg.getByText('Đăng nhập gần đây').waitFor({ timeout: 20000 });
    await myDlg.locator('table[aria-label="Đăng nhập gần đây"] tbody tr').first().waitFor({ timeout: 20000 });
    const myRows = await myDlg.locator('table[aria-label="Đăng nhập gần đây"] tbody tr').count();
    const firstRow = flat(await myDlg.locator('table[aria-label="Đăng nhập gần đây"] tbody tr').first().innerText());
    check('Thông tin tài khoản: khung "Đăng nhập gần đây" có tối đa 10 dòng, dòng đầu là lần đăng nhập vừa rồi "Thành công" kèm trình duyệt Chrome', myRows >= 1 && myRows <= 10 && /Thành công/.test(firstRow) && /Chrome \d+/.test(firstRow), `${myRows} dòng; ${firstRow}`);
    const ipCell = firstRow.match(/Thành công\s+(\S+(?:\s\S+)?)\s+Chrome/)?.[1] ?? '';
    check(EXPECT_UNKNOWN_IP ? 'địa chỉ máy hiện "Không xác định" (Docker che IP thật)' : 'địa chỉ máy hiện một IP thật (không phải "Không xác định")', EXPECT_UNKNOWN_IP ? /Không xác định/.test(firstRow) : !/Không xác định/.test(firstRow), ipCell);
    await admin.screenshot({ path: path.join(OUT, '01-cua-toi.png') });
    await admin.keyboard.press('Escape');
    await myDlg.getByRole('button', { name: /Đóng|✕|X/ }).first().click().catch(() => {});

    // ── 2. Trình duyệt thứ hai (cookie riêng = "máy lạ"): sai mật khẩu 2 lần rồi đăng nhập đúng bằng form thật ──
    const userCtx = await newCtx();
    const user = await userCtx.newPage();
    user.on('pageerror', (e) => jsErrors.push(e.message));
    for (let i = 0; i < 2; i++) {
      await uiLogin(user, TARGET, 'Sai@mat.khau1');
      await user.getByText(/không đúng|sai|không hợp lệ/i).first().waitFor({ timeout: 15000 }).catch(() => {});
    }
    await uiLogin(user, TARGET, TARGET_PASS);
    await user.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
    check('tài khoản thử đăng nhập được bằng form thật sau 2 lần sai', true);

    // ── 3. Đối chiếu DB (chỉ đọc) ──
    const dbRows = sql(`select action||'|'||coalesce(ip,'NULL') from audit_log where entity_type='user_account' and entity_id='${targetId}' and action like 'auth.login%' order by occurred_at desc, id desc`).split('\n');
    check('DB: có đúng 3 dòng nhật ký đăng nhập (1 thành công, 2 sai mật khẩu)', dbRows.length === 3 && dbRows[0].startsWith('auth.login_success') && dbRows.slice(1).every((r) => r.startsWith('auth.login_failed')), dbRows.join(' ; '));
    if (EXPECT_UNKNOWN_IP) check('DB: IP cổng Docker KHÔNG bị ghi như IP máy (ghi null)', dbRows.every((r) => r.endsWith('|NULL')), dbRows.join(' ; '));

    // ── 4. Quản trị: Sửa tài khoản → tab Lịch sử đăng nhập ──
    await admin.goto(WEB + '/admin/catalog-organization');
    await admin.getByRole('button', { name: 'Quản lý tài khoản' }).or(admin.getByRole('tab', { name: 'Quản lý tài khoản' })).first().click();
    await admin.getByPlaceholder(/Tìm/).first().fill(`AAA Lịch sử ${tag}`); // ô tìm khớp theo họ tên, không theo tên đăng nhập
    await admin.getByRole('button', { name: 'Sửa' }).first().waitFor({ timeout: 20000 });
    await admin.getByRole('button', { name: 'Sửa' }).first().click();
    await admin.getByRole('tab', { name: 'Lịch sử đăng nhập' }).click();
    await admin.getByText('Đăng nhập gần nhất').waitFor({ timeout: 20000 });
    const body = flat(await admin.locator('form').filter({ hasText: 'Sửa tài khoản' }).first().innerText());
    check('tab Lịch sử đăng nhập: tab con "Tất cả 3" và "Thất bại 2"', /Tất cả 3/.test(body) && /Thất bại 2/.test(body), body.slice(0, 200));
    const table = admin.locator('table[aria-label="Lịch sử đăng nhập"] tbody tr');
    const texts = (await table.allInnerTexts()).map(flat);
    check('3 dòng đúng thứ tự mới nhất trước: Thành công, Sai mật khẩu, Sai mật khẩu', texts.length === 3 && /Thành công/.test(texts[0]) && /Sai mật khẩu/.test(texts[1]) && /Sai mật khẩu/.test(texts[2]), texts.join(' | '));
    check('mỗi dòng có trình duyệt thật (Chrome …) và địa chỉ máy', texts.every((t) => /Chrome \d+/.test(t) && (EXPECT_UNKNOWN_IP ? /Không xác định/.test(t) : !/Không xác định/.test(t))));
    check('tóm tắt: "Thất bại 7 ngày qua 2 lần"', /Thất bại 7 ngày qua 2 lần/.test(body));
    check('chân hộp: có nút "Đóng", KHÔNG có "Lưu thay đổi"; dòng "Hiển thị 3 lần gần nhất"', (await admin.getByRole('button', { name: 'Đóng' }).count()) >= 1 && (await admin.getByRole('button', { name: 'Lưu thay đổi' }).count()) === 0 && /Hiển thị 3 lần gần nhất/.test(body));
    await admin.screenshot({ path: path.join(OUT, '02-quan-tri-tab.png') });
    await admin.getByRole('tab', { name: /^Thất bại/ }).click();
    await admin.waitForTimeout(800);
    const failedTexts = (await admin.locator('table[aria-label="Lịch sử đăng nhập"] tbody tr').allInnerTexts()).map(flat);
    check('lọc "Thất bại": chỉ còn 2 dòng Sai mật khẩu', failedTexts.length === 2 && failedTexts.every((t) => /Sai mật khẩu/.test(t)));
    await admin.getByRole('tab', { name: /^Tất cả/ }).click();
    // Tab không có ở hộp "Thêm tài khoản".
    await admin.getByRole('button', { name: 'Đóng' }).click();
    await admin.getByRole('button', { name: /Thêm tài khoản/ }).click();
    check('hộp "Thêm tài khoản" KHÔNG có tab Lịch sử đăng nhập', (await admin.getByRole('tab', { name: 'Lịch sử đăng nhập' }).count()) === 0);
    await admin.getByRole('button', { name: 'Huỷ' }).click();

    // ── 5. Chính tài khoản thử (bác sĩ, không có quyền quản trị): xem lịch sử của mình ──
    await user.getByRole('button', { name: /Menu tài khoản/ }).click();
    await user.getByRole('menuitem', { name: 'Thông tin tài khoản' }).click();
    const userDlg = user.getByRole('dialog').first();
    await userDlg.getByText('Đăng nhập gần đây').waitFor({ timeout: 20000 });
    await userDlg.locator('table[aria-label="Đăng nhập gần đây"] tbody tr').first().waitFor({ timeout: 20000 });
    const own = (await userDlg.locator('table[aria-label="Đăng nhập gần đây"] tbody tr').allInnerTexts()).map(flat);
    check('bác sĩ (không quyền quản trị) thấy lịch sử CỦA MÌNH: 3 dòng, 2 lần Sai mật khẩu', own.length === 3 && own.filter((t) => /Sai mật khẩu/.test(t)).length === 2, own.join(' | '));
    await user.screenshot({ path: path.join(OUT, '03-bac-si-cua-toi.png') });
    const forbidden = await api(`/users/${created.data.id}/login-history`, { token: (await api('/auth/login', { method: 'POST', json: { tenantId: cfg.tenantId, username: TARGET, password: TARGET_PASS } })).data.accessToken });
    check('bác sĩ gọi lịch sử của người khác (cùng API quản trị) → bị từ chối 403', forbidden.status === 403, `${forbidden.status}`);

    // ── 6. Mất kết nối THẬT: tab hiện lỗi tiếng Việt, bật lại bấm Thử lại ──
    if (OUTAGE_STOP && OUTAGE_START) {
      await admin.reload();
      await admin.getByRole('button', { name: 'Quản lý tài khoản' }).or(admin.getByRole('tab', { name: 'Quản lý tài khoản' })).first().click();
      await admin.getByPlaceholder(/Tìm/).first().fill(`AAA Lịch sử ${tag}`);
      await admin.getByRole('button', { name: 'Sửa' }).first().waitFor({ timeout: 20000 });
      await admin.getByRole('button', { name: 'Sửa' }).first().click();
      sh(OUTAGE_STOP);
      await admin.getByRole('tab', { name: 'Lịch sử đăng nhập' }).click();
      const alert = admin.getByRole('alert').first();
      await alert.waitFor({ timeout: 120000 });
      const text = flat(await alert.innerText());
      check('API tắt THẬT: tab báo lỗi tiếng Việt kèm "Thử lại", không lộ mã lỗi', !FORBIDDEN.test(text) && (await admin.getByRole('button', { name: 'Thử lại' }).count()) >= 1, text.slice(0, 120));
      await admin.screenshot({ path: path.join(OUT, '04-loi-api-tat.png') });
      sh(OUTAGE_START);
      for (let i = 0; i < 40; i++) {
        try { if ((await fetch(WEB + '/api/v1/health')).status < 500) break; } catch { /* chờ API lên lại */ }
        await admin.waitForTimeout(3000);
      }
      await admin.getByRole('button', { name: 'Thử lại' }).first().click();
      await admin.getByText('Đăng nhập gần nhất').waitFor({ timeout: 60000 });
      const rowsAfterRetry = await admin.locator('table[aria-label="Lịch sử đăng nhập"] tbody tr').count();
      // 3 lần đã kiểm ở trên + 1 lần đăng nhập qua API ở bước 403 → số dòng phải khớp DB.
      const dbCount = Number(sql(`select count(*) from audit_log where entity_type='user_account' and entity_id='${targetId}' and action like 'auth.login%'`));
      check('bật lại API, bấm Thử lại: lịch sử hiện đủ, khớp DB', rowsAfterRetry === dbCount && rowsAfterRetry >= 3, `${rowsAfterRetry} dòng, DB ${dbCount}`);
    }

    // ── 7. Cỡ màn hình: khung cá nhân (bảng ≥ 640px, danh sách hai dòng ở 390px), không tràn ngang. Không kiểm 360px: vỏ ứng dụng có menu trái cố định 240px, chưa có ngăn kéo cho điện thoại (có từ trước, ngoài phạm vi). ──
    for (const [w, h] of [[390, 844], [768, 1024], [1280, 720], [1920, 1080]]) {
      const ctx = await newCtx({ width: w, height: h });
      const page = await ctx.newPage();
      await uiLogin(page, TARGET, TARGET_PASS);
      await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
      await page.getByRole('button', { name: /Menu tài khoản/ }).click();
      await page.getByRole('menuitem', { name: 'Thông tin tài khoản' }).click();
      const d = page.getByRole('dialog').first();
      await d.getByText('Đăng nhập gần đây').waitFor({ timeout: 20000 });
      await page.waitForTimeout(800);
      const mobile = w < 640;
      const visibleList = mobile ? await d.locator('ul[aria-label="Đăng nhập gần đây"]').isVisible() : await d.locator('table[aria-label="Đăng nhập gần đây"]').isVisible();
      const over = await page.evaluate(() => { const dl = document.querySelector('[role=dialog]'); return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, dialog: dl ? dl.scrollWidth - dl.clientWidth : 0 }; });
      check(`${w}×${h}: ${mobile ? 'danh sách hai dòng' : 'bảng'} hiện đúng, không tràn ngang`, visibleList && over.page <= 1 && over.dialog <= 1, `lệch trang ${over.page}px, hộp ${over.dialog}px`);
      await page.screenshot({ path: path.join(OUT, `05-${w}x${h}.png`) });
      await ctx.close();
    }

    check('không có lỗi JS trong trang', jsErrors.length === 0, jsErrors.join(' | ').slice(0, 200));
    await userCtx.close();
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err.message || err).slice(0, 600));
    await admin.screenshot({ path: path.join(OUT, 'loi.png') }).catch(() => {});
  } finally {
    // Dọn: vô hiệu hoá tài khoản thử (lọc ĐÚNG tên tiền tố).
    if (targetId) await api(`/users/${targetId}`, { method: 'PATCH', token: adminToken, json: { isActive: false, version: (await api(`/users/${targetId}`, { token: adminToken })).data.version } }).catch(() => {});
    await browser.close();
  }

  const pass = results.filter(Boolean).length;
  console.log(`\nKẾT QUẢ: ${pass}/${results.length}  (ảnh ở ${OUT}; tài khoản thử ${TARGET})`);
  process.exit(pass === results.length ? 0 : 1);
})();
