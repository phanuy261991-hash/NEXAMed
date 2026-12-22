/* global require, process, console, window, document */
// KIỂM CA THẬT màn "Bán gói tiêm" (#341 lát 3b mục 5a, mockup H/H2/H3/L) trên Chrome qua IP LAN HTTP, CÔNG TY THỬ (bản ghi KIEM*).
// Luồng: menu Tiêm chủng → tư vấn khách mới → lưu nháp → chốt thiếu sản phẩm (báo đúng dòng) → chọn sản phẩm, bỏ/chọn lại mũi, đổi sản phẩm mẫu, hạ thêm quá mức → In danh sách (L)
// → Chốt gói & chuyển Thu ngân → tab chờ thanh toán → Mở, sửa hạ thêm, Lưu thay đổi (hoá đơn chờ thu cập nhật) → In từ danh sách → thu tiền ở Thu ngân → tab đã bán hôm nay
// → gói nháp thứ hai cho bệnh nhân có sẵn rồi Huỷ (bắt buộc lý do) → lỗi tải/lỗi lưu (chặn bằng regex, KHÔNG ghi thật) → 3 cỡ màn hình.
// Dữ liệu cần: gói mẫu "KIEM Gói 0 – 11 tháng…" có 4 mũi (2 mũi viêm gan B cố định sản phẩm + 2 mũi Rota "Chọn khi bán"), hạ thêm tối đa 3% — dựng bằng API trước khi chạy.
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_TENANT=<uuid công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccine-pack-sale-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const { sweepScreens } = require('./lib-screen-sweep.cjs');

