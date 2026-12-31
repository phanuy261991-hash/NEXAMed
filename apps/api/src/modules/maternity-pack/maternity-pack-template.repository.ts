import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { MaternityPackTemplateItemInput } from '@nexamed/shared';
import { serviceColumns } from './maternity-pack.repository';

type Tx = Prisma.TransactionClient;
const ITEMS_INCLUDE = { items: { where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] } } satisfies Prisma.MaternityPackTemplateInclude;
export type MaternityTemplateRow = Prisma.MaternityPackTemplateGetPayload<{ include: typeof ITEMS_INCLUDE }>;
export type MaternityTemplateData = Pick<MaternityTemplateRow, 'name' | 'pricingMode' | 'discountPercent' | 'fixedPrice' | 'maxExtraDiscountPercent' | 'isActive'>;

/** Gói thai sản MẪU, dùng chung cả công ty (docs/DECISIONS.md #369). */
@Injectable()
export class MaternityPackTemplateRepository {
  list(tx: Tx, tenantId: string): Promise<MaternityTemplateRow[]> {
    return tx.maternityPackTemplate.findMany({ where: { tenantId, deletedAt: null }, include: ITEMS_INCLUDE, orderBy: [{ isPreset: 'desc' }, { name: 'asc' }] });
  }

  findById(tx: Tx, tenantId: string, id: string): Promise<MaternityTemplateRow | null> {
    return tx.maternityPackTemplate.findFirst({ where: { tenantId, id, deletedAt: null }, include: ITEMS_INCLUDE });
  }

  async create(tx: Tx, tenantId: string, actorId: string, data: MaternityTemplateData): Promise<string> {
    return (await tx.maternityPackTemplate.create({ data: { ...data, tenantId, createdBy: actorId, updatedBy: actorId }, select: { id: true } })).id;
  }

  /** Khoá lạc quan: 0 dòng = lệch phiên bản hoặc không còn gói mẫu. */
  async update(tx: Tx, tenantId: string, id: string, version: number, actorId: string, data: Prisma.MaternityPackTemplateUncheckedUpdateManyInput): Promise<number> {
    const r = await tx.maternityPackTemplate.updateMany({ where: { tenantId, id, version, deletedAt: null }, data: { ...data, updatedBy: actorId, version: { increment: 1 } } });
    return r.count;
  }

  async replaceItems(tx: Tx, tenantId: string, templateId: string, actorId: string, items: readonly MaternityPackTemplateItemInput[]): Promise<void> {
    await tx.maternityPackTemplateItem.updateMany({ where: { tenantId, templateId, deletedAt: null }, data: { deletedAt: new Date(), deletedReason: 'maternity_pack_template_item_replaced', updatedBy: actorId, version: { increment: 1 } } });
    await tx.maternityPackTemplateItem.createMany({
      data: items.map((i, sortOrder) => ({
        tenantId,
        templateId,
        ...serviceColumns(i),
        label: i.label,
        fromWeek: i.fromWeek,
        toWeek: i.toWeek,
        isPostpartum: i.postpartum,
        quantity: i.quantity,
        sortOrder,
        createdBy: actorId,
        updatedBy: actorId,
      })),
    });
  }
}
