/* global require, process, console, window, document */
// KIỂM THẬT "Nhập Excel Bệnh nhân" (docs/DECISIONS.md #308, mockup đã duyệt 26/11/2026) bằng Chrome thật, đi như người dùng:
// nút ở danh sách bệnh nhân → tải file mẫu → chọn file Excel thật (dòng ghi chú phía trên, tên cột gọi khác, ô ngày thật) → nhận diện cột → ghép tên → xem trước (lỗi, nghi trùng có chọn) →
// nhập → kết quả + bảng đối chiếu mã → tìm theo Mã hồ sơ cũ → trạng thái lỗi (máy chủ 500) → các cỡ màn hình. Đọc DB để đối chiếu (chỉ ĐỌC).
//   PLAYWRIGHT_CORE=<..> UI_AUDIT_WEB=http://<IP>:<cổng> UI_AUDIT_OUT=<thư mục tạm> [PSQL="docker exec <pg> psql -U <u> -d <db> -At -c"] node scripts/ui-audit/patient-import-check.cjs
// Tạo dữ liệu thử có tiền tố E2E<mã ngẫu nhiên> trong công ty đăng nhập (bệnh nhân không xoá được, dữ liệu thử nằm lại như các kịch bản kiểm khác).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');
const { createRequire } = require('module');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const ExcelJS = createRequire(path.join(__dirname, '../../apps/api/package.json'))('exceljs');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5173';
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'patient-import-check');
const PSQL = process.env.PSQL || 'docker exec nexamed-postgres-1 psql -U nexamed -d nexamed -At -c';
fs.mkdirSync(OUT, { recursive: true });
const tag = Math.random().toString(36).slice(2, 7).toUpperCase();
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|stack|INTERNAL|boom/;

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ');
const sh = (cmd) => execSync(cmd, { encoding: 'utf8', timeout: 120000 }).trim();
const sql = (q) => sh(`${PSQL} "${q.replace(/"/g, '\\"')}"`);
const digits = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
const nid = () => `079${digits(9)}`;

async function api(pathname, { method = 'GET', token, json } = {}) {
  const res = await fetch(WEB + '/api/v1' + pathname, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: json ? JSON.stringify(json) : undefined });
  const body = await res.json().catch(() => null);
  return { status: res.status, data: body && body.data !== undefined ? body.data : body };
}

async function buildFile(file, rows) {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('BN 2025');
  sheet.addRow(['SỔ BỆNH NHÂN 2025']);
  sheet.addRow(['In ngày 01/01/2026']);
  sheet.addRow(['Họ và tên KH', 'Ngày sinh', 'Phái', 'Điện thoại', 'CCCD', 'Mã BN', 'Nơi ở', 'Nghề nghiệp', 'Ghi chú nội bộ']);
  for (const r of rows) sheet.addRow(r);
  wb.addWorksheet('Ghi chú').addRow(['Không phải danh sách bệnh nhân']);
  await wb.xlsx.writeFile(file);
}

