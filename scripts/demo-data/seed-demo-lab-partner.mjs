#!/usr/bin/env node
/**
 * Dựng dữ liệu cho buổi CHỤP ẢNH BÀI 9 — GỬI MẪU CHO ĐỐI TÁC XÉT NGHIỆM, mở rộng bộ dữ liệu mẫu của `scripts/demo-data` (chạy sau rebuild-demo.mjs, SAU 11:30 của ngày chụp):
 *   1. Hai đối tác xét nghiệm (tên tự đặt, không phải đơn vị thật), 8 dịch vụ gửi đối tác, dịch vụ nào cũng có giá trả riêng của từng đối tác.
 *   2. 8 phiếu giao mẫu trong tháng, chia đều hai đối tác: đã duyệt xong · đã nhận kết quả chờ bác sĩ duyệt · đã gửi chưa có kết quả.
 *   3. Vài mẫu "Chờ gửi" của hôm nay để mở hộp "Gửi mẫu đi" và in Phiếu giao mẫu (phiếu chỉ in được lúc lập).
 *   4. Kết quả PDF (Chrome vẽ, có dòng "dữ liệu mẫu") đính vào lượt khám; công nợ hai đối tác khác 0, có một lần thanh toán. Không lập sẵn biên bản đối chiếu.
 * Ngày gửi/nhận/duyệt rải trong tháng nên chạy với API PHỤ nạp `fake-clock.cjs` (chạy trong apps/api):
 *   FAKE_CLOCK_FILE=<tệp>.json NODE_ENV=production PORT=3002 node --require ../../scripts/demo-data/fake-clock.cjs dist/main.js
 *   DEMO_TENANT_ID=<id> DEMO_API=http://localhost:3002/api/v1 FAKE_CLOCK_FILE=<tệp>.json node scripts/demo-data/seed-demo-lab-partner.mjs
 * Chỉ gọi API (không SQL, không sửa schema, không xoá, không đụng hồ sơ có sẵn). Chạy lại không tạo trùng: bệnh nhân tìm theo số điện thoại, mỗi bệnh nhân một lượt khám,
 * mỗi bước đọc trạng thái hiện tại rồi mới làm tiếp (chỉ đi tới).
 */
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const API = process.env.DEMO_API ?? 'http://localhost:3002/api/v1';
const CLOCK_FILE = process.env.FAKE_CLOCK_FILE;
const TENANT = process.env.DEMO_TENANT_ID;
if (!CLOCK_FILE || !TENANT) throw new Error('Thiếu FAKE_CLOCK_FILE hoặc DEMO_TENANT_ID (xem đầu tệp này).');
const PASSWORD = process.env.DEMO_PASSWORD ?? 'HoaHung@2026';
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ADMIN = 'hoangnam', CASHIER = 'letan.thuha', LAB = 'xn.minhkhang';

const log = (...a) => console.log(...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const vnDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const vnHour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hour12: false }).format(new Date()));
const TODAY = vnDate();
const dayAgo = (n) => {
  let t = new Date(`${TODAY}T12:00:00+07:00`).getTime() - n * 86_400_000;
  if (new Date(t).getUTCDay() === 0) t -= 86_400_000; // Chủ nhật nghỉ → lùi về thứ Bảy
  const d = vnDate(new Date(t));
  return d.slice(0, 7) === TODAY.slice(0, 7) ? d : `${TODAY.slice(0, 7)}-01`;
};
const nextWorkday = (date) => {
  let t = new Date(`${date}T12:00:00+07:00`).getTime() + 86_400_000;
  if (new Date(t).getUTCDay() === 0) t += 86_400_000;
  const d = vnDate(new Date(t));
  return d > TODAY ? TODAY : d;
};
const at = (date, hhmm) => new Date(`${date}T${hhmm}:00+07:00`).toISOString();

