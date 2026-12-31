/* global require, process, console, document, window, fetch, crypto, getComputedStyle, innerWidth */
// KIỂM phụ khoa ngoài thai kỳ trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #368, mockup S7): tầm soát cổ tử cung, tránh thai, năm mẫu phiếu thủ thuật, tờ in, thẻ hồ sơ,
// trang Theo dõi phụ khoa, danh mục, từng vai trò, lỗi 500, nhiều cỡ màn hình. Công ty THỬ: đổi loại phòng khám của chi nhánh mặc định rồi trả lại, ngưng dịch vụ và khoá tài khoản tạm khi xong.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/gyn-care-check.cjs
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
const RAW = /COLPOSCOPY|CERVICAL_|CYTOLOGY|HISTOLOGY|IMPLANT|INJECTION|TCU380A\b|ENG_IMPLANT|GRADE\d|TYPE\d|POSITIVE|NEGATIVE|PROCEDURE|SCREENING|CONCURRENT|INTERNAL|_ERROR|Exception|undefined|\bnull\b|NaN|boom/;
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
      const username = `kiemgc.${role.slice(0, 4)}${tag}.${stamp}`;
      const user = await api('POST', '/users', { username, password: PASS, fullName: `KIEMGC ${role}`, displayName: `KIEMGC ${role}`, roleIds: [roles.find((r) => r.name === role).id] });
      tempUsers.push(user.id);
      return { username, id: user.id, token: await signIn(username, PASS) };
    };
    // Mỗi làn kiểm một bác sĩ: một tài khoản chỉ giữ được vài phiên đăng nhập cùng lúc.
    const doctors = [await temp('doctor', 'a'), await temp('doctor', 'b'), await temp('doctor', 'c')];
    const [doctor, nurse, desk] = [doctors[0], await temp('nurse'), await temp('receptionist')];
    const first = async (c) => (await api('GET', `/reference-catalog/${c}`)).items[0];
    const [receptionType, examForm, unit] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('UNIT')];
    const prices = [{ priceTypeCode: 'THUONG', unitCode: unit.code, amount: 100000, effectiveFrom: '2026-01-01' }];
    const names = {};
    const service = {};
    const addService = async (key, name, extra) => {
      names[key] = `KIEMGC ${name} ${stamp}`;
      service[key] = (await api('POST', '/technical-services', { name: names[key], isPerformedInHouse: true, prices, ...extra })).id;
      tempServices.push(service[key]);
    };
    const procedure = (key, name) => addService(key, name, { serviceKind: 'PROCEDURE', procedureForm: key, riskText: `Nguy cơ thử ${key.length}`, adviceText: `Dặn dò thử ${key.length}` });
    await procedure('IUD', 'Đặt vòng tránh thai');
    await procedure('IMPLANT', 'Cấy que tránh thai');
    await procedure('COLPOSCOPY', 'Soi cổ tử cung');
    await procedure('CERVICAL_TREATMENT', 'Đốt điện cổ tử cung');
    await addService('HPV', 'HPV định týp', { serviceKind: 'LAB', resultType: 'NARRATIVE', screeningKind: 'HPV' });
    const VN_NOW = new Date(Date.now() + 7 * 3600e3);
    const ago = (days) => new Date(VN_NOW.getTime() - days * 864e5).toISOString().slice(0, 10);
    const vi = (iso) => iso.split('-').reverse().join('/');
    const newPatient = (name) =>
      api('POST', '/patients', { fullName: `KIEMGC ${name} ${stamp}`, dob: `${VN_NOW.getUTCFullYear() - 34}-01-05`, gender: 'female', phone: phone(), nationalId: '079' + String(Math.floor(100000000 + Math.random() * 899999999)), ethnicity: '1', nationality: 'VNM', address: { street: '12', neighborhood: 'Nguyễn Huệ', province: '29' } });
    const mine = (m, u, b) => api(m, u, b, doctor.token);
    const payAll = async (id, invoiceId) => {
      const bill = await api('GET', `/billing/invoices/${id}${invoiceId ? `?invoiceId=${invoiceId}` : ''}`);
      await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: (bill.invoice ?? bill).version, ...(invoiceId ? { invoiceId } : {}) });
    };
    const examType = (await api('GET', '/reference-catalog/EXAM_TYPE')).items[0];
    /** Lượt khám đang khám của bác sĩ kiểm; `keys` = dịch vụ chỉ định và đã thu tiền. */
    const visitOf = async (by, patient, keys = [], pay = true) => {
      const mine = (m, u, b) => api(m, u, b, by.token);
      const rec = await api('POST', '/reception/direct', {
        isPriority: false, allowsDeferredPayment: true, receptionTypeCode: receptionType.code, examFormCode: examForm.code, specialty: 'obstetric', patientId: patient.id, checkedInAt: new Date().toISOString(), doctorId: by.id,
        services: [{ examTypeCode: examType.code, examTypeName: examType.name, examTypePrice: 150000, quantity: 1 }],
      });
      const id = rec.encounterId ?? rec.id;
      await payAll(id);
      await mine('POST', `/encounters/${id}/start`, { version: (await mine('GET', `/encounters/${id}/consultation`)).encounter.version });
      if (keys.length === 0) return { id };
      const { order } = await mine('PUT', `/encounters/${id}/clinical-orders`, { items: keys.map((k) => ({ performance: 'IN_HOUSE', technicalServiceId: service[k], quantity: 1 })) });
      const invoiceId = order.invoices.find((i) => i.invoiceType === 'PARACLINICAL').invoiceId;
      if (pay) await payAll(id, invoiceId);
      return { id, invoiceId, orderId: order.id, item: Object.fromEntries(keys.map((k) => [k, order.items.find((i) => i.technicalServiceId === service[k]).id])) };
    };
    const people = {};
    const external = (patient, method, outcome, on) => mine('POST', `/patients/${patient.id}/cervical-screenings`, { performedOn: on, place: 'Bệnh viện thử', result: { method, outcome, hpvTypes: [] }, note: '', documentIds: [] });
    const clock = (minutesAgo) => {
      const t = new Date(VN_NOW.getTime() - minutesAgo * 60e3).toISOString();
      return [vi(t.slice(0, 10)), t.slice(11, 16)];
    };
    // ------------------------------------------------------------ Trình duyệt
    people.hue = await newPatient('Hue');
    await external(people.hue, 'HPV', 'POSITIVE', ago(40));
    const open = async (username, width = 1440, height = 900) => {
      const ctx = await browser.newContext({ viewport: { width, height }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh' });
      const p = await ctx.newPage();
      p.setDefaultTimeout(20000);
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
    const has = (all, parts) => parts.every((t) => all.includes(t));
    const { PDFDocument } = require(path.join(__dirname, '..', '..', 'node_modules', '.pnpm', 'pdf-lib@1.17.1', 'node_modules', 'pdf-lib'));
    /** Bấm in rồi chụp đúng tờ máy in nhận được. */
    const printed = async (p, name, click) => {
      await p.evaluate(() => {
        window.__printed = 0;
        window.print = () => (window.__printed += 1);
      });
      await click();
      // Chứng từ chỉ có một khổ giấy thì in thẳng, không hỏi khổ.
      const paper = p.getByRole('dialog', { name: 'Chọn khổ giấy để in' });
      await Promise.race([paper.waitFor(), p.waitForFunction(() => window.__printed > 0)]);
      if (await paper.count()) await paper.getByRole('button', { name: 'In', exact: true }).click();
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
    const noOverflow = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const noRaw = (name, all) => check(`${name}: không lộ mã`, !RAW.test(all), (RAW.exec(all) ?? [''])[0]);
    const fill = async (scope, id, value) => {
      await scope.locator(`#${id}`).fill(value);
      await scope.locator(`#${id}`).press('Tab');
    };
    const at = async (scope, id, minutesAgo) => {
      const [d, t] = clock(minutesAgo);
      await fill(scope, id, d);
      await fill(scope, `${id}-time`, t);
    };
    const radio = (scope, name) => scope.getByRole('radio', { name, exact: true }).check();
    /** Thao tác gắn với một trang; mỗi phần kiểm có phiên trình duyệt riêng nên chạy song song được. */
    const tools = (page, by) => {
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
      const visit = (...args) => visitOf(by, ...args);
      const go = async (id, p = page) => {
        await p.goto(`${WEB}/encounters/${id}`);
        await p.getByText('Chẩn đoán bệnh (ICD-10)').first().waitFor();
        await p.getByRole('region', { name: 'Thủ thuật', exact: true }).waitFor();
      };
      const block = (name, p = page) => p.getByRole('region', { name, exact: true });
      const box = (name, p = page) => p.getByRole('dialog', { name, exact: typeof name === 'string' });
      const slip = (p = page) => box(/^Phiếu thủ thuật/, p);
      const fitsAll = async (name, p = page) => {
        for (const [w, h] of sizes) {
          await p.setViewportSize({ width: w, height: h });
          await p.waitForTimeout(150);
          const wide = await noOverflow(p);
          const d = p.getByRole('dialog');
          const ok = (await d.count()) === 0 || (await d.last().locator('> *').first().evaluate((e) => e.getBoundingClientRect().bottom <= window.innerHeight + 1 && e.scrollWidth <= e.clientWidth + 1));
          check(`${name} vừa màn ${w}`, wide && ok);
        }
        await p.setViewportSize({ width: 1440, height: 900 });
      };
      /** Mở phiếu thủ thuật từ khối ở màn khám. */
      const openSlip = async (p = page) => {
        await button('Mở phiếu thủ thuật', block('Thủ thuật', p)).first().click();
        await slip(p).locator('#pr-start').waitFor();
      };
      const performed = async () => {
        await at(slip(), 'pr-start', 40);
        await at(slip(), 'pr-end', 25);
      };
      const signSlip = async () => {
        await button('Ký phiếu', slip()).click();
        await button('Đính chính', slip()).waitFor();
      };
      return { shot, text, closeFailure, button, pick, visit, go, block, box, slip, fitsAll, openSlip, performed, signSlip };
    };
    /** Ba làn cùng lúc, mỗi làn một bác sĩ chạy lần lượt các phần của mình; UI_AUDIT_ONLY=<tên,…> để chạy lại riêng vài phần. */
    const only = process.env.UI_AUDIT_ONLY?.split(',');
    const run = async (by, names) => {
      const keys = names.filter((k) => !only || only.includes(k));
      if (keys.length === 0) return;
      const page = await open(by.username);
      for (const key of keys) {
        const began = Date.now();
        await parts[key](page, by).catch(async (e) => {
          check(`phần ${key} chạy hết`, false, e.message.slice(0, 700));
          await page.screenshot({ path: path.join(OUT, `hong-${key}.png`) });
        });
        console.log(`(phần ${key}: ${Math.round((Date.now() - began) / 1000)} giây)`);
      }
      await page.context().close();
    };
    const parts = {
      screening: async (page, by) => {
        const { shot, text, closeFailure, button, pick, visit, go, block, box, slip, fitsAll, openSlip } = tools(page, by);
        // (1) Màn khám trống, chỉ định thủ thuật
        const lan = (people.lan = await newPatient('Lan'));
        const lanVisit = await visit(lan);
        await go(lanVisit.id);
        check('màn khám: đủ ba khối, chưa có gì', (await Promise.all(['Tầm soát cổ tử cung', 'Tránh thai', 'Thủ thuật'].map((n) => block(n).innerText()))).every((t) => t.includes('Chưa ghi nhận.')));
        await block('Thủ thuật').scrollIntoViewIfNeeded();
        await shot('01-man-kham-trong');
        await fitsAll('màn khám');
        await button('Chỉ định thủ thuật', block('Thủ thuật')).click();
        const groups = page.getByRole('group', { name: 'Nhóm dịch vụ' }).or(page.getByRole('radiogroup', { name: 'Nhóm dịch vụ' })).or(page.getByRole('tablist', { name: 'Nhóm dịch vụ' }));
        await groups.first().waitFor();
        const orderSearch = page.getByRole('combobox', { name: /dịch vụ/i }).or(page.getByPlaceholder(/dịch vụ/i)).first();
        await orderSearch.click();
        const found = page.getByRole('listbox', { name: 'Kết quả tìm dịch vụ' });
        await found.waitFor();
        check('chỉ định: chọn sẵn nhóm Thủ thuật, bấm ô tìm là thấy danh sách', (await found.innerText()).includes(names.IUD) && !(await found.innerText()).includes(names.HPV), await found.innerText());
        await shot('02-chi-dinh-thu-thuat');
        noRaw('màn chỉ định', await text());

        // (2) Kết quả tầm soát nơi khác, việc tiếp theo, thêm chỉ định soi
        await go(lanVisit.id);
        await button('Xem các lần', block('Tầm soát cổ tử cung')).click();
        await button('Ghi kết quả nơi khác', box('Tầm soát cổ tử cung')).click();
        const ext = box('Kết quả tầm soát nơi khác');
        await button('Lưu', ext).click();
        check('kết quả nơi khác bỏ trống: báo tại ô', has(await ext.innerText(), ['Nhập ngày làm.', 'Nhập nơi làm.', 'Chọn phương pháp.']), await ext.innerText());
        await fill(ext, 'sc-on', vi(ago(20)));
        await fill(ext, 'sc-place', 'Bệnh viện Từ Dũ');
        await pick(ext, 'sc-method', 'HPV');
        await radio(ext, 'Dương tính');
        await ext.locator('#sc-hpv-16').check();
        await ext.locator('input[type=file]').setInputFiles({ name: 'hpv.png', mimeType: 'image/png', buffer: await page.screenshot({ clip: { x: 0, y: 0, width: 400, height: 300 } }) });
        await shot('03-ket-qua-noi-khac');
        noRaw('hộp kết quả nơi khác', await ext.innerText());
        await fitsAll('hộp kết quả nơi khác');
        await failApi(page, /\/cervical-screenings$/, 'POST');
        await Promise.all([page.waitForResponse((r) => /\/cervical-screenings$/.test(r.url())), button('Lưu', ext).click()]);
        await closeFailure();
        check('kết quả nơi khác lỗi 500: giữ dữ liệu, không lộ lỗi thô', (await ext.locator('#sc-place').inputValue()) === 'Bệnh viện Từ Dũ' && !/boom|INTERNAL/.test(await page.locator('body').innerText()));
        await page.unroute(/\/cervical-screenings$/);
        await button('Lưu', ext).click();
        await ext.waitFor({ state: 'detached' });
        const timeline = box('Tầm soát cổ tử cung');
        await timeline.getByText(/chưa xác nhận việc tiếp theo/).waitFor();
        check('dòng thời gian: có lần vừa ghi, nhắc xác nhận', has(await timeline.innerText(), ['Dương tính', '16', 'Bệnh viện Từ Dũ']), await timeline.innerText());
        await shot('04-dong-thoi-gian');
        noRaw('dòng thời gian', await timeline.innerText());
        await fitsAll('dòng thời gian');
        await button('Xác nhận', timeline).click();
        const next = box('Việc tiếp theo');
        await next.waitFor();
        check('việc tiếp theo: chọn sẵn soi cổ tử cung theo gợi ý', (await next.getByRole('radio', { name: 'Soi cổ tử cung', exact: true }).isChecked()) && (await next.locator('#next-due').inputValue()) !== '', await next.innerText());
        await next.locator('#next-order').waitFor();
        await shot('05-viec-tiep-theo');
        await radio(next, 'Dừng tầm soát');
        await button('Xác nhận', next).click();
        check('khác gợi ý: đòi lý do', /Khác gợi ý, ghi lý do/.test(await next.innerText()), await next.innerText());
        await radio(next, 'Soi cổ tử cung');
        await button('Xác nhận', next).click();
        await next.waitFor({ state: 'detached' });
        check('xác nhận xong: hết nhắc', !/chưa xác nhận/.test(await timeline.innerText()), await timeline.innerText());
        const list = await printed(page, 'in-dong-thoi-gian', () => button('In', timeline).click());
        check('in dòng thời gian: 1 trang, đủ cột', list.pages === 1 && has(list.text, [lan.fullName, 'Việc tiếp theo', 'Bệnh viện Từ Dũ']), `${list.pages} ${list.text}`);
        await button('Đóng', timeline).last().click();
        await block('Thủ thuật').getByText('Chờ thu tiền').waitFor();
        check('xác nhận soi: chỉ định vào lượt khám, chờ thu tiền', /soi/i.test(await block('Thủ thuật').innerText()), await block('Thủ thuật').innerText());
        await openSlip();
        check('phiếu chưa thu tiền: chỉ xem, nói rõ', /Chưa thu tiền thủ thuật này/.test(await slip().innerText()) && (await button('Ký phiếu', slip()).count()) === 0, await slip().innerText());
        await button('Đóng', slip()).last().click();
      },
      iud: async (page, by) => {
        const { shot, closeFailure, button, pick, visit, go, block, box, slip, fitsAll, openSlip, performed, signSlip } = tools(page, by);
        // (3) Phiếu đặt vòng: nháp, in cam kết, ký, in phiếu, đính chính
        const mai = await newPatient('Mai');
        const maiVisit = await visit(mai, ['IUD']);
        people.maiSlip = maiVisit.item.IUD;
        await go(maiVisit.id);
        await openSlip();
        check('phiếu mới: nhắc giấy cam kết, chưa in được phiếu', /Chưa tích người bệnh đã ký/.test(await slip().innerText()) && (await button('In phiếu', slip()).isDisabled()));
        await button('Ký phiếu', slip()).click();
        check('ký khi thiếu: nêu số ô còn thiếu, không ký', /Chưa ký được, còn \d+ ô/.test(await slip().innerText()) && (await slip().getByRole('alert').count()) > 0, await slip().innerText());
        await shot('06-dat-vong-thieu');
        await pick(slip(), 'pr-type', 'Vòng TCu-380A');
        await performed();
        await radio(slip(), 'Đặt mới');
        check('hạn thay tự tính 10 năm', (await slip().locator('#pr-expires').inputValue()) === `${vi(ago(0)).slice(0, 6)}${VN_NOW.getUTCFullYear() + 10}`, await slip().locator('#pr-expires').inputValue());
        await fill(slip(), 'pr-lot', 'LO123');
        await pick(slip(), 'pr-position', 'Ngả trước');
        await fill(slip(), 'pr-cavity', '7,5');
        await fill(slip(), 'pr-string', '2');
        await radio(slip(), 'Không');
        await shot('07-dat-vong');
        await fitsAll('phiếu đặt vòng');
        const consent = await printed(page, 'in-cam-ket', () => button('In giấy cam kết', slip()).click());
        check('giấy cam kết: 1 trang, đủ thông tin', consent.pages === 1 && has(consent.text, [mai.fullName, names.IUD, 'Vòng TCu-380A', 'Nguy cơ thử']), `${consent.pages} ${consent.text}`);
        noRaw('giấy cam kết', consent.text);
        await slip().locator('#pr-signed').check();
        await failApi(page, /\/procedures\/[^/]+$/, 'PUT');
        await button('Lưu nháp', slip()).click();
        await closeFailure();
        check('phiếu lỗi 500: giữ dữ liệu, không lộ lỗi thô', (await slip().locator('#pr-lot').inputValue()) === 'LO123' && !/boom|INTERNAL/.test(await page.locator('body').innerText()));
        await page.unroute(/\/procedures\/[^/]+$/);
        await button('Lưu nháp', slip()).click();
        await slip().getByText('Đã lưu nháp').waitFor();
        await signSlip();
        check('đã ký: ô khoá', (await slip().locator('#pr-lot').isDisabled()) && /Đã ký/.test(await slip().innerText()));
        await shot('08-dat-vong-da-ky');
        noRaw('phiếu đặt vòng', await slip().innerText());
        const iudPrint = await printed(page, 'in-dat-vong', () => button('In phiếu', slip()).click());
        check('in phiếu đặt vòng: 1 trang, đủ nội dung', iudPrint.pages === 1 && has(iudPrint.text, [mai.fullName, 'Vòng TCu-380A', 'LO123', 'Dặn dò thử']), `${iudPrint.pages} ${iudPrint.text}`);
        noRaw('tờ phiếu đặt vòng', iudPrint.text);
        await button('Đính chính', slip()).click();
        await fill(slip(), 'pr-string', '3');
        await button('Lưu đính chính', slip()).click();
        check('đính chính thiếu lý do: báo tại ô', /Nhập lý do đính chính/.test(await slip().innerText()));
        await fill(slip(), 'pr-amend-reason', 'Đo lại');
        await button('Lưu đính chính', slip()).click();
        await slip().getByText(/Đã đính chính, lý do: Đo lại/).waitFor();
        check('đính chính xong: giữ nội dung mới', (await slip().locator('#pr-string').inputValue()) === '3');
        await button('Đóng', slip()).last().click();
        await block('Tránh thai').getByText(/Vòng TCu-380A/).waitFor();
        check('ký xong: khối Tránh thai có vòng, phiếu Đã làm', /Hạn thay/.test(await block('Tránh thai').innerText()) && /Đã làm/.test(await block('Thủ thuật').innerText()), await block('Tránh thai').innerText());
        await block('Thủ thuật').scrollIntoViewIfNeeded();
        await shot('09-man-kham-co-du-lieu');
        await button('Ghi biện pháp', block('Tránh thai')).click();
        const birth = box('Tránh thai');
        check('đang có vòng: khoá Ghi mũi tiêm, nói lý do', (await button('Ghi mũi tiêm', birth).isDisabled()) && /ngừng biện pháp này rồi mới ghi mũi tiêm/.test(await birth.innerText()));
        await shot('10-tranh-thai');
        noRaw('hộp tránh thai', await birth.innerText());
      },
      slips: async (page, by) => {
        const { shot, button, pick, visit, go, box, slip, fitsAll, openSlip, performed, signSlip } = tools(page, by);
        // (4) Que cấy, soi cổ tử cung (sinh thiết), điều trị (theo dõi)
        const hue = people.hue;
        for (const [key, name, work, expected] of [
          ['IMPLANT', 'cấy que', async () => {
            await slip().getByRole('group', { name: 'Việc làm' }).getByRole('radio').first().check();
            await slip().locator('#pr-type').click();
            await page.getByRole('option').first().click();
            await pick(slip(), 'pr-site', 'Mặt trong cánh tay trái');
            await pick(slip(), 'pr-anesthesia', 'Gây tê tại chỗ');
            await slip().locator('#pr-palpable').check();
          }, ['Mặt trong cánh tay trái', 'Gây tê tại chỗ']],
          ['COLPOSCOPY', 'soi cổ tử cung', async () => {
            for (const [n, v] of [['Quan sát', 0], ['Ranh giới lát trụ', 0], ['Vùng chuyển tiếp', 0], ['Nhận định', 1]]) await slip().getByRole('group', { name: n }).getByRole('radio').nth(v).check();
            const pic = await slip().locator('div.w-\\[200px\\] svg').first().boundingBox();
            await page.mouse.click(pic.x + pic.width * 0.6, pic.y + pic.height * 0.35);
            check('soi: bấm lên hình thì có dấu', /Bỏ dấu 1/.test(await slip().innerText()));
            await fill(slip(), 'pr-description', 'Vết trắng mỏng');
            await slip().locator('#pr-biopsy').check();
            await fill(slip(), 'pr-biopsy-count', '2');
            await fill(slip(), 'pr-biopsy-sites', '1 giờ, 6 giờ');
          }, ['Vết trắng mỏng', '1 giờ, 6 giờ']],
          ['CERVICAL_TREATMENT', 'điều trị cổ tử cung', async () => {
            await slip().locator('#pr-method').click();
            await page.getByRole('option').first().click();
            await pick(slip(), 'pr-indication', 'CIN 2');
            await pick(slip(), 'pr-anesthesia', 'Gây tê tại chỗ');
            await fill(slip(), 'pr-description', 'Đốt sạch tổn thương');
          }, ['CIN 2', 'Đốt sạch tổn thương']],
        ]) {
          const v = await visit(hue, [key]);
          await go(v.id);
          await openSlip();
          await slip().locator('#pr-signed').check();
          await performed();
          await work();
          await slip().getByRole('group', { name: 'Tai biến' }).getByRole('radio').first().check();
          await shot(`11-${key}`);
          noRaw(`phiếu ${name}`, await slip().innerText());
          if (key !== 'IMPLANT') await fitsAll(`phiếu ${name}`);
          if (key === 'CERVICAL_TREATMENT') {
            check('phiếu chưa lưu: chưa ghi theo dõi, nói rõ', /Lưu phiếu có giờ bắt đầu trước/.test(await slip().innerText()) && (await button('Thêm lần theo dõi', slip()).count()) === 0);
            await button('Lưu nháp', slip()).click();
            await button('Thêm lần theo dõi', slip()).click();
            const ob = box('Thêm lần theo dõi');
            await fill(ob, 'pr-ob-pulse', '80');
            await fill(ob, 'pr-ob-sys', '118');
            await fill(ob, 'pr-ob-dia', '76');
            await ob.locator('#pr-ob-bleeding').click();
            await page.getByRole('option').first().click();
            await shot('12-theo-doi');
            await button('Lưu', ob).click();
            await ob.waitFor({ state: 'detached' });
            await slip().getByText('118/76').waitFor();
            check('thêm lần theo dõi không mất phần đang nhập', (await slip().locator('#pr-description').inputValue()) === 'Đốt sạch tổn thương');
          }
          await signSlip();
          const sheet = await printed(page, `in-${key}`, () => button('In phiếu', slip()).click());
          check(`in phiếu ${name}: 1 trang, đủ nội dung`, sheet.pages === 1 && has(sheet.text, [hue.fullName, ...expected]), `${sheet.pages} ${sheet.text}`);
          noRaw(`tờ phiếu ${name}`, sheet.text);
          await button('Đóng', slip()).last().click();
        }
        const care = await mine('GET', `/patients/${hue.id}/gyn-care`);
        check('soi và điều trị tự lên dòng thời gian tầm soát', ['COLPOSCOPY', 'TREATMENT'].every((m) => care.screenings.some((s) => s.method === m)), JSON.stringify(care.screenings.map((s) => s.method)));
      },
      injection: async (page, by) => {
        const { shot, button, pick, visit, go, block, box, fitsAll } = tools(page, by);
        // (5) Mũi tiêm, trễ quá mức, biện pháp nơi khác, ngừng
        const nga = await newPatient('Nga');
        const ngaVisit = await visit(nga);
        const start = ago(150);
        const due = ago(60);
        await api('POST', `/patients/${nga.id}/contraceptive-injections`, { encounterId: null, typeCode: 'DMPA', supply: { drugId: null, drugName: '', lotNumber: 'L1', lotExpiresOn: null }, site: '', injectedAt: `${start}T03:00:00.000Z`, injectorId: nurse.id, nextOn: due, observed: true, exclusion: null, counseled: false, pregnancyReason: '' }, nurse.token);
        const np = await open(nurse.username);
        await np.goto(`${WEB}/encounters/${ngaVisit.id}`);
        await block('Tránh thai', np).waitFor();
        check('điều dưỡng: thấy khối, không có nút của bác sĩ', (await button('Xác nhận việc tiếp theo', np).count()) === 0 && /trễ quá mức/.test(await block('Tránh thai', np).innerText()), await block('Tránh thai', np).innerText());
        await button('Ghi biện pháp', block('Tránh thai', np)).click();
        check('điều dưỡng: không ghi được biện pháp nơi khác', (await button('Ghi biện pháp', np.getByRole('dialog').last()).count()) === 0);
        await button('Ghi mũi tiêm', box('Tránh thai', np)).click();
        const shotBox = box('Mũi tiêm tránh thai', np);
        check('mũi trễ quá mức: cảnh báo và hỏi căn cứ', /trễ 60 ngày/.test(await shotBox.innerText()) && (await shotBox.locator('#inj-exclusion').count()) === 1, await shotBox.innerText());
        await button('Lưu', shotBox).click();
        check('mũi trễ thiếu căn cứ: không lưu', /Chọn căn cứ/.test(await shotBox.innerText()));
        await shotBox.locator('#inj-exclusion').click();
        await np.getByRole('option').first().click();
        await fill(shotBox, 'inj-lot', 'L2');
        await pick(shotBox, 'inj-site', 'Mông trái', np).catch(async () => { await np.getByRole('option').first().click(); });
        await shotBox.locator('#inj-counseled').check();
        await shot('13-mui-tiem', np);
        noRaw('hộp mũi tiêm', await shotBox.innerText());
        await fitsAll('hộp mũi tiêm', np);
        await button('Lưu', shotBox).click();
        await shotBox.waitFor({ state: 'detached' });
        await box('Tránh thai', np).getByText(/lô L2/).waitFor();
        check('ghi mũi xong: mũi trước xuống phần Đã dùng', /Đã tiêm mũi sau/.test(await box('Tránh thai', np).innerText()), await box('Tránh thai', np).innerText());
        await shot('14-sau-mui-tiem', np);
        await go(ngaVisit.id);
        await button('Ghi biện pháp', block('Tránh thai')).click();
        const birth = box('Tránh thai');
        await button('Ngừng dùng', birth).click();
        await fill(box('Ngừng biện pháp'), 'stop-reason', 'Muốn có thai');
        await button('Lưu', box('Ngừng biện pháp')).click();
        await box('Ngừng biện pháp').waitFor({ state: 'detached' });
        await button('Ghi biện pháp', birth).click();
        const other = page.locator('#ext-type').locator('xpath=ancestor::*[@role="dialog"][1]');
        await pick(other, 'ext-type', 'Vòng TCu-380A');
        await fill(other, 'ext-start', vi(ago(0)));
        await fill(other, 'ext-place', 'Trạm y tế');
        await shot('15-noi-khac');
        noRaw('hộp biện pháp nơi khác', await other.innerText());
        await button('Lưu', other).click();
        await other.waitFor({ state: 'detached' });
        check('biện pháp nơi khác thành biện pháp đang dùng', has(await birth.innerText(), ['Vòng TCu-380A', 'Trạm y tế', 'Muốn có thai']), await birth.innerText());
      },
      pregnant: async (page, by) => {
        const { shot, button, visit, go, block, slip } = tools(page, by);
        // (6) Đang mang thai: chặn đặt vòng, soi thì phải ghi lý do
        const thu = await newPatient('Thu');
        await mine('POST', `/patients/${thu.id}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ thử', openedOn: ago(0), dating: { method: 'LMP', referenceOn: ago(60), referenceDays: null, embryoDay: null } });
        const thuVisit = await visit(thu, ['IUD', 'COLPOSCOPY']);
        await go(thuVisit.id);
        const rowOf = (key) => block('Thủ thuật').locator('div.flex-wrap', { hasText: names[key] });
        await button('Mở phiếu thủ thuật', rowOf('IUD')).click();
        await slip().locator('#pr-start').waitFor();
        check('mang thai: chặn đặt vòng', (await button('Ký phiếu', slip()).isDisabled()) && /thai/.test(await slip().getByRole('alert').first().innerText()), await slip().innerText());
        await shot('16-mang-thai-chan');
        await button('Đóng', slip()).last().click();
        await button('Mở phiếu thủ thuật', rowOf('COLPOSCOPY')).click();
        await slip().locator('#pr-override').waitFor();
        check('mang thai: soi thì đòi lý do vẫn làm', true);
        await shot('17-mang-thai-soi');
        await button('Đóng', slip()).last().click();
      },
      result: async (page, by) => {
        const { shot, text, visit, fitsAll } = tools(page, by);
        // (7) Kết quả HPV nhập ở Kết quả cận lâm sàng
        const yen = await newPatient('Yen');
        const yenVisit = await visit(yen, ['HPV']);
        const { state } = await api('POST', `/paraclinical/lab/orders/${yenVisit.orderId}/specimen-collection/open`, {}, nurse.token);
        await api('POST', '/paraclinical/lab/specimen-tubes/collect', { tubes: state.tubes.map((x) => ({ tubeId: x.id, via: 'MANUAL' })) }, nurse.token);
        await page.goto(`${WEB}/paraclinical/lab/items/${yenVisit.item.HPV}`);
        const classify = page.getByRole('region', { name: 'Phân loại tầm soát' });
        await classify.waitFor();
        await page.locator(`#pr-desc-${yenVisit.item.HPV}`).fill('HPV định týp');
        await page.locator(`#pr-concl-${yenVisit.item.HPV}`).fill('Âm tính');
        await page.getByRole('button', { name: /Duyệt/ }).last().click();
        await page.waitForTimeout(500);
        check('duyệt thiếu phân loại: báo tại ô, không duyệt', (await classify.getByRole('alert').count()) === 1, await classify.innerText());
        await radio(classify, 'Âm tính');
        await page.getByText(/Gợi ý sau khi duyệt/).waitFor();
        await shot('18-ket-qua-hpv');
        noRaw('màn kết quả HPV', await text());
        await fitsAll('màn kết quả');
        await page.getByRole('button', { name: /Duyệt/ }).last().click();
        let yenCare = { screenings: [] };
        for (let i = 0; i < 20 && yenCare.screenings.length === 0; i++) {
          await page.waitForTimeout(500);
          yenCare = await mine('GET', `/patients/${yen.id}/gyn-care`);
        }
        check('duyệt xong: tự lên dòng thời gian', yenCare.screenings.length === 1 && yenCare.screenings[0].outcome === 'NEGATIVE', JSON.stringify(yenCare.screenings));
      },
      catalog: async (page, by) => {
        const { shot, text, button, pick, box } = tools(page, by);
        // (10) Danh mục và mẫu in của quản trị
        const ap = page;
        await ap.goto(`${WEB}/admin/catalog-clinical`);
        await ap.getByRole('button', { name: 'Loại tránh thai' }).or(ap.getByRole('tab', { name: 'Loại tránh thai' })).first().click();
        await ap.getByText('DMPA 150 mg').first().waitFor();
        await shot('24-loai-tranh-thai', ap);
        noRaw('danh mục loại tránh thai', await text(ap));
        await button('Xem', ap).first().click();
        check('loại đi kèm: chỉ xem', (await ap.locator('#ct-name').isDisabled()) && (await button('Lưu', ap).count()) === 0);
        await button('Đóng', ap).last().click();
        await button('Thêm loại', ap).click();
        await button('Lưu', ap).click();
        check('thêm loại bỏ trống: báo tại ô', has(await box('Thêm loại tránh thai', ap).innerText(), ['Nhập tên loại.', 'Chọn nhóm.', 'Nhập thời hạn.']));
        await shot('25-them-loai', ap);
        await button('Đóng', ap).last().click();
        await ap.goto(`${WEB}/admin/catalog-paraclinical`);
        await ap.getByRole('button', { name: /Thêm dịch vụ/ }).first().click();
        await ap.getByText('Ghi ở phiếu thủ thuật').click();
        await pick(ap, 'ts-procedure-form', 'Soi, sinh thiết cổ tử cung', ap);
        check('dịch vụ thủ thuật: điền sẵn nguy cơ và dặn dò', (await ap.locator('#ts-risk').inputValue()).length > 10 && (await ap.locator('#ts-advice').inputValue()).length > 10);
        await ap.locator('#ts-risk').scrollIntoViewIfNeeded();
        await shot('26-dich-vu-thu-thuat', ap);
        await ap.goto(`${WEB}/admin/print-templates`);
        await ap.getByText(/Phiếu thủ thuật/).first().click();
        await ap.waitForTimeout(800);
        noRaw('mẫu in phiếu thủ thuật', await text(ap));
        await shot('27-mau-in-phieu', ap);
        await ap.getByText(/cam kết.*thủ thuật/i).first().click();
        await ap.waitForTimeout(800);
        await shot('28-mau-in-cam-ket', ap);
      },
      follow: async (page, by) => {
        const { shot, text, button, box, fitsAll } = tools(page, by);
        // (8) Hồ sơ người bệnh: bác sĩ và lễ tân
        const { hue, lan, maiSlip } = people;
        const [latest] = (await mine('GET', `/patients/${hue.id}/gyn-care`)).screenings;
        await mine('PUT', `/cervical-screenings/${latest.id}/next-step`, { version: latest.version, action: 'HPV', dueOn: ago(0), reason: 'Hẹn gần để kiểm' });
        await page.goto(`${WEB}/patients/${hue.id}`);
        const profile = (p) => p.getByRole('region', { name: 'Phụ khoa', exact: true });
        await profile(page).waitFor();
        await profile(page).scrollIntoViewIfNeeded();
        check('hồ sơ, bác sĩ: đủ bốn dòng', has(await profile(page).innerText(), ['Tầm soát gần nhất', 'Việc tiếp theo', 'Tránh thai', 'Thủ thuật']), await profile(page).innerText());
        await shot('19-ho-so-bac-si');
        const dp = await open(desk.username);
        await dp.goto(`${WEB}/patients/${hue.id}`);
        await profile(dp).waitFor();
        const deskText = await text(dp);
        check('hồ sơ, lễ tân: chỉ ngày cần hẹn', /Đến hạn khám phụ khoa/.test(await profile(dp).innerText()) && !/HPV|tầm soát|tránh thai|que cấy|soi cổ/i.test(deskText), (/.{30}(HPV|tầm soát|tránh thai|que cấy|soi cổ).{20}/is.exec(deskText) ?? [''])[0]);
        await profile(dp).scrollIntoViewIfNeeded();
        await shot('20-ho-so-le-tan', dp);

        // (9) Trang Theo dõi phụ khoa
        await external(lan, 'CYTOLOGY', 'HSIL', ago(1));
        await page.goto(`${WEB}/gyn-follow-ups`);
        const table = page.getByRole('table', { name: 'Theo dõi phụ khoa' }).or(page.locator('table'));
        await page.getByRole('button', { name: /^Bất thường/ }).or(page.getByRole('radio', { name: /^Bất thường/ })).or(page.getByRole('tab', { name: /^Bất thường/ })).first().click();
        await page.getByLabel('Tìm tên, mã, số điện thoại').fill(lan.fullName);
        await table.first().getByText(lan.fullName).waitFor();
        check('theo dõi: người bất thường chưa làm tiếp có trong nhóm', /Chưa gọi/.test(await table.first().innerText()), await table.first().innerText());
        noRaw('trang theo dõi', await text());
        await shot('21-theo-doi');
        await fitsAll('trang theo dõi');
        const [excel] = await Promise.all([page.waitForEvent('download'), button('Xuất Excel').click()]);
        check('xuất Excel tải được tệp', /\.xlsx$/.test(excel.suggestedFilename()), excel.suggestedFilename());
        await page.evaluate(() => {
          window.__printed = 0;
          window.print = () => (window.__printed += 1);
        });
        await button('In').click();
        await page.waitForFunction(() => window.__printed > 0);
        const sheet = (await page.locator('.print-area').allTextContents()).join('\n');
        check('in danh sách theo dõi: có người bệnh và tiêu đề', has(sheet, [lan.fullName, 'Theo dõi phụ khoa', 'Bất thường']), sheet);
        fs.writeFileSync(path.join(OUT, 'in-theo-doi.pdf'), await page.pdf({ preferCSSPageSize: true, printBackground: true }));
        await dp.goto(`${WEB}/gyn-follow-ups`);
        await button('Tất cả', dp).or(dp.getByRole('radio', { name: /^Tất cả/ })).or(dp.getByRole('button', { name: /^Tất cả/ })).or(dp.getByRole('tab', { name: /^Tất cả/ })).first().click();
        await dp.getByLabel('Tìm tên, mã, số điện thoại').fill(hue.fullName);
        await dp.getByText(hue.fullName).first().waitFor();
        const deskList = await text(dp);
        check('theo dõi, lễ tân: không thấy vì việc gì', /Đến hạn khám phụ khoa/.test(deskList) && !/HPV|tầm soát|tránh thai|bất thường|vòng|tiêm/i.test(deskList), deskList);
        await shot('22-theo-doi-le-tan', dp);
        const hueRow = dp.locator('tbody tr', { hasText: hue.fullName });
        await button('Ghi đã gọi', hueRow).click();
        await box('Ghi cuộc gọi', dp).getByRole('radio').first().check();
        await box('Ghi cuộc gọi', dp).getByRole('button', { name: /Lưu/ }).click();
        await box('Ghi cuộc gọi', dp).waitFor({ state: 'detached' });
        await hueRow.getByText('Chưa gọi').waitFor({ state: 'detached' });
        check('ghi đã gọi: cột Đã gọi đổi', /KIEMGC receptionist/.test(await hueRow.innerText()), await hueRow.innerText());
        await page.route(/\/api\/v1\/gyn-follow-ups/, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL","message":"boom"}}' }));
        await page.goto(`${WEB}/gyn-follow-ups?tab=tranh-thai`);
        await page.getByRole('button', { name: /Thử lại|Tải lại/ }).first().waitFor({ timeout: 30000 });
        check('trang theo dõi lỗi 500: có thông báo và nút thử lại', !/boom|INTERNAL/.test(await page.locator('body').innerText()));
        await shot('23-theo-doi-loi');
        await page.unroute(/\/api\/v1\/gyn-follow-ups/);

        // (11) Máy chủ chặn đúng vai trò
        const codes = {};
        for (const [name, u] of Object.entries({ nurse, desk }))
          codes[name] = [
            (await raw('GET', `/patients/${hue.id}/gyn-care`, undefined, u.token)).status,
            (await raw('POST', `/patients/${hue.id}/cervical-screenings`, { performedOn: ago(1), place: 'x', result: { method: 'HPV', outcome: 'NEGATIVE', hpvTypes: [] }, note: '', documentIds: [] }, u.token)).status,
            (await raw('GET', `/procedures/${maiSlip}`, undefined, u.token)).status,
          ];
        check('lễ tân bị chặn đọc, điều dưỡng bị chặn ghi kết quả', codes.desk.join() === '403,403,403' && codes.nurse.join() === '200,403,200', JSON.stringify(codes));
      },
    };
    await Promise.all([run(doctors[0], ['screening', 'injection']), run(doctors[1], ['slips', 'pregnant']), run(doctors[2], ['iud', 'result']), run({ username: USER }, ['catalog'])]);
    // Đọc dữ liệu các phần trên vừa ghi.
    await run(doctors[0], ['follow']);
  } finally {
    await setSpecialties(original.enabledSpecialties);
    for (const id of tempServices) {
      const s = await api('GET', `/technical-services/${id}`).catch(() => null);
      const res = await raw('PATCH', `/technical-services/${id}`, { isActive: false, version: s?.version ?? s?.item?.version });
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
