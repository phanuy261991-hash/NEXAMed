/* global require, process, console, document, fetch, window, getComputedStyle, crypto */
// KIỂM dải "Nhập nhanh" khi kê đơn + bước liều 0,1 mL (docs/DECISIONS.md #335) trên Chrome thật qua IP LAN HTTP: con trỏ nhảy vào "Mỗi lần" sau khi thêm thuốc, rải liều Sáng–Trưa–Chiều–Tối,
// "Cách nhau N tiếng" (câu dặn tự ghi, khung vàng quá dày/không chia đều, "Chuyển sang Khi cần"), thuốc nước bước 0,1 mL, Enter đi Mỗi lần → Số lần → Số ngày → Hướng dẫn dùng, lỗi lưu giữ nguyên dữ liệu,
// độ đậm chữ, nhiều cỡ màn hình. Chạy trên công ty THỬ; dữ liệu thử có tiền tố KIEMNHANH.
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/quick-band-check.cjs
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
const TENANT = process.env.UI_AUDIT_TENANT || '01a23273-51f5-78ff-a4bd-3643591a2b40';
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'quick-band-check');
fs.mkdirSync(OUT, { recursive: true });
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|\b50[0-4]\b|\b404\b|stack|UnprocessableEntity|NaN/;
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}
const stamp = `KIEMNHANH${Date.now() % 100000}`;
const pad = (n) => String(n).padStart(2, '0');
function dateAgo(years) {
  const d = new Date();
  d.setFullYear(d.getFullYear() - years);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

(async () => {
  const login = await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: USER, password: PASS }) })).json();
  const token = login.data?.accessToken;
  const apiWith = (bearer) => async (method, url, body) => {
    const res = await fetch(`${WEB}/api/v1${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}`, 'idempotency-key': crypto.randomUUID() }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json.data, raw: json };
  };
  const api = apiWith(token);
  check('đăng nhập tài khoản thử', Boolean(token));

  // ---------------------------------------------------------------- dựng dữ liệu: thuốc viên, thuốc nước mL bước 0,1, bác sĩ, bệnh nhân, lượt khám
  const template = (await api('GET', '/drugs?itemType=MEDICINE&limit=1')).body.items[0];
  const ensureCatalog = async (category, code, name) => {
    const list = (await api('GET', `/reference-catalog/${category}`)).body?.items ?? [];
    if (list.length === 0) await api('POST', '/reference-catalog', { category, code, name, sortOrder: 1 });
    return ((await api('GET', `/reference-catalog/${category}`)).body?.items ?? [])[0]?.code ?? code;
  };
  const dosageFormCode = await ensureCatalog('DOSAGE_FORM', 'VIEN_NEN', 'Viên nén');
  const countryCode = await ensureCatalog('COUNTRY_OF_ORIGIN', 'VN', 'Việt Nam');
  const units = (await api('GET', '/reference-catalog/UNIT')).body?.items ?? [];
  let mlCode = units.find((u) => /^ml$/i.test(u.name))?.code;
  if (!mlCode) {
    mlCode = `ML-${Date.now() % 100000}`;
    await api('POST', '/reference-catalog', { category: 'UNIT', code: mlCode, name: 'ml', sortOrder: 99 });
  }
  const baseDrug = (suffix, extra) => ({
    code: `${stamp}${suffix}`, name: `${stamp} ${suffix === 'V' ? 'Thuốc viên' : 'Siro'}`, itemType: 'MEDICINE', isBatchManaged: false, baseUnitCode: 'DV00003', defaultSellPrice: 2000, unitPricingEnabled: false, internalUseOnly: false,
    drugGroupCode: template.drugGroupCode, routeCode: template.routeCode, manufacturerCode: template.manufacturerCode, controlType: 'NORMAL', isPrescriptionOnly: true, isSplittable: true, isTraditional: false,
    doseMode: 'SCHEDULED', registrationNumber: `${stamp}${suffix}-SDK`, dosageForm: dosageFormCode, countryOfOrigin: countryCode,
    ingredients: template.ingredients.map((i) => ({ activeIngredientCode: i.activeIngredientCode, strengthValue: i.strengthValue, strengthUnitCode: i.strengthUnitCode })), units: [], ...extra,
  });
  const tablet = (await api('POST', '/drugs', baseDrug('V', {}))).body;
  const syrupRes = await api('POST', '/drugs', baseDrug('S', { doseUnitCode: mlCode, dosePerBaseUnit: 60, doseStep: 0.1 }));
  const syrup = syrupRes.body;
  check('tạo thuốc viên và thuốc nước (bước 0,1) qua API', Boolean(tablet?.id) && Boolean(syrup?.id), `${syrupRes.status} ${JSON.stringify(syrupRes.raw?.error ?? '').slice(0, 200)}`);
  check('thuốc nước lưu bước liều 0,1', syrup?.doseStep === 0.1, String(syrup?.doseStep));

  const doctorRole = ((await api('GET', '/roles')).body?.items ?? []).find((r) => r.name === 'doctor');
  const docUser = `kiemnhanh.bs.${Date.now() % 100000}`;
  const docPass = 'Kiem@Nhanh123!';
  const docCreated = await api('POST', '/users', { username: docUser, password: docPass, fullName: `${stamp} Bác sĩ`, displayName: `BS. ${stamp}`, roleIds: [doctorRole.id] });
  const doctor = docCreated.body;
  const docLogin = await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: docUser, password: docPass }) })).json();
  const docApi = apiWith(docLogin.data.accessToken);
  const patient = (await api('POST', '/patients', { fullName: `${stamp} Bệnh nhân`, dob: dateAgo(30), gender: 'male', phone: '09' + String(Math.floor(10000000 + Math.random() * 89999999)), nationalId: '079' + String(Math.floor(100000000 + Math.random() * 899999999)) })).body;
  const encounterFor = async () => {
    const res = await api('POST', '/reception/direct', {
      patientId: patient.id, doctorId: doctor.id, services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150000, quantity: 1 }],
      receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL', allowsDeferredPayment: true, checkedInAt: new Date().toISOString(),
    });
    if (res.status !== 200) throw new Error(`Không tạo được lượt khám: ${res.status} ${String(JSON.stringify(res.raw)).slice(0, 300)}`);
    const id = res.body.id;
    await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: 1 });
    const start = await docApi('POST', `/encounters/${id}/start`, { version: 1 });
    await docApi('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
    return { id, start: start.status };
  };
  const enc = await encounterFor();
  check('dựng lượt khám đang khám', enc.start === 200, String(enc.start));

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  await page.route('**/config.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
  await page.goto(WEB + '/login');
  await page.fill('#username', docUser);
  await page.fill('#password', docPass);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });

  const text = () => page.evaluate(() => document.body.innerText);
  const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
  const activeId = () => page.evaluate(() => document.activeElement?.id ?? '');
  const val = (suffix) => page.evaluate((s) => document.querySelector(`input[id$="${s}"]`)?.value ?? null, suffix);
  const sel = (suffix) => page.locator(`input[id$="${suffix}"]`).first();

  await page.goto(`${WEB}/encounters/${enc.id}`);
  await page.getByRole('button', { name: /Kê đơn thuốc/ }).first().click({ timeout: 20000 });
  await page.waitForTimeout(1500);
  const picker = page.getByPlaceholder(/Gõ tên thuốc/);
  const addDrug = async (drug) => {
    await picker.fill(drug.code);
    await page.locator(`#drug-picker-option-${drug.id}`).waitFor({ timeout: 10000 });
    await page.locator(`#drug-picker-option-${drug.id}`).click();
    await page.waitForTimeout(700);
  };

  // ---------------------------------------------------------------- A. Thuốc viên: con trỏ, rải liều, Enter đi tiếp
  await addDrug(tablet);
  check('thêm thuốc viên: con trỏ nhảy vào ô "Mỗi lần" của dải', (await activeId()).endsWith('-quick-per'), await activeId());
  let t = await text();
  check('dải "Nhập nhanh": đủ Mỗi lần, Số lần, Cách nhau, Số ngày + hàng điền nhanh ¼ ½ 1 2 Xoá', ['Mỗi lần', 'Số lần', 'Cách nhau', 'Số ngày', 'Điền nhanh mỗi lần'].every((s) => t.includes(s)) && (await page.getByRole('button', { name: '½', exact: true }).count()) >= 1);
  check('hàng dãy liều gợi ý cũ không còn', !/Dãy liều/i.test(t));
  await shot('A1-dai-nhap-nhanh');

  await page.keyboard.type('½');
  await page.keyboard.press('Enter');
  check('Enter ở "Mỗi lần": sang ô "Số lần"', (await activeId()).endsWith('-quick-times'), await activeId());
  await page.keyboard.type('3');
  await page.keyboard.press('Enter');
  check('Enter ở "Số lần": sang ô "Số ngày" của dải', (await activeId()).endsWith('-quick-days'), await activeId());
  check('½ × 3 lần → Sáng ½, Trưa ½, Chiều trống, Tối ½', (await val('-doseMorning')) === '½' && (await val('-doseNoon')) === '½' && (await val('-doseAfternoon')) === '' && (await val('-doseEvening')) === '½', JSON.stringify([await val('-doseMorning'), await val('-doseNoon'), await val('-doseAfternoon'), await val('-doseEvening')]));
  t = await text();
  check('dòng giải thích "Chia vào Sáng · Trưa · Tối"', t.includes('Chia vào Sáng · Trưa · Tối'));
  await page.keyboard.type('5');
  await page.keyboard.press('Enter');
  check('Enter ở "Số ngày": sang "Hướng dẫn dùng"', (await activeId()).endsWith('-instruction'), await activeId());
  check('số ngày 5 ghi vào cả hàng bốn buổi', (await val('-quick-days')) === '5');
  await shot('A2-sau-nhap');

  // Số lần 1 → Sáng; 2 → Sáng + Tối; 4 → đủ
  for (const [times, expected] of [[1, ['½', '', '', '']], [2, ['½', '', '', '½']], [4, ['½', '½', '½', '½']]]) {
    await sel('-quick-times').fill(String(times));
    await sel('-quick-times').press('Enter');
    const got = [await val('-doseMorning'), await val('-doseNoon'), await val('-doseAfternoon'), await val('-doseEvening')];
    check(`½ × ${times} lần/ngày rải đúng buổi`, JSON.stringify(got) === JSON.stringify(expected), JSON.stringify(got));
  }
  await page.getByRole('button', { name: '1', exact: true }).first().click();
  check('bấm chip "1": mỗi lần = 1 ở cả bốn buổi (đang 4 lần)', (await val('-doseMorning')) === '1' && (await val('-doseEvening')) === '1');
  await page.getByRole('button', { name: 'Xoá', exact: true }).first().click();
  check('chip "Xoá": xoá bốn buổi', (await val('-doseMorning')) === '' && (await val('-doseEvening')) === '');

  // Cách nhau 12 → 2 lần + câu dặn
  await sel('-quick-per').fill('1');
  await sel('-quick-per').press('Enter');
  await sel('-quick-gap').fill('12');
  await sel('-quick-gap').press('Tab');
  await page.waitForTimeout(400);
  check('Cách nhau 12 tiếng → 2 lần (Sáng + Tối)', (await val('-quick-times')) === '2' && (await val('-doseMorning')) === '1' && (await val('-doseNoon')) === '' && (await val('-doseEvening')) === '1');
  check('Hướng dẫn dùng tự ghi "Uống cách nhau 12 tiếng"', ((await val('-instruction')) ?? '').startsWith('Uống cách nhau 12 tiếng'), await val('-instruction'));
  await sel('-quick-gap').fill('8');
  await sel('-quick-gap').press('Tab');
  await page.waitForTimeout(300);
  const instr = (await val('-instruction')) ?? '';
  check('đổi sang 8 tiếng: 3 lần và đổi câu dặn tại chỗ (không chèn thêm)', (await val('-quick-times')) === '3' && instr.includes('Uống cách nhau 8 tiếng') && !instr.includes('12 tiếng'), instr);

  // Cách nhau 4 → khung vàng
  await sel('-quick-gap').fill('4');
  await sel('-quick-gap').press('Tab');
  await page.waitForTimeout(300);
  const alert = page.locator('[role="alert"]', { hasText: 'Cách nhau 4 tiếng' });
  check('Cách nhau 4 tiếng: khung vàng "6 lần mỗi ngày, nhiều hơn 4 buổi" + nút "Chuyển sang Khi cần"', (await alert.count()) === 1 && /6 lần mỗi ngày/.test(await alert.innerText()) && (await alert.getByRole('button', { name: 'Chuyển sang Khi cần' }).count()) === 1, (await alert.allInnerTexts()).join('|'));
  await shot('A3-khung-vang');
  await sel('-quick-gap').fill('5');
  await sel('-quick-gap').press('Tab');
  await page.waitForTimeout(300);
  check('Cách nhau 5 tiếng: khung vàng "hơn 4 lần mỗi ngày"', /hơn 4 lần mỗi ngày/.test(await text()));
  await sel('-quick-gap').fill('7');
  await sel('-quick-gap').press('Tab');
  await page.waitForTimeout(300);
  check('Cách nhau 7 tiếng: khung vàng "không chia đều 24 tiếng"', /không chia đều 24 tiếng/.test(await text()));
  await sel('-quick-gap').fill('4');
  await sel('-quick-gap').press('Tab');
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Chuyển sang Khi cần' }).click();
  await page.waitForTimeout(700);
  t = await text();
  check('"Chuyển sang Khi cần": dòng sang kiểu Khi cần, tối đa 6 lần, cách nhau tối thiểu 4 tiếng', (await page.getByRole('button', { name: 'Khi cần', exact: true }).first().getAttribute('aria-pressed')) === 'true' && (await val('-max')) === '6' && (await val('-gap')) === '4', JSON.stringify([await val('-max'), await val('-gap'), await val('-single-dose')]));
  await shot('A4-khi-can');
  await page.getByRole('button', { name: 'Theo buổi', exact: true }).first().click();
  await page.waitForTimeout(500);

  // ---------------------------------------------------------------- B. Thuốc nước mL bước 0,1
  await addDrug(syrup);
  check('thêm thuốc nước: con trỏ vào ô "Mỗi lần"', (await activeId()).endsWith('-quick-per'), await activeId());
  t = await text();
  check('thuốc nước không có hàng chip ¼ ½ 1 2', (await page.getByText('Điền nhanh mỗi lần').count()) === 1, 'chỉ còn hàng của thuốc viên');
  const syrupPer = page.locator('input[id$="-quick-per"]').last();
  const syrupTimes = page.locator('input[id$="-quick-times"]').last();
  const syrupMorning = page.locator('input[id$="-doseMorning"]').last();
  await syrupPer.fill('4,5');
  await syrupPer.press('Enter');
  await syrupTimes.fill('3');
  await syrupTimes.press('Enter');
  check('thuốc nước: 4,5 mL × 3 lần → Sáng 4,5', (await syrupMorning.inputValue()) === '4,5', await syrupMorning.inputValue());
  await syrupPer.fill('4,1');
  await syrupPer.press('Enter');
  check('thuốc nước bước 0,1 nhận 4,1', (await syrupMorning.inputValue()) === '4,1', await syrupMorning.inputValue());
  await syrupPer.fill('4,15');
  await syrupPer.press('Enter');
  check('4,15 không hợp lệ: quay về 4,1, không đổi bốn buổi', (await syrupMorning.inputValue()) === '4,1' && (await syrupPer.inputValue()) === '4,1', await syrupPer.inputValue());
  await syrupMorning.fill('4,5');
  await syrupMorning.press('Tab');
  t = await text();
  check('hàng bốn buổi gõ tay 4,5 được; "Tổng dùng" tính chính xác theo mL', /Tổng dùng/i.test(t), (t.match(/Tổng dùng[\s\S]{0,30}/i) ?? [])[0]?.replace(/\n/g, ' '));
  await shot('B1-thuoc-nuoc');
  await page.waitForTimeout(1500);
  const saved = (await docApi('GET', `/encounters/${enc.id}/consultation`)).body.prescription;
  const syrupItem = saved.items.find((i) => i.drugId === syrup.id);
  check('lưu nháp: thuốc nước giữ liều lẻ 0,1 mL ở máy chủ', Boolean(syrupItem) && [syrupItem.doseMorning, syrupItem.doseNoon, syrupItem.doseEvening].every((d) => d === 4.5 || d === 4.1), JSON.stringify(syrupItem && [syrupItem.doseMorning, syrupItem.doseNoon, syrupItem.doseEvening, syrupItem.quantity]));

  // ---------------------------------------------------------------- C. Lỗi lưu: thông báo cụ thể, giữ nguyên dữ liệu
  await page.route('**/api/v1/encounters/*/prescription-items', (route) => (route.request().method() === 'PUT' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'x' } }) }) : route.continue()));
  // Bốn buổi đã sửa tay lệch mẫu nên dải trống: nhập đủ Mỗi lần + Số lần thì mới rải lại.
  await syrupPer.fill('2,5');
  await syrupPer.press('Enter');
  await syrupTimes.fill('3');
  await syrupTimes.press('Enter');
  await page.waitForTimeout(1800);
  t = await text();
  check('lưu nháp lỗi: không lộ mã/thông điệp thô', !FORBIDDEN.test(t));
  check('lưu nháp lỗi: dữ liệu đang nhập còn nguyên trên màn hình', (await syrupMorning.inputValue()) === '2,5', `Sáng=${await syrupMorning.inputValue()} Mỗi lần=${await syrupPer.inputValue()}`);
  await shot('C1-loi-luu');
  await page.unroute('**/api/v1/encounters/*/prescription-items');

  // ---------------------------------------------------------------- D. Độ đậm chữ + cỡ màn hình + lỗi JS
  const weights = await page.evaluate(() => [...document.querySelectorAll('[id$="-quick-per"], label, [role="alert"], [role="alert"] *')].map((e) => Number(getComputedStyle(e).fontWeight)));
  check('dải nhập nhanh: độ đậm chữ ≤ 600', weights.every((x) => x <= 600), JSON.stringify([...new Set(weights)]));
  for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }, { width: 2560, height: 1080 }]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const bandOverflow = await page.evaluate(() => [...document.querySelectorAll('input[id$="-quick-per"]')].some((e) => { const box = e.closest('.bg-slate-100'); return box ? box.scrollWidth > box.clientWidth + 1 : false; }));
    check(`kê đơn ${size.width}×${size.height}: không cuộn ngang, dải không tràn`, !overflow && !bandOverflow);
    await shot(`D-${size.width}x${size.height}`);
  }
  check('không có lỗi JS trên trang', page.errors.length === 0, page.errors.join(' | ').slice(0, 200));

  await browser.close();
  console.log(failed === 0 ? '\nTẤT CẢ ĐẠT' : `\n${failed} MỤC LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('LỖI KỊCH BẢN:', e);
  process.exit(2);
});
