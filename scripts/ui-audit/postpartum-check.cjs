/* global require, process, console, document, window, fetch, crypto, innerWidth, Buffer */
// KIỂM khám sau sinh và báo cáo Sản phụ khoa trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #370, mockup S9): phiếu, sàng lọc, sinh nơi khác, quá hạn, tránh thai, danh sách Sau sinh,
// mốc, cấu hình, hồ sơ bệnh nhân, bốn báo cáo, tờ in, từng vai trò, lỗi 500, nhiều cỡ màn hình. Công ty THỬ: đổi loại phòng khám của chi nhánh mặc định rồi trả lại; khoá tài khoản tạm khi xong.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> [CASE=exam,screening,entry,lists,reports] node scripts/ui-audit/postpartum-check.cjs
const fs = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const { UI_AUDIT_WEB: WEB, UI_AUDIT_TENANT: TENANT, UI_AUDIT_OUT: OUT } = process.env;
if (!WEB || !TENANT || !OUT) {
  console.error('Thiếu UI_AUDIT_WEB, UI_AUDIT_TENANT hoặc UI_AUDIT_OUT');
  process.exit(2);
}
const ONLY = process.env.CASE?.split(',');
const USER = process.env.UI_AUDIT_USER || 'dev.admin';
const PASS = process.env.UI_AUDIT_PASS || 'Dev@12345';
fs.mkdirSync(OUT, { recursive: true });

