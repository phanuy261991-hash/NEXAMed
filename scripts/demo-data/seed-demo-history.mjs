#!/usr/bin/env node
/**
 * Dựng 4 bệnh nhân có HỒ SƠ CŨ đầy đủ (tiền sử dị ứng, bệnh nền, tiền sử gia đình, nhiều lượt khám đã hoàn tất trong 7 tháng qua,
 * mỗi lượt có sinh hiệu, chẩn đoán ICD-10, ghi chú khám và đơn thuốc đã ký) cho công ty "Phòng khám Đa khoa Hòa Hưng",
 * để chụp màn "Lịch sử khám", "Hồ sơ bệnh nhân", "Sao chép đơn lần trước". Chỉ gọi API HTTP; chạy lại không tạo trùng
 * (bệnh nhân tìm theo số điện thoại cố định; đã có lượt khám thì bỏ qua).
 *
 * Dùng:   node scripts/demo-data/seed-demo-history.mjs
 * Biến môi trường: DEMO_API, DEMO_TENANT_ID, DEMO_PASSWORD (xem README). Cần đã chạy seed-demo-clinic.mjs và seed-demo-pharmacy.mjs.
 * Ngày khám lùi về quá khứ qua `checkedInAt` (giờ bắt đầu/hoàn tất khám ghi theo giờ máy lúc chạy script).
 */
import { randomUUID } from 'node:crypto';

const API = process.env.DEMO_API ?? 'http://localhost:3001/api/v1';
const TENANT = process.env.DEMO_TENANT_ID ?? '01a1c100-5884-7bdb-8558-0981f8cbf306';
const ADMIN = process.env.DEMO_ADMIN_USER ?? 'hoangnam';
const CASHIER = process.env.DEMO_CASHIER_USER ?? 'letan.thuha';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'HoaHung@2026';

const tokens = {};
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
    const e = new Error(`${method} ${path} → ${res.status} ${typeof json === 'string' ? json.slice(0, 200) : JSON.stringify(json).slice(0, 360)}`);
    e.status = res.status;
    throw e;
  }
  return json?.data !== undefined ? json.data : json;
}
const get = (u, p) => call(u, 'GET', p);
const log = (...a) => console.log(...a);
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const vnDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const addDays = (date, n) => vnDate(new Date(new Date(`${date}T12:00:00+07:00`).getTime() + n * 86_400_000));
const TODAY = vnDate();
const dayAgo = (n) => { let d = addDays(TODAY, -n); if (new Date(`${d}T12:00:00+07:00`).getUTCDay() === 0) d = addDays(d, -1); return d; }; // tránh Chủ nhật

const DEPT = {
  'Khoa Nội tổng quát': { code: 'KHAM_NOI', name: 'Khám Nội tổng quát', price: 150000, user: 'bs.thanhphong' },
  'Khoa Tim mạch': { code: 'KHAM_TIM_MACH', name: 'Khám Tim mạch', price: 200000, user: 'bs.giabao' },
  'Khoa Nội tiết': { code: 'KHAM_NOI_TIET', name: 'Khám Nội tiết - Đái tháo đường', price: 180000, user: 'bs.quocviet' },
  'Khoa Tiêu hóa': { code: 'KHAM_TIEU_HOA', name: 'Khám Tiêu hóa - Gan mật', price: 180000, user: 'bs.maianh' },
  'Khoa Hô hấp': { code: 'KHAM_HO_HAP', name: 'Khám Hô hấp', price: 170000, user: 'bs.minhchau' },
};
const NOI = 'Khoa Nội tổng quát', TIM = 'Khoa Tim mạch', NOITIET = 'Khoa Nội tiết', TIEUHOA = 'Khoa Tiêu hóa', HOHAP = 'Khoa Hô hấp';

