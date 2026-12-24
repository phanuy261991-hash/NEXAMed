/* global require, process, console, window, document */
// KIỂM THẬT "Nhập mặt hàng vào bảng giá" (docs/DECISIONS.md #306 GĐ5, mockup A1/A2 đã duyệt 26/11/2026) bằng Chrome thật, đi như người dùng:
// Bảng giá mới → "Nhập từ Excel" → tải file mẫu → chọn file thật (ghi TÊN thay vì mã, dòng ghi chú phía trên) → nhận diện cột → Ghép tên (chọn mặt hàng, bỏ dòng) → xem trước (lỗi, thay dòng đang soạn)
// → xác nhận (máy chủ 500, rồi thật) → kết quả → dòng nằm trong danh sách đang soạn → nhập lần hai: tên đã được NHỚ, hiện "Thay dòng đang soạn" → các cỡ màn hình. Đọc DB để đối chiếu (chỉ ĐỌC).
//   PLAYWRIGHT_CORE=<..> UI_AUDIT_WEB=http://<IP>:<cổng> UI_AUDIT_OUT=<thư mục tạm> [PSQL="docker exec <pg> psql -U <u> -d <db> -At -c"] node scripts/ui-audit/price-list-import-check.cjs
// Không tạo dữ liệu nghiệp vụ: bảng giá KHÔNG được lưu; chỉ ghi sổ "nhớ ghép tên" (import_alias) với tên có tiền tố E2E<mã ngẫu nhiên>.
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
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'price-list-import-check');
/** Công ty để kiểm (kịch bản có ghi sổ nhớ ghép tên): mặc định công ty thử, không theo `config.json`. */
const TENANT = process.env.UI_AUDIT_TENANT || '01a269a1-afaa-725a-af13-567938a5b813';
const PSQL = process.env.PSQL || 'docker exec nexamed-postgres-1 psql -U nexamed -d nexamed -At -c';
fs.mkdirSync(OUT, { recursive: true });
const tag = Math.random().toString(36).slice(2, 7).toUpperCase();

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

async function buildFile(file, rows) {
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet('Mặt hàng');
  sheet.addRow(['BẢNG GIÁ KHUYẾN MẠI']);
  sheet.addRow(['Loại mặt hàng', 'Mã mặt hàng', 'Tên mặt hàng', 'Loại giá / Đơn vị', 'Cách tính', 'Giá trị']);
  for (const r of rows) sheet.addRow(r);
  await wb.xlsx.writeFile(file);
}

