#!/usr/bin/env node
/**
 * Dựng các lần XÉT NGHIỆM theo thời gian cho bệnh nhân mẫu (để chụp biểu đồ diễn biến chỉ số): mỗi lần là một lượt khám có chỉ định
 * xét nghiệm → thu tiền → lấy mẫu → nhập kết quả → bác sĩ duyệt → hoàn tất khám, đúng vào ngày khám cũ.
 *
 * Giờ duyệt kết quả do MÁY CHỦ tự ghi (biểu đồ vẽ theo giờ này) nên script phải chạy với một API PHỤ nạp `fake-clock.cjs`:
 *   FAKE_CLOCK_FILE=<tệp>.json NODE_ENV=production PORT=3002 node --require ./scripts/demo-data/fake-clock.cjs apps/api/dist/main.js   (chạy trong apps/api)
 *   DEMO_API=http://localhost:3002/api/v1 FAKE_CLOCK_FILE=<tệp>.json node scripts/demo-data/seed-demo-labs.mjs
 * Chạy sau seed-demo-clinic.mjs và seed-demo-history.mjs. Chạy lại không tạo trùng (bỏ qua ngày đã có lượt khám xét nghiệm).
 * Chỉ để dựng dữ liệu mẫu: không dùng đồng hồ giả cho API phục vụ người dùng thật.
 */
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const API = process.env.DEMO_API ?? 'http://localhost:3002/api/v1';
const CLOCK_FILE = process.env.FAKE_CLOCK_FILE;
if (!CLOCK_FILE) throw new Error('Thiếu FAKE_CLOCK_FILE (tệp đồng hồ của API phụ, xem đầu tệp này).');
const TENANT = process.env.DEMO_TENANT_ID ?? '01a1c100-5884-7bdb-8558-0981f8cbf306';
const ADMIN = 'hoangnam', CASHIER = 'letan.thuha', LAB = 'xn.minhkhang';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'HoaHung@2026';

let tokens = {};
const log = (...a) => console.log(...a);
const vnDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const addDays = (date, n) => vnDate(new Date(new Date(`${date}T12:00:00+07:00`).getTime() + n * 86_400_000));
const TODAY = vnDate();
const dayAgo = (n) => { let d = addDays(TODAY, -n); if (new Date(`${d}T12:00:00+07:00`).getUTCDay() === 0) d = addDays(d, -1); return d; };
const at = (date, hhmm) => new Date(`${date}T${hhmm}:00+07:00`).toISOString();
/** Đặt đồng hồ của API phụ về `date hh:mm` (giờ VN); token cũ hết hiệu lực nên đăng nhập lại. */
const setClock = async (date, hhmm) => {
  writeFileSync(CLOCK_FILE, JSON.stringify({ fakeMs: new Date(`${date}T${hhmm}:00+07:00`).getTime(), realMs: Date.now() }));
  tokens = {};
  await new Promise((r) => setTimeout(r, 300)); // API phụ đọc lại tệp mỗi 100 ms
};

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

