#!/usr/bin/env node
/**
 * Dựng HỒ SƠ ĐÃ KÝ + ĐÍNH CHÍNH + NHẬT KÝ THAO TÁC để chụp ảnh "ký và đính chính hồ sơ" (bác sĩ `bs.quocviet`, Khoa Nội tiết), mở rộng bộ dữ liệu mẫu của `scripts/demo-data`:
 *   - một lượt khám ĐÃ HOÀN TẤT và KÝ cách đây vài ngày (bệnh nhân mẫu, lý do khám, bệnh sử, khám, chẩn đoán ICD-10 E04.1, kết luận, lời dặn, đơn thuốc không có — chỉ hồ sơ khám);
 *   - một BẢN ĐÍNH CHÍNH có lý do (khám bộ phận ghi nhầm thùy trái → thùy phải; kết luận sửa theo) trỏ về bản gốc đã ký (bản gốc giữ nguyên, hệ thống tự đánh dấu thay thế);
 *   - nhật ký thao tác của hồ sơ rải nhiều ngày, của nhiều tài khoản, có cả dòng XEM hồ sơ khám và một dòng "Sửa hồ sơ bệnh nhân" (bổ sung số hẻm vào địa chỉ).
 * Mốc ký, đính chính và giờ các dòng nhật ký do MÁY CHỦ ghi nên script phải chạy với API PHỤ nạp `fake-clock.cjs` (chạy trong apps/api, build mới có `occurredAt` theo giờ ứng dụng ở audit-log.helper):
 *   FAKE_CLOCK_FILE=<tệp>.json NODE_ENV=production PORT=3002 COOKIE_SECURE=false node --require ../../scripts/demo-data/fake-clock.cjs dist/main.js
 *   DEMO_API=http://localhost:3002/api/v1 FAKE_CLOCK_FILE=<tệp>.json node scripts/demo-data/seed-demo-signed-record.mjs
 * Chỉ gọi API HTTP; không SQL, không xoá. Chạy lại không tạo trùng (bệnh nhân tìm theo số điện thoại cố định; ca đã đủ khám + ký + đính chính thì bỏ qua).
 * Biến: DEMO_API, DEMO_TENANT_ID (mặc định đọc apps/web/public/config.json), DEMO_PASSWORD, FAKE_CLOCK_FILE (bắt buộc).
 */
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const API = process.env.DEMO_API ?? 'http://localhost:3002/api/v1';
const CLOCK_FILE = process.env.FAKE_CLOCK_FILE;
if (!CLOCK_FILE) throw new Error('Thiếu FAKE_CLOCK_FILE (tệp đồng hồ của API phụ, xem đầu tệp này).');
const TENANT = process.env.DEMO_TENANT_ID ?? JSON.parse(readFileSync(join(ROOT, 'apps/web/public/config.json'), 'utf8')).tenantId;
const PASSWORD = process.env.DEMO_PASSWORD ?? 'HoaHung@2026';
const ADMIN = 'hoangnam', CASHIER = 'letan.thuha', DOCTOR = 'bs.quocviet', DOCTOR_NAME = 'BS. Quốc Việt', VIEWER = 'giamdoc';
const PATIENT = { fullName: 'Kiều Thị Thu Trang', dob: '1985-06-21', gender: 'female', phone: '0903115530', nationalId: '079185055530', street: '62 Nguyễn Cư Trinh' };
const REASON = 'Phát hiện khối nhỏ vùng cổ trước, nuốt hơi vướng, không đau.';

let tokens = {};
const log = (...a) => console.log(...a);
const vnDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const addDays = (date, n) => vnDate(new Date(new Date(`${date}T12:00:00+07:00`).getTime() + n * 86_400_000));
const TODAY = vnDate();
const dayAgo = (n) => { let d = addDays(TODAY, -n); if (new Date(`${d}T12:00:00+07:00`).getUTCDay() === 0) d = addDays(d, -1); return d; }; // tránh Chủ nhật
const at = (date, hhmm) => new Date(`${date}T${hhmm}:00+07:00`).toISOString();
/** Đặt đồng hồ của API phụ về `date hh:mm` (giờ VN); token cũ hết hiệu lực nên đăng nhập lại. Chỉ tiến, không lùi, để token mới không "từ tương lai". */
async function setClock(date, hhmm) {
  writeFileSync(CLOCK_FILE, JSON.stringify({ fakeMs: new Date(`${date}T${hhmm}:00+07:00`).getTime(), realMs: Date.now() }));
  tokens = {};
  await new Promise((r) => setTimeout(r, 400)); // API phụ đọc lại tệp mỗi 100 ms
}
async function call(user, method, path, body, ok = [200, 201]) {
  if (!tokens[user]) {
    const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: user, password: PASSWORD }) });
    if (!r.ok) throw new Error(`Đăng nhập ${user} thất bại (${r.status}).`);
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
const N = (s) => ({ content: s });

