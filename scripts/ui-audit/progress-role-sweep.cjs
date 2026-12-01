/* global require, process, console, window, document, fetch */
// QUÉT QUYỀN THEO VAI TRÒ cho "Diễn biến" (hộp ở màn khám, #317) và biểu đồ sinh hiệu ở hồ sơ bệnh nhân (#319) — lớp lỗi "giao diện cho thấy nút/tab nhưng API từ chối theo phạm vi/quyền" (docs/DECISIONS.md #260).
// Với 7 vai trò mặc định (`rl.<vai trò>`, mật khẩu 12345678) trên một bệnh nhân + 2 lượt khám có sinh hiệu do script tự dựng (tiền tố KIEMQUYEN, dùng lại nếu đã có):
//   1) API: vital-trend, chỉ số xét nghiệm, ghi nhật ký in — trạng thái từng vai trò;
//   2) Hồ sơ bệnh nhân: nút Bảng / Biểu đồ có hiện khi (và chỉ khi) API vital-trend trả 200; bấm Biểu đồ không được ra khung lỗi;
//   3) Màn khám: nút "Xem diễn biến" và hai tab của hộp: tab nào hiện dữ liệu thì API phải trả 200, tab thiếu quyền phải là thông báo "không có quyền" (không phải khung lỗi tải).
// Chạy: PLAYWRIGHT_CORE=<tmp>/node_modules/playwright-core UI_AUDIT_WEB=http://localhost:4173 UI_AUDIT_TENANT=<công ty thử có rl.*> node scripts/ui-audit/progress-role-sweep.cjs
// Cần UI_AUDIT_WEB trỏ tới web có `config.json` của CÙNG công ty (/config.json). Biến môi trường: UI_AUDIT_ADMIN_USER/PASS (mặc định dev.admin / Dev@12345), UI_AUDIT_PASS (12345678), UI_AUDIT_ROLES.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');

const WEB = process.env.UI_AUDIT_WEB || 'http://localhost:4173';
const TENANT = process.env.UI_AUDIT_TENANT || '01a0cc3c-8626-746b-9d2a-5ea0268ec19f';
const ADMIN_USER = process.env.UI_AUDIT_ADMIN_USER || 'dev.admin';
const ADMIN_PASS = process.env.UI_AUDIT_ADMIN_PASS || 'Dev@12345';
const PASS = process.env.UI_AUDIT_PASS || '12345678';
const ROLES = (process.env.UI_AUDIT_ROLES || 'receptionist,doctor,nurse,lab_technician,imaging_technician,clinic_admin,system_admin').split(',');
const PREFIX = 'KIEMQUYEN';

const problems = [];
const rows = [];
function flag(msg) { problems.push(msg); console.log('LỖI  ' + msg); }

