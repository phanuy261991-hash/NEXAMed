import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { computeMaternityPackPrice, ConcurrentModificationError, MaternityPackConflictError, MaternityPackInvalidError, maternityServiceKey } from '@nexamed/core';
import type {
  CreateMaternityPackTemplateRequest,
  ListMaternityPackTemplatesResponse,
  MaternityPackItemKind,
  MaternityPackPricingMode,
  MaternityPackTemplate,
  MaternityService,
  UpdateMaternityPackTemplateRequest,
} from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { MaternityCatalogService } from './maternity-catalog.service';
import { MaternityPackTemplateRepository, type MaternityTemplateData, type MaternityTemplateRow } from './maternity-pack-template.repository';

type Tx = Prisma.TransactionClient;
type SaveRequest = CreateMaternityPackTemplateRequest | UpdateMaternityPackTemplateRequest;

const refOf = (i: { examTypeCode: string | null; technicalServiceId: string | null }) => i.examTypeCode ?? i.technicalServiceId;

function toData(dto: SaveRequest): MaternityTemplateData {
  return {
    name: dto.name,
    pricingMode: dto.pricingMode,
    discountPercent: dto.pricingMode === 'FIXED' ? 0 : dto.discountPercent,
    fixedPrice: dto.fixedPrice === null ? null : BigInt(dto.fixedPrice),
    maxExtraDiscountPercent: dto.maxExtraDiscountPercent,
    isActive: dto.isActive,
  };
}

const snapshot = (row: MaternityTemplateRow): Prisma.InputJsonValue => ({
  name: row.name,
  pricingMode: row.pricingMode,
  discountPercent: row.discountPercent,
  fixedPrice: row.fixedPrice === null ? null : Number(row.fixedPrice),
  maxExtraDiscountPercent: row.maxExtraDiscountPercent,
  isActive: row.isActive,
  items: row.items.map((i) => ({ kind: i.itemKind, ref: refOf(i), label: i.label, fromWeek: i.fromWeek, toWeek: i.toWeek, postpartum: i.isPostpartum, quantity: i.quantity })),
});

function toTemplate(row: MaternityTemplateRow, services: ReadonlyMap<string, MaternityService>): MaternityPackTemplate {
  const items = row.items.map((i) => {
    const kind = i.itemKind as MaternityPackItemKind;
    const ref = refOf(i);
    const service = ref === null ? null : (services.get(maternityServiceKey({ kind, ref })) ?? null);
    return { kind, ref, label: service?.name ?? i.label, fromWeek: i.fromWeek, toWeek: i.toWeek, postpartum: i.isPostpartum, quantity: i.quantity, service };
  });
  const pricing = { pricingMode: row.pricingMode as MaternityPackPricingMode, discountPercent: row.discountPercent, fixedPrice: row.fixedPrice === null ? null : Number(row.fixedPrice) };
  const price = computeMaternityPackPrice({ ...pricing, extraDiscountPercent: 0, items: items.map((i) => ({ quantity: i.quantity, listPrice: i.service?.listPrice ?? null })) });
  return {
    id: row.id,
    name: row.name,
    ...pricing,
    maxExtraDiscountPercent: row.maxExtraDiscountPercent,
    isActive: row.isActive,
    isPreset: row.isPreset,
    items,
    useCount: items.reduce((sum, i) => sum + i.quantity, 0),
    packPrice: price.unpricedCount > 0 ? null : price.total,
    unpricedCount: price.unpricedCount,
    version: row.version,
  };
}

