/* global require, process, console, fetch */
// DỰNG DỮ LIỆU THỬ (tiền tố KIEM) cho các kịch bản cần dữ liệu có sẵn. CHỈ dùng API thật, CHỈ chạy ở công ty thử cố định; từ chối công ty khác.
//   UI_AUDIT_API=http://localhost:3101 node scripts/ui-audit/audit-seed.cjs base|partner|history   → in JSON các id cần truyền cho kịch bản
// base: dịch vụ khám, ca làm việc, mẫu lời dặn (đã có thì giữ nguyên) — cho price-list-import-check, app-table-check phần admin.
// partner: bật "Dùng đối tác xét nghiệm", hai đối tác, hai dịch vụ gửi đối tác, 5 mẫu đã lấy — cho lab-partner-{send,result,awaiting}-check (mỗi kịch bản một lần dựng riêng).
// history: một bệnh nhân 4 lần đo sinh hiệu, 2 lần xét nghiệm đã duyệt, 1 kết quả siêu âm — cho patient-progress-check, patient-vitals-chart-check, app-table-check phần patients.
const { randomUUID } = require('crypto');

const API = `${process.env.UI_AUDIT_API || 'http://localhost:3001'}/api/v1`;
const TENANT = '01a269a1-afaa-725a-af13-567938a5b813';
const RUN = String(Date.now()).slice(-6);
const SINCE = '2020-01-01';
let token = '';
let doctorToken = '';

