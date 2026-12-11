#!/usr/bin/env node
/**
 * Dựng dữ liệu cho buổi CHỤP ẢNH MÀN KHÁM BỆNH (bác sĩ `bs.quocviet`, Khoa Nội tiết), mở rộng bộ dữ liệu mẫu của `scripts/demo-data`:
 *   1. Hàng đợi khám của bs.quocviet: nhiều người đang chờ + hàng chờ chung của Khoa có người chưa ai nhận (giờ tiếp nhận rải buổi sáng, không trùng phút).
 *   2. Ca A "đang khám" (chưa hoàn tất, chưa ký): sinh hiệu hợp lý, lý do khám + bệnh sử đã ghi; khám bộ phận và chẩn đoán để TRỐNG;
 *      đã có chỉ định Công thức máu, kết quả đã nhập + bác sĩ đã duyệt, có chỉ số ngoài khoảng tham chiếu theo giới (HGB, HCT thấp, WBC cao).
 *   3. Ca B "đang khám" với kết quả Chức năng gan vừa duyệt và CHƯA được bác sĩ xem → nhãn "Có kết quả mới".
 * Chỉ gọi API HTTP (không SQL, không sửa schema). Chạy lại không tạo trùng: bệnh nhân tìm theo số điện thoại cố định, ca đã có lượt khám hôm nay thì bỏ qua.
 *
 * Dùng:   node scripts/demo-data/seed-demo-photoshoot.mjs            (dựng / bổ sung cho ngày hôm nay)
 *         node scripts/demo-data/seed-demo-photoshoot.mjs --rearm    (bật lại nhãn "Có kết quả mới" của ca B sau khi đã mở tab kết quả: chỉ định + duyệt thêm một xét nghiệm)
 * Biến môi trường: DEMO_API, DEMO_TENANT_ID (mặc định đọc apps/web/public/config.json), DEMO_PASSWORD (xem README). Cần đã chạy rebuild-demo.mjs (hoặc đủ các seed-demo-*).
 * Nhãn "Có kết quả mới" KHÔNG phải realtime: nó là cờ lưu trong DB (`doctor_seen_at IS NULL`), hiện ở Hàng đợi khám cho đến khi bs.quocviet mở tab "Kết quả cận lâm sàng" của lượt khám đó
 * (chỉ ghi nhận khi người mở đúng là bác sĩ phụ trách). Chụp xong thì chạy lại với --rearm.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const API = process.env.DEMO_API ?? 'http://localhost:3001/api/v1';
const TENANT = process.env.DEMO_TENANT_ID ?? JSON.parse(readFileSync(join(ROOT, 'apps/web/public/config.json'), 'utf8')).tenantId;
const PASSWORD = process.env.DEMO_PASSWORD ?? 'HoaHung@2026';
const ADMIN = 'hoangnam', CASHIER = 'letan.thuha', LAB = 'xn.minhkhang', DOCTOR = 'bs.quocviet', DOCTOR_NAME = 'BS. Quốc Việt';
const REARM = process.argv.includes('--rearm');
const CLINIC_NAME = 'Phòng khám Đa khoa Mẫu';

const tokens = {};
async function call(user, method, path, body, ok = [200, 201]) {
  if (!tokens[user]) {
    const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: user, password: PASSWORD }) });
    if (!r.ok) throw new Error(`Đăng nhập ${user} thất bại (${r.status}). Kiểm tra DEMO_TENANT_ID/DEMO_PASSWORD.`);
    tokens[user] = (await r.json()).data.accessToken;
  }
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[user]}` };
  if (method !== 'GET') headers['Idempotency-Key'] = randomUUID();
  const res = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  if (!ok.includes(res.status)) {
    const e = new Error(`${method} ${path} → ${res.status} ${typeof json === 'string' ? json.slice(0, 200) : JSON.stringify(json).slice(0, 400)}`);
    e.status = res.status;
    throw e;
  }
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

// ---------- Bệnh nhân mẫu (tên, số điện thoại, CCCD đều do script sinh, không phải người thật) ----------
const VITALS_A = { pulse: 78, temperatureC: 37.0, bpSystolic: 120, bpDiastolic: 80, respiratoryRate: 18, spo2: 98, weightGram: 62000, heightMm: 1650 };
const PEOPLE = {
  A: { fullName: 'Vũ Thị Thanh Hương', dob: '1992-05-17', gender: 'female', phone: '0903115510', nationalId: '079192055510', street: '41 Cao Thắng' },
  B: { fullName: 'Đoàn Văn Khải', dob: '1974-11-02', gender: 'male', phone: '0903115511', nationalId: '079074055511', street: '9/3 Võ Văn Tần' },
};
const QUEUE = [
  { fullName: 'Bùi Thị Ngọc Diệp', dob: '1988-02-09', gender: 'female', phone: '0903115512', nationalId: '079188055512', street: '203 Bà Hạt', reason: 'Khát nước nhiều, sụt cân nhẹ hai tuần' },
  { fullName: 'Trương Văn Hải', dob: '1969-07-23', gender: 'male', phone: '0903115513', nationalId: '079069055513', street: '15 Trần Quang Khải', reason: 'Tái khám đái tháo đường, đo đường huyết tại nhà còn cao' },
  { fullName: 'Lâm Thị Kim Phụng', dob: '1981-12-30', gender: 'female', phone: '0903115514', nationalId: '079181055514', street: '77 Nguyễn Thị Minh Khai', reason: 'Hồi hộp, run tay, ra mồ hôi nhiều' },
  { fullName: 'Hồ Minh Quân', dob: '1996-04-14', gender: 'male', phone: '0903115515', nationalId: '079096055515', street: '5 Lý Chính Thắng', reason: 'Khám sức khỏe định kỳ, kiểm tra đường huyết và mỡ máu' },
  { fullName: 'Ngô Thị Bích Liên', dob: '1975-09-06', gender: 'female', phone: '0903115516', nationalId: '079175055516', street: '128 Pasteur', reason: 'Bướu cổ nhỏ, mệt mỏi, sợ lạnh', pool: true },
  { fullName: 'Đinh Quốc Thắng', dob: '1963-01-19', gender: 'male', phone: '0903115517', nationalId: '079063055517', street: '36 Hai Bà Trưng', reason: 'Tê bì hai bàn chân, đi tiểu đêm nhiều lần', pool: true },
];

// ---------- Nền ----------
const doctors = (await get(ADMIN, '/appointments/doctors')).items;
const doctor = doctors.find((d) => d.displayName === DOCTOR_NAME);
if (!doctor) throw new Error(`Không thấy bác sĩ "${DOCTOR_NAME}" — chạy rebuild-demo.mjs trước.`);
const departments = (await get(ADMIN, '/departments')).items;
const deptName = departments.find((d) => d.id === doctor.departmentId)?.name;
const exam = (await get(ADMIN, '/reference-catalog/EXAM_TYPE')).items.find((x) => x.name === 'Khám Nội tiết - Đái tháo đường');
if (!exam) throw new Error('Thiếu dịch vụ khám "Khám Nội tiết - Đái tháo đường".');
const SERVICES = [{ examTypeCode: exam.code, examTypeName: exam.name, priceTypeCode: 'THUONG', unitCode: 'DV00048', examTypePrice: 180000, quantity: 1 }];
const techServices = new Map((await get(ADMIN, '/technical-services?limit=100')).items.map((s) => [s.name, s]));
const sample = (await get(ADMIN, '/patients?limit=1')).items[0];
const address = (await get(ADMIN, `/patients/${sample.id}`)).address ?? sample.address;

async function ensureClinicName() {
  const p = await get(ADMIN, '/clinic-profile');
  if (p.name === CLINIC_NAME) return;
  await call(ADMIN, 'PATCH', '/clinic-profile', { name: CLINIC_NAME, version: p.version });
  log(`Tên phòng khám trong cấu hình: "${CLINIC_NAME}".`);
}

async function ensurePatient(p) {
  const found = (await get(ADMIN, `/patients?limit=20&q=${p.phone}`)).items.find((x) => x.phone === p.phone);
  if (found) return found;
  const created = await call(ADMIN, 'POST', '/patients', {
    fullName: p.fullName, dob: p.dob, gender: p.gender, phone: p.phone, nationalId: p.nationalId, nationalIdIssuedAt: '2023-03-15',
    nationalIdIssuedPlace: 'Cục Cảnh sát quản lý hành chính về trật tự xã hội', ethnicity: '1', nationality: 'VNM', occupation: 'NV_VP',
    address: { ward: address.ward, province: address.province, street: p.street },
  });
  return { ...created, phone: p.phone };
}

const todayList = async () => (await get(ADMIN, `/reception/list?date=${TODAY}&limit=100`)).items ?? [];
async function encounterOf(patientId) {
  let cursor = '';
  for (;;) {
    const page = await get(ADMIN, `/reception/list?date=${TODAY}&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    const hit = page.items.find((e) => e.patientId === patientId && e.status !== 'CANCELLED');
    if (hit) return hit;
    if (!page.nextCursor) return null;
    cursor = page.nextCursor;
  }
}
async function allTodayMinutes() {
  const used = new Set();
  let cursor = '';
  for (;;) {
    const page = await get(ADMIN, `/reception/list?date=${TODAY}&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    page.items.forEach((e) => used.add(minuteOfDay(hhmmVN(e.checkedInAt))));
    if (!page.nextCursor) return used;
    cursor = page.nextCursor;
  }
}
async function pay(encId) {
  const inv = await get(CASHIER, `/billing/invoices/${encId}`);
  await call(CASHIER, 'POST', `/billing/invoices/${encId}/pay`, { method: 'CASH', version: (inv.invoice ?? inv).version });
}
/** Giờ tiếp nhận rải đều buổi sáng (07:35 → tối đa 11:30, không vượt quá "bây giờ" 3 phút), mỗi người một phút riêng. */
function planMinutes(count, used) {
  const now = minuteOfDay(hhmmVN(new Date().toISOString())) - 3;
  const end = Math.min(now, 11 * 60 + 30);
  const start = end - 95 >= 7 * 60 + 35 ? 7 * 60 + 35 : Math.max(0, end - 95);
  const step = Math.max(2, Math.floor((end - start) / Math.max(1, count - 1)));
  const out = [];
  for (let i = 0; i < count; i++) {
    let m = Math.min(end, start + i * step + (i % 3) * 2);
    while (used.has(m) && m > 0) m = m > start ? m - 1 : m + 1;
    used.add(m);
    out.push(m);
  }
  return out;
}

