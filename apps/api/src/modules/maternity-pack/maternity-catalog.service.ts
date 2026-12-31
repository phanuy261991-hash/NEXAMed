import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { getVietnamDateString, maternityServiceKey } from '@nexamed/core';
import type { MaternityService, MaternityServiceRef } from '@nexamed/shared';
import { PricingService } from '../pricing/pricing.service';
import { ReferenceCatalogRepository } from '../reference-catalog/reference-catalog.repository';
import { TechnicalServiceRepository } from '../technical-service/technical-service.repository';

/** Dịch vụ khám và cận lâm sàng bán được trong gói thai sản, kèm giá lẻ hôm nay sau bảng giá có thời hạn. Đọc trong transaction của nơi gọi. */
@Injectable()
export class MaternityCatalogService {
  constructor(
    private readonly pricing: PricingService,
    private readonly referenceCatalog: ReferenceCatalogRepository,
    private readonly technicalServices: TechnicalServiceRepository,
  ) {}

  /** Có `refs` thì chỉ trả các dịch vụ đó (kể cả đã ngừng dùng); không có thì trả mọi dịch vụ. */
  async load(tx: Prisma.TransactionClient, tenantId: string, refs?: readonly MaternityServiceRef[]): Promise<Map<string, MaternityService>> {
    const wanted = refs && new Set(refs.map(maternityServiceKey));
    const exams = await this.referenceCatalog.listByCategory(tx, tenantId, 'EXAM_TYPE', true);
    const technicals = await this.technicalServices.list(tx, tenantId, { includeInactive: true });
    const services: Omit<MaternityService, 'listPrice'>[] = [
      ...exams.map((e) => ({ kind: 'EXAM_TYPE' as const, ref: e.code, code: e.code, name: e.discreetName ?? e.name, isActive: e.isActive })),
      ...technicals.map((t) => ({ kind: 'TECHNICAL_SERVICE' as const, ref: t.id, code: t.code, name: t.name, isActive: t.isActive && t.isPerformedInHouse })),
    ].filter((s) => (wanted ? wanted.has(maternityServiceKey(s)) : s.isActive));
    const prices = await this.pricing.resolveWithin(tx, tenantId, getVietnamDateString(), services.map((s) => ({ itemKind: s.kind, ref: s.ref })));
    return new Map(services.map((s, i) => [maternityServiceKey(s), { ...s, listPrice: prices[i]?.amount ?? null }]));
  }
}