// ---------- Nền ----------
await setClock(dayAgo(6), '08:00');
const doctor = (await get(ADMIN, '/appointments/doctors')).items.find((d) => d.displayName === DOCTOR_NAME);
if (!doctor) throw new Error(`Không thấy bác sĩ "${DOCTOR_NAME}" — chạy rebuild-demo.mjs trước.`);
const exam = (await get(ADMIN, '/reference-catalog/EXAM_TYPE')).items.find((x) => x.name === 'Khám Nội tiết - Đái tháo đường');
if (!exam) throw new Error('Thiếu dịch vụ khám "Khám Nội tiết - Đái tháo đường".');
const SERVICES = [{ examTypeCode: exam.code, examTypeName: exam.name, priceTypeCode: 'THUONG', unitCode: 'DV00048', examTypePrice: 180000, quantity: 1 }];

async function ensurePatient() {
  const found = (await get(ADMIN, `/patients?limit=20&q=${PATIENT.phone}`)).items.find((x) => x.phone === PATIENT.phone);
  if (found) return found;
  const sample = (await get(ADMIN, '/patients?limit=1')).items[0];
  const address = (await get(ADMIN, `/patients/${sample.id}`)).address ?? sample.address;
  return call(ADMIN, 'POST', '/patients', {
    fullName: PATIENT.fullName, dob: PATIENT.dob, gender: PATIENT.gender, phone: PATIENT.phone, nationalId: PATIENT.nationalId, nationalIdIssuedAt: '2023-03-15',
    nationalIdIssuedPlace: 'Cục Cảnh sát quản lý hành chính về trật tự xã hội', ethnicity: '1', nationality: 'VNM', occupation: 'NV_VP', address: { ward: address.ward, province: address.province, street: PATIENT.street },
  });
}
/** Đọc nhật ký của bệnh nhân (API đọc nhật ký không tự ghi dòng XEM) để biết ca đã dựng tới đâu — chạy lại không ghi thêm dòng nhật ký. */
const auditOf = async (patientId) => (await get(VIEWER, `/audit-log?patientId=${patientId}&limit=100`)).items;
const has = (rows, label, encId) => rows.filter((e) => e.actionLabel === label && (!encId || e.entityId === encId));

// ---------- Chạy ----------
log(`Dựng hồ sơ đã ký + đính chính — hôm nay ${TODAY}, ${DOCTOR_NAME}`);
const patient = await ensurePatient();
let rows = await auditOf(patient.id);
let encRow = rows.find((e) => e.actionLabel === 'Tiếp nhận trực tiếp');
let encId = encRow?.entityId;
let encNo = encRow?.entityLabel.match(/LK\d+/)?.[0];

// 1. Khám + ký (hoàn tất khám) cách đây 6 ngày
if (!encId) {
  const d = dayAgo(6);
  await setClock(d, '08:30');
  const reg = await call(ADMIN, 'POST', '/reception/direct', {
    isPriority: false, allowsDeferredPayment: false, patientSourceCode: 'TU_DEN', examFormCode: 'THUONG', receptionTypeCode: 'KHAM_MOI',
    patientId: patient.id, checkedInAt: at(d, '08:40'), chiefComplaint: REASON, doctorId: doctor.id, services: SERVICES,
    pulse: 76, temperatureC: 36.8, bpSystolic: 118, bpDiastolic: 76, respiratoryRate: 17, spo2: 99, weightGram: 54000, heightMm: 1580,
  });
  encId = reg.encounterId ?? reg.id ?? reg.encounter?.id;
  const inv = await get(CASHIER, `/billing/invoices/${encId}`);
  await call(CASHIER, 'POST', `/billing/invoices/${encId}/pay`, { method: 'CASH', version: (inv.invoice ?? inv).version });
  await setClock(d, '09:05');
  const c = await get(DOCTOR, `/encounters/${encId}/consultation`); // dòng XEM đầu tiên
  await call(DOCTOR, 'POST', `/encounters/${encId}/start`, { version: (c.encounter ?? c).version });
  await call(DOCTOR, 'PUT', `/encounters/${encId}/diagnoses`, { diagnoses: [{ icd10Code: 'E04.1', type: 'PRIMARY' }] });
  await call(DOCTOR, 'PUT', `/encounters/${encId}/clinical-note`, {
    reasonForVisit: N(REASON),
    illnessProgress: N('Khoảng một tháng nay tự sờ thấy khối nhỏ ở vùng cổ trước, di động theo nhịp nuốt. Không sốt, không khàn tiếng, không hồi hộp, không sụt cân. Chưa dùng thuốc.'),
    preliminaryDiagnosis: N('Nhân giáp, theo dõi'),
    generalExam: N('Tỉnh, tiếp xúc tốt, da niêm mạc hồng. Không run tay, không lồi mắt.'),
    regionalExam: N('Vùng cổ trước: sờ thấy nhân giáp thùy trái khoảng 1,5 cm, mật độ chắc, ranh giới rõ, di động theo nhịp nuốt, không đau. Không sờ thấy hạch cổ.'),
    plan: N('Siêu âm tuyến giáp, xét nghiệm chức năng tuyến giáp. Theo dõi định kỳ.'),
    conclusion: N('Bướu giáp nhân không độc, thùy trái. Theo dõi, chưa cần can thiệp.'),
    doctorAdvice: N('Hạn chế thực phẩm giàu iod bất thường, không tự ý dùng thuốc, tái khám sau 3 tháng kèm siêu âm tuyến giáp.'),
  });
  await setClock(d, '09:35');
  const c2 = await get(DOCTOR, `/encounters/${encId}/consultation`);
  await call(DOCTOR, 'POST', `/encounters/${encId}/complete`, { version: (c2.encounter ?? c2).version });
  encNo = (await auditOf(patient.id)).find((e) => e.entityId === encId)?.entityLabel.match(/LK\d+/)?.[0];
  log(`Đã khám + ký ${encNo} ngày ${d}.`);
}