async function api(path, { method = 'GET', token, json } = {}) {
  const res = await fetch(`${WEB}/api/v1${path}`, { method, headers: { ...(json ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: json ? JSON.stringify(json) : undefined, signal: AbortSignal.timeout(30000) });
  const body = await res.json().catch(() => null);
  return { status: res.status, data: body && body.data !== undefined ? body.data : null, error: body && body.error };
}
async function token(username, password) {
  const r = await api('/auth/login', { method: 'POST', json: { tenantId: TENANT, username, password } });
  if (!r.data || !r.data.accessToken) throw new Error(`Đăng nhập API ${username} lỗi (${r.status}) — công ty thử chưa có tài khoản rl.*? (provision-sweep-accounts.cjs)`);
  return r.data.accessToken;
}

async function prepareData(adminToken) {
  const found = (await api(`/patients?q=${PREFIX}&limit=10`, { token: adminToken })).data;
  let patient = (found && found.items ? found.items : []).find((p) => (p.fullName || '').startsWith(PREFIX));
  // Danh sách tài khoản phân trang theo con trỏ nên không tìm `rl.doctor` ở đó được: lấy id từ chính tài khoản (`/auth/me`).
  const doctor = (await api('/auth/me', { token: await token('rl.doctor', PASS) })).data;
  if (!doctor || !doctor.id) throw new Error('Không lấy được id của rl.doctor');
  if (!patient) {
    const created = await api('/patients', { method: 'POST', token: adminToken, json: { fullName: `${PREFIX} Bệnh nhân ${Date.now().toString(36).slice(-4).toUpperCase()}`, dob: '1980-04-04', gender: 'male', phone: `09${Math.floor(10000000 + Math.random() * 89999999)}`, nationalId: '079' + Math.floor(100000000 + Math.random() * 899999999) } });
    if (!created.data) throw new Error('Không tạo được bệnh nhân thử: ' + JSON.stringify(created.error));
    patient = created.data;
  }
  const vt = (await api(`/encounters/by-patient/${patient.id}/vital-trend`, { token: adminToken })).data;
  let encounterId = vt && vt.items && vt.items[0] ? vt.items[0].encounterId : null;
  if (!vt || vt.items.length < 2) {
    for (const vit of [{ pulse: 78, bpSystolic: 128, bpDiastolic: 82, temperatureC: 36.7, spo2: 98, weightGram: 70000, heightMm: 1700 }, { pulse: 84, bpSystolic: 142, bpDiastolic: 90, temperatureC: 37.2, spo2: 97, weightGram: 70500, heightMm: 1700 }]) {
      const r = await api('/reception/direct', { method: 'POST', token: adminToken, json: { patientId: patient.id, doctorId: doctor.id, services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150000, quantity: 1 }], receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL', checkedInAt: new Date().toISOString(), ...vit } });
      if (!r.data) throw new Error('Không tạo được lượt khám thử: ' + JSON.stringify(r.error));
      encounterId = r.data.id;
    }
  }
  return { patientId: patient.id, encounterId };
}

async function uiLogin(page, username) {
  await page.goto(WEB + '/login');
  await page.fill('#username', username);
  await page.fill('#password', PASS);
  await page.press('#password', 'Enter');
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
  const skip = page.getByRole('button', { name: 'Bỏ qua' });
  if (await skip.isVisible({ timeout: 2500 }).catch(() => false)) await skip.click();
}
const ERR = /Không tải được|Không thể tải|Đã xảy ra lỗi|Tải dữ liệu thất bại|Thử lại/;
const waitIdle = (page, sel) => page.waitForFunction((s) => !document.querySelector(s + ' [aria-busy="true"]'), sel, { timeout: 25000 }).catch(() => undefined);

(async () => {
  const adminToken = await token(ADMIN_USER, ADMIN_PASS);
  const { patientId, encounterId } = await prepareData(adminToken);
  console.log(`Dữ liệu thử: bệnh nhân ${patientId}, lượt khám ${encounterId}\n`);
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });

  for (const role of ROLES) {
    const user = `rl.${role}`;
    const t = await token(user, PASS);
    const apiVital = (await api(`/encounters/by-patient/${patientId}/vital-trend`, { token: t })).status;
    const apiLab = (await api(`/paraclinical/lab/patients/${patientId}/indicators`, { token: t })).status;
    const apiPrint = apiVital === 200 ? (await api(`/encounters/by-patient/${patientId}/progress-print`, { method: 'POST', token: t, json: { kind: 'VITALS', count: 1 } })).status : '-';
    const row = { role, apiVital, apiLab, apiPrint, profileCard: '-', profileToggle: '-', profileChart: '-', examPage: '-', examButton: '-', tabVitals: '-', tabLab: '-' };
    if (apiVital === 200 && apiPrint !== 200) flag(`${role}: vital-trend 200 nhưng ghi nhật ký in trả ${apiPrint} (cùng quyền phải cùng kết quả)`);

    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    try {
      await uiLogin(page, user);
      // --- Hồ sơ bệnh nhân
      await page.goto(`${WEB}/patients/${patientId}`);
      await page.waitForTimeout(3500);
      const heading = page.getByRole('heading', { name: 'Sinh hiệu theo lượt khám' });
      row.profileCard = (await heading.count()) ? 'có' : 'không';
      if (row.profileCard === 'có') {
        const card = heading.locator('xpath=ancestor::section[1]');
        const toggle = card.getByRole('group', { name: 'Cách xem sinh hiệu' });
        row.profileToggle = (await toggle.count()) ? 'có' : 'không';
        if (row.profileToggle === 'có') {
          if (apiVital !== 200) flag(`${role}: hồ sơ hiện nút Bảng/Biểu đồ nhưng API vital-trend trả ${apiVital}`);
          await toggle.getByRole('button', { name: 'Biểu đồ' }).click();
          await waitIdle(page, 'section');
          await page.waitForTimeout(500);
          const text = await card.innerText();
          row.profileChart = ERR.test(text) ? 'LỖI' : 'ổn';
          if (ERR.test(text)) flag(`${role}: bấm Biểu đồ ở hồ sơ ra khung lỗi tải`);
        } else if (apiVital === 200) {
          flag(`${role}: API vital-trend trả 200 nhưng hồ sơ không có nút Biểu đồ (thiếu quyền ở giao diện?)`);
        }
      }
      // --- Màn khám
      await page.goto(`${WEB}/encounters/${encounterId}`);
      await page.waitForTimeout(4500);
      const openBtn = page.locator('button[aria-label^="Xem diễn biến"]');
      const hasBtn = (await openBtn.count()) > 0;
      const bodyText = await page.locator('body').innerText();
      row.examPage = hasBtn ? 'mở được' : /không có quyền|Không có quyền|không tìm thấy|Không tìm thấy/.test(bodyText) ? 'chặn' : 'không rõ';
      row.examButton = hasBtn ? 'có' : 'không';
      if (hasBtn) {
        await openBtn.click();
        const dlg = page.getByRole('dialog', { name: 'Diễn biến của bệnh nhân' });
        await dlg.waitFor({ timeout: 10000 });
        for (const [tabName, key, apiStatus] of [['Sinh hiệu', 'tabVitals', apiVital], ['Chỉ số xét nghiệm', 'tabLab', apiLab]]) {
          await dlg.getByRole('tab', { name: new RegExp(tabName) }).click();
          await waitIdle(page, '[role=dialog]');
          await page.waitForTimeout(500);
          const txt = await dlg.innerText();
          const locked = /không có quyền/.test(txt);
          const errored = ERR.test(txt) && !locked;
          row[key] = errored ? 'LỖI' : locked ? 'khoá' : 'dữ liệu';
          if (errored) flag(`${role}: tab "${tabName}" của hộp Diễn biến ra khung lỗi (API ${apiStatus})`);
          if (row[key] === 'dữ liệu' && apiStatus !== 200) flag(`${role}: tab "${tabName}" hiện dữ liệu nhưng API trả ${apiStatus}`);
          if (locked && apiStatus === 200) flag(`${role}: tab "${tabName}" bị khoá nhưng API trả 200 (giao diện chặn thừa)`);
        }
      } else if (apiVital === 200 && row.examPage === 'mở được') {
        flag(`${role}: mở được màn khám, API vital-trend 200 nhưng không có nút "Xem diễn biến"`);
      }
    } catch (e) {
      flag(`${role}: lỗi khi quét giao diện — ${String(e.message || e).slice(0, 160)}`);
    }
    await ctx.close();
    rows.push(row);
  }
  await browser.close();

  console.log('\nvai trò            | API vital | API xét nghiệm | API in | hồ sơ: thẻ/nút/biểu đồ | màn khám: trang/nút | hộp: sinh hiệu/xét nghiệm');
  for (const r of rows) console.log(`${r.role.padEnd(18)} | ${String(r.apiVital).padEnd(9)} | ${String(r.apiLab).padEnd(14)} | ${String(r.apiPrint).padEnd(6)} | ${r.profileCard}/${r.profileToggle}/${r.profileChart}`.padEnd(88) + ` | ${r.examPage}/${r.examButton} | ${r.tabVitals}/${r.tabLab}`);
  console.log(problems.length ? `\n${problems.length} điểm lỗi.` : '\nKHÔNG có điểm lỗi: giao diện và API khớp nhau ở cả 7 vai trò.');
  process.exit(problems.length ? 1 : 0);
})().catch((e) => {
  console.error('LỖI chạy script:', e.message);
  process.exit(1);
});
