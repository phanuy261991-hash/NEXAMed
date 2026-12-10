/* global require, process, console, document, fetch, window, getComputedStyle, crypto */
// KIỂM Gói Nhi N2 — biểu đồ tăng trưởng WHO (docs/DECISIONS.md #333) trên Chrome thật qua IP LAN HTTP: tab "Tăng trưởng" ở hồ sơ bệnh nhân (thẻ Z, biểu đồ, bảng, dải 0–5/5–19,
// tuổi hiệu chỉnh cho bé sinh non, các trạng thái trống/thiếu giới tính/lỗi), khung "Tăng trưởng" + hộp biểu đồ ở màn khám (thu gọn có nhớ), Z-score tức thời ở hộp
// sinh hiệu, in biểu đồ (ghi nhật ký GROWTH), độ đậm chữ, nhiều cỡ màn hình. Chạy trên công ty THỬ: đổi loại phòng khám của chi nhánh mặc định sang Nhi rồi trả về Đa khoa khi xong.
// Dữ liệu thử có tiền tố KIEMTT; số đo quá khứ dựng bằng /reception/direct với `checkedInAt` lùi về trước (không ghi thẳng CSDL).
//   PLAYWRIGHT_CORE=<thư mục tạm>/node_modules/playwright-core UI_AUDIT_WEB=http://<IP LAN>:5174 UI_AUDIT_TENANT=<id công ty thử> UI_AUDIT_OUT=<thư mục tạm> node scripts/ui-audit/growth-check.cjs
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
const OUT = process.env.UI_AUDIT_OUT || path.join(os.tmpdir(), 'growth-check');
fs.mkdirSync(OUT, { recursive: true });
const FORBIDDEN = /TypeError|undefined|Unexpected|Failed to fetch|Bad Request|Internal Server|NOT_FOUND|ECONN|\b50[0-4]\b|\b404\b|stack|UnprocessableEntity|NaN/;
let failed = 0;
function check(name, ok, detail) {
  if (!ok) failed++;
  console.log(`${ok ? 'ĐẠT ' : 'LỖI '} ${name}${detail ? '  → ' + detail : ''}`);
}

