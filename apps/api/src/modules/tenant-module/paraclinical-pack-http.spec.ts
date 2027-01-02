import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import type { ModulePackId } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { readEnabledModulePacks, setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';
import { seedClsResult, type SeededClsResult } from '../../testing/cls-result-fixture';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { MaternityCatalogService } from '../maternity-pack/maternity-catalog.service';

const by = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };

/** HTTP e2e — gói Xét nghiệm và Hình ảnh & Thăm dò (docs/DECISIONS.md #378): chặn theo từng dịch vụ, kết quả cũ vẫn đọc được, chặn tắt khi còn việc dở dang, hai công ty không ảnh hưởng nhau. */
describe('HTTP e2e — gói Xét nghiệm, Hình ảnh & Thăm dò', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let passwordHash: string;
  const sides: Record<'a' | 'b', { tenantId: string; branchId: string; patientId: string; doctorId: string; token: string; svc: Record<'lab' | 'imaging' | 'functional' | 'procedure', string> }> = {} as never;
  const password = 'Test@12345';

  const http = () => request(app.getHttpServer());
  const call = (side: 'a' | 'b', method: 'get' | 'post' | 'put' | 'patch', path: string, body?: object) => {
    const req = http()[method](`/api/v1${path}`).set({ Authorization: `Bearer ${sides[side].token}` });
    return body ? req.send(body) : req;
  };
  const outcome = (res: request.Response) => [res.status, res.body.error?.code];
  const setPacks = (side: 'a' | 'b', enabled: ModulePackId[]) => privileged.$transaction((tx) => setTenantModulePacks(tx, sides[side].tenantId, SYSTEM_TEST_ACTOR, enabled));
  const packsOf = (side: 'a' | 'b') => privileged.$transaction((tx) => readEnabledModulePacks(tx, sides[side].tenantId));
  const inHouse = (technicalServiceId: string, over: object = {}) => ({ performance: 'IN_HOUSE', technicalServiceId, quantity: 1, ...over });
  const save = (side: 'a' | 'b', encounterId: string, items: object[], packages: object[] = []) => call(side, 'put', `/encounters/${encounterId}/clinical-orders`, { items, packages });

  async function encounter(side: 'a' | 'b', branchId = sides[side].branchId): Promise<string> {
    const s = sides[side];
    const department = await privileged.department.findFirstOrThrow({ where: { tenantId: s.tenantId, isDefault: true } });
    return (
      await privileged.encounter.create({
        data: { tenantId: s.tenantId, branchId, patientId: s.patientId, doctorId: s.doctorId, departmentId: department.id, encounterNo: `PK-${randomUUID().slice(0, 8)}`, status: 'IN_CONSULTATION', checkedInAt: new Date(), insuranceSnapshot: { selfPay: true }, ...by },
      })
    ).id;
  }
  const result = (side: 'a' | 'b', serviceKind: 'LAB' | 'IMAGING', over: { signed?: boolean; branchId?: string } = {}): Promise<SeededClsResult> =>
    seedClsResult(privileged, { tenantId: sides[side].tenantId, branchId: sides[side].branchId, patientId: sides[side].patientId, serviceName: `Dịch vụ ${serviceKind}`, serviceKind, images: [], conclusionText: 'Bình thường', ...over });
  const closeItem = (id: string) => privileged.clinicalOrderItem.update({ where: { id }, data: { status: 'CANCELLED' } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalInterceptors(new ResponseInterceptor());
    app.useGlobalFilters(new DomainExceptionFilter());
    await app.init();
    privileged = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    await privileged.$connect();
    fixture = await createTwoTenantFixture(privileged, 'Goi can lam sang e2e');
    await seedPermissionCatalog(privileged);
    passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    for (const [side, tenantId] of [['a', fixture.tenantA.id], ['b', fixture.tenantB.id]] as const) {
      await seedDefaultRolesForTenant(privileged, tenantId, SYSTEM_TEST_ACTOR);
      const user = await privileged.userAccount.create({ data: { tenantId, username: `cls-${randomUUID()}`, passwordHash, fullName: 'Bác sĩ thử', ...by } });
      for (const name of ['doctor', 'clinic_admin']) {
        const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name } });
        await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, ...by } });
      }
      const login = await http().post('/api/v1/auth/login').send({ tenantId, username: user.username, password });
      const patient = await privileged.patient.create({ data: { tenantId, patientCode: `BN-${randomUUID().slice(0, 8)}`, fullName: 'Người bệnh thử', dob: new Date('1990-01-01'), gender: 'female', phone: '0900000000', ...by } });
      sides[side] = { tenantId, branchId: await getDefaultBranchId(privileged, tenantId), patientId: patient.id, doctorId: user.id, token: login.body.data.accessToken, svc: {} as never };
      for (const [key, serviceKind, name] of [['lab', 'LAB', 'Đường huyết'], ['imaging', 'IMAGING', 'Siêu âm bụng'], ['functional', 'FUNCTIONAL', 'Điện tim'], ['procedure', 'PROCEDURE', 'Thay băng']] as const) {
        const res = await call(side, 'post', '/technical-services', {
          name, serviceKind, isPerformedInHouse: true, ...(serviceKind === 'PROCEDURE' ? { procedureForm: 'OTHER' } : {}),
          prices: [{ priceTypeCode: 'THUONG', unitCode: 'LUOT', amount: 100_000, effectiveFrom: '2020-01-01' }],
        });
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        sides[side].svc[key] = res.body.data.id;
      }
    }
  }, 120_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  // Mỗi ca bắt đầu với cả hai gói đang bật, không phụ thuộc ca trước.
  beforeEach(async () => {
    await setPacks('a', ['lab', 'imaging']);
  });

  it('gói tắt: dịch vụ của gói không làm tại phòng khám được và báo đúng tên; chỉ định ra ngoài, thủ thuật, dịch vụ gói khác vẫn được; công ty khác không đổi', async () => {
    const { svc } = sides.a;
    await setPacks('a', ['lab']);
    const id = await encounter('a');
    for (const [key, name] of [['imaging', 'Siêu âm bụng'], ['functional', 'Điện tim']] as const) {
      const res = await save('a', id, [inHouse(svc.lab), inHouse(svc[key])]);
      expect(outcome(res)).toEqual([409, 'MODULE_NOT_ENABLED']);
      expect(res.body.error.message).toBe(`"${name}" cần gói "Hình ảnh & Thăm dò", phòng khám chưa bật gói này. Chuyển sang chỉ định ra ngoài.`);
    }
    // Lỗi thì không dòng nào của phiếu được ghi.
    expect(await privileged.clinicalOrderItem.count({ where: { tenantId: sides.a.tenantId } })).toBe(0);
    const saved = await save('a', id, [inHouse(svc.lab), inHouse(svc.procedure), { ...inHouse(svc.imaging), performance: 'EXTERNAL' }]);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    for (const i of saved.body.data.order.items) await closeItem(i.id);

    const other = await save('b', await encounter('b'), [inHouse(sides.b.svc.imaging), inHouse(sides.b.svc.lab)]);
    expect(other.status, JSON.stringify(other.body)).toBe(200);
  });

  it('gói tắt: hàng đợi, nhập, lấy mẫu, gửi đối tác bị từ chối; kết quả đã có vẫn xem và in được', async () => {
    const [lab, imaging] = [await result('a', 'LAB'), await result('a', 'IMAGING')];
    await setPacks('a', []);
    const u = randomUUID();
    const blocked = [
      () => call('a', 'get', '/paraclinical/lab/queue'),
      () => call('a', 'put', `/paraclinical/lab/items/${lab.orderItemId}/result`, {}),
      () => call('a', 'post', `/paraclinical/lab/items/${lab.orderItemId}/result/approve`, {}),
      () => call('a', 'post', `/paraclinical/lab/items/${lab.orderItemId}/result/amend`, {}),
      () => call('a', 'post', `/paraclinical/lab/orders/${u}/specimen-collection/open`, {}),
      () => call('a', 'get', '/lab-partner-dispatch/pending'),
      () => call('a', 'post', '/lab-indicators', {}),
      () => call('a', 'get', '/paraclinical/imaging/queue'),
      () => call('a', 'post', '/paraclinical/imaging/start', {}),
      () => call('a', 'put', `/paraclinical/imaging/items/${imaging.orderItemId}/result`, {}),
      () => call('a', 'post', `/paraclinical/imaging/items/${imaging.orderItemId}/result/amend`, {}),
    ];
    for (const res of blocked) expect(outcome(await res())).toEqual([409, 'MODULE_NOT_ENABLED']);

    for (const [group, r] of [['lab', lab], ['imaging', imaging]] as const) {
      const base = `/paraclinical/${group}/patients/${sides.a.patientId}`;
      expect((await call('a', 'get', `${base}/results`)).status).toBe(200);
      expect((await call('a', 'get', `${base}/items/${r.orderItemId}/result`)).status).toBe(200);
      expect((await call('a', 'post', `${base}/items/${r.orderItemId}/result/print`)).status).toBeLessThan(300);
      expect((await call('a', 'get', `/paraclinical/${group}/results?dateFrom=2026-01-01&dateTo=2026-01-02`)).status).toBe(200);
      // Công ty B gói đang bật vẫn không đọc được kết quả của A.
      expect((await call('b', 'get', `${base}/items/${r.orderItemId}/result`)).status).toBe(404);
      expect((await call('b', 'get', `/paraclinical/${group}/queue`)).status).toBe(200);
    }
  });

  it('phiếu đang mở: dòng đã có từ trước không bị chặn khi lưu lại', async () => {
    const id = await encounter('a');
    const order = (await save('a', id, [inHouse(sides.a.svc.lab)])).body.data.order;
    await privileged.tenantModule.updateMany({ where: { tenantId: sides.a.tenantId, moduleCode: 'lab' }, data: { isEnabled: false } });
    const again = await save('a', id, [inHouse(sides.a.svc.lab, { id: order.items[0].id }), { performance: 'EXTERNAL', freeTextName: 'Chụp CT', quantity: 1 }]);
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(again.body.data.order.items).toHaveLength(2);
    await closeItem(order.items[0].id);
  });

  it('gói dịch vụ có dịch vụ của gói đang tắt: không hiện để chọn, gửi thẳng cũng bị từ chối; gói thai sản coi dịch vụ đó là không bán được', async () => {
    const { svc, tenantId } = sides.a;
    const created = await call('a', 'post', '/service-packages', {
      name: 'Khám tổng quát thử', pricingMode: 'FIXED', fixedPrice: 150_000, effectiveFrom: '2020-01-01',
      items: [svc.lab, svc.imaging].map((technicalServiceId) => ({ itemKind: 'TECHNICAL_SERVICE', technicalServiceId, quantity: 1 })),
    });
    expect(created.status, JSON.stringify(created.body)).toBeLessThan(300);
    const packageId = created.body.data.id as string;
    const orderable = async () => (await call('a', 'get', '/service-packages?orderableOnly=true')).body.data.items.map((p: { id: string }) => p.id);
    const sellable = () => privileged.$transaction(async (tx) => [...(await app.get(MaternityCatalogService, { strict: false }).load(tx, tenantId)).values()].map((s) => s.ref));
    expect(await orderable()).toContain(packageId);
    expect(await sellable()).toEqual(expect.arrayContaining([svc.lab, svc.imaging]));

    await setPacks('a', ['lab']);
    expect(await orderable()).not.toContain(packageId);
    expect(outcome(await save('a', await encounter('a'), [], [{ servicePackageId: packageId }]))).toEqual([409, 'MODULE_NOT_ENABLED']);
    expect(await sellable()).toContain(svc.lab);
    expect(await sellable()).not.toContain(svc.imaging);
  });

  it('chặn tắt khi còn phiếu dở dang ở bất kỳ chi nhánh nào, chỉ nêu số phiếu; việc của công ty khác không tính', async () => {
    const { tenantId } = sides.a;
    const branch2 = (await privileged.branch.create({ data: { tenantId, code: 'CN00002', name: 'Chi nhánh hai', isDefault: false, ...by } })).id;
    await result('b', 'LAB', { signed: false });
    expect((await setPacks('a', ['imaging'])).after).toEqual(['imaging']);
    await setPacks('a', ['lab', 'imaging']);

    const here = await result('a', 'LAB', { signed: false });
    const there = await result('a', 'LAB', { signed: false, branchId: branch2 });
    await expect(setPacks('a', ['imaging'])).rejects.toMatchObject({ code: 'MODULE_IN_USE', message: 'Chưa tắt được gói Xét nghiệm: còn 2 phiếu chưa xong. Báo phòng khám hoàn tất hoặc huỷ trước.' });
    // Bị chặn thì gói nào cũng giữ nguyên, kể cả gói tắt được trong cùng lần lưu.
    await expect(setPacks('a', [])).rejects.toMatchObject({ code: 'MODULE_IN_USE' });
    expect(await packsOf('a')).toEqual(['lab', 'imaging']);
    // Phiếu xét nghiệm không cản việc tắt gói Hình ảnh.
    expect((await setPacks('a', ['lab'])).after).toEqual(['lab']);
    await closeItem(here.orderItemId);
    await privileged.encounter.update({ where: { id: there.encounterId }, data: { status: 'CANCELLED' } });
    expect((await setPacks('a', [])).after).toEqual([]);
  });

  it('kết quả đã trả mà đang đính chính thì vẫn là phiếu chưa xong', async () => {
    const r = await result('a', 'IMAGING');
    const amended = await call('a', 'post', `/paraclinical/imaging/items/${r.orderItemId}/result/amend`, { reason: 'Ghi nhầm bên' });
    expect(amended.status, JSON.stringify(amended.body)).toBeLessThan(300);
    await expect(setPacks('a', ['lab'])).rejects.toMatchObject({ code: 'MODULE_IN_USE' });
  });
});