// Bệnh nhân → các lần xét nghiệm. Giá trị theo TÊN chỉ số của danh mục (glucose mmol/L, HbA1c %, mỡ máu mmol/L); diễn biến giảm dần nhờ điều trị.
const GLU = 'Định lượng Glucose máu', A1C = 'Định lượng HbA1c', LIPID = 'Bộ mỡ máu (Cholesterol, Triglycerid, HDL, LDL)';
const PLANS = [
  {
    phone: '0903115501', doctor: 'bs.thanhphong', dept: { code: 'KHAM_NOI', name: 'Khám Nội tổng quát', price: 150000 }, dx: 'E11.9', dxName: 'Đái tháo đường type 2',
    visits: [
      { ago: 190, reason: 'Xét nghiệm kiểm tra đường huyết định kỳ', tests: [GLU, A1C, LIPID], values: { Glucose: '9.8', HbA1c: '8.4', 'Cholesterol toàn phần': '6.2', Triglycerid: '2.9', 'HDL-Cholesterol': '0.95', 'LDL-Cholesterol': '4.1' } },
      { ago: 128, reason: 'Xét nghiệm đường huyết sau ba tháng dùng thuốc', tests: [GLU, A1C], values: { Glucose: '8.6', HbA1c: '7.9' } },
      { ago: 76, reason: 'Xét nghiệm kiểm tra đường huyết và mỡ máu', tests: [GLU, A1C, LIPID], values: { Glucose: '7.9', HbA1c: '7.3', 'Cholesterol toàn phần': '5.4', Triglycerid: '2.2', 'HDL-Cholesterol': '1.08', 'LDL-Cholesterol': '3.3' } },
      { ago: 33, reason: 'Xét nghiệm đường huyết trước tái khám', tests: [GLU, A1C], values: { Glucose: '7.1', HbA1c: '6.9' } },
      { ago: 5, reason: 'Xét nghiệm kiểm tra tổng thể cuối đợt điều trị', tests: [GLU, A1C, LIPID], values: { Glucose: '6.4', HbA1c: '6.6', 'Cholesterol toàn phần': '4.7', Triglycerid: '1.7', 'HDL-Cholesterol': '1.2', 'LDL-Cholesterol': '2.6' } },
    ],
  },
];

const N = (s) => ({ content: s });

async function runVisit(plan, patient, doctorId, services, i, v) {
  const date = dayAgo(v.ago);
  // 1. Tiếp nhận + thu tiền khám
  await setClock(date, '08:30');
  const reg = await call(ADMIN, 'POST', '/reception/direct', {
    isPriority: false, allowsDeferredPayment: false, patientSourceCode: 'TU_DEN', examFormCode: 'THUONG', receptionTypeCode: 'TAI_KHAM',
    patientId: patient.id, checkedInAt: at(date, '08:40'), chiefComplaint: v.reason, doctorId,
    services: [{ examTypeCode: plan.dept.code, examTypeName: plan.dept.name, priceTypeCode: 'THUONG', unitCode: 'DV00048', examTypePrice: plan.dept.price, quantity: 1 }],
    pulse: 78, temperatureC: 36.7, respiratoryRate: 18, spo2: 98, bpSystolic: 138 - i * 2, bpDiastolic: 84, weightGram: 73000 - i * 300, heightMm: 1680,
  });
  const encId = reg.encounterId ?? reg.id ?? reg.encounter?.id;
  const inv = await get(CASHIER, `/billing/invoices/${encId}`);
  await call(CASHIER, 'POST', `/billing/invoices/${encId}/pay`, { method: 'CASH', version: (inv.invoice ?? inv).version });
  // 2. Bác sĩ khám + chỉ định xét nghiệm
  await setClock(date, '08:55');
  const u = plan.doctor;
  const c = await get(u, `/encounters/${encId}/consultation`);
  await call(u, 'POST', `/encounters/${encId}/start`, { version: (c.encounter ?? c).version });
  await call(u, 'PUT', `/encounters/${encId}/diagnoses`, { diagnoses: [{ icd10Code: plan.dx, type: 'PRIMARY' }] });
  const { order } = await call(u, 'PUT', `/encounters/${encId}/clinical-orders`, {
    items: v.tests.map((name) => { const s = services.get(name); if (!s) throw new Error(`Không có dịch vụ "${name}"`); return { performance: 'IN_HOUSE', technicalServiceId: s.id, quantity: 1 }; }), packages: [],
  });
  // 3. Thu tiền hoá đơn xét nghiệm riêng
  await setClock(date, '09:10');
  const labInvoice = order.invoices.find((x) => x.invoiceType === 'PARACLINICAL');
  const li = await get(CASHIER, `/billing/invoices/${encId}?invoiceId=${labInvoice.invoiceId}`);
  await call(CASHIER, 'POST', `/billing/invoices/${encId}/pay`, { invoiceId: labInvoice.invoiceId, method: 'CASH', version: (li.invoice ?? li).version });
  // 4. Lấy mẫu
  await setClock(date, '09:25');
  const { state } = await call(LAB, 'POST', `/paraclinical/lab/orders/${order.id}/specimen-collection/open`, {});
  await call(LAB, 'POST', '/paraclinical/lab/specimen-tubes/collect', { tubes: state.tubes.map((t) => ({ tubeId: t.id, via: 'MANUAL' })) });
  // 5. Nhập kết quả, gửi duyệt
  await setClock(date, '09:50');
  const firstItem = order.items[0].id;
  const f = await get(LAB, `/paraclinical/lab/items/${firstItem}/result`);
  const form = f.form ?? f;
  const sections = form.sections.map((s) => ({ itemId: s.itemId, values: s.indicators.map((x) => ({ indicatorId: x.indicatorId, valueText: v.values[x.name] ?? null })) }));
  const approverId = form.approvers.find((a) => a.fullName === 'BS. Thanh Phong')?.id ?? form.approvers[0].id;
  await call(LAB, 'PUT', `/paraclinical/lab/items/${firstItem}/result`, { sections, approverId, submit: true, resultedAt: at(date, '09:50') });
  // 6. Bác sĩ duyệt (giờ duyệt = mốc của biểu đồ)
  await setClock(date, '10:20');
  await call(u, 'POST', `/paraclinical/lab/items/${firstItem}/result/approve`, { sections, approverId, submit: true });
  // 7. Kết luận + hoàn tất khám
  await setClock(date, '10:40');
  await call(u, 'PUT', `/encounters/${encId}/clinical-note`, {
    reasonForVisit: N(v.reason), illnessProgress: N('Đang điều trị ngoại trú, đến làm xét nghiệm theo hẹn.'), preliminaryDiagnosis: N(plan.dxName), generalExam: N('Tỉnh, tiếp xúc tốt.'),
    regionalExam: N('Chưa ghi nhận dấu hiệu bất thường.'), plan: N('Theo dõi chỉ số, tái khám kèm xét nghiệm lại theo hẹn.'), conclusion: N(`${plan.dxName}, theo dõi theo kết quả xét nghiệm.`),
    doctorAdvice: N('Ăn giảm tinh bột và chất béo, tập thể dục đều, uống thuốc đúng giờ.'),
  });
  const c2 = await get(u, `/encounters/${encId}/consultation`);
  await call(u, 'POST', `/encounters/${encId}/complete`, { version: (c2.encounter ?? c2).version });
  log(`  ${date}: ${v.tests.length} xét nghiệm đã duyệt, lượt khám hoàn tất (${v.reason})`);
}