// ---------- Cận lâm sàng: chỉ định → thu tiền → lấy mẫu → nhập kết quả → bác sĩ duyệt ----------
async function orderAndApprove(encId, testNames, values) {
  const existing = await get(DOCTOR, `/encounters/${encId}/clinical-orders`);
  const keep = (existing.order?.items ?? []).filter((i) => i.technicalServiceId).map((i) => ({ id: i.id, performance: 'IN_HOUSE', technicalServiceId: i.technicalServiceId, quantity: 1 })); // phải gửi `id` thì dòng đã lưu mới được giữ lại
  const add = testNames.map((n) => { const s = techServices.get(n); if (!s) throw new Error(`Không có dịch vụ "${n}"`); return { performance: 'IN_HOUSE', technicalServiceId: s.id, quantity: 1 }; });
  const before = new Set((existing.order?.items ?? []).map((i) => i.id));
  const { order } = await call(DOCTOR, 'PUT', `/encounters/${encId}/clinical-orders`, { items: [...keep, ...add.filter((a) => !keep.some((k) => k.technicalServiceId === a.technicalServiceId))], packages: [] });
  const fresh = order.items.filter((i) => !before.has(i.id));
  const invoices = order.invoices.filter((x) => x.invoiceType === 'PARACLINICAL' && x.status !== 'PAID');
  for (const inv of invoices) {
    const li = await get(CASHIER, `/billing/invoices/${encId}?invoiceId=${inv.invoiceId}`);
    await call(CASHIER, 'POST', `/billing/invoices/${encId}/pay`, { invoiceId: inv.invoiceId, method: 'CASH', version: (li.invoice ?? li).version });
  }
  const { state } = await call(LAB, 'POST', `/paraclinical/lab/orders/${order.id}/specimen-collection/open`, {});
  const tubes = state.tubes.filter((t) => !t.collectedAt);
  if (tubes.length) await call(LAB, 'POST', '/paraclinical/lab/specimen-tubes/collect', { tubes: tubes.map((t) => ({ tubeId: t.id, via: 'MANUAL' })) });
  for (const item of fresh) {
    const f = await get(LAB, `/paraclinical/lab/items/${item.id}/result`);
    const form = f.form ?? f;
    const sections = form.sections.map((s) => ({ itemId: s.itemId, values: s.indicators.map((x) => ({ indicatorId: x.indicatorId, valueText: values[x.name] ?? null })) }));
    const approverId = form.approvers.find((a) => a.fullName === DOCTOR_NAME)?.id ?? doctor.id;
    await call(LAB, 'PUT', `/paraclinical/lab/items/${item.id}/result`, { sections, approverId, submit: true, resultedAt: new Date().toISOString() });
    await call(DOCTOR, 'POST', `/paraclinical/lab/items/${item.id}/result/approve`, { sections, approverId, submit: true });
  }
  return fresh.length;
}

