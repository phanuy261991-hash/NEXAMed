/* global process, console, fetch */
// DỰNG dữ liệu lớn cho kiểm hiệu năng Danh mục Thuốc & Vật tư (#325): tạo N mặt hàng tiền tố `KIEMBULK` (mặc định 2.100, ~70% thuốc, ~30% vật tư) bằng API, dùng
// mã danh mục đầu tiên của công ty (đơn vị, nhóm thuốc, đường dùng, nhà sản xuất; chưa có nhà sản xuất thì tạo một mục thử). CHỈ chạy ở công ty thử riêng (`db:seed:dev-tenant`), KHÔNG ở công ty mẫu —
// mặt hàng không xoá được (chỉ ẩn). Chạy lại không tạo trùng (mã đã có thì bỏ qua).
// Chạy: UI_AUDIT_TENANT=<id công ty thử> [BULK_COUNT=2100] node scripts/ui-audit/seed-bulk-drugs.cjs
const API = `${process.env.UI_AUDIT_API || 'http://localhost:3001'}/api/v1`;
const TENANT = process.env.UI_AUDIT_TENANT;
const COUNT = Number(process.env.BULK_COUNT || 2100);
const ADMIN = { user: process.env.UI_AUDIT_ADMIN_USER || 'dev.admin', pass: process.env.UI_AUDIT_ADMIN_PASS || 'Dev@12345' };
if (!TENANT) { console.error('Thiếu UI_AUDIT_TENANT'); process.exit(2); }

async function call(p, { method = 'GET', token, json } = {}) {
  const res = await fetch(API + p, {
    method,
    headers: { ...(json ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: json ? JSON.stringify(json) : undefined,
    signal: AbortSignal.timeout(60000),
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, data: body && body.data !== undefined ? body.data : body, body };
}
const pad = (n) => String(n).padStart(5, '0');

(async () => {
  const login = await call('/auth/login', { method: 'POST', json: { tenantId: TENANT, username: ADMIN.user, password: ADMIN.pass } });
  if (login.status !== 200) throw new Error('Đăng nhập lỗi ' + login.status);
  const token = login.data.accessToken;
  const list = (await call('/drugs?includeInactive=true', { token })).data.items;
  const first = async (category) => ((await call('/reference-catalog/' + category, { token })).data.items || []).find((i) => i.isActive !== false);
  const unit = await first('UNIT');
  const group = await first('DRUG_GROUP');
  const route = await first('DRUG_ROUTE');
  let maker = await first('MANUFACTURER');
  if (!maker) {
    const r = await call('/reference-catalog', { method: 'POST', token, json: { category: 'MANUFACTURER', name: 'KIEM nha san xuat thu' } });
    if (r.status !== 200 && r.status !== 201) throw new Error('Không tạo được nhà sản xuất thử: ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 200));
    maker = r.data;
  }
  const ensure = async (category, name) => {
    const found = await first(category);
    if (found) return found;
    const r = await call('/reference-catalog', { method: 'POST', token, json: { category, name } });
    if (r.status !== 200 && r.status !== 201) throw new Error(`Không tạo được mục ${category} thử: ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
    return r.data;
  };
  const ingredient = await ensure('ACTIVE_INGREDIENT', 'KIEM hoat chat thu');
  const supplyGroup = await ensure('SUPPLY_GROUP', 'KIEM nhom vat tu thu');
  if (!unit || !group || !route || !maker || !ingredient || !supplyGroup) throw new Error('Thiếu danh mục đơn vị/nhóm thuốc/đường dùng/nhà sản xuất/hoạt chất/phân nhóm vật tư');
  const med = { baseUnitCode: unit.code, manufacturerCode: maker.code, drugGroupCode: group.code, routeCode: route.code, dosageForm: 'Vien nen', countryOfOrigin: 'Viet Nam', ingredients: [{ activeIngredientCode: ingredient.code, strengthValue: 500, strengthUnitCode: unit.code }] };
  const sup = { baseUnitCode: unit.code, manufacturerCode: maker.code, drugGroupCode: supplyGroup.code };
  const existing = new Set(list.map((d) => d.code));
  console.log('Hiện có ' + list.length + ' mặt hàng; sẽ tạo thêm tới ' + COUNT + ' mặt hàng KIEMBULK');
  let created = 0, skipped = 0, failed = 0;
  let next = 1;
  async function worker() {
    for (;;) {
      const i = next++;
      if (i > COUNT) return;
      const code = `KIEMBULK${pad(i)}`;
      if (existing.has(code)) { skipped++; continue; }
      const isMed = i % 10 < 7;
      const base = isMed ? { itemType: 'MEDICINE', ...med } : { itemType: 'SUPPLY', ...sup };
      const r = await call('/drugs', { method: 'POST', token, json: { ...base, registrationNumber: `KIEM-SDK-${pad(i)}`, code, name: `${isMed ? 'Thuốc' : 'Vật tư'} kiểm tải ${pad(i)}`, defaultSellPrice: 1000 + (i % 90) * 500 } });
      if (r.status === 200 || r.status === 201) created++;
      else { failed++; if (failed <= 3) console.log('Lỗi tạo', code, r.status, JSON.stringify(r.body).slice(0, 200)); }
      if ((created + failed) % 250 === 0) console.log(`... đã tạo ${created}, lỗi ${failed}`);
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(`Xong: tạo ${created}, bỏ qua ${skipped}, lỗi ${failed}`);
})().catch((e) => { console.error(e.message); process.exit(1); });
