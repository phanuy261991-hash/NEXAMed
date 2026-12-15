#!/usr/bin/env node
/**
 * Dựng dữ liệu cho buổi CHỤP ẢNH BÀI 7 — KÊ ĐƠN (bác sĩ `bs.quocviet`, Khoa Nội tiết), mở rộng bộ dữ liệu mẫu của `scripts/demo-data`:
 *   1. Bệnh nhân Lương Thị Bảo Ngọc (`0903115540`, đái tháo đường típ 2 + tăng huyết áp) có TIỀN SỬ DỊ ỨNG "Penicillin" (danh mục Dị nguyên) và hôm nay
 *      ĐANG KHÁM với bs.quocviet (tái khám + ho, đau họng). Kê "Amoxicillin 500mg" (hoạt chất Amoxicillin, nhóm dị ứng chéo Penicillin) → bật cảnh báo dị ứng.
 *   2. Kho có hai mặt hàng KHÁC TÊN THƯƠNG MẠI, CÙNG HOẠT CHẤT Paracetamol: "Hapacol 650" và "Panadol 500mg", đều còn tồn → kê chung một đơn bật cảnh báo trùng hoạt chất.
 *   3. Lượt khám cũ (28 ngày trước, bs.quocviet) đã có đơn thuốc ĐÃ KÝ đủ liều (Metformin, Gliclazid, Amlodipin, Atorvastatin) → "Sao chép đơn lần trước" có cái để chép.
 *   4. Ba đơn thuốc mẫu dùng chung, đặt tên theo nghiệp vụ.
 * Chỉ gọi API HTTP (không SQL, không sửa schema), không sửa dữ liệu đã ký, không xoá. Chạy lại không tạo trùng: bệnh nhân tìm theo số điện thoại,
 * mặt hàng theo tên (chỉ nhập kho khi còn thiếu tồn), đơn mẫu theo tên, lượt khám cũ theo ngày, lượt khám hôm nay theo danh sách tiếp nhận.
 * Đơn thuốc đang soạn của lượt khám hôm nay KHÔNG được seed đụng tới (để trống cho người chụp tự kê).
 *
 * Dùng:   node scripts/demo-data/seed-demo-prescribing.mjs
 * Biến môi trường: DEMO_API, DEMO_TENANT_ID (mặc định đọc apps/web/public/config.json), DEMO_PASSWORD (xem README). Cần đã chạy rebuild-demo.mjs (đủ các seed-demo-*).
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const API = process.env.DEMO_API ?? 'http://localhost:3001/api/v1';
const TENANT = process.env.DEMO_TENANT_ID ?? JSON.parse(readFileSync(join(ROOT, 'apps/web/public/config.json'), 'utf8')).tenantId;
const PASSWORD = process.env.DEMO_PASSWORD ?? 'HoaHung@2026';
const ADMIN = 'hoangnam', CASHIER = 'letan.thuha', DOCTOR = 'bs.quocviet', DOCTOR_NAME = 'BS. Quốc Việt';
const EXAM_NAME = 'Khám Nội tiết - Đái tháo đường';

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
const dayAgo = (n) => vnDate(new Date(new Date(`${TODAY}T12:00:00+07:00`).getTime() - n * 86_400_000));

// ---------- Dữ liệu mẫu (tên, số điện thoại, CCCD do script sinh, không phải người thật) ----------
const PATIENT = {
  fullName: 'Lương Thị Bảo Ngọc', dob: '1970-08-21', gender: 'female', phone: '0903115540', nationalId: '079170055540', street: '58 Nguyễn Đình Chiểu',
  allergens: ['Penicillin'],
  allergyNote: 'Nổi mẩn đỏ, ngứa toàn thân sau khi uống kháng sinh nhóm Penicillin năm 2019.',
  personalHistory: 'Đái tháo đường típ 2 phát hiện năm 2018, tăng huyết áp từ năm 2020; điều trị ngoại trú đều đặn.',
  conditions: ['E11.9', 'I10'],
  family: [['MOTHER', 'E11.9', 58]],
};
/** Mặt hàng thêm cho bài 7: [tên, mã hoạt chất (lấy theo tên hoạt chất trong danh mục), mg, dạng bào chế, nhóm, giá nhập, giá bán, cách dùng, chia được] */
const NEW_DRUGS = [
  ['Hapacol 650', 'Paracetamol', 650, 'F01', 'N02', 900, 1500, 'Uống khi sốt hoặc đau, cách nhau ít nhất 4–6 giờ', true],
  ['Panadol 500mg', 'Paracetamol', 500, 'F01', 'N02', 1100, 1800, 'Uống khi sốt hoặc đau, cách nhau ít nhất 4–6 giờ', true],
  ['Amoxicillin 500mg', 'Amoxicillin', 500, 'F02', 'N01', 700, 1400, 'Uống cách đều mỗi 8 giờ, đủ liệu trình', false],
];
/** Đơn thuốc lượt khám cũ: [tên thuốc, Sáng, Trưa, Chiều, Tối, số ngày, cách dùng] */
const PREVIOUS_RX = [
  ['Metformin 850mg', 1, 0, 0, 1, 30, 'Uống trong bữa ăn sáng và tối'],
  ['Gliclazid 60mg', 1, 0, 0, 0, 30, 'Uống trong bữa ăn sáng'],
  ['Amlodipin 5mg', 1, 0, 0, 0, 30, 'Uống sau ăn sáng'],
  ['Atorvastatin 20mg', 0, 0, 0, 1, 30, 'Uống buổi tối'],
];
const TEMPLATES = [
  // Tên ≤ 32 ký tự để hộp "Đơn thuốc mẫu" hiện đủ, không bị cắt "…". `oldNames`: tên các lần chạy trước — có thì đổi tên tại chỗ, không tạo bản mới.
  { name: 'Đái tháo đường típ 2 (30 ngày)', oldNames: ['Đái tháo đường típ 2 — Metformin + Gliclazid (30 ngày)'], items: [['Metformin 850mg', 1, 0, 0, 1, 30, 'Uống trong bữa ăn sáng và tối'], ['Gliclazid 60mg', 1, 0, 0, 0, 30, 'Uống trong bữa ăn sáng']] },
  { name: 'Tăng huyết áp, mỡ máu (30 ngày)', oldNames: ['Tăng huyết áp kèm rối loạn lipid máu (30 ngày)'], items: [['Amlodipin 5mg', 1, 0, 0, 0, 30, 'Uống sau ăn sáng'], ['Atorvastatin 20mg', 0, 0, 0, 1, 30, 'Uống buổi tối']] },
  { name: 'Viêm họng cấp người lớn (5 ngày)', oldNames: ['Viêm họng cấp người lớn — điều trị triệu chứng (5 ngày)'], items: [['Paracetamol 500mg', 1, 1, 0, 1, 5, 'Uống khi sốt hoặc đau, cách nhau ít nhất 4–6 giờ'], ['Ambroxol 30mg', 1, 0, 1, 0, 5, 'Uống sau ăn']] },
];
const PREVIOUS_AGO = 28;

