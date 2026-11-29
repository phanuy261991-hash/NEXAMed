/* global require, process, console, window, document */
// KIỂM THẬT "Nhập Excel Lịch làm việc" (docs/DECISIONS.md #306 GĐ6, mockup C1–C3 đã duyệt 26/11/2026) bằng Chrome thật, đi như người dùng:
// Lịch làm việc nhân viên → "Nhập Excel" → tải file mẫu → chọn file thật (sheet tên tháng, dòng ghi chú phía trên, cột Họ tên/Mã đảo thứ tự, cột "Tổng công") → nhận diện cột + đoán tháng + đổi tháng →
// Ghép tên (ký hiệu ca, nhân viên) → xem trước (ô lỗi nêu địa chỉ ô, trùng lịch đã có: giữ/thay/cộng thêm) → xác nhận (máy chủ 500, rồi thật) → kết quả → đọc DB đối chiếu → nhập lại: tên đã NHỚ.
//   PLAYWRIGHT_CORE=<..> UI_AUDIT_WEB=http://<IP>:<cổng> UI_AUDIT_OUT=<thư mục tạm> [PSQL="docker exec <pg> psql -U <u> -d <db> -At -c"] node scripts/ui-audit/schedule-import-check.cjs
// Dùng 2 nhân viên CÓ SẴN của công ty thử + một tháng tương lai còn trống; cuối chạy xoá mềm (qua API) mọi ca đã tạo trong tháng đó cho 2 người này. Đọc DB chỉ để ĐỐI CHIẾU.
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
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'schedule-import-check');
const PSQL = process.env.PSQL || 'docker exec nexamed-postgres-1 psql -U nexamed -d nexamed -At -c';
fs.mkdirSync(OUT, { recursive: true });
const tag = Math.random().toString(36).slice(2, 6).toUpperCase();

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
const pad2 = (n) => String(n).padStart(2, '0');