async function startConsultation(encId) {
  const c = await get(DOCTOR, `/encounters/${encId}/consultation`);
  if ((c.encounter ?? c).status === 'CHECKED_IN') await call(DOCTOR, 'POST', `/encounters/${encId}/start`, { version: (c.encounter ?? c).version });
}
async function register(patient, { checkedInAt, reason, vitals = {}, pool = false }) {
  const reg = await call(ADMIN, 'POST', '/reception/direct', {
    ...base, patientId: patient.id, checkedInAt, chiefComplaint: reason, services: SERVICES, ...(pool ? { departmentId: doctor.departmentId } : { doctorId: doctor.id }), ...vitals,
  });
  const encId = reg.encounterId ?? reg.id ?? reg.encounter?.id;
  await pay(encId);
  return encId;
}

// ---------- Chạy ----------
log(`Dựng dữ liệu chụp màn khám — hôm nay ${TODAY}, ${DOCTOR} (${deptName})`);
await ensureClinicName();

const bmi = VITALS_A.weightGram / 1000 / (VITALS_A.heightMm / 1000) ** 2;
if (bmi < 18.5 || bmi > 24.9) throw new Error(`BMI ca A = ${bmi.toFixed(1)} nằm ngoài khoảng bình thường — sửa sinh hiệu.`);