// ---------- Nền ----------
const doctor = (await get(ADMIN, '/appointments/doctors')).items.find((d) => d.displayName === DOCTOR_NAME);
if (!doctor) throw new Error(`Không thấy bác sĩ "${DOCTOR_NAME}" — chạy rebuild-demo.mjs trước.`);
const exam = (await get(ADMIN, '/reference-catalog/EXAM_TYPE')).items.find((x) => x.name === EXAM_NAME);
if (!exam) throw new Error(`Thiếu dịch vụ khám "${EXAM_NAME}".`);
const SERVICES = [{ examTypeCode: exam.code, examTypeName: exam.name, priceTypeCode: 'THUONG', unitCode: 'DV00048', examTypePrice: 180000, quantity: 1 }];
const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase().trim();

async function allDrugs() {
  const out = new Map();
  let cursor = '';
  for (;;) {
    const pg = await get(ADMIN, `/drugs?limit=100${cursor ? `&cursor=${cursor}` : ''}`);
    pg.items.forEach((d) => out.set(d.name, d));
    if (pg.items.length < 100) return out;
    cursor = pg.items[pg.items.length - 1].id;
  }
}

/** Mặt hàng bài 7 + nhập kho cho mặt hàng còn dưới 100 đơn vị (lô có hạn dùng). */
async function ensureDrugs() {
  const ingredients = (await get(ADMIN, '/reference-catalog/ACTIVE_INGREDIENT?includeInactive=true')).items;
  let drugs = await allDrugs();
  for (const [name, ingName, mg, form, group, , sell, usage, splittable] of NEW_DRUGS) {
    if (drugs.has(name)) continue;
    const ing = ingredients.find((i) => norm(i.name) === norm(ingName));
    if (!ing) throw new Error(`Danh mục hoạt chất thiếu "${ingName}".`);
    await call(ADMIN, 'POST', '/drugs', {
      name, itemType: 'MEDICINE', isBatchManaged: true, baseUnitCode: 'DV00003', defaultSellPrice: sell, drugGroupCode: group, routeCode: 'U01', manufacturerCode: 'HS00001',
      minStockAlert: 100, controlType: 'NORMAL', isPrescriptionOnly: true, isSplittable: splittable, registrationNumber: `VD-${31000 + name.length * 97}-24`, dosageForm: form,
      countryOfOrigin: 'QG00001', usageInstruction: usage, ingredients: [{ activeIngredientCode: ing.code, strengthValue: Math.round(mg * 1000), strengthUnitCode: 'MG' }],
    });
    log(`Thêm mặt hàng "${name}" (hoạt chất ${ing.name}).`);
  }
  drugs = await allDrugs();
  const mine = NEW_DRUGS.map(([name, , , , , cost]) => ({ drug: drugs.get(name), cost }));
  const onHand = (await get(ADMIN, `/inventory/balances/on-hand-summary?drugIds=${mine.map((m) => m.drug.id).join(',')}`)).onHandByDrugId ?? {};
  const lines = mine.filter((m) => (onHand[m.drug.id] ?? 0) < 100).map((m, i) => ({
    drugId: m.drug.id, unitCode: m.drug.baseUnitCode, quantity: 300, unitCost: m.cost, batchNo: `BN7${String(2612 + i)}${'ABC'[i % 3]}`, expiryDate: `2028-0${3 + i}-15`,
  }));
  if (lines.length) {
    const warehouse = (await get(ADMIN, '/warehouses')).items[0];
    const supplier = (await get(ADMIN, '/suppliers?limit=100')).items.find((s) => s.name.includes('Nam Phương')) ?? (await get(ADMIN, '/suppliers?limit=1')).items[0];
    const r = await call(ADMIN, 'POST', '/inventory/receipts', {
      warehouseId: warehouse.id, supplierId: supplier.id, receiptType: 'PURCHASE', occurredAt: new Date(Date.now() - 5 * 86_400_000).toISOString(),
      note: 'Nhập hàng theo đơn đặt', supplierInvoiceNo: 'NP-0127', lines,
    });
    await call(ADMIN, 'POST', `/inventory/receipts/${r.id}/approve`, { version: r.version }, [200, 201]);
    log(`Nhập kho ${lines.length} mặt hàng (300 viên mỗi mặt hàng).`);
  }
  return drugs;
}