// Đơn thuốc: [tên thuốc trong danh mục, sáng, trưa, chiều, tối, số ngày, lời dặn]
const PATIENTS = [
  {
    fullName: 'Nguyễn Văn Hùng', dob: '1968-03-14', gender: 'male', phone: '0903115501', nationalId: '079068012345', job: 'KINH_DOANH', street: '27/5 Nguyễn Trãi',
    allergens: ['Penicillin', 'Aspirin', 'Tôm'], allergyNote: 'Nổi mề đay sau khi dùng Penicillin năm 2015; ăn tôm bị ngứa họng, nổi ban.',
    personalHistory: 'Tăng huyết áp từ 2016, đái tháo đường type 2 từ 2019, đang điều trị ngoại trú. Không hút thuốc, thỉnh thoảng uống bia.',
    conditions: ['I10', 'E11.9', 'E78.5'], family: [['FATHER', 'I10', 52], ['MOTHER', 'E11.9', 58]],
    visits: [
      { ago: 196, dept: TIM, reason: 'Kiểm tra huyết áp định kỳ, đau đầu nhẹ buổi sáng', dx: [['I10', 'Tăng huyết áp']], vit: { sys: 152, dia: 94, pulse: 82, w: 73500 }, rx: [['Amlodipin 5mg', 1, 0, 0, 0, 30, 'Uống sau ăn sáng'], ['Atorvastatin 20mg', 0, 0, 0, 1, 30, 'Uống buổi tối']] },
      { ago: 133, dept: NOITIET, reason: 'Khát nước nhiều, tiểu đêm, mệt mỏi', dx: [['E11.9', 'Đái tháo đường type 2'], ['I10', 'Tăng huyết áp']], vit: { sys: 144, dia: 90, pulse: 80, w: 73000 }, rx: [['Metformin 850mg', 1, 0, 0, 1, 30, 'Uống trong bữa ăn'], ['Amlodipin 5mg', 1, 0, 0, 0, 30, 'Uống sau ăn sáng']] },
      { ago: 82, dept: TIEUHOA, reason: 'Đau thượng vị, ợ chua sau ăn một tuần', dx: [['K29.7', 'Viêm dạ dày']], vit: { sys: 138, dia: 86, pulse: 78, w: 72500 }, rx: [['Esomeprazol 40mg', 1, 0, 0, 0, 14, 'Uống trước ăn sáng 30 phút'], ['Domperidon 10mg', 1, 1, 1, 0, 7, 'Uống trước ăn 15 phút'], ['Sucralfat 1g gói', 1, 0, 0, 1, 14, 'Uống xa bữa ăn']] },
      { ago: 38, dept: TIM, reason: 'Tái khám tăng huyết áp, rối loạn mỡ máu', dx: [['I10', 'Tăng huyết áp'], ['E78.5', 'Rối loạn lipid máu']], vit: { sys: 136, dia: 84, pulse: 76, w: 72000 }, rx: [['Amlodipin 5mg', 1, 0, 0, 0, 30, 'Uống sau ăn sáng'], ['Atorvastatin 20mg', 0, 0, 0, 1, 30, 'Uống buổi tối'], ['Metformin 850mg', 1, 0, 0, 1, 30, 'Uống trong bữa ăn']] },
      { ago: 9, dept: NOI, reason: 'Ho, đau họng, sốt nhẹ hai ngày', dx: [['J06.9', 'Nhiễm trùng hô hấp trên cấp']], vit: { sys: 134, dia: 82, pulse: 88, temp: 37.8, w: 72000 }, rx: [['Paracetamol 500mg', 1, 1, 1, 0, 5, 'Uống khi sốt trên 38,5 độ'], ['Ambroxol 30mg', 1, 1, 1, 0, 5, 'Uống sau ăn'], ['Loratadin 10mg', 0, 0, 0, 1, 5, 'Uống buổi tối']] },
    ],
  },
  {
    fullName: 'Trần Thị Mai Lan', dob: '1992-08-22', gender: 'female', phone: '0903115502', nationalId: '079192034567', job: 'NV_VP', street: '112 Lê Lợi',
    allergens: ['Phấn hoa', 'Bụi nhà', 'Ibuprofen'], allergyNote: 'Hắt hơi, ngứa mũi theo mùa; đau dạ dày khi uống Ibuprofen.',
    personalHistory: 'Viêm mũi dị ứng từ nhỏ, hay tái phát khi giao mùa. Chưa phẫu thuật.',
    conditions: ['J30.4'], family: [['MOTHER', 'J30.4', 30]],
    visits: [
      { ago: 158, dept: HOHAP, reason: 'Nghẹt mũi, hắt hơi từng tràng buổi sáng', dx: [['J30.4', 'Viêm mũi dị ứng']], vit: { pulse: 76, w: 52000 }, rx: [['Loratadin 10mg', 0, 0, 0, 1, 14, 'Uống buổi tối'], ['Natri clorid 0.9% nhỏ mắt, mũi', 1, 1, 1, 1, 14, 'Nhỏ mũi, rửa sạch trước khi dùng thuốc khác']] },
      { ago: 97, dept: HOHAP, reason: 'Đau vùng trán, chảy mũi vàng, sốt nhẹ', dx: [['J01.9', 'Viêm xoang cấp']], vit: { pulse: 84, temp: 37.9, w: 52000 }, rx: [['Cefuroxim 500mg', 1, 0, 0, 1, 7, 'Uống sau ăn, đủ liệu trình'], ['Xylometazolin 0.1% xịt mũi', 1, 0, 0, 1, 5, 'Xịt mỗi bên mũi một lần, không quá 5 ngày'], ['Paracetamol 500mg', 1, 1, 1, 0, 3, 'Uống khi sốt hoặc đau đầu']] },
      { ago: 41, dept: HOHAP, reason: 'Đau họng, nuốt vướng ba ngày', dx: [['J02.9', 'Viêm họng cấp']], vit: { pulse: 80, temp: 37.4, w: 51500 }, rx: [['Azithromycin 500mg', 1, 0, 0, 0, 3, 'Uống một lần mỗi ngày, xa bữa ăn'], ['Ambroxol 30mg', 1, 1, 1, 0, 5, 'Uống sau ăn']] },
      { ago: 11, dept: HOHAP, reason: 'Tái khám viêm mũi dị ứng, nghẹt mũi về đêm', dx: [['J30.4', 'Viêm mũi dị ứng']], vit: { pulse: 74, w: 52000 }, rx: [['Cetirizin 10mg', 0, 0, 0, 1, 14, 'Uống buổi tối'], ['Montelukast 10mg', 0, 0, 0, 1, 14, 'Uống buổi tối']] },
    ],
  },
  {
    fullName: 'Lê Minh Khang', dob: '1982-05-09', gender: 'male', phone: '0903115503', nationalId: '079082056789', job: 'CONG_NHAN', street: '8/2 Trần Hưng Đạo',
    allergens: ['Bụi nhà', 'Hải sản'], allergyNote: 'Khò khè, ngứa mũi khi tiếp xúc nhiều bụi; nổi mề đay sau khi ăn hải sản.',
    personalHistory: 'Hen phế quản từ nhỏ, thỉnh thoảng lên cơn khi giao mùa. Hút thuốc lá khoảng 10 năm, đã bỏ từ 2023.',
    conditions: ['J45.9'], family: [['FATHER', 'J45.9', 50]],
    visits: [
      { ago: 151, dept: HOHAP, reason: 'Khò khè, khó thở về đêm hai tuần', dx: [['J45.9', 'Hen phế quản']], vit: { sys: 124, dia: 80, pulse: 92, temp: 36.8, resp: 22, w: 68000, h: 1700 }, rx: [['Salbutamol 2mg', 1, 0, 1, 0, 7, 'Uống khi khò khè, theo chỉ định bác sĩ'], ['Montelukast 10mg', 0, 0, 0, 1, 30, 'Uống buổi tối']] },
      { ago: 96, dept: HOHAP, reason: 'Ho có đờm, sốt nhẹ, đau ngực khi ho', dx: [['J20.9', 'Viêm phế quản cấp']], vit: { sys: 126, dia: 82, pulse: 96, temp: 37.9, resp: 22, w: 68500, h: 1700 }, rx: [['Ambroxol 30mg', 1, 1, 1, 0, 7, 'Uống sau ăn'], ['Paracetamol 500mg', 1, 1, 1, 0, 5, 'Uống khi sốt trên 38,5 độ']] },
      { ago: 52, dept: TIEUHOA, reason: 'Đau thượng vị, ợ hơi sau ăn một tuần', dx: [['K29.7', 'Viêm dạ dày']], vit: { sys: 122, dia: 78, pulse: 80, w: 68000, h: 1700 }, rx: [['Esomeprazol 40mg', 1, 0, 0, 0, 14, 'Uống trước ăn sáng 30 phút'], ['Domperidon 10mg', 1, 1, 1, 0, 7, 'Uống trước ăn 15 phút']] },
      { ago: 13, dept: HOHAP, reason: 'Tái khám hen phế quản, lấy thuốc', dx: [['J45.9', 'Hen phế quản']], vit: { sys: 120, dia: 78, pulse: 78, temp: 36.7, resp: 18, w: 68000, h: 1700 }, rx: [['Montelukast 10mg', 0, 0, 0, 1, 30, 'Uống buổi tối'], ['Salbutamol 2mg', 1, 0, 1, 0, 5, 'Uống khi khò khè']] },
    ],
  },
  {
    fullName: 'Phạm Thị Hoa', dob: '1959-11-03', gender: 'female', phone: '0903115504', nationalId: '079159045678', job: 'HUU_TRI', street: '45 Điện Biên Phủ',
    allergens: ['Diclofenac', 'Sulfamethoxazol', 'Hải sản'], allergyNote: 'Phù mặt sau khi dùng Diclofenac; phát ban khi dùng thuốc nhóm Sulfonamid.',
    personalHistory: 'Tăng huyết áp, thoái hoá khớp gối hai bên, loãng xương. Mãn kinh năm 50 tuổi.',
    conditions: ['I10', 'E78.5', 'M17.9'], family: [['MOTHER', 'I10', 55], ['SIBLING', 'E11.9', 60]],
    visits: [
      { ago: 203, dept: TIM, reason: 'Hồi hộp, nhức đầu, huyết áp cao tại nhà', dx: [['I10', 'Tăng huyết áp']], vit: { sys: 158, dia: 96, pulse: 88, w: 58000 }, rx: [['Perindopril 4mg', 1, 0, 0, 0, 30, 'Uống buổi sáng trước ăn'], ['Clopidogrel 75mg', 0, 1, 0, 0, 30, 'Uống sau ăn trưa']] },
      { ago: 141, dept: NOI, reason: 'Đau thắt lưng lan xuống mông, khó cúi người', dx: [['M54.5', 'Đau thắt lưng']], vit: { sys: 142, dia: 88, pulse: 80, w: 57500 }, rx: [['Eperison 50mg', 1, 1, 1, 0, 10, 'Uống sau ăn'], ['Methocarbamol 500mg', 0, 0, 0, 1, 10, 'Uống buổi tối'], ['Paracetamol 500mg', 1, 1, 1, 0, 10, 'Uống khi đau, tối đa 4 viên mỗi ngày']] },
      { ago: 86, dept: TIM, reason: 'Tái khám tăng huyết áp, xét nghiệm mỡ máu cao', dx: [['I10', 'Tăng huyết áp'], ['E78.5', 'Rối loạn lipid máu']], vit: { sys: 140, dia: 86, pulse: 78, w: 57500 }, rx: [['Perindopril 4mg', 1, 0, 0, 0, 30, 'Uống buổi sáng trước ăn'], ['Rosuvastatin 10mg', 0, 0, 0, 1, 30, 'Uống buổi tối']] },
      { ago: 46, dept: TIM, reason: 'Tái khám, không đau ngực, ngủ ngon', dx: [['I10', 'Tăng huyết áp']], vit: { sys: 134, dia: 82, pulse: 74, w: 57000 }, rx: [['Perindopril 4mg', 1, 0, 0, 0, 30, 'Uống buổi sáng trước ăn'], ['Bisoprolol 5mg', 1, 0, 0, 0, 30, 'Uống buổi sáng'], ['Rosuvastatin 10mg', 0, 0, 0, 1, 30, 'Uống buổi tối']] },
      { ago: 6, dept: TIEUHOA, reason: 'Đau thượng vị, buồn nôn sau bữa tối', dx: [['K29.7', 'Viêm dạ dày']], vit: { sys: 132, dia: 80, pulse: 76, w: 57000 }, rx: [['Pantoprazol 40mg', 1, 0, 0, 0, 14, 'Uống trước ăn sáng 30 phút'], ['Sucralfat 1g gói', 1, 0, 0, 1, 14, 'Uống xa bữa ăn']] },
    ],
  },
];

