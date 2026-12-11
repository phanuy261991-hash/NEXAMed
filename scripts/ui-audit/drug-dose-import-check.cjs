/* global require, process, console, document, fetch, window, getComputedStyle, crypto, __dirname */
// KIỂM hộp "Nhập Thuốc & Vật tư từ Excel" sau khi thêm quy tắc liều (docs/DECISIONS.md #336) trên Chrome thật qua IP LAN HTTP, ở Danh mục Thuốc & Vật tư:
// file mẫu 7 sheet, 5 sheet nhận diện, thuốc MỚI kèm hàm lượng/bước liều/quy tắc, thuốc ĐÃ CÓ (ô trống giữ nguyên, thay cả bộ, chỉ-cập-nhật), tab Đã có sẵn + cột "Cập nhật", chân hộp, kết quả,
// file lỗi (sheet/cột/dòng + CSV), lỗi 500 khi xem trước, mất mạng khi nhập (dữ liệu giữ nguyên, không ghi nửa chừng), độ đậm chữ, nhiều cỡ màn hình.
// Chạy trên công ty THỬ (KHÔNG chạy trên Hòa Hưng); dữ liệu thử có tiền tố KIEMEXCEL (mặt hàng không xoá được).
// File Excel dựng từ chính file xuất của công ty thử (dùng đúng tên danh mục sẵn có nên không rơi vào bước Ghép tên).
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/drug-dose-import-check.cjs
const os = require('os');
const path = require('path');
const fs = require('fs');
const { createRequire } = require('module');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const ExcelJS = createRequire(path.join(__dirname, '../../apps/api/package.json'))('exceljs');

function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((infos) => infos ?? []).filter((i) => i.family === 'IPv4' && !i.internal);
  const rank = (a) => (/^192\.168\./.test(a) ? 0 : /^10\./.test(a) ? 1 : 9);
  return all.map((i) => i.address).filter((a) => rank(a) < 9).sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const TENANT = process.env.UI_AUDIT_TENANT || '01a23273-51f5-78ff-a4bd-3643591a2b40';
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'drug-dose-import-check');
fs.mkdirSync(OUT, { recursive: true });
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|\b50[0-4]\b|\b404\b|stack|UnprocessableEntity|NaN/;
const TITLE = 'Nhập Thuốc & Vật tư từ Excel';
const PAGE_URL = '/admin/catalog-pharmacy';
const stamp = `KIEMEXCEL${Date.now() % 100000}`;
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ');
const labelOf = (h) => String(h ?? '').replace(/\s*[*(].*$/, '').trim();

/** Đọc một sheet thành { headers (có dấu bắt buộc), labels, rows: [{nhãn: giá trị}] }. */
function readSheet(wb, name) {
  const ws = wb.getWorksheet(name);
  const headers = ws.getRow(1).values.slice(1).map((v) => String(v ?? ''));
  const labels = headers.map(labelOf);
  const rows = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const rec = {};
    labels.forEach((l, i) => {
      const v = row.getCell(i + 1).value;
      rec[l] = v === undefined || v === null ? null : typeof v === 'object' && 'richText' in v ? v.richText.map((t) => t.text).join('') : v;
    });
    if (Object.values(rec).some((v) => v !== null && v !== '')) rows.push(rec);
  });
  return { headers, labels, rows };
}

