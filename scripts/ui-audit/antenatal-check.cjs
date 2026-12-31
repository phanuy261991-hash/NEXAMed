/* global require, process, console, document, window, fetch, crypto, getComputedStyle */
// KIỂM khám thai trên Chrome thật qua IP LAN HTTP (docs/DECISIONS.md #362, mockup S3): sinh hiệu có protein niệu, phiếu khám thai, cảnh báo đỏ, đa thai, diễn biến,
// lỗi lưu, quyền từng vai trò, nhiều cỡ màn hình. Công ty THỬ: đổi loại phòng khám của chi nhánh mặc định rồi trả lại khi xong.
//   PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/antenatal-check.cjs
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
const RAW = /ANTENATAL_|PLUS_\d|LOWER_LIMBS|CEPHALIC|VERSION_|CONCURRENT|INTERNAL|_ERROR|Exception|undefined|\bnull\b|NaN/;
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
  const original = (await branch()).enabledSpecialties;
  const tempUsers = [];
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const errors = [];
  try {
    // ------------------------------------------------------------ Dữ liệu
    await setSpecialties(['general', 'pediatric', 'obstetric']);
    const roles = (await api('GET', '/roles')).items;
    const temp = async (role, tag = '') => {
      const username = `kiemkt.${role.slice(0, 4)}${tag}.${stamp}`;
      const user = await api('POST', '/users', { username, password: PASS, fullName: `KIEMKT ${role}`, displayName: `BS. KIEMKT ${role}`, roleIds: [roles.find((r) => r.name === role).id] });
      tempUsers.push(user.id);
      return { username, id: user.id, token: await signIn(username, PASS) };
    };
    const doctor = await temp('doctor', 'a');
    const [other, nurse, desk] = [await temp('doctor', 'b'), await temp('nurse'), await temp('receptionist')];
    const first = async (c) => (await api('GET', `/reference-catalog/${c}`)).items[0];
    const [receptionType, examForm, examType] = [await first('RECEPTION_TYPE'), await first('EXAM_FORM'), await first('EXAM_TYPE')];
    const newPatient = (name, dob, gender) =>
      api('POST', '/patients', { fullName: `KIEMKT ${name} ${stamp}`, dob, gender, phone: phone(), nationalId: '079' + String(Math.floor(100000000 + Math.random() * 899999999)), ethnicity: '1', nationality: 'VNM', address: { street: '12', neighborhood: 'Nguyễn Huệ', province: '29' } });
    const visit = async (patient, start) => {
      const rec = await api('POST', '/reception/direct', {
        isPriority: false, allowsDeferredPayment: true, receptionTypeCode: receptionType.code, examFormCode: examForm.code, specialty: 'obstetric', patientId: patient.id, checkedInAt: new Date().toISOString(), doctorId: doctor.id,
        services: [{ examTypeCode: examType.code, examTypeName: 'Khám', examTypePrice: 150000, quantity: 1 }],
      });
      const id = rec.encounterId ?? rec.id;
      const mine = (m, u, b) => api(m, u, b, doctor.token);
      const version = async () => (await mine('GET', `/encounters/${id}/consultation`)).encounter.version;
      const bill = await api('GET', `/billing/invoices/${id}`);
      await api('POST', `/billing/invoices/${id}/pay`, { method: 'CASH', version: (bill.invoice ?? bill).version });
      if (start) await mine('POST', `/encounters/${id}/start`, { version: await version() });
      return id;
    };
    const VN_NOW = new Date(Date.now() + 7 * 3600e3);
    const ago = (days) => new Date(VN_NOW.getTime() - days * 864e5).toISOString().slice(0, 10);
    const vi = (iso) => iso.split('-').reverse().join('/');
    const due = (lmpAgo) => vi(ago(lmpAgo - 280));
    const born = (age) => `${VN_NOW.getUTCFullYear() - age}-01-05`;
    const mine = (m, u, b) => api(m, u, b, doctor.token);
    const history = (patient, extra) =>
      mine('PUT', `/patients/${patient.id}/obgyn-history`, {
        menarcheAge: null, cycleMinDays: null, cycleMaxDays: null, periodDays: null, flow: null, dysmenorrhea: null, lastPeriodOn: null, lastPeriodUnknown: false, menopausal: false, menopauseAge: null,
        contraceptionCurrent: null, contraceptionPast: null, surgeries: null, gynecologicalDiseases: null, pregnancies: [], sawRestricted: false, ...extra,
      });
    const dating = (lmpAgo) => ({ method: 'LMP', referenceOn: ago(lmpAgo), referenceDays: null, embryoDay: null });
    const openEpisode = async (patient, openedAgo, lmpAgo, fetusCount = 1) =>
      (await mine('POST', `/patients/${patient.id}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ kiểm', openedOn: ago(openedAgo), dating: dating(lmpAgo), fetusCount })).items[0];
    const complete = async (id) => {
      await mine('PUT', `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'Z34.8', type: 'PRIMARY' }] });
      await mine('POST', `/encounters/${id}/complete`, { version: (await mine('GET', `/encounters/${id}/consultation`)).encounter.version });
    };
    const vitals = (id, body, token = nurse.token) => api('POST', `/reception/encounters/${id}/vital-signs`, body, token);
    const exam = { edema: null, anemia: null, urineProtein: null, hemoglobinGPerL: null, pelvis: null, fundalHeightMm: null, abdominalGirthMm: null, fetuses: [], conclusion: '', birthPrognosis: null, counseling: [], counselingNote: '', nextVisitNote: '' };
    // Mai: thai 16 tuần 5 ngày, đã khám thai một lần. Vân: thai 34 tuần, chỉ số bất thường. Ngân: song thai.
    const mai = await newPatient('Mai', born(28), 'female');
    const maiEpisode = await openEpisode(mai, 60, 117);
    const earlier = await visit(mai, true);
    await mine('POST', `/patients/${mai.id}/care-episodes/${maiEpisode.id}/encounters`, { encounterIds: [earlier] }).catch(() => {});
    await vitals(earlier, { weightGram: 55_100, heightMm: 1560, bpSystolic: 110, bpDiastolic: 70, urineProtein: 'NEGATIVE', prePregnancyWeightGram: 54_000 });
    await mine('PUT', `/encounters/${earlier}/antenatal-exam`, { ...exam, urineProtein: 'NEGATIVE', fetuses: [{ name: null, heartRate: 168, presentation: null, movement: null }], prePregnancyWeightGram: 54_000 });
    await complete(earlier);
    const current = await visit(mai, true);
    const van = await newPatient('Vân', born(31), 'female');
    await openEpisode(van, 200, 240);
    const high = await visit(van, true);
    await vitals(high, { weightGram: 68_800, heightMm: 1560, bpSystolic: 144, bpDiastolic: 92, urineProtein: 'PLUS_1', prePregnancyWeightGram: 54_000 });
    const ngan = await newPatient('Ngân', born(28), 'female');
    await openEpisode(ngan, 100, 200, 2);
    const twin = await visit(ngan, true);
    // Dịch vụ gắn mốc: Double test (đã quá tuần), NIPT (còn). Danh mục cũ được trả lại khi xong.
    const service = async (name, serviceKind, prices = []) => {
      const created = await api('POST', '/technical-services', { name: `KIEMKT ${name} ${stamp}`, serviceKind, resultType: 'NARRATIVE', isPerformedInHouse: true, prices });
      return created.service ?? created;
    };
    const [dbl, nipt, morph] = [await service('Double test', 'IMAGING'), await service('NIPT', 'IMAGING', [{ priceTypeCode: 'THUONG', unitCode: 'LUOT', amount: 200000, effectiveFrom: '2026-01-01' }]), await service('Siêu âm hình thái', 'IMAGING')];
    const oldSchedule = await api('GET', '/antenatal-schedule');
    const bind = { ANEUPLOIDY: [[dbl.id, 77, 97], [nipt.id, 70, 147]], MORPHOLOGY: [[morph.id, 126, 154]] };
    await api('PUT', '/antenatal-schedule', { version: oldSchedule.version, schedule: { ...oldSchedule.schedule, milestones: oldSchedule.schedule.milestones.map((m) => ({ ...m, services: (bind[m.key] ?? []).map(([technicalServiceId, fromDay, toDay]) => ({ technicalServiceId, fromDay, toDay })) })) } });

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

    const pick = async (scope, id, name) => {
      await scope.locator(`#${id}`).click();
      await page.getByRole('option', { name, exact: true }).click();
    };
    const fits = (loc) => loc.evaluate((e) => document.documentElement.scrollWidth <= window.innerWidth + 1 && [e, ...e.querySelectorAll('div,form,fieldset')].every((x) => x.scrollWidth <= x.clientWidth + 1 || getComputedStyle(x).overflowX !== 'visible' || x.clientWidth === 0) && e.getBoundingClientRect().bottom <= window.innerHeight + 1);
    const has = (all, parts) => parts.every((t) => all.includes(t));
    const lastDialog = (name) => page.getByRole('dialog', { name, exact: true });
    const block = page.locator('section', { has: page.getByRole('heading', { name: /^Khám thai/ }) }).last();
    const dialog = page.getByRole('dialog', { name: 'Khám thai', exact: true });

    // (1) Điều dưỡng ghi sinh hiệu ở màn khám hoặc tiếp nhận; bác sĩ mở phiếu thấy sẵn
    await page.goto(`${WEB}/encounters/${current}`);
    await block.waitFor();
    await button('Tiền sử bệnh').click();
    const left = page.locator('div.rounded-lg', { has: page.getByRole('heading', { name: 'Khám thai lần trước' }) }).last();
    check('cột trái: lần khám trước có số đo và nút Diễn biến', has(await left.innerText(), ['55,1 kg, tăng 1,1 kg', '110/70 mmHg', 'Âm tính', '168', 'Diễn biến']), await left.innerText());
    await shot('1-man-kham');
    await button('Ghi phiếu khám', block).click();
    check('chưa có sinh hiệu: ghi "Chưa đo", nút Ghi sinh hiệu', has(await dialog.innerText(), ['Chưa đo', 'Ghi sinh hiệu']));
    await dialog.locator('#an-heart-0').fill('148');
    await button('Ghi sinh hiệu', dialog).click();
    const vs = page.locator('[aria-labelledby="vital-signs-title"]');
    await vs.waitFor();
    check('hộp sinh hiệu có nhóm Khám thai', has(await vs.innerText(), ['Khám thai', 'Protein niệu', 'Bề cao TC', 'Vòng bụng mẹ']), await vs.innerText());
    await vs.locator('#vs-bps').fill('112');
    await vs.locator('#vs-bpd').fill('70');
    await vs.locator('#vs-weight').fill('56.8');
    await vs.locator('#vs-height').fill('156');
    await vs.locator('#vs-fundal').fill('14');
    await pick(vs, 'vs-protein', 'Âm tính');
    await shot('2-sinh-hieu');
    await vs.locator('button[type=submit]').click();
    await vs.waitFor({ state: 'detached' });
    await dialog.getByText('56,8 kg').waitFor();
    check('ghi xong quay lại phiếu: tự điền, giữ ô đang gõ', (await dialog.locator('#an-fundal').inputValue()) === '14' && (await dialog.locator('#an-heart-0').inputValue()) === '148' && has(await dialog.innerText(), ['112/70', '156 cm', '2,8 kg', 'BMI trước mang thai 22,2']) && /Âm tính/.test(await dialog.locator('#an-protein').innerText().catch(() => '') + (await dialog.locator('#an-protein').inputValue().catch(() => ''))), await dialog.innerText());
    check('không cảnh báo khi số bình thường', (await dialog.getByRole('status').count()) === 0);
    await dialog.getByLabel('Không', { exact: true }).first().check();
    await dialog.locator('#an-conclusion').fill('Thai phát triển bình thường');
    await dialog.locator('#an-next').fill('');
    await dialog.locator('#an-next').pressSequentially(vi(ago(-16)));
    await dialog.locator('#an-next-note').fill('Khám thai, siêu âm hình thái');
    await shot('3-phieu');
    await dialog.locator('#an-heart-0').fill('14x');
    await button('Lưu', dialog).click();
    check('gõ nhầm: báo tại ô, không lưu', /Sửa các ô báo đỏ/.test(await dialog.innerText()));
    await dialog.locator('#an-heart-0').fill('148');
    await page.route('**/antenatal-exam', (r) => (r.request().method() === 'PUT' ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"code":"INTERNAL"}' }) : r.fallback()));
    await button('Lưu', dialog).click();
    await page.waitForTimeout(700);
    await closeFailure();
    check('lưu lỗi: hộp còn mở, giữ dữ liệu, không lộ mã', (await dialog.locator('#an-conclusion').inputValue()) === 'Thai phát triển bình thường' && !RAW.test(await dialog.innerText()), await dialog.innerText());
    await page.unroute('**/antenatal-exam');
    await dialog.locator('#an-next-note').press('Enter');
    await dialog.waitFor({ state: 'detached' });
    await block.getByText('148').waitFor();
    check('Enter để lưu; màn khám hiện tóm tắt', has(await block.innerText(), ['56,8 kg, tăng 2,8 kg', '112/70 mmHg', '14 cm', '148', 'Thai phát triển bình thường', 'Sửa phiếu khám']), await block.innerText());
    check('màn khám không lộ mã', !RAW.test(await text()), (RAW.exec(await text()) ?? [''])[0]);
    await shot('4-da-ghi');

    // (2) Diễn biến
    await button('Diễn biến', left).click();
    const pd = page.getByRole('dialog', { name: 'Diễn biến thai kỳ' });
    await pd.locator('svg[aria-label]').first().waitFor();
    check('diễn biến: đủ 3 biểu đồ, 2 lần khám', (await pd.locator('svg[role=img]').count()) >= 3 && (await pd.locator('tbody tr').count()) === 2, `${await pd.locator('svg[role=img]').count()} ${await pd.locator('tbody tr').count()}`);
    await shot('5-dien-bien');
    await button('Đóng', pd).last().click();

    // (3) Cảnh báo
    await page.goto(`${WEB}/encounters/${high}`);
    await button('Ghi phiếu khám', block).click();
    await dialog.getByRole('status').waitFor();
    check('chỉ số bất thường: dải đỏ và ghi chú tại ô', has(await dialog.innerText(), ['Huyết áp 144/92, protein niệu 1+', 'Xem lại mức nguy cơ thai kỳ', 'Từ 140/90', 'Dương tính', 'Trên mức']), await dialog.innerText());
    await shot('6-canh-bao');
    await button('Nguy cơ', dialog).click();
    const rd = page.getByRole('dialog', { name: /nguy cơ/i }).last();
    await rd.waitFor();
    await shot('7-nguy-co');
    await button('Huỷ', rd).click();
    await button('Lưu', dialog).click();
    await dialog.waitFor({ state: 'detached' });
    check('bất thường vẫn lưu được, tóm tắt chữ đỏ', (await block.locator('dd.text-rose-700').count()) >= 3, await block.innerText());
    await complete(high);
    await page.reload();
    await block.waitFor();
    check('đã hoàn tất: không còn nút ghi', (await button('Sửa phiếu khám', block).count()) === 0);

    // (4) Song thai
    await page.goto(`${WEB}/encounters/${twin}`);
    await button('Ghi phiếu khám', block).click();
    await dialog.locator('#an-heart-1').waitFor();
    await dialog.locator('#an-heart-0').fill('148');
    await dialog.locator('#an-heart-1').fill('105');
    await dialog.getByRole('status').waitFor();
    check('song thai: mỗi thai một dòng, báo nhịp tim thai', has(await dialog.innerText(), ['Thai A', 'Thai B', '2 thai']), await dialog.innerText());
    await shot('8-song-thai');
    for (const [w, h] of [[1280, 720], [1920, 1080], [2560, 1440]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(250);
      check(`hộp khám thai vừa màn ${w}`, (await fits(dialog.locator('form'))) && (await button('Lưu', dialog).isVisible()));
      await shot(`8-song-thai-${w}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await button('Huỷ', dialog).click();

    // (5) Quyền từng vai trò
    const codes = [];
    for (const user of [nurse, desk]) for (const [m, u] of [['GET', `/encounters/${current}/antenatal-exam`], ['PUT', `/encounters/${current}/antenatal-exam`]]) codes.push((await raw(m, u, m === 'PUT' ? { ...exam, prePregnancyWeightGram: null } : undefined, user.token)).status);
    check('điều dưỡng, lễ tân không ghi được phiếu; lễ tân không xem được', codes[1] === 403 && codes[2] === 403 && codes[3] === 403, codes.join());

    // (6) Tải lỗi
    await page.route('**/antenatal-exam', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
    await page.goto(`${WEB}/encounters/${current}`);
    await page.getByText('Không tải được phiếu khám thai.').waitFor({ timeout: 25000 });
    await closeFailure();
    check('tải lỗi: báo tại chỗ', !RAW.test(await text()));
    await page.unroute('**/antenatal-exam');

    // (7) Mốc khám và sàng lọc
    await page.goto(`${WEB}/encounters/${current}`);
    const ms = page.locator('section', { has: page.getByRole('heading', { name: 'Mốc khám và sàng lọc' }) }).last();
    await ms.getByText('Sàng lọc lệch bội').waitFor();
    const seen = await ms.innerText();
    check('màn khám: mốc cần làm, kế tiếp, đã qua', has(seen, ['Sàng lọc lệch bội', 'Quá tuần làm', 'Cần làm', 'Siêu âm hình thái', 'Chưa tới', '3 mốc đã qua chưa có kết quả']) && !seen.includes('da gáy') && !seen.includes('Liên cầu'), seen);
    await ms.scrollIntoViewIfNeeded();
    await shot('9-moc');
    const rowOf = (name) => ms.locator('div.flex-wrap', { has: page.getByText(name, { exact: true }) }).first();
    await button('Thêm chỉ định', rowOf('Siêu âm hình thái')).click();
    await rowOf('Siêu âm hình thái').getByRole('alert').waitFor();
    check('thêm chỉ định lỗi: báo tại dòng, nói cách sửa', /chưa có đơn giá/.test(await rowOf('Siêu âm hình thái').innerText()), await rowOf('Siêu âm hình thái').innerText());
    await shot('9-thieu-gia');
    await button('Thêm chỉ định', rowOf('Sàng lọc lệch bội')).click();
    await rowOf('Sàng lọc lệch bội').getByText('Đã chỉ định').waitFor();
    const placed = (await mine('GET', `/encounters/${current}/clinical-orders`)).order.items;
    check('thêm chỉ định: đúng dịch vụ còn làm được', placed.length === 1 && placed[0].technicalServiceId === nipt.id, JSON.stringify(placed.map((i) => i.name)));
    check('đã chỉ định: có nút Nhập kết quả', (await button('Nhập kết quả', rowOf('Sàng lọc lệch bội')).count()) === 1);
    await shot('10-da-chi-dinh');
    await ms.getByRole('button', { name: /mốc đã qua/ }).click();
    const all = lastDialog('Mốc khám và sàng lọc');
    await button('Đánh dấu', all.locator('tr', { hasText: 'Siêu âm độ mờ da gáy' })).click();
    const mk = lastDialog('Siêu âm độ mờ da gáy');
    await button('Lưu', mk).click();
    check('đánh dấu: thiếu ngày thì báo tại ô', /Nhập ngày làm/.test(await mk.innerText()));
    await mk.locator('#milestone-on').pressSequentially(vi(ago(30)));
    await mk.locator('#milestone-place').fill('Bệnh viện Từ Dũ');
    await mk.locator('#milestone-note').fill('Độ mờ da gáy 1,4 mm');
    await shot('11-danh-dau');
    await mk.locator('#milestone-place').press('Enter');
    await mk.waitFor({ state: 'detached' });
    await all.getByText('Làm nơi khác').waitFor();
    check('bảng đầy đủ: dịch vụ đang chờ ghi Đã chỉ định', /Đã chỉ định/.test(await all.innerText()));
    check('xem tất cả: đủ 9 mốc, mốc làm nơi khác', (await all.locator('tbody tr').count()) === 9 && has(await all.innerText(), ['Làm nơi khác', 'Bệnh viện Từ Dũ, Độ mờ da gáy 1,4 mm']), await all.innerText());
    for (const [w, h] of [[1280, 720], [1440, 900], [2560, 1440]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(200);
      check(`bảng mốc vừa màn ${w}`, await fits(all));
      await shot(`12-tat-ca-${w}`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await button('Đóng', all).last().click();

    // (8) Gợi ý ngày hẹn ở phiếu mới
    const lan = await newPatient('Lan', born(27), 'female');
    await openEpisode(lan, 10, 117);
    await page.goto(`${WEB}/encounters/${await visit(lan, true)}`);
    await page.getByRole('heading', { name: 'Mốc khám và sàng lọc' }).waitFor();
    await button('Ghi phiếu khám', block).click();
    check('phiếu mới: gợi ý ngày hẹn theo lịch khám', (await dialog.locator('#an-next').inputValue()) === vi(ago(-16)) && (await dialog.locator('#an-next-note').inputValue()) === 'Khám thai, siêu âm hình thái' && /Gợi ý theo lịch khám: 18 đến 20 tuần/.test(await dialog.innerText()));

    // (9) Danh mục
    const ap = await open(USER);
    await ap.goto(`${WEB}/admin/catalog-clinical`);
    await ap.getByRole('button', { name: 'Mốc khám thai' }).click();
    await ap.getByText('Sàng lọc lệch bội').waitFor();
    check('danh mục mốc: 9 dòng, chưa gắn dịch vụ nổi rõ', (await ap.locator('tbody tr').count()) === 9 && /Chưa gắn dịch vụ/.test(await text(ap)), await text(ap));
    await shot('13-danh-muc', ap);
    await ap.getByRole('button', { name: 'Sửa Sàng lọc lệch bội' }).click();
    const sd = ap.getByRole('dialog', { name: 'Sửa mốc' });
    await sd.locator('table').waitFor();
    await sd.locator('#ms-to').fill('5');
    await sd.locator('#ms-to').press('Enter');
    check('sửa mốc: tuần ngược thì báo, không lưu', /Tuần kết thúc phải sau/.test(await sd.innerText()));
    await sd.locator('#ms-to').fill('21');
    await shot('14-sua-moc', ap);
    await sd.locator('#ms-to').press('Enter');
    await sd.waitFor({ state: 'detached' });
    await ap.getByRole('button', { name: 'Lịch khám', exact: true }).click();
    check('lịch khám: 6 lần', (await ap.locator('tbody tr').count()) === 6);
    await shot('15-lich-kham', ap);
    await ap.getByRole('button', { name: 'Dấu hiệu nguy hiểm', exact: true }).click();
    check('dấu hiệu nguy hiểm: 3 quý', /Cử động thai bất thường/.test(await ap.locator('#danger-2').inputValue()));
    await shot('16-dau-hieu', ap);
    const np = await open(nurse.username);
    await np.goto(`${WEB}/encounters/${current}`);
    codes.length = 0;
    for (const user of [nurse, desk]) codes.push((await raw('GET', '/antenatal-schedule', undefined, user.token)).status, (await raw('PUT', '/antenatal-schedule', oldSchedule, user.token)).status, (await raw('PUT', `/patients/${mai.id}/care-episodes/${maiEpisode.id}/milestones/GBS`, { status: 'DECLINED', doneOn: null, place: null, note: null }, user.token)).status);
    check('danh mục, đánh dấu: điều dưỡng chỉ xem, lễ tân không', codes.join() === '200,403,403,403,403,403', codes.join());
    const last = await api('GET', '/antenatal-schedule');
    await api('PUT', '/antenatal-schedule', { version: last.version, schedule: { ...oldSchedule.schedule, milestones: oldSchedule.schedule.milestones.map((m) => ({ ...m, services: [] })) } });

    // (10) Theo dõi thai kỳ
    const ha = await newPatient('Hà', born(30), 'female');
    await openEpisode(ha, 250, 296);
    const rp = await open(desk.username);
    await rp.goto(`${WEB}/pregnancy-follow-ups`);
    const findRow = async (p, who) => {
      await p.getByLabel('Tìm tên, mã, số điện thoại').fill(who.patientCode);
      const r = p.locator('tbody tr', { hasText: who.patientCode });
      await r.waitFor();
      return r;
    };
    let r = await findRow(rp, ha);
    check('theo dõi: quá 42 tuần thì hỏi kết quả sinh', has(await r.innerText(), ['Quá 42 tuần', 'Hỏi kết quả sinh', 'Dự sinh đã qua', 'Chưa gọi']), await r.innerText());
    check('lễ tân: có menu Sản phụ khoa, không có menu Khám bệnh', (await rp.getByRole('button', { name: 'Sản phụ khoa', exact: true }).count()) === 1 && (await rp.getByRole('button', { name: 'Khám bệnh', exact: true }).count()) === 0 && (await rp.getByRole('link', { name: 'Theo dõi thai kỳ' }).count()) === 1 && (await rp.getByRole('link', { name: 'Hàng đợi khám' }).count()) === 0);
    await r.getByRole('button', { name: 'Ghi cuộc gọi' }).click();
    const cd = rp.getByRole('dialog', { name: 'Ghi cuộc gọi' });
    await button('Lưu', cd).click();
    check('ghi cuộc gọi: chưa chọn kết quả thì báo', /Chọn kết quả cuộc gọi/.test(await cd.innerText()));
    await cd.getByLabel('Hẹn gọi lại').check();
    await cd.locator('#contact-back').pressSequentially(vi(ago(-1)));
    await cd.locator('#contact-note').fill('Đang đi làm');
    await shot('17-ghi-cuoc-goi', rp);
    await rp.route(/\/contacts$/, (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL","message":"boom"}}' }) : route.continue()));
    await button('Lưu', cd).click();
    const failure = rp.locator('[aria-labelledby="system-failure-title"]');
    await failure.waitFor();
    await button('Đóng', failure).last().click();
    check('lưu cuộc gọi lỗi: hộp còn mở, giữ ghi chú, không lộ mã', (await cd.locator('#contact-note').inputValue()) === 'Đang đi làm' && !/boom|INTERNAL/.test(await cd.innerText()));
    await rp.unroute(/\/contacts$/);
    await button('Lưu', cd).click();
    await cd.waitFor({ state: 'detached' });
    await r.getByText('Hẹn gọi lại').waitFor();
    r = await findRow(rp, van);
    await r.getByRole('button', { name: 'Đặt lịch' }).click();
    await rp.waitForURL(/appointments/);
    await rp.waitForTimeout(1200);
    check('đặt lịch: điền sẵn tên và lý do', (await rp.locator('input').evaluateAll((xs) => xs.map((x) => x.value))).join('|').includes('Vân'), rp.url());
    await rp.goto(`${WEB}/pregnancy-follow-ups?tab=all`);
    await rp.locator('tbody tr').first().waitFor();
    for (const [w, h] of [[1280, 720], [1440, 900], [2560, 1440]]) {
      await rp.setViewportSize({ width: w, height: h });
      await rp.waitForTimeout(300);
      check(`theo dõi vừa màn ${w}`, await rp.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await shot(`18-theo-doi-${w}`, rp);
    }
    await rp.route('**/pregnancy-follow-ups?*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"INTERNAL","message":"boom"}}' }));
    await rp.goto(`${WEB}/pregnancy-follow-ups`);
    await rp.getByText('Không tải được danh sách theo dõi thai kỳ').waitFor({ timeout: 20000 }).catch(() => {});
    check('theo dõi tải lỗi: báo cụ thể, không lộ mã', /Thử lại/.test(await text(rp)) && !/boom|INTERNAL/.test(await text(rp)), (await text(rp)).slice(0, 300));
  } finally {
    await setSpecialties(original).catch((e) => check('trả lại loại phòng khám', false, e.message));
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