async function ensurePatient() {
  const p = PATIENT;
  let patient = (await get(ADMIN, `/patients?limit=20&q=${p.phone}`)).items.find((x) => x.phone === p.phone);
  if (!patient) {
    const sample = (await get(ADMIN, '/patients?limit=20')).items.find((x) => x.address)?.address ?? { ward: '', province: '' };
    patient = await call(ADMIN, 'POST', '/patients', {
      fullName: p.fullName, dob: p.dob, gender: p.gender, phone: p.phone, nationalId: p.nationalId, nationalIdIssuedAt: '2022-05-10',
      nationalIdIssuedPlace: 'Cục Cảnh sát quản lý hành chính về trật tự xã hội', ethnicity: '1', nationality: 'VNM', occupation: 'NV_VP',
      address: { ward: sample.ward, province: sample.province, street: p.street },
    });
    log(`Tạo bệnh nhân ${p.fullName} (${patient.patientCode}).`);
  }
  const full = await get(ADMIN, `/patients/${patient.id}`);
  const catalog = (await get(ADMIN, '/allergens?limit=200')).items ?? [];
  const allergenIds = p.allergens.map((n) => catalog.find((a) => norm(a.name) === norm(n))?.id).filter(Boolean);
  if (allergenIds.length !== p.allergens.length) throw new Error(`Danh mục dị nguyên thiếu: ${p.allergens.join(', ')}`);
  const hasAll = allergenIds.every((id) => (full.allergens ?? full.allergenIds ?? []).some((a) => (a.id ?? a) === id));
  if (!hasAll || full.allergyNote !== p.allergyNote) {
    await call(ADMIN, 'PATCH', `/patients/${patient.id}`, {
      version: full.version, allergenIds, allergyNote: p.allergyNote, personalHistory: p.personalHistory, conditionCodes: p.conditions,
      familyHistoryRows: p.family.map(([relation, icd10Code, ageOfOnsetYears]) => ({ relation, icd10Code, ageOfOnsetYears })),
    });
    log(`  Ghi dị ứng ${p.allergens.join(', ')}, bệnh nền ${p.conditions.join(', ')}.`);
  }
  return { ...patient, patientCode: patient.patientCode ?? full.patientCode };
}