(async () => {
  const cfg = await (await fetch(WEB + '/config.json')).json().catch(() => ({}));
  const tenant = cfg.tenantId;
  const login = await api('/auth/login', { method: 'POST', json: { tenantId: tenant, username: USER, password: PASS } });
  const token = login.data.accessToken;

  // 2 nhân viên có sẵn (họ tên duy nhất, có mã), 2 ca đang dùng.
  const people = sql(`select id||'|'||full_name||'|'||employee_code||'|'||coalesce(display_name, full_name) from user_account where tenant_id='${tenant}' and is_active and deleted_at is null and employee_code is not null and full_name in (select full_name from user_account where tenant_id='${tenant}' and deleted_at is null group by 1 having count(*)=1) order by employee_code limit 2`)
    .split('\n')
    .map((l) => l.split('|'))
    .map(([id, fullName, code, shown]) => ({ id, fullName, code, shown }));
  const shifts = (await api('/work-shifts', { token })).data.items.filter((s) => s.isActive);
  check('có sẵn 2 nhân viên (có mã, tên duy nhất) và ít nhất 2 ca đang dùng ở công ty thử', people.length === 2 && shifts.length >= 2, `${people.map((p) => p.code).join(',')} | ${shifts.map((s) => s.code).join(',')}`);
  const [a, b] = people;
  const [shiftA, shiftB] = shifts;

  // Tháng tương lai còn trống cho cả hai người.
  let month = '2027-03';
  for (let i = 0; i < 12; i++) {
    const [y, m] = [2027, 3 + i].map(Number);
    const mm = `${y + Math.floor((m - 1) / 12)}-${pad2(((m - 1) % 12) + 1)}`;
    const used = Number(sql(`select count(*) from work_shift_assignment where tenant_id='${tenant}' and user_id in ('${a.id}','${b.id}') and to_char(work_date,'YYYY-MM')='${mm}' and deleted_at is null`));
    if (used === 0) {
      month = mm;
      break;
    }
  }
  const [yy, mo] = month.split('-').map(Number);
  const dayCount = new Date(Date.UTC(yy, mo, 0)).getUTCDate();
  const day = (d) => `${month}-${pad2(d)}`;
  const countAssign = (userId, d) => Number(sql(`select count(*) from work_shift_assignment where tenant_id='${tenant}' and user_id='${userId}' and work_date='${day(d)}' and deleted_at is null`));
  const shiftsOf = (userId, d) => sql(`select string_agg(ws.code, ',' order by ws.code) from work_shift_assignment a join work_shift ws on ws.id=a.work_shift_id where a.tenant_id='${tenant}' and a.user_id='${userId}' and a.work_date='${day(d)}' and a.deleted_at is null`);

  // Lịch đang có: người A ngày 10 đã có ca B, ngày 12 đã có ca A (giống file → nhóm "giữ"), người B ngày 10 chưa có gì.
  for (const [userId, d, shiftId] of [[a.id, 10, shiftB.id], [a.id, 12, shiftA.id]]) {
    const r = await api('/work-shift-assignments', { method: 'POST', token, json: { userId, workShiftId: shiftId, workDate: day(d) } });
    if (r.status !== 200) throw new Error(`không dựng được lịch có sẵn: ${r.status}`);
  }

  const symbol = `Z${tag}`;
  const nickname = `Cô ${tag} ${b.fullName}`;
  const file = path.join(OUT, `lich-${tag}.xlsx`);
  {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet(`Tháng ${mo}-${yy}`);
    sheet.addRow(['BẢNG PHÂN CA']);
    sheet.addRow(['Họ tên', 'Mã nhân viên', ...Array.from({ length: dayCount }, (_, i) => `${i + 1}`), 'Tổng công']);
    const row = (name, code, days) => sheet.addRow([name, code, ...Array.from({ length: dayCount }, (_, i) => days[i + 1] ?? ''), '']);
    row(a.fullName, a.code, { 10: shiftA.name, 11: symbol, 12: shiftA.code });
    row(nickname, '', { 10: shiftA.name, 11: shiftB.code });
    row('', `KHONG-CO-${tag}`, { 5: shiftA.name });
    row('VD-Mẫu', 'VD-NV0001', { 1: shiftA.name });
    wb.addWorksheet('Ghi chú').addRow(['Không phải bảng lịch']);
    await wb.xlsx.writeFile(file);
  }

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
  const aliasCount = (domain, like) => Number(sql(`select count(*) from import_alias where tenant_id='${tenant}' and domain='${domain}' and alias_key ilike '%${like}%' and deleted_at is null`));

  let cleanupNeeded = true;
  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', USER);
    await page.fill('#password', PASS);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });

    // ── 0. Điểm vào + file mẫu ──
    await page.goto(WEB + '/work-schedule/staff');
    const importBtn = page.getByRole('button', { name: 'Nhập Excel' });
    await importBtn.waitFor({ timeout: 30000 });
    await importBtn.click();
    const dlg = dialog();
    await dlg.waitFor({ timeout: 10000 });
    check('hộp thoại "Nhập lịch làm việc từ Excel", thanh 4 bước, đang ở bước 1', /Nhập lịch làm việc từ Excel/.test(flat(await dlg.innerText())) && /1 File và cột/.test(await stepNow(dlg)));
    const tpl = await readDownload(() => dlg.getByRole('button', { name: 'Tải file mẫu' }).click());
    const wbT = new ExcelJS.Workbook();
    await wbT.xlsx.load(tpl.buf);
    const header = wbT.getWorksheet('Lịch làm việc').getRow(2).values.slice(1).map((v) => String(v));
    check('file mẫu tải từ giao diện: sheet Lịch làm việc + Danh mục ca + Hướng dẫn; cột Mã nhân viên và Họ tên', /^mau-lich-lam-viec-/.test(tpl.name) && wbT.worksheets.map((w) => w.name).join() === 'Lịch làm việc,Danh mục ca,Hướng dẫn' && header[0] === 'Mã nhân viên' && header[1] === 'Họ tên', header.slice(0, 4).join(' | '));

    // ── 1. Chọn file → bước 1 ──
    await dlg.locator('input[type=file]').setInputFiles(file);
    await dlg.getByText(/Cột đã nhận diện/).waitFor({ timeout: 20000 });
    const s1 = flat(await dlg.innerText());
    check('bước 1: chọn được sheet tháng (sheet "Ghi chú" không dùng được, có lý do) và có ô "Tháng lịch" đã điền sẵn tháng đoán từ tên sheet', s1.includes(`Tháng ${mo}-${yy}`) && /Ghi chú/.test(s1) && /sheet này không nhập được/.test(s1) && /Tháng lịch/.test(s1) && (await dlg.getByRole('combobox').inputValue()) === `Tháng ${pad2(mo)}/${yy}`, `ô tháng = ${await dlg.getByRole('combobox').inputValue()}`);
    const colText = async (h) => flat(await dlg.locator('tr').filter({ hasText: h }).first().innerText());
    check('cột nhận theo TÊN: Họ tên và Mã nhân viên → Nhân viên; ngày 1 … N; "Tổng công" → Bỏ qua', /Nhân viên/.test(await colText('Họ tên')) && /Nhân viên/.test(await colText('Mã nhân viên')) && new RegExp(`Ngày 1 … ${dayCount}`).test(s1) && /Bỏ qua/.test(await colText('Tổng công')));
    await page.screenshot({ path: path.join(OUT, '01-buoc1.png') });

    // Đổi tháng ở ô Tháng lịch → đọc lại, cột hiện đúng tháng mới; đổi về tháng cũ.
    const monthBox = dlg.getByRole('combobox');
    const otherMonth = mo === 12 ? `Tháng 01/${yy + 1}` : `Tháng ${pad2(mo + 1)}/${yy}`;
    await pickOption(monthBox, otherMonth);
    await page.waitForTimeout(800);
    check('đổi "Tháng lịch" → đọc lại file, cột ngày ghi tháng mới', (await dlg.innerText()).includes(`của tháng ${otherMonth.replace('Tháng ', '')}`) || (await monthBox.inputValue().catch(() => '')).includes(otherMonth.replace('Tháng ', '')));
    await pickOption(monthBox, `Tháng ${pad2(mo)}/${yy}`);
    await page.waitForTimeout(800);
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();

    // ── 2. Bước 2: Ghép tên ──
    await dlg.getByText(/tên chưa ghép/).first().waitFor({ timeout: 30000 });
    const s2 = flat(await dlg.innerText());
    check('bước 2 "Ghép tên": nhóm "Ký hiệu ca trong ô lịch" + "Nhân viên", cột "Số ô", đúng tên trong file, Tiếp tục tắt', /Ghép tên/.test(await stepNow(dlg)) && s2.includes('Ký hiệu ca trong ô lịch') && s2.includes(symbol) && s2.includes(nickname) && /Số ô/i.test(s2) && /Còn 2 tên chưa ghép/.test(s2) && (await dlg.getByRole('button', { name: /Tiếp tục/ }).isDisabled()), s2.slice(s2.indexOf('Một số'), s2.indexOf('Một số') + 160));
    await page.screenshot({ path: path.join(OUT, '02-buoc2.png') });
    await pickOption(dlg.locator('tr').filter({ hasText: symbol }).getByRole('combobox'), shiftB.name);
    await pickOption(dlg.locator('tr').filter({ hasText: nickname }).getByRole('combobox'), b.fullName);
    check('ghép ký hiệu → ca và tên → tài khoản: đủ tên, Tiếp tục dùng được', /Đã ghép đủ 2 tên/.test(flat(await dlg.innerText())) && (await dlg.getByRole('button', { name: /Tiếp tục/ }).isEnabled()));
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();

    // ── 3. Bước 3: xem trước ──
    await dlg.getByText('Ô hợp lệ').waitFor({ timeout: 30000 });
    const s3 = flat(await dlg.innerText());
    check('bước 3: ô số — hợp lệ / 2 trùng lịch đã có (ngày 10 khác ca, ngày 12 giống hệt) / 1 ô lỗi', /Ô hợp lệ/.test(s3) && /2 Trùng lịch đã có/.test(s3) && /1 Ô lỗi, không nhập/.test(s3), s3.slice(s3.indexOf('Ô hợp lệ') - 8, s3.indexOf('Ô hợp lệ') + 100));
    check('tab theo mockup: Trùng lịch đã có (2), Lỗi (1), Hợp lệ (N); mặc định mở tab Lỗi', /Trùng lịch đã có \(2\)/.test(s3) && /Lỗi \(1\)/.test(s3) && /Hợp lệ \(\d+\)/.test(s3) && !/Danh mục mới/.test(s3) && (await dlg.getByRole('tab', { name: /Lỗi \(1\)/ }).getAttribute('aria-selected')) === 'true');
    const err = flat(await dlg.locator('table').first().innerText());
    check('bảng lỗi nêu địa chỉ ô, cột, giá trị: mã nhân viên không tồn tại/không thuộc chi nhánh', /Mã nhân viên/.test(err) && err.includes(`KHONG-CO-${tag}`) && /ô B\d+/.test(err) && /không thuộc chi nhánh/.test(err), err.slice(0, 220));
    await dlg.getByRole('tab', { name: /Trùng lịch đã có \(2\)/ }).click();
    const sus = flat(await dlg.innerText());
    const susParts = {
      tieuDe: new RegExp(`Nhân viên ${flat(a.shown).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} · ngày 10/${pad2(mo)} đã có ca`).test(sus),
      dang: /Đang có trong hệ thống/.test(sus),
      trongFile: /Trong file/.test(sus),
      giu: /Giữ lịch đang có/.test(sus),
      thay: /Thay bằng ca trong file/.test(sus),
      cong: /Cộng thêm \(làm cả hai ca\)/.test(sus),
      giong: /giống nhau, không đổi/.test(sus),
    };
    check('tab Trùng lịch đã có: "Nhân viên … · ngày 10/.. đã có ca", bên "Đang có trong hệ thống" và "Trong file", 3 lựa chọn; ngày giống hệt chỉ có "Giữ"', Object.values(susParts).every(Boolean), JSON.stringify(Object.entries(susParts).filter(([, v]) => !v).map(([k]) => k)));
    const checkedLabels = await dlg.locator('input[type=radio]:checked').evaluateAll((els) => els.map((e) => e.closest('label').innerText.trim()));
    check('mặc định an toàn: cả hai nhóm chọn "Giữ lịch đang có" (không ghi đè ngầm)', checkedLabels.length === 2 && checkedLabels.every((t) => /^Giữ lịch đang có/.test(t)), checkedLabels.join(' | '));
    check('chân hộp ở tab này: câu mặc định', /Mặc định: giữ lịch đang có, không ghi đè/.test(flat(await dlg.innerText())));
    await page.screenshot({ path: path.join(OUT, '03-trung-lich.png') });
    const confirmBefore = flat(await dlg.getByRole('button', { name: /^Nhập \d+ ô/ }).innerText());
    await dlg.getByLabel('Thay bằng ca trong file').check();
    const confirmAfter = flat(await dlg.getByRole('button', { name: /^Nhập \d+ ô/ }).innerText());
    check('đổi nhóm ngày 10 sang "Thay bằng ca trong file": số ô sẽ nhập tăng ngay (không tải lại)', Number(confirmAfter.match(/\d+/)[0]) === Number(confirmBefore.match(/\d+/)[0]) + 1, `${confirmBefore} → ${confirmAfter}`);
    const rej = await readDownload(() => dlg.getByRole('button', { name: 'Tải danh sách dòng lỗi' }).click());
    check('"Tải danh sách dòng lỗi" ra CSV có BOM, 1 ô lỗi', rej.buf.toString('utf8').charCodeAt(0) === 0xfeff && (rej.buf.toString('utf8').match(/\r\n/g) || []).length === 1 && /KHONG-CO/.test(rej.buf.toString('utf8')));
    check('chưa ghi gì khi mới xem trước: ngày 10 của A vẫn là ca B, chưa nhớ ghép tên', shiftsOf(a.id, 10) === shiftB.code && aliasCount('work_shift_symbol', symbol.toLowerCase()) === 0);

    // ── 4. Xác nhận: lỗi 500 rồi thật ──
    await page.route('**/api/v1/work-shift-assignments/import/commit', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'boom' } }) }));
    await dlg.getByRole('button', { name: /^Nhập \d+ ô/ }).click();
    await page.waitForTimeout(1500);
    const failText = flat(await page.locator('body').innerText());
    check('máy chủ 500 khi xác nhận: không lộ mã/thông điệp thô, hộp còn nguyên, chưa ghi gì', !/boom|INTERNAL/.test(failText) && (await dialog().count()) === 1 && shiftsOf(a.id, 10) === shiftB.code, failText.slice(0, 100));
    await page.unroute('**/api/v1/work-shift-assignments/import/commit');
    if ((await page.locator('[role=dialog]').count()) > 1) await page.getByRole('button', { name: /^Đóng$/ }).last().click().catch(() => {});
    await dialog().getByRole('tab', { name: /Trùng lịch đã có \(2\)/ }).click();
    check('sau lỗi, lựa chọn "Thay bằng ca trong file" vẫn còn', await dialog().getByLabel('Thay bằng ca trong file').isChecked());
    await dialog().getByRole('button', { name: /^Nhập \d+ ô/ }).click();
    await dialog().getByText('Đã nhập xong').waitFor({ timeout: 60000 });
    const s4 = flat(await dialog().innerText());
    check('kết quả: "Đã nhập N ô lịch làm việc" + bảng tóm tắt (ghi mới, ca cũ bị thay, giữ, lỗi)', /Đã nhập \d+ ô lịch làm việc/.test(s4) && /Ca cũ bị thay bằng ca trong file 1/.test(s4) && /Ô giữ lịch đang có, không ghi 1/.test(s4) && /Ô lỗi, không nhập 1/.test(s4), s4.slice(s4.indexOf('Đã nhập'), s4.indexOf('Đã nhập') + 200));
    await page.screenshot({ path: path.join(OUT, '04-ket-qua.png') });
    check('DB: A ngày 10 đã thay sang ca A (ca B bị xoá mềm), ngày 11 ca B (ký hiệu đã ghép), ngày 12 giữ nguyên; B ngày 10 có ca A, ngày 11 có ca B', shiftsOf(a.id, 10) === shiftA.code && shiftsOf(a.id, 11) === shiftB.code && shiftsOf(a.id, 12) === shiftA.code && shiftsOf(b.id, 10) === shiftA.code && shiftsOf(b.id, 11) === shiftB.code && countAssign(a.id, 10) === 1);
    check('DB: nhớ ghép ký hiệu và tên nhân viên cho tháng sau', aliasCount('work_shift_symbol', symbol.toLowerCase()) === 1 && aliasCount('work_staff_name', tag.toLowerCase()) === 1);
    await dialog().getByRole('button', { name: 'Đóng' }).last().click();

    // ── 5. Nhập lại: tên đã nhớ → không hỏi Ghép tên; giờ mọi ngày đều trùng giống hệt ──
    await page.getByRole('button', { name: 'Nhập Excel' }).click();
    const dlg2 = dialog();
    await dlg2.waitFor({ timeout: 10000 });
    await dlg2.locator('input[type=file]').setInputFiles(file);
    await dlg2.getByText(/Cột đã nhận diện/).waitFor({ timeout: 20000 });
    await dlg2.getByRole('button', { name: /Tiếp tục/ }).click();
    await dlg2.getByText('Ô hợp lệ').waitFor({ timeout: 30000 });
    const t2 = flat(await dlg2.innerText());
    check('nhập lại: tên đã NHỚ nên đi thẳng sang bước 3; 0 ô hợp lệ, các ngày đều trùng lịch đã có, nút Nhập không còn số ô', /3 Xem trước/.test(await stepNow(dlg2)) && /0 Ô hợp lệ/.test(t2) && /Trùng lịch đã có \(\d\)/.test(t2));
    await page.screenshot({ path: path.join(OUT, '05-nhap-lai.png') });

    // ── 6. Cỡ màn hình ──
    for (const [w, h] of [[1280, 720], [768, 1024]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const box = document.querySelector('[role=dialog][aria-labelledby="excel-import-title"] > div').getBoundingClientRect();
        return { scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, left: box.left, right: box.right, top: box.top, bottom: box.bottom, innerH: window.innerHeight };
      });
      check(`cỡ ${w}×${h}: không cuộn ngang trang, hộp nằm trọn khung nhìn`, m.scrollW <= m.innerW && m.left >= 0 && m.right <= m.innerW && m.top >= 0 && m.bottom <= m.innerH, JSON.stringify(m));
    }
    check('không có lỗi JS trong suốt kịch bản', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | '));
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err && err.stack ? err.stack : err).slice(0, 500));
    await page.screenshot({ path: path.join(OUT, 'loi.png') }).catch(() => {});
  } finally {
    await browser.close();
    // Dọn: xoá mềm (qua API) mọi ca của 2 người trong tháng thử.
    if (cleanupNeeded) {
      const list = (await api(`/work-shift-assignments?from=${month}-01&to=${month}-${pad2(dayCount)}`, { token })).data.items || [];
      let removed = 0;
      for (const item of list.filter((i) => i.userId === a.id || i.userId === b.id)) {
        const r = await fetch(`${WEB}/api/v1/work-shift-assignments/${item.id}`, { method: 'DELETE', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ version: item.version }) });
        if (r.status === 200) removed += 1;
      }
      const left = Number(sql(`select count(*) from work_shift_assignment where tenant_id='${tenant}' and user_id in ('${a.id}','${b.id}') and to_char(work_date,'YYYY-MM')='${month}' and deleted_at is null`));
      check('dọn dữ liệu thử: không còn ca nào của 2 nhân viên trong tháng thử', left === 0, `đã xoá ${removed}`);
    }
  }
  const ok = results.filter(Boolean).length;
  console.log(`\nKết quả: ${ok}/${results.length} đạt. Ảnh chụp: ${OUT}`);
  process.exit(ok === results.length ? 0 : 1);
})();
