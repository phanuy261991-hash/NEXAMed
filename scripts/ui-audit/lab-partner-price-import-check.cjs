/* global require, process, console, window, document */
// KIỂM hộp "Nhập giá trả đối tác từ Excel" (docs/DECISIONS.md #291 GĐ4, #306; mockup B1/B2) ở Danh mục Cận lâm sàng › Đối tác xét nghiệm trên Chrome thật.
// Cần công ty thử có công tắc "Dùng đối tác xét nghiệm" bật và ít nhất một dịch vụ gửi đối tác có giá trả. Ghi giá thật rồi KHÔI PHỤC về giá cũ.
//   PLAYWRIGHT_CORE=<..> UI_AUDIT_WEB=http://<IP>:5174 UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/lab-partner-price-import-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createRequire } = require('module');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const ExcelJS = createRequire(path.join(__dirname, '../../apps/api/package.json'))('exceljs');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:5173';
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'lab-partner-price-import-check');
fs.mkdirSync(OUT, { recursive: true });
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|\b50[0-4]\b|\b404\b|stack/;
const TITLE = 'Nhập giá trả đối tác từ Excel';

const results = [];
function check(name, ok, detail) {
  results.push(ok);
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ');

async function loadSheet(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  return { wb, sheet: wb.getWorksheet('Giá trả đối tác') };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));

  const openMenu = () => page.getByRole('button', { name: /Giá trả \(Excel\)/ }).click();
  const download = async (itemName) => {
    await openMenu();
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.getByRole('menuitem', { name: itemName }).click()]);
    return d;
  };
  const openDialog = async () => {
    await openMenu();
    await page.getByRole('menuitem', { name: /Nhập giá trả từ Excel/ }).click();
    const dlg = page.getByRole('dialog', { name: TITLE });
    await dlg.waitFor({ timeout: 10000 });
    return dlg;
  };
  const gotoPartners = async () => {
    await page.goto(WEB + '/admin/catalog-paraclinical');
    await page.getByRole('button', { name: 'Đối tác xét nghiệm' }).or(page.getByRole('tab', { name: 'Đối tác xét nghiệm' })).first().click();
    await page.getByRole('button', { name: /Giá trả \(Excel\)/ }).waitFor({ timeout: 20000 });
  };
  /** Chọn file ở bước 1, chờ nhận diện xong rồi bấm Tiếp tục tới bước 3. */
  const toPreview = async (dlg, file) => {
    await dlg.locator('input[type=file]').setInputFiles(file);
    await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 20000 });
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await dlg.getByText('Giá sẽ cập nhật').waitFor({ timeout: 20000 });
  };

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', USER);
    await page.fill('#password', PASS);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await page.waitForLoadState('networkidle');
    await gotoPartners();

    // ── Xuất file giá hiện có để làm nền ──
    const exp = await download('Xuất giá trả hiện có');
    const expPath = path.join(OUT, 'xuat.xlsx');
    await exp.saveAs(expPath);
    const { wb: expWb, sheet: expSheet } = await loadSheet(expPath);
    const header = expSheet.getRow(1).values.slice(1).map(String);
    let target = null;
    expSheet.eachRow((row, n) => {
      if (n === 1 || target) return;
      for (let c = 4; c <= header.length; c++) {
        const v = row.getCell(c).value;
        if (typeof v === 'number') {
          target = { row: n, col: c, value: v, name: String(row.getCell(2).value), colHeader: header[c - 1] };
          return;
        }
      }
    });
    check('có ô giá để thử đổi', target !== null);

    // ── Bước 1: chưa chọn file; chọn file nhận diện cột đối tác ──
    let dlg = await openDialog();
    const stepText = flat(await dlg.getByRole('list', { name: 'Các bước nhập' }).innerText());
    check('thanh bước 4 bước: File và cột / Ghép tên / Xem trước / Kết quả', /File và cột.*Ghép tên.*Xem trước.*Kết quả/.test(stepText), stepText);
    check('chưa chọn file: nút Tiếp tục bị tắt', await dlg.getByRole('button', { name: /Tiếp tục/ }).isDisabled());
    await page.screenshot({ path: path.join(OUT, '01-buoc1-trong.png') });
    await dlg.locator('input[type=file]').setInputFiles(expPath);
    await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 20000 });
    const step1 = flat(await dlg.innerText());
    check('bước 1: ghi chú "cột đối tác tìm theo mã hoặc tên", có cột "Giá trả [mã]" Nhận diện', /tìm theo mã hoặc tên/.test(step1) && /Giá trả \[DT\d+\]/.test(step1) && /Nhận diện/.test(step1), step1.slice(0, 200));
    await page.screenshot({ path: path.join(OUT, '02-buoc1-cot.png') });

    // ── Đổi giá một ô: Tăng 1.000, ghi, xuất lại, khôi phục ──
    expSheet.getRow(target.row).getCell(target.col).value = target.value + 1000;
    const changedPath = path.join(OUT, 'doi-gia.xlsx');
    await expWb.xlsx.writeFile(changedPath);
    await toPreview(dlg, changedPath);
    const prev = flat(await dlg.innerText());
    check('bước 3: ba ô số (Giá sẽ cập nhật 1, Giá không đổi, Dòng lỗi 0) và tab Thay đổi/Không đổi/Lỗi', /Giá sẽ cập nhật/.test(prev) && /Giá không đổi/.test(prev) && /Dòng lỗi, không ghi/.test(prev) && /Thay đổi \(1\)/.test(prev) && /Không đổi \(\d+\)/.test(prev) && /Lỗi \(0\)/.test(prev), prev.slice(0, 260));
    check('bảng Thay đổi: Dòng / Dịch vụ / Đối tác / Giá cũ / Giá mới và chip "Tăng 1.000"', /dịch vụ/i.test(prev) && /đối tác/i.test(prev) && /giá cũ/i.test(prev) && /giá mới/i.test(prev) && /Tăng 1\.000/.test(prev) && prev.includes(target.name));
    check('chân hộp: "Ô giá để trống giữ nguyên giá hiện có. Có lỗi thì không ghi gì."', /Ô giá để trống giữ nguyên giá hiện có\. Có lỗi thì không ghi gì\./.test(prev));
    check('nút "Ghi giá" dùng được', await dlg.getByRole('button', { name: 'Ghi giá' }).isEnabled());
    await page.screenshot({ path: path.join(OUT, '03-buoc3-thay-doi.png') });
    await dlg.getByRole('button', { name: 'Ghi giá' }).click();
    await dlg.getByText('Đã ghi 1 giá').first().waitFor({ timeout: 20000 });
    const res = flat(await dlg.innerText());
    check('bước 4: "Đã ghi 1 giá", bảng Giá đã ghi 1 / Dịch vụ được cập nhật 1', /Đã ghi 1 giá/.test(res) && /Giá đã ghi\s*1/.test(res) && /Dịch vụ được cập nhật\s*1/.test(res), res.slice(0, 200));
    await page.screenshot({ path: path.join(OUT, '04-ket-qua.png') });
    await dlg.getByRole('button', { name: 'Đóng' }).last().click();

    const exp2 = await download('Xuất giá trả hiện có');
    const exp2Path = path.join(OUT, 'xuat2.xlsx');
    await exp2.saveAs(exp2Path);
    const { sheet: s2 } = await loadSheet(exp2Path);
    check('xuất lại: ô giá đã đổi đúng', s2.getRow(target.row).getCell(target.col).value === target.value + 1000);

    // Khôi phục bằng file xuất ban đầu (giá cũ) — chip phải là "Giảm 1.000".
    dlg = await openDialog();
    const origWb = new ExcelJS.Workbook();
    await origWb.xlsx.readFile(expPath);
    const origSheet = origWb.getWorksheet('Giá trả đối tác');
    origSheet.getRow(target.row).getCell(target.col).value = target.value;
    const restorePath = path.join(OUT, 'khoi-phuc.xlsx');
    await origWb.xlsx.writeFile(restorePath);
    await toPreview(dlg, restorePath);
    check('khôi phục: chip "Giảm 1.000"', /Giảm 1\.000/.test(flat(await dlg.innerText())));
    await dlg.getByRole('button', { name: 'Ghi giá' }).click();
    await dlg.getByText('Đã ghi 1 giá').first().waitFor({ timeout: 20000 });
    check('khôi phục giá cũ xong', true);
    await dlg.getByRole('button', { name: 'Đóng' }).last().click();

    // ── Tiêu đề cột đối tác chỉ ghi TÊN (không có mã), thứ tự cột đảo, có dòng ghi chú phía trên ──
    const partnerName = target.colHeader.replace(/^Giá trả\s*\[[^\]]*\]\s*/, '').trim();
    const nameWb = new ExcelJS.Workbook();
    await nameWb.xlsx.readFile(restorePath);
    const nameSheet = nameWb.getWorksheet('Giá trả đối tác');
    nameSheet.getRow(1).getCell(target.col).value = `Giá trả ${partnerName}`;
    nameSheet.getRow(target.row).getCell(target.col).value = target.value + 2000;
    nameSheet.spliceRows(1, 0, ['Ghi chú: file sửa tay']);
    const namePath = path.join(OUT, 'cot-theo-ten.xlsx');
    await nameWb.xlsx.writeFile(namePath);
    dlg = await openDialog();
    await dlg.locator('input[type=file]').setInputFiles(namePath);
    await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 20000 });
    const byName = flat(await dlg.innerText());
    check('tiêu đề cột đối tác chỉ ghi tên + dòng ghi chú phía trên: vẫn nhận diện đối tác', partnerName !== '' && byName.includes(`Giá trả ${partnerName}`) && /Đối tác/.test(byName) && !/thiếu cột bắt buộc/i.test(byName), byName.slice(0, 220));
    await page.screenshot({ path: path.join(OUT, '05-cot-theo-ten.png') });
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await dlg.getByText('Giá sẽ cập nhật').waitFor({ timeout: 20000 });
    check('cột theo tên: xem trước ra đúng 1 giá "Tăng 2.000" (chưa ghi)', /Thay đổi \(1\)/.test(flat(await dlg.innerText())) && /Tăng 2\.000/.test(flat(await dlg.innerText())));

    await dlg.getByRole('button', { name: '← Quay lại' }).click();
    await dlg.getByRole('button', { name: 'Huỷ' }).click();

    // ── Xuất lại file "đúng hiện tại" rồi nhập: 0 thay đổi, nút ghi tắt ──
    const exp3 = await download('Xuất giá trả hiện có');
    const exp3Path = path.join(OUT, 'xuat3.xlsx');
    await exp3.saveAs(exp3Path);
    dlg = await openDialog();
    await toPreview(dlg, exp3Path);
    const same = flat(await dlg.innerText());
    check('nhập lại file vừa xuất: Thay đổi (0), nút ghi tắt, hiện "Không đổi"', /Thay đổi \(0\)/.test(same) && /Không đổi \(\d+\)/.test(same) && (await dlg.getByRole('button', { name: 'Ghi giá' }).isDisabled()));
    await page.screenshot({ path: path.join(OUT, '06-khong-doi.png') });

    // ── File lỗi từng dòng: Cột + Giá trị, nút ghi tắt, tải danh sách dòng lỗi ──
    const errPath = path.join(OUT, 'loi.xlsx');
    const { wb: errWb, sheet: errSheet } = await loadSheet(exp3Path);
    errSheet.addRow(['Xét nghiệm', 'Dịch vụ không tồn tại', null, 1000]);
    errSheet.getRow(target.row).getCell(target.col).value = 'abc';
    await errWb.xlsx.writeFile(errPath);
    await dlg.getByRole('button', { name: '← Quay lại' }).click();
    await toPreview(dlg, errPath);
    const errText = flat(await dlg.innerText());
    check('file lỗi: tab Lỗi, bảng Dòng/Cột/Giá trị/Lý do, giá trị gốc "abc" và "không có dịch vụ"', /Lỗi \(2\)/.test(errText) && /giá trị/i.test(errText) && /abc/.test(errText) && /không có dịch vụ/i.test(errText), errText.slice(errText.indexOf('Lỗi (2)'), errText.indexOf('Lỗi (2)') + 380));
    check('file lỗi: không còn tiền tố `Cột "…":` trong lý do', !/Cột "[^"]+":/.test(errText));
    check('file lỗi: dòng nhắc "Có lỗi thì không ghi giá nào…"', /Có lỗi thì không ghi giá nào/.test(errText));
    check('file lỗi: nút "Ghi giá" bị tắt', await dlg.getByRole('button', { name: 'Ghi giá' }).isDisabled());
    await page.screenshot({ path: path.join(OUT, '07-loi-tung-dong.png') });
    const [csv] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), dlg.getByRole('button', { name: 'Tải danh sách dòng lỗi' }).click()]);
    const csvPath = path.join(OUT, 'dong-loi.csv');
    await csv.saveAs(csvPath);
    const csvText = fs.readFileSync(csvPath, 'utf8');
    check('tải danh sách dòng lỗi: CSV tên đúng, có cột Sheet/Dòng/Cột/Giá trị/Lý do và giá trị "abc"', csv.suggestedFilename() === 'danh-sach-dong-loi-gia-tra-doi-tac.csv' && /Sheet,Dòng,Cột,Giá trị,Lý do/.test(csvText) && /abc/.test(csvText), csv.suggestedFilename());

    // ── Sai mẫu: báo tại chỗ, không lộ mã ──
    const badPath = path.join(OUT, 'sai-mau.xlsx');
    const badWb = new ExcelJS.Workbook();
    badWb.addWorksheet('Giá trả đối tác').addRow(['Tên', 'Loại', 'Gì đó']);
    await badWb.xlsx.writeFile(badPath);
    await dlg.getByRole('button', { name: '← Quay lại' }).click();
    await dlg.locator('input[type=file]').setInputFiles(badPath);
    await dlg.getByText(/thiếu cột bắt buộc|không có sheet nào đọc được/).first().waitFor({ timeout: 20000 });
    const badBody = flat(await dlg.innerText());
    check('file sai mẫu: báo tiếng Việt ngay trong hộp (tên cột còn thiếu), không lộ mã, nút Tiếp tục tắt', !FORBIDDEN.test(badBody.replace(/Mã ống/g, '')) && (await dlg.getByRole('button', { name: /Tiếp tục/ }).isDisabled()), badBody.slice(0, 200));
    await page.screenshot({ path: path.join(OUT, '08-sai-mau.png') });

    // ── Lỗi máy chủ ở bước xem trước: hộp còn mở, giữ file, báo tại chỗ ──
    await page.route('**/api/v1/lab-partners/price-import/preview', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'Internal Server Error' } }) }));
    await dlg.locator('input[type=file]').setInputFiles(exp3Path);
    await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 20000 });
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await page.waitForTimeout(1500);
    const e500 = flat(await page.locator('body').innerText());
    check('lỗi 500 khi xem trước: hộp còn mở, thông báo tiếng Việt, không lộ mã', (await dlg.count()) === 1 && !FORBIDDEN.test(e500.replace(/Mã ống/g, '')));
    await page.screenshot({ path: path.join(OUT, '09-loi-500.png') });
    await page.unroute('**/api/v1/lab-partners/price-import/preview');

    // ── Lỗi khi GHI: không ghi gì, dữ liệu xem trước còn nguyên ──
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await dlg.getByText('Giá sẽ cập nhật').waitFor({ timeout: 20000 });
    await page.route('**/api/v1/lab-partners/price-import/commit', (route) => route.abort('connectionrefused'));
    const origPrice = target.value;
    const chgWb = new ExcelJS.Workbook();
    await chgWb.xlsx.readFile(exp3Path);
    chgWb.getWorksheet('Giá trả đối tác').getRow(target.row).getCell(target.col).value = origPrice + 500;
    const chgPath = path.join(OUT, 'doi-500.xlsx');
    await chgWb.xlsx.writeFile(chgPath);
    await dlg.getByRole('button', { name: '← Quay lại' }).click();
    await toPreview(dlg, chgPath);
    await dlg.getByRole('button', { name: 'Ghi giá' }).click();
    await page.waitForTimeout(2000);
    const netBox = flat(await page.getByRole('dialog').last().innerText());
    check('mất mạng khi ghi: hộp báo tiếng Việt "dữ liệu đã nhập còn nguyên", không lộ mã', /máy chủ/i.test(netBox) && /Dữ liệu đã nhập/.test(netBox) && !FORBIDDEN.test(netBox), netBox.slice(0, 120));
    await page.screenshot({ path: path.join(OUT, '10-mat-mang-khi-ghi.png') });
    await page.unroute('**/api/v1/lab-partners/price-import/commit');
    await page.getByRole('dialog').last().getByRole('button', { name: 'Đóng' }).last().click();
    check('đóng hộp báo lỗi: hộp nhập còn nguyên ở bước xem trước (còn nút Ghi giá)', await dlg.getByRole('button', { name: 'Ghi giá' }).isEnabled());
    await dlg.getByRole('button', { name: '← Quay lại' }).click();
    await dlg.getByRole('button', { name: 'Huỷ' }).click();

    // Giá chưa đổi sau lần ghi lỗi.
    const exp4 = await download('Xuất giá trả hiện có');
    const exp4Path = path.join(OUT, 'xuat4.xlsx');
    await exp4.saveAs(exp4Path);
    const { sheet: s4 } = await loadSheet(exp4Path);
    check('sau lần ghi lỗi mạng: giá không đổi (không ghi nửa chừng)', s4.getRow(target.row).getCell(target.col).value === target.value);

    // ── Cỡ màn hình: hộp nằm trọn, không tràn ngang ──
    for (const [w, h] of [[360, 780], [390, 844], [768, 1024], [1280, 720], [1536, 864], [1920, 1080], [2560, 1440]]) {
      await page.setViewportSize({ width: w, height: h });
      await gotoPartners();
      const d = await openDialog();
      await toPreview(d, errPath);
      // Đo KHUNG hộp (con đầu của lớp phủ `fixed inset-0`), không đo chính lớp phủ.
      const panel = d.locator(':scope > div').first();
      const box = await panel.boundingBox();
      const overflow = await page.evaluate(() => {
        const dialog = document.querySelector('[role=dialog] > div');
        return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, dialog: dialog ? dialog.scrollWidth - dialog.clientWidth : 0 };
      });
      check(`${w}×${h}: hộp nằm trọn khung hình, không tràn ngang trong hộp`, !!box && box.x >= 0 && box.x + box.width <= w + 1 && box.y >= 0 && box.y + box.height <= h + 1 && overflow.dialog <= 1, `hộp ${Math.round(box.width)}×${Math.round(box.height)}, lệch hộp ${overflow.dialog}px, lệch trang ${overflow.page}px`);
      await page.screenshot({ path: path.join(OUT, `11-${w}x${h}.png`) });
      await d.getByRole('button', { name: '← Quay lại' }).click();
      await d.getByRole('button', { name: 'Huỷ' }).click();
    }

    check('không có lỗi JS trong trang', jsErrors.length === 0, jsErrors.join(' | ').slice(0, 200));
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err.message || err).slice(0, 500));
    await page.screenshot({ path: path.join(OUT, 'loi.png') }).catch(() => {});
  } finally {
    await browser.close();
  }

  const pass = results.filter(Boolean).length;
  console.log(`\nKẾT QUẢ: ${pass}/${results.length}  (ảnh ở ${OUT})`);
  process.exit(pass === results.length ? 0 : 1);
})();