const drugItems = (rows, drugs) => rows.map(([name, doseMorning, doseNoon, doseAfternoon, doseEvening, durationDays, instruction]) => {
  const d = drugs.get(name);
  if (!d) throw new Error(`Không có thuốc "${name}" — chạy seed-demo-pharmacy.mjs trước.`);
  return { drugId: d.id, doseMorning, doseNoon, doseAfternoon, doseEvening, durationDays, instruction };
});

async function register(patientId, checkedInAt, reason, vitals, receptionTypeCode) {
  const reg = await call(ADMIN, 'POST', '/reception/direct', {
    isPriority: false, allowsDeferredPayment: false, patientSourceCode: 'TU_DEN', examFormCode: 'THUONG', receptionTypeCode,
    patientId, checkedInAt, chiefComplaint: reason, doctorId: doctor.id, services: SERVICES, ...vitals,
  });
  const encId = reg.encounterId ?? reg.id ?? reg.encounter?.id;
  const inv = await get(CASHIER, `/billing/invoices/${encId}`);
  await call(CASHIER, 'POST', `/billing/invoices/${encId}/pay`, { method: 'CASH', version: (inv.invoice ?? inv).version });
  const c = await get(DOCTOR, `/encounters/${encId}/consultation`);
  await call(DOCTOR, 'POST', `/encounters/${encId}/start`, { version: (c.encounter ?? c).version });
  return encId;
}

