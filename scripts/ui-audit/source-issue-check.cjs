/* global require, process, console, document, window, fetch, crypto */
// KIỂM hộp "Tìm phiếu xuất gốc" của phiếu nhập hoàn trả trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #358): tìm theo thuốc, lô, khoa; điền sẵn; thuốc gây nghiện bắt buộc phiếu gốc; lỗi tải, lỗi lưu; nhiều cỡ màn hình.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/source-issue-check.cjs
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const { UI_AUDIT_WEB: WEB, UI_AUDIT_TENANT: TENANT, UI_AUDIT_OUT: OUT } = process.env;
if (!WEB || !TENANT || !OUT) {
  console.error('Thiếu UI_AUDIT_WEB, UI_AUDIT_TENANT hoặc UI_AUDIT_OUT');
  process.exit(2);
}
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
fs.mkdirSync(OUT, { recursive: true });

let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${!ok && detail ? '  → ' + detail : ''}`);
}
const vnDay = (days) => new Date(Date.now() + days * 86_400_000 + 7 * 3_600_000).toISOString().slice(0, 10);
const vi = (iso) => iso.split('-').reverse().join('/');
const stamp = Date.now() % 1000000;
const RAW = /SOURCE_ISSUE|STOCK_|INTERNAL|RETAIL|VALIDATION|_ERROR|Exception|undefined|\bnull\b/;

(async () => {
  const admin = (await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: USER, password: PASS }) })).json()).data.accessToken;
  const api = async (method, url, body) => {
    const res = await fetch(`${WEB}/api/v1${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${admin}`, 'idempotency-key': crypto.randomUUID() }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(json).slice(0, 400)}`);
    return json.data;
  };
  const first = async (category) => (await api('GET', `/reference-catalog/${category}`)).items[0];

  // ------------------------------------------------------------ Dữ liệu
  const sample = (await api('GET', '/drugs?itemType=MEDICINE&limit=1')).items[0];
  const [dosageForm, country, manufacturer] = [(await first('DOSAGE_FORM')).code, (await first('COUNTRY_OF_ORIGIN')).code, (await first('MANUFACTURER')).code];
  const newDrug = (no, name, controlType) =>
    api('POST', '/drugs', {
      code: `KIEMPG${stamp}-${no}`, name: `KIEMPG ${name} ${stamp}`, itemType: 'MEDICINE', isBatchManaged: true, baseUnitCode: sample.baseUnitCode, defaultSellPrice: 2000, unitPricingEnabled: false, internalUseOnly: false,
      drugGroupCode: sample.drugGroupCode, routeCode: sample.routeCode, manufacturerCode: manufacturer, controlType, isPrescriptionOnly: true, isSplittable: true, isTraditional: false, doseMode: 'SCHEDULED',
      registrationNumber: `KIEMPG${stamp}${no}`, dosageForm, countryOfOrigin: country, packagingSpec: 'Hộp 3 vỉ x 10 viên', units: [],
      ingredients: sample.ingredients.map((i) => ({ activeIngredientCode: i.activeIngredientCode, strengthValue: i.strengthValue, strengthUnitCode: i.strengthUnitCode })),
    });
  const [morphin, glucose] = await Promise.all([newDrug(1, 'Morphin 10mg', 'NARCOTIC'), newDrug(2, 'Đường glucose 5%', 'NORMAL')]);
  const main = (await api('GET', '/warehouses')).items.find((w) => w.isDefault);
  const lotNo = (c) => `PG${stamp}${c}`;
  const opening = await api('POST', '/inventory/receipts', {
    warehouseId: main.id, receiptType: 'OPENING_BALANCE',
    lines: [[morphin, 'A'], [glucose, 'B'], [glucose, 'C']].map(([d, c]) => ({ drugId: d.id, unitCode: d.baseUnitCode, quantity: 100, unitCost: 1500, batchNo: lotNo(c), expiryDate: '2099-01-31', manufactureDate: '2026-01-15' })),
  });
  await api('POST', `/inventory/receipts/${opening.id}/approve`, { version: opening.version });
  const batchOf = async (drug, c) => (await api('GET', `/inventory/drugs/${drug.id}/balances`)).items.find((b) => b.batchNo === lotNo(c)).batchId;
  const lots = { A: await batchOf(morphin, 'A'), B: await batchOf(glucose, 'B'), C: await batchOf(glucose, 'C') };
  const department = (await api('GET', '/departments')).items[0];
  const allocate = async (lines) => {
    const draft = await api('POST', '/inventory/issues/manual', { issueType: 'INTERNAL_ALLOCATION', warehouseId: main.id, departmentId: department.id, note: 'KIEMPG cấp tủ trực', lines });
    return api('POST', `/inventory/issues/manual/${draft.id}/approve`, { version: draft.version });
  };
  const older = await allocate([{ drugId: morphin.id, batchId: lots.A, quantity: 10 }]);
  const newer = await allocate([{ drugId: morphin.id, batchId: lots.A, quantity: 20 }, { drugId: glucose.id, batchId: lots.B, quantity: 5 }, { drugId: glucose.id, batchId: lots.C, quantity: 7 }]);

  // ------------------------------------------------------------ Trình duyệt
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && /validateDOMNesting|unique "key"/.test(m.text()) && errors.push(m.text().slice(0, 200)));
    const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
    const closeFailure = async () => {
      const box = page.getByRole('dialog', { name: /Hệ thống đang gặp sự cố|Hệ thống tạm thời chưa dùng được|Chưa kết nối được máy chủ/ });
      await page.waitForTimeout(300);
      if (await box.count()) await box.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    };
    await page.goto(`${WEB}/login`);
    await page.locator('input[autocomplete="username"], #username').first().fill(USER);
    await page.locator('input[type="password"]').first().fill(PASS);
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));

    const header = page.getByRole('dialog', { name: 'Thông tin phiếu nhập kho' });
    const dialog = page.getByRole('dialog', { name: 'Tìm phiếu xuất gốc' });
    const searchBox = dialog.getByRole('searchbox', { name: 'Tìm phiếu xuất gốc' });
    const rows = dialog.getByRole('table', { name: 'Phiếu xuất còn trả được' }).locator('tbody tr');
    const open = page.getByRole('button', { name: 'Tìm phiếu xuất gốc' });
    const submit = dialog.getByRole('button', { name: 'Đưa vào phiếu' });
    const lines = page.getByRole('table', { name: 'Dòng hàng' });
    const qty = (name) => lines.getByLabel(new RegExp(`^Số lượng KIEMPG ${name}`));
    const startReturn = async () => {
      await page.goto(`${WEB}/inventory/receipts/new`);
      await header.waitFor();
      await header.locator('#receipt-type').click();
      await page.getByRole('option', { name: 'Nhập hoàn trả từ bệnh nhân/khoa phòng' }).click();
      await header.locator('#receipt-warehouse').click();
      await page.getByRole('option', { name: main.name, exact: true }).click();
      await header.getByRole('button', { name: 'Lưu', exact: true }).click();
      await header.waitFor({ state: 'detached' });
    };
    /** Gõ ô tìm rồi chờ bảng còn đúng số dòng. */
    const search = async (q, count) => {
      await searchBox.fill(q);
      await page.waitForFunction((n) => document.querySelectorAll('[aria-busy="false"] > [aria-label="Phiếu xuất còn trả được"] tbody tr').length === n, count);
    };

    // (1) Thuốc gây nghiện không có phiếu gốc
    await startReturn();
    await page.locator('#receipt-drug-search').fill(`KIEMPG Morphin 10mg ${stamp}`);
    await page.getByRole('button', { name: new RegExp(`KIEMPG Morphin 10mg ${stamp}`) }).click();
    await qty('Morphin').fill('1');
    await lines.getByLabel(/^Số lô KIEMPG Morphin/).fill(lotNo('A'));
    await lines.locator('input[id^="unit-cost-"]').fill('1500');
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await page.getByText(/là thuốc phải kiểm soát đặc biệt/).waitFor();
    check('thuốc gây nghiện chưa có phiếu gốc: báo rõ, giữ dòng hàng', (await qty('Morphin').inputValue()) === '1' && !RAW.test(await page.locator('main').innerText()));
    await shot('1-bat-buoc-phieu-goc');

    // (2) Tải lỗi, không có kết quả
    const url = /\/returnable-issue-lines\?/;
    await page.route(url, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await open.click();
    await dialog.getByRole('button', { name: 'Thử lại' }).waitFor({ timeout: 20000 });
    await closeFailure();
    check('tải lỗi: báo trong hộp, có Thử lại', !RAW.test(await dialog.innerText()));
    await page.unroute(url);
    await dialog.getByRole('button', { name: 'Thử lại' }).click();
    await rows.first().waitFor();
    await searchBox.fill(`khong-co-${stamp}`);
    await dialog.getByText(/^Không có hàng nào khớp/).waitFor();
    await shot('2-khong-co');

    // (3) Tìm và chọn
    await search(`morphin ${stamp}`, 2);
    const seen = await rows.allInnerTexts();
    check('tìm theo tên không dấu: mới nhất trước, đủ khoa, lô, hạn, số', seen[0].includes(newer.issueNo) && seen[1].includes(older.issueNo) && seen[0].includes(department.name) && seen[0].includes(`Lô ${lotNo('A')} · HSD 31/01/2099`) && /20\s+20/.test(seen[0]), seen.join(' || '));
    await rows.nth(1).click();
    await search(`duong glucose ${stamp}`, 2);
    check('đổi từ khoá vẫn nhớ dòng đã chọn', (await dialog.getByRole('status').innerText()).includes(older.issueNo));
    await rows.nth(0).click();
    check('chọn phiếu khác thì chuyển hẳn sang phiếu đó', (await dialog.getByRole('status').innerText()).startsWith(`Đã chọn 1 dòng của ${newer.issueNo}`), await dialog.getByRole('status').innerText());
    await search(lotNo('A'), 2);
    await rows.nth(0).getByRole('checkbox').click();
    check('chọn hai thuốc của cùng phiếu, bấm ngay ô tích', (await dialog.getByRole('status').innerText()).startsWith('Đã chọn 2 dòng'));
    await shot('3-chon-1280');
    for (const [w, h, name] of [[2560, 1300, '3b-man-27'], [1280, 620, '3c-man-thap']]) {
      await page.setViewportSize({ width: w, height: h });
      const box = await submit.boundingBox();
      check(`màn ${w}x${h}: nút trong khung nhìn`, box && box.y + box.height <= h);
      await shot(name);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await searchBox.press('Enter');
    await dialog.waitFor({ state: 'detached' });

    // (4) Điền sẵn, lưu
    const strip = await page.locator('main').innerText();
    check('điền sẵn thuốc, lô, giá vốn, hạn dùng; dải tóm tắt có phiếu gốc', strip.includes(newer.issueNo) && strip.includes('Còn trả được 5') && (await lines.getByLabel(/^Số lô KIEMPG Đường/).inputValue()) === lotNo('B') && (await lines.locator('input[id^="expiry-"]').last().inputValue()) === '31/01/2099' && (await lines.locator('input[id^="unit-cost-"]').last().inputValue()).replace(/\D/g, '') === '1500', strip);
    check('dòng Morphin gõ tay cùng lô không bị nhân đôi, được điền hạn dùng, giữ số lượng', (await qty('Morphin').count()) === 1 && (await qty('Morphin').inputValue()) === '1' && strip.includes('Còn trả được 20') && (await lines.locator('input[id^="expiry-"]').first().inputValue()) === '31/01/2099');
    await qty('Đường').fill('9');
    await qty('Morphin').fill('4');
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await page.getByText(/chỉ còn trả được 5 theo phiếu xuất gốc/).waitFor();
    await shot('4-vuot-so');
    await qty('Đường').fill('5');
    const save = /\/inventory\/receipts$/;
    await page.route(save, (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }) : r.continue()));
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await page.waitForTimeout(1500);
    await closeFailure();
    check('lưu lỗi: giữ dữ liệu, thông báo tiếng Việt', (await qty('Đường').inputValue()) === '5' && !RAW.test(await page.locator('main').innerText()));
    await page.unroute(save);
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await page.waitForURL(/\/inventory\/receipts$/);
    const saved = (await api('GET', `/inventory/receipts?warehouseId=${main.id}&receiptType=RETURN_FROM_USE&limit=1`)).items[0];
    check('phiếu lưu gắn đúng phiếu gốc', saved.sourceIssueNo === newer.issueNo && saved.lineCount === 2, JSON.stringify(saved));

    // (5) Mở lại bản Nháp
    await page.goto(`${WEB}/inventory/receipts/${saved.id}`);
    await open.click();
    await search(`${stamp} ${newer.issueNo}`, 3);
    check('sửa bản Nháp: không tính số của chính nó là đã trả', /20\s+20/.test((await rows.allInnerTexts()).join(' ')), (await rows.allInnerTexts()).join(' || '));
    await search(`morphin ${older.issueNo}`, 1);
    await rows.first().click();
    check('đổi phiếu gốc: nhắc các dòng cũ được thay', (await dialog.getByText('Các dòng lấy từ phiếu xuất cũ sẽ được thay.').count()) === 1);
    await submit.click();
    await dialog.waitFor({ state: 'detached' });
    check('đổi phiếu gốc: chỉ còn dòng của phiếu mới', (await qty('Đường').count()) === 0 && (await qty('Morphin').count()) === 1);
    await shot('5-doi-phieu-goc');
    await page.getByRole('button', { name: 'Bỏ phiếu xuất gốc' }).click();
    check('bỏ phiếu gốc: giữ dòng hàng', (await qty('Morphin').count()) === 1 && !(await page.locator('main').innerText()).includes(older.issueNo));

    // (6) Duyệt phiếu, phần đã trả không hiện lại
    await api('POST', `/inventory/receipts/${saved.id}/approve`, { version: saved.version });
    await startReturn();
    await open.click();
    await search(`glucose ${stamp}`, 1);
    check('lô đã trả hết không hiện nữa', (await rows.first().innerText()).includes(lotNo('C')));
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    check('không lỗi trang', errors.length === 0, errors.join(' | '));
  } catch (e) {
    for (const p of browser.contexts().flatMap((c) => c.pages())) await p.screenshot({ path: path.join(OUT, 'loi.png') });
    throw e;
  } finally {
    await browser.close();
  }
  console.log(failed ? `CÓ ${failed} MỤC LỖI` : 'TẤT CẢ ĐẠT');
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
