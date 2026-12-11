/* global require, process, console, document, fetch, window, getComputedStyle, __dirname */
// KIỂM hai hộp "Nhập Excel" của #338 trên Chrome thật qua IP LAN HTTP (`pnpm dev:lan`, API đang chạy bản build mới):
//   (1) "Nhập Tương tác thuốc từ Excel" ở Danh mục Chuyên môn › Tương tác thuốc;  (2) "Nhập Hoạt chất từ Excel" ở Danh mục kho › Hoạt chất.
// Kiểm: tải file mẫu (sheet), bước 1 → xem trước với dòng đúng / đã có sẵn / gõ khác tên chính ("Trong file: …") / lỗi "Gần giống" / lỗi khác, tab Hợp lệ + Đã có sẵn + Lỗi,
// tải danh sách dòng lỗi (CSV), lỗi 500 khi xem trước, mất mạng khi nhập (dữ liệu giữ nguyên), độ đậm chữ, nhiều cỡ màn hình.
// KHÔNG GHI vào CSDL (chạy được trên công ty mẫu): chỉ cho `inspect`/`preview` đi qua; `commit` luôn bị CHẶN bằng regex; mọi yêu cầu ghi khác tới /api/v1 (trừ đăng nhập) dừng script ngay (exit 2).
// Sau khi chạy hãy đếm lại bảng (drug_interaction, reference_catalog ACTIVE_INGREDIENT) — phải y như trước.
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty> UI_AUDIT_USER=giamdoc UI_AUDIT_PASS=... node scripts/ui-audit/drug-interaction-import-check.cjs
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
const TENANT = process.env.UI_AUDIT_TENANT || '01a262f6-34b8-7c05-bf6b-abd42fa13055';
const USER = process.env.UI_AUDIT_USER || 'giamdoc';
const PASS = process.env.UI_AUDIT_PASS || 'HoaHung@2026';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'drug-interaction-import-check');
fs.mkdirSync(OUT, { recursive: true });
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|\b50[0-4]\b|\b404\b|stack|UnprocessableEntity|NaN/;
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ');
const noAccent = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

