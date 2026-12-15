#!/usr/bin/env node
/**
 * Dựng dữ liệu cho buổi CHỤP ẢNH BÀI 8 — CẬN LÂM SÀNG TẠI PHÒNG KHÁM, mở rộng bộ dữ liệu mẫu của `scripts/demo-data` (chạy sau rebuild-demo.mjs, trong ngày chụp):
 *   1. Ca chỉ định: bệnh nhân đang khám với bs.quocviet, CHƯA chỉ định gì — người chụp tự chỉ định ở tab "Chỉ định CLS".
 *   2. Hàng đợi xét nghiệm, 4 ca ở 4 trạng thái, ca nào cũng đã sinh ống mẫu (SID) để in tem: Chờ lấy mẫu · Đã lấy mẫu (chưa nhập) ·
 *      Đã lấy mẫu, kết quả đang nhập dở (có chỉ số ngoài khoảng tham chiếu theo giới) · Chờ duyệt kết quả.
 *   3. Hàng đợi CĐHA & thăm dò chức năng: điện tâm đồ + siêu âm tim, X-quang ngực chờ gọi vào phòng; siêu âm tuyến giáp chờ duyệt, đã đính 1 ảnh minh hoạ
 *      (Chrome vẽ, không phải ảnh bệnh nhân thật).
 * Danh mục dịch vụ kỹ thuật (xét nghiệm, chẩn đoán hình ảnh, thăm dò chức năng) có sẵn từ seed-demo-paraclinical.mjs.
 * Chỉ gọi API HTTP (không SQL, không sửa schema), không ký/duyệt kết quả nào, không xoá. Chạy lại không tạo trùng: bệnh nhân tìm theo số điện thoại,
 * lượt khám theo danh sách tiếp nhận hôm nay, mỗi bước kiểm trạng thái hiện tại rồi mới làm tiếp (chỉ đi tới, không lùi).
 *
 * Dùng:   node scripts/demo-data/seed-demo-paraclinical-queue.mjs
 * Biến môi trường: DEMO_API, DEMO_TENANT_ID (mặc định đọc apps/web/public/config.json), DEMO_PASSWORD, CHROME_PATH (vẽ ảnh siêu âm).
 */
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const API = process.env.DEMO_API ?? 'http://localhost:3001/api/v1';
const TENANT = process.env.DEMO_TENANT_ID ?? JSON.parse(readFileSync(join(ROOT, 'apps/web/public/config.json'), 'utf8')).tenantId;
const PASSWORD = process.env.DEMO_PASSWORD ?? 'HoaHung@2026';
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ADMIN = 'hoangnam', CASHIER = 'letan.thuha', LAB = 'xn.minhkhang';

