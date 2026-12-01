#!/usr/bin/env node
/**
 * Dựng NỀN của công ty mẫu "Phòng khám Đa khoa Hòa Hưng" — phòng khám NỘI KHOA, chỉ khám bệnh cho NGƯỜI LỚN — từ một công ty trắng (vừa tạo bằng `db:seed:pilot-tenant`, quản trị `hoangnam`):
 * hồ sơ phòng khám, tầng, khoa, phòng, ca làm việc, danh mục nhân sự/tiếp nhận, nhân sự và các công tắc cấu hình. Chỉ gọi API HTTP (không ghi CSDL bằng SQL), chạy lại được (cái đã có thì bỏ qua).
 * Không có dữ liệu "test": tên, địa chỉ, giấy phép đều là thông tin phòng khám mẫu nhất quán. Chạy TRƯỚC `seed-demo-clinic.mjs` (xem README.md).
 *
 * Dùng:   node scripts/demo-data/seed-demo-base.mjs
 * Biến môi trường: DEMO_API, DEMO_TENANT_ID (bắt buộc: id công ty vừa tạo), DEMO_ADMIN_USER (hoangnam), DEMO_PASSWORD (HoaHung@2026; quản trị phải đã đổi mật khẩu lần đầu).
 */
import { randomUUID } from 'node:crypto';

const API = process.env.DEMO_API ?? 'http://localhost:3001/api/v1';
const TENANT = process.env.DEMO_TENANT_ID;
const ADMIN = process.env.DEMO_ADMIN_USER ?? 'hoangnam';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'HoaHung@2026';
if (!TENANT) throw new Error('Thiếu DEMO_TENANT_ID (id công ty vừa tạo bằng db:seed:pilot-tenant).');

