/* global require, process, console, document, window, fetch, crypto, getComputedStyle, innerWidth, FormData, Blob */
// KIỂM hồ sơ phá thai trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #367, mockup S6): công tắc chi nhánh, tên kín, luồng thuốc, luồng hút, dưới 18 tuổi, quá tuổi thai,
// điều dưỡng, người không được xem, ba tờ in, lỗi, nhiều cỡ màn hình. Công ty THỬ: đổi loại phòng khám và công tắc của chi nhánh mặc định rồi trả lại khi xong.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/abortion-record-check.cjs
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
const stamp = Date.now() % 1000000;
const RAW = /ABORTION_|MIFEPRISTONE\b|MISOPROSTOL\b|COUNSELING|CONSENT|PERFORM|ASSESSMENT|VERSION_|CONCURRENT|INTERNAL|_ERROR|Exception|undefined|\bnull\b|NaN|boom/;
const phone = () => '09' + String(Math.floor(10000000 + Math.random() * 89999999));

(async () => {
  const signIn = async (username, password) => (await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username, password }) })).json()).data.accessToken;
  const admin = await signIn(USER, PASS);
  const raw = (method, url, body, token = admin) => fetch(`${WEB}/api/v1${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'idempotency-key': crypto.randomUUID() }, body: body ? JSON.stringify(body) : undefined });
  const api = async (method, url, body, token) => {
    const res = await raw(method, url, body, token);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(json).slice(0, 300)}`);
    return json.data;
  };
  const branch = async () => (await api('GET', '/branches?includeInactive=true')).items.find((b) => b.isDefault);
  const setSpecialties = async (ids) => {
    const b = await branch();
    if (b.enabledSpecialties.join() !== ids.join()) await api('PATCH', `/branches/${b.id}`, { enabledSpecialties: ids, version: b.version });
  };
  const original = await branch();
  const tempUsers = [];
  const tempServices = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const errors = [];
  try {
    // ------------------------------------------------------------ Dữ liệu
    await setSpecialties(['general', 'obstetric']);
    const roles = (await api('GET', '/roles')).items;
    const temp = async (role, tag = '') => {
      const username = `kiempt.${role.slice(0, 4)}${tag}.${stamp}`;
      const user = await api('POST', '/users', { username, password: PASS, fullName: `KIEMPT ${role}`, displayName: `KIEMPT ${role}`, roleIds: [roles.find((r) => r.name === role).id] });
      tempUsers.push(user.id);
      return { username, id: user.id, token: await signIn(username, PASS) };
    };
    const [doctor, other, nurse, desk] = [await temp('doctor', 'a'), await temp('doctor', 'b'), await temp('nurse'), await temp('receptionist')];
    const first = async (c) => (await api('GET', `/reference-catalog/${c}`)).items[0];
    const [receptionType, examForm, unit] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('UNIT')];
    const serviceName = `KIEMPT Phá thai bằng thuốc ${stamp}`;
    const service = await api('POST', '/reference-catalog', { category: 'EXAM_TYPE', name: serviceName, sortOrder: 999, isActive: true, examTypePrices: [{ priceTypeCode: 'THUONG', amount: 150000, unitCode: unit.code, effectiveFrom: '2026-01-01' }] });
    tempServices.push(service.id);
    const VN_NOW = new Date(Date.now() + 7 * 3600e3);
    const ago = (days) => new Date(VN_NOW.getTime() - days * 864e5).toISOString().slice(0, 10);
    const vi = (iso) => iso.split('-').reverse().join('/');
    const born = (age) => `${VN_NOW.getUTCFullYear() - age}-01-05`;
    const newPatient = (name, dob, extra = {}) =>
      api('POST', '/patients', { fullName: `KIEMPT ${name} ${stamp}`, dob, gender: 'female', phone: phone(), nationalId: '079' + String(Math.floor(100000000 + Math.random() * 899999999)), ethnicity: '1', nationality: 'VNM', address: { street: '12', neighborhood: 'Nguyễn Huệ', province: '29' }, ...extra });
    const mine = (m, u, b) => api(m, u, b, doctor.token);
    const visit = async (patient) => {
      const rec = await api('POST', '/reception/direct', {
        isPriority: false, allowsDeferredPayment: true, receptionTypeCode: receptionType.code, examFormCode: examForm.code, specialty: 'obstetric', patientId: patient.id, checkedInAt: new Date().toISOString(), doctorId: doctor.id,
        services: [{ examTypeCode: service.code, examTypeName: serviceName, examTypePrice: 150000, quantity: 1 }],
      });
      const id = rec.encounterId ?? rec.id;
      const bill = await api('GET', `/billing/invoices/${id}`);
      await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: (bill.invoice ?? bill).version });
      await mine('POST', `/encounters/${id}/start`, { version: (await mine('GET', `/encounters/${id}/consultation`)).encounter.version });
      return id;
    };
    const clock = (minutesAgo) => {
      const t = new Date(VN_NOW.getTime() - minutesAgo * 60e3).toISOString();
      return [vi(t.slice(0, 10)), t.slice(11, 16)];
    };
    // ------------------------------------------------------------ Trình duyệt
    const open = async (username, width = 1440, height = 900) => {
      const ctx = await browser.newContext({ viewport: { width, height }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
      const p = await ctx.newPage();
      p.setDefaultTimeout(12000);
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('console', (m) => m.type() === 'error' && /validateDOMNesting|unique "key"/.test(m.text()) && errors.push(m.text().slice(0, 200)));
      await p.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
      await p.goto(`${WEB}/login`);
      await p.fill('#username', username);
      await p.fill('#password', PASS);
      await p.press('#password', 'Enter');
      await p.waitForURL((u) => !u.pathname.startsWith('/login'));
      return p;
    };
    const page = await open(doctor.username);
    const shot = (name, p = page) => p.screenshot({ path: path.join(OUT, `${name}.png`) });
    const text = (p = page) => p.locator('main').first().innerText();
    const closeFailure = async () => {
      const box = page.getByRole('dialog', { name: /Hệ thống đang gặp sự cố|Hệ thống tạm thời chưa dùng được|Chưa kết nối được máy chủ/ });
      await page.waitForTimeout(400);
      if (await box.count()) await box.getByRole('button', { name: 'Đóng', exact: true }).last().click();
    };
    const button = (name, scope = page) => scope.getByRole('button', { name, exact: true });

    const pick = async (scope, id, name, p = page) => {
      await scope.locator(`#${id}`).click();
      await p.getByRole('option', { name, exact: true }).click();
    };
    const fits = (loc) => loc.evaluate((e) => document.documentElement.scrollWidth <= window.innerWidth + 1 && [e, ...e.querySelectorAll('div,form,fieldset')].every((x) => x.scrollWidth <= x.clientWidth + 1 || getComputedStyle(x).overflowX !== 'visible' || x.clientWidth === 0) && e.getBoundingClientRect().bottom <= window.innerHeight + 1);
    const has = (all, parts) => parts.every((t) => all.includes(t));
    const { PDFDocument } = require(path.join(__dirname, '..', '..', 'node_modules', '.pnpm', 'pdf-lib@1.17.1', 'node_modules', 'pdf-lib'));
    /** Bấm in rồi chụp đúng tờ máy in nhận được. */
    const printed = async (p, name, click) => {
      await p.evaluate(() => {
        window.__printed = 0;
        window.print = () => (window.__printed += 1);
      });
      await click();
      await p.getByRole('dialog', { name: 'Chọn khổ giấy để in' }).getByRole('button', { name: 'In', exact: true }).click();
      await p.waitForFunction(() => window.__printed > 0);
      const all = await p.locator('.print-area').allTextContents();
      // So chữ không thấy được tờ bị lệch: tờ in dựng trong khung có `relative` thì bó vào khung đó, mất đầu trang.
      await p.emulateMedia({ media: 'print' });
      const spot = await p.locator('.print-area').first().evaluate((e) => {
        const r = e.getBoundingClientRect();
        return [Math.round(r.left + window.scrollX), Math.round(r.top + window.scrollY), Math.round(document.documentElement.clientWidth - r.width)];
      });
      await p.emulateMedia({ media: null });
      check(`${name}: tờ in nằm đúng góc trang, rộng hết khổ`, spot.every((n) => Math.abs(n) <= 1), spot.join());
      const bytes = await p.pdf({ preferCSSPageSize: true, printBackground: true });
      fs.writeFileSync(path.join(OUT, `${name}.pdf`), bytes);
      return { pages: (await PDFDocument.load(bytes)).getPageCount(), text: all.join('\n') };
    };
    const failApi = (p, url, method) => p.route(url, (r) => (r.request().method() === method ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL","message":"boom"}}' }) : r.fallback()));
    const sizes = [[1280, 720], [1440, 900], [1920, 1080], [2560, 1440]];
    const noOverflow = (p = page) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const card = (p = page) => p.locator('section', { has: p.getByRole('heading', { name: /^Hồ sơ phá thai/ }) }).last();
    const dialog = (p = page) => p.getByRole('dialog', { name: 'Hồ sơ phá thai', exact: true });
    const go = async (id, p = page) => {
      await p.goto(`${WEB}/encounters/${id}`);
      await p.getByText('Chẩn đoán bệnh (ICD-10)').first().waitFor();
      await p.waitForTimeout(700);
    };
    const step = async (name, p = page) => dialog(p).getByRole('button', { name: new RegExp(`${name}$`) }).first().click();
    const at = async (scope, id, minutesAgo) => {
      const [d, t] = clock(minutesAgo);
      await scope.locator(`#${id}`).fill(d);
      await scope.locator(`#${id}-time`).fill(t);
      await scope.locator(`#${id}-time`).press('Tab');
    };
    const noRaw = (name, all) => check(`${name}: không lộ mã`, !RAW.test(all), (RAW.exec(all) ?? [''])[0]);
    const waitStep = async (label, p = page) => dialog(p).locator('button[aria-current="step"]', { hasText: label }).waitFor();
    const allTopics = async (p = page) => {
      for (const k of ['OPTIONS', 'METHODS', 'PROCESS', 'SELF_CARE', 'DANGER_SIGNS', 'FERTILITY', 'CONTRACEPTION', 'STI']) await dialog(p).locator(`#ab-topic-${k}`).check();
      await dialog(p).locator('#ab-decision').check();
    };

    // (1) Công tắc chi nhánh và tên kín, làm trên giao diện quản trị
    const trang = await newPatient('Trang', born(28));
    const trangVisit = await visit(trang);
    await go(trangVisit);
    check('công tắc tắt: màn khám không có thẻ', (await card().count()) === 0);
    const admin1 = await open(USER);
    await admin1.goto(`${WEB}/admin/system-config`);
    await admin1.getByRole('button', { name: 'Chi nhánh' }).first().click();
    const defaultBranch = await branch();
    await admin1.locator('tbody tr', { hasText: defaultBranch.code }).getByRole('button', { name: 'Sửa', exact: true }).click();
    await admin1.locator('#branch-abortion-care').waitFor();
    await admin1.locator('#branch-abortion-care').check();
    await shot('1-chi-nhanh', admin1);
    check('công tắc chi nhánh: đủ câu', has(await admin1.locator('form').innerText(), ['Thực hiện phá thai đến hết 12 tuần', 'Chỉ bật khi địa điểm này đã được cấp phép kỹ thuật. Tắt thì ẩn chỗ nhập, hồ sơ cũ vẫn xem được.']));
    await button('Lưu', admin1).click();
    await admin1.locator('#branch-abortion-care').waitFor({ state: 'detached' });
    check('bật công tắc: đã lưu', (await branch()).abortionCareEnabled === true);
    await admin1.goto(`${WEB}/admin/catalog-clinical?pill=exam-type`);
    const serviceRow = admin1.locator('tbody tr', { hasText: serviceName });
    await serviceRow.first().waitFor();
    await serviceRow.first().getByRole('button', { name: 'Sửa', exact: true }).click();
    await admin1.locator('#et-discreet').fill('Thủ thuật phụ khoa kiểm');
    await shot('2-ten-kin', admin1);
    await button('Lưu', admin1).click();
    await admin1.locator('#et-discreet').waitFor({ state: 'detached' });
    const saved = (await api('GET', '/reference-catalog/EXAM_TYPE')).items.find((x) => x.id === service.id);
    check('tên kín: đã lưu', saved.discreetName === 'Thủ thuật phụ khoa kiểm', String(saved.discreetName));

    // (2) Luồng dùng thuốc
    await go(trangVisit);
    await card().waitFor();
    check('bật công tắc: thẻ có nút Lập hồ sơ', has(await card().innerText(), ['Hạn chế xem', 'Lập hồ sơ', 'Chưa ghi nhận.']), await card().innerText());
    await card().scrollIntoViewIfNeeded();
    await shot('3-the-trong');
    await button('Lập hồ sơ', card()).click();
    await dialog().waitFor();
    await button('Lưu, sang tư vấn', dialog()).click();
    check('bước 1 bỏ trống: báo tại ô, không lưu', /Nhập|Chọn/.test(await dialog().innerText()) && (await dialog().getByRole('alert').count()) >= 1);
    await dialog().locator('#ab-lmp').fill(vi(ago(50)));
    await dialog().locator('#ab-lmp').press('Tab');
    if (!(await dialog().getByRole('radio', { name: 'Kinh cuối', exact: true }).isChecked())) await dialog().getByRole('radio', { name: 'Kinh cuối', exact: true }).check();
    await dialog().getByRole('radio', { name: 'Thuốc', exact: true }).check();
    await dialog().locator('#ab-none').check();
    check('bước 1: tính tuổi thai và gợi ý nơi theo dõi', (await dialog().locator('#ab-lmp-age').inputValue()) === '7 tuần 1 ngày' && /đến hết 9 tuần 0 ngày/.test(await dialog().innerText()), await dialog().locator('#ab-lmp-age').inputValue());
    noRaw('bước 1', await dialog().innerText());
    for (const [w, h] of sizes) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(150);
      check(`hộp hồ sơ vừa màn ${w}`, (await noOverflow()) && (await dialog().locator('> div').first().evaluate((e) => e.getBoundingClientRect().bottom <= window.innerHeight + 1 && e.scrollWidth <= e.clientWidth + 1)));
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await shot('4-buoc-1');
    await failApi(page, /\/abortion-record$/, 'PUT');
    await button('Lưu, sang tư vấn', dialog()).click();
    await closeFailure();
    check('lưu lỗi 500: còn ở bước 1, giữ dữ liệu, không lộ lỗi thô', (await dialog().locator('#ab-lmp').inputValue()) === vi(ago(50)) && !/boom|INTERNAL/.test(await page.locator('body').innerText()));
    await page.unroute(/\/abortion-record$/);
    await button('Lưu, sang tư vấn', dialog()).click();
    await waitStep('Tư vấn');
    await dialog().locator('#ab-topic-OPTIONS').check();
    await step('Khám và phương pháp');
    await step('Tư vấn');
    check('qua lại giữa các bước không mất phần đang nhập', await dialog().locator('#ab-topic-OPTIONS').isChecked());
    await allTopics();
    await pick(dialog(), 'ab-contraception', 'Thuốc uống');
    await shot('5-tu-van');
    await button('Lưu, sang cam kết', dialog()).click();
    await waitStep('Cam kết');
    const consentPrint = await printed(page, 'in-cam-ket', () => button('In giấy cam kết', dialog()).click());
    check('tờ cam kết: 1 trang, đủ thông tin', consentPrint.pages === 1 && has(consentPrint.text, [trang.fullName, '7 tuần 1 ngày', 'Phá thai bằng thuốc', 'Tôi tự nguyện phá thai, không bị ai ép buộc.', 'Người cam kết']), `${consentPrint.pages} ${consentPrint.text}`);
    noRaw('tờ cam kết', consentPrint.text);
    check('bấm In không gửi luôn biểu mẫu', !/Chưa đủ để thực hiện/.test(await dialog().innerText()));
    await dialog().locator('#ab-patient-signed').check();
    await dialog().locator('input[type=file]').setInputFiles({ name: 'cam-ket.png', mimeType: 'image/png', buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 500, height: 400 } }) });
    await dialog().getByText('Bấm Lưu để tải lên').waitFor();
    await shot('6-cam-ket');
    await button('Lưu, sang thực hiện', dialog()).click();
    await waitStep('Thực hiện');
    check('bước thuốc: chưa kê đơn thì nói rõ, có dòng dự kiến', has(await dialog().innerText(), ['chưa có mifepristone, misoprostol', 'Mifepristone', 'Ghi đã dùng', 'Hẹn khám lại']), await dialog().innerText());
    await step('Cam kết');
    const [photo] = await Promise.all([page.context().waitForEvent('page'), button('Xem', dialog()).click()]);
    await photo.waitForURL((u) => u.href !== 'about:blank');
    check('xem ảnh bản ký mở được', (await fetch(photo.url())).status === 200, photo.url());
    await photo.close();
    await step('Thực hiện');
    const doseBox = page.getByRole('dialog', { name: 'Ghi lần dùng thuốc', exact: true });
    await button('Ghi đã dùng', dialog()).click();
    await at(doseBox, 'ab-dose-at', 30 * 60);
    await shot('7-lan-dung');
    await doseBox.locator('#ab-dose').press('Enter');
    await doseBox.waitFor({ state: 'detached' });
    check('ghi lần 1: hiện dòng misoprostol dự kiến sau 24 đến 48 giờ', has(await dialog().innerText(), ['200 mg', 'Misoprostol', '800 mcg', 'Tại nhà']) && /Hẹn \d\d/.test(await dialog().innerText()), await dialog().innerText());
    await shot('8-buoc-thuoc');
    const guide = await printed(page, 'in-ve-nha', () => button('In hướng dẫn về nhà', dialog()).click());
    check('tờ về nhà: 1 trang, có thuốc, hẹn, dấu hiệu nguy hiểm', guide.pages === 1 && has(guide.text, ['Misoprostol 800 mcg', 'ngậm dưới lưỡi, từ', 'Hẹn khám lại', 'Ra máu thấm đẫm 2 băng vệ sinh']), `${guide.pages} ${guide.text}`);
    noRaw('tờ về nhà', guide.text);
    await button('Ghi đã dùng', dialog()).click();
    await at(doseBox, 'ab-dose-at', 20 * 60);
    check('khoảng cách ngoài 24 đến 48 giờ: có cảnh báo', /ngoài khoảng 24 đến 48 giờ/.test(await doseBox.innerText()), await doseBox.innerText());
    await at(doseBox, 'ab-dose-at', 3 * 60);
    check('khoảng cách đúng: báo 27 giờ', /27 giờ, trong khoảng/.test(await doseBox.innerText()), await doseBox.innerText());
    await button('Lưu', doseBox).click();
    await doseBox.waitFor({ state: 'detached' });
    await button('Lưu', dialog()).click();
    await page.waitForTimeout(600);
    noRaw('bước thuốc', await dialog().innerText());
    await step('Kết quả');
    await button('Lưu, sang thực hiện', dialog()).click().catch(() => {});
    await dialog().getByRole('radio', { name: 'Đã hoàn toàn', exact: true }).check();
    await dialog().locator('#ab-expelled').fill(vi(ago(0)));
    await dialog().locator('#ab-expelled').press('Tab');
    check('bước kết quả: nêu trước phần sẽ ghi vào tiền sử', has(await dialog().innerText(), ['Sẽ ghi vào Tiền sử sản phụ khoa', 'phá thai bằng thuốc', 'Lưu nháp', 'Ký và kết thúc', 'chỉ đính chính']), await dialog().innerText());
    await shot('9-ket-qua');
    await button('Ký và kết thúc', dialog()).click();
    await dialog().waitFor({ state: 'detached' });
    await card().getByText(/Đã kết thúc/).waitFor();
    await card().scrollIntoViewIfNeeded();
    await shot('10-the-da-ky');
    noRaw('thẻ đã ký', await card().innerText());
    const profile = await mine('GET', `/patients/${trang.id}/obgyn-history`);
    check('ký xong: tiền sử có thêm một lần phá thai, hạn chế xem', profile.item?.pregnancies.length === 1 && profile.item.pregnancies[0].outcome === 'ABORTION' && profile.item.pregnancies[0].restricted, JSON.stringify(profile.item?.pregnancies));

    // (3) Đính chính bản đã ký
    await button('Mở hồ sơ', card()).click();
    await step('Tư vấn');
    check('đã ký: ô khoá, chỉ có Đính chính', (await dialog().locator('#ab-topic-OPTIONS').isDisabled()) && (await button('Đính chính', dialog()).count()) === 1);
    await button('Đính chính', dialog()).click();
    await dialog().locator('#ab-counseling-note').fill('Bổ sung ghi chú');
    await button('Lưu đính chính', dialog()).click();
    check('đính chính thiếu lý do: báo tại ô', /Nhập lý do đính chính/.test(await dialog().innerText()));
    await dialog().locator('#abortion-amend-reason').fill('Ghi thiếu lúc tư vấn');
    await shot('11-dinh-chinh');
    await button('Lưu đính chính', dialog()).click();
    await dialog().locator('#abortion-amend-reason').waitFor({ state: 'detached' });
    check('đính chính xong: giữ nội dung mới', (await dialog().locator('#ab-counseling-note').inputValue()) === 'Bổ sung ghi chú');
    await button('Đóng', dialog()).last().click();
    check('thẻ ghi rõ đã đính chính', /đã đính chính/.test(await card().innerText()), await card().innerText());

    // (4) Người khác: bác sĩ chưa từng khám, điều dưỡng, lễ tân
    const op = await open(other.username);
    await op.goto(`${WEB}/patients/${trang.id}`);
    await op.getByText('Có thông tin hạn chế').first().waitFor();
    const profileText = await text(op);
    check('bác sĩ khác: chỉ thấy có thông tin hạn chế, báo một lần', !/phá thai/i.test(profileText) && (await button('Xem', op).count()) === 1, `${await button('Xem', op).count()} nút; ${(/.{60}phá thai.{30}/is.exec(profileText) ?? [''])[0]}`);
    await op.getByText('Có thông tin hạn chế').last().scrollIntoViewIfNeeded();
    await shot('12-bac-si-khac', op);
    await button('Xem', op).first().click();
    await op.locator('#restricted-reason').fill('Cấp cứu ra máu');
    await op.locator('#restricted-password').fill(PASS);
    await op.locator('#restricted-password').press('Enter');
    await op.getByRole('heading', { name: 'Hồ sơ phá thai' }).waitFor();
    check('mở khẩn: thấy hồ sơ và lần phá thai', has(await text(op), ['Hồ sơ phá thai', 'Mở lượt khám', 'Đã kết thúc']));
    await shot('13-mo-khan', op);
    const codes = {};
    for (const [name, u] of Object.entries({ nurse, desk })) codes[name] = [(await raw('GET', `/encounters/${trangVisit}/abortion-record`, undefined, u.token)).status, (await raw('PUT', `/encounters/${trangVisit}/abortion-record`, { section: 'review', version: 1, data: {} }, u.token)).status, (await raw('GET', `/patients/${trang.id}/abortion-records`, undefined, u.token)).status];
    console.log('quyền', JSON.stringify(codes));
    check('lễ tân: máy chủ chặn cả đọc lẫn ghi; điều dưỡng không ghi được phần bác sĩ', codes.desk.join() === '403,403,403' && codes.nurse[1] === 403, JSON.stringify(codes));

    // (5) Hút chân không, điều dưỡng ghi tư vấn và theo dõi
    const hoa = await newPatient('Hoa', born(30));
    const hoaVisit = await visit(hoa);
    await go(hoaVisit);
    await button('Lập hồ sơ', card()).click();
    await dialog().locator('#ab-us-on').fill(vi(ago(2)));
    await dialog().locator('#ab-us-weeks').fill('10');
    await dialog().locator('#ab-us-rest').fill('1');
    await dialog().getByRole('radio', { name: 'Siêu âm', exact: true }).check();
    await dialog().getByRole('radio', { name: 'Hút chân không', exact: true }).check();
    check('tuổi thai theo siêu âm cộng tới hôm nay', (await dialog().locator('#ab-us-age').inputValue()) === '10 tuần 3 ngày', await dialog().locator('#ab-us-age').inputValue());
    await button('Lưu, sang tư vấn', dialog()).click();
    await waitStep('Tư vấn');
    await step('Thực hiện');
    check('thiếu tư vấn, cam kết: chặn thủ thuật và nêu lý do', /Chưa đủ để thực hiện: chưa tư vấn/.test(await dialog().innerText()) && (await button('Lưu', dialog()).isDisabled()), await dialog().innerText());
    await shot('14-chan-thu-thuat');
    const np = await open(nurse.username);
    await go(hoaVisit, np);
    check('điều dưỡng: thẻ không có tuổi thai, phương pháp', has(await card(np).innerText(), ['Mở hồ sơ']) && !/Tuổi thai|Phương pháp/.test(await card(np).innerText()), await card(np).innerText());
    await button('Mở hồ sơ', card(np)).click();
    await allTopics(np);
    await button('Lưu', dialog(np)).click();
    await np.waitForTimeout(700);
    await shot('15-dieu-duong-tu-van', np);
    // Hộp của bác sĩ mở từ trước khi điều dưỡng lưu: phải báo xung đột rồi cho tải lại
    await step('Cam kết');
    await dialog().locator('#ab-patient-signed').check();
    await button('Lưu, sang thực hiện', dialog()).click();
    await page.waitForTimeout(700);
    check('hai người cùng sửa: báo và có nút tải lại, không ghi đè', (await dialog().getByRole('button', { name: /Tải lại/ }).count()) === 1, await dialog().innerText());
    await shot('16-xung-dot');
    await dialog().getByRole('button', { name: /Tải lại/ }).click();
    await page.waitForTimeout(700);
    await dialog().locator('#ab-patient-signed').check();
    await button('Lưu, sang thực hiện', dialog()).click();
    await waitStep('Thực hiện');
    await at(dialog(), 'ab-pr-start', 60);
    await at(dialog(), 'ab-pr-end', 45);
    await dialog().locator('#ab-pr-blood').fill('30');
    await dialog().getByRole('radio', { name: 'Đủ mô thai', exact: true }).check();
    await dialog().getByRole('radio', { name: 'Không', exact: true }).check();
    await button('Lưu', dialog()).click();
    await button('Thêm lần theo dõi', dialog()).waitFor();
    check('thủ thuật đã lưu: thêm được theo dõi, chưa cho về khi chưa theo dõi', await dialog().locator('#ab-discharged').isDisabled());
    await np.reload();
    await card(np).waitFor();
    await button('Mở hồ sơ', card(np)).click();
    await button('Thêm lần theo dõi', dialog(np)).click();
    const watch = np.getByRole('dialog', { name: 'Thêm lần theo dõi', exact: true });
    await button('Lưu', watch).click();
    check('theo dõi bỏ trống: báo tại ô', has(await watch.innerText(), ['Chọn mức ra máu.', 'Chọn mức đau.']));
    await watch.locator('#ab-ob-pulse').fill('78');
    await watch.locator('#ab-ob-sys').fill('115');
    await watch.locator('#ab-ob-dia').fill('75');
    await pick(watch, 'ab-ob-bleeding', 'Ít', np);
    await pick(watch, 'ab-ob-pain', 'Nhẹ', np);
    await shot('17-theo-doi', np);
    await button('Lưu', watch).click();
    await watch.waitFor({ state: 'detached' });
    check('điều dưỡng ghi được theo dõi', has(await dialog(np).innerText(), ['115/75', '78', 'Nhẹ']), await dialog(np).innerText());
    await button('Đóng', dialog()).last().click();
    await go(hoaVisit);
    await button('Mở hồ sơ', card()).click();
    await step('Thực hiện');
    await dialog().locator('#ab-discharged').check();
    await shot('18-hut');
    noRaw('bước hút', await dialog().innerText());
    await button('Lưu, sang kết quả', dialog()).click();
    await waitStep('Kết quả');
    await dialog().getByRole('radio', { name: 'Chưa hoàn toàn, sót', exact: true }).check();
    await dialog().getByRole('radio', { name: 'Dùng thêm thuốc', exact: true }).check();
    await dialog().locator('#ab-rv-follow').fill(vi(ago(-7)));
    await dialog().locator('#ab-rv-follow').press('Tab');
    await shot('19-con-sot');
    await button('Lưu, sang thực hiện', dialog()).click();
    await waitStep('Thực hiện');
    check('còn sót: đổi sang thuốc, giữ phần hút đã làm', has(await dialog().innerText(), ['Đã làm trước đó', 'Hút chân không', 'Lần dùng thuốc', 'Thêm lần dùng']) && !(await dialog().innerText()).includes('Ghi đã dùng'), await dialog().innerText());
    await shot('20-xu-tri-them');
    await button('Mở đơn thuốc', dialog()).click();
    await dialog().waitFor({ state: 'detached' });
    check('Mở đơn thuốc: đóng hộp, sang tab Kê đơn thuốc', (await card().count()) === 0 && /Kê đơn|Thêm thuốc/.test(await text()));

    // (6) Dưới 18 tuổi, quá tuổi thai, dừng hồ sơ
    const be = await newPatient('Bé', born(16), { relativeFullName: 'Trần Thị Hoa', relativePhone: '0900000032', relativeAddress: '12 Lê Lợi' });
    const beVisit = await visit(be);
    await go(beVisit);
    await button('Lập hồ sơ', card()).click();
    check('dưới 18: ghi ở đầu hộp', /Dưới 18 tuổi/.test(await dialog().innerText()));
    await dialog().locator('#ab-lmp').fill(vi(ago(85)));
    await dialog().locator('#ab-lmp').press('Tab');
    await dialog().getByRole('radio', { name: 'Kinh cuối', exact: true }).check();
    check('12 tuần 1 ngày: chỉ còn chuyển tuyến', /quá giới hạn 12 tuần 0 ngày/.test(await dialog().innerText()) && (await dialog().getByRole('radio', { name: 'Hút chân không', exact: true }).count()) === 0 && (await button('Lưu chuyển tuyến', dialog()).count()) === 1, await dialog().innerText());
    await shot('21-qua-tuoi-thai');
    await dialog().locator('#ab-lmp').fill(vi(ago(45)));
    await dialog().locator('#ab-lmp').press('Tab');
    await dialog().getByRole('radio', { name: 'Hút chân không', exact: true }).check();
    await button('Lưu, sang tư vấn', dialog()).click();
    await waitStep('Tư vấn');
    await allTopics();
    await button('Lưu, sang cam kết', dialog()).click();
    await waitStep('Cam kết');
    check('dưới 18: điền sẵn người thân', (await dialog().locator('#ab-g-name').inputValue()) === 'Trần Thị Hoa');
    await dialog().locator('#ab-patient-signed').check();
    await button('Lưu', dialog()).click();
    await dialog().getByText(/Chưa đủ để thực hiện/).waitFor();
    check('thiếu người giám hộ: chưa sang thực hiện được', await button('Sang thực hiện', dialog()).isDisabled());
    await pick(dialog(), 'ab-g-relation', 'Mẹ');
    await dialog().locator('#ab-g-id').fill('079075004321');
    await dialog().locator('#ab-g-present').check();
    const guardianPrint = await printed(page, 'in-giam-ho', () => button('In đơn cam kết của người giám hộ', dialog()).click());
    check('đơn người giám hộ: 1 trang, đủ hai người', guardianPrint.pages === 1 && has(guardianPrint.text, ['Trần Thị Hoa', 'Mẹ', '079075004321', be.fullName, 'Người giám hộ']), `${guardianPrint.pages} ${guardianPrint.text}`);
    await dialog().locator('#ab-guardian-signed').check();
    await shot('22-duoi-18');
    await button('Sang thực hiện', dialog()).click();
    await waitStep('Thực hiện');
    check('đủ người giám hộ: hết chặn', !/Chưa đủ để thực hiện/.test(await dialog().innerText()));
    await step('Khám và phương pháp');
    await button('Dừng hồ sơ', dialog()).click();
    const stop = page.getByRole('dialog', { name: 'Dừng hồ sơ', exact: true });
    await stop.locator('textarea').fill('Người bệnh đổi ý, tiếp tục mang thai');
    await shot('23-dung');
    await button('Dừng hồ sơ', stop).click();
    await dialog().waitFor({ state: 'detached' });
    await button('Lập hồ sơ', card()).waitFor();
    const stopped = await mine('GET', `/patients/${be.id}/abortion-records`);
    check('dừng hồ sơ: vẫn lưu lại, lập được hồ sơ mới', stopped.items.length === 1 && stopped.items[0].status === 'CANCELLED', JSON.stringify(stopped));

    // (7) Danh sách khám lại
    await page.goto(`${WEB}/pregnancy-follow-ups?tab=kham-lai`);
    await button('Tất cả').last().waitFor().catch(() => {});
    await page.getByRole('button', { name: /^Tất cả/ }).last().click();
    const row = page.locator('tbody tr', { hasText: hoa.fullName });
    await row.waitFor();
    await shot('24-kham-lai');
    await button('Ghi đã gọi', row).click();
    const call = page.getByRole('dialog', { name: 'Ghi cuộc gọi' });
    await call.getByRole('radio', { name: 'Không nghe máy', exact: true }).check();
    await button('Lưu', call).click();
    await call.waitFor({ state: 'detached' });
    await row.getByText('Không nghe máy').waitFor();
    check('danh sách khám lại: ghi được cuộc gọi', has(await row.innerText(), [hoa.patientCode, 'Còn 7 ngày', 'Không nghe máy']), await row.innerText());
    noRaw('danh sách khám lại', await text());
    await failApi(page, /\/abortion-follow-ups\?/, 'GET');
    await page.reload();
    await button('Thử lại').waitFor({ timeout: 25000 }).catch(() => {});
    await closeFailure();
    await shot('24b-loi-danh-sach');
    check('danh sách lỗi 500: có thông báo và nút thử lại', (await button('Thử lại').count()) === 1 && !/boom/.test(await page.locator('body').innerText()));
    await page.unroute(/\/abortion-follow-ups\?/);
    const dp = await open(desk.username);
    await dp.goto(`${WEB}/pregnancy-follow-ups?tab=kham-lai`);
    await dp.getByRole('tab', { name: /^Cần gọi/ }).waitFor();
    check('lễ tân: không có tab khám lại', (await dp.getByRole('tab', { name: /phá thai/ }).count()) === 0);
    for (const url of ['/reception/board', '/billing/invoices', `/patients/${hoa.id}`]) {
      await dp.goto(`${WEB}${url}`);
      await dp.waitForTimeout(1500);
      const seen = await dp.locator('body').innerText();
      check(`lễ tân ở ${url.replace(hoa.id, ':id')}: không thấy tên thật của dịch vụ`, !/phá thai/i.test(seen), (/.{40}phá thai.{20}/i.exec(seen) ?? [''])[0]);
    }

    const bill = JSON.stringify((await (await raw('GET', `/billing/invoices/${hoaVisit}`, undefined, desk.token)).json()).data);
    check('hoá đơn: dùng tên kín', bill.includes('Thủ thuật phụ khoa kiểm') && !/phá thai/i.test(bill), bill.slice(0, 400));

    // (8) Quản lý mẫu in
    await admin1.goto(`${WEB}/admin/print-templates`);
    for (const [label, expected] of [['Giấy cam kết tự nguyện', 'Tôi tự nguyện phá thai'], ['Đơn cam kết của người giám hộ', 'Trần Thị Hoa'], ['Hướng dẫn tự theo dõi tại nhà', 'Quay lại phòng khám ngay khi']]) {
      await admin1.getByRole('button', { name: new RegExp(label) }).first().click();
      await admin1.getByText(expected).first().waitFor();
      const all = await admin1.locator('body').innerText();
      check(`mẫu in ${label}: xem trước được`, all.includes(expected));
      if (label.startsWith('Giấy')) check('mẫu cam kết: không có công tắc tắt nội dung', has(all, ['Nội dung cam kết, mỗi dòng một điều', 'Khôi phục câu chữ gốc']) && !/In khối khuyến cáo/.test(all));
      await shot(`25-mau-${label.slice(0, 4).trim()}`, admin1);
    }
  } catch (e) {
    const pages = browser.contexts().flatMap((c) => c.pages());
    for (const [i, p] of pages.entries()) await p.screenshot({ path: path.join(OUT, `hong-${i}.png`) }).catch((err) => console.log(err.message));
    throw e;
  } finally {
    const b = await branch();
    await api('PATCH', `/branches/${b.id}`, { enabledSpecialties: original.enabledSpecialties, abortionCareEnabled: original.abortionCareEnabled, version: b.version }).catch((e) => check('trả lại cấu hình chi nhánh', false, e.message));
    for (const id of tempServices) {
      const item = (await api('GET', '/reference-catalog/EXAM_TYPE?includeInactive=true')).items.find((x) => x.id === id);
      const res = await raw('PATCH', `/reference-catalog/${id}`, { isActive: false, version: item?.version });
      if (!res.ok) console.log(`LƯU Ý  chưa ngưng được dịch vụ kiểm (${res.status})`);
    }
    for (const id of tempUsers) {
      const u = await api('GET', `/users/${id}`).catch(() => null);
      const res = await raw('PATCH', `/users/${id}`, { isActive: false, version: (u?.user ?? u)?.version });
      if (!res.ok) console.log(`LƯU Ý  chưa khoá được tài khoản tạm (${res.status})`);
    }
    await browser.close();
  }
  check('không có lỗi JavaScript', errors.length === 0, errors.slice(0, 3).join(' | '));
  console.log(failed === 0 ? '\nTẤT CẢ ĐẠT' : `\n${failed} MỤC LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('LỖI KỊCH BẢN:', e.message);
  process.exit(2);
});