const tokens = {};
async function call(user, method, path, body, form) {
  if (!tokens[user]) {
    const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: user, password: PASSWORD }) });
    if (!r.ok) throw new Error(`Đăng nhập ${user} thất bại (${r.status}). Kiểm tra DEMO_TENANT_ID/DEMO_PASSWORD.`);
    tokens[user] = (await r.json()).data.accessToken;
  }
  const headers = { Authorization: `Bearer ${tokens[user]}` };
  if (!form) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers['Idempotency-Key'] = randomUUID();
  const res = await fetch(`${API}${path}`, { method, headers, body: form ?? (body === undefined ? undefined : JSON.stringify(body)) });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 400)}`);
  return json?.data !== undefined ? json.data : json;
}
const get = (u, p) => call(u, 'GET', p);
const log = (...a) => console.log(...a);
const vnDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const TODAY = vnDate();
const hhmmVN = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
const minuteOfDay = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const atMinute = (m) => new Date(`${TODAY}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00+07:00`).toISOString();
const N = (s) => ({ content: s });
const base = { isPriority: false, allowsDeferredPayment: false, patientSourceCode: 'TU_DEN', examFormCode: 'THUONG', receptionTypeCode: 'KHAM_MOI' };

// ---------- Bác sĩ theo Khoa (một bác sĩ mỗi Khoa, xem README) + dịch vụ khám của Khoa ----------
const DOCTORS = {
  'bs.thanhphong': { dept: 'Khoa Nội tổng quát', exam: 'Khám Nội tổng quát', price: 150000 },
  'bs.giabao': { dept: 'Khoa Tim mạch', exam: 'Khám Tim mạch', price: 200000 },
  'bs.quocviet': { dept: 'Khoa Nội tiết', exam: 'Khám Nội tiết - Đái tháo đường', price: 180000 },
  'bs.maianh': { dept: 'Khoa Tiêu hóa', exam: 'Khám Tiêu hóa - Gan mật', price: 180000 },
  'bs.minhchau': { dept: 'Khoa Hô hấp', exam: 'Khám Hô hấp', price: 170000 },
};
const IMAGING_PERFORMER = 'bs.thanhphong';

/**
 * Các ca (tên, số điện thoại, CCCD do script sinh — không phải người thật). `stage` = trạng thái cần đạt:
 * NONE (chưa chỉ định) · WAITING (đã thu tiền; xét nghiệm đã sinh ống/SID, chưa lấy) · COLLECTED (đã lấy mẫu) · DRAFT (kết quả nhập dở) · PENDING (gửi duyệt).
 * `values` theo TÊN chỉ số của danh mục; khoảng tham chiếu người lớn theo giới ở seed-demo-paraclinical.mjs.
 */
const CASES = [
  {
    key: 'ORDER', doctor: 'bs.quocviet', stage: 'NONE', tests: [],
    person: { fullName: 'Huỳnh Văn Tấn', dob: '1971-06-12', gender: 'male', phone: '0903115560', nationalId: '079071055560', street: '64 Nguyễn Trãi' },
    reason: 'Tái khám đái tháo đường, mệt mỏi, khát nước nhiều, tê bì hai bàn chân',
    vitals: { pulse: 82, temperatureC: 36.7, bpSystolic: 138, bpDiastolic: 86, respiratoryRate: 18, spo2: 97, weightGram: 74000, heightMm: 1680 },
  },
  {
    key: 'LAB_WAITING', doctor: 'bs.thanhphong', stage: 'WAITING', tests: ['Định lượng Glucose máu', 'Bộ mỡ máu (Cholesterol, Triglycerid, HDL, LDL)', 'Tổng phân tích tế bào máu (Công thức máu)'],
    person: { fullName: 'Trần Thị Mỹ Duyên', dob: '1983-03-27', gender: 'female', phone: '0903115561', nationalId: '079183055561', street: '18 Điện Biên Phủ' },
    reason: 'Khám sức khoẻ định kỳ, xét nghiệm máu',
    vitals: { pulse: 76, temperatureC: 36.6, bpSystolic: 118, bpDiastolic: 74, respiratoryRate: 17, spo2: 99, weightGram: 54000, heightMm: 1570 },
  },
  {
    key: 'LAB_COLLECTED', doctor: 'bs.maianh', stage: 'COLLECTED', tests: ['Chức năng gan (AST, ALT)', 'Tổng phân tích tế bào máu (Công thức máu)'],
    person: { fullName: 'Lê Hoàng Phúc', dob: '1979-10-05', gender: 'male', phone: '0903115562', nationalId: '079079055562', street: '92 Lê Lai' },
    reason: 'Men gan cao, siêu âm gan nhiễm mỡ',
    vitals: { pulse: 78, temperatureC: 36.8, bpSystolic: 128, bpDiastolic: 82, respiratoryRate: 18, spo2: 98, weightGram: 79000, heightMm: 1710 },
  },
  {
    key: 'LAB_DRAFT', doctor: 'bs.minhchau', stage: 'DRAFT', tests: ['Tổng phân tích tế bào máu (Công thức máu)'],
    person: { fullName: 'Nguyễn Thị Thanh Tâm', dob: '1991-08-19', gender: 'female', phone: '0903115563', nationalId: '079191055563', street: '27 Trần Hưng Đạo' },
    reason: 'Ho có đờm, sốt nhẹ, đau ngực khi ho',
    vitals: { pulse: 92, temperatureC: 38.1, bpSystolic: 112, bpDiastolic: 72, respiratoryRate: 21, spo2: 96, weightGram: 52000, heightMm: 1580 },
    // Nhập dở 3/5 chỉ số: bạch cầu cao, huyết sắc tố thấp theo ngưỡng của nữ (120–150 g/L); HCT, tiểu cầu chưa nhập.
    values: { 'WBC - Bạch cầu': '12.40', 'RBC - Hồng cầu': '4.05', 'HGB - Huyết sắc tố': '114' },
  },
  {
    key: 'LAB_PENDING', doctor: 'bs.giabao', stage: 'PENDING', tests: ['Bộ mỡ máu (Cholesterol, Triglycerid, HDL, LDL)', 'Định lượng Glucose máu'],
    person: { fullName: 'Đặng Văn Lộc', dob: '1964-02-14', gender: 'male', phone: '0903115564', nationalId: '079064055564', street: '110 Nam Kỳ Khởi Nghĩa' },
    reason: 'Mỡ máu cao, tầm soát nguy cơ tim mạch',
    vitals: { pulse: 74, temperatureC: 36.6, bpSystolic: 142, bpDiastolic: 88, respiratoryRate: 17, spo2: 98, weightGram: 76000, heightMm: 1690 },
    values: { 'Cholesterol toàn phần': '6.42', Triglycerid: '2.35', 'HDL-Cholesterol': '0.92', 'LDL-Cholesterol': '4.18', Glucose: '6.1' },
  },
  {
    key: 'IMG_WAITING_HEART', doctor: 'bs.giabao', stage: 'WAITING', tests: ['Điện tâm đồ (ECG)', 'Siêu âm tim qua thành ngực'],
    person: { fullName: 'Phạm Văn Định', dob: '1958-12-01', gender: 'male', phone: '0903115565', nationalId: '079058055565', street: '45 Võ Thị Sáu' },
    reason: 'Đau tức ngực khi gắng sức, hồi hộp',
    vitals: { pulse: 88, temperatureC: 36.7, bpSystolic: 150, bpDiastolic: 90, respiratoryRate: 19, spo2: 97, weightGram: 68000, heightMm: 1650 },
  },
  {
    key: 'IMG_WAITING_CHEST', doctor: 'bs.minhchau', stage: 'WAITING', tests: ['X-quang ngực thẳng'],
    person: { fullName: 'Võ Thị Ngọc Hân', dob: '1987-05-30', gender: 'female', phone: '0903115566', nationalId: '079187055566', street: '8 Phạm Ngọc Thạch' },
    reason: 'Ho kéo dài trên ba tuần',
    vitals: { pulse: 80, temperatureC: 37.2, bpSystolic: 116, bpDiastolic: 74, respiratoryRate: 19, spo2: 97, weightGram: 50000, heightMm: 1560 },
  },
  {
    key: 'IMG_PENDING_THYROID', doctor: 'bs.quocviet', stage: 'PENDING', tests: ['Siêu âm tuyến giáp'],
    person: { fullName: 'Cao Thị Kim Oanh', dob: '1979-09-09', gender: 'female', phone: '0903115567', nationalId: '079179055567', street: '33 Tú Xương' },
    reason: 'Bướu cổ, khàn tiếng, nuốt vướng',
    vitals: { pulse: 84, temperatureC: 36.6, bpSystolic: 122, bpDiastolic: 78, respiratoryRate: 18, spo2: 98, weightGram: 57000, heightMm: 1590 },
    description:
      'Thùy phải: kích thước 18 × 20 × 48 mm, nhu mô echo đều. Có một nhân giảm âm kích thước 12 × 9 mm ở 1/3 giữa, bờ đều, không vôi hoá, có viền halo, tăng sinh mạch ngoại vi.\n' +
      'Thùy trái: kích thước 16 × 17 × 45 mm, nhu mô echo đều, không thấy nhân.\nEo giáp dày 3 mm. Không thấy hạch bất thường vùng cổ hai bên.',
    conclusion: 'Nhân giáp thùy phải, TI-RADS 3. Đề nghị theo dõi siêu âm lại sau 6–12 tháng.',
  },
];
const STAGE_ORDER = ['NONE', 'WAITING', 'COLLECTED', 'DRAFT', 'PENDING'];
const atLeast = (stage, target) => STAGE_ORDER.indexOf(stage) >= STAGE_ORDER.indexOf(target);

// ---------- Nền ----------
const departments = (await get(ADMIN, '/departments')).items;
const doctors = (await get(ADMIN, '/appointments/doctors')).items;
const examTypes = (await get(ADMIN, '/reference-catalog/EXAM_TYPE')).items;
const techServices = new Map((await get(ADMIN, '/technical-services?limit=100')).items.map((s) => [s.name, s]));
const sample = (await get(ADMIN, '/patients?limit=1')).items[0];
const address = (await get(ADMIN, `/patients/${sample.id}`)).address ?? sample.address;
for (const c of CASES) for (const t of c.tests) if (!techServices.has(t)) throw new Error(`Thiếu dịch vụ "${t}" — chạy seed-demo-paraclinical.mjs trước.`);

function doctorOf(username) {
  const d = DOCTORS[username];
  const deptId = departments.find((x) => x.name === d.dept)?.id;
  const doctor = doctors.find((x) => x.departmentId === deptId);
  const exam = examTypes.find((x) => x.name === d.exam);
  if (!doctor || !exam) throw new Error(`Thiếu bác sĩ/dịch vụ khám của ${d.dept} — chạy rebuild-demo.mjs trước.`);
  return { ...doctor, services: [{ examTypeCode: exam.code, examTypeName: exam.name, priceTypeCode: 'THUONG', unitCode: 'DV00048', examTypePrice: d.price, quantity: 1 }] };
}

async function ensurePatient(p) {
  const found = (await get(ADMIN, `/patients?limit=20&q=${p.phone}`)).items.find((x) => x.phone === p.phone);
  if (found) return found;
  return call(ADMIN, 'POST', '/patients', {
    fullName: p.fullName, dob: p.dob, gender: p.gender, phone: p.phone, nationalId: p.nationalId, nationalIdIssuedAt: '2023-03-15',
    nationalIdIssuedPlace: 'Cục Cảnh sát quản lý hành chính về trật tự xã hội', ethnicity: '1', nationality: 'VNM', occupation: 'NV_VP',
    address: { ward: address.ward, province: address.province, street: p.street },
  });
}

async function todayEncounters() {
  const out = [];
  let cursor = '';
  for (;;) {
    const page = await get(ADMIN, `/reception/list?date=${TODAY}&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    out.push(...page.items);
    if (!page.nextCursor) return out;
    cursor = page.nextCursor;
  }
}
/** Giờ tiếp nhận rải buổi sáng (từ 07:40, không vượt quá "bây giờ" 5 phút), mỗi người một phút chưa ai dùng. */
function planMinutes(count, used) {
  const end = Math.min(minuteOfDay(hhmmVN(new Date().toISOString())) - 5, 11 * 60 + 20);
  const start = Math.max(0, Math.min(7 * 60 + 40, end - 80));
  const step = Math.max(2, Math.floor((end - start) / Math.max(1, count)));
  return Array.from({ length: count }, (_, i) => {
    let m = Math.min(end, start + i * step + (i % 2) * 3);
    while (used.has(m) && m > 0) m -= 1;
    used.add(m);
    return m;
  });
}