// ---------- API: token theo tài khoản; đồng hồ giả nhảy ngày làm token cũ hết hạn (401) thì đăng nhập lại ----------
const tokens = {};
let clock = '';
async function setClock(date, hhmm) {
  if (clock === `${date} ${hhmm}`) return;
  if (clock.slice(0, 10) !== date) for (const u of Object.keys(tokens)) delete tokens[u];
  clock = `${date} ${hhmm}`;
  writeFileSync(CLOCK_FILE, JSON.stringify({ fakeMs: new Date(at(date, hhmm)).getTime(), realMs: Date.now() }));
  await sleep(300); // API phụ đọc lại tệp mỗi 100 ms
}
async function login(user) {
  for (let i = 0; ; i += 1) {
    const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: user, password: PASSWORD }) });
    if (r.ok) return (await r.json()).data.accessToken;
    if (r.status !== 429 || i >= 6) throw new Error(`Đăng nhập ${user} thất bại (${r.status}). Kiểm tra DEMO_TENANT_ID/DEMO_PASSWORD.`);
    await sleep(15_000); // giới hạn số lần đăng nhập mỗi phút
  }
}
async function call(user, method, path, body, form) {
  for (let i = 0; ; i += 1) {
    tokens[user] ??= await login(user);
    const headers = { Authorization: `Bearer ${tokens[user]}` };
    if (!form) headers['Content-Type'] = 'application/json';
    if (method !== 'GET') headers['Idempotency-Key'] = randomUUID();
    const res = await fetch(`${API}${path}`, { method, headers, body: form ?? (body === undefined ? undefined : JSON.stringify(body)) });
    if (res.status === 401 && i === 0) { delete tokens[user]; continue; }
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = text; }
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 400)}`);
    return json?.data !== undefined ? json.data : json;
  }
}
const get = (u, p) => call(u, 'GET', p);
const N = (content) => ({ content });

// ---------- Danh mục: đối tác, chỉ số, dịch vụ + giá trả theo từng cặp ----------
const PARTNERS = {
  A: { name: 'Trung tâm Xét nghiệm Thanh Hạ Lam', short: 'THANH HẠ LAM', color: '#0f766e' },
  B: { name: 'Trung tâm Xét nghiệm Vĩnh Trà Sơn', short: 'VĨNH TRÀ SƠN', color: '#9a3412' },
};
const ref = (lowValue, highValue, displayText) => [{ sex: 'ANY', ageFromYears: 18, ...(lowValue === null ? {} : { lowValue }), highValue, ...(displayText ? { displayText, highInclusive: false } : {}) }];
/** Mỗi dịch vụ một chỉ số. `cost` = giá trả đối tác A/B (đồng); `main` = đối tác mặc định. */
const SERVICES = {
  TSH: { name: 'Định lượng TSH', cat: 'Miễn dịch', amount: 160000, cost: { A: 85000, B: 98000 }, main: 'A', unit: 'µIU/mL', decimals: 2, refs: ref(0.27, 4.2), refText: '0,27 – 4,20' },
  FT4: { name: 'Định lượng FT4 (Thyroxine tự do)', cat: 'Miễn dịch', amount: 160000, cost: { A: 95000, B: 79000 }, main: 'B', unit: 'pmol/L', decimals: 1, refs: ref(12, 22), refText: '12,0 – 22,0' },
  FT3: { name: 'Định lượng FT3 (Triiodothyronine tự do)', cat: 'Miễn dịch', amount: 160000, cost: { A: 92000, B: 82000 }, main: 'B', unit: 'pmol/L', decimals: 1, refs: ref(3.1, 6.8), refText: '3,1 – 6,8' },
  ATPO: { name: 'Định lượng Anti-TPO', cat: 'Miễn dịch', amount: 320000, cost: { A: 185000, B: 215000 }, main: 'A', unit: 'IU/mL', decimals: 1, refs: ref(null, 34, '< 34'), refText: '< 34,0' },
  AFP: { name: 'Định lượng AFP', cat: 'Miễn dịch', amount: 220000, cost: { A: 132000, B: 108000 }, main: 'B', unit: 'ng/mL', decimals: 2, refs: ref(null, 7, '< 7.0'), refText: '< 7,00' },
  CEA: { name: 'Định lượng CEA', cat: 'Miễn dịch', amount: 250000, cost: { A: 140000, B: 162000 }, main: 'A', unit: 'ng/mL', decimals: 2, refs: ref(null, 5, '< 5.0'), refText: '< 5,00' },
  PSA: { name: 'Định lượng PSA toàn phần', cat: 'Miễn dịch', amount: 240000, cost: { A: 145000, B: 119000 }, main: 'B', unit: 'ng/mL', decimals: 2, refs: ref(null, 4, '< 4.0'), refText: '< 4,00' },
  VITD: { name: 'Định lượng 25-OH Vitamin D', cat: 'Sinh hoá', amount: 480000, cost: { A: 295000, B: 345000 }, main: 'A', unit: 'ng/mL', decimals: 1, refs: ref(30, 100), refText: '30,0 – 100,0' },
};
const INDICATOR = { TSH: 'TSH', FT4: 'FT4', FT3: 'FT3', ATPO: 'Anti-TPO', AFP: 'AFP', CEA: 'CEA', PSA: 'PSA toàn phần', VITD: '25-OH Vitamin D' };

// ---------- Bác sĩ theo Khoa (như seed-demo-paraclinical-queue.mjs) ----------
const DOCTORS = {
  'bs.thanhphong': { dept: 'Khoa Nội tổng quát', exam: 'Khám Nội tổng quát', price: 150000 },
  'bs.quocviet': { dept: 'Khoa Nội tiết', exam: 'Khám Nội tiết - Đái tháo đường', price: 180000 },
  'bs.maianh': { dept: 'Khoa Tiêu hóa', exam: 'Khám Tiêu hóa - Gan mật', price: 180000 },
};

/** Bệnh nhân do script đặt tên, không phải người thật. `values` = kết quả đối tác trả. */
const P = (fullName, dob, gender, last2, street) => ({ fullName, dob, gender, phone: `09031155${last2}`, nationalId: `079${gender === 'female' ? 1 : 0}${dob.slice(2, 4)}0555${last2}`, street });
const THYROID = 'Bướu cổ, hồi hộp, mệt mỏi';
/** Một nhóm = một phiếu giao mẫu. stage: APPROVED (đã duyệt) · RECEIVED (chờ duyệt) · SENT (chưa có kết quả) · COLLECTED (chờ gửi, chưa lập phiếu). */
const GROUPS = [
  { partner: 'A', ago: 21, stage: 'APPROVED', note: 'Nhân viên đối tác nhận mẫu lúc 10h30, thùng lạnh số 2', cases: [
    { person: P('Lâm Thị Bích Phượng', '1982-04-16', 'female', '70', '52 Cách Mạng Tháng Tám'), doctor: 'bs.quocviet', dx: 'E05.9', reason: 'Hồi hộp, sụt cân, run tay', values: { TSH: '0.03', FT4: '34.6', ATPO: '128.4' }, conclusion: 'TSH giảm, FT4 và Anti-TPO tăng, phù hợp cường giáp. Theo dõi điều trị.' },
    { person: P('Đoàn Minh Quân', '1961-11-02', 'male', '71', '17 Lý Chính Thắng'), doctor: 'bs.thanhphong', dx: 'N40', reason: 'Tiểu đêm nhiều lần, tiểu yếu', values: { PSA: '2.86', VITD: '24.5' }, conclusion: 'PSA trong giới hạn. Vitamin D thấp nhẹ, bổ sung theo toa.' },
  ] },
  { partner: 'B', ago: 16, stage: 'APPROVED', note: 'Nhân viên đối tác nhận mẫu lúc 10h30', cases: [
    { person: P('Tô Thị Hồng Nhung', '1974-07-23', 'female', '72', '205 Nguyễn Đình Chiểu'), doctor: 'bs.maianh', dx: 'K76.0', reason: 'Gan nhiễm mỡ, tầm soát định kỳ', values: { AFP: '3.12', CEA: '1.87' }, conclusion: 'AFP và CEA trong giới hạn bình thường.' },
    { person: P('Trịnh Văn Khải', '1978-01-30', 'male', '73', '88 Trần Quốc Thảo'), doctor: 'bs.quocviet', dx: 'E03.9', reason: 'Mệt mỏi, tăng cân, sợ lạnh', values: { TSH: '9.74', FT4: '10.2' }, conclusion: 'TSH tăng, FT4 giảm nhẹ, phù hợp suy giáp.' },
  ] },
  { partner: 'A', ago: 10, stage: 'APPROVED', note: 'Nhân viên đối tác nhận mẫu lúc 10h30, thùng lạnh số 1', cases: [
    { person: P('Mai Thị Diễm Phúc', '1988-09-12', 'female', '74', '31 Huỳnh Tịnh Của'), doctor: 'bs.quocviet', dx: 'E04.1', reason: THYROID, values: { TSH: '1.95', FT3: '4.9', FT4: '16.3' }, conclusion: 'Chức năng tuyến giáp bình thường.' },
  ] },
  { partner: 'B', ago: 6, stage: 'APPROVED', note: 'Nhân viên đối tác nhận mẫu lúc 10h30', cases: [
    { person: P('Châu Quốc Toản', '1966-03-08', 'male', '75', '140 Pasteur'), doctor: 'bs.maianh', dx: 'K76.0', reason: 'Đầy bụng, ăn kém, tầm soát gan', values: { AFP: '4.05', PSA: '1.42' }, conclusion: 'Các chỉ số trong giới hạn bình thường.' },
    { person: P('Hồ Thị Yến Oanh', '1970-12-19', 'female', '76', '9 Ngô Thời Nhiệm'), doctor: 'bs.thanhphong', dx: 'E55.9', reason: 'Đau mỏi cơ, chuột rút về đêm', values: { VITD: '17.8' }, conclusion: 'Thiếu vitamin D, bổ sung và kiểm tra lại sau ba tháng.' },
  ] },
  { partner: 'A', ago: 2, stage: 'RECEIVED', note: 'Nhân viên đối tác nhận mẫu lúc 10h30, thùng lạnh số 2', cases: [
    { person: P('Dương Văn Nghĩa', '1980-05-25', 'male', '77', '66 Trương Định'), doctor: 'bs.quocviet', dx: 'E04.2', reason: THYROID, values: { TSH: '0.18', ATPO: '46.2' } },
    { person: P('Phùng Thị Lệ Thu', '1963-08-14', 'female', '78', '23 Bà Huyện Thanh Quan'), doctor: 'bs.thanhphong', dx: 'E55.9', reason: 'Đau nhức xương khớp', values: { VITD: '21.3' } },
  ] },
  { partner: 'B', ago: 1, stage: 'RECEIVED', note: 'Nhân viên đối tác nhận mẫu lúc 10h30', cases: [
    { person: P('Lưu Đức Thịnh', '1972-02-11', 'male', '79', '178 Hai Bà Trưng'), doctor: 'bs.maianh', dx: 'K76.0', reason: 'Tầm soát gan mật định kỳ', values: { AFP: '8.36', CEA: '3.41' } },
  ] },
  { partner: 'A', ago: 0, stage: 'SENT', note: 'Nhân viên đối tác nhận mẫu lúc 10h30, thùng lạnh số 1', cases: [
    { person: P('Tạ Thị Minh Nguyệt', '1986-10-03', 'female', '80', '12 Phùng Khắc Khoan'), doctor: 'bs.quocviet', dx: 'E04.1', reason: THYROID, values: { TSH: '', FT4: '' } },
    { person: P('Quách Văn Hậu', '1959-06-21', 'male', '81', '77 Mạc Đĩnh Chi'), doctor: 'bs.thanhphong', dx: 'N40', reason: 'Tiểu đêm, tiểu rắt', values: { PSA: '' } },
  ] },
  { partner: 'B', ago: 0, stage: 'SENT', note: 'Nhân viên đối tác nhận mẫu lúc 10h30', cases: [
    { person: P('Kiều Ngọc Lan Chi', '1990-01-17', 'female', '82', '41 Tú Xương'), doctor: 'bs.quocviet', dx: 'E03.9', reason: 'Rụng tóc, mệt mỏi kéo dài', values: { FT3: '', FT4: '' } },
  ] },
  { partner: null, ago: 0, stage: 'COLLECTED', cases: [
    { person: P('Nghiêm Thị Thu Hương', '1984-03-05', 'female', '83', '59 Võ Văn Tần'), doctor: 'bs.quocviet', dx: 'E04.2', reason: THYROID, values: { TSH: '', FT4: '', ATPO: '' } },
    { person: P('Bành Quang Vinh', '1968-09-28', 'male', '84', '103 Nguyễn Thị Minh Khai'), doctor: 'bs.maianh', dx: 'K76.0', reason: 'Tầm soát gan mật định kỳ', values: { AFP: '', CEA: '' } },
    { person: P('Thái Thị Kim Xuyến', '1977-12-07', 'female', '85', '36 Kỳ Đồng'), doctor: 'bs.thanhphong', dx: 'E55.9', reason: 'Đau mỏi cơ, mất ngủ', values: { VITD: '' } },
  ] },
];
const LEVEL = { COLLECTED: 0, SENT: 1, RECEIVED: 2, APPROVED: 3 };

async function ensureCatalog() {
  const settings = await get(ADMIN, '/clinic-settings');
  if (!settings.labPartnerEnabled) { await call(ADMIN, 'PATCH', '/clinic-settings', { labPartnerEnabled: true, version: settings.version }); log('Đã bật "Dùng đối tác xét nghiệm".'); }
  const suppliers = (await get(ADMIN, '/suppliers')).items;
  for (const p of Object.values(PARTNERS)) {
    p.id = suppliers.find((s) => s.name === p.name)?.id;
    if (!p.id) { p.id = (await call(ADMIN, 'POST', '/suppliers', { name: p.name, isLabPartner: true })).id; log('Đã thêm đối tác', p.name); }
  }
  const have = (await get(ADMIN, '/lab-indicators?limit=200')).items;
  const cats = Object.fromEntries((await get(ADMIN, '/reference-catalog/TECH_SERVICE_CATEGORY')).items.map((c) => [c.name, c.code]));
  const serum = (await get(ADMIN, '/reference-catalog/SPECIMEN_TYPE')).items.find((c) => c.name === 'Huyết thanh').code;
  const lab = (await get(ADMIN, '/departments')).items.find((d) => d.name === 'Khoa Xét nghiệm')?.id;
  const services = (await get(ADMIN, '/technical-services?limit=100')).items;
  for (const [i, [key, s]] of Object.entries(SERVICES).entries()) {
    s.indicatorId = have.find((x) => x.name === INDICATOR[key])?.id;
    if (!s.indicatorId) s.indicatorId = (await call(ADMIN, 'POST', '/lab-indicators', { name: INDICATOR[key], abbreviation: key === 'ATPO' ? 'Anti-TPO' : key === 'VITD' ? 'Vit D' : key, unit: s.unit, valueType: 'NUMBER', decimals: s.decimals, sortOrder: 50 + i, references: s.refs })).id;
    s.id = services.find((x) => x.name === s.name)?.id;
    if (s.id) continue;
    s.id = (await call(ADMIN, 'POST', '/technical-services', {
      name: s.name, serviceKind: 'LAB', isPerformedInHouse: true, sentToPartner: true, categoryCode: cats[s.cat], specimenTypeCode: serum, departmentId: lab, turnaroundMinutes: 1440, sortOrder: 50 + i,
      prices: [{ priceTypeCode: 'THUONG', unitCode: 'DV00048', amount: s.amount, effectiveFrom: '2026-01-01' }],
      partnerPrices: ['A', 'B'].map((k) => ({ supplierId: PARTNERS[k].id, amount: s.cost[k], isDefault: s.main === k })), indicators: [{ indicatorId: s.indicatorId }],
    })).id;
    log('Đã thêm dịch vụ', s.name);
  }
}

// ---------- Một ca: bệnh nhân → tiếp nhận, thu tiền → khám, chỉ định, thu tiền → lấy mẫu ----------
let baseData;
async function loadBase() {
  const [departments, doctors, examTypes, sample] = [
    (await get(ADMIN, '/departments')).items, (await get(ADMIN, '/appointments/doctors')).items, (await get(ADMIN, '/reference-catalog/EXAM_TYPE')).items, (await get(ADMIN, '/patients?limit=1')).items[0],
  ];
  const detail = await get(ADMIN, `/patients/${sample.id}`);
  baseData = { departments, doctors, examTypes, address: detail.address ?? sample.address };
}
function doctorOf(username) {
  const d = DOCTORS[username];
  const doctor = baseData.doctors.find((x) => x.departmentId === baseData.departments.find((y) => y.name === d.dept)?.id);
  const exam = baseData.examTypes.find((x) => x.name === d.exam);
  if (!doctor || !exam) throw new Error(`Thiếu bác sĩ/dịch vụ khám của ${d.dept} — chạy rebuild-demo.mjs trước.`);
  return { id: doctor.id, services: [{ examTypeCode: exam.code, examTypeName: exam.name, priceTypeCode: 'THUONG', unitCode: 'DV00048', examTypePrice: d.price, quantity: 1 }] };
}
async function pay(encId, invoiceId) {
  const inv = await get(CASHIER, `/billing/invoices/${encId}${invoiceId ? `?invoiceId=${invoiceId}` : ''}`);
  const cur = inv.invoice ?? inv;
  if (cur.status !== 'PAID') await call(CASHIER, 'POST', `/billing/invoices/${encId}/pay`, { ...(invoiceId ? { invoiceId } : {}), method: 'CASH', version: cur.version });
}

async function prepareCase(c, date, slot) {
  const p = c.person;
  c.patient = (await get(ADMIN, `/patients?limit=20&q=${p.phone}`)).items.find((x) => x.phone === p.phone);
  const encounters = c.patient ? (await get(ADMIN, `/encounters/by-patient/${c.patient.id}/history?limit=5`)).items : [];
  c.encId = encounters[0]?.encounterId;
  const hh = (h, m) => `${String(h).padStart(2, '0')}:${String(m + slot * 7).padStart(2, '0')}`;
  if (!c.patient) {
    await setClock(date, hh(8, 0));
    c.patient = await call(ADMIN, 'POST', '/patients', {
      fullName: p.fullName, dob: p.dob, gender: p.gender, phone: p.phone, nationalId: p.nationalId, nationalIdIssuedAt: '2023-03-15', nationalIdIssuedPlace: 'Cục Cảnh sát quản lý hành chính về trật tự xã hội',
      ethnicity: '1', nationality: 'VNM', occupation: 'NV_VP', address: { ward: baseData.address.ward, province: baseData.address.province, street: p.street },
    });
  }
  const doctor = doctorOf(c.doctor);
  if (!c.encId) {
    await setClock(date, hh(8, 5));
    const reg = await call(ADMIN, 'POST', '/reception/direct', {
      isPriority: false, allowsDeferredPayment: false, patientSourceCode: 'TU_DEN', examFormCode: 'THUONG', receptionTypeCode: 'KHAM_MOI', patientId: c.patient.id, checkedInAt: at(date, hh(8, 3)),
      chiefComplaint: c.reason, services: doctor.services, doctorId: doctor.id,
      pulse: 78 + slot * 3, temperatureC: 36.7, respiratoryRate: 18, spo2: 98, bpSystolic: 122 + slot * 4, bpDiastolic: 78 + slot * 2, weightGram: p.gender === 'female' ? 54000 : 68000, heightMm: p.gender === 'female' ? 1570 : 1680,
    });
    c.encId = reg.encounterId ?? reg.id ?? reg.encounter?.id;
  }
  // Đồng hồ chỉ lùi về ngày của ca khi ca còn việc phải làm (chạy lại thì các ca đã xong không bị đụng).
  const consult = await get(ADMIN, `/encounters/${c.encId}/consultation`);
  let enc = consult.encounter ?? consult;
  c.closed = enc.status === 'COMPLETED';
  if (enc.status === 'CHECKED_IN') {
    await setClock(date, hh(8, 10));
    await pay(c.encId);
    await setClock(date, hh(8, 40));
    enc = (await get(c.doctor, `/encounters/${c.encId}/consultation`));
    await call(c.doctor, 'POST', `/encounters/${c.encId}/start`, { version: (enc.encounter ?? enc).version });
  }
  let { order } = await get(c.doctor, `/encounters/${c.encId}/clinical-orders`);
  if (!order?.items?.length) {
    await setClock(date, hh(8, 45));
    ({ order } = await call(c.doctor, 'PUT', `/encounters/${c.encId}/clinical-orders`, { items: Object.keys(c.values).map((k) => ({ performance: 'IN_HOUSE', technicalServiceId: SERVICES[k].id, quantity: 1 })), packages: [] }));
  }
  for (const inv of (order.invoices ?? []).filter((x) => x.invoiceType === 'PARACLINICAL' && x.status !== 'PAID')) { await setClock(date, hh(9, 5)); await pay(c.encId, inv.invoiceId); }
  if (order.items.some((i) => i.status === 'ORDERED')) {
    await setClock(date, hh(9, 20));
    const { state } = await call(LAB, 'POST', `/paraclinical/lab/orders/${order.id}/specimen-collection/open`, {});
    const tubes = state.tubes.filter((t) => t.status === 'PENDING');
    if (tubes.length) {
      await call(LAB, 'POST', '/paraclinical/lab/specimen-tubes/print', { tubeIds: tubes.map((t) => t.id) });
      await call(LAB, 'POST', '/paraclinical/lab/specimen-tubes/collect', { tubes: tubes.map((t) => ({ tubeId: t.id, via: 'MANUAL' })) });
    }
  }
  c.itemKey = Object.fromEntries(order.items.map((i) => [i.id, Object.keys(SERVICES).find((k) => SERVICES[k].id === i.technicalServiceId)]));
}

/** Lấy mẫu xong bệnh nhân về, kết quả đối tác trả sau: hoàn tất lượt khám ngay trong ngày để không treo lượt khám ngày cũ. */
async function completeCase(c, date) {
  if (c.closed) return;
  await setClock(date, '11:00');
  await call(c.doctor, 'PUT', `/encounters/${c.encId}/diagnoses`, { diagnoses: [{ icd10Code: c.dx, type: 'PRIMARY' }] });
  await call(c.doctor, 'PUT', `/encounters/${c.encId}/clinical-note`, {
    reasonForVisit: N(`${c.reason}.`), illnessProgress: N('Triệu chứng xuất hiện vài tuần nay, chưa điều trị gì.'), preliminaryDiagnosis: N('Theo dõi, chờ kết quả xét nghiệm gửi đối tác'), generalExam: N('Tỉnh, tiếp xúc tốt, da niêm hồng.'),
    regionalExam: N('Tim đều, phổi trong, bụng mềm.'), plan: N('Gửi mẫu xét nghiệm, hẹn báo kết quả sau 1 ngày.'), conclusion: N('Theo dõi ngoại trú, điều trị theo kết quả xét nghiệm.'), doctorAdvice: N('Nghỉ ngơi, ăn uống điều độ, tái khám khi có kết quả.'),
  });
  const cur = await get(c.doctor, `/encounters/${c.encId}/consultation`);
  await call(c.doctor, 'POST', `/encounters/${c.encId}/complete`, { version: (cur.encounter ?? cur).version });
}

// ---------- PDF kết quả của đối tác (minh hoạ) ----------
let browser;
async function resultPdf(partner, c, row, dispatchNo, date) {
  if (!browser) browser = await createRequire(new URL('../../apps/api/package.json', import.meta.url))('puppeteer-core').launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
  const vi = (v) => v.replace('.', ',');
  const out = (s, v) => { const [r] = s.refs, n = Number(v); return n > r.highValue ? '↑ Cao' : r.lowValue !== undefined && n < r.lowValue ? '↓ Thấp' : ''; };
  const rows = Object.entries(c.values).map(([k, v], i) => { const s = SERVICES[k], f = out(s, v); return `<tr><td class="c">${i + 1}</td><td>${s.name}</td><td class="c ${f ? 'b' : ''}">${vi(v)}</td><td class="c b">${f}</td><td class="c">${s.refText}</td><td class="c">${s.unit}</td></tr>`; }).join('');
  const page = await browser.newPage();
  await page.setContent(`<html><head><meta charset="utf-8"><style>body{font:14px Arial;color:#111;margin:0}h1{font-size:22px;text-align:center;margin:26px 0 18px}table{width:100%;border-collapse:collapse}
.h{display:flex;justify-content:space-between;border-bottom:3px solid ${partner.color};padding-bottom:12px}.n{font-size:20px;font-weight:bold;color:${partner.color}}.i td{padding:4px 0;width:50%}.r{margin-top:18px}.r th{background:${partner.color};color:#fff;padding:9px 6px;font-size:13px}.r td{border:1px solid #cbd5e1;padding:10px 8px}
.c{text-align:center}.b{font-weight:bold}.s{display:flex;justify-content:space-between;margin-top:46px;text-align:center}.f{margin-top:120px;border-top:1px solid #cbd5e1;padding-top:8px;font-size:11px;color:#64748b}</style></head><body>
<div class="h"><div><div class="n">${partner.short}</div><div>${partner.name}</div></div><div style="text-align:right">Mã ống: <b>${row.tubeSid ?? ''}</b><br>Phiếu giao mẫu: <b>${dispatchNo}</b></div></div>
<h1>PHIẾU KẾT QUẢ XÉT NGHIỆM</h1>
<table class="i"><tr><td>Họ tên: <b>${c.person.fullName}</b></td><td>Năm sinh: <b>${c.person.dob.slice(0, 4)}</b> &nbsp; Giới tính: <b>${c.person.gender === 'female' ? 'Nữ' : 'Nam'}</b></td></tr>
<tr><td>Mã bệnh nhân: <b>${c.patient.patientCode}</b></td><td>Loại mẫu: <b>Huyết thanh</b></td></tr><tr><td>Đơn vị gửi mẫu: <b>Phòng khám gửi</b></td><td>Ngày trả kết quả: <b>${date.split('-').reverse().join('/')}</b></td></tr></table>
<table class="r"><tr><th>STT</th><th>Xét nghiệm</th><th>Kết quả</th><th>Đánh giá</th><th>Khoảng tham chiếu</th><th>Đơn vị</th></tr>${rows}</table>
<div class="s"><div style="width:45%"></div><div style="width:45%"><b>Phụ trách phòng xét nghiệm</b><br><i>(đã xác nhận)</i></div></div><div class="f">Dữ liệu mẫu minh hoạ, không phải kết quả của người thật.</div></body></html>`);
  const pdf = Buffer.from(await page.pdf({ format: 'A4', printBackground: true, margin: { top: '16mm', bottom: '14mm', left: '16mm', right: '16mm' } }));
  await page.close();
  return pdf;
}

/** Các dòng của một ca ở một tab hàng đợi đối tác (tìm theo mã bệnh nhân, chỉ nhận đúng dòng chỉ định của ca). */
const rowsOf = async (tab, c) => (await get(ADMIN, `/lab-partner-dispatch/${tab}?q=${c.patient.patientCode}`)).items.filter((r) => c.itemKey[r.itemId]);

async function runGroup(g) {
  const date = dayAgo(g.ago), partner = PARTNERS[g.partner];
  for (const [i, c] of g.cases.entries()) await prepareCase(c, date, i);
  if (LEVEL[g.stage] >= LEVEL.SENT) {
    const pending = [];
    for (const c of g.cases) pending.push(...(await rowsOf('pending', c)));
    if (pending.length) {
      await setClock(date, '10:30');
      const sent = await call(LAB, 'POST', '/lab-partner-dispatch', { supplierId: partner.id, itemIds: pending.map((r) => r.itemId), note: g.note });
      log(`${date}: phiếu ${sent.dispatchNo} → ${partner.name}, ${pending.length} mẫu.`);
    }
  }
  for (const c of g.cases) await completeCase(c, date);
  if (LEVEL[g.stage] >= LEVEL.RECEIVED) {
    const back = nextWorkday(date);
    for (const c of g.cases) {
      const rows = await rowsOf('sent', c);
      if (rows.length) {
        await setClock(back, '08:30');
        const fd = new FormData();
        fd.set('data', JSON.stringify({ itemIds: rows.map((r) => r.itemId) }));
        fd.set('file', new Blob([await resultPdf(partner, c, rows[0], rows[0].dispatchNo, back)], { type: 'application/pdf' }), `KQ-${c.patient.patientCode}-${rows[0].dispatchNo}.pdf`);
        await call(LAB, 'POST', '/lab-partner-dispatch/results', undefined, fd);
        for (const r of rows) { const k = c.itemKey[r.itemId]; await call(LAB, 'PUT', `/lab-partner-dispatch/items/${r.itemId}/indicators`, { values: [{ indicatorId: SERVICES[k].indicatorId, valueText: c.values[k] }] }); }
      }
      if (g.stage !== 'APPROVED') continue;
      for (const r of (await rowsOf('done', c)).filter((x) => x.approval === 'PENDING')) {
        await setClock(back, '09:15');
        await call(c.doctor, 'POST', `/lab-partner-dispatch/items/${r.itemId}/approve`, { conclusionText: c.conclusion });
      }
    }
  }
}

/** Thanh toán một phần cho đối tác A để sổ công nợ có cả dòng giảm nợ; đã có phiếu chi thì thôi. */
async function ensurePayment() {
  const { items } = await get(ADMIN, `/supplier-debt/payments?supplierId=${PARTNERS.A.id}`);
  if (items.length) return;
  const accounts = (await get(ADMIN, '/cash-accounts')).items;
  const cash = accounts.find((a) => a.isActive !== false && /mặt/i.test(a.name)) ?? accounts[0];
  await setClock(dayAgo(8), '15:00');
  await call(ADMIN, 'POST', `/supplier-debt/${PARTNERS.A.id}/payment`, { amount: 500000, paymentMethodCode: 'CASH', cashAccountId: cash.id, note: 'Thanh toán đợt 1 trong tháng' });
  log('Đã ghi thanh toán 500.000 đ cho', PARTNERS.A.name);
}

// ---------- Chạy ----------
if (vnHour < 11) throw new Error('Chạy sau 11:30: các ca của hôm nay có mốc giờ đến 11:00.');
log(`Dựng dữ liệu chụp bài 9 (gửi mẫu đối tác) — hôm nay ${TODAY}`);
try {
  await setClock(TODAY, '11:15');
  await ensureCatalog();
  await loadBase();
  for (const [i, g] of GROUPS.entries()) {
    await runGroup(g);
    if (i === 2) await ensurePayment();
  }
  await setClock(TODAY, '11:15');

  log('\n===== KẾT QUẢ =====');
  for (const [k, p] of Object.entries(PARTNERS)) {
    const s = await get(ADMIN, `/supplier-debt/${p.id}/summary`);
    const st = await get(ADMIN, `/lab-partner-statement/${p.id}?from=${TODAY.slice(0, 7)}-01&to=${TODAY}&basis=SENT`);
    log(`Đối tác ${k}: ${p.name} — còn nợ ${s.balance.toLocaleString('vi-VN')} đ; tháng này ${st.items.length} mẫu (${st.summary.doneCount} có kết quả, ${st.summary.waitingCount} chờ) · /suppliers/${p.id}`);
  }
  const state = { COLLECTED: 'Chờ gửi', SENT: 'Đã gửi, chưa có kết quả', RECEIVED: 'Đã nhận kết quả, chờ duyệt', APPROVED: 'Đã duyệt' };
  for (const g of GROUPS) {
    const rows = (await Promise.all(g.cases.map((c) => rowsOf(g.stage === 'COLLECTED' ? 'pending' : g.stage === 'SENT' ? 'sent' : 'done', c)))).flat();
    log(`${rows[0]?.dispatchNo ?? '(chưa lập phiếu)'} · ${state[g.stage]} · ${rows.length} dịch vụ, ${new Set(rows.map((r) => r.tubeSid)).size} ống${rows[0]?.sentByName ? ` · bàn giao: ${rows[0].sentByName}` : ''}`);
    for (const c of g.cases) log(`     ${c.patient.patientCode} ${c.person.fullName} (${Object.keys(c.values).map((k) => INDICATOR[k]).join(', ')}) · /patients/${c.patient.id} · /encounters/${c.encId}`);
  }
} finally {
  await browser?.close();
}