async function main() {
  log(`Dựng xét nghiệm theo thời gian — hôm nay ${TODAY}`);
  await setClock(TODAY, '09:00');
  const services = new Map((await get(ADMIN, '/technical-services?limit=100')).items.map((s) => [s.name, s]));
  const doctorIds = {};
  for (const plan of PLANS) {
    const patient = (await get(ADMIN, `/patients?limit=20&q=${plan.phone}`)).items.find((p) => p.phone === plan.phone);
    if (!patient) throw new Error(`Chưa có bệnh nhân ${plan.phone} — chạy seed-demo-history.mjs trước.`);
    { const me = await get(plan.doctor, '/auth/me'); doctorIds[plan.doctor] ??= (me.user ?? me).id ?? (me.user ?? me).userId; }
    for (const [i, v] of plan.visits.entries()) {
      const date = dayAgo(v.ago);
      const history = await get(ADMIN, `/encounters/by-patient/${patient.id}/history?limit=50`);
      if (history.items.some((h) => String(h.checkedInAt).slice(0, 10) === date && h.reason === v.reason)) { log(`  ${date}: đã có, bỏ qua`); continue; }
      try { await runVisit(plan, patient, doctorIds[plan.doctor], services, i, v); }
      catch (e) { log(`  ${date}: LỖI ${e.message.slice(0, 400)}`); return; }
    }
  }
  await setClock(TODAY, '09:00');
  log('Xong. Mở Hồ sơ bệnh nhân → tab "Kết quả cận lâm sàng" của Nguyễn Văn Hùng, chọn Glucose hoặc HbA1c để xem biểu đồ.');
}
await main();