let token = null;
async function call(method, path, body, okStatuses = [200, 201]) {
  if (!token) {
    const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tenantId: TENANT, username: ADMIN, password: PASSWORD }) });
    const j = await r.json();
    if (!j.data?.accessToken) throw new Error(`Đăng nhập ${ADMIN} thất bại (${r.status}): ${JSON.stringify(j.error)}. Đã đổi mật khẩu lần đầu chưa?`);
    token = j.data.accessToken;
  }
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
  if (method !== 'GET') headers['Idempotency-Key'] = randomUUID();
  const res = await fetch(`${API}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  if (!okStatuses.includes(res.status)) throw new Error(`${method} ${path} → ${res.status} ${typeof json === 'string' ? json.slice(0, 200) : JSON.stringify(json).slice(0, 400)}`);
  return json?.data !== undefined ? json.data : json;
}
const get = (path) => call('GET', path);
const log = (...a) => console.log(...a);

/** Tìm theo tên trong danh sách, không có thì tạo. */
async function ensureNamed(listPath, name, createPath, body) {
  const found = (await get(listPath)).items.find((x) => x.name === name);
  if (found) return found;
  log('Đã tạo', name);
  return call('POST', createPath, body);
}
async function ensureCatalog(category, items) {
  const have = (await get(`/reference-catalog/${category}`)).items;
  const out = {};
  for (const it of items) {
    const found = have.find((x) => x.name === it.name || (it.code && x.code === it.code));
    out[it.name] = found ?? (log('Đã thêm', category, it.name), await call('POST', '/reference-catalog', { category, sortOrder: 0, ...it }));
  }
  return out;
}

// ---------- 1. Hồ sơ phòng khám ----------
const profile = await get('/clinic-profile');
if (!profile.phone) {
  await call('PATCH', '/clinic-profile', {
    phone: '028 3930 4417',
    address: '86 Nguyễn Đình Chiểu, Phường Võ Thị Sáu, Thành phố Hồ Chí Minh',
    email: 'lienhe@phongkhamhoahung.vn',
    taxCode: '0316482957',
    licenseNo: '0412/SYT-GPHĐ',
    facilityCode: '79231',
    professionalInChargeName: 'BS.CKI Nguyễn Thanh Phong',
    website: 'www.phongkhamhoahung.vn',
    bankAccountName: 'PHONG KHAM DA KHOA HOA HUNG',
    bankAccountNumber: '20418735',
    bankName: 'Ngân hàng TMCP Á Châu (ACB)',
    version: profile.version,
  });
  log('Đã cập nhật hồ sơ phòng khám.');
}

// ---------- 2. Tầng, khoa, phòng ----------
const floorTret = await ensureNamed('/floors', 'Tầng trệt', '/floors', { name: 'Tầng trệt' });
const floor1 = await ensureNamed('/floors', 'Tầng 1', '/floors', { name: 'Tầng 1' });
const dept = {};
for (const [name, queue] of [['Khoa Nội tổng quát', true], ['Khoa Tim mạch', true], ['Khoa Nội tiết', true], ['Khoa Tiêu hóa', true], ['Khoa Hô hấp', true], ['Khoa Khám bệnh', true], ['Khoa Xét nghiệm', false], ['Khoa Chẩn đoán hình ảnh', false]]) {
  dept[name] = await ensureNamed('/departments', name, '/departments', { name, participatesInQueue: queue });
}
const room = {};
for (const [name, floor] of [['Phòng khám Nội 1', floorTret], ['Phòng khám Nội tiết', floorTret], ['Phòng khám Tiêu hóa', floorTret], ['Phòng xét nghiệm', floorTret], ['Phòng khám Tim mạch', floor1], ['Phòng khám Hô hấp', floor1], ['Phòng siêu âm', floor1], ['Phòng X-quang', floor1]]) {
  room[name] = await ensureNamed('/rooms', name, '/rooms', { name, floorId: floor.id });
}

// ---------- 3. Ca làm việc ----------
for (const [i, [name, startTime, endTime, color]] of [['Ca sáng', '07:30', '11:30', 'teal'], ['Ca chiều', '13:30', '17:30', 'amber'], ['Ca tối', '17:30', '22:00', 'blue']].entries()) {
  await ensureNamed('/work-shifts', name, '/work-shifts', { name, startTime, endTime, color, sortOrder: i + 1 });
}

// ---------- 4. Danh mục nhân sự và tiếp nhận ----------
const academic = await ensureCatalog('ACADEMIC_TITLE', [{ name: 'Bác sĩ' }, { name: 'Bác sĩ chuyên khoa I' }, { name: 'Thạc sĩ - Bác sĩ' }, { name: 'Điều dưỡng' }]);
const position = await ensureCatalog('STAFF_POSITION', [{ name: 'Bác sĩ' }, { name: 'Điều dưỡng' }, { name: 'Kỹ thuật viên xét nghiệm' }, { name: 'Lễ tân - Thu ngân' }]);
await ensureCatalog('RECEPTION_TYPE', [{ code: 'KHAM_MOI', name: 'Khám mới' }, { code: 'THEO_HEN', name: 'Khám theo hẹn' }, { code: 'TAI_KHAM', name: 'Tái khám' }]);
await ensureCatalog('EXAM_FORM', [{ code: 'THUONG', name: 'Khám thường' }, { code: 'THEO_YEU_CAU', name: 'Khám theo yêu cầu' }]);

// ---------- 5. Nhân sự ----------
const roles = (await get('/roles')).items;
const roleId = (name) => roles.find((x) => x.name === name)?.id;
const users = (await get('/users?limit=100')).items;
const SIGN_PLACE = 'Sở Y tế Thành phố Hồ Chí Minh';
async function ensureUser(u) {
  if (users.some((x) => x.username === u.username)) return;
  await call('POST', '/users', {
    username: u.username, password: PASSWORD, fullName: u.fullName, displayName: u.displayName, gender: u.gender, dob: u.dob, phone: u.phone, email: `${u.username.replace('.', '')}@phongkhamhoahung.vn`,
    ...(u.license ? { licenseNo: u.license, licenseIssuedAt: '2014-06-12', licenseIssuedPlace: SIGN_PLACE } : {}),
    academicTitleCode: u.academic ? academic[u.academic].code : undefined, positionCode: position[u.position].code,
    employmentStatusCode: 'ACTIVE', employmentTypeCode: 'FULL_TIME', canSignMedicalRecord: Boolean(u.license), mustChangePassword: false,
    departmentId: dept[u.dept].id, defaultRoomId: u.room ? room[u.room].id : undefined, roleIds: [roleId(u.role)],
  });
  log('Đã tạo tài khoản', u.username);
}
const DOCTORS = [
  { username: 'bs.thanhphong', fullName: 'Nguyễn Thanh Phong', displayName: 'BS. Thanh Phong', gender: 'male', dob: '1978-04-12', license: '0034521/HCM-CCHN', phone: '0903 217 458', dept: 'Khoa Nội tổng quát', room: 'Phòng khám Nội 1', academic: 'Bác sĩ chuyên khoa I' },
  { username: 'bs.giabao', fullName: 'Võ Đức Gia Bảo', displayName: 'BS. Gia Bảo', gender: 'male', dob: '1981-03-17', license: '0037645/HCM-CCHN', phone: '0903 517 284', dept: 'Khoa Tim mạch', room: 'Phòng khám Tim mạch', academic: 'Bác sĩ chuyên khoa I' },
  { username: 'bs.quocviet', fullName: 'Phạm Quốc Việt', displayName: 'BS. Quốc Việt', gender: 'male', dob: '1981-01-30', license: '0052296/HCM-CCHN', phone: '0937 589 124', dept: 'Khoa Nội tiết', room: 'Phòng khám Nội tiết', academic: 'Thạc sĩ - Bác sĩ' },
  { username: 'bs.maianh', fullName: 'Trần Thị Mai Anh', displayName: 'BS. Mai Anh', gender: 'female', dob: '1984-09-23', license: '0041873/HCM-CCHN', phone: '0918 442 760', dept: 'Khoa Tiêu hóa', room: 'Phòng khám Tiêu hóa', academic: 'Bác sĩ chuyên khoa I' },
  { username: 'bs.minhchau', fullName: 'Lê Thị Minh Châu', displayName: 'BS. Minh Châu', gender: 'female', dob: '1987-11-02', license: '0048112/HCM-CCHN', phone: '0938 604 152', dept: 'Khoa Hô hấp', room: 'Phòng khám Hô hấp', academic: 'Bác sĩ chuyên khoa I' },
];
for (const d of DOCTORS) await ensureUser({ ...d, position: 'Bác sĩ', role: 'doctor' });
await ensureUser({ username: 'letan.thuha', fullName: 'Đặng Thu Hà', displayName: 'Thu Hà', gender: 'female', dob: '1993-06-18', phone: '0978 305 612', dept: 'Khoa Khám bệnh', position: 'Lễ tân - Thu ngân', role: 'receptionist' });
await ensureUser({ username: 'letan.ngoctram', fullName: 'Võ Ngọc Trâm', displayName: 'Ngọc Trâm', gender: 'female', dob: '1996-11-05', phone: '0392 718 440', dept: 'Khoa Khám bệnh', position: 'Lễ tân - Thu ngân', role: 'receptionist' });
await ensureUser({ username: 'dd.kimngan', fullName: 'Lê Thị Kim Ngân', displayName: 'ĐD. Kim Ngân', gender: 'female', dob: '1990-02-14', phone: '0909 664 281', dept: 'Khoa Khám bệnh', position: 'Điều dưỡng', academic: 'Điều dưỡng', role: 'nurse' });
await ensureUser({ username: 'xn.minhkhang', fullName: 'Bùi Minh Khang', displayName: 'KTV. Minh Khang', gender: 'male', dob: '1991-08-09', phone: '0982 156 903', dept: 'Khoa Xét nghiệm', room: 'Phòng xét nghiệm', position: 'Kỹ thuật viên xét nghiệm', role: 'lab_technician' });

// ---------- 5b. Kho thuốc và vật tư (nơi nhập hàng, xuất thuốc theo đơn) ----------
await ensureNamed('/warehouses', 'Kho thuốc và vật tư', '/warehouses', { name: 'Kho thuốc và vật tư', isDefault: true });

// ---------- 6. Công tắc cấu hình (đã bật ở phòng khám mẫu) ----------
const settings = await get('/clinic-settings');
const wanted = { overdueWaitWarningMinutes: 30, labPartnerEnabled: true, stockRequestEnabled: true, patientDocumentsEnabled: true, followUpEnabled: true, pharmacyStockTrackingEnabled: true, cashierShiftRequiredEnabled: true, requirePreviousShiftClosed: false };
const diff = Object.fromEntries(Object.entries(wanted).filter(([k, v]) => k in settings && settings[k] !== v));
if (Object.keys(diff).length) {
  await call('PATCH', '/clinic-settings', diff);
  log('Đã bật cấu hình:', Object.keys(diff).join(', '));
}
log('Xong nền công ty. Bước kế tiếp: node scripts/demo-data/seed-demo-clinic.mjs');
