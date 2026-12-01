#!/usr/bin/env node
/**
 * Dựng DANH MỤC CẬN LÂM SÀNG của phòng khám nội khoa mẫu "Phòng khám Đa khoa Hòa Hưng": loại mẫu bệnh phẩm, chỉ số xét nghiệm (kèm khoảng tham chiếu người lớn theo giới tính),
 * dịch vụ kỹ thuật (xét nghiệm / siêu âm, X-quang / điện tim, hô hấp ký) và đơn giá. Chỉ gọi API HTTP, chạy lại được (cái đã có thì bỏ qua). Chạy sau `seed-demo-base.mjs`,
 * trước `seed-demo-labs.mjs` (cần các dịch vụ Glucose, HbA1c, bộ mỡ máu). Xem README.md.
 *
 * Dùng:   node scripts/demo-data/seed-demo-paraclinical.mjs
 * Biến môi trường: DEMO_API, DEMO_TENANT_ID (bắt buộc), DEMO_ADMIN_USER (hoangnam), DEMO_PASSWORD (HoaHung@2026).
 */
import { randomUUID } from 'node:crypto';

const API = process.env.DEMO_API ?? 'http://localhost:3001/api/v1';
const TENANT = process.env.DEMO_TENANT_ID;
const ADMIN = process.env.DEMO_ADMIN_USER ?? 'hoangnam';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'HoaHung@2026';
if (!TENANT) throw new Error('Thiếu DEMO_TENANT_ID.');

let token = null;
async function call(method, path, body, ok = [200, 201]) {
  if (!token) {
    const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: ADMIN, password: PASSWORD }) });
    const j = await r.json();
    if (!j.data?.accessToken) throw new Error(`Đăng nhập ${ADMIN} thất bại (${r.status}).`);
    token = j.data.accessToken;
  }
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  if (method !== 'GET') headers['Idempotency-Key'] = randomUUID();
  const res = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  if (!ok.includes(res.status)) throw new Error(`${method} ${path} → ${res.status} ${typeof json === 'string' ? json.slice(0, 200) : JSON.stringify(json).slice(0, 400)}`);
  return json?.data !== undefined ? json.data : json;
}
const get = (p) => call('GET', p);
const log = (...a) => console.log(...a);

// ---------- 1. Loại mẫu bệnh phẩm ----------
const specimenHave = (await get('/reference-catalog/SPECIMEN_TYPE')).items;
const specimen = {};
for (const [name, capColor] of [['Máu toàn phần (EDTA)', 'PURPLE'], ['Huyết thanh', 'RED'], ['Máu đông (Natri citrat)', 'BLUE'], ['Nước tiểu', 'URINE']]) {
  specimen[name] = specimenHave.find((x) => x.name === name) ?? (log('Đã thêm loại mẫu', name), await call('POST', '/reference-catalog', { category: 'SPECIMEN_TYPE', name, sortOrder: 0, capColor }));
}
const categories = Object.fromEntries((await get('/reference-catalog/TECH_SERVICE_CATEGORY')).items.map((c) => [c.name, c]));
const cat = (name) => categories[name]?.code;

// ---------- 2. Chỉ số xét nghiệm (người lớn) ----------
const R = (sex, lowValue, highValue, extra = {}) => ({ sex, ageFromYears: 18, lowValue, highValue, ...extra });
const INDICATORS = {
  'Glucose': { abbreviation: 'GLU', unit: 'mmol/L', decimals: 1, refs: [R('ANY', 3.9, 6.4)] },
  'HbA1c': { abbreviation: 'HbA1c', unit: '%', decimals: 1, refs: [R('ANY', 4.0, 6.0)] },
  'Cholesterol toàn phần': { abbreviation: 'CHOL', unit: 'mmol/L', decimals: 2, refs: [R('ANY', undefined, 5.2, { highInclusive: false, displayText: '< 5.2' })] },
  'Triglycerid': { abbreviation: 'TG', unit: 'mmol/L', decimals: 2, refs: [R('ANY', undefined, 1.7, { highInclusive: false, displayText: '< 1.7' })] },
  'HDL-Cholesterol': { abbreviation: 'HDL-C', unit: 'mmol/L', decimals: 2, refs: [R('ANY', 1.0, undefined, { displayText: '≥ 1.0' })] },
  'LDL-Cholesterol': { abbreviation: 'LDL-C', unit: 'mmol/L', decimals: 2, refs: [R('ANY', undefined, 3.4, { highInclusive: false, displayText: '< 3.4' })] },
  'WBC - Bạch cầu': { abbreviation: 'WBC', unit: 'G/L', decimals: 2, refs: [R('ANY', 4.0, 10.0)] },
  'RBC - Hồng cầu': { abbreviation: 'RBC', unit: 'T/L', decimals: 2, refs: [R('MALE', 4.2, 5.9), R('FEMALE', 3.8, 5.2)] },
  'HGB - Huyết sắc tố': { abbreviation: 'HGB', unit: 'g/L', decimals: 0, refs: [R('MALE', 130, 170), R('FEMALE', 120, 150)] },
  'HCT - Hematocrit': { abbreviation: 'HCT', unit: '%', decimals: 1, refs: [R('MALE', 40, 52), R('FEMALE', 36, 46)] },
  'PLT - Tiểu cầu': { abbreviation: 'PLT', unit: 'G/L', decimals: 0, refs: [R('ANY', 150, 400)] },
  'AST (SGOT)': { abbreviation: 'AST', unit: 'U/L', decimals: 0, refs: [R('ANY', undefined, 40, { displayText: '≤ 40' })] },
  'ALT (SGPT)': { abbreviation: 'ALT', unit: 'U/L', decimals: 0, refs: [R('MALE', undefined, 40, { displayText: '≤ 40' }), R('FEMALE', undefined, 33, { displayText: '≤ 33' })] },
  'Ure': { abbreviation: 'URE', unit: 'mmol/L', decimals: 1, refs: [R('ANY', 2.5, 7.5)] },
  'Creatinin': { abbreviation: 'CRE', unit: 'µmol/L', decimals: 0, refs: [R('MALE', 62, 106), R('FEMALE', 44, 80)] },
  'Acid uric': { abbreviation: 'UA', unit: 'µmol/L', decimals: 0, refs: [R('MALE', 202, 416), R('FEMALE', 143, 339)] },
};
const have = (await get('/lab-indicators?limit=200')).items ?? [];
const indicatorId = {};
let sort = 0;
for (const [name, def] of Object.entries(INDICATORS)) {
  const found = have.find((x) => x.name === name);
  if (found) { indicatorId[name] = found.id; continue; }
  const created = await call('POST', '/lab-indicators', { name, abbreviation: def.abbreviation, unit: def.unit, valueType: 'NUMBER', decimals: def.decimals, sortOrder: ++sort, references: def.refs });
  indicatorId[name] = created.id;
  log('Đã thêm chỉ số', name);
}

