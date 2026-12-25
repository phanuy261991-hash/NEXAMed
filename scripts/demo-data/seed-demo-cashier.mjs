#!/usr/bin/env node
/**
 * Dựng dữ liệu cho buổi CHỤP ẢNH BÀI 10 — THU NGÂN VÀ CHỐT CA, mở rộng bộ dữ liệu mẫu của `scripts/demo-data` (chạy sau rebuild-demo.mjs, SAU 13:30 của ngày chụp):
 *   1. Ca sáng của letan.thuha đã chốt khớp; ca chiều của letan.ngoctram ĐANG MỞ với 10 phiếu thu (tiền mặt và chuyển khoản). Két dùng chung, hai ca nối nhau.
 *   2. Một lượt khám còn phiếu cận lâm sàng chờ thu tiền (chụp lúc chọn hình thức thanh toán).
 *   3. Một phiếu thu thuốc đã thu gồm 4 dòng (chụp hoàn một dòng), sinh từ đơn đã ký và phiếu xuất kho.
 * Chế độ `--wallet` (BÀI 11 — VÍ TẠM ỨNG, chạy giờ nào trong ngày cũng được, không dựng dữ liệu bài 10): 8 bệnh nhân có ví; các lần nạp và buổi điều trị cũ rải nhiều ngày;
 * khách A có lịch hẹn hôm nay chưa tiếp nhận, khách B có phiếu chờ thu lớn hơn số dư, khách C chưa tất toán; bật "Cho phép thanh toán hỗn hợp"; mở ca nếu chưa có ca. Thêm `FAKE_CLOCK_DB=1` cho API phụ.
 * Giờ mở ca, thu tiền, chốt ca do máy chủ ghi nên chạy với API PHỤ nạp `fake-clock.cjs` (chạy trong apps/api):
 *   FAKE_CLOCK_FILE=<tệp>.json NODE_ENV=production PORT=3002 node --require ../../scripts/demo-data/fake-clock.cjs dist/main.js
 *   DEMO_TENANT_ID=<id> DEMO_API=http://localhost:3002/api/v1 FAKE_CLOCK_FILE=<tệp>.json node scripts/demo-data/seed-demo-cashier.mjs [--wallet]
 * Chỉ gọi API (không SQL, không sửa schema, không xoá, không đụng hồ sơ có sẵn). Chạy lại trong ngày không tạo trùng: bệnh nhân tìm theo số điện thoại, ca tìm theo
 * ngày + thu ngân (ca chiều đã chốt cũng không mở thêm). Sang ngày khác thì script dừng: muốn có ca của ngày mới hãy dựng lại bằng rebuild-demo.mjs.
 */
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const API = process.env.DEMO_API ?? 'http://localhost:3002/api/v1';
const CLOCK_FILE = process.env.FAKE_CLOCK_FILE;
const TENANT = process.env.DEMO_TENANT_ID;
if (!CLOCK_FILE || !TENANT) throw new Error('Thiếu FAKE_CLOCK_FILE hoặc DEMO_TENANT_ID (xem đầu tệp này).');
const PASSWORD = process.env.DEMO_PASSWORD ?? 'HoaHung@2026';
const ADMIN = 'hoangnam', MORNING = 'letan.thuha', AFTERNOON = 'letan.ngoctram';
const WALLET = process.argv.includes('--wallet');
const FLOAT = 1_000_000; // vốn đầu ca, ca sáng để lại đúng số này cho ca chiều

const log = (...a) => console.log(...a);
const vnd = (n) => `${n.toLocaleString('vi-VN')} đ`;
const vnDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const TODAY = vnDate();
const at = (hhmm, date = TODAY) => new Date(`${date}T${hhmm}:00+07:00`);
const plus = (hhmm, minutes) => new Date(at(hhmm).getTime() + minutes * 60_000 + 7 * 3_600_000).toISOString().slice(11, 16);
if (!WALLET && Date.now() < at('13:30').getTime()) throw new Error('Chạy sau 13:30: ca chiều có mốc giờ đến 13:28.');