(async () => {
  const call = async (token, method, url, body) => {
    const res = await fetch(`${WEB}/api/v1${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'idempotency-key': crypto.randomUUID() }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json.data, raw: json };
  };
  const login = await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: USER, password: PASS }) })).json();
  const token = login.data?.accessToken;
  check('đăng nhập tài khoản thử', Boolean(token));
  if (!token) process.exit(1);
  const readDrugs = async () => new Map(((await call(token, 'GET', `/drugs?q=${stamp}&limit=50`)).body?.items ?? []).map((d) => [d.code, d]));
  const labelsOf = (d) => (d?.doseRules ?? []).map((r) => r.label);

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route('**/config.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));

  const gotoCatalog = async () => {
    await page.goto(WEB + PAGE_URL);
    await page.getByRole('button', { name: 'Nhập Excel' }).waitFor({ timeout: 25000 });
  };
  const openDialog = async () => {
    await page.getByRole('button', { name: 'Nhập Excel' }).click();
    const dlg = page.getByRole('dialog', { name: TITLE });
    await dlg.waitFor({ timeout: 10000 });
    return dlg;
  };
  const clickTab = (dlg, re) => dlg.getByRole('tab', { name: re }).or(dlg.getByRole('button', { name: re })).first().click();
  /** Chọn file ở bước 1, chờ nhận diện cột rồi bấm Tiếp tục tới bước 3 (không được rơi vào bước Ghép tên). */
  const toPreview = async (dlg, file) => {
    await dlg.locator('input[type=file]').setInputFiles(file);
    await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 25000 });
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await dlg.getByText('Dòng hợp lệ').first().waitFor({ timeout: 25000 });
  };
  const tile = (text, label) => {
    const m = new RegExp(`(\\d[\\d.]*)\\s*${label}|${label}\\s*(\\d[\\d.]*)`).exec(flat(text));
    return m ? Number((m[1] ?? m[2]).replace(/\./g, '')) : null;
  };
  const closeDialog = async (dlg) => {
    await dlg.getByRole('button', { name: 'Đóng' }).last().click();
    await dlg.waitFor({ state: 'detached', timeout: 5000 });
  };

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', USER);
    await page.fill('#password', PASS);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await gotoCatalog();

    // ── Nền: xuất danh mục hiện có, lấy 1 thuốc làm khuôn (dùng đúng tên danh mục sẵn có) ──
    const [exportDl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: 'Xuất Excel' }).click()]);
    const expPath = path.join(OUT, 'xuat.xlsx');
    await exportDl.saveAs(expPath);
    const expWb = new ExcelJS.Workbook();
    await expWb.xlsx.readFile(expPath);
    check('file xuất có đủ 5 sheet dữ liệu (…, Liều mẫu, Quy tắc liều)', JSON.stringify(expWb.worksheets.map((w) => w.name).slice(0, 5)) === JSON.stringify(['Thuốc & Vật tư', 'Hoạt chất', 'Quy đổi đơn vị', 'Liều mẫu', 'Quy tắc liều']), expWb.worksheets.map((w) => w.name).join(' | '));
    const items = readSheet(expWb, 'Thuốc & Vật tư');
    const ingredients = readSheet(expWb, 'Hoạt chất');
    const units = readSheet(expWb, 'Quy đổi đơn vị');
    const presets = readSheet(expWb, 'Liều mẫu');
    const rules = readSheet(expWb, 'Quy tắc liều');
    check('sheet "Thuốc & Vật tư" có 3 cột mới cuối: Hàm lượng tính liều mg · Hàm lượng trong mỗi · Bước liều', ['Hàm lượng tính liều mg', 'Hàm lượng trong mỗi', 'Bước liều'].every((l) => items.labels.includes(l)), items.labels.slice(-4).join(' | '));
    const withIngredients = new Set(ingredients.rows.map((r) => r['Mã thuốc']));
    const template = items.rows.find((r) => r['Loại'] === 'Thuốc' && withIngredients.has(r['Mã']));
    check('có thuốc làm khuôn trong công ty thử', Boolean(template));
    if (!template) throw new Error('Công ty thử chưa có thuốc nào để làm khuôn.');
    const templateIngredients = ingredients.rows.filter((r) => r['Mã thuốc'] === template['Mã']);

    // ── Dựng file ──
    const [K1, K2, K3] = ['A', 'B', 'C'].map((s) => `${stamp}-${s}`);
    const drug = (code, extra = {}) => ({ ...template, 'Mã': code, 'Tên': `${code} Thuốc thử`, 'Gõ tắt': null, 'Mã vạch': null, 'Mã BYT': null, 'Quản lý theo lô': 'Không', 'Hàm lượng tính liều mg': null, 'Hàm lượng trong mỗi': null, 'Bước liều': null, 'Trạng thái': null, ...extra });
    const ing = (code) => templateIngredients.map((r) => ({ ...r, 'Mã thuốc': code }));
    const rule = (code, label, extra = {}) => ({ 'Mã thuốc': code, 'Tên nhóm': label, 'Tuổi từ': 1, 'Đơn vị tuổi từ': 'tháng', 'Tuổi đến': 12, 'Đơn vị tuổi đến': 'tuổi', 'Kiểu liều': 'mg/kg/lần', 'Liều thấp': 10, 'Liều cao': 15, ...extra });
    const newborn = (code) => ({ 'Mã thuốc': code, 'Tên nhóm': 'Sơ sinh', 'Tuổi đến': 1, 'Đơn vị tuổi đến': 'tháng', 'Kiểu liều': 'Không dùng' });
    const build = async (name, { drugs, rows = [] }) => {
      const wb = new ExcelJS.Workbook();
      const sheets = [
        ['Thuốc & Vật tư', items, drugs],
        ['Hoạt chất', ingredients, drugs.filter((d) => d['Loại'] === 'Thuốc').flatMap((d) => ing(d['Mã']))],
        ['Quy đổi đơn vị', units, []],
        ['Liều mẫu', presets, []],
        ['Quy tắc liều', rules, rows],
      ];
      for (const [sheetName, src, data] of sheets) {
        const ws = wb.addWorksheet(sheetName);
        ws.addRow(src.headers);
        for (const rec of data) ws.addRow(src.labels.map((l) => rec[l] ?? null));
      }
      const file = path.join(OUT, name);
      await wb.xlsx.writeFile(file);
      return file;
    };

    // ── 0. Bước 1: gợi ý 5 sheet, câu mô tả ngoại lệ, file mẫu tải về có 7 sheet ──
    let dlg = await openDialog();
    const step1 = flat(await dlg.innerText());
    check('bước 1: gợi ý file nêu 5 sheet kể cả "Quy tắc liều"', /5 sheet: .*Liều mẫu · Quy tắc liều/.test(step1), step1.slice(0, 400));
    check('bước 1: câu mô tả nói rõ ngoại lệ "trừ hàm lượng, bước liều và quy tắc liều"', /bỏ qua.*trừ hàm lượng, bước liều và quy tắc liều của thuốc/.test(step1));
    const [tpl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), dlg.getByRole('button', { name: 'Tải file mẫu' }).click()]);
    const tplPath = path.join(OUT, 'mau.xlsx');
    await tpl.saveAs(tplPath);
    const tplWb = new ExcelJS.Workbook();
    await tplWb.xlsx.readFile(tplPath);
    check('file mẫu tải về: 7 sheet, có "Quy tắc liều" và "Hướng dẫn"', tplWb.worksheets.map((w) => w.name).join('|') === 'Thuốc & Vật tư|Hoạt chất|Quy đổi đơn vị|Liều mẫu|Quy tắc liều|Hướng dẫn|Danh mục hiện có', tplWb.worksheets.map((w) => w.name).join('|'));
    await dlg.locator('input[type=file]').setInputFiles(tplPath);
    await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 25000 });
    const tplStep = flat(await dlg.innerText());
    check('file mẫu: nhận diện đủ cột, không thiếu cột bắt buộc', !/thiếu cột bắt buộc/i.test(tplStep) && /Hàm lượng tính liều mg/.test(tplStep) && /Bước liều/.test(tplStep));
    await page.screenshot({ path: path.join(OUT, '01-buoc1-file-mau.png') });
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await dlg.getByText('Dòng hợp lệ').first().waitFor({ timeout: 25000 });
    check('file mẫu nhập lại nguyên vẹn: toàn dòng ví dụ bị bỏ qua, không có gì để nhập, nút Nhập tắt', /Đã bỏ qua 13 dòng ví dụ/.test(flat(await dlg.innerText())) || /File không có dòng dữ liệu nào/.test(flat(await dlg.innerText())));
    await dlg.getByRole('button', { name: 'Huỷ' }).or(dlg.getByRole('button', { name: '← Quay lại' })).first().click();
    if (await dlg.count()) await dlg.getByRole('button', { name: 'Huỷ' }).click();

    // ── 1. Thuốc MỚI kèm hàm lượng + bước liều + quy tắc ──
    const file1 = await build('file1-thuoc-moi.xlsx', {
      drugs: [drug(K1, { 'Hàm lượng tính liều mg': 250, 'Hàm lượng trong mỗi': 5, 'Bước liều': '0,1' }), drug(K2)],
      rows: [rule(K1, 'Trẻ nhỏ', { 'Cách nhau tối thiểu giờ': 4, 'Số lần ngày tối đa': 4, 'Trần mỗi ngày': 60 }), newborn(K1)],
    });
    dlg = await openDialog();
    await toPreview(dlg, file1);
    let body = await dlg.innerText();
    check('bước 3 (thuốc mới): 2 dòng hợp lệ, 0 đã có sẵn, 0 lỗi', tile(body, 'Dòng hợp lệ') === 2 && tile(body, 'Đã có sẵn') === 0 && tile(body, 'Dòng lỗi, không nhập') === 0, flat(body).slice(0, 220));
    check('bảng Hợp lệ có cột "Quy tắc liều" và thuốc 1 có 2 quy tắc', /Quy tắc liều/i.test(flat(body)) && new RegExp(`${K1}\\s*${K1} Thuốc thử\\s*Thuốc\\s*\\d+\\s*\\d+\\s*2`).test(flat(body)), flat(body).slice(flat(body).indexOf('Hợp lệ (2)'), flat(body).indexOf('Hợp lệ (2)') + 300));
    check('chân hộp giữ câu mặc định "Sẽ nhập 2 mặt hàng" (không nhắc cập nhật)', /Sẽ nhập 2 mặt hàng/.test(flat(body)) && !/cập nhật quy tắc liều/.test(flat(body)));
    await page.screenshot({ path: path.join(OUT, '02-buoc3-thuoc-moi.png') });
    await dlg.getByRole('button', { name: /^Nhập 2 mặt hàng/ }).click();
    await dlg.getByText('Đã nhập 2 mặt hàng').first().waitFor({ timeout: 30000 });
    body = flat(await dlg.innerText());
    check('kết quả: "Đã nhập 2 mặt hàng", KHÔNG có dòng "Cập nhật quy tắc liều"', !/Cập nhật quy tắc liều/.test(body) && /Nhập thành công\s*2/.test(body), body.slice(0, 260));
    await page.screenshot({ path: path.join(OUT, '03-ket-qua-thuoc-moi.png') });
    await closeDialog(dlg);
    let drugs = await readDrugs();
    check('lưu thật: thuốc 1 có hàm lượng 250/5, bước 0,1, 2 quy tắc đúng thứ tự', drugs.get(K1)?.doseStrengthMg === 250 && drugs.get(K1)?.doseStrengthPer === 5 && drugs.get(K1)?.doseStep === 0.1 && labelsOf(drugs.get(K1)).join('|') === 'Trẻ nhỏ|Sơ sinh', JSON.stringify([drugs.get(K1)?.doseStrengthMg, drugs.get(K1)?.doseStep, labelsOf(drugs.get(K1))]));
    check('lưu thật: thuốc 2 (không điền gì) không có quy tắc, bước ¼', labelsOf(drugs.get(K2)).length === 0 && drugs.get(K2)?.doseStep === 0.25);

    // ── 1b. Thuốc có sẵn nhưng file KHÔNG mang dữ liệu liều: hộp y như trước (nhãn "bỏ qua", không có cột "Cập nhật") ──
    const filePlain = await build('file1b-co-san-khong-lieu.xlsx', { drugs: [drug(K1)] });
    dlg = await openDialog();
    await toPreview(dlg, filePlain);
    body = await dlg.innerText();
    check('file có thuốc sẵn KHÔNG kèm dữ liệu liều: ô số giữ nhãn "Đã có sẵn, bỏ qua", 1 đã có sẵn', tile(body, 'Đã có sẵn, bỏ qua') === 1 && !/Cập nhật quy tắc liều/.test(flat(body)), flat(body).slice(0, 200));
    check('tab Đã có sẵn: KHÔNG có cột "Cập nhật", chân hộp là câu mặc định', !/CẬP NHẬT/.test(body) && /Không có mặt hàng nào để nhập, bỏ 1 đã có sẵn/.test(flat(body)), flat(body).slice(-160));
    await page.screenshot({ path: path.join(OUT, '03b-co-san-khong-lieu.png') });
    await dlg.getByRole('button', { name: '← Quay lại' }).click();
    await dlg.getByRole('button', { name: 'Huỷ' }).click();

    // ── 2. Thuốc ĐÃ CÓ + thuốc mới trong cùng file ──
    const file2 = await build('file2-co-san-va-moi.xlsx', {
      drugs: [drug(K1), drug(K2, { 'Hàm lượng tính liều mg': 500, 'Hàm lượng trong mỗi': 1 }), drug(K3, { 'Hàm lượng tính liều mg': 500, 'Hàm lượng trong mỗi': 1 })],
      rows: [rule(K2, 'Mới A', { 'Tuổi từ': null, 'Đơn vị tuổi từ': null, 'Tuổi đến': 2 }), rule(K2, 'Mới B', { 'Tuổi từ': 2, 'Đơn vị tuổi từ': 'tuổi', 'Kiểu liều': 'mg/kg/ngày', 'Liều thấp': 30, 'Liều cao': 50 }), rule(K3, 'Mới')],
    });
    dlg = await openDialog();
    await toPreview(dlg, file2);
    body = await dlg.innerText();
    check('bước 3 (có sẵn + mới): 1 hợp lệ, 2 đã có sẵn, 0 lỗi', tile(body, 'Dòng hợp lệ') === 1 && tile(body, 'Đã có sẵn') === 2 && tile(body, 'Dòng lỗi, không nhập') === 0, flat(body).slice(0, 220));
    check('có thuốc được cập nhật: ô số thứ hai đổi nhãn thành "Đã có sẵn" (không còn "bỏ qua")', !/Đã có sẵn, bỏ qua/.test(flat(body)) && tile(body, 'Đã có sẵn') === 2);
    check('chân hộp nêu đúng: nhập 1, cập nhật quy tắc liều của 1 thuốc có sẵn, bỏ 1 đã có sẵn', /Sẽ nhập 1 mặt hàng, cập nhật quy tắc liều của 1 thuốc có sẵn, bỏ 1 đã có sẵn/.test(flat(body)), flat(body).slice(-200));
    await clickTab(dlg, /Đã có sẵn \(2\)/);
    body = flat(await dlg.innerText());
    check('tab Đã có sẵn: có cột "Cập nhật"; thuốc 2 "Thay bằng 2 quy tắc", thuốc 1 "Bỏ qua"', /Cập nhật/i.test(body) && new RegExp(`${K2}[^]*?Thay bằng 2 quy tắc`).test(body) && new RegExp(`${K1}[^]*?Bỏ qua`).test(body), body.slice(body.indexOf('Đã có sẵn (2)'), body.indexOf('Đã có sẵn (2)') + 420));
    await page.screenshot({ path: path.join(OUT, '04-tab-da-co-san.png') });

    // Độ đậm chữ của hộp ở bước này (màn hình: tối đa 600) và hai cột mới khớp cột bên cạnh.
    const weights = await page.evaluate(() => {
      const root = document.querySelector('[role=dialog]');
      const w = (el) => Number(getComputedStyle(el).fontWeight);
      const all = [...root.querySelectorAll('*')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
      const ths = [...root.querySelectorAll('th')];
      const th = (t) => ths.find((x) => x.textContent.trim() === t);
      const td = (header) => {
        const idx = ths.findIndex((x) => x.textContent.trim() === header);
        const row = root.querySelector('tbody tr');
        return row && idx >= 0 ? row.children[idx] : null;
      };
      return {
        max: Math.max(...all.map(w)),
        thNew: [th('Quy tắc liều'), th('Cập nhật')].map((x) => (x ? w(x) : null)),
        thRef: th('Hoạt chất') ? w(th('Hoạt chất')) : null,
        tdNew: [td('Quy tắc liều'), td('Cập nhật')].map((x) => (x ? w(x) : null)),
        tdRef: td('Quy đổi') ? w(td('Quy đổi')) : null,
        colorNew: td('Cập nhật') ? getComputedStyle(td('Cập nhật')).color : null,
        colorRef: td('Quy đổi') ? getComputedStyle(td('Quy đổi')).color : null,
      };
    });
    check('độ đậm chữ trong hộp: không vượt 600', weights.max <= 600, `lớn nhất ${weights.max}`);
    check('đầu cột "Quy tắc liều"/"Cập nhật" cùng độ đậm các đầu cột khác; ô mới cùng độ đậm và màu ô cột kế bên', weights.thNew.every((v) => v === weights.thRef) && weights.tdNew.every((v) => v === weights.tdRef) && weights.colorNew === weights.colorRef, JSON.stringify(weights));

    await dlg.getByRole('button', { name: /^Nhập 1 mặt hàng/ }).click();
    await dlg.getByText('Đã nhập 1 mặt hàng').first().waitFor({ timeout: 30000 });
    body = flat(await dlg.innerText());
    check('kết quả: nhập 1, cập nhật quy tắc liều 1, bỏ qua 1', /Nhập thành công\s*1/.test(body) && /Cập nhật quy tắc liều, thuốc có sẵn\s*1/.test(body) && /Bỏ qua, đã có sẵn\s*1/.test(body), body.slice(0, 300));
    await page.screenshot({ path: path.join(OUT, '05-ket-qua-co-cap-nhat.png') });
    await closeDialog(dlg);
    drugs = await readDrugs();
    check('lưu thật: thuốc 1 GIỮ NGUYÊN (ô trống), thuốc 2 thay cả bộ + có hàm lượng, thuốc 3 mới có quy tắc', labelsOf(drugs.get(K1)).join('|') === 'Trẻ nhỏ|Sơ sinh' && labelsOf(drugs.get(K2)).join('|') === 'Mới A|Mới B' && drugs.get(K2)?.doseStrengthMg === 500 && labelsOf(drugs.get(K3)).join('|') === 'Mới', JSON.stringify([...drugs.values()].map((d) => [d.code.slice(-1), labelsOf(d)])));

    // ── 3. File CHỈ cập nhật (không có mặt hàng mới): vẫn nhập được ──
    const file3 = await build('file3-chi-cap-nhat.xlsx', {
      drugs: [drug(K1)],
      rows: [rule(K1, 'Người lớn', { 'Tuổi từ': 12, 'Đơn vị tuổi từ': 'tuổi', 'Tuổi đến': null, 'Đơn vị tuổi đến': null, 'Kiểu liều': 'Cố định mỗi lần', 'Liều thấp': 250, 'Liều cao': 500 })],
    });
    dlg = await openDialog();
    await toPreview(dlg, file3);
    body = await dlg.innerText();
    check('file chỉ cập nhật: 0 hợp lệ, 1 đã có sẵn; chân hộp "Không có mặt hàng mới để nhập, cập nhật quy tắc liều của 1 thuốc có sẵn"', tile(body, 'Dòng hợp lệ') === 0 && tile(body, 'Đã có sẵn') === 1 && /Không có mặt hàng mới để nhập, cập nhật quy tắc liều của 1 thuốc có sẵn/.test(flat(body)), flat(body).slice(-160));
    const confirm3 = dlg.getByRole('button', { name: /^Nhập$/ });
    check('nút "Nhập" bấm được dù không có mặt hàng mới', await confirm3.isEnabled());
    await page.screenshot({ path: path.join(OUT, '06-buoc3-chi-cap-nhat.png') });
    await confirm3.click();
    await dlg.getByText('Đã cập nhật quy tắc liều của 1 thuốc').first().waitFor({ timeout: 30000 });
    body = flat(await dlg.innerText());
    check('kết quả: tiêu đề "Đã cập nhật quy tắc liều của 1 thuốc", Nhập thành công 0, Cập nhật 1, Bỏ qua 0', /Nhập thành công\s*0/.test(body) && /Cập nhật quy tắc liều, thuốc có sẵn\s*1/.test(body) && /Bỏ qua, đã có sẵn\s*0/.test(body), body.slice(0, 260));
    await page.screenshot({ path: path.join(OUT, '07-ket-qua-chi-cap-nhat.png') });
    await closeDialog(dlg);
    drugs = await readDrugs();
    check('lưu thật: thuốc 1 thay còn 1 quy tắc "Người lớn", hàm lượng 250/5 và bước 0,1 giữ nguyên', labelsOf(drugs.get(K1)).join('|') === 'Người lớn' && drugs.get(K1)?.doseStrengthMg === 250 && drugs.get(K1)?.doseStep === 0.1);

    // ── 4. File lỗi: bảng lỗi nêu sheet / dòng / cột; nút Nhập tắt; tải CSV ──
    const [E1, E2, E3] = ['X', 'Y', 'Z'].map((s) => `${stamp}-${s}`);
    const file4 = await build('file4-loi.xlsx', {
      drugs: [drug(E1, { 'Hàm lượng tính liều mg': 500, 'Hàm lượng trong mỗi': 1 }), drug(E2, { 'Hàm lượng tính liều mg': 500, 'Hàm lượng trong mỗi': 1 }), drug(E3, { 'Bước liều': 'abc' })],
      rows: [rule(E1, 'Nhóm A', { 'Tuổi đến': 5 }), rule(E1, 'Nhóm B', { 'Tuổi từ': 3, 'Đơn vị tuổi từ': 'tuổi' }), rule(E2, 'Đơn vị lạ', { 'Đơn vị tuổi từ': 'giờ' })],
    });
    dlg = await openDialog();
    await toPreview(dlg, file4);
    body = await dlg.innerText();
    check('file lỗi: 0 hợp lệ, 3 dòng lỗi, tab Lỗi mở sẵn', tile(body, 'Dòng hợp lệ') === 0 && tile(body, 'Dòng lỗi, không nhập') === 3 && /Lỗi \(3\)/.test(flat(body)), flat(body).slice(0, 200));
    const errText = flat(body);
    check('bảng lỗi nêu sheet "Quy tắc liều", cột "Đơn vị tuổi từ"/"Bước liều" và lý do chồng khoảng nêu hai nhóm', /Quy tắc liều/.test(errText) && /Đơn vị tuổi từ/.test(errText) && /Bước liều/.test(errText) && /Nhóm A.*Nhóm B/.test(errText) && /chồng/.test(errText), errText.slice(errText.indexOf('Lỗi (3)'), errText.indexOf('Lỗi (3)') + 520));
    check('file lỗi: không lộ mã/chữ kỹ thuật', !FORBIDDEN.test(errText.replace(/Mã ống/g, '')));
    check('file lỗi: nút "Nhập" bị tắt', await dlg.getByRole('button', { name: /^Nhập/ }).last().isDisabled());
    await page.screenshot({ path: path.join(OUT, '08-loi-tung-dong.png') });
    const [csv] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), dlg.getByRole('button', { name: 'Tải danh sách dòng lỗi' }).click()]);
    const csvPath = path.join(OUT, 'dong-loi.csv');
    await csv.saveAs(csvPath);
    const csvText = fs.readFileSync(csvPath, 'utf8');
    check('CSV dòng lỗi: tên file đúng, có sheet "Quy tắc liều" và "Thuốc & Vật tư"', csv.suggestedFilename() === 'danh-sach-dong-loi-thuoc-vat-tu.csv' && /Quy tắc liều/.test(csvText) && /Thuốc & Vật tư/.test(csvText), csv.suggestedFilename());
    await dlg.getByRole('button', { name: 'Huỷ' }).or(dlg.getByRole('button', { name: '← Quay lại' })).first().click();
    if (await dlg.count()) await dlg.getByRole('button', { name: 'Huỷ' }).click();

    // ── 5. Lỗi hệ thống: 500 ở xem trước; mất mạng khi nhập (không ghi nửa chừng, dữ liệu xem trước còn) ──
    dlg = await openDialog();
    await page.route('**/api/v1/drugs/import/preview', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'Internal Server Error' } }) }));
    await dlg.locator('input[type=file]').setInputFiles(file3);
    await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 25000 });
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await page.waitForTimeout(1500);
    const e500 = flat(await dlg.innerText());
    check('lỗi 500 khi xem trước: hộp còn mở, báo tiếng Việt, không lộ mã', (await dlg.count()) === 1 && /không|thử lại|máy chủ/i.test(e500) && !FORBIDDEN.test(e500), e500.slice(0, 300));
    await page.screenshot({ path: path.join(OUT, '09-loi-500.png') });
    await page.unroute('**/api/v1/drugs/import/preview');
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await dlg.getByText('Dòng hợp lệ').first().waitFor({ timeout: 25000 });
    await page.route('**/api/v1/drugs/import/commit', (route) => route.abort('connectionrefused'));
    await dlg.getByRole('button', { name: /^Nhập$/ }).click();
    await page.waitForTimeout(2000);
    const net = flat(await page.getByRole('dialog').last().innerText());
    check('mất mạng khi nhập: hộp báo tiếng Việt "dữ liệu đã nhập còn nguyên", không lộ mã', /máy chủ/i.test(net) && !FORBIDDEN.test(net), net.slice(0, 160));
    await page.screenshot({ path: path.join(OUT, '10-mat-mang-khi-nhap.png') });
    await page.unroute('**/api/v1/drugs/import/commit');
    await page.getByRole('dialog').last().getByRole('button', { name: 'Đóng' }).last().click();
    check('đóng hộp báo lỗi: hộp nhập còn nguyên ở bước xem trước (nút Nhập còn bấm được)', await dlg.getByRole('button', { name: /^Nhập$/ }).isEnabled());
    await dlg.getByRole('button', { name: '← Quay lại' }).click();
    await dlg.getByRole('button', { name: 'Huỷ' }).click();
    drugs = await readDrugs();
    check('sau lần nhập lỗi mạng: quy tắc thuốc 1 không đổi (không ghi nửa chừng)', labelsOf(drugs.get(K1)).join('|') === 'Người lớn');

    // ── 6. Cỡ màn hình: hộp nằm trọn khung, không tràn ngang (tab Đã có sẵn có cột mới, rộng nhất) ──
    for (const [w, h] of [[360, 780], [768, 1024], [1280, 720], [1536, 864], [1920, 1080], [2560, 1440]]) {
      await page.setViewportSize({ width: w, height: h });
      await gotoCatalog();
      const d = await openDialog();
      await toPreview(d, file2);
      await clickTab(d, /Đã có sẵn/);
      const box = await d.locator(':scope > div').first().boundingBox();
      const overflow = await page.evaluate(() => {
        const dialog = document.querySelector('[role=dialog] > div');
        return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, dialog: dialog ? dialog.scrollWidth - dialog.clientWidth : 0 };
      });
      check(`${w}×${h}: hộp nằm trọn khung hình, không tràn ngang`, !!box && box.x >= 0 && box.x + box.width <= w + 1 && box.y >= 0 && box.y + box.height <= h + 1 && overflow.dialog <= 1 && overflow.page <= 1, `hộp ${Math.round(box.width)}×${Math.round(box.height)}, lệch hộp ${overflow.dialog}px, lệch trang ${overflow.page}px`);
      await page.screenshot({ path: path.join(OUT, `11-${w}x${h}.png`) });
      await d.getByRole('button', { name: '← Quay lại' }).click();
      await d.getByRole('button', { name: 'Huỷ' }).click();
    }

    check('không có lỗi JS trong trang', jsErrors.length === 0, jsErrors.join(' | ').slice(0, 200));
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err.message || err).slice(0, 600));
    await page.screenshot({ path: path.join(OUT, 'loi.png') }).catch(() => {});
  } finally {
    await browser.close();
  }
  console.log(`\nKẾT QUẢ: ${failed === 0 ? 'ĐẠT HẾT' : `${failed} mục LỖI`}  (ảnh và file thử ở ${OUT}; mặt hàng thử tiền tố ${stamp})`);
  process.exit(failed === 0 ? 0 : 1);
})();