const used = await allTodayMinutes();
const minutes = planMinutes(2 + QUEUE.length, used);
const result = {};

// Ca A — đang khám, có kết quả đã duyệt và đã xem
{
  const p = await ensurePatient(PEOPLE.A);
  let enc = await encounterOf(p.id);
  if (!enc) {
    const encId = await register(p, { checkedInAt: atMinute(minutes[0]), reason: 'Ho, sốt nhẹ ba ngày', vitals: VITALS_A });
    enc = { encounterId: encId };
    log(`Ca A: đã tiếp nhận ${p.patientCode}.`);
  }
  const encId = enc.encounterId;
  await startConsultation(encId);
  const c = await get(DOCTOR, `/encounters/${encId}/consultation`);
  if (!c.clinicalNote?.reasonForVisit?.content) {
    await call(DOCTOR, 'PUT', `/encounters/${encId}/clinical-note`, {
      reasonForVisit: N('Ho, sốt nhẹ ba ngày.'),
      illnessProgress: N('Khởi phát cách đây ba ngày với ho khan, đau rát họng, sốt nhẹ về chiều khoảng 37,5–38 độ. Ho tăng về đêm, ít đờm trong. Đã uống paracetamol một lần, sốt giảm tạm thời. Ăn uống kém, ngủ được.'),
      // Server bắt buộc "Chẩn đoán sơ bộ" có chữ mới lưu được ghi chú; chỉ ghi triệu chứng, KHÔNG gán mã bệnh — danh sách chẩn đoán ICD-10 (tab Chẩn đoán) vẫn để trống.
      preliminaryDiagnosis: N('Ho, sốt nhẹ, theo dõi nhiễm trùng hô hấp'),
      generalExam: N(''), regionalExam: N(''), plan: N(''),
    });
  }
  const labs = await get(DOCTOR, `/encounters/${encId}/clinical-orders`);
  if (!(labs.order?.items ?? []).some((i) => i.name?.startsWith('Tổng phân tích tế bào máu'))) {
    await orderAndApprove(encId, ['Tổng phân tích tế bào máu (Công thức máu)'], {
      'WBC - Bạch cầu': '11.8', 'RBC - Hồng cầu': '4.10', 'HGB - Huyết sắc tố': '108', 'HCT - Hematocrit': '33.5', 'PLT - Tiểu cầu': '262',
    });
    log('Ca A: đã chỉ định + duyệt Công thức máu (WBC cao, HGB/HCT thấp theo ngưỡng của nữ).');
  }
  await call(DOCTOR, 'POST', `/encounters/${encId}/clinical-orders/results-seen`, {});
  result.A = { patient: p, encId };
}