async function register(c, patient, doctor, minute) {
  const reg = await call(ADMIN, 'POST', '/reception/direct', {
    ...base, patientId: patient.id, checkedInAt: atMinute(minute), chiefComplaint: c.reason, services: doctor.services, doctorId: doctor.id, ...c.vitals,
  });
  const encId = reg.encounterId ?? reg.id ?? reg.encounter?.id;
  const inv = await get(CASHIER, `/billing/invoices/${encId}`);
  await call(CASHIER, 'POST', `/billing/invoices/${encId}/pay`, { method: 'CASH', version: (inv.invoice ?? inv).version });
  return encId;
}

async function startConsultation(user, encId, reason) {
  const c = await get(user, `/encounters/${encId}/consultation`);
  const enc = c.encounter ?? c;
  if (enc.status === 'CHECKED_IN') await call(user, 'POST', `/encounters/${encId}/start`, { version: enc.version });
  if (!c.clinicalNote?.reasonForVisit?.content) {
    await call(user, 'PUT', `/encounters/${encId}/clinical-note`, {
      reasonForVisit: N(`${reason}.`),
      illnessProgress: N(''), generalExam: N(''), regionalExam: N(''), plan: N(''),
      // Server bắt buộc "Chẩn đoán sơ bộ" có chữ mới lưu ghi chú; chỉ ghi hướng theo dõi, không gán mã bệnh.
      preliminaryDiagnosis: N('Theo dõi, chờ kết quả cận lâm sàng'),
    });
  }
}