const pad = (n) => String(n).padStart(2, '0');
/** `YYYY-MM-DD` của ngày cách hôm nay `months` tháng. */
function dateAgo(months, days = 0) {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

(async () => {
  const login = await (await fetch(`${WEB}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: USER, password: PASS }) })).json();
  const token = login.data?.accessToken;
  const api = async (method, url, body) => {
    const res = await fetch(`${WEB}/api/v1${url}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'idempotency-key': crypto.randomUUID() }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: (await res.json().catch(() => ({}))).data };
  };
  check('đăng nhập tài khoản thử', Boolean(token));

  const branch = (await api('GET', '/branches?includeInactive=true')).body.items.find((b) => b.isDefault);
  const setSpecialty = async (id) => {
    const cur = (await api('GET', '/branches?includeInactive=true')).body.items.find((b) => b.id === branch.id);
    if (cur.enabledSpecialties.join() !== id) await api('PATCH', `/branches/${branch.id}`, { enabledSpecialties: [id], version: cur.version });
  };
  await setSpecialty('pediatric');

  const ensureCatalog = async (category, code, name, extra = {}) => {
    const list = (await api('GET', `/reference-catalog/${category}`)).body?.items ?? [];
    if (list.length === 0) await api('POST', '/reference-catalog', { category, code, name, sortOrder: 1, ...extra });
    return (await api('GET', `/reference-catalog/${category}`)).body?.items?.[0]?.code ?? code;
  };
  const recType = await ensureCatalog('RECEPTION_TYPE', 'RT_NEW', 'Khám mới');
  const examForm = await ensureCatalog('EXAM_FORM', 'EF_NORMAL', 'Khám thường');
  const examType = await ensureCatalog('EXAM_TYPE', 'KT_NHI', 'Khám Nhi', { price: 150000 });
  const department = (await api('GET', '/departments')).body.items[0];

  const stamp = `KIEMTT ${Date.now() % 100000}`;
  const phone = () => '09' + String(Math.floor(10000000 + Math.random() * 89999999));
  const newPatient = async (name, dob, gender) => {
    const adultId = Number(dob.slice(0, 4)) <= new Date().getFullYear() - 18 ? { nationalId: '079' + String(Math.floor(100000000 + Math.random() * 899999999)) } : {};
    const res = await api('POST', '/patients', { fullName: `${stamp} ${name}`, dob, gender, phone: phone(), ...adultId });
    if (res.status !== 200) throw new Error(`Không tạo được bệnh nhân ${name}: ${res.status}`);
    return res.body;
  };
  /** Một lượt khám ở ngày `date` với số đo (kg, cm, cm); `checkedInAt` lùi quá khứ nên số đo mang đúng ngày đó. */
  const measure = async (patient, date, kg, cm, head) => {
    const res = await api('POST', '/reception/direct', {
      isPriority: false,
      allowsDeferredPayment: false,
      receptionTypeCode: recType,
      examFormCode: examForm,
      patientId: patient.id,
      checkedInAt: new Date(`${date}T09:00:00+07:00`).toISOString(),
      departmentId: department.id,
      services: [{ examTypeCode: examType, examTypeName: 'Khám Nhi', examTypePrice: 150000, quantity: 1 }],
      weightGram: Math.round(kg * 1000),
      heightMm: Math.round(cm * 10),
      ...(head ? { headCircumferenceMm: Math.round(head * 10) } : {}),
    });
    if (res.status !== 200) throw new Error(`Không tạo được lượt khám ${date}: ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);
    return res.body.encounterId ?? res.body.id ?? res.body.encounter?.id;
  };

  // Bé trai 15 tháng, 6 lần đo; bé gái sinh non 32 tuần (5 tháng tuổi), 3 lần đo; bé gái 8 tuổi, 3 lần đo; bé chưa đo; bé giới tính khác; người lớn.
  const boy = await newPatient('Bé trai', dateAgo(15), 'male');
  for (const [m, kg, cm, head] of [[1, 4.4, 55, 38], [3, 6.1, 61, 40.5], [6, 7.9, 67.5, 43], [9, 8.9, 72, 45], [12, 9.7, 75.5, 46.2], [14, 10.1, 78, 46.8]]) await measure(boy, dateAgo(15 - m), kg, cm, head);
  const preterm = await newPatient('Sinh non', dateAgo(5), 'female');
  const bh = await api('PUT', `/patients/${preterm.id}/birth-history`, { gestationalAgeWeeks: 32 });
  check('ghi tiền sử sinh 32 tuần cho bé sinh non', bh.status === 200, String(bh.status));
  for (const [m, kg, cm, head] of [[1, 2.9, 49, 34], [3, 4.6, 55, 37.5], [4, 5.3, 58, 39]]) await measure(preterm, dateAgo(5 - m), kg, cm, head);
  const school = await newPatient('Tiểu học', dateAgo(8 * 12 + 3), 'female');
  for (const [m, kg, cm] of [[12, 23, 123], [6, 24.5, 126], [1, 26, 129]]) await measure(school, dateAgo(m), kg, cm);
  const empty = await newPatient('Chưa đo', dateAgo(10), 'male');
  const other = await newPatient('Khác giới', dateAgo(10), 'other');
  const adult = await newPatient('Người lớn', dateAgo(12 * 30), 'male');
  check('dựng 6 bệnh nhân thử + số đo quá khứ', true, `${boy.id.slice(0, 8)} ${preterm.id.slice(0, 8)} ${school.id.slice(0, 8)}`);

  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const newSession = async (user, pass, size = { width: 1440, height: 900 }) => {
    const ctx = await browser.newContext({ viewport: size });
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    await page.route('**/config.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ apiBaseUrl: '', tenantId: TENANT }) }));
    await page.goto(WEB + '/login');
    await page.fill('#username', user);
    await page.fill('#password', pass);
    await page.press('#password', 'Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20000 });
    return { ctx, page };
  };
  const { page } = await newSession(USER, PASS);
  const text = (p = page) => p.evaluate(() => document.body.innerText);
  const shot = (name, p = page) => p.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
  const tabButton = (p = page) => p.getByRole('button', { name: 'Tăng trưởng', exact: true });
  const openGrowth = async (patient, p = page) => {
    await p.goto(`${WEB}/patients/${patient.id}`);
    await tabButton(p).click({ timeout: 20000 });
    await p.waitForTimeout(700);
  };

  // ---------------------------------------------------------------- A. Tab Tăng trưởng của bé trai 15 tháng
  await openGrowth(boy);
  await page.locator('svg[role="img"]').first().waitFor({ timeout: 15000 });
  let t = await text();
  check('tab hiện đủ 5 thẻ chỉ số 0–5 tuổi', ['Cân nặng / tuổi', 'Chiều dài / tuổi', 'Cân nặng / chiều dài', 'BMI / tuổi', 'Vòng đầu / tuổi'].every((s) => t.toLowerCase().includes(s.toLowerCase())));
  check('thẻ có Z kèm đơn vị SD', /[−+]?\d,\d SD/.test(t));
  const svg = page.locator('svg[role="img"]').first();
  check('biểu đồ có 6 điểm đo', (await svg.locator('circle').count()) === 6, String(await svg.locator('circle').count()));
  check('biểu đồ có đường tham chiếu và nhãn +3 bên phải', (await svg.locator('path').count()) >= 6 && (await svg.locator('text', { hasText: '+3' }).count()) >= 1);
  check('bảng "Các lần đo" có 6 dòng, đủ cột Z', (await page.locator('tbody tr').count()) === 6 && /Z CN \/ tuổi/i.test(t) && /Z VĐ \/ tuổi/i.test(t));
  check('ghi chú cuối trang: chỉ để tham khảo', t.includes('Kết quả chỉ để tham khảo, bác sĩ quyết định đánh giá.'));
  check('công ty 1 chi nhánh: không có cột Chi nhánh', !/chi nhánh/i.test(await page.locator('table').first().innerText()));
  check('không có chữ lỗi thô / NaN', !FORBIDDEN.test(t));
  await shot('A1-tab-be-trai');
  await page.getByRole('button', { name: 'Chiều dài / tuổi', exact: true }).click();
  await page.waitForTimeout(500);
  check('chip đổi chỉ số: tiêu đề biểu đồ đổi', (await text()).includes('Chiều dài theo tuổi'));
  await page.getByRole('button', { name: 'Cân nặng / chiều dài', exact: true }).click();
  await page.waitForTimeout(700);
  t = await text();
  check('cân nặng/chiều dài: trục chiều dài + có điểm', /Chiều (dài nằm|cao đứng) \(cm\)/.test(t) && (await page.locator('svg[role="img"]').first().locator('circle').count()) >= 1);
  await shot('A2-can-nang-chieu-dai');
  await page.getByRole('button', { name: /5–19 tuổi/ }).first().click();
  await page.waitForTimeout(300);
  check('dải 5–19 của bé 15 tháng: báo chưa có số đo trong dải', (await text()).includes('Chưa có số đo trong dải 5–19 tuổi'));
  await page.getByRole('button', { name: /0–5 tuổi/ }).first().click();

  // ---------------------------------------------------------------- B. Sinh non: tuổi hiệu chỉnh
  await openGrowth(preterm);
  t = await text();
  check('bé sinh non: công tắc Tuổi hiệu chỉnh | Tuổi thực + số tuần', t.includes('Sinh non 32 tuần') && (await page.getByRole('button', { name: 'Tuổi hiệu chỉnh' }).count()) === 1);
  check('bảng ghi chú "hiệu chỉnh …" ở cột tuổi', /hiệu chỉnh \d/.test(t));
  check('thẻ hiện "Theo tuổi thực: … SD"', /Theo tuổi thực: [−+]?\d,\d SD/.test(t));
  await shot('B1-sinh-non-hieu-chinh');
  await page.getByRole('button', { name: 'Tuổi thực', exact: true }).click();
  await page.waitForTimeout(800);
  t = await text();
  check('chuyển Tuổi thực: không còn "Theo tuổi thực" và ghi chú hiệu chỉnh', !/Theo tuổi thực:/.test(t) && !/hiệu chỉnh \d/.test(t));
  await shot('B2-sinh-non-tuoi-thuc');

  // ---------------------------------------------------------------- C. 5–19 tuổi
  await openGrowth(school);
  t = await text();
  check('bé 8 tuổi: dải 5–19 với 3 thẻ', /chiều cao \/ tuổi/i.test(t) && /BMI \/ tuổi/i.test(t) && !/vòng đầu \/ tuổi/i.test(t) && !/cân nặng \/ chiều dài/i.test(t));
  check('trục tuổi theo năm', t.includes('Tuổi (năm)'));
  await shot('C1-be-8-tuoi');

  // ---------------------------------------------------------------- D. Trống / thiếu giới tính / người lớn
  await openGrowth(empty);
  t = await text();
  check('chưa có số đo: thông báo + nút "Xem lịch sử khám"', t.includes('Chưa có số đo cân nặng, chiều cao hay vòng đầu') && (await page.getByRole('button', { name: 'Xem lịch sử khám' }).count()) === 1);
  await shot('D1-trong');
  await page.getByRole('button', { name: 'Xem lịch sử khám' }).click();
  await page.waitForTimeout(500);
  check('"Xem lịch sử khám" chuyển sang tab Lịch sử khám', !(await text()).includes('Chưa có số đo cân nặng'));
  await openGrowth(other);
  t = await text();
  check('giới tính khác: báo cần giới tính + nút Sửa thông tin hành chính', t.includes('Chưa tính được biểu đồ tăng trưởng') && (await page.getByRole('button', { name: 'Sửa thông tin hành chính' }).count()) === 1);
  await shot('D2-thieu-gioi-tinh');
  await page.getByRole('button', { name: 'Sửa thông tin hành chính' }).click();
  await page.waitForTimeout(600);
  check('nút mở hộp sửa hồ sơ', (await page.locator('[role="dialog"]').count()) >= 1);
  await page.keyboard.press('Escape');
  await page.goto(`${WEB}/patients/${adult.id}`);
  await page.waitForTimeout(2500);
  check('người lớn 30 tuổi: không có tab Tăng trưởng', (await tabButton().count()) === 0);

  // ---------------------------------------------------------------- E. Lỗi
  await page.route('**/growth/by-patient/*', (route) => (route.request().method() === 'GET' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'SERVICE_UNAVAILABLE', message: 'Dịch vụ tạm thời không sẵn sàng.' } }) }) : route.continue()));
  await openGrowth(boy);
  await page.getByRole('button', { name: 'Thử lại' }).first().waitFor({ timeout: 25000 }).catch(() => {}); // truy vấn tự thử lại vài lần trước khi báo lỗi
  t = await text();
  check('lỗi tải: banner tiếng Việt + Thử lại, không lộ mã/stack', (await page.getByRole('button', { name: 'Thử lại' }).count()) >= 1 && !FORBIDDEN.test(t));
  await shot('E1-loi-tai');
  await page.unroute('**/growth/by-patient/*');
  await page.getByRole('button', { name: 'Thử lại' }).first().click();
  await page.locator('svg[role="img"]').first().waitFor({ timeout: 15000 });
  check('Thử lại tải được dữ liệu', true);

  await page.route('**/growth/by-patient/*', (route) => (route.request().method() === 'GET' ? route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found' } }) }) : route.continue()));
  await openGrowth(boy);
  await page.waitForTimeout(2500);
  t = await text();
  check('404 theo bản ghi: màn "không có quyền xem nội dung này" có lối về', t.includes('không có quyền xem nội dung này') && (await page.getByRole('button', { name: /Quay lại|Về trang chủ/ }).count()) >= 1);
  await shot('E2-404');
  await page.unroute('**/growth/by-patient/*');

  await page.route('**/growth/reference-curve*', (route) => route.abort('failed'));
  await openGrowth(boy);
  await page.getByRole('button', { name: 'Thử lại' }).first().waitFor({ timeout: 25000 }).catch(() => {});
  check('đường chuẩn lỗi: báo tại chỗ, các điểm đo vẫn hiển thị', (await page.locator('svg[role="img"]').first().locator('circle').count()) === 6 && (await page.getByRole('button', { name: 'Thử lại' }).count()) >= 1);
  await shot('E3-duong-chuan-loi');
  await page.unroute('**/growth/reference-curve*');

  // ---------------------------------------------------------------- F. In biểu đồ
  await openGrowth(boy);
  await page.locator('svg[role="img"]').first().waitFor({ timeout: 15000 });
  const printed = [];
  page.on('request', (r) => {
    if (r.url().includes('/progress-print')) printed.push(r.postData());
  });
  await page.evaluate(() => {
    window.__printed = 0;
    window.print = () => {
      window.__printed += 1;
    };
  });
  await page.getByRole('button', { name: 'In biểu đồ' }).click();
  await page.waitForTimeout(600);
  if ((await page.locator('[role="dialog"]').count()) > 0) await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__printed >= 1, null, { timeout: 15000 }).catch(() => {});
  check('In: gọi hộp in của trình duyệt', (await page.evaluate(() => window.__printed)) >= 1);
  // Chặn tái phạm lỗi 10/12: đường chuẩn đã nằm trong bộ nhớ đệm (lần in thứ 2 trở đi) thì tờ in vẫn phải mở hộp in (StrictMode huỷ hẹn giờ).
  for (let n = 2; n <= 3; n++) {
    await page.getByRole('button', { name: 'In biểu đồ' }).click();
    await page.waitForTimeout(600);
    if ((await page.locator('[role="dialog"]').count()) > 0) await page.keyboard.press('Enter');
    await page.waitForFunction((k) => window.__printed >= k, n, { timeout: 8000 }).catch(() => {});
  }
  check('In: bấm 3 lần liên tiếp đều mở hộp in (kể cả khi đường chuẩn đã nạp sẵn)', (await page.evaluate(() => window.__printed)) === 3, String(await page.evaluate(() => window.__printed)));
  check('In: nhật ký GROWTH + số biểu đồ, không chứa số đo', printed.some((b) => b && b.includes('"kind":"GROWTH"') && b.includes('"count":4') && !/weight|gram/i.test(b)), JSON.stringify(printed));
  const sheetText = await page.evaluate(() => [...document.querySelectorAll('body > *')].map((e) => e.textContent || '').join('\n'));
  check('tờ in có tiêu đề, người bệnh, ô ký, ghi chú', sheetText.includes('BIỂU ĐỒ TĂNG TRƯỞNG') && sheetText.includes('Bé trai') && sheetText.includes('Bác sĩ khám bệnh') && sheetText.includes('chỉ để tham khảo'));
  check('tờ in có 4 biểu đồ nhỏ', (await page.locator('body > div svg[role="img"]').count()) >= 4);
  await page.emulateMedia({ media: 'print' });
  const pdf = await page.pdf({ format: 'A4' });
  fs.writeFileSync(path.join(OUT, 'F1-in.pdf'), pdf);
  check('xuất PDF khổ A4 từ bản in', pdf.length > 5000, `${pdf.length} byte`);
  await page.emulateMedia({ media: 'screen' });

  // ---------------------------------------------------------------- G. Màn khám
  const encId = await measure(boy, dateAgo(0), 10.4, 79, 47);
  await page.goto(`${WEB}/encounters/${encId}`);
  await page.getByRole('button', { name: 'Tiền sử bệnh' }).click({ timeout: 20000 });
  await page.getByRole('button', { name: 'Tăng trưởng', exact: true }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  t = await text();
  check('màn khám: khung có dòng "Đo … · tuổi" + nút Xem biểu đồ', /Đo \d{2}\/\d{2}\/\d{4} · /.test(t) && (await page.getByRole('button', { name: 'Xem biểu đồ' }).count()) === 1);
  await shot('G1-khung-man-kham');
  await page.getByRole('button', { name: 'Tăng trưởng', exact: true }).click();
  await page.waitForTimeout(300);
  check('thu gọn khung: nút Xem biểu đồ biến mất', (await page.getByRole('button', { name: 'Xem biểu đồ' }).count()) === 0);
  await page.reload();
  await page.getByRole('button', { name: 'Tiền sử bệnh' }).click({ timeout: 20000 });
  await page.getByRole('button', { name: 'Tăng trưởng', exact: true }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(600);
  check('tải lại trang: khung vẫn thu gọn (nhớ lựa chọn)', (await page.getByRole('button', { name: 'Xem biểu đồ' }).count()) === 0);
  await page.getByRole('button', { name: 'Tăng trưởng', exact: true }).click();
  await page.waitForTimeout(300);
  check('xổ lại khung', (await page.getByRole('button', { name: 'Xem biểu đồ' }).count()) === 1);
  await page.getByRole('button', { name: 'Xem biểu đồ' }).click();
  await page.getByRole('dialog', { name: 'Biểu đồ tăng trưởng' }).locator('svg[role="img"]').first().waitFor({ timeout: 15000 });
  t = await text();
  check('hộp biểu đồ: chú giải, ghi chú nằm/đứng, In + Đóng', t.includes('Trung vị (0)') && t.includes('Dưới 24 tháng đo chiều dài nằm') && (await page.getByRole('button', { name: 'In biểu đồ' }).count()) === 1);
  await shot('G2-hop-bieu-do');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('Esc đóng hộp biểu đồ', (await page.getByRole('dialog', { name: 'Biểu đồ tăng trưởng' }).count()) === 0);

  const vitalsBtn = page.getByTitle(/Cập nhật sinh hiệu|Bổ sung sinh hiệu/).first();
  await vitalsBtn.click({ timeout: 10000 }).catch(() => {});
  const vdialog = page.locator('[aria-labelledby="vital-signs-title"]');
  if (await vdialog.count()) {
    await vdialog.locator('#vs-weight').fill('10.5');
    await vdialog.locator('#vs-height').fill('80');
    await page.waitForTimeout(1800);
    t = await vdialog.innerText();
    check('hộp sinh hiệu: Z hiện dưới ô cân nặng và chiều cao khi gõ', (await vdialog.locator('[data-testid="growth-hint-WEIGHT_FOR_AGE"]').count()) === 1 && (await vdialog.locator('[data-testid="growth-hint-LENGTH_HEIGHT_FOR_AGE"]').count()) === 1);
    check('hộp sinh hiệu: khung tóm tắt Cân nặng/chiều dài + BMI', /cân nặng \/ chiều dài/i.test(t) && /BMI \/ tuổi/i.test(t));
    await shot('G3-sinh-hieu-z');
    await vdialog.locator('#vs-weight').fill('40');
    await page.waitForTimeout(1800);
    t = await vdialog.innerText();
    check('số đo bất thường: cảnh báo kiểm tra lại, vẫn lưu được', t.includes('Vẫn lưu được') && (await vdialog.getByRole('button', { name: 'Lưu sinh hiệu' }).isEnabled()));
    await shot('G4-sinh-hieu-bat-thuong');
    await vdialog.locator('#vs-weight').fill('10.6');
    await vdialog.locator('#vs-weight').press('Enter');
    await vdialog.waitFor({ state: 'detached', timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(2500);
    await shot('G5-sau-luu');
    // Tài khoản quản trị của công ty thử không có quyền ghi sinh hiệu: chấp nhận cả hai kết cục — lưu được (số đo mới ở máy chủ) hoặc báo tiếng Việt tại hộp và GIỮ nguyên số đang nhập.
    const after = (await api('GET', `/growth/by-patient/${boy.id}?useCorrectedAge=true`)).body;
    const saved = after.items.some((i) => i.weightGram === 10600);
    const kept = (await vdialog.count()) > 0 && (await vdialog.locator('#vs-weight').inputValue()) === '10.6' && /không có quyền|Không lưu được/.test(await vdialog.innerText());
    check('lưu sinh hiệu: lưu được hoặc báo lỗi tiếng Việt và giữ số đang nhập', saved || kept, saved ? 'đã lưu' : 'báo lỗi quyền, giữ dữ liệu');
  } else {
    check('mở được hộp sinh hiệu ở màn khám', false);
  }

  // ---------------------------------------------------------------- H. Độ đậm, cỡ màn hình, loại phòng khám khác
  await openGrowth(boy);
  await page.locator('svg[role="img"]').first().waitFor({ timeout: 15000 });
  const weights = await page.evaluate(() => {
    const out = new Set();
    for (const el of document.querySelectorAll('main *')) {
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) out.add(Number(getComputedStyle(el).fontWeight));
    }
    return [...out].sort();
  });
  check('độ đậm chữ trong tab: tối đa semibold (không ≥ 700)', weights.every((w) => w <= 600), weights.join(','));
  for (const [w, h] of [[1280, 800], [1920, 1080], [2560, 1440]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(500);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${w}px: không tràn ngang`, overflow <= 1, String(overflow));
    await shot(`H-${w}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  check('không lỗi JS trong suốt phiên', page.errors.length === 0, page.errors.slice(0, 2).join(' | '));

  await setSpecialty('general');
  await page.goto(`${WEB}/patients/${boy.id}`);
  await page.waitForTimeout(2500);
  check('chi nhánh trả về Đa khoa: tab Tăng trưởng biến mất', (await tabButton().count()) === 0);

  await browser.close();
  console.log(failed === 0 ? '\nTẤT CẢ ĐẠT' : `\n${failed} MỤC LỖI`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((e) => {
  console.error('KỊCH BẢN LỖI:', e);
  process.exit(2);
});