/** Lượt khám cũ: chẩn đoán + ghi chú + đơn ĐÃ KÝ + hoàn tất. Đã có lượt khám ngày đó thì bỏ qua (không đụng bản đã ký). */
async function ensurePreviousVisit(patient, drugs) {
  const date = dayAgo(PREVIOUS_AGO);
  const history = (await get(ADMIN, `/encounters/by-patient/${patient.id}/history?limit=50`)).items ?? [];
  if (history.some((h) => String(h.checkedInAt ?? h.visitDate ?? '').slice(0, 10) === date)) { log(`Lượt khám cũ ${date}: đã có, bỏ qua.`); return; }
  const encId = await register(patient.id, new Date(`${date}T09:20:00+07:00`).toISOString(), 'Tái khám đái tháo đường và tăng huyết áp định kỳ',
    { pulse: 78, temperatureC: 36.6, bpSystolic: 138, bpDiastolic: 84, respiratoryRate: 18, spo2: 98, weightGram: 64500, heightMm: 1560 }, 'TAI_KHAM');
  await call(DOCTOR, 'PUT', `/encounters/${encId}/diagnoses`, { diagnoses: [{ icd10Code: 'E11.9', type: 'PRIMARY' }, { icd10Code: 'I10', type: 'SECONDARY' }] });
  await call(DOCTOR, 'PUT', `/encounters/${encId}/clinical-note`, {
    reasonForVisit: { content: 'Tái khám đái tháo đường và tăng huyết áp định kỳ.' },
    illnessProgress: { content: 'Uống thuốc đều, đường huyết đói tại nhà 7,0–8,0 mmol/L. Không khát nhiều, không tê bì chân. Không đau ngực, không khó thở.' },
    preliminaryDiagnosis: { content: 'Đái tháo đường típ 2; Tăng huyết áp' },
    generalExam: { content: 'Tỉnh, tiếp xúc tốt. Da niêm mạc hồng, không phù.' },
    regionalExam: { content: 'Tim đều, phổi trong. Bàn chân không loét, cảm giác bình thường.' },
    plan: { content: 'Tiếp tục phác đồ hiện tại 30 ngày, tái khám kèm xét nghiệm HbA1c.' },
    conclusion: { content: 'Đái tháo đường típ 2; Tăng huyết áp — ổn định' },
    doctorAdvice: { content: 'Ăn giảm tinh bột và đồ ngọt, đi bộ 30 phút mỗi ngày, đo huyết áp tại nhà.' },
  });
  const saved = await call(DOCTOR, 'PUT', `/encounters/${encId}/prescription-items`, { items: drugItems(PREVIOUS_RX, drugs), doctorAdvice: 'Uống thuốc đúng giờ, không tự ý ngưng thuốc; tái khám sau 30 ngày.' });
  const c2 = await get(DOCTOR, `/encounters/${encId}/consultation`);
  await call(DOCTOR, 'POST', `/encounters/${encId}/prescription/sign`, { version: (saved.prescription ?? saved).version ?? (c2.prescription ?? {}).version });
  const c3 = await get(DOCTOR, `/encounters/${encId}/consultation`);
  await call(DOCTOR, 'POST', `/encounters/${encId}/complete`, { version: (c3.encounter ?? c3).version });
  log(`Lượt khám cũ ${date}: đã ký đơn ${PREVIOUS_RX.length} thuốc và hoàn tất.`);
}

