/* global require, process, console, document, fetch, window, getComputedStyle, __dirname */
// KIỂM "Thuốc đang dùng" (#338) trên Chrome thật qua IP LAN HTTP (`pnpm dev:lan`, API chạy bản build mới): nút huy hiệu ở tab Kê đơn thuốc, hộp "Thuốc đang dùng · {tên}", form thêm thuốc ngoài phòng khám,
// lỗi lưu giữ nguyên dữ liệu đang nhập, "Ngừng dùng" (409 rồi thành công), lời giải thích cảnh báo dị ứng, dòng "đơn này / đơn đã ký / đang dùng ngoài phòng khám" ở cảnh báo tương tác, dòng chú thích cạnh nút Ký đơn,
// công tắc thứ ba ở Cấu hình tương tác, độ đậm chữ, nhiều cỡ màn hình.
// KHÔNG GHI vào CSDL: mọi dữ liệu "thuốc đang dùng" và cảnh báo đều là PHẢN HỒI GIẢ chặn ngay trong trình duyệt (route); yêu cầu ghi nào tới /api/v1 (trừ đăng nhập/làm mới) mà chưa được giả dừng script (exit 2).
// Sau khi chạy hãy đếm lại bảng patient_external_medication — phải bằng 0 như trước.
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty> UI_AUDIT_USER=giamdoc UI_AUDIT_PASS=... UI_AUDIT_ENCOUNTER=<id lượt khám đang khám> node scripts/ui-audit/current-medication-check.cjs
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
const TENANT = process.env.UI_AUDIT_TENANT || '01a262f6-34b8-7c05-bf6b-abd42fa13055';
const USER = process.env.UI_AUDIT_USER || 'giamdoc';
const PASS = process.env.UI_AUDIT_PASS || 'HoaHung@2026';
const ENCOUNTER = process.env.UI_AUDIT_ENCOUNTER || '01a262f7-0ee5-7034-a4ca-39faa028e3df';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'current-medication-check');
fs.mkdirSync(OUT, { recursive: true });
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|\b50[0-4]\b|\b404\b|stack|UnprocessableEntity|NaN/;
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
const json = (status, data) => ({ status, contentType: 'application/json', body: JSON.stringify(status < 400 ? { data, meta: {} } : { error: data }) });

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.route('**/config.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));

  // ── Dữ liệu GIẢ (chỉ trong trình duyệt) ──
  const state = {
    external: [{ id: '11111111-1111-4111-8111-111111111111', displayName: 'Warfarin', untilDate: null, note: 'Liều 3mg tối · nơi khác kê', enteredByName: 'Đd. Lan', enteredAt: '2026-12-05T03:00:00.000Z', version: 1 }],
    fromPrescriptions: [{ drugName: 'Fluconazol 150mg', prescriptionNo: 'ĐT-000187', signedDate: '2026-12-08', remainingDays: 3 }],
  };
  const calls = { create: 0, stop: 0, writesBlocked: [] };
  const mode = { createFails: true, stopConflict: true };
  const injectPrescription = {
    allergy: { kind: 'allergy', label: 'Penicillin', drugNames: ['Amoxicillin 500mg'], key: 'allergy:penicillin', acknowledged: null, explanation: 'Amoxicillin thuộc nhóm dị ứng chéo Penicillin.' },
    interaction: {
      kind: 'interaction', label: 'Erythromycin + Fluconazol', drugNames: ['Erythromycin 500mg', 'Fluconazol 150mg'], key: 'interaction:ery-fluco', acknowledged: null, severity: 'CONTRAINDICATED',
      interaction: { tier: 'BYT', conditional: false, mechanism: null, consequence: null, management: null, parties: [{ name: 'Erythromycin 500mg', note: 'đơn này' }, { name: 'Fluconazol 150mg', note: 'đơn đã ký 08/12/2026, còn 3 ngày' }] },
    },
  };
  await page.route(/\/api\/v1\/.*/, async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();
    if (method === 'GET' && /\/patients\/[^/]+\/current-medications$/.test(url)) return route.fulfill(json(200, { fromPrescriptions: state.fromPrescriptions, external: state.external, canManage: true }));
    if (method === 'GET' && /\/external-medications\/options\?/.test(url)) {
      const q = new URL(url).searchParams.get('q') ?? '';
      return route.fulfill(json(200, { items: /xyz/i.test(q) ? [] : [{ kind: 'ingredient', value: 'HC-1', name: 'Acid acetylsalicylic', detail: 'Aspirin' }, { kind: 'drug', value: '22222222-2222-4222-8222-222222222222', name: 'Aspegic 500mg', detail: 'Acid acetylsalicylic' }] }));
    }
    if (method === 'GET' && /\/encounters\/[^/]+\/consultation$/.test(url)) {
      const res = await route.fetch();
      const body = await res.json();
      // Lượt khám mẫu có thể chưa có chẩn đoán chính (tab Kê đơn khi đó chỉ hiện "Chưa thể kê đơn") — giả một chẩn đoán chính trong phản hồi.
      body.data.diagnoses = [{ id: '55555555-5555-4555-8555-555555555555', icd10Code: 'J00', icd10Name: 'Viêm mũi họng cấp', type: 'PRIMARY', note: null, signedAt: null, signedBy: null, supersedesId: null, amendmentReason: null, version: 1 }];
      body.data.prescription = {
        id: '33333333-3333-4333-8333-333333333333', encounterId: ENCOUNTER, items: [], doctorAdvice: null, warnings: [injectPrescription.allergy, injectPrescription.interaction],
        doseCheck: null, interactionCheck: { blockEnabled: false, unverifiedDrugNames: [] }, prescriptionNo: null, standardMode: false, documents: [], signedAt: null, signedBy: null, printedAt: null, supersedesId: null, amendmentReason: null, version: 1,
      };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    }
    if (method === 'GET') return route.fallback();
    if (/\/auth\/(login|refresh|logout)(\?|$)/.test(url)) return route.fallback();
    if (method === 'POST' && /\/patients\/[^/]+\/external-medications$/.test(url)) {
      calls.create++;
      if (mode.createFails) return route.fulfill(json(422, { code: 'VALIDATION_FAILED', message: 'Ngày kết thúc phải từ hôm nay trở đi.' }));
      const item = { id: '44444444-4444-4444-8444-444444444444', displayName: 'Acid acetylsalicylic', untilDate: '2026-12-31', note: 'Aspirin 81mg', enteredByName: 'Quản lý', enteredAt: new Date().toISOString(), version: 1 };
      state.external.push(item);
      return route.fulfill(json(201, item));
    }
    if (method === 'POST' && /\/external-medications\/[^/]+\/stop$/.test(url)) {
      calls.stop++;
      if (mode.stopConflict) return route.fulfill(json(409, { code: 'CONCURRENT_MODIFICATION', message: 'Đã ngừng trước đó.' }));
      state.external = state.external.filter((m) => !url.includes(m.id));
      return route.fulfill(json(200, { id: 'x' }));
    }
    calls.writesBlocked.push(`${method} ${url}`);
    console.log('NGUY HIỂM: yêu cầu ghi lạ bị dừng:', method, url);
    await browser.close();
    process.exit(2);
  });
  page.on('requestfinished', (r) => {
    if (r.method() !== 'GET' && !/\/auth\//.test(r.url()) && !/external-medications/.test(r.url())) {
      console.log('NGUY HIỂM: yêu cầu ghi lọt qua bộ chặn', r.method(), r.url());
      process.exit(2);
    }
  });

  try {
    await page.goto(WEB + '/login');
    await page.fill('#username', USER);
    await page.fill('#password', PASS);
    await page.locator('button[type=submit]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

    // ═══ Màn khám: tab Kê đơn thuốc ═══
    await page.goto(`${WEB}/encounters/${ENCOUNTER}`);
    await page.getByText('Kê đơn thuốc', { exact: false }).first().click();
    const badge = page.getByRole('button', { name: /Thuốc đang dùng, \d+ thuốc/ });
    await badge.waitFor({ timeout: 20000 });
    check('nút huy hiệu "Thuốc đang dùng" hiện, đếm 2 thuốc', (await badge.getAttribute('aria-label')) === 'Thuốc đang dùng, 2 thuốc' && (await badge.getAttribute('title')) === 'Thuốc đang dùng · 2');
    check('huy hiệu xanh hiện số 2', (await badge.innerText()).trim() === '2');
    const panelText = await page.locator('body').innerText();
    check('lời giải thích cảnh báo dị ứng chéo', panelText.includes('Amoxicillin thuộc nhóm dị ứng chéo Penicillin.'));
    check('cảnh báo tương tác ghi rõ nguồn từng thuốc', panelText.includes('Erythromycin 500mg (đơn này), Fluconazol 150mg (đơn đã ký 08/12/2026, còn 3 ngày)'));
    check('chú thích cạnh nút Ký đơn', panelText.includes('Cảnh báo chỉ nhắc, không chặn ký.') && panelText.includes('Chặn ký'));
    await page.screenshot({ path: path.join(OUT, 'panel.png') });

    // ═══ Hộp "Thuốc đang dùng" ═══
    await badge.click();
    const dialog = page.getByRole('dialog', { name: /Thuốc đang dùng ·/ });
    await dialog.waitFor({ timeout: 10000 });
    const dtext = await dialog.innerText();
    check('hộp có tiêu đề + câu mô tả', /Thuốc đang dùng · \S/.test(dtext) && dtext.includes('Dùng để kiểm tương tác khi kê đơn.'));
    check('nhóm "Từ đơn của phòng khám" hiện đơn, ngày ký, số ngày còn', dtext.includes('Fluconazol 150mg') && dtext.includes('Đơn ĐT-000187 · ký 08/12/2026 · còn 3 ngày'));
    check('nhóm "Ngoài phòng khám" hiện dòng nhập tay kèm người nhập', dtext.includes('Warfarin') && dtext.includes('Dùng lâu dài') && dtext.includes('Đd. Lan nhập') && dtext.includes('nơi khác kê'));
    check('không lộ mã/thông điệp thô', !FORBIDDEN.test(dtext), dtext.match(FORBIDDEN)?.[0]);
    const weights = await dialog.evaluate((el) => [...el.querySelectorAll('*')].map((n) => Number(getComputedStyle(n).fontWeight)).filter((w) => w > 600).length);
    check('không có chữ đậm quá semibold', weights === 0, String(weights));
    await page.screenshot({ path: path.join(OUT, 'dialog.png') });

    // Thêm thuốc: kiểm tra bắt buộc chọn thuốc
    await dialog.getByRole('button', { name: 'Thêm', exact: true }).click();
    const form = dialog.getByRole('form', { name: /Thêm thuốc đang dùng ngoài phòng khám/ });
    await form.waitFor();
    await form.getByRole('button', { name: 'Lưu' }).click();
    check('chưa chọn thuốc mà Lưu → báo cụ thể, chưa gọi máy chủ', (await form.innerText()).includes('Chọn một thuốc hoặc hoạt chất trong danh sách gợi ý.') && calls.create === 0);
    await form.locator('#external-medication-search').fill('xyz');
    await page.waitForTimeout(700);
    check('tìm không có kết quả → báo "Không có thuốc hoặc hoạt chất nào khớp."', (await form.innerText()).includes('Không có thuốc hoặc hoạt chất nào khớp.'));
    await form.locator('#external-medication-search').fill('aspirin');
    await form.getByRole('option').first().waitFor({ timeout: 5000 });
    check('gợi ý hiện cả hoạt chất lẫn thuốc', (await form.getByRole('option').count()) === 2);
    await form.getByRole('option').first().click();
    check('chọn xong hiện dòng đã chọn + nút "Đổi"', (await form.innerText()).includes('Acid acetylsalicylic') && (await form.getByRole('button', { name: 'Đổi' }).count()) === 1);
    // "Đến hết ngày…" bắt buộc nhập ngày
    await form.locator('#external-medication-duration').click();
    await page.getByRole('option', { name: 'Đến hết ngày…' }).click();
    await form.getByRole('button', { name: 'Lưu' }).click();
    check('chọn "Đến hết ngày" mà chưa nhập ngày → báo cụ thể', (await form.innerText()).includes('Nhập ngày kết thúc'));
    await form.locator('#external-medication-until').fill('31/12/2026');
    await form.locator('#external-medication-note').fill('Aspirin 81mg');
    // Lỗi lưu: giữ nguyên dữ liệu, báo câu cụ thể
    await form.locator('#external-medication-note').press('Enter');
    await form.getByText('Ngày kết thúc phải từ hôm nay trở đi.').waitFor({ timeout: 5000 });
    check('lỗi lưu: hiện thông báo tiếng Việt cụ thể', !FORBIDDEN.test(await form.innerText()));
    check('lỗi lưu: giữ nguyên thuốc đã chọn, ngày, ghi chú', (await form.innerText()).includes('Acid acetylsalicylic') && (await form.locator('#external-medication-until').inputValue()) === '31/12/2026' && (await form.locator('#external-medication-note').inputValue()) === 'Aspirin 81mg');
    // Lưu thành công (Enter để lưu)
    mode.createFails = false;
    await form.locator('#external-medication-note').press('Enter');
    await form.waitFor({ state: 'detached', timeout: 5000 });
    const afterAdd = await dialog.innerText();
    check('lưu xong: form đóng, dòng mới hiện ở nhóm ngoài phòng khám', afterAdd.includes('Acid acetylsalicylic') && afterAdd.includes('Đến hết 31/12/2026') && calls.create === 2);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, 'dialog-co-thuoc-ngoai.png') });
    check('huy hiệu cập nhật lên 3', (await badge.innerText()).trim() === '3');

    // Ngừng dùng: 409 rồi thành công
    await dialog.getByRole('button', { name: 'Ngừng dùng Warfarin' }).click();
    await dialog.getByText(/người khác vừa cập nhật|Dữ liệu này vừa được/).waitFor({ timeout: 5000 }).catch(() => {});
    check('Ngừng dùng bị 409 → báo cụ thể, dòng vẫn còn', !FORBIDDEN.test(await dialog.innerText()) && (await dialog.innerText()).includes('Warfarin') && calls.stop === 1);
    mode.stopConflict = false;
    await dialog.getByRole('button', { name: 'Ngừng dùng Warfarin' }).click();
    await page.waitForTimeout(600);
    check('Ngừng dùng thành công → dòng biến mất', !(await dialog.innerText()).includes('Warfarin') && calls.stop === 2);

    // Esc đóng; nhiều cỡ màn hình
    for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1300], [1024, 700]]) {
      await page.setViewportSize({ width: w, height: h });
      const box = await dialog.locator('> div').first().boundingBox();
      check(`hộp nằm gọn trong màn hình ${w}×${h}`, box && box.x >= 0 && box.y >= 0 && box.x + box.width <= w && box.y + box.height <= h, JSON.stringify(box));
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.keyboard.press('Escape');
    check('Esc đóng hộp', (await page.getByRole('dialog', { name: /Thuốc đang dùng ·/ }).count()) === 0);

    // Mất mạng khi tải danh sách → ErrorBanner có "Thử lại"
    await page.route(/\/patients\/[^/]+\/current-medications$/, (r) => r.abort('connectionrefused'));
    await badge.click().catch(() => {});
    await page.getByRole('button', { name: /Thuốc đang dùng/ }).first().click().catch(() => {});
    const errDialog = page.getByRole('dialog', { name: /Thuốc đang dùng ·/ });
    await errDialog.getByText('Không tải được danh sách thuốc đang dùng.').waitFor({ timeout: 8000 }).catch(() => {});
    const errText = await errDialog.innerText().catch(() => '');
    check('mất mạng khi tải → thông báo tiếng Việt + nút Thử lại, không lộ mã', errText.includes('Không tải được danh sách thuốc đang dùng.') && errText.includes('Thử lại') && !FORBIDDEN.test(errText));
    await page.screenshot({ path: path.join(OUT, 'dialog-error.png') });
    await page.unroute(/\/patients\/[^/]+\/current-medications$/);

    // ═══ Cấu hình: công tắc thứ ba ═══
    await page.goto(WEB + '/admin/catalog-clinical');
    await page.getByRole('button', { name: 'Tương tác thuốc' }).first().click().catch(async () => page.getByText('Tương tác thuốc', { exact: true }).first().click());
    const card = page.getByRole('region', { name: 'Cấu hình kiểm tra tương tác' });
    await card.waitFor({ timeout: 15000 });
    const ctext = await card.innerText();
    check('cấu hình có công tắc "Kiểm cả thuốc bệnh nhân đang dùng" + mô tả', ctext.includes('Kiểm cả thuốc bệnh nhân đang dùng') && ctext.includes('Gồm thuốc trong các đơn đã ký còn trong số ngày dùng.'));
    check('đủ 3 công tắc', (await card.getByRole('checkbox').count()) === 3);
    await page.screenshot({ path: path.join(OUT, 'config.png') });

    check('không có yêu cầu ghi lạ', calls.writesBlocked.length === 0);
  } catch (err) {
    failed++;
    console.log('LỖI NGOẠI LỆ', err.message.split('\n')[0]);
    await page.screenshot({ path: path.join(OUT, 'exception.png') }).catch(() => {});
  } finally {
    await browser.close();
  }
  console.log(failed === 0 ? 'KẾT QUẢ: ĐẠT HẾT' : `KẾT QUẢ: ${failed} MỤC LỖI`);
  console.log('Ảnh chụp:', OUT);
  process.exit(failed === 0 ? 0 : 1);
})();