// Ca B — đang khám, kết quả mới chưa xem
{
  const p = await ensurePatient(PEOPLE.B);
  let enc = await encounterOf(p.id);
  if (!enc) {
    const encId = await register(p, { checkedInAt: atMinute(minutes[1]), reason: 'Mệt mỏi, chán ăn, đau tức vùng hạ sườn phải hai tuần', vitals: { pulse: 80, temperatureC: 36.8, bpSystolic: 126, bpDiastolic: 82, respiratoryRate: 18, spo2: 98, weightGram: 71000, heightMm: 1720 } });
    enc = { encounterId: encId };
    log(`Ca B: đã tiếp nhận ${p.patientCode}.`);
  }
  const encId = enc.encounterId;
  await startConsultation(encId);
  const labs = await get(DOCTOR, `/encounters/${encId}/clinical-orders`);
  const items = labs.order?.items ?? [];
  if (!items.some((i) => i.name?.startsWith('Chức năng gan'))) {
    await orderAndApprove(encId, ['Chức năng gan (AST, ALT)'], { 'AST (SGOT)': '52', 'ALT (SGPT)': '68' });
    log('Ca B: đã duyệt Chức năng gan — nhãn "Có kết quả mới" đang bật.');
  } else if (REARM) {
    const next = ['Định lượng Acid uric', 'Chức năng thận (Ure, Creatinin)', 'Định lượng Glucose máu', 'Định lượng HbA1c'].find((n) => !items.some((i) => i.name === n));
    if (!next) log('Ca B: đã dùng hết xét nghiệm dự phòng để bật lại nhãn — tạo ca khác.');
    else {
      await orderAndApprove(encId, [next], { 'Acid uric': '452', Ure: '5.6', Creatinin: '88', Glucose: '5.4', HbA1c: '5.7' });
      log(`Ca B: đã duyệt thêm "${next}" — nhãn "Có kết quả mới" bật lại.`);
    }
  }
  result.B = { patient: p, encId };
}

// Hàng đợi khám + hàng chờ chung
for (const [i, q] of QUEUE.entries()) {
  const p = await ensurePatient(q);
  if (await encounterOf(p.id)) continue;
  await register(p, { checkedInAt: atMinute(minutes[2 + i]), reason: q.reason, pool: q.pool, vitals: { pulse: 74 + i, temperatureC: 36.6, bpSystolic: 118 + i * 2, bpDiastolic: 76 + i, respiratoryRate: 17, spo2: 98, weightGram: 58000 + i * 3500, heightMm: 1620 + i * 20 } });
  log(`${q.pool ? 'Hàng chờ chung' : 'Hàng chờ bs.quocviet'}: đã tiếp nhận ${p.patientCode} lúc ${hhmmVN(atMinute(minutes[2 + i]))}.`);
}

// ---------- Kiểm lại + báo cáo ----------
const icd = async (q) => { const r = await get(DOCTOR, `/icd10?q=${encodeURIComponent(q)}`); return (r.items ?? r).length; };
const [nViem, nSot] = [await icd('viêm'), await icd('sốt')];
const list = await todayList();
const mine = list.filter((e) => e.status === 'CHECKED_IN' && e.doctorId === doctor.id).length;
const pooled = list.filter((e) => e.status === 'CHECKED_IN' && e.doctorId === null && e.departmentId === doctor.departmentId).length;
const unseenB = list.find((e) => e.encounterId === result.B.encId)?.paraclinicalUnseenResultCount;
log(`\nKiểm lại: ICD-10 "viêm" → ${nViem} gợi ý, "sốt" → ${nSot} gợi ý · BMI ca A ${bmi.toFixed(1)} · chờ riêng ${mine} · chờ chung ${pooled} · kết quả chưa xem của ca B: ${unseenB}`);
if (nViem < 5 || nSot < 5) log('⚠ Danh mục ICD-10 trả dưới 5 gợi ý — kiểm tra seed ICD-10.');
log(`\nMã bệnh nhân — Ca A (đang khám, kết quả đã duyệt): ${result.A.patient.patientCode}  → /encounters/${result.A.encId}?tab=ket-qua (hoặc không có ?tab để vào tab thăm khám)`);
log(`Mã bệnh nhân — Ca B (có kết quả mới): ${result.B.patient.patientCode}  → /encounters/${result.B.encId}?tab=ket-qua · nhãn hiện ở /reception/doctor-queue`);
log('Hàng đợi: /reception/doctor-queue (đăng nhập bs.quocviet).');