/** Chỉ định các dịch vụ còn thiếu (giữ dòng đã có) rồi thu tiền phiếu cận lâm sàng chưa thu. Trả phiếu chỉ định. */
async function ensureOrdered(user, encId, tests) {
  const existing = await get(user, `/encounters/${encId}/clinical-orders`);
  const items = existing.order?.items ?? [];
  const missing = tests.filter((t) => !items.some((i) => i.technicalServiceId === techServices.get(t).id));
  let order = existing.order;
  if (missing.length) {
    const keep = items.filter((i) => i.technicalServiceId).map((i) => ({ id: i.id, performance: 'IN_HOUSE', technicalServiceId: i.technicalServiceId, quantity: 1 }));
    const add = missing.map((t) => ({ performance: 'IN_HOUSE', technicalServiceId: techServices.get(t).id, quantity: 1 }));
    order = (await call(user, 'PUT', `/encounters/${encId}/clinical-orders`, { items: [...keep, ...add], packages: [] })).order;
  }
  for (const inv of (order.invoices ?? []).filter((x) => x.invoiceType === 'PARACLINICAL' && x.status !== 'PAID')) {
    const li = await get(CASHIER, `/billing/invoices/${encId}?invoiceId=${inv.invoiceId}`);
    await call(CASHIER, 'POST', `/billing/invoices/${encId}/pay`, { invoiceId: inv.invoiceId, method: 'CASH', version: (li.invoice ?? li).version });
  }
  return order;
}