const TENANT = process.env.UI_AUDIT_TENANT;
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'pack-sale-check');
fs.mkdirSync(OUT, { recursive: true });
function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((i) => i ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  return all.find((a) => a.startsWith('192.168.3.')) ?? all.find((a) => a.startsWith('192.168.')) ?? all[0];
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const RAW = /TypeError|Cannot read|prisma|ECONN|SERVICE_UNAVAILABLE|INTERNAL|VACCINE_PACK_|undefined|NaN/;
const vnd = (n) => `${n.toLocaleString('vi-VN').replace(/,/g, '.')} đ`;
const stamp = Date.now().toString().slice(-5);
const BUYER = `KIEM Bé bán gói ${stamp}`;
let failed = 0;
let total = 0;
function check(label, ok, extra = '') {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${extra ? '  → ' + extra : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ').trim();

async function pick(page, locator, text) {
  await locator.click();
  const opt = page.getByRole('option', { name: text }).first();
  await opt.waitFor({ timeout: 8000 });
  await opt.click();
}

(async () => {
  if (!TENANT) throw new Error('Đặt UI_AUDIT_TENANT=<uuid công ty thử>');
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => {
    window.__printCalls = 0;
    window.print = () => {
      window.__printCalls += 1;
    };
  });
  const page = await ctx.newPage();
  const jsErrors = [];
  page.on('pageerror', (e) => jsErrors.push(e.message));
  await page.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  const main = () => page.locator('main');
  const table = () => page.getByRole('table', { name: 'Các mũi trong gói đang tư vấn' });
  const bodyRows = () => table().locator('tbody tr');
  const printText = async () => flat(await page.evaluate(() => document.body.textContent || ''));
  async function waitPrint() {
    await page.waitForFunction(() => window.__printCalls > 0, null, { timeout: 10000 });
  }
  async function resetPrint() {
    await page.evaluate(() => {
      window.__printCalls = 0;
    });
  }

  let packId = null;
  let packNo = null;
  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', 'dev.admin');
    await page.fill('#password', 'Dev@12345');
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await page.waitForLoadState('networkidle');
    check('ngữ cảnh KHÔNG bảo mật (HTTP qua IP LAN)', (await page.evaluate(() => window.isSecureContext)) === false, WEB);

    // ── Menu ──
    const nav = page.locator('nav').first();
    const group = nav.getByRole('button', { name: /Tiêm chủng/ }).first();
    await group.waitFor({ timeout: 15000 }).catch(() => {});
    check('menu có nhóm "Tiêm chủng"', (await group.count()) > 0);
    if ((await nav.getByRole('link', { name: 'Bán gói tiêm' }).count()) === 0) await group.click();
    await nav.getByRole('link', { name: 'Bán gói tiêm' }).click();
    await page.waitForURL(/\/vaccination\/packs/, { timeout: 10000 });
    await page.waitForLoadState('networkidle');
    check('bấm "Bán gói tiêm" → /vaccination/packs', true);
    const navText = flat(await nav.innerText());
    check('nhóm Tiêm chủng đủ mục', ['Hàng đợi tiêm', 'Theo dõi sau tiêm', 'Kế hoạch vắc-xin'].every((m) => navText.includes(m)), navText);
    await page.getByRole('tab', { name: /Gói chờ thanh toán \(\d+\)/ }).waitFor({ timeout: 10000 }).catch(() => {});
    const tabsText = flat(await page.getByRole('tablist').first().innerText());
    check('3 tab: Tư vấn gói mới · Gói chờ thanh toán (n) · Gói đã bán hôm nay (n)', /Tư vấn gói mới/.test(tabsText) && /Gói chờ thanh toán \(\d+\)/.test(tabsText) && /Gói đã bán hôm nay \(\d+\)/.test(tabsText), tabsText);
    const pendingBefore = Number(/Gói chờ thanh toán \((\d+)\)/.exec(tabsText)?.[1] ?? -1);

    // Cảnh báo thiếu hàng (#345): ép tồn = 0 cho mọi sản phẩm đang chọn → dải báo + bảng; vẫn chốt được ở bước sau.
    const STOCK = /\/api\/v1\/vaccine-plan\/availability/;
    let stockAsked = 0;
    await page.route(STOCK, async (r) => {
      stockAsked++;
      const res = await r.fetch();
      const body = await res.json();
      body.data.items = body.data.items.map((i) => ({ ...i, stock: 0, sellable: 0, freeLots: [] }));
      await r.fulfill({ response: res, json: body });
    });

    // ── Tư vấn: khách mới ──
    await page.getByRole('button', { name: 'Khách mới (tạo hồ sơ)' }).click();
    await page.fill('#sale-new-name', BUYER);
    await page.fill('#sale-new-dob', '01/08/2026');
    await pick(page, page.locator('#sale-new-gender'), 'Nam');
    await page.fill('#sale-new-guardian', `KIEM Bố ${stamp}`);
    await page.fill('#sale-new-phone', `09${stamp}123`);
    const templateCombo = page.locator('#sale-template');
    await templateCombo.click();
    const tplOption = page.getByRole('option', { name: /KIEM Gói 0 – 11 tháng/ }).first();
    await tplOption.waitFor({ timeout: 8000 });
    check('gói mẫu hợp tuổi có nhãn "đúng độ tuổi"', (await tplOption.innerText()).includes('đúng độ tuổi'), await tplOption.innerText());
    await tplOption.click();
    await bodyRows().first().waitFor();
    check('chọn gói mẫu → bảng có 4 mũi', (await bodyRows().count()) === 4, String(await bodyRows().count()));
    const t0 = flat(await table().innerText());
    check('dòng "Chọn khi bán" hiện giá "từ 250.000 đ"', t0.includes('từ 250.000 đ'));
    check('lịch dự kiến có ngày (dd/mm/yyyy)', /\d{2}\/\d{2}\/\d{4}/.test(t0));
    const box0 = flat(await main().innerText());
    check('hộp tổng: tạm tính vì còn 2 mũi chưa chọn sản phẩm', box0.includes('Còn 2 mũi chưa chọn sản phẩm'));
    check('hộp tổng có "Hạ thêm (tối đa 3%)"', box0.includes('Hạ thêm (tối đa 3%)'));

    // Lưu nháp (Enter trong ô = lưu nháp, không chốt)
    const [draftRes] = await Promise.all([
      page.waitForResponse((r) => /\/api\/v1\/vaccine-packs$/.test(r.url()) && r.request().method() === 'POST', { timeout: 15000 }),
      page.press('#sale-new-guardian', 'Enter'),
    ]);
    const draft = (await draftRes.json()).data;
    check('Enter = Lưu nháp → máy chủ 200, trạng thái Nháp, chưa có hồ sơ', draftRes.status() === 200 && draft.status === 'DRAFT' && draft.buyer.patientId === null, `${draftRes.status()} ${draft?.status}`);
    packId = draft.id;
    packNo = draft.packNo;
    await page.getByText(`Đã lưu nháp ${packNo}.`).waitFor({ timeout: 8000 });
    check('thông báo "Đã lưu nháp …" + dải "Đang mở nháp"', (await page.getByText(`Đang mở nháp`).count()) > 0);
    check('nháp: giá máy chủ = 2 mũi × 250.000 − 5% = 475.000', draft.totalAmount === 475000, String(draft.totalAmount));

    // Chốt khi còn mũi chưa chọn sản phẩm → báo đúng dòng, không gửi
    let sentConfirm = false;
    const onReq = (req) => {
      if (/\/api\/v1\/vaccine-packs/.test(req.url()) && ['POST', 'PUT'].includes(req.method())) sentConfirm = true;
    };
    page.on('request', onReq);
    await page.getByRole('button', { name: 'Chốt gói & chuyển Thu ngân' }).click();
    await page.waitForTimeout(400);
    page.off('request', onReq);
    check('chốt thiếu sản phẩm → báo "Chọn sản phẩm trước khi chốt gói." và KHÔNG gửi máy chủ', !sentConfirm && (await table().getByText('Chọn sản phẩm trước khi chốt gói.').count()) === 2);

    // Chọn sản phẩm cho 2 dòng Rota
    for (const i of [2, 3]) await pick(page, bodyRows().nth(i).getByRole('combobox'), /KIEM Engerix 53204/);
    // Bỏ mũi viêm gan B 2 → gạch ngang + vàng, rồi chọn lại
    await bodyRows().nth(1).getByRole('checkbox').uncheck();
    const row1 = bodyRows().nth(1);
    check('bỏ chọn mũi mẫu → dòng "Bỏ khỏi gói riêng" nền vàng', flat(await row1.innerText()).includes('Bỏ khỏi gói riêng') && /bg-yellow-50/.test((await row1.getAttribute('class')) ?? ''));
    check('nút "Về đúng gói mẫu" bật khi gói khác mẫu', await page.getByRole('button', { name: 'Về đúng gói mẫu' }).isEnabled());
    await row1.getByRole('checkbox').check();
    // Đổi sản phẩm cố định ở mũi viêm gan B 1 → "(đổi từ mẫu)"
    await pick(page, bodyRows().nth(0).getByRole('combobox'), /KIEM Engerix 31353/);
    check('đổi sản phẩm cố định của mẫu → "(đổi từ mẫu)" + nền vàng', flat(await bodyRows().nth(0).innerText()).includes('(đổi từ mẫu)') && /bg-yellow-50/.test((await bodyRows().nth(0).getAttribute('class')) ?? ''));
    const stockTable = page.getByRole('table', { name: 'Tồn vắc-xin cho gói đang bán' });
    await stockTable.waitFor({ timeout: 10000 }).catch(() => {});
    const stockText = flat(await main().innerText());
    check('hết hàng → "Có thể thiếu n vắc-xin trong … ngày tới" + bảng "Sẽ thiếu"', (await stockTable.count()) === 1 && /Có thể thiếu \d+ vắc-xin trong \d+ ngày tới\. Vẫn bán được gói/.test(stockText) && flat(await stockTable.innerText()).includes('Sẽ thiếu'), `gọi ${stockAsked} lần`);
    await stockTable.scrollIntoViewIfNeeded().catch(() => {});
    await page.screenshot({ path: path.join(OUT, 'canh-bao-ton.png') });
    const salePr = await sweepScreens(page, { shotDir: OUT, name: 'canh-bao-ton' });
    check('10 cỡ màn hình · Bán gói tiêm có cảnh báo thiếu hàng', salePr.length === 0, salePr.slice(0, 12).join(' | '));
    check('còn cảnh báo vẫn bấm được "Chốt gói & chuyển Thu ngân"', await page.getByRole('button', { name: 'Chốt gói & chuyển Thu ngân' }).isEnabled());
    // Hạ thêm quá mức
    await page.fill('#sale-extra', '4');
    await page.getByRole('button', { name: 'Chốt gói & chuyển Thu ngân' }).click();
    await page.waitForTimeout(300);
    check('hạ thêm 4% (> tối đa 3%) → báo "Hạ thêm từ 0 đến 3%."', (await page.getByText('Hạ thêm từ 0 đến 3%.').count()) > 0);
    await page.fill('#sale-extra', '3');
    const box1 = flat(await main().innerText());
    // 4 × 250.000 = 1.000.000; khác mẫu → tổng − 5% = 950.000; hạ thêm 3% = 28.500 → 921.500
    check('giá xem trước: 1.000.000 − 5% − 3% = 921.500 đ', box1.includes(vnd(1000000)) && box1.includes(`− ${vnd(50000)}`) && box1.includes(`− ${vnd(28500)}`) && box1.includes(vnd(921500)), box1.slice(box1.indexOf('Tổng đơn giá'), box1.indexOf('Tổng đơn giá') + 160));

    // In danh sách đã chốt (L)
    await resetPrint();
    await page.getByRole('button', { name: 'In danh sách đã chốt' }).click();
    await waitPrint();
    const p1 = await printText();
    check('In (L): tiêu đề + người mua + "Chưa có (tạo khi chốt gói)" + số phiếu nháp + giá 921.500', p1.includes('DANH SÁCH GÓI TIÊM CHỦNG ĐÃ CHỐT') && p1.includes(BUYER) && p1.includes('Chưa có (tạo khi chốt gói)') && p1.includes(packNo) && p1.includes(vnd(921500)));
    check('In (L): nước sản xuất hiện TÊN (không phải mã QG…) + điều khoản hạn 12 tháng + ô ký', !/QG\d{5}/.test(p1) && p1.includes('hạn dùng 12 tháng') && p1.includes('Người mua gói'));

    // Chốt gói & chuyển Thu ngân
    const [confirmRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/v1/vaccine-packs/${packId}`) && r.request().method() === 'PUT', { timeout: 15000 }),
      page.getByRole('button', { name: 'Chốt gói & chuyển Thu ngân' }).click(),
    ]);
    const confirmed = (await confirmRes.json()).data;
    check('chốt → 200, Chờ thu, đã tạo hồ sơ + hoá đơn, giá 921.500', confirmRes.status() === 200 && confirmed.status === 'PENDING_PAYMENT' && !!confirmed.buyer.patientId && !!confirmed.invoiceId && confirmed.totalAmount === 921500, `${confirmRes.status()} ${confirmed?.status} ${confirmed?.totalAmount}`);
    await page.getByText(`Đã chốt gói ${packNo}`).waitFor({ timeout: 8000 });
    check('thông báo "Đã chốt gói … Mời người mua sang Thu ngân" và form trống lại', (await bodyRows().count()) === 1 && (await page.locator('#sale-template').inputValue()) === '');

    // ── Tab chờ thanh toán ──
    await page.getByRole('tab', { name: /Gói chờ thanh toán/ }).click();
    const pendingTable = page.getByRole('table', { name: 'Gói chờ thanh toán' });
    await pendingTable.getByText(packNo).waitFor({ timeout: 10000 });
    const pendingCount = Number(/Gói chờ thanh toán \((\d+)\)/.exec(flat(await page.getByRole('tablist').first().innerText()))?.[1] ?? -1);
    check(`số trên tab tăng 1 (${pendingBefore} → ${pendingCount})`, pendingCount === pendingBefore + 1);
    const rowText = flat(await pendingTable.locator('tr', { hasText: packNo }).innerText());
    check('dòng gói: tên người mua + mã BN, "Riêng · 4 mũi", Chờ thu, Tự huỷ, giá', rowText.includes(BUYER) && rowText.includes(confirmed.buyer.patientCode) && rowText.includes('Riêng · 4 mũi') && rowText.includes('Chờ thu') && rowText.includes('Tự huỷ') && rowText.includes(vnd(921500)), rowText);
    // Tìm
    await page.fill('#pack-list-q', 'khong-co-gi-khop-xyz');
    await page.getByText('Không có gói khớp từ khoá.').waitFor({ timeout: 8000 });
    await page.fill('#pack-list-q', BUYER);
    await pendingTable.getByText(packNo).waitFor({ timeout: 8000 });
    check('ô Tìm theo tên người mua lọc đúng', (await pendingTable.locator('tbody tr').count()) === 1);
    // In từ danh sách
    await resetPrint();
    await pendingTable.getByRole('button', { name: `In danh sách gói ${packNo}` }).click();
    await waitPrint();
    const p2 = await printText();
    check('In từ danh sách: số phiếu + mã BN + giá máy chủ', p2.includes(packNo) && p2.includes(confirmed.buyer.patientCode) && p2.includes(vnd(921500)));

    // Mở → sửa hạ thêm → Lưu thay đổi
    await pendingTable.getByRole('button', { name: `Mở gói ${packNo}` }).click();
    await page.getByText('Đang sửa gói').waitFor({ timeout: 8000 });
    check('Mở gói chờ thu → dải "Đang sửa gói … chờ thu", khoá người mua + gói mẫu', (await page.getByRole('button', { name: 'Khách mới (tạo hồ sơ)' }).count()) === 0 && (await page.locator('#sale-template').isDisabled()));
    check('gói chờ thu không có nút Lưu nháp', (await page.getByRole('button', { name: 'Lưu nháp' }).count()) === 0);
    await page.fill('#sale-extra', '0');
    const [editRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/v1/vaccine-packs/${packId}`) && r.request().method() === 'PUT', { timeout: 15000 }),
      page.getByRole('button', { name: 'Lưu thay đổi' }).click(),
    ]);
    const edited = (await editRes.json()).data;
    check('Lưu thay đổi → 200, vẫn Chờ thu, giá 950.000', editRes.status() === 200 && edited.status === 'PENDING_PAYMENT' && edited.totalAmount === 950000, `${editRes.status()} ${edited?.totalAmount}`);
    await page.getByText(`Hoá đơn chờ thu ở Thu ngân đã cập nhật: ${vnd(950000)}`).waitFor({ timeout: 8000 });
    check('thông báo hoá đơn chờ thu cập nhật 950.000 đ', true);

    // ── Thu tiền ở Thu ngân (luồng thật) ──
    await page.goto(`${WEB}/billing/pack/${edited.invoiceId}`);
    await page.getByText('Cần thu').first().waitFor({ timeout: 15000 });
    await page.waitForLoadState('networkidle');
    const billText = flat(await main().innerText());
    check('hoá đơn gói ở Thu ngân cần thu 950.000 (đã cập nhật theo lần sửa)', billText.includes('950.000') && !billText.includes('921.500'), billText.slice(billText.indexOf('Cần thu') - 80, billText.indexOf('Cần thu') + 80));
    await page.getByRole('button', { name: 'Tiền mặt', exact: true }).click();
    await page.getByRole('button', { name: 'Vừa đủ' }).click();
    const payRes = page.waitForResponse((r) => r.url().includes(`/pack-invoices/${edited.invoiceId}/pay`) && r.request().method() === 'POST', { timeout: 25000 }).catch(() => null);
    await page.getByRole('button', { name: /Thu tiền & In phiếu/ }).click();
    if (await page.getByText('Mở ca làm việc').waitFor({ timeout: 4000 }).then(() => true, () => false)) {
      if (await page.locator('#open-reason').count()) await page.fill('#open-reason', 'KIEM mở ca kiểm bán gói');
      await page.getByRole('button', { name: 'Xác nhận mở ca' }).click();
    }
    check('thu tiền gói → 200', (await payRes)?.status() === 200);

    // ── Tab đã bán hôm nay ──
    await page.goto(WEB + '/vaccination/packs');
    await page.getByRole('tab', { name: /Gói đã bán hôm nay/ }).click();
    const soldTable = page.getByRole('table', { name: 'Gói đã bán hôm nay' });
    await soldTable.getByText(packNo).waitFor({ timeout: 10000 });
    const soldRow = flat(await soldTable.locator('tr', { hasText: packNo }).innerText());
    check('tab đã bán: dòng gói có giờ thu + số hoá đơn + "hạn dd/mm/yyyy"', /\d{2}:\d{2}/.test(soldRow) && soldRow.includes(edited.invoiceNo) && /hạn \d{2}\/\d{2}\/\d{4}/.test(soldRow), soldRow);
    const foot = flat(await soldTable.locator('tfoot').innerText().catch(() => ''));
    check('tab đã bán: dòng tổng "N gói" + tổng tiền', /\d+ gói/.test(foot), foot);
    check('số hoá đơn bấm được (mở Thu ngân)', (await soldTable.getByRole('link', { name: edited.invoiceNo }).count()) === 1);

    // ── Nháp thứ hai cho bệnh nhân có sẵn rồi Huỷ ──
    await page.getByRole('tab', { name: 'Tư vấn gói mới' }).click();
    await page.getByRole('searchbox').first().fill(BUYER);
    const hit = page.getByRole('button', { name: new RegExp(BUYER) }).first();
    await hit.waitFor({ timeout: 10000 });
    await hit.click();
    await page.getByText(/chưa có gói nào còn mũi|đang có \d+ gói còn mũi/).waitFor({ timeout: 8000 });
    const hint = flat(await main().innerText());
    check('chọn bệnh nhân → dòng gợi ý "tuổi · giới · … gói còn mũi"', /Nam · .*đang có 1 gói còn mũi/.test(hint), hint.slice(hint.indexOf(BUYER), hint.indexOf(BUYER) + 140));
    await pick(page, page.locator('#sale-template'), /KIEM Gói 0 – 11 tháng/);
    await bodyRows().first().waitFor();
    check('mũi đã có trong gói khác → cảnh báo "Đã có trong gói … còn N mũi"', (await table().getByText(/Đã có trong gói .* còn \d+ mũi/).count()) >= 1);
    const [d2Res] = await Promise.all([
      page.waitForResponse((r) => /\/api\/v1\/vaccine-packs$/.test(r.url()) && r.request().method() === 'POST', { timeout: 15000 }),
      page.getByRole('button', { name: 'Lưu nháp' }).click(),
    ]);
    const d2 = (await d2Res.json()).data;
    check('lưu nháp cho bệnh nhân có sẵn → 200', d2Res.status() === 200 && d2.status === 'DRAFT');
    // Lỗi lưu (chặn bằng regex, không ghi thật): giữ nguyên dữ liệu, thông báo tiếng Việt
    await page.route(/\/api\/v1\/vaccine-packs\/[0-9a-f-]{36}$/, (r) => (r.request().method() === 'PUT' ? r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'ECONNREFUSED prisma.vaccinePack.update' } }) }) : r.continue()), { times: 1 });
    await page.getByRole('button', { name: 'Lưu nháp' }).click();
    await page.waitForTimeout(800);
    const errText = flat(await main().innerText());
    const errDialog = page.getByRole('dialog');
    const errDialogText = (await errDialog.count()) ? flat(await errDialog.innerText()) : '';
    check('lưu gặp lỗi 503 → hộp thông báo tiếng Việt "Dữ liệu đã nhập còn nguyên", không lộ chữ kỹ thuật, bảng còn nguyên', !RAW.test(errText + errDialogText) && errDialogText.includes('Dữ liệu đã nhập') && (await bodyRows().count()) === 4, errDialogText.slice(0, 120));
    if (await errDialog.count()) await errDialog.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    await page.unroute(/\/api\/v1\/vaccine-packs\/[0-9a-f-]{36}$/);
    // Huỷ ở tab chờ thanh toán
    await page.getByRole('tab', { name: /Gói chờ thanh toán/ }).click();
    await pendingTable.getByText(d2.packNo).waitFor({ timeout: 10000 });
    await pendingTable.getByRole('button', { name: `Huỷ gói ${d2.packNo}` }).click();
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    check('huỷ chưa nhập lý do → nút "Xác nhận huỷ" khoá (bắt buộc lý do)', await dialog.getByRole('button', { name: 'Xác nhận huỷ' }).isDisabled());
    await dialog.locator('textarea, input[type="text"]').first().fill('KIEM khách đổi ý');
    const [cancelRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes(`/api/v1/vaccine-packs/${d2.id}/cancel`), { timeout: 15000 }),
      dialog.getByRole('button', { name: 'Xác nhận huỷ' }).click(),
    ]);
    check('huỷ nháp có lý do → 200, dòng biến khỏi danh sách', cancelRes.status() === 200 && (await pendingTable.getByText(d2.packNo).waitFor({ state: 'detached', timeout: 8000 }).then(() => true, () => false)));

    // Lỗi tải danh sách (chặn GET bằng regex)
    await page.route(/\/api\/v1\/vaccine-packs\?tab=sold_today/, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'TypeError: Cannot read prisma' } }) }));
    // Tải lại trang để bỏ dữ liệu đệm (dữ liệu cũ đang có thì giữ, không thay bằng khung lỗi)
    await page.reload();
    await page.getByRole('tab', { name: /Gói đã bán hôm nay/ }).click();
    await page.getByRole('button', { name: /Thử lại/ }).first().waitFor({ timeout: 20000 }).catch(() => {});
    const loadErr = flat(await main().innerText());
    check('tải danh sách lỗi 500 → khung báo lỗi tiếng Việt + nút Thử lại, không chữ kỹ thuật', !RAW.test(loadErr) && (await page.getByRole('button', { name: /Thử lại/ }).count()) > 0, loadErr.slice(0, 160));
    await page.unroute(/\/api\/v1\/vaccine-packs\?tab=sold_today/);

    // ── Cỡ màn hình ──
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [2560, 1440],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      for (const tab of ['Tư vấn gói mới', 'Gói chờ thanh toán', 'Gói đã bán hôm nay']) {
        await page.goto(WEB + '/vaccination/packs');
        await page.waitForLoadState('networkidle');
        await page.getByRole('tab', { name: new RegExp(tab) }).click();
        if (tab === 'Tư vấn gói mới') {
          await page.getByRole('searchbox').first().fill(BUYER);
          await page.getByRole('button', { name: new RegExp(BUYER) }).first().click();
          await pick(page, page.locator('#sale-template'), /KIEM Gói 0 – 11 tháng/);
        }
        await page.waitForTimeout(500);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        check(`${w}×${h} · ${tab}: không cuộn ngang trang`, over <= 1, `${over}px`);
        await page.screenshot({ path: path.join(OUT, `${tab.replace(/\s+/g, '-')}-${w}.png`), fullPage: true });
      }
    }
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err && err.message ? err.message : err).slice(0, 400));
    await page.screenshot({ path: path.join(OUT, 'loi.png'), fullPage: true }).catch(() => undefined);
  }

  check('không có lỗi JS trên trang', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | '));
  console.log(`\n${total - failed}/${total} đạt · ảnh ở ${OUT}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