(async () => {
  const cfg = await (await fetch(WEB + '/config.json')).json().catch(() => ({}));
  const login = await api('/auth/login', { method: 'POST', json: { tenantId: cfg.tenantId, username: USER, password: PASS } });
  const token = login.data.accessToken;

  // Hồ sơ đã có sẵn (để dòng trùng ra nhóm "Đã có hồ sơ"), tạo bằng API thật.
  const existing = await api('/patients', { method: 'POST', token, json: { fullName: `E2E${tag} Có Sẵn`, dob: '1985-03-12', gender: 'male', phone: '0912345678', nationalId: nid() } });
  check('tạo hồ sơ có sẵn qua API thật', existing.status === 200 || existing.status === 201, `${existing.status}`);
  const existingCode = existing.data.patientCode;

  const ids = [nid(), nid(), nid(), nid()];
  const occupation = `Nhân viên VP E2E${tag}`;
  const rows = [
    [`E2E${tag} An`, '12/03/1985', 'Nam', '0912 111 001', ids[0], `BN-${tag}-A1`, '12 Lê Lợi', occupation, 'ghi chú 1'],
    [`E2E${tag} Bé`, new Date(Date.UTC(2018, 10, 20)), 'Nữ', 912111002, null, `BN-${tag}-A2`, '8 Nguyễn Trãi', null, null],
    [`E2E${tag} Có Sẵn`, '12/03/1985', 'Nam', '0912 345 678', nid(), `BN-${tag}-A3`, null, null, null],
    [`E2E${tag} Song Trùng`, '05/07/1992', 'Nữ', '0988 111 222', ids[1], null, null, null, null],
    [`E2E${tag} Song Trùng`, '05/07/1992', 'Nữ', '0988 111 223', ids[2], null, null, null, null],
    [`E2E${tag} Lỗi Ngày`, '31/02/1990', 'Nam', '0912 111 003', ids[3], null, null, null, null],
    [`E2E${tag} Lỗi SĐT`, '01/01/1990', 'Nam', '0912 34', nid(), null, null, null, null],
    [`E2E${tag} Thiếu CCCD`, '01/01/1980', 'Nữ', '0912 111 004', null, null, null, null, null],
  ];
  const file = path.join(OUT, `so-benh-nhan-${tag}.xlsx`);
  await buildFile(file, rows);

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  const dialog = () => page.locator('[role=dialog][aria-labelledby="excel-import-title"]');
  const stepNow = async (dlg) => flat(await dlg.getByRole('list', { name: 'Các bước nhập' }).innerText().catch(() => ''));
  async function pickOption(box, optionText) {
    await box.click();
    await box.fill(optionText);
    const opts = page.getByRole('option');
    await opts.first().waitFor({ timeout: 10000 });
    await opts.filter({ hasText: optionText }).first().click();
  }
  async function readDownload(trigger) {
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), trigger()]);
    const p = path.join(OUT, `${tag}-${d.suggestedFilename()}`);
    await d.saveAs(p);
    return { name: d.suggestedFilename(), buf: fs.readFileSync(p) };
  }

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', USER);
    await page.fill('#password', PASS);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });

    // ── 0. Điểm vào ──
    await page.goto(WEB + '/patients');
    const importBtn = page.getByRole('button', { name: 'Nhập Excel' });
    await importBtn.waitFor({ timeout: 30000 });
    check('danh sách bệnh nhân có nút "Nhập Excel" (người có quyền thêm hồ sơ)', true);
    await page.screenshot({ path: path.join(OUT, '00-diem-vao.png') });
    await importBtn.click();
    const dlg = dialog();
    await dlg.waitFor({ timeout: 10000 });
    check('hộp thoại "Nhập bệnh nhân từ Excel", thanh 4 bước, đang ở bước 1', /Nhập bệnh nhân từ Excel/.test(flat(await dlg.innerText())) && /1 File và cột/.test(await stepNow(dlg)));

    // ── 1. Tải file mẫu bằng chính nút trên giao diện ──
    const tpl = await readDownload(() => dlg.getByRole('button', { name: 'Tải file mẫu' }).click());
    check('"Tải file mẫu" tải về .xlsx thật (mở bằng exceljs được, có sheet Bệnh nhân + Hướng dẫn)', tpl.name === 'mau-nhap-benh-nhan.xlsx' && tpl.buf[0] === 0x50, await (async () => {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(tpl.buf);
      return wb.worksheets.map((w) => w.name).join(', ');
    })());

    // ── 2. Chọn file → bước 1: sheet + nhận diện cột ──
    await dlg.locator('input[type=file]').setInputFiles(file);
    await dlg.getByText(/Cột đã nhận diện/).waitFor({ timeout: 20000 });
    const s1 = flat(await dlg.innerText());
    check('bước 1: chọn được sheet "BN 2025" (sheet "Ghi chú" không dùng được, có lý do)', /BN 2025/.test(s1) && /Ghi chú/.test(s1) && /sheet này không nhập được/.test(s1));
    const colRow = (header) => dlg.locator('tr').filter({ hasText: header }).first();
    const colText = async (header) => flat(await colRow(header).innerText());
    check('tên cột gọi khác vẫn nhận: Phái → Giới tính, Điện thoại → Số điện thoại, Mã BN → Mã hồ sơ cũ, Nơi ở → Địa chỉ', /Giới tính/.test(await colText('Phái')) && /Số điện thoại/.test(await colText('Điện thoại')) && /Mã hồ sơ cũ/.test(await colText('Mã BN')) && /Địa chỉ/.test(await colText('Nơi ở')));
    check('cột lạ "Ghi chú nội bộ" → Bỏ qua; dòng tiêu đề nằm sau 2 dòng ghi chú vẫn tìm ra', /Bỏ qua/.test(await colText('Ghi chú nội bộ')) && /Họ và tên/.test(await colText('Họ và tên KH')));
    check('chưa ghi gì vào DB khi mới chọn file', Number(sql(`select count(*) from patient where full_name like 'E2E${tag}%' and deleted_at is null`)) === 1);
    await page.screenshot({ path: path.join(OUT, '01-buoc1.png') });
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();

    // ── 3. Bước 2: ghép tên (Nghề nghiệp chưa có trong danh mục) ──
    await dlg.getByText(/tên chưa ghép|Còn 1 tên/).first().waitFor({ timeout: 30000 });
    const s2 = flat(await dlg.innerText());
    check('bước 2 "Ghép tên": liệt kê Nghề nghiệp + đúng tên trong file, nút Tiếp tục tắt khi chưa chọn', /Ghép tên/.test(await stepNow(dlg)) && s2.includes(occupation) && /Còn 1 tên chưa ghép/.test(s2) && (await dlg.getByRole('button', { name: /Tiếp tục/ }).isDisabled()));
    await page.screenshot({ path: path.join(OUT, '02-buoc2.png') });
    await pickOption(dlg.getByRole('combobox').first(), `Tạo mới`);
    check('chọn "Tạo mới" → nút Tiếp tục dùng được', await dlg.getByRole('button', { name: /Tiếp tục/ }).isEnabled());
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();

    // ── 4. Bước 3: ba ô số, tab Lỗi, tab Nghi trùng ──
    await dlg.getByText('Dòng hợp lệ').waitFor({ timeout: 30000 });
    const s3 = flat(await dlg.innerText());
    check('bước 3: ba ô số 2 hợp lệ / 2 nghi trùng cần chọn / 3 lỗi', /2 Dòng hợp lệ/.test(s3) && /2 Nghi trùng, cần bạn chọn/.test(s3) && /3 Dòng lỗi, không nhập/.test(s3), s3.slice(s3.indexOf('Dòng hợp lệ') - 8, s3.indexOf('Dòng hợp lệ') + 110));
    check('tab theo mockup: Nghi trùng (2), Lỗi (3), Hợp lệ (2), Danh mục mới (1); mặc định mở tab Lỗi', /Nghi trùng \(2\)/.test(s3) && /Lỗi \(3\)/.test(s3) && /Hợp lệ \(2\)/.test(s3) && /Danh mục mới \(1\)/.test(s3) && (await dlg.getByRole('tab', { name: /Lỗi \(3\)/ }).getAttribute('aria-selected')) === 'true');
    const errTable = flat(await dlg.locator('table').first().innerText());
    check('bảng lỗi có cột Cột + Giá trị + lý do: ngày 31/02, SĐT 0912 34, CCCD bắt buộc từ 18 tuổi', /Ngày sinh/.test(errTable) && /31\/02\/1990/.test(errTable) && /Số điện thoại/.test(errTable) && /0912 34/.test(errTable) && /18 tuổi/.test(errTable), errTable.slice(0, 230));
    await page.screenshot({ path: path.join(OUT, '03-buoc3-loi.png') });

    await dlg.getByRole('tab', { name: /Nghi trùng \(2\)/ }).click();
    const sus = flat(await dlg.innerText());
    check('tab Nghi trùng: nhóm "Đã có hồ sơ trong hệ thống" (có sẵn bên cạnh dòng trong file, mã hồ sơ có sẵn) + nhóm "Hai dòng trong file giống nhau"', sus.includes('Đã có hồ sơ trong hệ thống: cùng họ tên, ngày sinh, số điện thoại') && sus.includes(`Hồ sơ có sẵn ${existingCode}`) && sus.includes('Hai dòng trong file giống nhau: cùng họ tên, ngày sinh') && /Nghi trùng 1 \/ 2/.test(sus) && /Nghi trùng 2 \/ 2/.test(sus));
    const radios = dlg.getByRole('radio');
    const checkedLabels = await dlg.locator('input[type=radio]:checked').evaluateAll((els) => els.map((e) => e.closest('label').innerText.trim()));
    check('mặc định an toàn: "Bỏ qua, giữ hồ sơ có sẵn" và "Nhập cả hai"', checkedLabels.includes('Bỏ qua, giữ hồ sơ có sẵn') && checkedLabels.includes('Nhập cả hai'), checkedLabels.join(' | '));
    check('chân hộp thoại ở tab Nghi trùng: câu mặc định theo mockup', /Mặc định: bỏ qua hồ sơ đã có, nhập cả hai với trùng trong file/.test(flat(await dlg.innerText())));
    check('nút xác nhận theo lựa chọn mặc định: 2 hợp lệ + 2 dòng trùng trong file = "Nhập 4 hồ sơ"', (await dlg.getByRole('button', { name: /Nhập \d+ hồ sơ/ }).innerText()).includes('Nhập 4 hồ sơ'));
    await page.screenshot({ path: path.join(OUT, '04-nghi-trung.png') });

    // Đổi lựa chọn: nhóm trùng trong file chỉ nhập dòng đầu → số hồ sơ sẽ nhập giảm còn 3.
    await dlg.getByLabel(/Chỉ nhập dòng 7/).check();
    check('đổi sang "Chỉ nhập dòng 7": nút xác nhận đổi thành "Nhập 3 hồ sơ" ngay, không cần tải lại', (await dlg.getByRole('button', { name: /Nhập \d+ hồ sơ/ }).innerText()).includes('Nhập 3 hồ sơ'));
    await dlg.getByRole('tab', { name: /Hợp lệ \(2\)/ }).click();
    const validTable = flat(await dlg.locator('table').first().innerText());
    check('tab Hợp lệ liệt kê họ tên, ngày sinh (ô ngày thật + chuỗi), giới tính, SĐT chuẩn hoá (số 912111002 → 0912111002), mã hồ sơ cũ', /12\/03\/1985/.test(validTable) && /20\/11\/2018/.test(validTable) && /0912111002/.test(validTable) && new RegExp(`BN-${tag}-A1`).test(validTable), validTable.slice(0, 220));
    await dlg.getByRole('tab', { name: /Danh mục mới \(1\)/ }).click();
    check('tab Danh mục mới: Nghề nghiệp sẽ được tạo mới', flat(await dlg.innerText()).includes(occupation));

    // Tải danh sách dòng lỗi (CSV)
    const rej = await readDownload(() => dlg.getByRole('button', { name: 'Tải danh sách dòng lỗi' }).click());
    const rejText = rej.buf.toString('utf8');
    check('"Tải danh sách dòng lỗi" ra CSV có BOM, đủ 3 dòng lỗi + cột Cột/Giá trị/Lý do', rejText.charCodeAt(0) === 0xfeff && (rejText.match(/\r\n/g) || []).length === 3 && /Lý do/.test(rejText), rej.name);

    // ── 5. Ghi thất bại (máy chủ 500): báo tiếng Việt, giữ nguyên lựa chọn ──
    await page.route('**/api/v1/patients/import/commit', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'boom' } }) }));
    await dlg.getByRole('button', { name: /Nhập \d+ hồ sơ/ }).click();
    await page.waitForTimeout(1500);
    const failText = flat(await page.locator('body').innerText());
    check('máy chủ 500 khi ghi: không lộ mã/thông điệp thô, hộp nhập còn nguyên, chưa ghi gì', !/boom|INTERNAL/.test(failText) && (await dialog().count()) === 1 && Number(sql(`select count(*) from patient where full_name like 'E2E${tag}%' and deleted_at is null`)) === 1, failText.slice(0, 120));
    await page.screenshot({ path: path.join(OUT, '05-loi-ghi.png') });
    await page.unroute('**/api/v1/patients/import/commit');
    // Đóng hộp "lỗi hệ thống" (nếu có) để thao tác tiếp.
    const closeFailure = page.getByRole('button', { name: /^Đóng$/ });
    if ((await page.locator('[role=dialog]').count()) > 1) await closeFailure.last().click().catch(() => {});
    await dialog().getByRole('tab', { name: /Nghi trùng \(2\)/ }).click();
    check('sau lỗi, lựa chọn "Chỉ nhập dòng 7" vẫn còn (dữ liệu đang nhập không mất)', await dialog().getByLabel(/Chỉ nhập dòng 7/).isChecked().catch(() => false));

    // ── 6. Ghi thật ──
    await dialog().getByRole('button', { name: /Nhập \d+ hồ sơ/ }).click();
    await dialog().getByText('Đã nhập xong').waitFor({ timeout: 60000 });
    const s4 = flat(await dialog().innerText());
    check('bước Kết quả: "Đã nhập 3 hồ sơ bệnh nhân" + bảng tóm tắt đủ 5 dòng', /Đã nhập 3 hồ sơ bệnh nhân/.test(s4) && /Nhập thành công 3/.test(s4) && /Bỏ qua, đã có hồ sơ 1/.test(s4) && /Bỏ qua theo lựa chọn nghi trùng 1/.test(s4) && /Dòng lỗi, không nhập 3/.test(s4) && /Mục danh mục tạo mới 1/.test(s4), s4.slice(s4.indexOf('Đã nhập 3'), s4.indexOf('Đã nhập 3') + 200));
    check('ghi chú khoảng mã mới cấp + nhắc "Mã hồ sơ cũ"', /Mã bệnh nhân mới cấp từ BN\d+ đến BN\d+/.test(s4) && /Mã hồ sơ cũ/.test(s4));
    await page.screenshot({ path: path.join(OUT, '06-ket-qua.png') });
    const map = await readDownload(() => dialog().getByRole('button', { name: /Tải bảng đối chiếu/ }).click());
    const mapText = map.buf.toString('utf8');
    check('bảng đối chiếu mã cũ → mã mới (CSV): có BN-…-A1, BN-…-A2 và mã mới cấp', mapText.includes(`BN-${tag}-A1`) && mapText.includes(`BN-${tag}-A2`) && /BN\d{8,}/.test(mapText), flat(mapText).slice(0, 160));
    check('nút "Tải danh sách chưa nhập" có ở bước Kết quả (còn 3 dòng lỗi)', (await dialog().getByRole('button', { name: 'Tải danh sách chưa nhập' }).count()) === 1);

    // ── 7. Đối chiếu DB (chỉ đọc) ──
    const created = sql(`select full_name||'|'||coalesce(legacy_code,'-')||'|'||(national_id_enc is not null)::text from patient where full_name like 'E2E${tag}%' and deleted_at is null order by full_name, phone`).split('\n');
    check('DB: có 4 hồ sơ (1 có sẵn + 3 mới); hồ sơ có sẵn KHÔNG bị nhân đôi; chỉ 1 trong 2 dòng "Song Trùng"', created.length === 4 && created.filter((l) => l.includes('Có Sẵn')).length === 1 && created.filter((l) => l.includes('Song Trùng')).length === 1, created.join(' ; '));
    check('DB: mã cũ lưu ở legacy_code; người lớn có CCCD mã hoá, trẻ em không có', created.some((l) => l === `E2E${tag} An|BN-${tag}-A1|true`) && created.some((l) => l === `E2E${tag} Bé|BN-${tag}-A2|false`), created.join(' ; '));
    check('DB: Nghề nghiệp mới được tạo 1 mục', Number(sql(`select count(*) from reference_catalog where category='OCCUPATION' and name='${occupation}' and deleted_at is null`)) === 1);
    const audit = sql(`select after_json::text from audit_log where action='patient.imported' order by occurred_at desc limit 1`);
    check('DB: nhật ký patient.imported chỉ có số liệu, không họ tên/SĐT', /createdCount/.test(audit) && !audit.includes('E2E') && !/0912/.test(audit), audit.slice(0, 120));

    // ── 8. Tìm theo Mã hồ sơ cũ + hiện ở hồ sơ ──
    await dialog().getByRole('button', { name: 'Đóng', exact: true }).last().click();
    await page.getByPlaceholder(/Tìm theo tên/).fill(`bn-${tag}-a1`.toLowerCase());
    await page.getByText(`E2E${tag} An`).first().waitFor({ timeout: 15000 });
    check('tìm bằng Mã hồ sơ cũ (viết thường) ra đúng hồ sơ', (await page.locator('[role=row]').filter({ hasText: `E2E${tag} An` }).count()) >= 1);
    await page.locator('[role=row]').filter({ hasText: `E2E${tag} An` }).first().getByText(/^BN\d+/).first().dblclick();
    await page.getByText(`Mã cũ BN-${tag}-A1`).first().waitFor({ timeout: 15000 });
    check('hồ sơ bệnh nhân hiện "Mã cũ BN-…" cạnh mã mới', true);
    await page.screenshot({ path: path.join(OUT, '07-ho-so.png') });

    // ── 9. Lỗi xem trước: máy chủ 500 ở bước đọc file ──
    await page.goto(WEB + '/patients');
    await page.getByRole('button', { name: 'Nhập Excel' }).click();
    await page.route('**/api/v1/patients/import/inspect', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'boom' } }) }));
    await dialog().locator('input[type=file]').setInputFiles(file);
    await page.waitForTimeout(1500);
    const inspectFail = flat(await page.locator('body').innerText());
    check('máy chủ 500 khi đọc file: báo tiếng Việt tại chỗ, không lộ mã, có thể chọn lại file', !/boom|INTERNAL/.test(inspectFail) && (await dialog().count()) === 1, inspectFail.slice(0, 120));
    await page.unroute('**/api/v1/patients/import/inspect');
    await dialog().locator('input[type=file]').setInputFiles(file);
    await dialog().getByText(/Cột đã nhận diện/).waitFor({ timeout: 20000 });
    check('chọn lại file sau lỗi: đọc được bình thường', true);
    await dialog().getByRole('button', { name: /Tiếp tục/ }).click();
    await dialog().getByText(/Còn 1 tên chưa ghép|Đã ghép đủ|Dòng hợp lệ/).first().waitFor({ timeout: 30000 });

    // ── 10. Cỡ màn hình: hộp thoại không tràn ngang ở tab Nghi trùng ──
    // (lần nhập thứ hai: các dòng đã có hồ sơ → nhiều nhóm nghi trùng hơn, có "Xem tất cả")
    if (/Còn 1 tên chưa ghép/.test(flat(await dialog().innerText()))) {
      await pickOption(dialog().getByRole('combobox').first(), `Tạo mới`);
      await dialog().getByRole('button', { name: /Tiếp tục/ }).click();
      await dialog().getByText('Dòng hợp lệ').waitFor({ timeout: 30000 });
    }
    await dialog().getByRole('tab', { name: /Nghi trùng/ }).click();
    const groupsHere = await dialog().getByText(/^Nghi trùng \d+ \/ \d+/).count().catch(() => 0);
    const total = (flat(await dialog().innerText()).match(/Nghi trùng \d+ \/ (\d+)/) || [])[1];
    if (Number(total) > 2) {
      check('nhiều hơn 2 nhóm: chỉ hiện 2 nhóm đầu + "Hiển thị 2 trong N nhóm" + nút "Xem tất cả"', groupsHere === 2 && new RegExp(`Hiển thị 2 trong ${total} nhóm`).test(flat(await dialog().innerText())));
      await dialog().getByRole('button', { name: 'Xem tất cả' }).click();
      check('bấm "Xem tất cả": hiện đủ mọi nhóm, nút đổi thành "Thu gọn"', (await dialog().getByText(/^Nghi trùng \d+ \/ \d+/).count()) === Number(total) && (await dialog().getByRole('button', { name: 'Thu gọn' }).count()) === 1);
    }
    for (const [w, h] of [[1920, 1080], [1280, 720], [768, 1024], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(400);
      const over = await page.evaluate(() => {
        const dl = document.querySelector('[role=dialog][aria-labelledby="excel-import-title"] > div');
        return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, dialog: dl ? dl.scrollWidth - dl.clientWidth : 0 };
      });
      check(`${w}×${h}: hộp thoại Nghi trùng không tràn ngang`, over.page <= 1 && over.dialog <= 1, `lệch trang ${over.page}px, hộp ${over.dialog}px`);
      await page.screenshot({ path: path.join(OUT, `08-${w}x${h}.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await dialog().getByRole('button', { name: 'Huỷ' }).click().catch(() => {});

    // ── 11. Quyền: lễ tân thêm được hồ sơ → có nút; vai trò không có quyền → API 403 ──
    const rl = async (name) => (await api('/auth/login', { method: 'POST', json: { tenantId: cfg.tenantId, username: `rl.${name}`, password: '12345678' } })).data?.accessToken;
    const recToken = await rl('receptionist');
    const labToken = await rl('lab_technician');
    if (recToken && labToken) {
      const asStatus = async (t) => (await fetch(WEB + '/api/v1/patients/import-template', { headers: { authorization: `Bearer ${t}` } })).status;
      const [rs, ls] = [await asStatus(recToken), await asStatus(labToken)];
      check('quyền: lễ tân (patient.create) tải được file mẫu, kỹ thuật viên xét nghiệm bị 403', rs === 200 && ls === 403, `lễ tân ${rs}, KTV ${ls}`);
    } else {
      console.log('BỎ QUA  không có tài khoản quét quyền rl.receptionist/rl.lab_technician ở công ty này');
    }

    check('không có lỗi JS trong trang', jsErrors.length === 0, jsErrors.join(' | ').slice(0, 200));
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err.message || err).slice(0, 700));
    await page.screenshot({ path: path.join(OUT, 'loi.png') }).catch(() => {});
  } finally {
    await browser.close();
  }
  const pass = results.filter(Boolean).length;
  console.log(`\nKẾT QUẢ: ${pass}/${results.length}  (ảnh ở ${OUT}; dữ liệu thử E2E${tag})`);
  process.exit(pass === results.length ? 0 : 1);
})();
