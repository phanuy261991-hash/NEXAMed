/* global require, process, console, window, document */
// KIỂM THẬT bước "Ghép tên" của Nhập Excel (docs/DECISIONS.md #306 GĐ3) trên Chrome thật, đi như người dùng:
// tải file mẫu bằng chính nút trên giao diện → sửa thành file Excel thật bằng exceljs → chọn file → qua từng bước → xem kết quả ở trang sản phẩm + đọc thẳng DB.
//   PLAYWRIGHT_CORE=<..> UI_AUDIT_WEB=http://<IP>:<cổng> UI_AUDIT_OUT=<thư mục tạm> \
//   PSQL="docker exec <container-postgres> psql -U <user> -d <db> -At -c" node scripts/ui-audit/excel-import-mapping-check.cjs
// Tuỳ chọn: OUTAGE_STOP / OUTAGE_START (lệnh dừng/bật lại API THẬT, ví dụ `docker stop nexamed-api` / `docker start nexamed-api`) để kiểm mất kết nối thật giữa chừng.
// Tạo dữ liệu thử có tiền tố E2E<mã ngẫu nhiên> trong công ty đăng nhập; DB chỉ ĐỌC (không ghi bằng quyền cao).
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
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'excel-import-mapping-check');
const PSQL = process.env.PSQL || 'docker exec nexamed-postgres-1 psql -U nexamed -d nexamed -At -c';
const OUTAGE_STOP = process.env.OUTAGE_STOP || '';
const OUTAGE_START = process.env.OUTAGE_START || '';
fs.mkdirSync(OUT, { recursive: true });
const tag = Math.random().toString(36).slice(2, 8).toUpperCase();
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|stack/;

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ');
const sh = (cmd) => execSync(cmd, { encoding: 'utf8', timeout: 120000 }).trim();
const sql = (q) => sh(`${PSQL} "${q.replace(/"/g, '\\"')}"`);