let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${!ok && detail ? '  → ' + String(detail).slice(0, 500) : ''}`);
}
const stamp = Date.now() % 1000000;
const RAW = /POSTPARTUM|OBGYN|INTERNAL|_ERROR|Exception|undefined|\bnull\b|NaN|boom|CESAREAN|COMBINED_PILL/;
const flat = (s) => s.replace(/[\s\u00a0]+/g, ' ');
const up = (s) => s.toLocaleUpperCase('vi-VN');
const has = (all, parts) => parts.every((t) => up(all).includes(up(t)));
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
  const { epdsWatchFrom, epdsHighFrom } = await api('GET', '/clinic-settings');
  const tempUsers = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const errors = [];
  const lane = new AsyncLocalStorage();
  try {
    // ------------------------------------------------------------ Dữ liệu
    await setSpecialties(['general', 'obstetric']);
    const roles = (await api('GET', '/roles')).items;
    const temp = async (role, tag = '') => {
      const username = `kiemss.${role.slice(0, 4)}${tag}.${stamp}`;
      const user = await api('POST', '/users', { username, password: PASS, fullName: `KIEMSS ${role}${tag}`, displayName: `KIEMSS ${role}${tag}`, roleIds: [roles.find((r) => r.name === role).id], branchIds: [original.id] });
      tempUsers.push(user.id);
      return { username, id: user.id, token: await signIn(username, PASS) };
    };
    const [doctor, doctor2, nurse, desk, boss, boss2] = await Promise.all([temp('doctor', 'a'), temp('doctor', 'b'), temp('nurse'), temp('receptionist'), temp('clinic_admin', 'a'), temp('clinic_admin', 'b')]);
    const first = async (c) => (await api('GET', `/reference-catalog/${c}`)).items[0];
    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const VN_NOW = new Date(Date.now() + 7 * 3600e3);
    const ago = (days) => new Date(VN_NOW.getTime() - days * 864e5).toISOString().slice(0, 10);
    const vi = (iso) => iso.split('-').reverse().join('/');
    const newPatient = (name) => api('POST', '/patients', { fullName: `KIEMSS ${name} ${stamp}`, dob: `${VN_NOW.getUTCFullYear() - 29}-01-05`, gender: 'female', phone: phone(), nationalId: '079' + String(Math.floor(100000000 + Math.random() * 899999999)), ethnicity: '1', nationality: 'VN' });
    const lastOf = (list) => list.items[0];
    const openPregnancy = async (name, days = 200) => {
      const p = await newPatient(name);
      const list = await api('POST', `/patients/${p.id}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ', openedOn: ago(days), dating: { method: 'LMP', referenceOn: ago(days), referenceDays: null, embryoDay: null } }, doctor.token);
      return { patient: p, episode: lastOf(list) };
    };
    const delivered = async (name, days, infants = [{ weightGram: 3150, living: true }]) => {
      let { patient, episode } = await openPregnancy(name, days + 275);
      if (infants.length > 1) episode = lastOf(await api('POST', `/patients/${patient.id}/care-episodes/${episode.id}/pregnancy`, { fetusCount: infants.length, fetusNames: ['Thai A', 'Thai B'], chorionicity: 'DCDA', note: '', version: episode.version }, doctor.token));
      episode = lastOf(await api('POST', `/patients/${patient.id}/care-episodes/${episode.id}/close`, { outcome: 'TERM', closedOn: ago(days), deliveryMethod: 'CESAREAN', birthPlace: 'Bệnh viện khác', infants, version: episode.version }, doctor.token));
      return { ...patient, episode };
    };
    const visit = async (patient, { start = true, by = doctor } = {}) => {
      const rec = await api('POST', '/reception/direct', {
        isPriority: false, allowsDeferredPayment: true, receptionTypeCode: receptionType.code, examFormCode: examForm.code, specialty: 'obstetric', patientId: patient.id, checkedInAt: new Date().toISOString(), doctorId: by.id,
        services: [{ examTypeCode: examType.code, examTypeName: examType.name, examTypePrice: examType.price ?? 100000, quantity: 1 }],
      });
      const id = rec.encounterId ?? rec.id;
      if (start) await api('POST', `/encounters/${id}/start`, { version: (await api('GET', `/encounters/${id}/consultation`, undefined, by.token)).encounter.version }, by.token);
      return id;
    };
    const vitals = (id, extra = {}) => api('POST', `/reception/encounters/${id}/vital-signs`, { temperatureC: 36.8, bpSystolic: 115, bpDiastolic: 75, weightGram: 56000, ...extra }, nurse.token);

    // ------------------------------------------------------------ Trình duyệt
    const open = async (username, width = 1440, height = 900) => {
      const ctx = await browser.newContext({ viewport: { width, height }, locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh', acceptDownloads: true });
      const p = await ctx.newPage();
      lane.getStore()?.push(p);
      p.setDefaultTimeout(20000);
      p.on('pageerror', (e) => errors.push(e.message));
      p.on('console', (m) => m.type() === 'error' && /validateDOMNesting|unique "key"|cannot contain a nested|uncontrolled/.test(m.text()) && errors.push(m.text().slice(0, 200)));
      await p.route('**/config.json', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
      await p.goto(`${WEB}/login`);
      await p.fill('#username', username);
      await p.fill('#password', PASS);
      await p.press('#password', 'Enter');
      await p.waitForURL((u) => !u.pathname.startsWith('/login'));
      return tools(p);
    };
    const { PDFDocument } = require(path.join(__dirname, '..', '..', 'node_modules', '.pnpm', 'pdf-lib@1.17.1', 'node_modules', 'pdf-lib'));
    const tools = (page) => {
      const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });
      const text = async (scope = page.locator('main').first()) => flat(await scope.innerText());
      const button = (name, scope = page) => scope.getByRole('button', { name, exact: typeof name === 'string' });
      const box = (name) => page.getByRole('dialog', { name, exact: typeof name === 'string' });
      const radio = (group, name, scope = page) => scope.getByRole('group', { name: group }).getByLabel(name, { exact: true }).check();
      const pick = async (id, name, scope = page) => {
        await scope.locator(`#${id}`).click();
        await page.getByRole('option', { name, exact: typeof name === 'string' }).first().click();
      };
      const printed = async (name, click, pages = 1) => {
        await page.evaluate(() => {
          window.__printed = 0;
          window.print = () => (window.__printed += 1);
        });
        await click();
        const paper = page.getByRole('dialog', { name: 'Chọn khổ giấy để in' });
        await Promise.race([paper.waitFor(), page.waitForFunction(() => window.__printed > 0)]).catch(() => undefined);
        if (await paper.count()) await paper.getByRole('button', { name: 'In', exact: true }).click();
        await page.waitForFunction(() => window.__printed > 0);
        const areas = await page.locator('.print-area').allTextContents();
        await page.emulateMedia({ media: 'print' });
        const spot = await page.locator('.print-area').first().evaluate((e) => {
          const r = e.getBoundingClientRect();
          return [Math.round(r.left + window.scrollX), Math.round(r.top + window.scrollY)];
        });
        const bytes = await page.pdf({ preferCSSPageSize: true, printBackground: true });
        await page.emulateMedia({ media: null });
        fs.writeFileSync(path.join(OUT, `${name}.pdf`), bytes);
        const all = flat(areas.join('\n'));
        const count = (await PDFDocument.load(bytes)).getPageCount();
        check(`in ${name}: một tờ, đúng góc trang, không lộ mã`, areas.length === 1 && spot.every((n) => Math.abs(n) <= 1) && count <= pages && !RAW.test(all), `${areas.length} tờ, ${count} trang, ${spot.join()} ${(RAW.exec(all) ?? [''])[0]}`);
        return all;
      };
      const fits = async (name) => {
        for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1440]]) {
          await page.setViewportSize({ width: w, height: h });
          await page.waitForTimeout(150);
          const wide = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
          const d = page.getByRole('dialog');
          const ok = (await d.count()) === 0 || (await d.last().locator('> *').first().evaluate((e) => e.getBoundingClientRect().bottom <= window.innerHeight + 1 && e.scrollWidth <= e.clientWidth + 1));
          check(`${name} vừa màn ${w}`, wide && ok);
        }
        await page.setViewportSize({ width: 1440, height: 900 });
      };
      const fail = (url, method) => page.route(url, (r) => (r.request().method() === method ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL","message":"boom"}}' }) : r.fallback()));
      const closeFailure = async () => {
        const dlg = box(/Hệ thống đang gặp sự cố|Hệ thống tạm thời chưa dùng được|Chưa kết nối được máy chủ/);
        await page.waitForTimeout(400);
        if (await dlg.count()) await button('Đóng', dlg).last().click();
      };
      const noRaw = async (name) => {
        const all = await page.locator('body').innerText();
        check(`${name}: không lộ mã`, !RAW.test(all), (RAW.exec(all) ?? [''])[0]);
      };
      const download = async (click) => (await Promise.all([page.waitForEvent('download'), click()]))[0].suggestedFilename();
      return { page, shot, text, button, box, radio, pick, printed, fits, fail, closeFailure, noRaw, download };
    };
    const gone = (l) => l.waitFor({ state: 'detached' });
    const EXAM = 'Phiếu khám sau sinh';

    const cases = {
      /** Phiếu khám: thanh hồ sơ, ghi, lỗi, dấu hiệu nguy hiểm, chuyển tuyến, in, sinh đôi, hoàn tất, đính chính. */
      exam: async () => {
        const mother = await delivered('Mẹ một', 38);
        const id = await visit(mother);
        await vitals(id);
        const t = await open(doctor.username);
        const { page, shot, text, button, box, radio, printed, fits, fail, closeFailure, noRaw } = t;
        await page.goto(`${WEB}/encounters/${id}`);
        const block = page.getByRole('region', { name: 'Khám sau sinh' });
        await block.waitFor();
        const bar = await text(page.locator('body'));
        check('thanh hồ sơ: Đã sinh, Cách sinh, Bé', has(bar, ['Đã sinh', vi(ago(38)), 'Sau sinh 5 tuần 3 ngày', 'Cách sinh', 'Sinh mổ', '1 bé', '3.150 g']), bar.slice(0, 600));
        check('ẩn các khối khám thai', !/Phiếu khám thai|Mốc khám thai|Siêu âm thai/.test(bar), (/Phiếu khám thai|Mốc khám thai|Siêu âm thai/.exec(bar) ?? [])[0]);
        check('khối chưa ghi: nêu việc điều dưỡng đã làm', has(await text(block), ['Lần khám 6 tuần', 'Đã ghi sinh hiệu', 'Chưa ghi']), await text(block));
        await block.scrollIntoViewIfNeeded();
        await shot('01-chua-ghi');
        await button('Ghi phiếu khám', block).click();
        const dlg = box(EXAM);
        await dlg.waitFor();
        check('hộp phiếu: đủ phần, sinh hiệu đọc sẵn', has(await text(dlg), ['Mẹ', '36,8 °C', '115/75', '56 kg', 'Co hồi tử cung', 'Sản dịch', 'Vết mổ', 'Vú và sữa', 'Nuôi con', 'Bé', 'Bú', 'Rốn', 'Vàng da', 'Tâm lý', 'Chưa hỏi.', 'Kết luận', 'Tư vấn tránh thai', 'Hẹn khám lại']) && !(await text(dlg)).includes('Hướng xử trí'), await text(dlg));
        await fits('Hộp phiếu');
        await button('Lưu phiếu', dlg).click();
        check('thiếu kết luận thì báo tại ô', (await text(dlg)).includes('Nhập kết luận.'));
        await radio('Co hồi tử cung', 'Không sờ thấy trên vệ', dlg);
        await radio('Sản dịch', 'Hôi', dlg);
        await radio('Vết mổ', 'Khô, liền', dlg);
        await radio('Vú và sữa', 'Bình thường', dlg);
        await radio('Nuôi con', 'Bú mẹ hoàn toàn', dlg);
        await dlg.locator('#pp-weight-0').fill('4900');
        await radio('Bú', 'Tốt', dlg);
        await radio('Rốn', 'Rụng, khô', dlg);
        await radio('Vàng da', 'Không', dlg);
        check('sản dịch hôi: báo ngay và hiện Hướng xử trí', has(await text(dlg), ['Cần xử trí: sản dịch hôi.', 'Hướng xử trí', 'Chuyển tuyến']));
        await dlg.locator('#pp-conclusion').fill('Nghi nhiễm trùng hậu sản');
        await radio('Tư vấn tránh thai', 'Đã tư vấn', dlg);
        await shot('02-phieu');
        await fail(/\/postpartum-exam$/, 'PUT');
        await button('Lưu phiếu', dlg).click();
        await page.waitForTimeout(800);
        await closeFailure();
        check('lưu lỗi 500: giữ dữ liệu, có thông báo', (await dlg.locator('#pp-conclusion').inputValue()) === 'Nghi nhiễm trùng hậu sản' && /Không lưu được|thử lại|sự cố/i.test(await text(dlg)), (await text(dlg)).slice(0, 300));
        await noRaw('Lưu lỗi');
        await page.unroute(/\/postpartum-exam$/);
        await dlg.locator('#pp-conclusion').press('Tab');
        await button('Lưu phiếu', dlg).click();
        await gone(dlg);
        check('lưu nháp khi chưa có hướng xử trí: khối nhắc cần xử trí', has(await text(block), ['Cần xử trí: sản dịch hôi.', 'Sản dịch hôi'.slice(1)]), await text(block));
        // Thiếu hướng xử trí thì máy chủ không cho hoàn tất.
        const note = (content) => ({ content });
        await api('PUT', `/encounters/${id}/clinical-note`, { reasonForVisit: note('Khám sau sinh'), illnessProgress: note(''), preliminaryDiagnosis: note('Hậu sản'), generalExam: note(''), regionalExam: note(''), plan: note('') }, doctor.token);
        await api('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'O85', type: 'PRIMARY' }] }, doctor.token).catch(() => api('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'A00.0', type: 'PRIMARY' }] }, doctor.token));
        const version = async () => (await api('GET', `/encounters/${id}/consultation`, undefined, doctor.token)).encounter.version;
        check('máy chủ chặn hoàn tất khi chưa ghi hướng xử trí', (await raw('POST', `/encounters/${id}/complete`, { version: await version() }, doctor.token)).status === 409);
        await button('Sửa phiếu khám', block).click();
        await dlg.waitFor();
        await radio('Hướng xử trí', 'Chuyển tuyến', dlg);
        await dlg.locator('#pp-action-note').fill('Chuyển bệnh viện phụ sản vì nghi nhiễm trùng');
        await shot('03-chuyen-tuyen');
        const transfer = await printed('giay-chuyen-tuyen', () => button('Lưu và in giấy chuyển tuyến', dlg).click());
        check('giấy chuyển tuyến đủ nội dung', has(transfer.toLocaleUpperCase('vi-VN'), ['GIẤY CHUYỂN TUYẾN', mother.fullName.toLocaleUpperCase('vi-VN'), 'SẢN DỊCH HÔI', 'CHUYỂN BỆNH VIỆN PHỤ SẢN', 'NƠI CHUYỂN ĐẾN']), transfer);
        await gone(dlg);
        const sheet = await printed('phieu-kham', () => button('In phiếu', block).click(), 2);
        check('phiếu in: đủ phần, có lời dặn, không có điểm trầm cảm', has(sheet, ['Lần sinh', 'Sinh mổ', 'Bé', '4.900 g', 'Đến khám ngay khi']) && !/EPDS/.test(sheet), sheet);
        await api('POST', `/encounters/${id}/complete`, { version: await version() }, doctor.token);
        await page.reload();
        await block.waitFor();
        check('đã hoàn tất: chỉ xem', (await button('Sửa phiếu khám', block).count()) === 0 && (await text(block)).includes('Chuyển tuyến: Chuyển bệnh viện'), await text(block));
        await button('Chỉnh sửa thông tin').click();
        await button('Đính chính phiếu khám', block).click();
        const amend = box('Đính chính phiếu khám sau sinh');
        await amend.waitFor();
        await button('Lưu đính chính', amend).click();
        check('đính chính bắt buộc lý do', (await text(amend)).includes('Nhập lý do đính chính.'));
        await amend.locator('#pp-weight-0').fill('4950');
        await amend.locator('#pp-amend-reason').fill('Ghi nhầm cân nặng bé');
        await shot('04-dinh-chinh');
        await button('Lưu đính chính', amend).click();
        await gone(amend);
        check('sau đính chính: hiện lý do và số mới', has(await text(block), ['đã đính chính', 'Ghi nhầm cân nặng bé', '4.950 g']), await text(block));
        await shot('05-da-dinh-chinh');

        // Hồ sơ bệnh nhân: lần sinh và lần khám sau sinh liền một chỗ.
        await page.goto(`${WEB}/patients/${mother.id}`);
        await page.getByText(mother.fullName).first().waitFor();
        await page.getByText('Hồ sơ bệnh án', { exact: true }).last().click();
        await page.getByText('Theo hồ sơ', { exact: true }).click();
        const group = page.locator('main');
        const caret = group.getByRole('button', { expanded: false }).first();
        if (await caret.count()) await caret.click();
        await group.getByText('Khám sau sinh 6 tuần').waitFor();
        check('hồ sơ bệnh nhân: lần khám sau sinh và dòng Sinh', has(await text(group), ['Khám sau sinh 6 tuần', 'Nghi nhiễm trùng hậu sản', `Sinh ${vi(ago(38))}`, 'Sinh mổ', '1 bé 3.150 g', 'Bệnh viện khác']), await text(group));
        await shot('06-ho-so');
        await group.getByText('Tử cung, sản dịch').waitFor();
        check('phiếu bệnh án trên màn hình có phần khám sau sinh', has(await text(group), ['2. Các bộ phận', 'Tử cung, sản dịch', 'Hướng xử trí', 'Chuyển tuyến: Chuyển bệnh viện']));
        await group.getByText('Tử cung, sản dịch').scrollIntoViewIfNeeded();
        await shot('06-benh-an');

        // Sinh đôi, một bé vàng da: gợi ý hồ sơ cho đúng bé.
        const twins = await delivered('Sinh đôi', 6, [{ weightGram: 2350, living: true }, { weightGram: 2200, living: true }]);
        await page.goto(`${WEB}/encounters/${await visit(twins)}`);
        await button('Ghi phiếu khám', block).click();
        await dlg.waitFor();
        await dlg.locator('input[name="pp-jaundice-1"][value="MILD"]').check();
        check('sinh đôi: có Bé A, Bé B, dải nhắc đúng bé', has(await text(dlg), ['Bé A', 'Bé B', 'Bé B vàng da nhẹ. Khám bé kỹ thì mở lượt khám riêng.', 'Tạo hồ sơ cho Bé B']), await text(dlg));
        await dlg.getByText('Bé B vàng da nhẹ').scrollIntoViewIfNeeded();
        await shot('07-sinh-doi');
        await button('Tạo hồ sơ cho Bé B', dlg).click();
        const child = page.getByRole('dialog').last();
        await child.getByText('Quan hệ').first().waitFor();
        check('mở hộp tạo hồ sơ cho bé', true);
        await fits('Hộp tạo hồ sơ bé');
      },

      /** Điều dưỡng ghi sinh hiệu cùng sàng lọc, thang EPDS, câu 10, nhãn ở hàng đợi, phần bị che, xem khẩn. */
      screening: async () => {
        const mother = await delivered('Tâm lý', 37);
        const id = await visit(mother, { start: false, by: doctor2 });
        const n = await open(nurse.username);
        await n.page.goto(`${WEB}/encounters/${id}`);
        await n.page.getByRole('button', { name: 'Bổ sung sinh hiệu' }).click();
        const dlg = n.page.getByRole('dialog').first();
        await dlg.getByText('Chuẩn bị khám sau sinh').waitFor();
        check('hộp sinh hiệu: có hai câu hỏi, không có phần khám thai', has(await n.text(dlg), ['Tâm lý', 'Trong hai tuần qua', 'Thấy buồn, chán nản hoặc tuyệt vọng?', 'Không muốn trả lời']) && !/Cân nặng trước khi mang thai/.test(await n.text(dlg)), await n.text(dlg));
        await n.radio('Thấy buồn, chán nản hoặc tuyệt vọng?', 'Có', dlg);
        await n.radio('Ít hứng thú hoặc ít vui với mọi việc?', 'Không', dlg);
        check('có câu Có: nhắc làm thang EPDS', (await n.text(dlg)).includes('cho làm thang EPDS trước khi vào khám'));
        await n.shot('20-dieu-duong');
        await n.fits('Hộp chuẩn bị khám');
        await n.button('Làm thang EPDS', dlg).click();
        const epds = n.box('Thang EPDS');
        await epds.waitFor();
        await n.button('Lưu', epds).click();
        check('thiếu câu trả lời: báo số câu còn', (await n.text(epds)).includes('Trả lời đủ mười câu, còn 10 câu.'));
        for (let q = 1; q <= 9; q++) await epds.locator(`input[name="epds-${q}"]`).nth(1).check();
        await epds.locator('input[name="epds-10"]').nth(2).check();
        check('câu 10 có điểm: dải đỏ và chọn bác sĩ', has(await n.text(epds), ['Có ý nghĩ tự làm hại bản thân', 'Báo cho bác sĩ', 'nguy cơ cao']) && (await epds.locator('#epds-doctor').inputValue().catch(() => epds.locator('#epds-doctor').innerText())) === 'KIEMSS doctorb', await n.text(epds));
        await epds.locator('#epds-doctor').scrollIntoViewIfNeeded();
        await n.shot('21-epds-cau-10');
        await n.fits('Hộp EPDS');
        const paper = await n.printed('epds-giay', () => n.button('In bản giấy', epds).click());
        check('tờ EPDS trống: đủ mười câu, có nguồn, không có điểm', has(paper, ['10.', 'Cox JL']) && !/nguy cơ cao/i.test(paper), paper.slice(0, 300));
        await n.fail(/\/postpartum-screening$/, 'PUT');
        await n.button('Lưu và báo bác sĩ', epds).click();
        await n.page.waitForTimeout(800);
        await n.closeFailure();
        check('lưu EPDS lỗi: giữ câu trả lời', await epds.locator('input[name="epds-10"]').nth(2).isChecked());
        await n.page.unroute(/\/postpartum-screening$/);
        await n.button('Lưu và báo bác sĩ', epds).click();
        await gone(epds);
        await n.page.getByLabel(/Nhiệt độ/).first().fill('36.8');
        await n.button('Lưu', dlg).click();
        await gone(dlg);
        const saved = await api('GET', `/encounters/${id}/postpartum-exam`, undefined, doctor2.token);
        check('đã lưu cả sinh hiệu lẫn sàng lọc', saved.vitals?.temperatureC === 36.8 && saved.screening.item?.epds?.item10 === 1 && saved.screening.item?.lowMood === 'YES', JSON.stringify(saved.screening).slice(0, 300));

        const d = await open(doctor2.username);
        await d.page.goto(`${WEB}/reception/doctor-queue`);
        await d.page.getByText(mother.fullName).first().waitFor();
        await d.page.getByText('Cần gặp ngay').first().waitFor();
        check('hàng đợi của bác sĩ: nhãn Cần gặp ngay', true);
        await d.shot('22-hang-doi');
        await n.page.goto(`${WEB}/reception/doctor-queue`);
        await n.page.waitForTimeout(1500);
        check('điều dưỡng không thấy nhãn', (await n.page.getByText('Cần gặp ngay').count()) === 0);
        await api('POST', `/encounters/${id}/start`, { version: (await api('GET', `/encounters/${id}/consultation`, undefined, doctor2.token)).encounter.version }, doctor2.token);
        await d.page.goto(`${WEB}/encounters/${id}`);
        const block = d.page.getByRole('region', { name: 'Khám sau sinh' });
        await block.waitFor();
        await d.button('Ghi phiếu khám', block).click();
        const form = d.box(EXAM);
        await form.waitFor();
        check('bác sĩ thấy điểm, dấu hiệu và hướng xử trí', has(await d.text(form), ['Cần xử trí: có ý nghĩ tự làm hại bản thân.', 'EPDS', 'câu 10 1 điểm', 'Hướng xử trí', 'Xem câu trả lời']), await d.text(form));
        await d.button('Xem câu trả lời', form).click();
        await d.box('Thang EPDS').waitFor();
        await d.shot('23-cau-tra-loi');
        await d.button('Đóng', d.box('Thang EPDS')).last().click();
        await d.radio('Hướng xử trí', 'Điều trị tại đây', form);
        await form.locator('#pp-action-note').fill('Mời hội chẩn chuyên khoa');
        await form.locator('#pp-conclusion').fill('Theo dõi trầm cảm sau sinh');
        await form.locator('#pp-conclusion').press('Tab');
        await d.button('Lưu phiếu', form).click();
        await gone(form);

        const a = await open(boss.username);
        await a.page.goto(`${WEB}/encounters/${id}`);
        const seen = a.page.getByRole('region', { name: 'Khám sau sinh' });
        await seen.waitFor();
        const hidden = await a.text(seen);
        check('quản lý: có phiếu, phần tâm lý bị che', hidden.includes('Có thông tin hạn chế') && !/EPDS|tự làm hại/.test(hidden), hidden);
        await seen.scrollIntoViewIfNeeded();
        await a.shot('24-bi-che');
        check('quản lý không ghi được phiếu', (await a.button('Sửa phiếu khám', seen).count()) === 0);
        const codes = [(await raw('GET', `/encounters/${id}/postpartum-exam`, undefined, desk.token)).status, (await raw('PUT', `/encounters/${id}/postpartum-screening`, { lowMood: 'NO', lowInterest: null, epds: null, notifiedDoctorId: null, version: 1 }, boss.token)).status];
        check('gọi thẳng máy chủ: lễ tân và quản lý bị chặn', codes.join() === '403,403', codes.join());
      },

      /** Sinh nơi khác, quá 12 tuần, gắn tay, tránh thai khi đang cho con bú. */
      entry: async () => {
        const t = await open(doctor.username);
        const { page, shot, text, button, box, pick, fits } = t;
        const stranger = await newPatient('Nơi khác');
        await page.goto(`${WEB}/encounters/${await visit(stranger)}`);
        await button('Khám sau sinh').click();
        const birth = box('Thông tin lần sinh');
        await birth.waitFor();
        await button('Tạo hồ sơ và ghi phiếu', birth).click();
        check('sinh nơi khác: báo ô thiếu', has(await text(birth), ['Nhập ngày sinh.', 'Chọn cách sinh.', 'Từ 20 đến 45 tuần.']), await text(birth));
        await birth.locator('#birth-on').fill(vi(ago(100)));
        await birth.locator('#birth-on').press('Tab');
        check('quá 12 tuần: báo ngay tại ô', (await text(birth)).includes('Đã sinh quá 12 tuần'));
        await birth.locator('#birth-on').fill(vi(ago(11)));
        await birth.locator('#birth-on').press('Tab');
        await pick('birth-delivery', /Sinh thường/, birth);
        await birth.locator('#birth-weeks').fill('38');
        await pick('birth-count', '2', birth);
        await birth.locator('#birth-weight-0').fill('2350');
        await birth.locator('#birth-weight-1').fill('2200');
        await shot('30-sinh-noi-khac');
        await fits('Hộp sinh nơi khác');
        await button('Tạo hồ sơ và ghi phiếu', birth).click();
        const dlg = box(EXAM);
        await dlg.waitFor();
        check('tạo xong mở luôn phiếu, đủ hai bé, vết khâu', has(await text(dlg), ['Bé A', 'Bé B', 'sau sinh 1 tuần 4 ngày', 'Vết khâu tầng sinh môn']), await text(dlg));
        await dlg.locator('#pp-conclusion').fill('Ổn định');
        await t.radio('Nuôi con', 'Bú mẹ hoàn toàn', dlg);
        await button('Lưu phiếu', dlg).click();
        await gone(dlg);
        await button('Sửa phiếu khám').click();
        await dlg.waitFor();
        await button('Ghi biện pháp tránh thai', dlg).click();
        const use = page.getByRole('dialog').last();
        await button('Ghi biện pháp', use).click();
        const pill = box('Ghi biện pháp tránh thai');
        await page.locator('#ext-type').click();
        const options = flat(await page.getByRole('listbox').innerText());
        check('loại Thuốc uống cũ không còn trong danh sách, có hai loại mới', /uống kết hợp/i.test(options) && !/Thuốc uống/i.test(options) && /progestin/i.test(options), options);
        await page.getByRole('option', { name: 'Viên uống kết hợp' }).first().click();
        await pill.locator('#ext-start').fill(vi(ago(0)));
        await pill.locator('#ext-start').press('Tab');
        await pill.getByText(/estrogen/).first().waitFor();
        check('tránh thai: cảnh báo đang cho con bú và ô lý do', has(await text(pill), ['Ngày bắt đầu', 'estrogen', 'Lý do vẫn dùng']) && !/Nơi đặt|Số lô/.test(await text(pill)), await text(pill));
        await shot('31-tranh-thai');
        await fits('Hộp tránh thai');
        await button('Lưu', pill).click();
        check('thiếu lý do: không cho lưu', await pill.isVisible());
        await pill.getByRole('textbox', { name: /Lý do vẫn dùng/ }).fill('Người bệnh chọn');
        await button('Lưu', pill).click();
        await gone(pill);
        check('đã ghi viên uống', has(await text(use), ['Viên uống kết hợp', 'Từ ngày']), await text(use));

        const late = await delivered('Quá hạn', 100);
        await page.goto(`${WEB}/encounters/${await visit(late)}`);
        await button('Khám sau sinh').click();
        const expired = page.getByRole('dialog', { name: 'Khám sau sinh' });
        await expired.getByText('Chưa lần nào').waitFor();
        check('quá 12 tuần: hộp báo đủ thông tin', has(await text(expired), ['Đã sinh 14 tuần', 'chỉ dùng đến hết 12 tuần', vi(ago(100)), 'sinh mổ']), await text(expired));
        await shot('32-qua-han');
        await button('Ghi phiếu phụ khoa', expired).click();
        await gone(expired);
        await page.getByRole('dialog', { name: /phụ khoa/i }).waitFor();
        check('chuyển sang phiếu phụ khoa', true);
      },

      /** Tab Sau sinh, ghi cuộc gọi, in, lễ tân; mốc sau sinh; cấu hình EPDS. */
      lists: async () => {
        const [overdue, moved] = [await delivered('Gọi lại', 51), await delivered('Nơi sinh', 50)];
        const d = await open(doctor2.username);
        const search = (t, name) => t.page.getByLabel('Tìm tên, mã, số điện thoại').fill(name);
        await d.page.goto(`${WEB}/pregnancy-follow-ups?tab=sau-sinh`);
        await search(d, overdue.fullName);
        const row = d.page.getByRole('row').filter({ hasText: overdue.fullName });
        await row.waitFor();
        await d.page.waitForTimeout(600);
        check('bác sĩ: đủ cột lần sinh, việc, hạn', has(await d.text(row), [`Mổ ${vi(ago(51))}`, '7 tuần 2 ngày', 'Khám 6 tuần', 'Quá hạn', 'Quá 9 ngày', 'Chưa gọi']), await d.text(row));
        const f = await open(desk.username);
        await f.page.goto(`${WEB}/pregnancy-follow-ups?tab=sau-sinh`);
        await search(f, overdue.fullName);
        const mine = f.page.getByRole('row').filter({ hasText: overdue.fullName });
        await mine.waitFor();
        await f.page.waitForTimeout(600);
        const front = await f.text();
        check('lễ tân: chỉ thấy ngày cần hẹn', front.includes('Hẹn khám sau sinh') && !/Lần sinh|Mổ |Khám 6 tuần/.test(front), front);
        await f.shot('40-le-tan');
        await f.fits('Tab Sau sinh');
        await f.button('Ghi cuộc gọi', mine).click();
        const call = f.box('Ghi cuộc gọi');
        await call.waitFor();
        check('bốn kết quả cuộc gọi', has(await f.text(call), ['Đã hẹn lịch', 'Không nghe máy', 'Đã khám nơi khác', 'Không khám nữa']));
        await call.getByLabel('Không nghe máy').check();
        await call.getByLabel('Ghi chú').fill('Gọi lại chiều');
        await f.shot('41-ghi-cuoc-goi');
        await f.button('Lưu', call).click();
        await gone(call);
        await mine.getByText(/không nghe máy/).waitFor();
        const sheet = await f.printed('danh-sach-sau-sinh', () => f.button('In').click());
        check('bản in lễ tân: không có lần sinh', has(sheet, [overdue.fullName, 'Hẹn khám sau sinh']) && !/Lần sinh/.test(sheet), sheet);
        await search(f, moved.fullName);
        const other = f.page.getByRole('row').filter({ hasText: moved.fullName });
        await other.waitFor();
        await f.button('Ghi cuộc gọi', other).click();
        await call.getByLabel('Đã khám nơi khác').check();
        await f.button('Lưu', call).click();
        await f.page.getByText('Không có ai khớp').waitFor();
        check('đã khám nơi khác: ra khỏi danh sách', true);
        await f.page.goto(`${WEB}/reports/obgyn`);
        await f.page.waitForTimeout(1500);
        check('lễ tân không vào được báo cáo', !(await f.page.locator('body').innerText()).includes('Đang theo dõi'));

        const b = await open(boss.username);
        await b.page.goto(`${WEB}/admin/catalog-clinical?pill=antenatal-schedule`);
        const toggle = b.page.getByRole('group', { name: 'Nhóm danh mục khám thai' }).or(b.page.getByRole('radiogroup', { name: 'Nhóm danh mục khám thai' })).or(b.page.getByRole('tablist', { name: 'Nhóm danh mục khám thai' }));
        if (!(await toggle.count())) await b.page.getByText('Mốc khám thai', { exact: true }).first().click();
        await toggle.first().waitFor();
        await toggle.first().getByText('Sau sinh', { exact: true }).click();
        const table = b.page.getByRole('table', { name: 'Mốc sau sinh' });
        await table.waitFor();
        check('hai mốc kèm phần mềm', has(await b.text(table), ['Khám tuần đầu', 'Khám 6 tuần', 'Kèm phần mềm', '35', '42', '7 ngày']), await b.text(table));
        await b.shot('42-moc');
        const before = await api('GET', '/antenatal-schedule').catch(() => null);
        await b.button('Thêm mốc').click();
        const ms = b.box('Thêm mốc sau sinh');
        await ms.locator('#pp-name').fill(`KIEMSS ba tuần ${stamp}`);
        await ms.locator('#pp-from').fill('24');
        await ms.locator('#pp-to').fill('18');
        await ms.locator('#pp-remind').fill('3');
        await b.button('Lưu', ms).click();
        check('mốc ngược ngày: báo tại ô', (await b.text(ms)).includes('Phải sau ngày bắt đầu.'));
        await b.fits('Hộp mốc sau sinh');
        await b.button('Huỷ', ms).click();
        await gone(ms);
        void before;

        await b.page.goto(`${WEB}/admin/system-config`);
        await b.page.getByText('Khám sau sinh', { exact: true }).first().click();
        await b.page.locator('#epds-watch').waitFor();
        await b.page.locator('#epds-watch').fill('15');
        check('mốc điểm ngược: báo tại ô', (await b.text()).includes('Phải lớn hơn mốc cần lưu ý.'));
        await b.page.locator('#epds-watch').fill(String(epdsWatchFrom + 1));
        await b.page.locator('#epds-watch').press('Enter');
        await b.page.getByText('Đã lưu cấu hình khám sau sinh.').waitFor();
        await b.shot('43-cau-hinh');
        check('cấu hình lưu bằng Enter và áp dụng', (await api('GET', '/clinic-settings')).epdsWatchFrom === epdsWatchFrom + 1);
      },

      /** Bốn báo cáo: số khớp danh sách, in, Excel, quyền, Trung tâm báo cáo, lỗi 500. */
      reports: async () => {
        const risky = await openPregnancy('Nguy cơ', 265);
        await api('POST', `/patients/${risky.patient.id}/care-episodes/${risky.episode.id}/risk`, { riskFactors: [], riskOther: 'Tiền sản giật lần trước', riskLevel: 'HIGH', version: risky.episode.version }, doctor.token);
        await visit(risky.patient, { start: false });
        const t = await open(boss2.username);
        const { page, shot, text, button, printed, fits, fail, closeFailure, noRaw, download } = t;
        await page.goto(`${WEB}/reports`);
        await page.getByText('Chất lượng theo dõi').waitFor();
        check('Trung tâm báo cáo: đủ bốn mục Sản phụ khoa', has(await text(), ['Sản phụ khoa', 'Thai phụ', 'Chất lượng theo dõi', 'Phụ khoa', 'Gói thai sản']));
        await page.goto(`${WEB}/reports/obgyn`);
        await page.getByRole('table', { name: 'Thai phụ theo tháng dự sinh' }).waitFor();
        const report = await api('GET', '/reports/obgyn/pregnancies', undefined, boss2.token);
        const all = await text();
        check('thai phụ: tính đến hôm nay, không có kỳ', has(all, ['Tính đến', vi(ago(0)), 'Đang theo dõi', 'Nguy cơ cao', 'Quá hẹn khám thai', 'Dự sinh trong 30 ngày', 'Tổng']) && report.summary.highRisk >= 1, all.slice(0, 500));
        await shot('50-thai-phu');
        await fits('Báo cáo thai phụ');
        const sheet = await printed('bao-cao-thai-phu', () => button('In').click(), 2);
        check('bản in thai phụ', has(sheet.toLocaleUpperCase('vi-VN'), ['THAI PHỤ THEO THÁNG DỰ SINH', 'TÍNH ĐẾN NGÀY']), sheet);
        check('Excel thai phụ', /^thai-phu-.*\.xlsx$/.test(await download(() => button('Xuất Excel').click())));
        await page.getByRole('button', { name: /^Nguy cơ cao: .*mở danh sách/ }).click();
        const list = t.box('Thai phụ nguy cơ cao');
        await list.getByRole('table').waitFor();
        const names = await text(list);
        check('danh sách khớp con số, không nêu lý do nguy cơ', names.includes(`${report.summary.highRisk} thai phụ`) && names.includes(risky.patient.fullName) && !names.includes('Tiền sản giật'), names.slice(0, 500));
        await shot('51-danh-sach');
        await fits('Hộp danh sách');
        const listSheet = await printed('danh-sach-nguy-co', () => button('In', list).click(), 3);
        check('in danh sách: chỉ danh sách, không chồng báo cáo', listSheet.includes(risky.patient.fullName) && !/Tháng dự sinh/.test(listSheet), listSheet.slice(0, 300));
        check('Excel danh sách', /^danh-sach-thai-phu-.*\.xlsx$/.test(await download(() => button('Xuất Excel', list).click())));
        await button('Đóng', list).last().click();
        for (const [tab, name, parts] of [
          ['quality', 'Chất lượng theo dõi', ['Thai kỳ kết thúc', 'Khám đủ mốc trước sinh', 'Kết quả sinh', 'Sinh non dưới 37 tuần', 'Bé dưới 2.500 g']],
          ['gynecology', 'Phụ khoa', ['Đã tầm soát', 'Kết quả bất thường', 'Tầm soát cổ tử cung', 'Thủ thuật và tránh thai', 'Tiêm thuốc tránh thai']],
          ['packs', 'Gói thai sản', ['Gói đã bán', 'Còn phải phục vụ', 'Đã hoàn', 'tính đến cuối kỳ']],
        ]) {
          await page.goto(`${WEB}/reports/obgyn?tab=${tab}`);
          await page.getByText(parts[0], { exact: true }).first().waitFor();
          const body = await text();
          check(`tab ${name}: đủ phần`, has(body, parts), body.slice(0, 600));
          await shot(`52-${tab}`);
          await fits(`Tab ${name}`);
          await printed(`bao-cao-${tab}`, () => button('In').click(), 2);
          check(`Excel ${name}`, (await download(() => button('Xuất Excel').click())).endsWith('.xlsx'));
          await noRaw(`Tab ${name}`);
        }
        await fail(/\/reports\/obgyn\/quality\?/, 'GET');
        await page.goto(`${WEB}/reports/obgyn?tab=quality`);
        await page.getByRole('button', { name: /Thử lại|Tải lại/ }).first().waitFor({ timeout: 30000 });
        await closeFailure();
        await noRaw('Báo cáo lỗi 500');

        const d = await open(doctor.username);
        await d.page.goto(`${WEB}/reports/obgyn?tab=packs`);
        await d.page.getByText('Đang theo dõi').first().waitFor();
        check('bác sĩ: không có tab Gói thai sản, gõ thẳng cũng không vào', !(await d.text()).includes('Gói thai sản') && !(await d.text()).includes('Còn phải phục vụ'));
        await d.shot('53-bac-si');
        check('máy chủ chặn bác sĩ xem tiền gói', (await raw('GET', `/reports/obgyn/packs?from=${ago(30)}&to=${ago(0)}`, undefined, doctor.token)).status === 403);
      },
    };
    const guarded = async ([name, run]) => {
      const pages = [];
      try {
        await lane.run(pages, run);
      } catch (e) {
        check(`phần ${name} chạy tới cuối`, false, `${e.message.split('\n').slice(0, 4).join(' ')} @${/postpartum-check\.cjs:(\d+)/.exec(e.stack)?.[1]}`);
        for (const [i, p] of pages.entries()) await p.screenshot({ path: path.join(OUT, `dung-${name}-${i}.png`) }).catch(() => undefined);
      }
    };
    await Promise.all(Object.entries(cases).filter(([name]) => !ONLY || ONLY.includes(name)).map(guarded));
  } finally {
    await setSpecialties(original.enabledSpecialties);
    await api('PATCH', '/clinic-settings', { epdsWatchFrom, epdsHighFrom });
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