// 2. Đính chính (cách đây 4 ngày): khám bộ phận + kết luận ghi nhầm bên trái, thực tế thùy phải
if (has(await auditOf(patient.id), 'Đính chính hồ sơ khám', encId).length === 0) {
  await setClock(dayAgo(4), '14:20');
  const detail = await get(DOCTOR, `/encounters/${encId}/consultation`); // bác sĩ mở hồ sơ rồi đính chính (một dòng XEM tự nhiên trước dòng đính chính)
  const regional = detail.clinicalNote.regionalExam;
  await call(DOCTOR, 'POST', `/encounters/${encId}/clinical-note/amend`, {
    amendmentReason: 'Ghi nhầm vị trí nhân giáp: khi đối chiếu kết quả siêu âm tuyến giáp mang về, nhân nằm ở thùy phải chứ không phải thùy trái; đã sửa mục khám bộ phận và kết luận cho đúng.',
    sections: [
      { section: 'REGIONAL_EXAM', content: 'Vùng cổ trước: sờ thấy nhân giáp thùy phải khoảng 1,5 cm, mật độ chắc, ranh giới rõ, di động theo nhịp nuốt, không đau. Không sờ thấy hạch cổ.', version: regional?.version },
      { section: 'CONCLUSION', content: 'Bướu giáp nhân không độc, thùy phải. Theo dõi, chưa cần can thiệp.', version: detail.clinicalNote.conclusion?.version },
    ],
  });
  log('Đã đính chính khám bộ phận + kết luận (lý do đầy đủ).');
}

// 3. Nhật ký xem hồ sơ của nhiều tài khoản, rải nhiều ngày (mỗi lần mở hồ sơ ghi một dòng "Xem hồ sơ khám")
if (has(await auditOf(patient.id), 'Xem hồ sơ khám', encId).length < 6) {
  for (const [ago, hhmm, user] of [[5, '10:10', ADMIN], [3, '08:50', DOCTOR], [2, '15:30', VIEWER], [1, '09:15', ADMIN]]) {
    await setClock(dayAgo(ago), hhmm);
    await get(user, `/encounters/${encId}/consultation`);
  }
  log('Đã thêm dòng XEM hồ sơ khám của 3 tài khoản trong các ngày sau khi ký.');
}
// 4. Một dòng "Sửa hồ sơ bệnh nhân" (cách đây 3 ngày): quản lý bổ sung số hẻm vào địa chỉ — hành chính, không đụng hồ sơ khám đã ký
if (has(await auditOf(patient.id), 'Sửa hồ sơ bệnh nhân').length === 0) {
  await setClock(dayAgo(3), '11:05');
  const p = await get(ADMIN, `/patients/${patient.id}`); // mở hồ sơ bệnh nhân rồi sửa (một dòng XEM tự nhiên trước dòng sửa)
  await call(ADMIN, 'PATCH', `/patients/${patient.id}`, { address: { ...p.address, street: `${PATIENT.street.replace(/^(\d+)/, '$1/8')}` }, version: p.version });
  log('Đã thêm dòng "Sửa hồ sơ bệnh nhân" (bổ sung số hẻm vào địa chỉ).');
}
await setClock(TODAY, new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()));

// ---------- Kiểm lại + báo cáo ----------
const audit = await auditOf(patient.id);
const ofEnc = audit.filter((e) => e.entityId === encId);
const actors = new Set(audit.map((e) => e.actorName));
const days = new Set(audit.map((e) => vnDate(new Date(e.occurredAt))));
log(`\nKiểm lại: đã hoàn tất khám (ký): ${has(audit, 'Hoàn tất khám', encId).length === 1} · đính chính: ${has(audit, 'Đính chính hồ sơ khám', encId).length} · ${ofEnc.length} dòng nhật ký của lượt khám (${audit.length} của bệnh nhân), ${actors.size} tài khoản, ${days.size} ngày · dòng XEM hồ sơ khám: ${has(audit, 'Xem hồ sơ khám', encId).length}`);
log(`\nLượt khám: ${encNo} · Bệnh nhân: ${patient.patientCode} (${PATIENT.fullName})`);
log(`Hồ sơ đã ký + đính chính: /encounters/${encId}`);
log(`Nhật ký thao tác: /admin/activity-log (đăng nhập giamdoc, chọn bệnh nhân ${patient.patientCode})`);