async function call(method, path, body, auth = token) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${auth}` } : {}), ...(method === 'GET' ? {} : { 'idempotency-key': randomUUID() }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  return json?.data ?? json;
}
const get = (path) => call('GET', path);
const post = (path, body = {}) => call('POST', path, body);
/** Việc chỉ bác sĩ được làm (quản trị viên không có quyền khám). */
const asDoctor = (method, path, body) => call(method, path, body, doctorToken);
const list = async (path) => (await get(path)).items;
/** Mục đang dùng có đúng tên thì dùng lại, chưa có mới tạo. */
const ensure = async (path, name, body) => (await list(path)).find((x) => x.name === name && x.isActive !== false) ?? (await post(path.split('?')[0], { name, ...body }));
const price = (amount) => [{ priceTypeCode: 'THUONG', unitCode: 'LUOT', amount, effectiveFrom: SINCE }];

async function examType() {
  const found = (await list('/reference-catalog/EXAM_TYPE')).find((x) => x.name === 'KIEM Khám tổng quát');
  return found ?? post('/reference-catalog', { category: 'EXAM_TYPE', name: 'KIEM Khám tổng quát', examTypePrices: price(150000) });
}

async function base() {
  const exam = await examType();
  const shifts = [['KIEM Ca sáng', '07:30', '11:30'], ['KIEM Ca chiều', '13:30', '17:00'], ['KIEM Ca tối cuối tuần và ngày lễ', '17:30', '20:30']];
  for (const [i, [name, startTime, endTime]] of shifts.entries()) await ensure('/work-shifts', name, { startTime, endTime, color: ['blue', 'amber', 'purple'][i], sortOrder: i + 1 });
  await ensure('/advice-templates', 'KIEM Dặn dò tăng huyết áp', { content: 'Ăn nhạt, dưới 5 g muối mỗi ngày. Đo huyết áp mỗi sáng và ghi vào sổ. Uống thuốc đúng giờ, không tự ngưng thuốc khi thấy khoẻ. Tái khám sau 4 tuần hoặc khi đau đầu, chóng mặt, tức ngực.' });
  await ensure('/advice-templates', 'KIEM Dặn dò sau tiêm', { content: 'Theo dõi 30 phút tại phòng khám và 24 giờ tại nhà.' });
  return { examTypeCode: exam.code };
}

/** Một lượt khám do bác sĩ thử khám, đã thu tiền khám; trả về id lượt khám. */
async function encounter(exam, doctor, patientId, vitals = {}) {
  const visit = await post('/reception/direct', {
    patientId, doctorId: doctor.id, receptionTypeCode: 'KHAM_MOI', examFormCode: 'KHAM_MOI', allowsDeferredPayment: false, checkedInAt: new Date().toISOString(),
    services: [{ examTypeCode: exam.code, examTypeName: exam.name, priceTypeCode: 'THUONG', unitCode: 'LUOT', examTypePrice: 150000, quantity: 1 }], ...vitals,
  });
  const id = visit.encounterId ?? visit.id;
  await pay(id);
  const c = await get(`/encounters/${id}/consultation`);
  await asDoctor('POST', `/encounters/${id}/start`, { version: (c.encounter ?? c).version });
  return id;
}
async function pay(encounterId, invoiceId) {
  const inv = await get(`/billing/invoices/${encounterId}${invoiceId ? `?invoiceId=${invoiceId}` : ''}`);
  await post(`/billing/invoices/${encounterId}/pay`, { ...(invoiceId ? { invoiceId } : {}), method: 'CASH', version: (inv.invoice ?? inv).version });
}
async function order(encounterId, serviceIds) {
  const { order: placed } = await asDoctor('PUT', `/encounters/${encounterId}/clinical-orders`, { items: serviceIds.map((technicalServiceId) => ({ performance: 'IN_HOUSE', technicalServiceId, quantity: 1 })), packages: [] });
  for (const inv of placed.invoices.filter((x) => x.invoiceType === 'PARACLINICAL')) await pay(encounterId, inv.invoiceId);
  return placed;
}
async function collect(orderId) {
  const { state } = await post(`/paraclinical/lab/orders/${orderId}/specimen-collection/open`);
  await post('/paraclinical/lab/specimen-tubes/collect', { tubes: state.tubes.map((t) => ({ tubeId: t.id, via: 'MANUAL' })) });
}
const patient = (fullName, dob, gender) => post('/patients', { fullName, dob, gender, nationalId: `079${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`, phone: `09${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}` });

async function partner(doctor) {
  const exam = await examType();
  const settings = await get('/clinic-settings');
  if (!settings.labPartnerEnabled) await call('PATCH', '/clinic-settings', { labPartnerEnabled: true, version: settings.version });
  const [binhMinh, namViet] = [
    await ensure('/suppliers', 'KIEM Xét nghiệm Bình Minh', { isLabPartner: true }),
    await ensure('/suppliers', 'KIEM Xét nghiệm Nam Việt', { isLabPartner: true }),
  ];
  const service = (name, amount, partnerPrices) =>
    ensure('/technical-services', name, { serviceKind: 'LAB', specimenTypeCode: 'MB00002', isPerformedInHouse: true, sentToPartner: true, turnaroundMinutes: 1440, prices: price(amount), partnerPrices });
  const hba1c = await service('KIEM HbA1c gửi đối tác', 220000, [{ supplierId: binhMinh.id, amount: 150000, isDefault: true }, { supplierId: namViet.id, amount: 135000 }]);
  const tsh = await service('KIEM TSH gửi đối tác', 160000, [{ supplierId: binhMinh.id, amount: 90000, isDefault: true }]);
  const out = {};
  for (const [key, name, gender, services] of [['ngoc', 'Trương Bích Ngọc', 'female', [hba1c]], ['khoi', 'Cao Minh Khôi', 'male', [tsh]], ['tin', 'Ngô Văn Tín', 'male', [hba1c, tsh]], ['lan', 'Phạm Thị Lan', 'female', [tsh]]]) {
    const p = await patient(`KIEM-GM ${name} ${RUN}`, '1985-03-12', gender);
    const id = await encounter(exam, doctor, p.id);
    await collect((await order(id, services.map((x) => x.id))).id);
    out[key] = id;
  }
  return { partnerId: binhMinh.id, encounters: out };
}

async function history(doctor) {
  const exam = await examType();
  const indicators = [];
  for (const [name, unit, lowValue, highValue] of [['KIEM Glucose', 'mmol/L', 3.9, 6.4], ['KIEM Creatinin', 'µmol/L', 62, 106]]) {
    indicators.push(await ensure('/lab-indicators', name, { unit, valueType: 'NUMBER', references: [{ sex: 'ANY', ageFromYears: 0, lowValue, highValue }] }));
  }
  const lab = await ensure('/technical-services', 'KIEM Sinh hoá máu tại chỗ', { serviceKind: 'LAB', specimenTypeCode: 'MB00002', isPerformedInHouse: true, prices: price(120000), indicators: indicators.map((x) => ({ indicatorId: x.id })) });
  const imaging = await ensure('/technical-services', 'KIEM Siêu âm ổ bụng tổng quát', { serviceKind: 'IMAGING', isPerformedInHouse: true, prices: price(200000) });
  const person = await patient(`KIEM Nguyễn Văn Hùng ${RUN}`, '1968-01-15', 'male');
  let last = '';
  for (let i = 0; i < 4; i += 1) {
    last = await encounter(exam, doctor, person.id, { pulse: 84 - i * 2, temperatureC: 36.6, respiratoryRate: 18, spo2: 98, bpSystolic: 158 - i * 8, bpDiastolic: 96 - i * 4, weightGram: 76000 - i * 700, heightMm: 1680 });
    if (i > 0) {
      const placed = await order(last, i === 3 ? [lab.id, imaging.id] : [lab.id]);
      await collect(placed.id);
      for (const [group, item] of placed.items.map((x) => [x.technicalServiceId === imaging.id ? 'imaging' : 'lab', x])) {
        if (group === 'imaging') await post('/paraclinical/imaging/start', { itemIds: [item.id] });
        const res = await get(`/paraclinical/${group}/items/${item.id}/result`);
        const form = res.form ?? res;
        const sections = form.sections.map((s) => ({
          itemId: s.itemId,
          ...(group === 'lab' ? { values: s.indicators.map((x, k) => ({ indicatorId: x.indicatorId, valueText: k ? String(98 - i * 4) : (9.2 - i).toFixed(1) })) } : { values: [], descriptionText: 'Gan không to, bờ đều, nhu mô đồng nhất. Túi mật thành mỏng, không sỏi. Hai thận không ứ nước.', conclusionText: 'Chưa ghi nhận bất thường trên siêu âm ổ bụng.' }),
        }));
        const body = { sections, approverId: form.approvers?.find((a) => a.id === doctor.id)?.id ?? form.approvers?.[0]?.id, submit: true };
        await call('PUT', `/paraclinical/${group}/items/${item.id}/result`, body);
        await asDoctor('POST', `/paraclinical/${group}/items/${item.id}/result/approve`, body);
      }
    }
    if (i < 3) {
      await asDoctor('PUT', `/encounters/${last}/diagnoses`, { diagnoses: [{ icd10Code: 'I10', type: 'PRIMARY' }] });
      const c = await asDoctor('GET', `/encounters/${last}/consultation`);
      await asDoctor('POST', `/encounters/${last}/complete`, { version: (c.encounter ?? c).version });
    }
  }
  return { patientId: person.id, encounterId: last };
}

(async () => {
  const part = process.argv[2];
  const parts = { base, partner, history };
  if (!parts[part]) throw new Error('Chọn base, partner hoặc history');
  token = (await post('/auth/login', { tenantId: TENANT, username: 'dev.admin', password: 'Dev@12345' })).accessToken;
  doctorToken = (await post('/auth/login', { tenantId: TENANT, username: 'rl.doctor', password: '12345678' })).accessToken;
  const doctor = await asDoctor('GET', '/auth/me');
  // Bác sĩ thử còn ca ngày trước chưa đóng thì không nhận khám được.
  await asDoctor('POST', `/doctor-availability/${doctor.id}/close-pending`, {});
  console.log(JSON.stringify({ run: RUN, ...(await parts[part](doctor)) }));
})().catch((e) => {
  console.error('LỖI', e.message);
  process.exit(1);
});
