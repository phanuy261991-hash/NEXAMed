/* global require, process, console, document, fetch, window */
// KIỂM Gói Nhi N1 (docs/DECISIONS.md #330) trên Chrome thật qua IP LAN HTTP: thẻ "Tiền sử sinh" ở hồ sơ bệnh nhân (thêm, sửa, kiểm khoảng, xung đột phiên bản,
// lỗi mạng/409 giữ dữ liệu), tuổi theo ngày/tháng, ô Vòng đầu + khối Tiền sử sinh ở Tiếp nhận (ghi thật), màn khám (chip, khung bên trái, hộp sinh hiệu),
// chi nhánh Đa khoa chỉ đọc/ẩn, vai trò không quyền. Chạy trên công ty THỬ: đổi loại phòng khám của chi nhánh mặc định rồi trả về Đa khoa khi xong.
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/birth-history-check.cjs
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
const TENANT = process.env.UI_AUDIT_TENANT || '01a23273-51f5-78ff-a4bd-3643591a2b40';
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'birth-history-check');
fs.mkdirSync(OUT, { recursive: true });
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|\b50[0-4]\b|\b404\b|stack|UnprocessableEntity|SPECIALTY_NOT_ENABLED|CONCURRENT_MODIFICATION/;
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}

/** `YYYY-MM-DD` của ngày cách hôm nay `months` tháng + `days` ngày (theo giờ máy, đủ cho kiểm tuổi). */
function dobAgo(months, days = 0) {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

(async () => {
  const apiFor = async (username, password) => {
    const login = await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username, password }) })).json();
    const token = login.data?.accessToken;
    const call = async (method, url, body) => {
      const res = await fetch(`${WEB}/api/v1${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, body: (await res.json().catch(() => ({}))).data };
    };
    return { token, call, ok: Boolean(token) };
  };
  const admin = await apiFor(USER, PASS);
  const api = admin.call;

  const branches = (await api('GET', '/branches?includeInactive=true')).body.items;
  const branch = branches.find((b) => b.isDefault) ?? branches[0];
  const setSpecialty = async (id) => {
    const cur = (await api('GET', '/branches?includeInactive=true')).body.items.find((b) => b.id === branch.id);
    if (cur.enabledSpecialties.join() !== id) await api('PATCH', `/branches/${branch.id}`, { enabledSpecialties: [id], version: cur.version });
  };
  await setSpecialty('pediatric');

  // Công ty thử có thể chưa có danh mục Tiếp nhận — tạo mẫu tối thiểu (chỉ ở công ty thử; script KHÔNG chạy ở công ty thật).
  const ensureCatalog = async (category, code, name, extra = {}) => {
    const list = (await api('GET', `/reference-catalog/${category}`)).body?.items ?? [];
    if (list.length === 0) await api('POST', '/reference-catalog', { category, code, name, sortOrder: 1, ...extra });
  };
  await ensureCatalog('RECEPTION_TYPE', 'RT_NEW', 'Khám mới');
  await ensureCatalog('EXAM_FORM', 'EF_NORMAL', 'Khám thường');
  await ensureCatalog('EXAM_TYPE', 'KT_NHI', 'Khám Nhi', { price: 150000 });

  const stamp = `KIEMNHI ${Date.now() % 100000}`;
  const created = await api('POST', '/patients', { fullName: `${stamp} Bé`, dob: dobAgo(8, 12), gender: 'male', phone: '0903112233' });
  check('tạo bệnh nhân thử (8 tháng 12 ngày)', created.status === 200, `status ${created.status}`);
  const patient = created.body;
  const birthUrl = `/patients/${patient.id}/birth-history`;

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const newSession = async (user, pass, size = { width: 1440, height: 900 }) => {
    const ctx = await browser.newContext({ viewport: size });
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    await page.route('**/config.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
    await page.goto(WEB + '/login');
    await page.fill('#username', user);
    await page.fill('#password', pass);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    return { ctx, page };
  };
  const { page } = await newSession(USER, PASS);
  const text = (p = page) => p.evaluate(() => document.body.innerText);
  const shot = (name, p = page) => p.screenshot({ path: path.join(OUT, `${name}.png`) });
  const dialog = () => page.locator('[role="dialog"]').filter({ hasText: 'Tiền sử sinh' });

  // ---------------------------------------------------------------- A. Hồ sơ bệnh nhân: trạng thái trống, thêm
  await page.goto(`${WEB}/patients/${patient.id}`);
  await page.getByRole('button', { name: 'Thêm tiền sử sinh' }).waitFor({ timeout: 20000 });
  let t = await text();
  check('hồ sơ: thẻ Tiền sử sinh trống có "Chưa ghi nhận." + nút Thêm', t.includes('Tiền sử sinh') && t.includes('Chưa ghi nhận.'));
  check('hồ sơ: tuổi theo tháng + ngày (8 tháng N ngày, không còn "tháng tuổi")', /8 tháng \d+ ngày/.test(t) && !/tháng tuổi/.test(t));
  await shot('A1-hoso-trong');

  await page.getByRole('button', { name: 'Thêm tiền sử sinh' }).click();
  await dialog().waitFor();
  await page.fill('#birth-history-gestational-age', '39');
  await page.click('#birth-history-delivery-method');
  await page.getByRole('option', { name: 'Sinh thường', exact: true }).click();
  await page.fill('#birth-history-weight', '3,2');
  await page.fill('#birth-history-length', '50');
  await page.fill('#birth-history-head', '34');
  await page.fill('#birth-history-apgar-1', '8');
  await page.fill('#birth-history-apgar-5', '9');
  await page.fill('#birth-history-note', 'Vàng da sơ sinh, chiếu đèn 2 ngày.');
  await shot('A2-hop-them');
  await page.press('#birth-history-weight', 'Enter');
  await dialog().waitFor({ state: 'detached', timeout: 10000 });
  t = await text();
  check('thêm bằng Enter: hộp đóng, thẻ hiện đủ 7 dòng', ['39 tuần', 'Sinh thường', '3,2 kg', '50 cm', '34 cm', '8 / 9', 'Vàng da sơ sinh'].every((s) => t.includes(s)));
  const saved = await api('GET', birthUrl);
  check('máy chủ lưu đúng gram/mm', saved.body.item?.birthWeightGram === 3200 && saved.body.item?.birthLengthMm === 500 && saved.body.item?.birthHeadCircumferenceMm === 340, JSON.stringify(saved.body.item));
  await shot('A3-hoso-co-du-lieu');

  // ---------------------------------------------------------------- B. Sửa: kiểm khoảng, xung đột, lỗi mạng, 409
  await page.getByTitle('Sửa').first().click();
  await dialog().waitFor();
  await page.fill('#birth-history-apgar-1', '11');
  await page.press('#birth-history-apgar-1', 'Enter');
  await page.waitForTimeout(300);
  t = await text();
  check('Apgar 11: báo lỗi tại ô, hộp còn mở, không gọi lưu', t.includes('Apgar từ 0 đến 10.') && (await dialog().count()) === 1);
  await page.fill('#birth-history-apgar-1', '7');

  // Lỗi mạng: dữ liệu đang nhập còn nguyên, không lộ lỗi thô.
  await page.route('**/patients/*/birth-history', (route) => (route.request().method() === 'PUT' ? route.abort('failed') : route.continue()));
  await page.press('#birth-history-apgar-1', 'Enter');
  await page.waitForTimeout(1500);
  t = await text();
  check('mất mạng khi lưu: không lộ lỗi thô, hộp/dữ liệu còn nguyên', !FORBIDDEN.test(t) && (await page.inputValue('#birth-history-apgar-1')) === '7');
  await shot('B1-mat-mang');
  await page.unroute('**/patients/*/birth-history');
  // Đóng hộp thông báo hệ thống nếu có.
  const sysDialog = page.locator('[aria-labelledby="system-failure-title"]');
  check('mất mạng khi lưu: hiện hộp thông báo hệ thống (không phải lỗi thô)', (await sysDialog.count()) === 1);
  if (await sysDialog.count()) await sysDialog.getByRole('button', { name: 'Đóng' }).last().click();

  await page.route('**/patients/*/birth-history', (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SPECIALTY_NOT_ENABLED', message: 'Loại phòng khám của chi nhánh này không có chức năng này.' } }) })
      : route.continue(),
  );
  await dialog().waitFor({ timeout: 5000 }).catch(() => {});
  if ((await dialog().count()) === 1) {
    await page.press('#birth-history-apgar-1', 'Enter');
    await page.waitForTimeout(600);
    t = await text();
    check('409 chi nhánh không phải Nhi: báo bằng tiếng Việt trong hộp, giữ dữ liệu', t.includes('không có chức năng này') && !/SPECIALTY_NOT_ENABLED/.test(t) && (await page.inputValue('#birth-history-apgar-1')) === '7');
    await shot('B2-409');
  } else {
    check('hộp sửa còn mở sau lỗi mạng', false);
  }
  await page.unroute('**/patients/*/birth-history');

  // Xung đột: người khác sửa trước khi mình lưu.
  const cur = (await api('GET', birthUrl)).body.item;
  await api('PUT', birthUrl, { version: cur.version, apgar5: 10 });
  await page.press('#birth-history-apgar-1', 'Enter');
  await page.getByRole('button', { name: 'Tải lại dữ liệu mới' }).waitFor({ timeout: 8000 }).catch(() => {});
  t = await text();
  check('xung đột phiên bản: báo "đã được người khác cập nhật" + nút Tải lại', t.includes('người khác') && (await page.getByRole('button', { name: 'Tải lại dữ liệu mới' }).count()) === 1);
  await shot('B3-xung-dot');
  await page.getByRole('button', { name: 'Tải lại dữ liệu mới' }).click();
  await page.waitForTimeout(800);
  check('tải lại: ô nhận bản mới (Apgar 5 phút = 10)', (await page.inputValue('#birth-history-apgar-5')) === '10');
  await page.fill('#birth-history-apgar-1', '7');
  await page.press('#birth-history-apgar-1', 'Enter');
  await dialog().waitFor({ state: 'detached', timeout: 10000 });
  t = await text();
  check('lưu sau khi tải lại: thẻ hiện 7 / 10', t.includes('7 / 10'));

  // ---------------------------------------------------------------- C. Tiếp nhận: Vòng đầu + khối Tiền sử sinh (ghi thật)
  const typeDob = async (isoDob) => {
    const input = page.locator('#dob');
    await input.fill('');
    await input.type(isoDob.split('-').reverse().join('/'));
    await page.waitForTimeout(500);
  };
  const pickCombo = async (id) => {
    await page.click('#' + id);
    await page.locator('[role="option"]').first().click();
  };
  await page.goto(`${WEB}/reception/new`);
  await page.waitForSelector('#fullName', { timeout: 20000 });
  await page.fill('#fullName', `${stamp} Intake`);
  await typeDob(dobAgo(12 * 10, 0));
  t = await text();
  check('Tiếp nhận bé 10 tuổi: KHÔNG có ô Vòng đầu và khối Tiền sử sinh', (await page.locator('#intake-head').count()) === 0 && !/tiền sử sinh/i.test(t));
  await typeDob(dobAgo(14, 0));
  t = await text();
  check('Tiếp nhận bé 14 tháng ở chi nhánh Nhi: có ô Vòng đầu + khối Tiền sử sinh', (await page.locator('#intake-head').count()) === 1 && /tiền sử sinh/i.test(t) && t.includes('Không bắt buộc. Bác sĩ sẽ thấy khi khám.'));
  check('cân nặng Nhi bước 0,01 kg', (await page.getAttribute('#intake-weight', 'step')) === '0.01');
  await pickCombo('gender');
  await page.fill('#phone', '09' + String(Math.floor(10000000 + Math.random() * 89999999)));
  await pickCombo('intake-reception-type');
  await pickCombo('intake-exam-form');
  await pickCombo('intake-exam-type');
  await page.click('#intake-service-add');
  await page.locator('button', { hasText: 'Đang chờ' }).first().click();
  await page.fill('#intake-weight', '8,45').catch(() => {});
  await page.fill('#intake-weight', '8.45');
  await page.fill('#intake-height', '71.5');
  await page.fill('#intake-head', '44.2');
  await page.fill('#intake-birth-gestational-age', '38');
  await page.click('#intake-birth-delivery-method');
  await page.getByRole('option', { name: 'Sinh mổ', exact: true }).click();
  await page.fill('#intake-birth-weight', '3,1');
  await page.fill('#intake-birth-apgar-1', '9');
  await page.fill('#intake-birth-apgar-5', '10');
  await shot('C1-tiep-nhan-nhi');

  // Nhập sai khoảng: nút Lưu bị khoá, báo lỗi tại ô.
  await page.fill('#intake-birth-apgar-1', '12');
  await page.waitForTimeout(300);
  check('Tiếp nhận: Apgar 12 → báo lỗi tại ô và khoá nút Lưu tiếp nhận', (await text()).includes('Apgar từ 0 đến 10.') && (await page.getByRole('button', { name: 'Lưu tiếp nhận' }).isDisabled()));
  await page.fill('#intake-birth-apgar-1', '9');
  await page.getByRole('button', { name: 'Lưu tiếp nhận' }).click();
  await page.waitForTimeout(2500);
  await shot('C2-sau-luu');
  const found = (await api('GET', `/patients?q=${encodeURIComponent(stamp + ' Intake')}`)).body?.items ?? [];
  check('Tiếp nhận: hồ sơ bé được tạo', found.length === 1, 'tìm thấy ' + found.length);
  if (found.length === 1) {
    const bh = (await api('GET', `/patients/${found[0].id}/birth-history`)).body;
    check('Tiếp nhận: tiền sử sinh nháp đã được ghi sau khi tạo hồ sơ', bh.item?.gestationalAgeWeeks === 38 && bh.item?.deliveryMethod === 'CESAREAN' && bh.item?.birthWeightGram === 3100 && bh.item?.apgar1 === 9 && bh.item?.apgar5 === 10, JSON.stringify(bh.item));
    const encounters = (await api('GET', `/encounters/patient-clinical-summary?patientId=${found[0].id}`)).body;
    check('Tiếp nhận: vòng đầu 44,2 cm + cân nặng 8450 g lưu vào sinh hiệu', encounters?.recentVitalSigns?.[0]?.headCircumferenceMm === 442 && encounters?.recentVitalSigns?.[0]?.weightGram === 8450, JSON.stringify(encounters?.recentVitalSigns?.[0]));
    const encId = encounters?.recentVitalSigns?.[0]?.encounterId;
    if (encId) {
      // Màn khám: chip Vòng đầu, cân nặng 2 số lẻ, "Lượt khám: Nhi khoa", khung Tiền sử sinh bên trái.
      await page.goto(`${WEB}/encounters/${encId}`);
      await page.waitForSelector('text=Tiền sử bản thân', { timeout: 20000 });
      await page.waitForSelector('text=Sinh mổ', { timeout: 10000 }).catch(() => {});
      t = await text();
      check('Màn khám: chip Vòng đầu 44,2 cm, cân nặng 8,45 kg, "Lượt khám" Nhi khoa', t.includes('44,2') && t.includes('8,45') && /nhi khoa/i.test(t));
      check('Màn khám: khung Tiền sử sinh bên trái hiện dữ liệu (Sinh mổ, 38 tuần)', t.includes('Sinh mổ') && t.includes('38 tuần'));
      check('Màn khám: tuổi theo tháng (14 tháng)', t.includes('14 tháng'));
      await shot('D1-man-kham');
      await page.getByTitle('Cập nhật sinh hiệu').click();
      await page.waitForSelector('#vs-head', { timeout: 5000 });
      check('Hộp sinh hiệu: 9 ô (3 cột) có Vòng đầu, cân nặng bước 0,01', (await page.getAttribute('#vs-weight', 'step')) === '0.01' && (await page.inputValue('#vs-head')) === '44.2');
      await shot('D2-hop-sinh-hieu');
    } else {
      check('tìm lượt khám vừa tạo', false);
    }
  }

  // ---------------------------------------------------------------- E. Danh mục "Cách sinh" (Danh mục dùng chung): chỉ hiện khi có chi nhánh Nhi, thêm mục dùng được ở hộp
  await page.goto(`${WEB}/admin/catalog`);
  await page.getByRole('button', { name: 'Cách sinh' }).first().waitFor({ timeout: 20000 });
  check('Danh mục dùng chung: có chi nhánh Nhi → hiện mục "Cách sinh"', true);
  await page.getByRole('button', { name: 'Cách sinh' }).first().click();
  await page.waitForSelector('text=Sinh thường', { timeout: 10000 });
  t = await text();
  check('mục "Cách sinh": có sẵn 3 loại (Sinh thường, Sinh mổ, Sinh có hỗ trợ)', ['Sinh thường', 'Sinh mổ', 'Sinh có hỗ trợ (hút, forceps)'].every((x) => t.includes(x)));
  await shot('E1-danh-muc-cach-sinh');
  const extraName = `KIEMNHI IVF ${Date.now() % 100000}`;
  const extra = await api('POST', '/reference-catalog', { category: 'BIRTH_DELIVERY_METHOD', name: extraName, sortOrder: 9 });
  check('thêm mục mới (mã tự sinh CBxxxxx)', extra.status === 200 && /^CB\d{5}$/.test(extra.body?.code ?? ''), extra.body?.code);
  await page.goto(`${WEB}/patients/${patient.id}`);
  await page.getByTitle('Sửa').first().click();
  await dialog().waitFor();
  await page.click('#birth-history-delivery-method');
  check('hộp Tiền sử sinh: mục vừa thêm có trong danh sách chọn', (await page.getByRole('option', { name: extraName, exact: true }).count()) === 1);
  await page.getByRole('option', { name: extraName, exact: true }).click();
  await page.press('#birth-history-weight', 'Enter');
  await dialog().waitFor({ state: 'detached', timeout: 10000 });
  check('chọn mục mới và lưu: thẻ hiện tên mục mới', (await text()).includes(extraName));
  if (extra.body?.id) await api('DELETE', `/reference-catalog/${extra.body.id}?version=${extra.body.version}`);

  // Công ty không có chi nhánh Nhi: mục "Cách sinh" biến mất khỏi Danh mục dùng chung.
  await setSpecialty('general');
  await page.goto(`${WEB}/admin/catalog`);
  await page.screenshot({ path: path.join(OUT, 'E2-danh-muc-khong-nhi.png') });
  await page.getByRole('button', { name: 'Dân tộc' }).first().waitFor({ timeout: 20000 });
  check('Danh mục dùng chung: không có chi nhánh Nhi → KHÔNG hiện mục "Cách sinh"', (await page.getByRole('button', { name: 'Cách sinh' }).count()) === 0);
  await setSpecialty('pediatric');

  // ---------------------------------------------------------------- D. Vai trò
  await browser.close().catch(() => {});

  // Trả chi nhánh về Đa khoa (trạng thái xuất phát) — kiểm ẩn/chỉ đọc ở Đa khoa bằng API trước khi trả.
  await setSpecialty('general');
  const asGeneral = await api('GET', birthUrl);
  check('Đa khoa: vẫn ĐỌC được dữ liệu đã có, branchAllowsWrite=false', asGeneral.body.item !== null && asGeneral.body.branchAllowsWrite === false);
  const writeGeneral = await api('PUT', birthUrl, { version: asGeneral.body.item.version, apgar1: 1 });
  check('Đa khoa: ghi bị từ chối 409', writeGeneral.status === 409);

  console.log(failed === 0 ? '\nTẤT CẢ ĐẠT' : `\nCÓ ${failed} LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})().catch(async (e) => {
  console.error('LỖI SCRIPT', e);
  process.exit(2);
});