// ---------- 3. Dịch vụ kỹ thuật ----------
const UNIT = 'DV00048'; // Lượt
const price = (amount) => [{ priceTypeCode: 'THUONG', unitCode: UNIT, amount, effectiveFrom: '2026-01-01' }];
const SERVICES = [
  // Xét nghiệm (phòng khám tự làm)
  { name: 'Tổng phân tích tế bào máu (Công thức máu)', kind: 'LAB', cat: 'Huyết học', specimen: 'Máu toàn phần (EDTA)', turnaround: 60, amount: 80000, ind: ['WBC - Bạch cầu', 'RBC - Hồng cầu', 'HGB - Huyết sắc tố', 'HCT - Hematocrit', 'PLT - Tiểu cầu'] },
  { name: 'Định lượng Glucose máu', kind: 'LAB', cat: 'Sinh hoá', specimen: 'Huyết thanh', turnaround: 45, amount: 40000, ind: ['Glucose'] },
  { name: 'Định lượng HbA1c', kind: 'LAB', cat: 'Sinh hoá', specimen: 'Máu toàn phần (EDTA)', turnaround: 90, amount: 120000, ind: ['HbA1c'] },
  { name: 'Bộ mỡ máu (Cholesterol, Triglycerid, HDL, LDL)', kind: 'LAB', cat: 'Sinh hoá', specimen: 'Huyết thanh', turnaround: 90, amount: 160000, ind: ['Cholesterol toàn phần', 'Triglycerid', 'HDL-Cholesterol', 'LDL-Cholesterol'] },
  { name: 'Chức năng gan (AST, ALT)', kind: 'LAB', cat: 'Sinh hoá', specimen: 'Huyết thanh', turnaround: 90, amount: 90000, ind: ['AST (SGOT)', 'ALT (SGPT)'] },
  { name: 'Chức năng thận (Ure, Creatinin)', kind: 'LAB', cat: 'Sinh hoá', specimen: 'Huyết thanh', turnaround: 90, amount: 90000, ind: ['Ure', 'Creatinin'] },
  { name: 'Định lượng Acid uric', kind: 'LAB', cat: 'Sinh hoá', specimen: 'Huyết thanh', turnaround: 60, amount: 45000, ind: ['Acid uric'] },
  // Chẩn đoán hình ảnh (kết quả là mô tả + kết luận)
  { name: 'Siêu âm ổ bụng tổng quát', kind: 'IMAGING', cat: 'Siêu âm', turnaround: 20, amount: 150000 },
  { name: 'Siêu âm tim qua thành ngực', kind: 'IMAGING', cat: 'Siêu âm', turnaround: 30, amount: 250000 },
  { name: 'Siêu âm tuyến giáp', kind: 'IMAGING', cat: 'Siêu âm', turnaround: 20, amount: 150000 },
  { name: 'X-quang ngực thẳng', kind: 'IMAGING', cat: 'X-quang', turnaround: 20, amount: 130000 },
  // Thăm dò chức năng
  { name: 'Điện tâm đồ (ECG)', kind: 'FUNCTIONAL', turnaround: 15, amount: 80000 },
  { name: 'Đo chức năng hô hấp (hô hấp ký)', kind: 'FUNCTIONAL', turnaround: 30, amount: 200000 },
];
const haveServices = (await get('/technical-services?limit=100')).items ?? [];
const dept = Object.fromEntries((await get('/departments')).items.map((d) => [d.name, d.id]));
for (const [i, s] of SERVICES.entries()) {
  if (haveServices.some((x) => x.name === s.name)) continue;
  await call('POST', '/technical-services', {
    name: s.name, serviceKind: s.kind, isPerformedInHouse: true, categoryCode: s.cat ? cat(s.cat) : undefined, specimenTypeCode: s.specimen ? specimen[s.specimen].code : undefined,
    departmentId: s.kind === 'LAB' ? dept['Khoa Xét nghiệm'] : s.kind === 'IMAGING' ? dept['Khoa Chẩn đoán hình ảnh'] : dept['Khoa Khám bệnh'],
    turnaroundMinutes: s.turnaround, sortOrder: i + 1, prices: price(s.amount),
    indicators: (s.ind ?? []).map((n) => ({ indicatorId: indicatorId[n] })),
  });
  log('Đã thêm dịch vụ', s.name);
}
log('Xong danh mục cận lâm sàng. Bước kế tiếp: seed-demo-labs.mjs (biểu đồ xét nghiệm của bệnh nhân mẫu).');
