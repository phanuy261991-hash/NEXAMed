// Dựng 4 gói tiêm "Chờ thanh toán" + hoá đơn "Gói tiêm" ở CÔNG TY THỬ để kiểm ca thật (#341 lát 3b mục 2a/2b).
// Bệnh nhân tạo qua HTTP API (tiền tố KIEM). Gói + hoá đơn tạo bằng ĐÚNG code hệ thống (BusinessCodeService mã GT-…, InvoiceRepository.createVaccinePackInvoice)
// trong UnitOfWorkService.runInTenantScope → role nexamed_app + RLS (không dùng superuser). TẠM: màn bán gói (lát 3b mục 5) chưa có nên phải dựng thế này — có màn thì đổi sang bán qua giao diện.
// Cần API dev chạy ở cổng 3001 và đã `pnpm --filter api build` (đọc dist). Chạy từ apps/api (để ConfigModule đọc .env), CHỈ ở công ty thử:
//   node ../../scripts/ui-audit/vaccine-pack-seed.cjs <tenantId> > <tệp ra>
const path = require('path');
const { createRequire } = require('module');
const API_ROOT = path.resolve(__dirname, '../../apps/api');
const req = createRequire(path.join(API_ROOT, 'package.json'));
req('reflect-metadata');
const { NestFactory } = req('@nestjs/core');

const TENANT = process.argv[2];
const API = `${process.env.SEED_API || 'http://localhost:3001'}/api/v1`;
// Mặc định 4 gói A–D cho vaccine-pack-money-check.cjs; SEED_PACKS="E:300000,F:200000" dựng gói khác cho ca kiểm riêng.
const PACKS = process.env.SEED_PACKS
  ? process.env.SEED_PACKS.split(',').map((s) => ({ key: s.split(':')[0], amount: Number(s.split(':')[1]) }))
  : [
      { key: 'A', amount: 1_150_000 },
      { key: 'B', amount: 870_000 },
      { key: 'C', amount: 640_000 },
      { key: 'D', amount: 525_000 },
    ];

async function call(method, url, token, body) {
  const res = await fetch(API + url, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${url} → ${res.status} ${JSON.stringify(json)}`);
  return json.data;
}

(async () => {
  if (!/^[0-9a-f-]{36}$/.test(TENANT ?? '')) throw new Error('Thiếu tenantId');
  const login = await call('POST', '/auth/login', null, { tenantId: TENANT, username: 'dev.admin', password: 'Dev@12345' });
  const token = login.accessToken;
  const me = await call('GET', '/auth/me', token);
  const actorId = me.id ?? me.userId ?? me.user?.id;
  const branchId = me.branchId ?? me.currentBranchId ?? me.branch?.id;
  if (!actorId || !branchId) throw new Error(`Không đọc được người dùng/chi nhánh: ${JSON.stringify(me).slice(0, 300)}`);

  const stamp = Date.now().toString().slice(-5);
  const patients = [];
  for (const p of PACKS) {
    const n = String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
    const created = await call('POST', '/patients', token, { fullName: `KIEM Bé gói ${p.key} ${stamp}`, dob: '2026-06-10', gender: p.key === 'B' ? 'female' : 'male', phone: `09${n}` });
    patients.push(created.id);
  }

  const { AppModule } = require(path.join(API_ROOT, 'dist/app.module.js'));
  const { UnitOfWorkService } = require(path.join(API_ROOT, 'dist/infrastructure/persistence/unit-of-work.service.js'));
  const { BusinessCodeService } = require(path.join(API_ROOT, 'dist/modules/clinic/business-code.service.js'));
  const { InvoiceRepository } = require(path.join(API_ROOT, 'dist/modules/billing/invoice.repository.js'));
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const uow = app.get(UnitOfWorkService);
  const codes = app.get(BusinessCodeService);
  const invoices = app.get(InvoiceRepository);

  const out = await uow.runInTenantScope(TENANT, async (tx) => {
    const template = await tx.vaccinePackTemplate.findFirstOrThrow({ where: { tenantId: TENANT, deletedAt: null }, select: { id: true } });
    const doses = await tx.vaccineDose.findMany({ where: { tenantId: TENANT, deletedAt: null }, select: { vaccineId: true, doseNo: true }, orderBy: [{ vaccineId: 'asc' }, { doseNo: 'asc' }] });
    const byVaccine = new Map();
    for (const d of doses) byVaccine.set(d.vaccineId, [...(byVaccine.get(d.vaccineId) ?? []), d.doseNo]);
    const [vaccineId, doseNos] = [...byVaccine.entries()].find(([, list]) => list.length >= 2) ?? [...byVaccine.entries()][0];
    const drug = await tx.drug.findFirst({ where: { tenantId: TENANT, itemType: 'VACCINE', deletedAt: null }, select: { id: true } });
    const result = [];
    for (let i = 0; i < PACKS.length; i++) {
      const p = PACKS[i];
      const packNo = await codes.generate(tx, TENANT, actorId, 'VACCINE_PACK', new Date());
      const total = BigInt(p.amount);
      const pack = await tx.vaccinePack.create({
        data: {
          tenantId: TENANT, branchId, packNo, status: 'PENDING_PAYMENT', patientId: patients[i], templateId: template.id, name: `KIEM Gói viêm gan B ${p.key}`,
          pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 0, maxExtraDiscountPercent: 0, subtotalAmount: total, basePriceAmount: total, totalAmount: total,
          validityMonths: 12, confirmedAt: new Date(), confirmedBy: actorId, createdBy: actorId, updatedBy: actorId,
        },
      });
      const used = doseNos.slice(0, 2);
      for (let k = 0; k < used.length; k++) {
        const unit = k === used.length - 1 ? total - (total / BigInt(used.length)) * BigInt(used.length - 1) : total / BigInt(used.length);
        await tx.vaccinePackItem.create({ data: { tenantId: TENANT, packId: pack.id, vaccineId, doseNo: used[k], drugId: drug?.id ?? null, unitPrice: unit, fromTemplate: false, sortOrder: k + 1, createdBy: actorId, updatedBy: actorId } });
      }
      const invoice = await invoices.createVaccinePackInvoice(tx, TENANT, actorId, { id: pack.id, branchId, patientId: patients[i], packNo, name: pack.name, totalAmount: total });
      result.push({ key: p.key, amount: p.amount, packId: pack.id, packNo, invoiceId: invoice.id, invoiceNo: invoice.invoiceNo, patientId: patients[i] });
    }
    return result;
  });
  await app.close();
  console.log(JSON.stringify({ tenantId: TENANT, branchId, actorId, packs: out }, null, 2));
})().catch((e) => {
  console.error('LỖI', e.message);
  process.exit(1);
});