const formOf = async (user, group, itemId) => { const f = await get(user, `/paraclinical/${group}/items/${itemId}/result`); return f.form ?? f; };
/** Bác sĩ được đề nghị duyệt = bác sĩ chỉ định ca đó (có trong danh sách người duyệt của phiếu). */
const approverIdOf = (form, username) => form.approvers.find((a) => a.fullName === doctorOf(username).displayName)?.id ?? form.approvers[0]?.id ?? null;

async function progressLab(c, order) {
  const itemIds = order.items.filter((i) => c.tests.some((t) => techServices.get(t).id === i.technicalServiceId)).map((i) => i.id);
  // Sinh ống + SID cho mọi xét nghiệm (idempotent); từ "Đã lấy mẫu" trở đi thì in tem + xác nhận đã lấy.
  const { state } = await call(LAB, 'POST', `/paraclinical/lab/orders/${order.id}/specimen-collection/open`, {});
  const pending = state.tubes.filter((t) => t.status === 'PENDING');
  if (atLeast(c.stage, 'COLLECTED') && pending.length) {
    await call(LAB, 'POST', '/paraclinical/lab/specimen-tubes/print', { tubeIds: pending.map((t) => t.id) });
    await call(LAB, 'POST', '/paraclinical/lab/specimen-tubes/collect', { tubes: pending.map((t) => ({ tubeId: t.id, via: 'MANUAL' })) });
  }
  const sids = state.tubes.filter((t) => t.status !== 'CANCELLED').map((t) => t.sid);
  if (!atLeast(c.stage, 'DRAFT')) return { itemId: itemIds[0], sids };
  const form = await formOf(LAB, 'lab', itemIds[0]);
  const entered = form.sections.some((s) => s.indicators.some((x) => x.valueText));
  if (form.bucket === 'IN_PROGRESS' && (!entered || c.stage === 'PENDING')) {
    const sections = form.sections.map((s) => ({ itemId: s.itemId, values: s.indicators.map((x) => ({ indicatorId: x.indicatorId, valueText: c.values[x.name] ?? null })) }));
    await call(LAB, 'PUT', `/paraclinical/lab/items/${itemIds[0]}/result`, { sections, approverId: approverIdOf(form, c.doctor), submit: c.stage === 'PENDING' });
  }
  return { itemId: itemIds[0], sids };
}