(async () => {
  const cfg = { apiBaseUrl: '', tenantId: TENANT };
  const login = await api('/auth/login', { method: 'POST', json: { tenantId: cfg.tenantId, username: USER, password: PASS } });
  const token = login.data.accessToken;
  const tenant = cfg.tenantId;

  const search = async (kind, q = 'a') => (await api(`/price-lists/items/search?q=${encodeURIComponent(q)}&kind=${kind}&limit=50`, { token })).data.items;
  const exam = (await search('EXAM_TYPE'))[0] ?? (await search('EXAM_TYPE', 'khám'))[0];
  const drugs = await search('DRUG');
  const drug = drugs.find((d) => drugs.filter((x) => x.name === d.name).length === 1);
  check('có sẵn dịch vụ khám và thuốc ở công ty thử để dựng file', !!exam && !!drug, `${exam?.name} | ${drug?.name}`);
  const nearExam = `${exam.name} E2E${tag}`;
  const strange = `Thuốc lạ E2E${tag}`;

  const file1 = path.join(OUT, `bang-gia-1-${tag}.xlsx`);
  await buildFile(file1, [
    ['Thuốc', drug.code, '', '', 'Giảm %', 10],
    ['Dịch vụ khám', '', nearExam, '', 'Giảm %', 20],
    ['Thuốc', 'KHONG-CO-MA', '', '', 'Giảm %', 5],
    ['Thuốc', '', strange, '', 'Giảm %', 5],
    ['Thuốc', 'VD-BO-QUA', '', '', 'Giảm %', 5],
  ]);
  const file2 = path.join(OUT, `bang-gia-2-${tag}.xlsx`);
  await buildFile(file2, [
    ['Thuốc', '', drug.name, '', 'Giảm %', 25],
    ['Dịch vụ khám', '', nearExam, '', 'Giảm %', 30],
  ]);

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  await page.route(/\/config\.json/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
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
  const aliasCount = (like) => Number(sql(`select count(*) from import_alias where tenant_id='${tenant}' and domain='price_item' and alias_key ilike '%${like}%' and deleted_at is null`));
  const priceListCount = () => Number(sql(`select count(*) from price_list where tenant_id='${tenant}' and deleted_at is null`));

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', USER);
    await page.fill('#password', PASS);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30000 });
    const lists0 = priceListCount();

    // ── 0. Điểm vào ──
    await page.goto(WEB + '/admin/price-lists/new');
    const importBtn = page.getByRole('button', { name: 'Nhập từ Excel' });
    await importBtn.waitFor({ timeout: 30000 });
    await importBtn.click();
    const dlg = dialog();
    await dlg.waitFor({ timeout: 10000 });
    check('hộp thoại "Nhập mặt hàng vào bảng giá", thanh 4 bước, đang ở bước 1', /Nhập mặt hàng vào bảng giá/.test(flat(await dlg.innerText())) && /1 File và cột/.test(await stepNow(dlg)));

    // ── 1. File mẫu ──
    const tpl = await readDownload(() => dlg.getByRole('button', { name: 'Tải file mẫu' }).click());
    const wbT = new ExcelJS.Workbook();
    await wbT.xlsx.load(tpl.buf);
    const headers = wbT.getWorksheet('Mặt hàng').getRow(1).values.slice(1).map((v) => String(v));
    check('file mẫu tải về từ giao diện: 3 sheet, có cột "Tên mặt hàng" và "Mã mặt hàng"', tpl.name === 'mau-nhap-bang-gia.xlsx' && wbT.worksheets.length === 3 && headers.some((h) => h.startsWith('Tên mặt hàng')) && headers.some((h) => h.startsWith('Mã mặt hàng')), headers.join(' | '));

    // ── 2. Chọn file → bước 1 ──
    await dlg.locator('input[type=file]').setInputFiles(file1);
    await dlg.getByText(/Cột đã nhận diện/).waitFor({ timeout: 20000 });
    const colRow = (header) => dlg.locator('tr').filter({ hasText: header }).first();
    const colText = async (header) => flat(await colRow(header).innerText());
    check('bước 1: nhận cả 6 cột (kể cả Tên mặt hàng), dòng tiêu đề nằm sau dòng ghi chú vẫn tìm ra', /Tên mặt hàng/.test(await colText('Tên mặt hàng')) && /Nhận diện/.test(await colText('Tên mặt hàng')) && /Nhận diện/.test(await colText('Giá trị')));
    await page.screenshot({ path: path.join(OUT, '01-buoc1.png') });
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();

    // ── 3. Bước 2: Ghép tên ──
    await dlg.getByText(/tên chưa ghép/).first().waitFor({ timeout: 30000 });
    const s2 = flat(await dlg.innerText());
    check('bước 2 "Ghép tên": nhóm Dịch vụ khám + Thuốc, đúng tên trong file, nút Tiếp tục tắt', /Ghép tên/.test(await stepNow(dlg)) && s2.includes(nearExam) && s2.includes(strange) && /Còn 2 tên chưa ghép/.test(s2) && (await dlg.getByRole('button', { name: /Tiếp tục/ }).isDisabled()), s2.slice(s2.indexOf('Một số'), s2.indexOf('Một số') + 140));
    check('lời dẫn có "hoặc bỏ dòng đó" (đúng mockup A1)', /hoặc bỏ dòng đó/.test(s2));
    await page.screenshot({ path: path.join(OUT, '02-buoc2.png') });
    await pickOption(dlg.locator('tr').filter({ hasText: nearExam }).getByRole('combobox'), exam.name);
    check('chọn dịch vụ khám tương ứng → còn 1 tên chưa ghép, Tiếp tục vẫn tắt', /Còn 1 tên chưa ghép/.test(flat(await dlg.innerText())) && (await dlg.getByRole('button', { name: /Tiếp tục/ }).isDisabled()));
    await pickOption(dlg.locator('tr').filter({ hasText: strange }).getByRole('combobox'), 'Bỏ các dòng này');
    check('chọn "Bỏ các dòng này" → đủ tên, Tiếp tục dùng được', /Đã ghép đủ 2 tên/.test(flat(await dlg.innerText())) && (await dlg.getByRole('button', { name: /Tiếp tục/ }).isEnabled()));
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();

    // ── 4. Bước 3: xem trước ──
    await dlg.getByText('Dòng hợp lệ').waitFor({ timeout: 30000 });
    const s3 = flat(await dlg.innerText());
    check('bước 3: ba ô số 2 hợp lệ / 0 thay dòng đang soạn / 1 lỗi', /2 Dòng hợp lệ/.test(s3) && /0 Thay dòng đang soạn/.test(s3) && /1 Dòng lỗi, không nhập/.test(s3), s3.slice(s3.indexOf('Dòng hợp lệ') - 8, s3.indexOf('Dòng hợp lệ') + 110));
    check('tab theo mockup: Thay dòng đang soạn (0), Lỗi (1), Hợp lệ (2); mặc định mở tab Lỗi', /Thay dòng đang soạn \(0\)/.test(s3) && /Lỗi \(1\)/.test(s3) && /Hợp lệ \(2\)/.test(s3) && !/Danh mục mới/.test(s3) && (await dlg.getByRole('tab', { name: /Lỗi \(1\)/ }).getAttribute('aria-selected')) === 'true');
    const errTable = flat(await dlg.locator('table').first().innerText());
    check('bảng lỗi nêu dòng 5, cột "Mã mặt hàng", giá trị KHONG-CO-MA và cách sửa', /5/.test(errTable) && /Mã mặt hàng/.test(errTable) && /KHONG-CO-MA/.test(errTable) && /không tìm thấy mã/.test(errTable), errTable.slice(0, 200));
    await dlg.getByRole('tab', { name: /Hợp lệ \(2\)/ }).click();
    const validTable = flat(await dlg.locator('table').first().innerText());
    check('tab Hợp lệ: tên mặt hàng + giá trị trong file (Giảm 10%, Giảm 20%); dòng ví dụ và dòng bỏ không có', validTable.includes(drug.name) && validTable.includes(exam.name) && /Giảm 10%/.test(validTable) && /Giảm 20%/.test(validTable) && !validTable.includes(strange), validTable.slice(0, 200));
    const foot = flat(await dlg.innerText());
    check('chân hộp thoại đúng câu mockup: đưa 2 dòng vào danh sách đang soạn, bỏ 1 dòng theo lựa chọn, chưa lưu bảng giá', /Đưa 2 dòng vào danh sách đang soạn\. Bỏ 1 dòng theo lựa chọn\. Chưa lưu bảng giá\./.test(foot));
    check('nút xác nhận "Đưa vào bảng giá"', (await dlg.getByRole('button', { name: 'Đưa vào bảng giá' }).count()) === 1);
    const rej = await readDownload(() => dlg.getByRole('button', { name: 'Tải danh sách dòng lỗi' }).click());
    const rejText = rej.buf.toString('utf8');
    check('"Tải danh sách dòng lỗi" ra CSV có BOM, 1 dòng lỗi, có cột Giá trị', rejText.charCodeAt(0) === 0xfeff && (rejText.match(/\r\n/g) || []).length === 1 && /KHONG-CO-MA/.test(rejText), rej.name);
    await page.screenshot({ path: path.join(OUT, '03-buoc3.png') });
    check('chưa ghi gì khi mới xem trước: không bảng giá mới, chưa nhớ lựa chọn nào', priceListCount() === lists0 && aliasCount(`e2e${tag.toLowerCase()}`) === 0);

    // ── 5. Xác nhận: lỗi 500 rồi thật ──
    await page.route('**/api/v1/price-lists/import/commit', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'boom' } }) }));
    await dlg.getByRole('button', { name: 'Đưa vào bảng giá' }).click();
    await page.waitForTimeout(1500);
    const failText = flat(await page.locator('body').innerText());
    check('máy chủ 500 khi xác nhận: không lộ mã/thông điệp thô, hộp nhập còn nguyên, chưa nhớ gì', !/boom|INTERNAL/.test(failText) && (await dialog().count()) === 1 && aliasCount(`e2e${tag.toLowerCase()}`) === 0, failText.slice(0, 120));
    await page.screenshot({ path: path.join(OUT, '04-loi-xac-nhan.png') });
    await page.unroute('**/api/v1/price-lists/import/commit');
    if ((await page.locator('[role=dialog]').count()) > 1) await page.getByRole('button', { name: /^Đóng$/ }).last().click().catch(() => {});
    await dialog().getByRole('button', { name: 'Đưa vào bảng giá' }).click();
    await dialog().getByText('Đã đưa 2 dòng vào bảng giá').waitFor({ timeout: 60000 });
    const s4 = flat(await dialog().innerText());
    check('kết quả: "Đã đưa 2 dòng vào bảng giá", bảng tóm tắt, lời nhắc chưa lưu, nút Xem danh sách', /Dòng đã đưa vào danh sách đang soạn 2/.test(s4) && /Trong đó thay dòng đã có 0/.test(s4) && /Bỏ theo lựa chọn ở bước Ghép tên 1/.test(s4) && /Dòng lỗi, không nhập 1/.test(s4) && /Chưa lưu bảng giá/.test(s4) && (await dialog().getByRole('button', { name: 'Xem danh sách' }).count()) === 1, s4.slice(s4.indexOf('Đã đưa'), s4.indexOf('Đã đưa') + 220));
    await page.screenshot({ path: path.join(OUT, '05-ket-qua.png') });
    check('DB: nhớ ĐÚNG 1 lựa chọn ghép (dịch vụ khám), "bỏ dòng" không được nhớ; vẫn chưa có bảng giá mới', aliasCount(`e2e${tag.toLowerCase()}`) === 1 && aliasCount(`thuoc la e2e${tag.toLowerCase()}`) === 0 && priceListCount() === lists0);
    await dialog().getByRole('button', { name: 'Xem danh sách' }).click();
    await page.waitForTimeout(500);
    check('"Xem danh sách" đóng hộp; 2 mặt hàng nằm trong danh sách đang soạn của trang', (await dialog().count()) === 0 && (await page.getByRole('row').filter({ hasText: drug.name }).count()) >= 1 && (await page.getByRole('row').filter({ hasText: exam.name }).count()) >= 1);
    await page.screenshot({ path: path.join(OUT, '06-danh-sach-dang-soan.png') });

    // ── 6. Nhập lần hai: tên đã nhớ → bỏ qua bước Ghép tên; thay dòng đang soạn ──
    await page.getByRole('button', { name: 'Nhập từ Excel' }).click();
    const dlg2 = dialog();
    await dlg2.waitFor({ timeout: 10000 });
    await dlg2.locator('input[type=file]').setInputFiles(file2);
    await dlg2.getByText(/Cột đã nhận diện/).waitFor({ timeout: 20000 });
    await dlg2.getByRole('button', { name: /Tiếp tục/ }).click();
    await dlg2.getByText('Dòng hợp lệ').waitFor({ timeout: 30000 });
    check('tên gõ lệch đã được NHỚ + tên đúng tự khớp → đi thẳng sang bước 3, không hỏi Ghép tên', /3 Xem trước/.test(await stepNow(dlg2)) || (await dlg2.getByRole('tab', { name: /Thay dòng đang soạn/ }).count()) === 1);
    const t2 = flat(await dlg2.innerText());
    check('ô số: 0 hợp lệ / 2 thay dòng đang soạn / 0 lỗi; mặc định mở tab "Thay dòng đang soạn (2)"', /0 Dòng hợp lệ/.test(t2) && /2 Thay dòng đang soạn/.test(t2) && /0 Dòng lỗi/.test(t2) && (await dlg2.getByRole('tab', { name: /Thay dòng đang soạn \(2\)/ }).getAttribute('aria-selected')) === 'true');
    const repl = flat(await dlg2.locator('table').first().innerText());
    check('tab Thay dòng đang soạn: cột Hiện có (Giảm 10%/20%) và Trong file (Giảm 25%/30%)', /Hiện có/i.test(repl) && /Trong file/i.test(repl) && /Giảm 10%/.test(repl) && /Giảm 25%/.test(repl) && /Giảm 20%/.test(repl) && /Giảm 30%/.test(repl), repl.slice(0, 230));
    check('chân hộp: file thắng 2 dòng đã có', /Đưa 2 dòng vào danh sách đang soạn \(file thắng 2 dòng đã có\)\. Chưa lưu bảng giá\./.test(flat(await dlg2.innerText())));
    await page.screenshot({ path: path.join(OUT, '07-thay-dong.png') });

    // ── 7. Các cỡ màn hình ở bước xem trước ──
    for (const [w, h] of [[1280, 720], [768, 1024]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const box = document.querySelector('[role=dialog][aria-labelledby="excel-import-title"] > div').getBoundingClientRect();
        return { scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth, left: box.left, right: box.right, top: box.top, bottom: box.bottom, innerH: window.innerHeight };
      });
      check(`cỡ ${w}×${h}: không cuộn ngang trang, hộp nằm trọn khung nhìn`, m.scrollW <= m.innerW && m.left >= 0 && m.right <= m.innerW && m.top >= 0 && m.bottom <= m.innerH, JSON.stringify(m));
      await page.screenshot({ path: path.join(OUT, `08-co-${w}.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    await dialog().getByRole('button', { name: 'Đưa vào bảng giá' }).click();
    await dialog().getByText('Đã đưa 2 dòng vào bảng giá').waitFor({ timeout: 60000 });
    check('kết quả lần hai ghi nhận 2 dòng thay dòng đã có', /Trong đó thay dòng đã có 2/.test(flat(await dialog().innerText())));
    await dialog().getByRole('button', { name: 'Xem danh sách' }).click();
    await page.waitForTimeout(500);
    const row = flat(await page.getByRole('row').filter({ hasText: drug.name }).first().innerText());
    const listPrice = Number((/(\d[\d.]*) đ/.exec(row)?.[1] ?? '').replace(/\./g, ''));
    check('danh sách đang soạn: dòng thuốc đã thay bằng Giảm 25% (giá sau giảm đúng, file thắng), không nhân đôi dòng', (await page.getByRole('row').filter({ hasText: drug.name }).count()) === 1 && listPrice > 0 && row.includes(`${Math.round(listPrice * 0.75).toLocaleString('vi-VN')} đ`), row.slice(0, 160));
    check('không có lỗi JS trong suốt kịch bản', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | '));
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err && err.stack ? err.stack : err).slice(0, 400));
    await page.screenshot({ path: path.join(OUT, 'loi.png') }).catch(() => {});
  } finally {
    await browser.close();
  }
  const ok = results.filter(Boolean).length;
  console.log(`\nKết quả: ${ok}/${results.length} đạt. Ảnh chụp: ${OUT}`);
  process.exit(ok === results.length ? 0 : 1);
})();