/** Lượt khám hôm nay: đang khám với bs.quocviet, đã có lý do khám + chẩn đoán; đơn thuốc để trống. */
async function ensureTodayVisit(patient) {
  let cursor = '';
  for (;;) {
    const page = await get(ADMIN, `/reception/list?date=${TODAY}&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    const hit = page.items.find((e) => e.patientId === patient.id && e.status !== 'CANCELLED');
    if (hit) { log(`Lượt khám hôm nay: đã có (${hit.status}), giữ nguyên.`); return hit.encounterId; }
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  const at = new Date(Math.min(Date.now() - 35 * 60_000, new Date(`${TODAY}T10:40:00+07:00`).getTime()));
  const encId = await register(patient.id, at.toISOString(), 'Tái khám đái tháo đường; ho, đau rát họng, sốt nhẹ ba ngày',
    { pulse: 84, temperatureC: 37.8, bpSystolic: 132, bpDiastolic: 82, respiratoryRate: 19, spo2: 97, weightGram: 64000, heightMm: 1560 }, 'TAI_KHAM');
  await call(DOCTOR, 'PUT', `/encounters/${encId}/diagnoses`, { diagnoses: [{ icd10Code: 'J02.9', type: 'PRIMARY' }, { icd10Code: 'E11.9', type: 'SECONDARY' }, { icd10Code: 'I10', type: 'SECONDARY' }] });
  await call(DOCTOR, 'PUT', `/encounters/${encId}/clinical-note`, {
    reasonForVisit: { content: 'Tái khám đái tháo đường; ho, đau rát họng, sốt nhẹ ba ngày.' },
    illnessProgress: { content: 'Ba ngày nay đau rát họng, ho khan, sốt nhẹ về chiều. Đường huyết đói tại nhà 7,2 mmol/L, vẫn uống thuốc đều theo đơn tháng trước.' },
    preliminaryDiagnosis: { content: 'Viêm họng cấp; Đái tháo đường típ 2; Tăng huyết áp' },
    generalExam: { content: 'Tỉnh, tiếp xúc tốt. Sốt nhẹ 37,8 độ.' },
    regionalExam: { content: 'Họng đỏ, amidan không sưng mủ. Phổi trong, không ran.' },
    plan: { content: '' },
  });
  log(`Lượt khám hôm nay: đã tiếp nhận + bắt đầu khám (${at.toISOString()}).`);
  return encId;
}

async function ensureTemplates(drugs) {
  const existing = (await get(DOCTOR, '/prescription-templates?includeInactive=true')).items ?? [];
  for (const t of TEMPLATES) {
    if (existing.some((x) => x.name === t.name)) continue;
    const old = existing.find((x) => t.oldNames?.includes(x.name));
    if (old) {
      await call(DOCTOR, 'PATCH', `/prescription-templates/${old.id}`, { name: t.name, version: old.version });
      log(`Đổi tên đơn mẫu "${old.name}" → "${t.name}".`);
      continue;
    }
    await call(DOCTOR, 'POST', '/prescription-templates', { name: t.name, items: drugItems(t.items, drugs) });
    log(`Thêm đơn mẫu "${t.name}".`);
  }
}

// ---------- Chạy ----------
log(`Dựng dữ liệu chụp bài 7 (kê đơn) — hôm nay ${TODAY}, ${DOCTOR}`);
const drugs = await ensureDrugs();
const patient = await ensurePatient();
await ensurePreviousVisit(patient, drugs);
const encId = await ensureTodayVisit(patient);
await ensureTemplates(drugs);

// ---------- Kiểm lại + báo cáo ----------
const prev = await get(DOCTOR, `/encounters/${encId}/prescription/previous`).catch((e) => ({ error: e.message }));
const onHand = (await get(ADMIN, `/inventory/balances/on-hand-summary?drugIds=${NEW_DRUGS.map(([n]) => drugs.get(n).id).join(',')}`)).onHandByDrugId ?? {};
const templates = ((await get(DOCTOR, '/prescription-templates')).items ?? []).map((t) => t.name);
log(`\nMã bệnh nhân: ${patient.patientCode} — ${PATIENT.fullName} (${PATIENT.phone})`);
log(`Dị nguyên đã ghi: ${PATIENT.allergens.join(', ')} → kê "Amoxicillin 500mg" bật cảnh báo dị ứng (nhóm dị ứng chéo Penicillin).`);
log(`Hai thuốc trùng hoạt chất Paracetamol: "Hapacol 650" (tồn ${onHand[drugs.get('Hapacol 650').id] ?? 0}), "Panadol 500mg" (tồn ${onHand[drugs.get('Panadol 500mg').id] ?? 0}); "Amoxicillin 500mg" tồn ${onHand[drugs.get('Amoxicillin 500mg').id] ?? 0}.`);
log(`Đơn lần trước để sao chép: ${prev.error ? `LỖI ${prev.error}` : `${(prev.items ?? prev.prescription?.items ?? []).length} thuốc`}`);
log(`Đơn mẫu: ${templates.join(' | ')}`);
log(`Màn khám: /encounters/${encId} (đăng nhập ${DOCTOR}) → tab "Kê đơn thuốc".`);