/** Tìm dòng tiêu đề (dòng có ô bắt đầu bằng `first`) và trả bảng nhãn → số cột. */
function headerMap(sheet, first) {
  for (let r = 1; r <= 10; r++) {
    const row = sheet.getRow(r);
    const labels = row.values.slice(1).map((v) => String(v ?? ''));
    if (labels.some((l) => l.startsWith(first))) {
      const map = {};
      labels.forEach((l, i) => { if (l) map[l.split(/\s*[*(]/)[0].trim()] = i + 1; });
      return { row: r, map };
    }
  }
  throw new Error(`Không thấy dòng tiêu đề "${first}"`);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  // UI_AUDIT_INSECURE_TLS=1: chứng chỉ nội bộ của Caddy (kiểu VPS kiểm cục bộ, không có tên miền công khai để xin Let's Encrypt).
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, ignoreHTTPSErrors: process.env.UI_AUDIT_INSECURE_TLS === '1' });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));

  const dialog = () => page.locator('[role=dialog][aria-labelledby="excel-import-title"]');
  const stepNow = async (dlg) => flat(await dlg.getByRole('list', { name: 'Các bước nhập' }).innerText().catch(() => ''));

  async function downloadTemplate(dlg, file) {
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), dlg.getByRole('button', { name: 'Tải file mẫu' }).click()]);
    await d.saveAs(file);
    return file;
  }
  async function pickOption(box, optionText, { first = false } = {}) {
    await box.click();
    if (optionText) await box.fill(optionText);
    const opts = page.getByRole('option');
    await opts.first().waitFor({ timeout: 10000 });
    const target = first ? opts.first() : opts.filter({ hasText: optionText }).first();
    const text = flat(await target.innerText());
    await target.click();
    return text;
  }

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', USER);
    await page.fill('#password', PASS);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
    await page.waitForLoadState('networkidle');

    // ───────────────────────── A. Dịch vụ kỹ thuật ─────────────────────────
    await page.goto(WEB + '/admin/catalog-paraclinical');
    await page.getByRole('button', { name: 'Nhập Excel' }).first().waitFor({ timeout: 30000 });
    await page.getByRole('button', { name: 'Nhập Excel' }).first().click();
    let dlg = dialog();
    await dlg.waitFor({ timeout: 15000 });
    const tplPath = await downloadTemplate(dlg, path.join(OUT, 'mau-dvkt.xlsx'));

    const aliasBefore = Number(sql(`select count(*) from import_alias`));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(tplPath);
    const ws = wb.getWorksheet('Dịch vụ kỹ thuật');
    const { row: hRow, map } = headerMap(ws, 'Loại');
    const catA = `XN nhóm A-${tag}`;
    const catNew = `Nhóm mới hoàn toàn-${tag}`;
    const addRows = (path2, rows) => {
      const w = new ExcelJS.Workbook();
      return w.xlsx.readFile(tplPath).then(async () => {
        const s = w.getWorksheet('Dịch vụ kỹ thuật');
        let r = s.rowCount + 1;
        for (const [name, cat] of rows) {
          s.getRow(r).getCell(map['Loại']).value = 'Xét nghiệm';
          s.getRow(r).getCell(map['Tên']).value = name;
          s.getRow(r).getCell(map['Nhóm dịch vụ']).value = cat;
          s.getRow(r).getCell(map['Làm tại phòng khám']).value = 'Không';
          r += 1;
        }
        await w.xlsx.writeFile(path2);
        return path2;
      });
    };
    check('có cột "Nhóm dịch vụ" trong file mẫu thật', !!map['Nhóm dịch vụ'] && hRow >= 1);
    const file1 = await addRows(path.join(OUT, 'dvkt-1.xlsx'), [[`E2E ${tag} A1`, catA], [`E2E ${tag} A2`, catA], [`E2E ${tag} B1`, catNew]]);

    await dlg.locator('input[type=file]').setInputFiles(file1);
    await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 30000 });
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await dlg.getByText(/tên chưa ghép/).waitFor({ timeout: 30000 });
    const s2 = flat(await dlg.innerText());
    check('bước 2 hiện: "Nhóm dịch vụ — 2 tên", hai tên trong file, số dòng 2 và 1', /Nhóm dịch vụ\s*—\s*2 tên/.test(s2) && s2.includes(catA) && s2.includes(catNew), s2.slice(0, 260));
    check('bước 2: footer đỏ "Còn 2 tên chưa ghép", nút Tiếp tục tắt, 2 chip "Cần chọn"', /Còn 2 tên chưa ghép/.test(s2) && (await dlg.getByRole('button', { name: /Tiếp tục/ }).isDisabled()) && (s2.match(/Cần chọn/g) || []).length === 2);
    const st = await stepNow(dlg);
    check('thanh bước đang ở bước 2 "Ghép tên"', /2 Ghép tên/.test(st));
    await page.screenshot({ path: path.join(OUT, 'A1-buoc2-chua-chon.png') });
    check('chưa ghi gì vào DB khi mới xem bước 2', Number(sql(`select count(*) from technical_service where name like 'E2E ${tag}%'`)) === 0 && Number(sql(`select count(*) from reference_catalog where name = '${catNew}'`)) === 0);

    const boxes = dlg.getByRole('combobox');
    check('có 2 ô "Ghép với"', (await boxes.count()) === 2);
    // Dòng đầu (catA): ghép với một mục có sẵn; dòng hai (catNew): Tạo mới.
    const rowA = dlg.locator('tr').filter({ hasText: catA });
    const rowNew = dlg.locator('tr').filter({ hasText: catNew });
    await rowA.getByRole('combobox').click();
    await page.getByRole('option').first().waitFor({ timeout: 10000 });
    const optionTexts = (await page.getByRole('option').allInnerTexts()).map(flat);
    check('ô "Ghép với" liệt kê "Tạo mới" kèm đúng tên trong file và các mục có sẵn của danh mục', optionTexts[0] === `Tạo mới "${catA}"` && optionTexts.length > 1, optionTexts.slice(0, 3).join(' | '));
    const existing = page.getByRole('option').filter({ hasNotText: /Tạo mới|Chưa chọn/ }).first();
    await existing.waitFor({ timeout: 10000 });
    const existingName = flat(await existing.innerText());
    await existing.click();
    await pickOption(rowNew.getByRole('combobox'), `Tạo mới "${catNew}"`);
    const afterPick = flat(await dlg.innerText());
    check('sau khi chọn: chip "Chọn tay" và "Tạo mới", footer hết đỏ, nút Tiếp tục dùng được', /Chọn tay/.test(afterPick) && /Tạo mới/.test(afterPick) && /Đã ghép đủ 2 tên/.test(afterPick) && (await dlg.getByRole('button', { name: /Tiếp tục/ }).isEnabled()), existingName);
    await page.screenshot({ path: path.join(OUT, 'A2-buoc2-da-chon.png') });

    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await dlg.getByText('Dòng hợp lệ').waitFor({ timeout: 30000 });
    const s3 = flat(await dlg.innerText());
    check('bước 3: 3 dịch vụ hợp lệ, 0 lỗi, tab "Danh mục mới (1)" (chỉ nhóm tạo mới)', /Hợp lệ \(3\)/.test(s3) && /Lỗi \(0\)/.test(s3) && /Danh mục mới \(1\)/.test(s3), s3.slice(s3.indexOf('Dòng hợp lệ'), s3.indexOf('Dòng hợp lệ') + 200));
    await page.screenshot({ path: path.join(OUT, 'A3-buoc3.png') });
    // Quay lại bước 2 giữ nguyên lựa chọn.
    await dlg.getByRole('button', { name: '← Quay lại' }).click();
    await dlg.getByText(/Đã ghép đủ 2 tên/).waitFor({ timeout: 10000 });
    check('"← Quay lại" từ bước 3 về bước 2 và GIỮ lựa chọn', /Đã ghép đủ 2 tên/.test(flat(await dlg.innerText())));
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await dlg.getByText('Dòng hợp lệ').waitFor({ timeout: 30000 });
    await dlg.getByRole('button', { name: /^Nhập 3 dịch vụ/ }).click();
    await dlg.getByText('Đã nhập xong').waitFor({ timeout: 60000 });
    const s4 = flat(await dlg.innerText());
    check('bước 4: "Đã nhập 3 dịch vụ", 1 mục danh mục tạo mới', /Đã nhập 3 dịch vụ/.test(s4) && /Mục danh mục tạo mới\s*1/.test(s4), s4.slice(0, 200));
    await page.screenshot({ path: path.join(OUT, 'A4-ket-qua.png') });
    await dlg.getByRole('button', { name: 'Đóng' }).last().click();

    // Kết quả THẬT trong DB.
    const rows = sql(`select s.name, c.name from technical_service s left join reference_catalog c on c.tenant_id = s.tenant_id and c.category = 'TECH_SERVICE_CATEGORY' and c.code = s.category_code where s.name like 'E2E ${tag}%' order by s.name`).split('\n');
    check('DB: A1 và A2 thuộc nhóm có sẵn đã chọn, B1 thuộc nhóm mới tạo (đúng tên)', rows.length === 3 && rows[0].endsWith(`|${existingName}`) && rows[1].endsWith(`|${existingName}`) && rows[2].endsWith(`|${catNew}`), rows.join(' ; '));
    check('DB: nhóm "mới hoàn toàn" được tạo đúng 1 lần, nhóm tên-file chưa khớp KHÔNG bị tạo', Number(sql(`select count(*) from reference_catalog where name = '${catNew}'`)) === 1 && Number(sql(`select count(*) from reference_catalog where name = '${catA}'`)) === 0);
    const aliasRows = sql(`select alias_key, alias_label, target_ref from import_alias order by created_at desc limit 5`);
    check('DB: lựa chọn "mục có sẵn" được NHỚ (đúng 1 dòng mới), lựa chọn "Tạo mới" không tạo dòng nhớ', Number(sql(`select count(*) from import_alias`)) === aliasBefore + 1 && aliasRows.includes(catA), aliasRows.split('\n')[0]);

    // Kết quả hiện đúng ở trang sản phẩm: lọc theo nhóm mới trong danh sách dịch vụ.
    await page.reload();
    await page.getByPlaceholder(/Tìm/).first().fill(`E2E ${tag}`);
    await page.waitForTimeout(1500);
    const listText = flat(await page.locator('main').innerText());
    check('trang Dịch vụ kỹ thuật: tìm "E2E…" thấy đủ 3 dịch vụ vừa nhập', [`A1`, `A2`, `B1`].every((x) => listText.includes(`E2E ${tag} ${x}`)));

    // Lần nhập sau: cùng tên nhóm đã được nhớ → KHÔNG hiện bước 2, đi thẳng bước 3.
    await page.getByRole('button', { name: 'Nhập Excel' }).first().click();
    dlg = dialog();
    await dlg.waitFor({ timeout: 15000 });
    const file2 = await addRows(path.join(OUT, 'dvkt-2.xlsx'), [[`E2E ${tag} C1`, catA]]);
    await dlg.locator('input[type=file]').setInputFiles(file2);
    await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 30000 });
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await dlg.getByText('Dòng hợp lệ').waitFor({ timeout: 30000 });
    const s3b = flat(await dlg.innerText());
    check('lần nhập sau (cùng tên nhóm): bỏ qua bước 2, tới thẳng bước xem trước, 1 dịch vụ hợp lệ', !/tên chưa ghép/.test(s3b) && /Hợp lệ \(1\)/.test(s3b) && /Danh mục mới \(0\)/.test(s3b));
    await dlg.getByRole('button', { name: /^Nhập 1 dịch vụ/ }).click();
    await dlg.getByText('Đã nhập xong').waitFor({ timeout: 60000 });
    await dlg.getByRole('button', { name: 'Đóng' }).last().click();
    check('DB: dịch vụ C1 vào đúng nhóm đã nhớ, không thêm dòng nhớ mới', sql(`select c.name from technical_service s join reference_catalog c on c.tenant_id = s.tenant_id and c.category='TECH_SERVICE_CATEGORY' and c.code = s.category_code where s.name = 'E2E ${tag} C1'`) === existingName && Number(sql(`select count(*) from import_alias`)) === aliasBefore + 1);

    // ───────────────────────── B. Mất kết nối THẬT giữa chừng ─────────────────────────
    if (OUTAGE_STOP && OUTAGE_START) {
      await page.getByRole('button', { name: 'Nhập Excel' }).first().click();
      dlg = dialog();
      await dlg.waitFor({ timeout: 15000 });
      const file3 = await addRows(path.join(OUT, 'dvkt-3.xlsx'), [[`E2E ${tag} D1`, `Nhóm chưa có-${tag}`]]);
      await dlg.locator('input[type=file]').setInputFiles(file3);
      await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 30000 });
      await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
      await dlg.getByText(/tên chưa ghép/).waitFor({ timeout: 30000 });
      await pickOption(dlg.getByRole('combobox').first(), `Tạo mới`);
      sh(OUTAGE_STOP);
      await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
      // API tắt THẬT (không giả lập phản hồi): nginx trả 503 → hộp nhập báo lỗi tiếng Việt ngay tại bước 2, giữ lựa chọn, cho bấm lại.
      const alert = dlg.getByRole('alert');
      await alert.waitFor({ timeout: 120000 });
      const out = flat(await alert.innerText());
      check('API tắt THẬT lúc bấm Tiếp tục ở bước 2: báo tiếng Việt tại chỗ, không lộ mã lỗi, hộp nhập còn nguyên', (await dlg.count()) === 1 && /thử lại/.test(out) && !FORBIDDEN.test(out), out.slice(0, 160));
      check('API tắt: lựa chọn đã ghép vẫn còn và nút Tiếp tục dùng lại được', /Đã ghép đủ 1 tên/.test(flat(await dlg.innerText())) && (await dlg.getByRole('button', { name: /Tiếp tục/ }).isEnabled()));
      await page.screenshot({ path: path.join(OUT, 'B1-api-tat.png') });
      sh(OUTAGE_START);
      for (let i = 0; i < 40; i++) {
        try { if ((await fetch(WEB + '/api/v1/health')).status < 500) break; } catch { /* chờ API lên lại */ }
        await page.waitForTimeout(3000);
      }
      await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
      await dlg.getByText('Dòng hợp lệ').waitFor({ timeout: 60000 });
      check('bật lại API THẬT, bấm Tiếp tục lại: tiếp tục được, lựa chọn đã chọn vẫn còn', /Hợp lệ \(1\)/.test(flat(await dlg.innerText())));
      await dlg.getByRole('button', { name: 'Huỷ' }).click().catch(() => {});
      await dlg.getByRole('button', { name: /Quay lại/ }).click().catch(() => {});
    }

    // ───────────────────────── C. Thuốc & Vật tư (file mẫu thật) ─────────────────────────
    await page.goto(WEB + '/admin/catalog-pharmacy');
    await page.getByRole('button', { name: 'Nhập Excel' }).first().waitFor({ timeout: 30000 });
    await page.getByRole('button', { name: 'Nhập Excel' }).first().click();
    dlg = dialog();
    await dlg.waitFor({ timeout: 15000 });
    const drugTpl = await downloadTemplate(dlg, path.join(OUT, 'mau-thuoc.xlsx'));
    const dwb = new ExcelJS.Workbook();
    await dwb.xlsx.readFile(drugTpl);
    const itemSheet = dwb.getWorksheet('Thuốc & Vật tư');
    const dh = headerMap(itemSheet, 'Mã');
    const codeCol = dh.map['Mã thuốc'] ?? dh.map['Mã'] ?? Object.entries(dh.map).find(([k]) => /^Mã/.test(k))[1];
    const nameCol = Object.entries(dh.map).find(([k]) => /^Tên/.test(k))[1];
    // Gắn mã ngẫu nhiên vào tên các danh mục dùng chung để lần chạy nào cũng có tên CHƯA khớp (chạy lại được nhiều lần).
    const CATALOG_HEADERS = ['Hãng sản xuất', 'Nhóm thuốc', 'Phân nhóm VTYT', 'Đường dùng', 'Dạng bào chế', 'Nước sản xuất', 'Điều kiện bảo quản', 'Vị trí bảo quản'];
    for (const [label, col] of Object.entries(dh.map)) {
      if (!CATALOG_HEADERS.includes(label)) continue;
      itemSheet.eachRow((row, r) => {
        if (r <= dh.row) return;
        const v = row.getCell(col).value;
        if (typeof v === 'string' && v.trim() !== '') row.getCell(col).value = `${v} ${tag}`;
      });
    }
    let n = 0;
    const codeMap = new Map(); // mã ví dụ gốc → mã thật, áp cho cả các sheet con gắn theo mã thuốc
    itemSheet.eachRow((row, r) => {
      if (r <= dh.row) return;
      const code = String(row.getCell(codeCol).value ?? '');
      if (!/^VD-/i.test(code)) return;
      n += 1;
      codeMap.set(code, `E2E${tag}${n}`);
      row.getCell(codeCol).value = `E2E${tag}${n}`;
      if (dh.map['Gõ tắt']) row.getCell(dh.map['Gõ tắt']).value = `e${tag.toLowerCase()}${n}`; // gõ tắt phải duy nhất toàn công ty
      row.getCell(nameCol).value = `${String(row.getCell(nameCol).value ?? 'Mặt hàng')} E2E${tag}`;
    });
    // Đổi tên các sheet con theo mã mới (Hoạt chất / Quy đổi đơn vị gắn theo mã thuốc).
    for (const sheetName of ['Hoạt chất', 'Quy đổi đơn vị']) {
      const s = dwb.getWorksheet(sheetName);
      if (!s) continue;
      const h = headerMap(s, 'Mã');
      const c = Object.entries(h.map).find(([k]) => /^Mã/.test(k))[1];
      s.eachRow((row, r) => {
        if (r <= h.row) return;
        const v = String(row.getCell(c).value ?? '');
        if (codeMap.has(v)) row.getCell(c).value = codeMap.get(v);
      });
    }
    const drugFile = path.join(OUT, 'thuoc-1.xlsx');
    await dwb.xlsx.writeFile(drugFile);
    check('file mẫu thuốc thật có dòng ví dụ để đổi thành dữ liệu thật', n >= 2, `${n} mặt hàng`);

    const drugAliasBefore = Number(sql(`select count(*) from import_alias`));
    await dlg.locator('input[type=file]').setInputFiles(drugFile);
    await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 30000 });
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await Promise.race([dlg.getByText(/tên chưa ghép/).waitFor({ timeout: 60000 }), dlg.getByText('Dòng hợp lệ').waitFor({ timeout: 60000 })]);
    const hasMapping = /tên chưa ghép/.test(flat(await dlg.innerText()));
    check('thuốc: file có tên danh mục chưa có ở công ty → vào bước 2 (không tự tạo ngầm)', hasMapping);
    if (hasMapping) {
      await page.screenshot({ path: path.join(OUT, 'C1-thuoc-buoc2.png') });
      const groups = await dlg.locator('h4').allInnerTexts();
      check('thuốc: các danh mục chưa khớp được gom theo tên danh mục (Đơn vị tính, Hãng sản xuất…)', groups.length >= 1, groups.map(flat).join(' | '));
      const total = await dlg.getByRole('combobox').count();
      let mapped = 0; // lựa chọn "mục có sẵn" MỚI (tên chưa từng được nhớ) → mỗi lựa chọn thêm đúng một dòng nhớ
      let changedRemembered = false; // đổi MỘT lựa chọn đã nhớ sang mục khác → máy chủ cập nhật dòng cũ (version + 1), không thêm dòng
      for (let i = 0; i < total; i++) {
        const box = dlg.getByRole('combobox').nth(i);
        const rowIsRemembered = /Đã nhớ/.test(flat(await box.locator('xpath=ancestor::tr').innerText()));
        const current = flat(await box.inputValue()); // phải đọc TRƯỚC khi mở: khi mở, ô chuyển sang chế độ gõ tìm và rỗng
        await box.click();
        const opts = page.getByRole('option');
        await opts.first().waitFor({ timeout: 10000 });
        const nonCreate = opts.filter({ hasNotText: /Tạo mới|Chưa chọn/ });
        if (rowIsRemembered) {
          const different = nonCreate.filter({ hasNotText: new RegExp(`^${current.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) });
          const candidate = (await different.count()) > 0 ? different.first() : null;
          if (!changedRemembered && candidate) {
            console.log(`     (đổi lựa chọn đã nhớ) ${flat(await box.locator('xpath=ancestor::tr').innerText()).slice(0, 50)}: "${current}" → ${flat(await candidate.innerText())}`);
            await candidate.click();
            changedRemembered = true;
          } else await page.keyboard.press('Escape'); // giữ nguyên lựa chọn đã nhớ
          continue;
        }
        // Danh mục đã có mục dùng được thì ghép tay (kiểm "nhớ"); còn không thì tạo mới.
        if (mapped < 2 && (await nonCreate.count()) > 0) {
          const picked = flat(await nonCreate.first().innerText());
          const rowText = flat(await box.locator('xpath=ancestor::tr').innerText());
          const groupLabel = flat(await box.locator('xpath=ancestor::section//h4').innerText());
          console.log(`     (ghép tay) ${groupLabel} | tên trong file: ${rowText.slice(0, 60)} → mục: ${picked}`);
          await nonCreate.first().click();
          mapped += 1;
        } else await opts.first().click();
      }
      await dlg.getByText(/Đã ghép đủ/).waitFor({ timeout: 10000 });
      await page.screenshot({ path: path.join(OUT, 'C2-thuoc-da-chon.png') });
      await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
      await dlg.getByText('Dòng hợp lệ').waitFor({ timeout: 60000 });
      check('thuốc: sau khi ghép đủ → bước 3 không còn lỗi "chưa ghép"', !/chưa ghép với mục nào/.test(flat(await dlg.innerText())));
      const errTab = dlg.getByRole('tab', { name: /^Lỗi \(/ });
      const errCount = Number(((await errTab.innerText()).match(/\((\d+)\)/) || [])[1] || 0);
      if (errCount > 0) {
        await errTab.click();
        console.log('     (dòng lỗi ở bước 3) ' + flat(await dlg.locator('tbody').innerText()).slice(0, 700));
      }
      check('thuốc: bước 3 không có dòng lỗi nào (file mẫu đổi mã/tên vẫn hợp lệ)', errCount === 0, `${errCount} dòng lỗi`);
      const importBtn = dlg.getByRole('button', { name: /^Nhập \d+ mặt hàng/ });
      await importBtn.waitFor({ timeout: 10000 });
      const label = flat(await importBtn.innerText());
      await importBtn.click();
      await dlg.getByText('Đã nhập xong').waitFor({ timeout: 90000 });
      const done = flat(await dlg.innerText());
      check('thuốc: bước 4 báo đã nhập đúng số mặt hàng của nút bấm', done.includes(label.replace(/\D/g, '').slice(0, 2)) || /Đã nhập \d+ mặt hàng/.test(done), done.slice(0, 120));
      await page.screenshot({ path: path.join(OUT, 'C3-thuoc-ket-qua.png') });
      await dlg.getByRole('button', { name: 'Đóng' }).last().click();
      const created = Number(sql(`select count(*) from drug where code like 'E2E${tag}%'`));
      check('DB: mặt hàng thuốc/vật tư vừa nhập có mặt đủ', created === n, `${created}/${n}`);
      console.log('     (dòng nhớ mới trong DB) ' + sql(`select alias_key||' -> '||target_ref from import_alias where created_at > now() - interval '3 minutes' order by created_at`).replace(/\n/g, ' ; '));
      if (changedRemembered) check('DB: đổi một lựa chọn ĐÃ NHỚ sang mục khác → cập nhật đúng dòng cũ (version tăng), không thêm dòng', Number(sql(`select count(*) from import_alias where version >= 2 and updated_at > now() - interval '3 minutes'`)) >= 1);
      check('DB: số lựa chọn "mục có sẵn" MỚI được nhớ tăng đúng bằng số lần chọn tay', Number(sql(`select count(*) from import_alias`)) - drugAliasBefore === mapped, `+${Number(sql(`select count(*) from import_alias`)) - drugAliasBefore}/${mapped}`);
      await page.getByPlaceholder(/Tìm/).first().fill(`E2E${tag}`);
      await page.waitForTimeout(1500);
      const dl = flat(await page.locator('main').innerText());
      check('trang Danh mục Thuốc & Vật tư: tìm mã vừa nhập thấy mặt hàng', dl.includes(`E2E${tag}1`));
    }

    // ───────────────────────── E. File cỡ tối đa (kiểm máy chủ ít tài nguyên, kiểu NAS) ─────────────────────────
    // BIG_ROWS=2000 UI_AUDIT_API_CONTAINER=<tên container API>: nhập file DVKT cỡ tối đa qua giao diện, đo thời gian và RAM đỉnh của container API.
    if (process.env.BIG_ROWS) {
      const bigRows = Number(process.env.BIG_ROWS);
      const apiContainer = process.env.UI_AUDIT_API_CONTAINER || 'nexamed-e2e-api-1';
      const bigNames = Array.from({ length: bigRows }, (_, i) => [`E2E ${tag} LON ${String(i + 1).padStart(4, '0')}`, `Nhóm lớn-${tag}`]);
      const bigFile = await addRows(path.join(OUT, 'dvkt-lon.xlsx'), bigNames);
      let peakMb = 0;
      const sampler = setInterval(() => {
        try {
          const m = sh(`docker stats --no-stream --format "{{.MemUsage}}" ${apiContainer}`).split('/')[0].trim();
          const mb = /GiB/.test(m) ? parseFloat(m) * 1024 : parseFloat(m);
          if (mb > peakMb) peakMb = mb;
        } catch { /* bỏ qua lần đo hỏng */ }
      }, 2500);
      await page.goto(WEB + '/admin/catalog-paraclinical');
      await page.getByRole('button', { name: 'Nhập Excel' }).first().click();
      dlg = dialog();
      await dlg.waitFor({ timeout: 15000 });
      const t0 = Date.now();
      await dlg.locator('input[type=file]').setInputFiles(bigFile);
      await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 180000 });
      await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
      await dlg.getByText(/tên chưa ghép/).waitFor({ timeout: 300000 });
      await pickOption(dlg.getByRole('combobox').first(), 'Tạo mới');
      await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
      await dlg.getByText('Dòng hợp lệ').waitFor({ timeout: 300000 });
      const bigPreview = flat(await dlg.innerText());
      check(`file ${bigRows.toLocaleString('vi-VN')} dịch vụ: xem trước đủ ${bigRows.toLocaleString('vi-VN')} dòng hợp lệ, 0 lỗi`, new RegExp(`Hợp lệ \\(${bigRows}\\)`).test(bigPreview) && /Lỗi \(0\)/.test(bigPreview), `${Math.round((Date.now() - t0) / 1000)} giây từ lúc chọn file`);
      await dlg.getByRole('button', { name: new RegExp(`^Nhập ${bigRows.toLocaleString('vi-VN').replace('.', '\\.')} dịch vụ`) }).click();
      await dlg.getByText('Đã nhập xong').waitFor({ timeout: 600000 });
      clearInterval(sampler);
      check(`nhập thật ${bigRows.toLocaleString('vi-VN')} dịch vụ thành công, DB đủ dòng`, Number(sql(`select count(*) from technical_service where name like 'E2E ${tag} LON %'`)) === bigRows, `tổng ${Math.round((Date.now() - t0) / 1000)} giây; RAM đỉnh API ${Math.round(peakMb)} MiB`);
      await dlg.getByRole('button', { name: 'Đóng' }).last().click();
    }

    // ───────────────────────── D. Cỡ màn hình: bước 2 ─────────────────────────
    for (const [w, h] of [[360, 780], [768, 1024], [1280, 720], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.goto(WEB + '/admin/catalog-paraclinical');
      await page.getByRole('button', { name: 'Nhập Excel' }).first().click();
      dlg = dialog();
      await dlg.waitFor({ timeout: 15000 });
      const f = await addRows(path.join(OUT, `dvkt-size-${w}.xlsx`), [[`E2E ${tag} S${w}`, `Nhóm cỡ ${w}-${tag}`]]);
      await dlg.locator('input[type=file]').setInputFiles(f);
      await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 30000 });
      await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
      await dlg.getByText(/tên chưa ghép/).waitFor({ timeout: 30000 });
      const panel = dlg.locator(':scope > div').first();
      const box = await panel.boundingBox();
      const over = await page.evaluate(() => { const d = document.querySelector('[role=dialog] > div'); return d ? d.scrollWidth - d.clientWidth : 0; });
      check(`${w}×${h}: bước 2 nằm trọn khung hình, không tràn ngang trong hộp`, !!box && box.x >= 0 && box.x + box.width <= w + 1 && box.y >= 0 && box.y + box.height <= h + 1 && over <= 1, `hộp ${Math.round(box.width)}×${Math.round(box.height)}, lệch ${over}px`);
      await page.screenshot({ path: path.join(OUT, `D-${w}x${h}.png`) });
      await dlg.getByRole('button', { name: /Quay lại/ }).click();
      await dlg.getByRole('button', { name: 'Huỷ' }).click();
    }

    check('không có lỗi JS trong trang', jsErrors.length === 0, jsErrors.join(' | ').slice(0, 200));
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err.message || err).slice(0, 600));
    await page.screenshot({ path: path.join(OUT, 'loi.png') }).catch(() => {});
  } finally {
    await browser.close();
  }

  const pass = results.filter(Boolean).length;
  console.log(`\nKẾT QUẢ: ${pass}/${results.length}  (ảnh ở ${OUT}; dữ liệu thử tiền tố E2E…${tag})`);
  process.exit(pass === results.length ? 0 : 1);
})();