// ---------- Ảnh minh hoạ siêu âm tuyến giáp (Chrome vẽ) ----------
function thyroidUltrasound(x, W, H, rnd, label) {
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  const top = 90, left = 70, w = W - 140, h = H - 170;
  x.save(); x.beginPath(); x.rect(left, top, w, h); x.clip();
  x.fillStyle = '#262626'; x.fillRect(left, top, w, h);
  x.filter = 'blur(14px)';
  x.fillStyle = '#5c5c5c'; x.fillRect(left, top, w, 60); // da + cơ trước giáp
  x.fillStyle = '#7a7a7a'; x.beginPath(); x.ellipse(left + w * 0.3, top + h * 0.45, w * 0.22, h * 0.24, -0.08, 0, 7); x.fill(); // thùy giáp
  x.fillStyle = '#7a7a7a'; x.beginPath(); x.ellipse(left + w * 0.62, top + h * 0.42, w * 0.1, h * 0.08, 0, 0, 7); x.fill(); // eo
  x.fillStyle = '#101010'; x.beginPath(); x.ellipse(left + w * 0.82, top + h * 0.55, w * 0.07, h * 0.12, 0, 0, 7); x.fill(); // động mạch cảnh
  x.filter = 'blur(4px)';
  x.fillStyle = '#3a3a3a'; x.beginPath(); x.ellipse(left + w * 0.3, top + h * 0.46, 62, 46, 0.2, 0, 7); x.fill(); // nhân giảm âm
  x.strokeStyle = '#1a1a1a'; x.lineWidth = 6; x.stroke(); // viền halo
  x.filter = 'none';
  const img = x.getImageData(0, 0, W, H); for (let i = 0; i < img.data.length; i += 4) { const n = (rnd() - 0.45) * 70; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; } x.putImageData(img, 0, 0);
  x.restore();
  x.strokeStyle = '#e6e6e6'; x.lineWidth = 2; x.setLineDash([6, 6]);
  x.beginPath(); x.moveTo(left + w * 0.3 - 62, top + h * 0.46); x.lineTo(left + w * 0.3 + 62, top + h * 0.46); x.stroke();
  x.beginPath(); x.moveTo(left + w * 0.3, top + h * 0.46 - 46); x.lineTo(left + w * 0.3, top + h * 0.46 + 46); x.stroke();
  x.setLineDash([]);
  x.fillStyle = '#d6d6d6'; x.font = '20px Arial';
  x.fillText('SIEU AM TUYEN GIAP - THUY PHAI', 24, 34); x.fillText(label, 24, 62); x.fillText('L12-3   D 4cm   G 58', W - 250, 34);
  x.fillText('D1 12.1 mm   D2 9.2 mm', W - 300, H - 30);
  for (let d = 0; d <= 4; d++) { const y = top + (d / 4) * h; x.fillRect(W - 50, y, 14, 2); x.fillText(String(d), W - 30, y + 6); }
}
async function renderThyroidJpeg(label) {
  const require = createRequire(new URL('../../apps/api/package.json', import.meta.url));
  const puppeteer = require('puppeteer-core');
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage();
    const W = 1024, H = 768;
    await page.setViewport({ width: W, height: H });
    await page.setContent(`<html><body style="margin:0;background:#000"><canvas id="c" width="${W}" height="${H}"></canvas><script>(()=>{
let s=11;const rnd=()=>{s=(s*16807)%2147483647;return s/2147483647;};
const c=document.getElementById('c');(${thyroidUltrasound.toString()})(c.getContext('2d'),${W},${H},rnd,${JSON.stringify(label)});})();</script></body></html>`);
    return Buffer.from(await page.screenshot({ type: 'jpeg', quality: 88 }));
  } finally {
    await browser.close();
  }
}
const ascii = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toUpperCase();