const sampleAddress = async () => { const l = await get(ADMIN, '/patients?limit=20'); return l.items.find((p) => p.address)?.address; };

async function main() {
  log(`Dựng bệnh nhân có hồ sơ cũ — hôm nay ${TODAY}`);
  const doctors = Object.fromEntries((await get(ADMIN, '/appointments/doctors')).items.map((d) => [d.userId ?? d.id, d]));
  const depts = Object.fromEntries((await get(ADMIN, '/departments')).items.map((d) => [d.name, d.id]));
  const doctorOf = (deptName) => (Object.values(doctors).find((d) => d.departmentId === depts[deptName]));
  const drugs = new Map();
  let cursor = '';
  for (;;) { const pg = await get(ADMIN, `/drugs?limit=100${cursor ? `&cursor=${cursor}` : ''}`); pg.items.forEach((d) => drugs.set(d.name, d)); if (pg.items.length < 100) break; cursor = pg.items[pg.items.length - 1].id; }
  const allergenCatalog = (await get(ADMIN, '/allergens?limit=200')).items ?? [];
  const place = (await sampleAddress()) ?? { ward: '', province: '' };

  for (const spec of PATIENTS) {
    // --- hồ sơ bệnh nhân ---
    const found = (await get(ADMIN, `/patients?limit=20&q=${spec.phone}`)).items.find((p) => p.phone === spec.phone);
    let patient = found;
    if (!patient) {
      const body = { fullName: spec.fullName, dob: spec.dob, gender: spec.gender, phone: spec.phone, ethnicity: '1', nationality: 'VNM', address: { ward: place.ward, province: place.province, street: spec.street } };
      if (spec.child) { Object.assign(body, { occupation: 'TRE_EM', relativeFullName: spec.child.relative, relativeRelationship: spec.child.relation, relativePhone: spec.child.phone, relativeAddress: `${spec.street}, ${place.ward}, ${place.province}` }); }
      else Object.assign(body, { nationalId: spec.nationalId, nationalIdIssuedAt: '2022-05-10', nationalIdIssuedPlace: 'Cục Cảnh sát quản lý hành chính về trật tự xã hội', occupation: spec.job });
      patient = await call(ADMIN, 'POST', '/patients', body);
      log(`Tạo bệnh nhân ${spec.fullName} (${patient.patientCode})`);
    }
    // --- dị ứng, bệnh nền, tiền sử gia đình ---
    const matched = spec.allergens.map((n) => allergenCatalog.find((a) => norm(a.name) === norm(n)) ?? allergenCatalog.find((a) => norm(a.name).includes(norm(n)))).filter(Boolean);
    const missed = spec.allergens.filter((n) => !allergenCatalog.some((a) => norm(a.name).includes(norm(n))));
    const full = await get(ADMIN, `/patients/${patient.id}`);
    const patch = { version: full.version, allergenIds: matched.map((a) => a.id), allergyNote: spec.allergyNote, personalHistory: spec.personalHistory, familyHistoryRows: spec.family.map(([relation, icd10Code, ageOfOnsetYears]) => ({ relation, icd10Code, ageOfOnsetYears })) };
    let conds = spec.conditions;
    for (let attempt = 0; attempt < 2; attempt++) {
      try { await call(ADMIN, 'PATCH', `/patients/${patient.id}`, { ...patch, conditionCodes: conds }); break; }
      catch (e) { if (e.status !== 400 && e.status !== 422) throw e; log(`  (hồ sơ ${spec.fullName}) ${e.message.slice(0, 160)} — thử bỏ bệnh nền`); conds = []; }
    }
    log(`  ${spec.fullName}: dị ứng ${matched.map((a) => a.name).join(', ') || '—'}${missed.length ? ` (không có trong danh mục: ${missed.join(', ')})` : ''}; bệnh nền ${conds.join(', ') || '—'}`);

    // --- các lượt khám cũ ---
    const done = new Set((await get(ADMIN, `/encounters/by-patient/${patient.id}/history?limit=50`)).items?.map((i) => String(i.checkedInAt ?? i.visitDate ?? '').slice(0, 10)) ?? []);
    for (const [i, v] of spec.visits.entries()) {
      const date = dayAgo(v.ago);
      if (done.has(date)) { log(`  ${date}: đã có, bỏ qua`); continue; }
      const dept = DEPT[v.dept];
      const doc = doctorOf(v.dept);
      if (!doc) { log(`  Không tìm thấy bác sĩ ${v.dept}`); continue; }
      const hh = String(8 + ((i * 3 + spec.fullName.length) % 8)).padStart(2, '0');
      const mm = ['05', '20', '35', '50'][(i + spec.phone.length) % 4];
      const vit = { pulse: v.vit.pulse, temperatureC: v.vit.temp ?? 36.6, respiratoryRate: v.vit.resp ?? 18, spo2: 98, weightGram: v.vit.w, heightMm: v.vit.h ?? (spec.gender === 'male' ? 1680 : 1560) };
      if (v.vit.sys) { vit.bpSystolic = v.vit.sys; vit.bpDiastolic = v.vit.dia; }
      try {
        const reg = await call(ADMIN, 'POST', '/reception/direct', {
          isPriority: false, allowsDeferredPayment: false, patientSourceCode: 'TU_DEN', examFormCode: 'THUONG', receptionTypeCode: i === 0 ? 'KHAM_MOI' : 'TAI_KHAM',
          patientId: patient.id, checkedInAt: new Date(`${date}T${hh}:${mm}:00+07:00`).toISOString(), chiefComplaint: v.reason, doctorId: doc.id,
          services: [{ examTypeCode: dept.code, examTypeName: dept.name, priceTypeCode: 'THUONG', unitCode: 'DV00048', examTypePrice: dept.price, quantity: 1 }], ...vit,
        });
        const encId = reg.encounterId ?? reg.id ?? reg.encounter?.id;
        const inv = await get(CASHIER, `/billing/invoices/${encId}`);
        await call(CASHIER, 'POST', `/billing/invoices/${encId}/pay`, { method: i % 3 === 2 ? 'BANK_TRANSFER' : 'CASH', version: (inv.invoice ?? inv).version });
        const u = dept.user;
        const c = await get(u, `/encounters/${encId}/consultation`);
        await call(u, 'POST', `/encounters/${encId}/start`, { version: (c.encounter ?? c).version });
        await call(u, 'PUT', `/encounters/${encId}/diagnoses`, { diagnoses: v.dx.map(([icd10Code], k) => ({ icd10Code, type: k === 0 ? 'PRIMARY' : 'SECONDARY' })) });
        const dxName = v.dx.map((d) => d[1]).join('; ');
        await call(u, 'PUT', `/encounters/${encId}/clinical-note`, {
          reasonForVisit: { content: v.reason },
          illnessProgress: { content: 'Triệu chứng xuất hiện vài ngày trước khi đến khám, tăng dần, đã tự dùng thuốc thông thường nhưng chưa đỡ hẳn.' },
          preliminaryDiagnosis: { content: dxName },
          generalExam: { content: 'Tỉnh, tiếp xúc tốt. Da niêm mạc hồng, không phù, không dấu hiệu mất nước.' },
          regionalExam: { content: 'Khám theo triệu chứng, chưa ghi nhận dấu hiệu nặng.' },
          plan: { content: 'Điều trị ngoại trú theo đơn, theo dõi triệu chứng và tái khám theo hẹn.' },
          conclusion: { content: dxName },
          doctorAdvice: { content: 'Uống thuốc đúng giờ, ăn uống điều độ, nghỉ ngơi; tái khám ngay nếu có dấu hiệu bất thường.' },
        });
        const items = v.rx.map(([drugName, doseMorning, doseNoon, doseAfternoon, doseEvening, durationDays, instruction]) => {
          const drug = drugs.get(drugName);
          if (!drug) throw new Error(`Không có thuốc "${drugName}" trong danh mục — chạy seed-demo-pharmacy.mjs trước.`);
          return { drugId: drug.id, doseMorning, doseNoon, doseAfternoon, doseEvening, durationDays, instruction };
        });
        const saved = await call(u, 'PUT', `/encounters/${encId}/prescription-items`, { items, doctorAdvice: 'Uống thuốc đúng giờ, tái khám nếu triệu chứng không giảm sau khi hết thuốc.' });
        const c2 = await get(u, `/encounters/${encId}/consultation`);
        const rxVersion = (saved.prescription ?? saved).version ?? (c2.prescription ?? {}).version;
        await call(u, 'POST', `/encounters/${encId}/prescription/sign`, { version: rxVersion });
        const c3 = await get(u, `/encounters/${encId}/consultation`);
        await call(u, 'POST', `/encounters/${encId}/complete`, { version: (c3.encounter ?? c3).version });
        log(`  ${date} ${hh}:${mm} · ${dept.name} · ${v.dx.map((d) => d[0]).join(', ')} · ${items.length} thuốc — xong`);
      } catch (e) { log(`  ${date}: LỖI ${e.message.slice(0, 300)}`); }
    }
  }
  log('Xong. Mở Hồ sơ bệnh nhân → tab "Lịch sử khám" của 4 người: Nguyễn Văn Hùng, Trần Thị Mai Lan, Lê Minh Khang, Phạm Thị Hoa.');
}
await main();