/** Gói thai sản MẪU (docs/DECISIONS.md #369), dùng chung cả công ty. Bật bán thì mọi dòng phải đã chọn dịch vụ đang dùng và có giá. */
@Injectable()
export class MaternityPackTemplateService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: MaternityPackTemplateRepository,
    private readonly catalog: MaternityCatalogService,
  ) {}

  list(tenantId: string): Promise<ListMaternityPackTemplatesResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rows = await this.repository.list(tx, tenantId);
      const services = await this.catalog.load(tx, tenantId);
      // Dịch vụ đã ngừng dùng vẫn cần tên cho gói mẫu cũ, nhưng không đưa vào danh sách chọn.
      const used = await this.catalog.load(tx, tenantId, rows.flatMap((r) => r.items.flatMap((i) => (refOf(i) === null ? [] : [{ kind: i.itemKind as MaternityPackItemKind, ref: refOf(i)! }]))));
      return { items: rows.map((r) => toTemplate(r, used)), services: [...services.values()] };
    });
  }

  create(tenantId: string, actorId: string, dto: CreateMaternityPackTemplateRequest, meta: RequestMeta): Promise<MaternityPackTemplate> {
    return this.save(tenantId, async (tx) => {
      await this.assertItems(tx, tenantId, dto);
      const id = await this.repository.create(tx, tenantId, actorId, toData(dto));
      await this.repository.replaceItems(tx, tenantId, id, actorId, dto.items);
      const saved = await this.require(tx, tenantId, id);
      await writeAuditLog(tx, tenantId, { actorId, action: 'maternity_pack_template.created', entityType: 'maternity_pack_template', entityId: id, afterJson: snapshot(saved), ip: meta.ip, userAgent: meta.userAgent });
      return saved;
    });
  }

  update(tenantId: string, actorId: string, id: string, dto: UpdateMaternityPackTemplateRequest, meta: RequestMeta): Promise<MaternityPackTemplate> {
    return this.save(tenantId, async (tx) => {
      const before = await this.require(tx, tenantId, id);
      await this.assertItems(tx, tenantId, dto);
      if ((await this.repository.update(tx, tenantId, id, dto.version, actorId, toData(dto))) === 0) throw new ConcurrentModificationError();
      await this.repository.replaceItems(tx, tenantId, id, actorId, dto.items);
      const saved = await this.require(tx, tenantId, id);
      await writeAuditLog(tx, tenantId, { actorId, action: 'maternity_pack_template.updated', entityType: 'maternity_pack_template', entityId: id, beforeJson: snapshot(before), afterJson: snapshot(saved), ip: meta.ip, userAgent: meta.userAgent });
      return saved;
    });
  }

  /** Xoá mềm; gói đã bán giữ nguyên vì đã chụp nội dung riêng. */
  async remove(tenantId: string, actorId: string, id: string, version: number, meta: RequestMeta): Promise<void> {
    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const before = await this.require(tx, tenantId, id);
      if ((await this.repository.update(tx, tenantId, id, version, actorId, { deletedAt: new Date(), deletedReason: 'maternity_pack_template_deleted', isActive: false })) === 0) throw new ConcurrentModificationError();
      await writeAuditLog(tx, tenantId, { actorId, action: 'maternity_pack_template.deleted', entityType: 'maternity_pack_template', entityId: id, beforeJson: snapshot(before), ip: meta.ip, userAgent: meta.userAgent });
    });
  }

  private async save(tenantId: string, fn: (tx: Tx) => Promise<MaternityTemplateRow>): Promise<MaternityPackTemplate> {
    try {
      return await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
        const row = await fn(tx);
        return toTemplate(row, await this.catalog.load(tx, tenantId, row.items.flatMap((i) => (refOf(i) === null ? [] : [{ kind: i.itemKind as MaternityPackItemKind, ref: refOf(i)! }]))));
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new MaternityPackConflictError('Đã có gói mẫu cùng tên. Đổi tên rồi lưu lại.');
      throw err;
    }
  }

  private async assertItems(tx: Tx, tenantId: string, dto: SaveRequest): Promise<void> {
    const services = await this.catalog.load(tx, tenantId, dto.items.flatMap((i) => (i.ref === null ? [] : [{ kind: i.kind, ref: i.ref }])));
    dto.items.forEach((item, index) => {
      const line = `Dòng ${index + 1} (${item.label})`;
      const service = item.ref === null ? null : services.get(maternityServiceKey({ kind: item.kind, ref: item.ref }));
      if (service === undefined) throw new MaternityPackInvalidError(`${line}: dịch vụ không còn trong danh mục.`);
      if (!dto.isActive) return;
      if (service === null) throw new MaternityPackInvalidError(`${line}: chọn dịch vụ của phòng khám trước khi bật bán.`);
      if (!service.isActive) throw new MaternityPackInvalidError(`${line}: dịch vụ đã ngừng dùng hoặc thuộc gói chức năng chưa bật, chọn dịch vụ khác.`);
      if (service.listPrice === null) throw new MaternityPackInvalidError(`${line}: dịch vụ chưa có giá.`);
    });
  }

  private async require(tx: Tx, tenantId: string, id: string): Promise<MaternityTemplateRow> {
    const row = await this.repository.findById(tx, tenantId, id);
    if (!row) throw new NotFoundException('Không tìm thấy gói mẫu này.');
    return row;
  }
}