async function progressImaging(c, order, patient) {
  const items = order.items.filter((i) => c.tests.some((t) => techServices.get(t).id === i.technicalServiceId));
  if (!atLeast(c.stage, 'PENDING')) return { itemId: items[0].id };
  const itemId = items[0].id;
  // Chưa gọi vào phòng thì màn kết quả chưa mở được (409) — đọc trạng thái dòng chỉ định trước.
  if (items[0].status === 'ORDERED') await call(IMAGING_PERFORMER, 'POST', '/paraclinical/imaging/start', { itemIds: [itemId] });
  const form = await formOf(IMAGING_PERFORMER, 'imaging', itemId);
  if (form.bucket !== 'IN_PROGRESS') return { itemId };
  if (!form.sections[0].images.length) {
    const age = new Date().getFullYear() - Number(c.person.dob.slice(0, 4));
    const jpeg = await renderThyroidJpeg(`${ascii(c.person.fullName)}  ${c.person.gender === 'female' ? 'F' : 'M'}/${age}`);
    const fd = new FormData();
    fd.set('file', new Blob([jpeg], { type: 'image/jpeg' }), 'sieu-am-tuyen-giap-thuy-phai.jpg');
    await call(IMAGING_PERFORMER, 'POST', `/paraclinical/imaging/items/${itemId}/images`, undefined, fd);
    log(`  ${patient.patientCode}: đã đính ảnh siêu âm tuyến giáp (ảnh minh hoạ).`);
  }
  await call(IMAGING_PERFORMER, 'PUT', `/paraclinical/imaging/items/${itemId}/result`, {
    sections: [{ itemId, values: [], descriptionText: c.description, conclusionText: c.conclusion }], approverId: approverIdOf(form, c.doctor), submit: true,
  });
  return { itemId };
}

// ---------- Chạy ----------
log(`Dựng dữ liệu chụp bài 8 (cận lâm sàng) — hôm nay ${TODAY}`);
const list = await todayEncounters();
const used = new Set(list.map((e) => minuteOfDay(hhmmVN(e.checkedInAt))));
const minutes = planMinutes(CASES.length, used);
const report = [];
for (const [i, c] of CASES.entries()) {
  const doctor = doctorOf(c.doctor);
  const patient = await ensurePatient(c.person);
  let encId = list.find((e) => e.patientId === patient.id && e.status !== 'CANCELLED')?.encounterId;
  if (!encId) {
    encId = await register(c, patient, doctor, minutes[i]);
    log(`${c.key}: đã tiếp nhận ${patient.patientCode} (${c.doctor}) lúc ${hhmmVN(atMinute(minutes[i]))}.`);
  }
  await startConsultation(c.doctor, encId, c.reason);
  let extra = {};
  if (c.tests.length) {
    const order = await ensureOrdered(c.doctor, encId, c.tests);
    const isLab = techServices.get(c.tests[0]).serviceKind === 'LAB';
    extra = isLab ? await progressLab(c, order) : await progressImaging(c, order, patient);
    extra.group = isLab ? 'lab' : 'imaging';
  }
  report.push({ c, patient, encId, ...extra });
}

// ---------- Kiểm lại + báo cáo ----------
const queue = async (g) => get(ADMIN, `/paraclinical/${g}/queue?date=${TODAY}`);
const [labQ, imgQ] = [await queue('lab'), await queue('imaging')];
const bucketOf = (q, code) => q.items.filter((r) => r.patientCode === code).map((r) => r.bucket).join(', ') || '—';
log(`\nHàng đợi xét nghiệm hôm nay: ${JSON.stringify(labQ.counts)}`);
log(`Hàng đợi CĐHA & thăm dò hôm nay: ${JSON.stringify(imgQ.counts)}`);
for (const r of report) {
  const where = r.group ? `${r.group === 'lab' ? 'xét nghiệm' : 'CĐHA'} [${bucketOf(r.group === 'lab' ? labQ : imgQ, r.patient.patientCode)}]` : 'chưa chỉ định';
  log(`${r.c.key.padEnd(20)} ${r.patient.patientCode}  ${r.c.person.fullName.padEnd(22)} ${r.c.doctor.padEnd(14)} ${where}${r.sids?.length ? `  SID ${r.sids.join(', ')}` : ''}`);
  log(`${''.padEnd(21)}/encounters/${r.encId}${r.itemId && atLeast(r.c.stage, 'DRAFT') ? `   ·   /paraclinical/${r.group}/items/${r.itemId}` : ''}`);
}
for (const u of ['letan.thuha', 'dd.kimngan', 'xn.minhkhang', 'bs.quocviet', 'hoangnam']) {
  const can = [];
  for (const g of ['lab', 'imaging']) {
    try { await get(u, `/paraclinical/${g}/queue?date=${TODAY}`); can.push(g === 'lab' ? 'xét nghiệm' : 'CĐHA'); } catch { /* không có quyền xem hàng đợi nhóm này */ }
  }
  log(`Quyền xem hàng đợi — ${u}: ${can.join(' + ') || 'không'}`);
}