// ---------- API ----------
const tokens = {};
/** Bỏ trống `hhmm` = giờ thật. */
async function setClock(hhmm, date) {
  const realMs = Date.now();
  writeFileSync(CLOCK_FILE, JSON.stringify({ fakeMs: hhmm ? at(hhmm, date).getTime() : realMs, realMs }));
  await new Promise((r) => setTimeout(r, 250)); // API phụ đọc lại tệp mỗi 100 ms
}
async function login(user) {
  for (let i = 0; ; i += 1) {
    const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: user, password: PASSWORD }) });
    if (r.ok) return (await r.json()).data.accessToken;
    if (r.status !== 429 || i >= 6) throw new Error(`Đăng nhập ${user} thất bại (${r.status}). Kiểm tra DEMO_TENANT_ID/DEMO_PASSWORD.`);
    await new Promise((res) => setTimeout(res, 15_000)); // giới hạn số lần đăng nhập mỗi phút
  }
}
async function call(user, method, path, body) {
  for (let i = 0; ; i += 1) {
    tokens[user] ??= await login(user);
    const headers = { Authorization: `Bearer ${tokens[user]}`, 'Content-Type': 'application/json' };
    if (method !== 'GET') headers['Idempotency-Key'] = randomUUID();
    const res = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (res.status === 401 && i === 0) { delete tokens[user]; continue; } // đồng hồ giả nhảy giờ làm token hết hạn
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 400)}`);
    const json = text ? JSON.parse(text) : {};
    return json?.data !== undefined ? json.data : json;
  }
}
const get = (u, p) => call(u, 'GET', p);
const N = (content) => ({ content });

// ---------- Ca mẫu: tên do script đặt, không phải người thật. `at` = giờ tiếp nhận; thu tiền sau đó 2 phút ----------
const DEPT = {
  NOI: { dept: 'Khoa Nội tổng quát', exam: 'Khám Nội tổng quát', price: 150000, user: 'bs.thanhphong' },
  TIM: { dept: 'Khoa Tim mạch', exam: 'Khám Tim mạch', price: 200000, user: 'bs.giabao' },
  TIET: { dept: 'Khoa Nội tiết', exam: 'Khám Nội tiết - Đái tháo đường', price: 180000, user: 'bs.quocviet' },
  TIEU: { dept: 'Khoa Tiêu hóa', exam: 'Khám Tiêu hóa - Gan mật', price: 180000, user: 'bs.maianh' },
  HO: { dept: 'Khoa Hô hấp', exam: 'Khám Hô hấp', price: 170000, user: 'bs.minhchau' },
};
const P = (fullName, dob, gender, last2, street) => ({ fullName, dob, gender, phone: `09031155${last2}`, nationalId: `079${gender === 'female' ? 1 : 0}${dob.slice(2, 4)}0555${last2}`, street });
const MORNING_CASES = [
  { at: '09:40', method: 'BANK_TRANSFER', dept: 'TIM', dx: 'I10', reason: 'Kiểm tra huyết áp định kỳ', person: P('Tăng Văn Lộc', '1962-02-18', 'male', '86', '15 Nguyễn Thông') },
  { at: '10:20', method: 'BANK_TRANSFER', dept: 'NOI', dx: 'K29.7', reason: 'Đau âm ỉ vùng thượng vị', person: P('Vũ Thị Kim Ngọc', '1985-06-09', 'female', '87', '48 Lê Ngô Cát') },
];
/** Đơn thuốc: [tên thuốc, sáng, trưa, chiều, tối, số ngày, lời dặn]. */
const RX = [
  ['Cefuroxim 500mg', 1, 0, 0, 1, 7, 'Uống sau ăn'],
  ['Ambroxol 30mg', 1, 1, 1, 0, 7, 'Uống sau ăn, uống nhiều nước'],
  ['Desloratadin 5mg', 0, 0, 0, 1, 10, 'Uống buổi tối'],
  ['Paracetamol 500mg', 1, 1, 1, 0, 5, 'Uống khi sốt hoặc đau'],
];
const AFTERNOON_CASES = [
  { at: '12:32', method: 'CASH', dept: 'HO', dx: 'J20.9', reason: 'Ho có đờm, sốt nhẹ ba ngày', rx: RX, person: P('Phan Thị Hoài Thương', '1987-11-21', 'female', '88', '90 Trần Quang Diệu') },
  { at: '12:37', method: 'BANK_TRANSFER', dept: 'TIM', dx: 'I10', reason: 'Đau đầu, huyết áp dao động', person: P('Lương Quốc Bảo', '1959-04-27', 'male', '89', '21 Kỳ Đồng') },
  { at: '12:43', method: 'CASH', dept: 'NOI', dx: 'J06.9', reason: 'Đau họng, sổ mũi', person: P('Đinh Thị Ngọc Hân', '1994-08-03', 'female', '90', '64 Trương Quyền') },
  { at: '12:49', method: 'CASH', dept: 'TIEU', dx: 'K21.9', reason: 'Ợ nóng sau ăn', person: P('Cao Minh Triết', '1979-01-12', 'male', '91', '132 Võ Thị Sáu') },
  { at: '12:55', method: 'BANK_TRANSFER', dept: 'TIET', dx: 'E11.9', reason: 'Tái khám đái tháo đường', person: P('Hà Thị Bạch Tuyết', '1965-10-30', 'female', '92', '7 Tú Xương') },
  { at: '13:01', method: 'CASH', dept: 'NOI', dx: 'M54.5', reason: 'Đau lưng khi cúi', person: P('Tôn Đức Hiển', '1973-03-16', 'male', '93', '55 Phạm Ngọc Thạch') },
  { at: '13:07', method: 'BANK_TRANSFER', dept: 'HO', dx: 'J45.9', reason: 'Khó thở nhẹ về đêm', person: P('Trương Thị Cẩm Vân', '1981-12-05', 'female', '94', '28 Nguyễn Gia Thiều') },
  { at: '13:13', method: 'CASH', dept: 'TIM', dx: 'I10', reason: 'Tái khám tăng huyết áp', person: P('Lê Hoàng Phúc Thịnh', '1970-05-08', 'male', '95', '101 Bà Huyện Thanh Quan') },
  { at: '13:19', method: 'CASH', dept: 'TIET', dx: 'E78.5', reason: 'Mệt mỏi, kiểm tra đường huyết và mỡ máu', labs: true, person: P('Ngô Thị Thanh Trúc', '1976-07-19', 'female', '96', '39 Ngô Thời Nhiệm') },
];

let base;
async function loadBase() {
  const settings = await get(ADMIN, '/clinic-settings');
  const wanted = { cashierShiftRequiredEnabled: true, cashierShiftBlindCloseEnabled: true, ...(WALLET ? { walletMixedPaymentEnabled: true } : {}) };
  const diff = Object.fromEntries(Object.entries(wanted).filter(([k, v]) => settings[k] !== v));
  if (Object.keys(diff).length) { await call(ADMIN, 'PATCH', '/clinic-settings', { ...diff, version: settings.version }); log('Đã bật cấu hình:', Object.keys(diff).join(', ')); }
  const sample = (await get(ADMIN, '/patients?limit=1')).items[0];
  const drugs = new Map();
  for (const [name] of RX) { const d = (await get(ADMIN, `/drugs?limit=100&q=${encodeURIComponent(name)}`)).items.find((x) => x.name === name); if (!d) throw new Error(`Không có thuốc "${name}" — chạy seed-demo-pharmacy.mjs trước.`); drugs.set(name, d); }
  base = {
    drugs, address: (await get(ADMIN, `/patients/${sample.id}`)).address, departments: (await get(ADMIN, '/departments')).items, doctors: (await get(ADMIN, '/appointments/doctors')).items,
    examTypes: (await get(ADMIN, '/reference-catalog/EXAM_TYPE')).items, warehouses: (await get(ADMIN, '/warehouses')).items,
    labs: (await get(ADMIN, '/technical-services?limit=100')).items.filter((s) => s.serviceKind === 'LAB' && !s.sentToPartner && s.isPerformedInHouse && s.isActive !== false),
  };
}
/** Ca của hôm nay theo buổi: ca đang mở lấy ở "ca hiện tại" (danh sách phiếu chốt ca chỉ gồm ca đã đóng). */
async function shiftOf(label) {
  const { openShift } = await get(label === 'Ca sáng' ? MORNING : AFTERNOON, '/cashier-shifts/current');
  if (openShift && vnDate(new Date(openShift.openedAt)) !== TODAY) throw new Error(`Ca ${openShift.shiftNo} mở từ ngày trước chưa chốt. Hãy chốt ca đó trước.`);
  if (openShift?.shiftLabel === label) return openShift;
  return (await get(ADMIN, `/cashier-shifts?dateFrom=${TODAY}&dateTo=${TODAY}`)).items.find((s) => s.shiftLabel === label);
}

async function pay(cashier, encId, method, invoiceId) {
  const inv = await get(cashier, `/billing/invoices/${encId}${invoiceId ? `?invoiceId=${invoiceId}` : ''}`);
  if (inv.status === 'UNPAID') await call(cashier, 'POST', `/billing/invoices/${encId}/pay`, { ...(invoiceId ? { invoiceId } : {}), method, version: inv.version });
}

const findPatient = async (phone) => (await get(ADMIN, `/patients?limit=20&q=${phone}`)).items.find((x) => x.phone === phone);
const createPatient = (p) => call(ADMIN, 'POST', '/patients', {
  fullName: p.fullName, dob: p.dob, gender: p.gender, phone: p.phone, nationalId: p.nationalId, nationalIdIssuedAt: '2023-03-15', nationalIdIssuedPlace: 'Cục Cảnh sát quản lý hành chính về trật tự xã hội',
  ethnicity: '1', nationality: 'VNM', occupation: 'NV_VP', address: { ward: base.address.ward, province: base.address.province, street: p.street },
});
async function writeNote(user, encId, dx, reason) {
  await call(user, 'PUT', `/encounters/${encId}/diagnoses`, { diagnoses: [{ icd10Code: dx, type: 'PRIMARY' }] });
  await call(user, 'PUT', `/encounters/${encId}/clinical-note`, {
    reasonForVisit: N(`${reason}.`), illnessProgress: N('Triệu chứng xuất hiện vài ngày nay, chưa điều trị gì.'), preliminaryDiagnosis: N(reason), generalExam: N('Tỉnh, tiếp xúc tốt, da niêm hồng.'),
    regionalExam: N('Tim đều, phổi thông khí đều hai bên, bụng mềm.'), plan: N('Điều trị ngoại trú, theo dõi triệu chứng.'), conclusion: N('Theo dõi ngoại trú.'), doctorAdvice: N('Nghỉ ngơi, ăn uống điều độ, tái khám khi có dấu hiệu bất thường.'),
  });
}

/** Một ca: tiếp nhận → thu tiền → khám → (kê đơn, xuất thuốc, thu tiền thuốc | chỉ định xét nghiệm chờ thu) → hoàn tất. Đọc trạng thái rồi mới làm tiếp. */
async function runCase(c, cashier) {
  const p = c.person, d = DEPT[c.dept];
  c.patient = await findPatient(p.phone);
  // Lượt của hôm nay tìm qua phiếu thu trong ngày: lịch sử khám không gồm lượt đang chờ hoặc đang khám.
  c.encId = c.patient ? (await get(ADMIN, `/billing/invoices?date=${TODAY}&q=${c.patient.patientCode}`)).items.find((i) => i.status !== 'CANCELLED')?.encounterId : undefined;
  const past = c.patient && !c.encId ? (await get(ADMIN, `/encounters/by-patient/${c.patient.id}/history?limit=1`)).items : [];
  if (past.length) throw new Error('Dữ liệu bài 10 đã dựng ở ngày khác. Muốn có ca của hôm nay hãy dựng lại bằng rebuild-demo.mjs --yes.');
  if (!c.patient) {
    await setClock(c.at);
    c.patient = await createPatient(p);
  }
  if (!c.encId) {
    const doctor = base.doctors.find((x) => x.departmentId === base.departments.find((y) => y.name === d.dept)?.id);
    const exam = base.examTypes.find((x) => x.name === d.exam);
    if (!doctor || !exam) throw new Error(`Thiếu bác sĩ/dịch vụ khám của ${d.dept} — chạy rebuild-demo.mjs trước.`);
    const reg = await call(ADMIN, 'POST', '/reception/direct', {
      isPriority: false, allowsDeferredPayment: false, patientSourceCode: 'TU_DEN', examFormCode: 'THUONG', receptionTypeCode: 'KHAM_MOI', patientId: c.patient.id, checkedInAt: at(c.at).toISOString(),
      chiefComplaint: c.reason, doctorId: doctor.id, services: [{ examTypeCode: exam.code, examTypeName: exam.name, priceTypeCode: 'THUONG', unitCode: 'DV00048', examTypePrice: d.price, quantity: 1 }],
      pulse: 80, temperatureC: c.rx ? 37.8 : 36.7, respiratoryRate: 18, spo2: 98, bpSystolic: c.dx === 'I10' ? 146 : 122, bpDiastolic: c.dx === 'I10' ? 90 : 78, weightGram: p.gender === 'female' ? 54000 : 68000, heightMm: p.gender === 'female' ? 1570 : 1680,
    });
    c.encId = reg.encounterId ?? reg.id ?? reg.encounter?.id;
  }
  const state = async () => { const r = await get(d.user, `/encounters/${c.encId}/consultation`); return { enc: r.encounter ?? r, rx: r.prescription }; };
  let { enc } = await state();
  if (enc.status === 'CHECKED_IN') {
    await setClock(plus(c.at, 2));
    await pay(cashier, c.encId, c.method);
    ({ enc } = await state());
    await call(d.user, 'POST', `/encounters/${c.encId}/start`, { version: enc.version });
    ({ enc } = await state());
  }
  if (enc.status === 'IN_CONSULTATION' && c.labs) {
    const { order } = await get(d.user, `/encounters/${c.encId}/clinical-orders`);
    if (!order?.items?.length) {
      await setClock(plus(c.at, 6));
      await call(d.user, 'PUT', `/encounters/${c.encId}/clinical-orders`, { items: base.labs.slice(0, 4).map((s) => ({ performance: 'IN_HOUSE', technicalServiceId: s.id, quantity: 1 })), packages: [] });
    }
    return; // để nguyên chờ thu tiền
  }
  if (enc.status === 'IN_CONSULTATION') {
    await setClock(plus(c.at, 4));
    await writeNote(d.user, c.encId, c.dx, c.reason);
    if (c.rx && !(await state()).rx?.signedAt) {
      const items = c.rx.map(([name, doseMorning, doseNoon, doseAfternoon, doseEvening, durationDays, instruction]) => ({ drugId: base.drugs.get(name).id, doseMorning, doseNoon, doseAfternoon, doseEvening, durationDays, instruction }));
      await call(d.user, 'PUT', `/encounters/${c.encId}/prescription-items`, { items, doctorAdvice: 'Uống thuốc đúng giờ, tái khám nếu còn sốt sau ba ngày.' });
      await call(d.user, 'POST', `/encounters/${c.encId}/prescription/sign`, { version: (await state()).rx.version });
    }
    ({ enc } = await state());
    await call(d.user, 'POST', `/encounters/${c.encId}/complete`, { version: enc.version });
  }
  if (c.rx) {
    const { rx } = await state();
    let status, warehouse;
    for (warehouse of base.warehouses) { // kho nào đủ hàng cho cả đơn thì xuất ở kho đó
      status = await get(ADMIN, `/inventory/prescriptions/${rx.id}/dispense-status?warehouseId=${warehouse.id}`);
      if (status.lines.every((l) => l.warehouseStockOnHand >= l.remainingQuantity)) break;
    }
    if (status.lines.every((l) => l.dispensedQuantity === 0)) {
      await setClock(plus(c.at, 14));
      const lines = status.lines.map((l) => {
        const batch = l.isBatchManaged ? l.suggestedBatches.find((b) => b.quantityOnHand >= l.remainingQuantity) : null;
        if (l.isBatchManaged && !batch) throw new Error(`Không lô nào của ${l.drugName} đủ ${l.remainingQuantity}.`);
        return { prescriptionItemId: l.prescriptionItemId, drugId: l.drugId, batchId: batch?.batchId ?? null, quantity: l.remainingQuantity };
      });
      await call(ADMIN, 'POST', '/inventory/issues', { prescriptionId: rx.id, warehouseId: warehouse.id, lines });
    }
    const drug = (await invoicesOf(c)).find((i) => i.invoiceType === 'DRUG');
    if (drug?.status === 'UNPAID') { await setClock(plus(c.at, 17)); await pay(cashier, c.encId, 'CASH', drug.invoiceId); }
  }
}
const invoicesOf = async (c) => (await get(ADMIN, `/billing/invoices?date=${TODAY}&q=${c.patient.patientCode}`)).items.filter((i) => i.encounterId === c.encId);

async function openShift(cashier, hhmm) {
  await setClock(hhmm);
  const { previousClosedShift } = await get(cashier, '/cashier-shifts/current');
  const mismatch = previousClosedShift && previousClosedShift.keepForNextAmount !== FLOAT;
  await call(cashier, 'POST', '/cashier-shifts/open', { openingFloatActual: FLOAT, ...(mismatch ? { openingDiscrepancyReason: 'Bổ sung vốn đầu ca' } : {}) });
}

// ---------- Ví tạm ứng (--wallet) ----------
const SESSION = { code: 'DIEU_TRI_BUOI', name: 'Điều trị theo buổi', price: 500_000 };
const LEGS = { dept: 'NOI', dx: 'M54.5', reason: 'Đau lưng, điều trị theo buổi' };
/** `topUp`: [số ngày trước, giờ, số tiền, hình thức]; `visits`: [số ngày trước, giờ, dịch vụ (bỏ trống = điều trị theo buổi)]. Số dư do máy chủ tính từ các bước này. */
const WALLET_CASES = [
  { key: 'A', ...LEGS, topUp: [11, '08:10', 3_000_000, 'CASH'], visits: [[8, '09:05'], [4, '08:40']], today: 'APPOINTMENT', person: P('Đặng Thị Hồng Vân', '1983-05-17', 'female', '20', '27 Hồ Xuân Hương') },
  { key: 'B', ...LEGS, topUp: [13, '08:30', 1_200_000, 'CASH'], visits: [[10, '10:15'], [6, '09:20']], today: 'UNPAID', person: P('Huỳnh Nhật Minh', '1978-09-02', 'male', '21', '8 Lê Quý Đôn') },
  { key: 'C', ...LEGS, topUp: [10, '14:05', 2_000_000, 'CASH'], visits: [[9, '08:50'], [7, '08:55'], [3, '15:10', 'TIM']], person: P('Phan Thị Mỹ Lệ', '1969-12-24', 'female', '22', '112 Nguyễn Đình Chiểu') },
  { key: 'D', topUp: [6, '15:30', 5_000_000, 'CASH'], visits: [], person: P('Trần Đình Khôi', '1957-03-11', 'male', '23', '45 Bà Huyện Thanh Quan') },
  { key: 'E', ...LEGS, topUp: [9, '09:40', 2_000_000, 'CASH'], visits: [[7, '10:30']], person: P('Võ Thị Thu Hiền', '1990-08-29', 'female', '24', '19 Trần Quốc Thảo') },
  { key: 'F', dept: 'TIEU', dx: 'K21.9', reason: 'Ợ nóng sau ăn', topUp: [7, '08:20', 1_000_000, 'CASH'], visits: [[7, '14:15', 'TIEU']], person: P('Lý Gia Huy', '1987-01-06', 'male', '25', '60 Võ Văn Tần') },
  { key: 'G', dept: 'NOI', dx: 'J06.9', reason: 'Đau họng, sổ mũi', topUp: [4, '10:00', 500_000, 'CASH'], visits: [[4, '10:10', 'NOI']], person: P('Nguyễn Thị Kim Thoa', '1974-10-13', 'female', '26', '33 Cao Thắng') },
  { key: 'H', topUp: [0, null, 1_800_000, 'CASH'], visits: [], person: P('Bùi Thanh Tùng', '1981-04-20', 'male', '27', '71 Điện Biên Phủ') },
];
/** Ngày làm việc cách đây n ngày (rơi vào Chủ nhật thì lùi thêm một ngày). */
function dayAgo(n) {
  const d = new Date(at('12:00').getTime() - n * 86_400_000);
  return vnDate(d.getUTCDay() === 0 ? new Date(d.getTime() - 86_400_000) : d);
}
async function loadWallet(c) {
  c.patient ??= await findPatient(c.person.phone);
  c.wallet = c.patient ? await get(ADMIN, `/wallet?patientId=${c.patient.id}`) : null;
  c.deducts = c.wallet?.id ? (await get(ADMIN, `/wallet/transactions?patientId=${c.patient.id}&limit=100`)).items.filter((t) => t.type === 'DEDUCT').reverse() : [];
}
/** Tiếp nhận một buổi: đủ số dư thì máy chủ tự cấn trừ ví và đánh dấu phiếu đã thu. */
async function receive(c, serviceKey, checkedInAt) {
  const d = DEPT[c.dept], svc = serviceKey ? { name: DEPT[serviceKey].exam, price: DEPT[serviceKey].price } : SESSION;
  const doctor = base.doctors.find((x) => x.departmentId === base.departments.find((y) => y.name === d.dept)?.id);
  const exam = base.examTypes.find((x) => x.name === svc.name);
  const reg = await call(MORNING, 'POST', '/reception/direct', {
    isPriority: false, allowsDeferredPayment: false, patientSourceCode: 'TU_DEN', examFormCode: 'THUONG', receptionTypeCode: 'TAI_KHAM', patientId: c.patient.id, checkedInAt,
    chiefComplaint: c.reason, doctorId: doctor.id, services: [{ examTypeCode: exam.code, examTypeName: exam.name, priceTypeCode: 'THUONG', unitCode: 'DV00048', examTypePrice: svc.price, quantity: 1 }],
    pulse: 76, temperatureC: 36.6, respiratoryRate: 18, spo2: 98, bpSystolic: 124, bpDiastolic: 78, weightGram: c.person.gender === 'female' ? 53000 : 66000, heightMm: c.person.gender === 'female' ? 1560 : 1690,
  });
  return reg.encounterId ?? reg.id ?? reg.encounter?.id;
}
async function finishVisit(c, encId, start, date) {
  const { user } = DEPT[c.dept];
  const load = async () => { const r = await get(user, `/encounters/${encId}/consultation`); return r.encounter ?? r; };
  let enc = await load();
  if (enc.status === 'CHECKED_IN') { await setClock(plus(start, 5), date); await call(user, 'POST', `/encounters/${encId}/start`, { version: enc.version }); enc = await load(); }
  if (enc.status !== 'IN_CONSULTATION') return;
  await setClock(plus(start, 30), date);
  await writeNote(user, encId, c.dx, c.reason);
  await call(user, 'POST', `/encounters/${encId}/complete`, { version: (await load()).version });
}
async function ensureSessionService() {
  if (base.examTypes.some((x) => x.name === SESSION.name)) return;
  await call(ADMIN, 'POST', '/reference-catalog', { category: 'EXAM_TYPE', code: SESSION.code, name: SESSION.name, sortOrder: 0, examTypePrices: [{ priceTypeCode: 'THUONG', unitCode: 'DV00048', amount: SESSION.price, effectiveFrom: '2026-01-01' }] });
  base.examTypes = (await get(ADMIN, '/reference-catalog/EXAM_TYPE')).items;
  log('Đã thêm dịch vụ', SESSION.name, vnd(SESSION.price));
}
async function ensureAppointment(c) {
  const mine = async () => (await get(ADMIN, `/appointments?date=${TODAY}&limit=100`)).items.find((a) => a.phone === c.person.phone && a.status !== 'CANCELLED');
  if (await mine()) return;
  const doctor = base.doctors.find((x) => x.departmentId === base.departments.find((y) => y.name === DEPT[c.dept].dept)?.id);
  for (const s of (await get(ADMIN, '/work-shifts')).items) await call(ADMIN, 'POST', '/work-shift-assignments/bulk', { workShiftId: s.id, workDates: [TODAY], userId: doctor.id });
  const slot = new Date(Math.ceil((Date.now() + 15 * 60_000) / 1_800_000) * 1_800_000); // mốc nửa giờ kế tiếp
  await call(MORNING, 'POST', '/appointments', { doctorId: doctor.id, fullName: c.person.fullName, phone: c.person.phone, reason: SESSION.name, appointmentTypeCode: 'TAI_KHAM', scheduledAt: slot.toISOString(), durationMinutes: 30, source: 'phone' });
}
async function runWallet() {
  log(`Dựng dữ liệu chụp bài 11 (ví tạm ứng) — hôm nay ${TODAY}`);
  await setClock();
  await loadBase();
  await ensureSessionService();
  // Việc cũ xếp theo thời gian để số phiếu và số dư tăng dần đúng thứ tự.
  const steps = [];
  for (const c of WALLET_CASES) {
    await loadWallet(c);
    const [ago, time, amount, method] = c.topUp;
    if (ago > 0) steps.push({ date: dayAgo(ago), time, run: async () => {
      if (c.wallet?.id) return;
      c.patient ??= await createPatient(c.person);
      await call(MORNING, 'POST', '/wallet/topup', { patientId: c.patient.id, amount, paymentMethodCode: method });
    } });
    c.visits.forEach(([visitAgo, start, service], i) => steps.push({ date: dayAgo(visitAgo), time: start, run: async (date) => {
      await finishVisit(c, c.deducts[i]?.encounterId ?? (await receive(c, service, at(start, date).toISOString())), start, date);
    } }));
  }
  steps.sort((x, y) => at(x.time, x.date) - at(y.time, y.date));
  for (const s of steps) { await setClock(s.time, s.date); await s.run(s.date); }
  await setClock();

  const anyOpen = (await Promise.all([MORNING, AFTERNOON].map((u) => get(u, '/cashier-shifts/current')))).map((r) => r.openShift).find(Boolean);
  if (anyOpen && vnDate(new Date(anyOpen.openedAt)) !== TODAY) throw new Error(`Ca ${anyOpen.shiftNo} mở từ ngày trước chưa chốt. Hãy chốt ca đó rồi chạy lại.`);
  if (!anyOpen) { await openShift(AFTERNOON); log('Đã mở ca thu ngân.'); }
  for (const c of WALLET_CASES) {
    const [ago, , amount, method] = c.topUp;
    if (ago === 0 && !c.wallet?.id) {
      c.patient ??= await createPatient(c.person);
      await call(AFTERNOON, 'POST', '/wallet/topup', { patientId: c.patient.id, amount, paymentMethodCode: method });
    }
    if (c.today === 'APPOINTMENT') await ensureAppointment(c);
    await loadWallet(c);
    if (c.today === 'UNPAID') {
      const today = () => get(ADMIN, `/billing/invoices?date=${TODAY}&q=${c.patient.patientCode}`);
      if (!(await today()).items.length) await receive(c, undefined, new Date().toISOString());
      c.invoice = (await today()).items[0];
    }
  }
  const { openShift: cur } = await get(AFTERNOON, '/cashier-shifts/current');
  log('\n===== KẾT QUẢ =====');
  if (cur) log(`Ca đang mở: ${cur.shiftNo} · ${cur.shiftLabel} · ${cur.cashierName}`);
  for (const c of WALLET_CASES) {
    log(`${c.key} ${c.patient.patientCode} ${c.person.fullName} · nạp ${vnd(c.wallet.totalToppedUp)} · dùng ${vnd(c.wallet.totalUsed)} · SỐ DƯ ${vnd(c.wallet.balance)} · ${c.wallet.status} · /patients/${c.patient.id}?tab=wallet`);
    if (c.invoice) log(`     Phiếu hôm nay ${c.invoice.invoiceNo} ${c.invoice.status} ${vnd(c.invoice.dueAmount)} · /billing/${c.invoice.encounterId}`);
    // Số dư đúng kịch bản = tiền nạp trừ các buổi; lệch là đã thao tác trên ví sau khi dựng.
    const expected = c.topUp[2] - c.visits.reduce((s, [, , k]) => s + (k ? DEPT[k].price : SESSION.price), 0);
    if (c.wallet.balance !== expected) log(`     Ví đã thay đổi sau khi dựng (kịch bản là ${vnd(expected)}); script không tự sửa lại.`);
  }
  log('Trang tổng hợp ví: /cash-book/wallets');
}

// ---------- Chạy ----------
if (WALLET) { await runWallet(); process.exit(0); }
log(`Dựng dữ liệu chụp bài 10 (thu ngân, chốt ca) — hôm nay ${TODAY}`);
await setClock('13:28');
await loadBase();
let morning = await shiftOf('Ca sáng');
if (!morning) { await openShift(MORNING, '07:00'); morning = await shiftOf('Ca sáng'); log('Đã mở ca sáng.'); }
for (const c of MORNING_CASES) await runCase(c, MORNING);
if (morning.status === 'OPEN') {
  await setClock('12:05');
  const { expectedCashAmount } = await get(MORNING, `/cashier-shifts/${morning.id}/summary`);
  const { openShift: cur } = await get(MORNING, '/cashier-shifts/current');
  await call(MORNING, 'POST', `/cashier-shifts/${morning.id}/close`, { countedCashAmount: expectedCashAmount, keepForNextAmount: FLOAT, handoverNote: 'Đã bàn giao két cho ca chiều.', version: cur.version });
  log('Đã chốt ca sáng, khớp', vnd(expectedCashAmount));
}
if (!(await shiftOf('Ca chiều'))) { await openShift(AFTERNOON, '12:30'); log('Đã mở ca chiều.'); }
for (const c of AFTERNOON_CASES) await runCase(c, AFTERNOON);
await setClock('13:28');

log('\n===== KẾT QUẢ =====');
for (const label of ['Ca sáng', 'Ca chiều']) {
  const s = await shiftOf(label);
  const sum = await get(ADMIN, `/cashier-shifts/${s.id}/summary`);
  const { items } = await get(ADMIN, `/cashier-shifts/${s.id}/invoice-payments`);
  log(`${label} ${s.shiftNo} · ${s.cashierName} · ${s.status} · ${items.length} phiếu · tiền mặt ${vnd(sum.cashInAmount)} (${sum.cashInCount}) · ${sum.nonCashBreakdown.map((b) => `${b.methodLabel} ${vnd(b.amount)} (${b.count})`).join(', ')} · TIỀN MẶT DỰ KIẾN ${vnd(sum.expectedCashAmount)}`);
}
for (const c of [...MORNING_CASES, ...AFTERNOON_CASES]) {
  const inv = await invoicesOf(c);
  log(`${c.patient.patientCode} ${c.person.fullName} · ${inv.map((i) => `${i.invoiceNo} ${i.invoiceType} ${i.status} ${i.paymentMethod ?? ''} ${vnd(i.dueAmount)}`).join(' | ')} · /billing/${c.encId}`);
  for (const i of inv.filter((x) => x.invoiceType !== 'SERVICE')) log(`     ${i.invoiceNo}: /billing/${c.encId}?invoiceId=${i.invoiceId}`);
}
