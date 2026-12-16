/* global require, process, console, window, document, fetch */
// KIỂM CA THẬT tab "Tiêm chủng › Gói tiêm đã mua" ở hồ sơ bệnh nhân (#341 lát 3b mục 5b, mockup I) trên Chrome qua IP LAN HTTP, CÔNG TY THỬ (bản ghi KIEM*).
// Dựng bằng API thật (bán → chốt → thu ở Thu ngân): gói ĐÃ THU, gói CHỜ THU, gói NHÁP (không được hiện), gói THU RỒI HOÀN (vào "Gói đã kết thúc").
// Rồi: thẻ gói + bảng mũi + tình trạng → In (bản L gói đã thu) → Đổi ngày (quá sớm bị chặn, lỗi 503 giữ dữ liệu, lưu thật, mũi sau lùi) → Sửa gói / Bán gói tiêm mở đúng màn
// → lỗi tải → vai trò (điều dưỡng xem, không đổi; kỹ thuật viên xét nghiệm không thấy tab) → 4 cỡ màn hình.
// Cần gói mẫu "KIEM Gói 0 – 11 tháng…" (dữ liệu kiểm của lát 5a) và tài khoản rl.* (mật khẩu 12345678).
// Chạy: PLAYWRIGHT_CORE=<...>/playwright-core UI_AUDIT_TENANT=<uuid công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/vaccine-pack-patient-check.cjs
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const TENANT = process.env.UI_AUDIT_TENANT;
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'pack-patient-check');
fs.mkdirSync(OUT, { recursive: true });
function lanIPv4() {
  const all = Object.values(os.networkInterfaces()).flatMap((i) => i ?? []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => i.address);
  return all.find((a) => a.startsWith('192.168.3.')) ?? all.find((a) => a.startsWith('192.168.')) ?? all[0];
}
const WEB = process.env.UI_AUDIT_WEB || `http://${lanIPv4()}:5174`;
const RAW = /TypeError|Cannot read|prisma|ECONN|SERVICE_UNAVAILABLE|INTERNAL|VACCINE_PACK_|undefined|NaN/;
const stamp = Date.now().toString().slice(-5);
const BUYER = `KIEM Bé hồ sơ gói ${stamp}`;
let failed = 0;
let total = 0;
function check(label, ok, extra = '') {
  total++;
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${label}${extra ? '  → ' + extra : ''}`);
}
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const vnToday = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

async function api(method, p, token, json) {
  const res = await fetch(`${WEB}/api/v1${p}`, {
    method,
    headers: { ...(json ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...(method !== 'GET' ? { 'idempotency-key': crypto.randomUUID() } : {}) },
    body: json ? JSON.stringify(json) : undefined,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${p} → ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  return body.data;
}

async function setup() {
  const token = (await api('POST', '/auth/login', null, { tenantId: TENANT, username: 'dev.admin', password: 'Dev@12345' })).accessToken;
  const catalog = await api('GET', '/vaccine-packs/catalog', token);
  const template = catalog.items.find((t) => /KIEM Gói 0 – 11 tháng/.test(t.name) && t.isActive);
  if (!template) throw new Error('Thiếu gói mẫu "KIEM Gói 0 – 11 tháng…" (dữ liệu kiểm lát 5a)');
  const vaccineById = new Map(catalog.vaccines.map((v) => [v.id, v]));
  const items = template.items.map((i) => ({
    vaccineId: i.vaccineId,
    doseNo: i.doseNo,
    drugId: i.defaultProduct?.drugId ?? vaccineById.get(i.vaccineId).products.find((p) => p.isActive && p.unitPrice !== null).drugId,
    manualPlannedDate: null,
  }));
  const n = String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  const patient = await api('POST', '/patients', token, { fullName: BUYER, dob: addDays(vnToday(), -70), gender: 'male', phone: `09${n}` });
  const sell = (confirm) => api('POST', '/vaccine-packs', token, { templateId: template.id, buyer: { kind: 'PATIENT', patientId: patient.id }, extraDiscountPercent: 0, items, confirm });
  const pay = async (pack) => {
    const inv = await api('GET', `/billing/pack-invoices/${pack.invoiceId}`, token);
    return api('POST', `/billing/pack-invoices/${pack.invoiceId}/pay`, token, { method: 'CASH', version: inv.version });
  };
  // Thứ tự chốt: hoàn (cũ nhất) → đã thu → chờ thu (mới nhất, lên đầu danh sách).
  const refunded = await sell(true);
  await pay(refunded);
  const inv = await api('GET', `/billing/pack-invoices/${refunded.invoiceId}`, token);
  await api('POST', `/billing/pack-invoices/${refunded.invoiceId}/refund`, token, { reason: 'KIEM hoàn gói kiểm hồ sơ', version: inv.version });
  const paid = await sell(true);
  await pay(paid);
  const pending = await sell(true);
  const draft = await sell(false);
  return { token, patient, template, paid: await api('GET', `/vaccine-packs/${paid.id}`, token), pending, draft };
}

(async () => {
  if (!TENANT) throw new Error('Đặt UI_AUDIT_TENANT=<uuid công ty thử>');
  const data = await setup();
  const { patient, paid, pending } = data;
  console.log(`dựng xong: BN ${patient.patientCode}, gói đã thu ${paid.packNo} (HĐ ${paid.invoiceNo}), chờ thu ${pending.packNo}, nháp ${data.draft.packNo}`);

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
  const PROFILE = `${WEB}/patients/${patient.id}?tab=vaccination`;

  async function login(username, password) {
    await ctx.clearCookies();
    await page.goto(WEB + '/login');
    await page.evaluate(() => window.localStorage.clear());
    await page.goto(WEB + '/login');
    await page.fill('#username', username);
    await page.fill('#password', password);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    await page.waitForLoadState('networkidle');
  }
  async function openTab() {
    await page.goto(PROFILE);
    await page.getByText(/Gói tiêm đã mua/).first().waitFor({ timeout: 15000 });
    await page.waitForLoadState('networkidle');
  }
  const cards = () => main().locator('section[aria-label^="Gói "]');
  const paidCard = () => cards().filter({ hasText: 'Đã thu đủ' }).first();
  const pendingCard = () => cards().filter({ hasText: 'Chờ thu' }).first();

  try {
    await login('dev.admin', 'Dev@12345');
    check('ngữ cảnh KHÔNG bảo mật (HTTP qua IP LAN)', (await page.evaluate(() => window.isSecureContext)) === false, WEB);
    await openTab();
    const tabs = flat(await main().innerText());
    check('hồ sơ có tab "Tiêm chủng" và ?tab=vaccination mở đúng tab', (await main().getByRole('button', { name: 'Tiêm chủng', exact: true }).count()) === 1);
    check('nút "Gói tiêm đã mua (2)" (đã thu + chờ thu, không tính nháp/hoàn) + nút "Bán gói tiêm"', tabs.includes('Gói tiêm đã mua (2)') && (await page.getByRole('button', { name: 'Bán gói tiêm' }).count()) === 1, tabs.slice(tabs.indexOf('Gói tiêm đã mua'), tabs.indexOf('Gói tiêm đã mua') + 40));
    check('chưa có "Sổ mũi tiêm" (làm khi ghi mũi tiêm)', !tabs.includes('Sổ mũi tiêm'));
    check('2 thẻ gói ở trên (nháp không hiện), gói chờ thu (mới chốt) đứng trước', (await cards().count()) === 2 && flat(await cards().first().innerText()).includes('Chờ thu'));

    const pc = flat(await paidCard().innerText());
    check('thẻ đã thu: tên gói, "Tạo từ gói mẫu/Theo gói mẫu · bán dd/mm/yyyy", giá, "Đã thu đủ", "0 / 4 mũi", "Hạn dùng đến"', /(Tạo từ gói mẫu|Theo gói mẫu) · bán \d{2}\/\d{2}\/\d{4}/.test(pc) && pc.includes(`${paid.totalAmount.toLocaleString('vi-VN').replace(/,/g, '.')} đ`) && pc.includes('0 / 4 mũi') && pc.includes(`Hạn dùng đến ${dmy(paid.expiresOn)}`), pc.slice(0, 220));
    check('công ty 1 chi nhánh → không ghi tên chi nhánh', !/chi nhánh /.test(pc));
    check('thẻ đã thu: không có "Sửa gói", có nút In và 4 "Đổi ngày"', (await paidCard().getByRole('button', { name: 'Sửa gói' }).count()) === 0 && (await paidCard().getByRole('button', { name: /^Đổi ngày / }).count()) === 4);
    check('bảng mũi: cột Vắc-xin · Sản phẩm (hãng · nước SX) · Mũi · Lịch · Tình trạng · Thao tác', /Vắc-xin.*Sản phẩm \(hãng · nước SX\).*Mũi.*Lịch.*Tình trạng.*Thao tác/i.test(pc));
    check('mũi 1 hôm nay → "Sắp đến"; không có chữ mã nước QG…', pc.includes('Sắp đến') && !/QG\d{5}/.test(pc));
    const qc = flat(await pendingCard().innerText());
    check('thẻ chờ thu: "chốt dd/mm/yyyy", "Chờ thu", "Tự huỷ dd/mm/yyyy", mũi chỉ "Dự kiến", có "Sửa gói", không có "Đổi ngày"', /chốt \d{2}\/\d{2}\/\d{4}/.test(qc) && /Tự huỷ \d{2}\/\d{2}\/\d{4}/.test(qc) && !/Sắp đến|Quá hẹn/.test(qc) && (await pendingCard().getByRole('button', { name: 'Sửa gói' }).count()) === 1 && (await pendingCard().getByRole('button', { name: /^Đổi ngày / }).count()) === 0);
    const endedBtn = page.getByRole('button', { name: /Gói đã kết thúc \(1\)/ });
    check('mục thu gọn "Gói đã kết thúc (1)" (gói đã hoàn), mặc định đóng', (await endedBtn.count()) === 1 && (await endedBtn.getAttribute('aria-expanded')) === 'false');
    await endedBtn.click();
    check('mở mục kết thúc → thẻ "Đã hoàn tiền", không có Đổi ngày/Sửa gói', (await cards().count()) === 3 && (await cards().filter({ hasText: 'Đã hoàn tiền' }).getByRole('button', { name: /^Đổi ngày |Sửa gói/ }).count()) === 0);

    // ── In (bản L gói đã thu) ──
    await page.evaluate(() => {
      window.__printCalls = 0;
    });
    await paidCard().getByRole('button', { name: 'In', exact: true }).click();
    await page.waitForFunction(() => window.__printCalls > 0, null, { timeout: 10000 });
    const p1 = flat(await page.evaluate(() => document.body.textContent || ''));
    check('In gói đã thu: tiêu đề "DANH SÁCH GÓI TIÊM CHỦNG" (không "ĐÃ CHỐT"), số phiếu, HĐ, ngày thu, hạn dùng, "Giá gói đã thanh toán"', p1.includes('DANH SÁCH GÓI TIÊM CHỦNG') && !p1.includes('GÓI TIÊM CHỦNG ĐÃ CHỐT') && p1.includes(paid.packNo) && p1.includes(`HĐ ${paid.invoiceNo}`) && p1.includes('Ngày thu:') && p1.includes(`Hạn dùng đến: ${dmy(paid.expiresOn)}`) && p1.includes('Giá gói đã thanh toán'));

    // ── Đổi ngày ──
    const byVaccine = new Map();
    for (const i of paid.items) byVaccine.set(i.vaccineId, [...(byVaccine.get(i.vaccineId) ?? []), i]);
    const chain = [...byVaccine.values()].find((list) => list.length >= 2).sort((a, b) => a.doseNo - b.doseNo);
    const [first, second] = chain;
    const label = `Đổi ngày ${first.vaccineName} mũi ${first.doseNo}`;
    await paidCard().getByRole('button', { name: label }).click();
    const dialog = page.getByRole('dialog', { name: 'Đổi ngày tiêm' });
    await dialog.waitFor();
    check('hộp "Đổi ngày tiêm": mũi + ngày đang ghi', flat(await dialog.innerText()).includes(dmy(first.plannedDate)));
    const dateBox = dialog.locator('#reschedule-date');
    await dateBox.fill(dmy(addDays(vnToday(), -1)));
    await dateBox.blur();
    await dialog.getByText(/sớm nhất ngày/).waitFor({ timeout: 8000 }).catch(() => {});
    check('ngày trước hôm nay → báo "sớm nhất ngày …", nút Đổi ngày khoá', (await dialog.getByText(/sớm nhất ngày/).count()) > 0 && (await dialog.getByRole('button', { name: 'Đổi ngày', exact: true }).isDisabled()));
    const target = addDays(second.plannedDate, 5);
    await dateBox.fill(dmy(target));
    await dateBox.blur();
    await dialog.getByText('Mũi sau sẽ lùi để đủ khoảng cách:').waitFor({ timeout: 8000 }).catch(() => {});
    const dlg = flat(await dialog.innerText());
    check('ngày mới làm mũi sau vi phạm khoảng cách → liệt kê "Mũi sau sẽ lùi" với ngày cũ → ngày mới', dlg.includes('Mũi sau sẽ lùi') && dlg.includes(`${second.vaccineName} ${second.doseNo}/`) && dlg.includes(`${dmy(second.plannedDate)} →`), dlg.slice(0, 300));
    check('chưa nhập lý do → nút Đổi ngày khoá', await dialog.getByRole('button', { name: 'Đổi ngày', exact: true }).isDisabled());
    // Xem trước lỗi 500 → khung lỗi tiếng Việt + "Thử lại" trong hộp
    const PREVIEW = /\/api\/v1\/vaccine-packs\/[0-9a-f-]{36}\/items\/[0-9a-f-]{36}\/reschedule-preview/;
    await page.route(PREVIEW, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'TypeError: Cannot read prisma' } }) }), { times: 1 });
    await dateBox.fill(dmy(addDays(target, 1)));
    await dateBox.blur();
    await dialog.getByRole('button', { name: /Thử lại/ }).waitFor({ timeout: 8000 }).catch(() => {});
    const pv = flat(await dialog.innerText());
    check('xem trước lỗi 500 → khung lỗi tiếng Việt + "Thử lại", không chữ kỹ thuật', !RAW.test(pv) && (await dialog.getByRole('button', { name: /Thử lại/ }).count()) === 1, pv.slice(0, 200));
    await dialog.getByRole('button', { name: /Thử lại/ }).click();
    await dialog.getByText('Mũi sau sẽ lùi để đủ khoảng cách:').waitFor({ timeout: 8000 }).catch(() => {});
    check('bấm "Thử lại" → xem trước chạy lại được', (await dialog.getByText('Mũi sau sẽ lùi').count()) > 0);
    await dateBox.fill(dmy(target));
    await dateBox.blur();
    await dialog.getByText('Mũi sau sẽ lùi để đủ khoảng cách:').waitFor({ timeout: 8000 }).catch(() => {});
    await dialog.locator('#reschedule-reason').fill('KIEM bé sốt, hẹn lại');
    // Lỗi lưu 503 (chặn bằng regex, KHÔNG ghi thật) → thông báo tiếng Việt, giữ ngày + lý do
    const RESCHEDULE = /\/api\/v1\/vaccine-packs\/[0-9a-f-]{36}\/items\/[0-9a-f-]{36}\/reschedule$/;
    await page.route(RESCHEDULE, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'ECONNREFUSED prisma.vaccinePackItem' } }) }), { times: 1 });
    await dialog.getByRole('button', { name: 'Đổi ngày', exact: true }).click();
    await page.waitForTimeout(800);
    const failure = page.locator('[role="dialog"][aria-labelledby="system-failure-title"]');
    const errText = flat(await dialog.innerText()) + ' ' + ((await failure.count()) ? flat(await failure.innerText()) : '');
    check('lưu lỗi 503 → thông báo tiếng Việt, không chữ kỹ thuật; hộp Đổi ngày còn mở, giữ ngày + lý do', !RAW.test(errText) && (await dialog.locator('#reschedule-reason').inputValue()) === 'KIEM bé sốt, hẹn lại' && (await dateBox.inputValue()) === dmy(target), errText.slice(-200));
    if (await failure.count()) await failure.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    await page.unroute(RESCHEDULE);
    // Xung đột phiên bản 409 (chặn bằng regex, KHÔNG ghi thật) → câu báo + nút "Tải lại dữ liệu mới" → đóng hộp, tải lại gói, mở lại được
    await page.route(RESCHEDULE, (r) => r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'CONCURRENT_MODIFICATION', message: 'version mismatch' } }) }), { times: 1 });
    await dialog.getByRole('button', { name: 'Đổi ngày', exact: true }).click();
    await dialog.getByRole('button', { name: 'Tải lại dữ liệu mới' }).waitFor({ timeout: 8000 }).catch(() => {});
    const cf = flat(await dialog.innerText());
    check('lưu gặp xung đột 409 → câu báo tiếng Việt + nút "Tải lại dữ liệu mới", giữ lý do', !RAW.test(cf) && !cf.includes('version mismatch') && (await dialog.getByRole('button', { name: 'Tải lại dữ liệu mới' }).count()) === 1 && (await dialog.locator('#reschedule-reason').inputValue()) === 'KIEM bé sốt, hẹn lại', cf.slice(0, 220));
    await page.unroute(RESCHEDULE);
    await dialog.getByRole('button', { name: 'Tải lại dữ liệu mới' }).click();
    await dialog.waitFor({ state: 'detached', timeout: 8000 });
    check('"Tải lại dữ liệu mới" → đóng hộp, thẻ gói vẫn hiện', (await paidCard().count()) === 1);
    await paidCard().getByRole('button', { name: label }).click();
    await dialog.waitFor();
    await dateBox.fill(dmy(target));
    await dateBox.blur();
    await dialog.getByText('Mũi sau sẽ lùi để đủ khoảng cách:').waitFor({ timeout: 8000 }).catch(() => {});
    await dialog.locator('#reschedule-reason').fill('KIEM bé sốt, hẹn lại');
    // Xem trước tải lại khi mở lại hộp (nút tạm khoá) — chờ nút bật rồi mới Enter.
    await page.waitForFunction(() => { const b = [...document.querySelectorAll('[role="dialog"] button')].find((x) => x.textContent.trim() === 'Đổi ngày'); return b && !b.disabled; }, null, { timeout: 8000 });
    const [saveRes] = await Promise.all([
      page.waitForResponse((r) => RESCHEDULE.test(new URL(r.url()).pathname) && r.request().method() === 'POST', { timeout: 15000 }),
      dateBox.press('Enter'),
    ]);
    const saved = (await saveRes.json()).data;
    const savedFirst = saved?.items.find((i) => i.id === first.id);
    const savedSecond = saved?.items.find((i) => i.id === second.id);
    check('Enter = lưu → 200, mũi đổi đúng ngày, mũi sau lùi khỏi ngày cũ', saveRes.status() === 200 && savedFirst?.plannedDate === target && savedSecond?.plannedDate > second.plannedDate, `${saveRes.status()} ${savedFirst?.plannedDate} ${savedSecond?.plannedDate}`);
    await dialog.waitFor({ state: 'detached', timeout: 8000 });
    await page.waitForLoadState('networkidle');
    const pc2 = flat(await paidCard().innerText());
    check('bảng cập nhật ngày mới của 2 mũi', pc2.includes(dmy(target)) && pc2.includes(dmy(savedSecond.plannedDate)));

    // ── Sửa gói: gói không còn / chi nhánh khác (chặn GET bằng regex) → màn thông báo toàn trang, nút về hồ sơ ──
    const PACK_GET = new RegExp(`/api/v1/vaccine-packs/${pending.id}$`);
    await page.route(PACK_GET, (r) => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'VaccinePack not found' } }) }));
    await pendingCard().getByRole('button', { name: 'Sửa gói' }).click();
    await page.waitForURL(/\/vaccination\/packs/, { timeout: 10000 });
    await page.getByRole('heading', { name: 'Bạn không có quyền xem nội dung này' }).waitFor({ timeout: 15000 }).catch(() => {});
    const nf = flat(await main().innerText());
    check('Sửa gói gặp 404 → màn thông báo toàn trang tiếng Việt + nút "Về hồ sơ bệnh nhân", không chữ kỹ thuật', !RAW.test(nf) && !nf.includes('not found') && (await page.getByRole('button', { name: 'Về hồ sơ bệnh nhân' }).count()) === 1, nf.slice(0, 200));
    await page.unroute(PACK_GET);
    await page.getByRole('button', { name: 'Về hồ sơ bệnh nhân' }).click();
    await page.waitForURL(new RegExp(`/patients/${patient.id}`), { timeout: 10000 });
    await page.getByText(/Gói tiêm đã mua/).first().waitFor({ timeout: 15000 });
    check('bấm "Về hồ sơ bệnh nhân" → về đúng tab Tiêm chủng của hồ sơ', /tab=vaccination/.test(page.url()));

    // ── Sửa gói / Bán gói tiêm ──
    await pendingCard().getByRole('button', { name: 'Sửa gói' }).click();
    await page.waitForURL(/\/vaccination\/packs/, { timeout: 10000 });
    await page.getByText('Đang sửa gói').waitFor({ timeout: 15000 }).catch(() => {});
    check('Sửa gói → màn Bán gói tiêm mở đúng gói chờ thu', flat(await main().innerText()).includes(pending.packNo));
    await openTab();
    await page.getByRole('button', { name: 'Bán gói tiêm' }).click();
    await page.waitForURL(/\/vaccination\/packs/, { timeout: 10000 });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500);
    check('Bán gói tiêm → tab Tư vấn chọn sẵn bệnh nhân', flat(await main().innerText()).includes(BUYER));
    await page.reload();
    await page.waitForLoadState('networkidle');
    check('tải lại trang Bán gói không chọn lại bệnh nhân (state đã xoá)', !flat(await main().innerText()).includes(BUYER));

    // ── Lỗi tải (chặn GET bằng regex) ──
    const LIST = /\/api\/v1\/vaccine-packs\/patient\/[0-9a-f-]{36}$/;
    await page.route(LIST, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'INTERNAL', message: 'TypeError: Cannot read prisma' } }) }));
    await page.goto(PROFILE);
    await page.getByRole('button', { name: /Thử lại/ }).first().waitFor({ timeout: 20000 }).catch(() => {});
    const loadErr = flat(await main().innerText());
    check('tải gói lỗi 500 → khung lỗi tiếng Việt + Thử lại, không chữ kỹ thuật', !RAW.test(loadErr) && (await page.getByRole('button', { name: /Thử lại/ }).count()) > 0, loadErr.slice(-160));
    await page.unroute(LIST);

    // ── Cỡ màn hình ──
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
      [2560, 1440],
      [3440, 1440],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await openTab();
      await page.getByRole('button', { name: /Gói đã kết thúc/ }).click();
      await page.waitForTimeout(400);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const clipped = await page.evaluate(() => [...document.querySelectorAll('main section[aria-label^="Gói "] td')].filter((td) => td.scrollWidth > td.clientWidth + 1 && !td.className.includes('truncate')).length);
      check(`${w}×${h}: không cuộn ngang trang, ô bảng không bị cắt`, over <= 1 && clipped === 0, `${over}px, ${clipped} ô`);
      await page.screenshot({ path: path.join(OUT, `ho-so-tiem-chung-${w}.png`), fullPage: true });
    }
    await page.setViewportSize({ width: 1440, height: 900 });

    // ── Vai trò ──
    await login('rl.nurse', '12345678');
    await openTab();
    check('điều dưỡng: thấy gói, KHÔNG có "Đổi ngày"/"Sửa gói"/"Bán gói tiêm"', (await cards().count()) === 2 && (await main().getByRole('button', { name: /^Đổi ngày |Sửa gói|Bán gói tiêm/ }).count()) === 0);
    await login('rl.lab_technician', '12345678');
    await page.goto(PROFILE);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(800);
    check('kỹ thuật viên xét nghiệm: không có tab "Tiêm chủng"', (await main().getByRole('button', { name: 'Tiêm chủng', exact: true }).count()) === 0 && (await page.getByText(/Gói tiêm đã mua/).count()) === 0);
  } catch (err) {
    check('kịch bản chạy hết không ngoại lệ', false, String(err && err.message ? err.message : err).slice(0, 400));
    await page.screenshot({ path: path.join(OUT, 'loi.png'), fullPage: true }).catch(() => undefined);
  }

  check('không có lỗi JS trên trang', jsErrors.length === 0, jsErrors.slice(0, 2).join(' | '));
  console.log(`\n${total - failed}/${total} đạt · ảnh ở ${OUT}`);
  await browser.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error('LỖI', e.message);
  process.exit(1);
});