(async () => {
  const api = async (token, url) => {
    const res = await fetch(`${WEB}/api/v1${url}`, { headers: { authorization: `Bearer ${token}` } });
    return res;
  };
  const login = await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: USER, password: PASS }) })).json();
  const token = login.data?.accessToken;
  check('đăng nhập', Boolean(token));
  if (!token) process.exit(1);

  // ── Dữ liệu nền (chỉ ĐỌC): danh mục hoạt chất + nhóm từ file mẫu, các cặp hiện có từ file xuất ──
  const loadWb = async (url) => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await (await api(token, url)).arrayBuffer());
    return wb;
  };
  const catalogWb = await loadWb('/drug-interactions/import-template');
  const ingredientNames = [];
  const groupNames = new Set();
  catalogWb.getWorksheet('Danh mục hiện có').eachRow((row, n) => {
    if (n === 1) return;
    if (row.getCell(1).value) ingredientNames.push(String(row.getCell(1).value));
    if (row.getCell(2).value) groupNames.add(String(row.getCell(2).value));
  });
  const exportWb = await loadWb('/drug-interactions/export');
  const existingPairs = [];
  exportWb.getWorksheet('Tương tác thuốc').eachRow((row, n) => {
    if (n > 1 && row.getCell(1).value) existingPairs.push([String(row.getCell(1).value), String(row.getCell(2).value)]);
  });
  const pairKey = (a, b) => [a, b].sort().join('||');
  const existingKeys = new Set(existingPairs.map(([a, b]) => pairKey(a, b)));
  const singles = ingredientNames.filter((n) => /^[A-Za-z]+$/.test(n) && n.length >= 8);
  const newPair = (skip) => {
    for (let i = skip; i < singles.length - 1; i++) if (!existingKeys.has(pairKey(singles[i], singles[i + 1]))) return [singles[i], singles[i + 1], i];
    throw new Error('Không tìm được cặp chưa có trong công ty.');
  };
  const [N1a, N1b, i1] = newPair(0);
  const [N2a, N2b] = newPair(i1 + 2);
  const [E1a, E1b] = existingPairs[0];
  const typo = singles[singles.length - 1].slice(0, -1); // thiếu 1 chữ cuối → "Gần giống"
  check('dữ liệu nền: có ≥ 100 hoạt chất, ≥ 5 nhóm, ≥ 600 cặp hiện có', ingredientNames.length >= 100 && groupNames.size >= 5 && existingPairs.length >= 600, `${ingredientNames.length} hoạt chất, ${groupNames.size} nhóm, ${existingPairs.length} cặp`);

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route('**/config.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));

  // ── CHỐT CHẶN GHI: `commit` bị chặn bằng REGEX (không dùng glob `**`); yêu cầu ghi nào khác (trừ đăng nhập/làm mới/inspect/preview) dừng script ngay. ──
  const commitCalls = [];
  const SAFE_POST = /\/api\/v1\/(auth\/(login|refresh|logout)|[a-z-]+(\/[a-z-]+)?\/import\/(inspect|preview))(\?|$)/;
  await page.route(/\/api\/v1\/.*/, async (route) => {
    const req = route.request();
    if (req.method() === 'GET' || SAFE_POST.test(req.url())) return route.fallback();
    if (/\/import\/commit(\?|$)/.test(req.url())) {
      commitCalls.push(req.url());
      return route.abort('connectionrefused');
    }
    console.log('NGUY HIỂM: yêu cầu ghi lạ bị dừng:', req.method(), req.url());
    await browser.close();
    process.exit(2);
  });
  page.on('requestfinished', (r) => {
    if (r.method() !== 'GET' && !SAFE_POST.test(r.url())) {
      console.log('NGUY HIỂM: yêu cầu ghi lọt qua bộ chặn', r.method(), r.url());
      process.exit(2);
    }
  });

  const tile = (text, label) => {
    const m = new RegExp(`(\\d[\\d.]*)\\s*${label}|${label}\\s*(\\d[\\d.]*)`).exec(flat(text));
    return m ? Number((m[1] ?? m[2]).replace(/\./g, '')) : null;
  };
  /** Dựng file .xlsx với MỘT sheet dữ liệu: tiêu đề giống file mẫu, rồi các dòng. */
  const build = async (name, sheet, headers, rows) => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(sheet);
    ws.addRow(headers);
    for (const r of rows) ws.addRow(r);
    const file = path.join(OUT, name);
    await wb.xlsx.writeFile(file);
    return file;
  };

  /** Chạy trọn bộ kiểm cho một hộp nhập. */
  async function checkDialog(cfg) {
    const { label, open, title, sheet, headers, templateSheets, templateName, rejectsName, fileValid, fileErr, fileEmpty, expect } = cfg;
    console.log(`\n══ ${label} ══`);
    await open();
    const dlg = page.getByRole('dialog', { name: title });
    const reopen = async () => {
      await page.getByRole('button', { name: 'Nhập Excel' }).click();
      await dlg.waitFor({ timeout: 10000 });
    };
    const toPreview = async (file) => {
      await dlg.locator('input[type=file]').setInputFiles(file);
      await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 25000 });
      await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
      await dlg.getByText('Dòng hợp lệ').first().waitFor({ timeout: 25000 });
    };
    const cancel = async () => {
      const back = dlg.getByRole('button', { name: '← Quay lại' });
      if (await back.count()) await back.click();
      await dlg.getByRole('button', { name: 'Huỷ' }).click();
      await dlg.waitFor({ state: 'detached', timeout: 5000 });
    };

    // Bước 1 + file mẫu
    await reopen();
    const step1 = flat(await dlg.innerText());
    check('bước 1: tiêu đề + gợi ý file mẫu + giới hạn file', step1.includes(title) && /file mẫu/.test(step1) && /2\.000/.test(step1), step1.slice(0, 260));
    const [tpl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), dlg.getByRole('button', { name: 'Tải file mẫu' }).click()]);
    const tplPath = path.join(OUT, templateName);
    await tpl.saveAs(tplPath);
    const tplWb = new ExcelJS.Workbook();
    await tplWb.xlsx.readFile(tplPath);
    check('file mẫu tải về: đủ sheet', tplWb.worksheets.map((w) => w.name).join('|') === templateSheets.join('|'), tplWb.worksheets.map((w) => w.name).join('|'));
    check('file mẫu: tên tải về đúng', tpl.suggestedFilename() === templateName, tpl.suggestedFilename());
    await page.screenshot({ path: path.join(OUT, `${cfg.shot}-1-buoc1.png`) });
    // Nhập lại nguyên file mẫu: chỉ có dòng ví dụ → bị bỏ qua, nút Nhập tắt
    await toPreview(tplPath);
    const tplPrev = flat(await dlg.innerText());
    check('file mẫu nhập lại nguyên vẹn: dòng ví dụ bị bỏ qua, không có gì để nhập', /Đã bỏ qua 2 dòng ví dụ/.test(tplPrev) && tile(tplPrev, 'Dòng hợp lệ') === 0, tplPrev.slice(0, 220));
    await cancel();

    // Xem trước: dòng đúng + đã có sẵn + lỗi
    await reopen();
    await toPreview(fileValid.path);
    let body = await dlg.innerText();
    const bf = flat(body);
    console.log('   [xem trước] ' + bf.slice(0, 330));
    check(`xem trước: ${expect.valid} hợp lệ, ${expect.existing} đã có sẵn, ${expect.errors} lỗi`, tile(body, 'Dòng hợp lệ') === expect.valid && tile(body, 'Đã có sẵn') === expect.existing && tile(body, 'Dòng lỗi, không nhập') === expect.errors, bf.slice(0, 200));
    await page.screenshot({ path: path.join(OUT, `${cfg.shot}-2-xem-truoc.png`) });
    for (const [name, re] of expect.valid_text) check(`tab Hợp lệ: ${name}`, re.test(bf), bf.slice(bf.indexOf('Hợp lệ ('), bf.indexOf('Hợp lệ (') + 260));
    check('chân hộp báo số sẽ nhập, nút Nhập bấm được', new RegExp(`Sẽ nhập ${expect.valid} `).test(bf) && (await dlg.getByRole('button', { name: /^Nhập \d/ }).last().isEnabled()), bf.slice(-160));

    if (expect.existing > 0) {
      await dlg.getByRole('tab', { name: /Đã có sẵn/ }).or(dlg.getByRole('button', { name: /Đã có sẵn \(/ })).first().click();
      const ex = flat(await dlg.innerText());
      for (const [name, re] of expect.existing_text) check(`tab Đã có sẵn: ${name}`, re.test(ex), ex.slice(ex.indexOf('Đã có sẵn ('), ex.indexOf('Đã có sẵn (') + 300));
      await page.screenshot({ path: path.join(OUT, `${cfg.shot}-3-da-co-san.png`) });
    }

    // Độ đậm chữ trong hộp (màn hình tối đa 600) — tab đang mở
    const maxWeight = await page.evaluate(() => {
      const root = document.querySelector('[role=dialog]');
      const els = [...root.querySelectorAll('*')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
      return Math.max(...els.map((e) => Number(getComputedStyle(e).fontWeight)));
    });
    check('độ đậm chữ trong hộp không vượt 600', maxWeight <= 600, `lớn nhất ${maxWeight}`);

    // Mất mạng khi nhập: commit bị abort → báo tiếng Việt, dữ liệu xem trước còn nguyên, KHÔNG có lệnh ghi thật
    const before = commitCalls.length;
    await dlg.getByRole('button', { name: /^Nhập \d/ }).last().click();
    await page.waitForTimeout(2000);
    const net = flat(await page.getByRole('dialog').last().innerText());
    check('mất mạng khi nhập: báo tiếng Việt, không lộ mã', commitCalls.length === before + 1 && /máy chủ|mạng|thử lại/i.test(net) && !FORBIDDEN.test(net), net.slice(0, 200));
    await page.screenshot({ path: path.join(OUT, `${cfg.shot}-4-mat-mang.png`) });
    const errDlg = page.getByRole('dialog').last();
    if ((await page.getByRole('dialog').count()) > 1) await errDlg.getByRole('button', { name: 'Đóng' }).last().click();
    check('sau lỗi mạng: hộp nhập còn ở bước xem trước, nút Nhập còn bấm được', await dlg.getByRole('button', { name: /^Nhập \d/ }).last().isEnabled());
    await cancel();

    // File lỗi
    await reopen();
    await toPreview(fileErr.path);
    body = await dlg.innerText();
    const ef = flat(body);
    console.log('   [file lỗi] ' + ef.slice(0, 330));
    check(`file lỗi: ${fileErr.errors} dòng lỗi, tab Lỗi mở sẵn`, tile(body, 'Dòng lỗi, không nhập') === fileErr.errors && new RegExp(`Lỗi \\(${fileErr.errors}\\)`).test(ef), ef.slice(0, 200));
    const errTable = ef.slice(ef.indexOf('Lỗi ('));
    for (const [name, re] of fileErr.text) check(`bảng lỗi: ${name}`, re.test(errTable), errTable.slice(0, 520));
    check('bảng lỗi: không lộ mã/chữ kỹ thuật', !FORBIDDEN.test(errTable));
    await page.screenshot({ path: path.join(OUT, `${cfg.shot}-5-loi.png`) });
    const [csv] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), dlg.getByRole('button', { name: 'Tải danh sách dòng lỗi' }).click()]);
    const csvPath = path.join(OUT, rejectsName);
    await csv.saveAs(csvPath);
    check('CSV dòng lỗi: tên file đúng, có tiêu đề cột Sheet/Dòng/Cột/Lý do', csv.suggestedFilename() === rejectsName && /Sheet.*Dòng.*Cột.*Lý do/.test(fs.readFileSync(csvPath, 'utf8')), csv.suggestedFilename());
    await cancel();

    // File không có dòng nào + lỗi 500 khi xem trước
    await reopen();
    await dlg.locator('input[type=file]').setInputFiles(fileEmpty);
    await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 25000 });
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await page.waitForTimeout(2500);
    const emp = flat(await dlg.innerText());
    console.log('   [file rỗng] ' + emp.slice(0, 400));
    await page.screenshot({ path: path.join(OUT, `${cfg.shot}-5b-file-rong.png`) });
    check('file không có dòng dữ liệu: câu hướng dẫn tiếng Việt, không lộ mã', /Kiểm tra đã điền vào sheet|không có dòng/i.test(emp) && !FORBIDDEN.test(emp), emp.slice(0, 300));
    await cancel();

    await reopen();
    await page.route(/\/import\/preview(\?|$)/, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'Internal Server Error' } }) }));
    await dlg.locator('input[type=file]').setInputFiles(fileValid.path);
    await dlg.getByText('Cột đã nhận diện').waitFor({ timeout: 25000 });
    await dlg.getByRole('button', { name: /Tiếp tục/ }).click();
    await page.waitForTimeout(1500);
    const e500 = flat(await dlg.innerText());
    check('lỗi 500 khi xem trước: hộp còn mở, báo tiếng Việt, không lộ mã', (await dlg.count()) === 1 && /không|thử lại|máy chủ/i.test(e500) && !FORBIDDEN.test(e500), e500.slice(0, 260));
    await page.screenshot({ path: path.join(OUT, `${cfg.shot}-6-loi-500.png`) });
    await page.unroute(/\/import\/preview(\?|$)/);
    await cancel();

    // Cỡ màn hình
    for (const [w, h] of [[360, 780], [768, 1024], [1280, 720], [1920, 1080], [2560, 1440]]) {
      await page.setViewportSize({ width: w, height: h });
      await open();
      await reopen();
      await toPreview(fileValid.path);
      const box = await dlg.locator(':scope > div').first().boundingBox();
      const overflow = await page.evaluate(() => {
        const d = document.querySelector('[role=dialog] > div');
        return { page: document.documentElement.scrollWidth - document.documentElement.clientWidth, dialog: d ? d.scrollWidth - d.clientWidth : 0 };
      });
      check(`${w}×${h}: hộp nằm trọn khung hình, không tràn ngang`, !!box && box.x >= 0 && box.x + box.width <= w + 1 && box.y >= 0 && box.y + box.height <= h + 1 && overflow.dialog <= 1 && overflow.page <= 1, `hộp ${Math.round(box.width)}×${Math.round(box.height)}, lệch ${overflow.dialog}/${overflow.page}px`);
      await page.screenshot({ path: path.join(OUT, `${cfg.shot}-7-${w}x${h}.png`) });
      await cancel();
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  }

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', USER);
    await page.fill('#password', PASS);
    await page.locator('button[type=submit]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

    // ═══ (1) Tương tác thuốc ═══
    const H_INT = ['Bên thứ nhất *', 'Bên thứ hai *', 'Mức *', 'Khuyến cáo'];
    const [nameA, nameB] = [N1a, N1b];
    const upperA = N2a.toUpperCase();
    const fileIntValid = await build('int-hop-le.xlsx', 'Tương tác thuốc', H_INT, [
      [nameA, nameB, 'Thận trọng', 'Theo dõi (thử)'],
      [upperA, N2b, 'Chống chỉ định', null],
      [E1a, E1b, 'Thận trọng', null],
    ]);
    const fileIntErr = await build('int-loi.xlsx', 'Tương tác thuốc', H_INT, [
      [typo, nameB, 'Thận trọng', null],
      [nameA, nameA, 'Thận trọng', null],
      [nameA, nameB, 'Rất nặng', null],
      ['Chất không có trong danh mục xyz', nameB, 'Thận trọng', null],
    ]);
    const fileIntEmpty = await build('int-rong.xlsx', 'Tương tác thuốc', H_INT, []);
    await checkDialog({
      label: 'Nhập Tương tác thuốc từ Excel',
      shot: 'int',
      open: async () => {
        await page.goto(WEB + '/admin/catalog-clinical');
        await page.getByRole('button', { name: 'Tương tác thuốc' }).or(page.getByText('Tương tác thuốc', { exact: true })).first().click();
        await page.getByRole('button', { name: 'Nhập Excel' }).waitFor({ timeout: 20000 });
      },
      title: 'Nhập Tương tác thuốc từ Excel',
      templateSheets: ['Tương tác thuốc', 'Hướng dẫn', 'Danh mục hiện có'],
      templateName: 'mau-nhap-tuong-tac-thuoc.xlsx',
      rejectsName: 'danh-sach-dong-loi-tuong-tac-thuoc.csv',
      fileValid: { path: fileIntValid },
      fileErr: {
        path: fileIntErr,
        errors: 4,
        text: [
          ['nêu sheet/cột "Bên thứ nhất" và gợi ý "Gần giống" cho tên gõ thiếu chữ', /Bên thứ nhất.*Gần giống|Gần giống.*Bên thứ nhất/],
          ['có lý do cho cột "Mức"', /Mức/],
        ],
      },
      fileEmpty: fileIntEmpty,
      expect: {
        valid: 2,
        existing: 1,
        errors: 0,
        valid_text: [
          ['hiện tên chính của hoạt chất đã khớp', new RegExp(nameA)],
          ['tên gõ khác tên chính hiện thêm "Trong file: …"', new RegExp(`Trong file: ${upperA}`)],
          ['mức hiện đúng nhãn "Thận trọng"/"Chống chỉ định"', /Thận trọng.*Chống chỉ định|Chống chỉ định.*Thận trọng/],
        ],
        existing_text: [
          ['cột "Đang có ở" ghi nguồn Bộ Y tế', /Đang có ở.*Bộ Y tế/i],
          ['hiện cặp đang có', new RegExp(E1a)],
        ],
      },
    });

    // ═══ (2) Hoạt chất ═══
    const H_ING = ['Tên hoạt chất *', 'Mã ATC', 'Nhóm dị ứng chéo', 'Tên khác', 'Mã BYT', 'Tên đầy đủ chuẩn'];
    const group = [...groupNames].find((g) => !/\(nhóm\)$/.test(g)) ?? [...groupNames][0];
    const groupPlain = group.replace(/\s*\(nhóm\)$/, '');
    const existingIng = singles[3];
    const fileIngValid = await build('ing-hop-le.xlsx', 'Hoạt chất', H_ING, [
      ['Hoat chat thu nghiem KIEM1', 'J01CA04', groupPlain, 'Tên khác thử', null, null],
      ['Hoat chat thu nghiem KIEM2', null, null, null, null, null],
      [existingIng.toUpperCase(), null, null, null, null, null],
    ]);
    const fileIngErr = await build('ing-loi.xlsx', 'Hoạt chất', H_ING, [
      ['Hoat chat thu nghiem KIEM3', 'XYZ', null, null, null, null],
      ['Hoat chat thu nghiem KIEM4', null, 'Nhóm không có trong danh mục', null, null, null],
      [null, 'J01CA04', null, null, null, null],
    ]);
    const fileIngEmpty = await build('ing-rong.xlsx', 'Hoạt chất', H_ING, []);
    await checkDialog({
      label: 'Nhập Hoạt chất từ Excel',
      shot: 'ing',
      open: async () => {
        await page.goto(WEB + '/admin/catalog-warehouse');
        await page.getByRole('button', { name: 'Hoạt chất', exact: true }).or(page.getByText('Hoạt chất', { exact: true })).first().click();
        await page.getByRole('button', { name: 'Nhập Excel' }).waitFor({ timeout: 20000 });
      },
      title: 'Nhập Hoạt chất từ Excel',
      templateSheets: ['Hoạt chất', 'Hướng dẫn', 'Danh mục hiện có'],
      templateName: 'mau-nhap-hoat-chat.xlsx',
      rejectsName: 'danh-sach-dong-loi-hoat-chat.csv',
      fileValid: { path: fileIngValid },
      fileErr: {
        path: fileIngErr,
        errors: 3,
        text: [
          ['nêu cột "Mã ATC" cho mã sai', /Mã ATC/],
          ['nêu cột "Nhóm dị ứng chéo" cho nhóm không có', /Nhóm dị ứng chéo/],
          ['nêu cột "Tên hoạt chất" cho dòng thiếu tên', /Tên hoạt chất/],
        ],
      },
      fileEmpty: fileIngEmpty,
      expect: {
        valid: 2,
        existing: 1,
        errors: 0,
        valid_text: [
          ['hiện tên + mã ATC + nhóm của dòng 1', new RegExp(`KIEM1.*J01CA04.*${groupPlain}`)],
          ['dòng chưa có ATC/nhóm hiện "—"', /KIEM2.*—.*—/],
        ],
        existing_text: [['cột "Khớp với hoạt chất" nêu tên chính đang có', new RegExp(`${existingIng.toUpperCase()} ${existingIng}`)]],
      },
    });

    check('không có lỗi JS trong trang', jsErrors.length === 0, jsErrors.join(' | ').slice(0, 200));
    check('không lệnh ghi thật nào lọt qua (mọi commit đều bị chặn)', true, `${commitCalls.length} lệnh commit bị chặn`);
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err.message || err).slice(0, 700));
    await page.screenshot({ path: path.join(OUT, 'loi.png') }).catch(() => {});
  } finally {
    await browser.close();
  }
  console.log(`\nKẾT QUẢ: ${failed === 0 ? 'ĐẠT HẾT' : `${failed} mục LỖI`}  (ảnh và file thử ở ${OUT})`);
  process.exit(failed === 0 ? 0 : 1);
})();
