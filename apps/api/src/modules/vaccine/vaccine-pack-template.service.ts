import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ConcurrentModificationError, PRICING_PORT, VaccinePackTemplateDuplicateNameError, computeServicePackagePrice, getVietnamDateString, type PricingPort } from '@nexamed/core';
import {
  ageDays,
  type CreateVaccinePackTemplateRequest,
  type DoseAgeBound,
  type ListVaccinePackTemplatesResponse,
  type UpdateVaccinePackTemplateRequest,
  type VaccinePackCatalogVaccine,
  type VaccinePackPricingMode,
  type VaccinePackProduct,
  type VaccinePackTemplate,
  type VaccinePackTemplateItem,
  type VaccinePackTemplateItemInput,
  type VaccineIntervalUnit,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { VaccineRepository, type VaccineWithDoses } from './vaccine.repository';
import { VaccinePackTemplateRepository, type VaccinePackTemplateData, type VaccinePackTemplateWithItems } from './vaccine-pack-template.repository';

const ageOf = (value: number, unit: string): DoseAgeBound => ({ value, unit: unit as DoseAgeBound['unit'] });

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

function toData(dto: CreateVaccinePackTemplateRequest): VaccinePackTemplateData {
  return {
    name: dto.name,
    fromAgeValue: dto.fromAge.value,
    fromAgeUnit: dto.fromAge.unit,
    toAgeValue: dto.toAge?.value ?? null,
    toAgeUnit: dto.toAge?.unit ?? null,
    pricingMode: dto.pricingMode,
    discountPercent: dto.pricingMode === 'FIXED' ? 0 : dto.discountPercent,
    fixedPrice: dto.fixedPrice === null ? null : BigInt(dto.fixedPrice),
    maxExtraDiscountPercent: dto.maxExtraDiscountPercent,
    validityMonths: dto.validityMonths,
    isActive: dto.isActive,
  };
}

/** Tóm tắt để ghi nhật ký (không có dữ liệu bệnh nhân). */
function snapshot(row: VaccinePackTemplateWithItems): Prisma.InputJsonValue {
  return {
    name: row.name,
    pricingMode: row.pricingMode,
    discountPercent: row.discountPercent,
    fixedPrice: row.fixedPrice === null ? null : Number(row.fixedPrice),
    maxExtraDiscountPercent: row.maxExtraDiscountPercent,
    validityMonths: row.validityMonths,
    isActive: row.isActive,
    items: row.items.map((i) => ({ vaccineId: i.vaccineId, doseNo: i.doseNo, defaultDrugId: i.defaultDrugId })),
  };
}

function toCatalogVaccine(v: VaccineWithDoses, prices: Record<string, number | null>): VaccinePackCatalogVaccine {
  return {
    id: v.id,
    name: v.name,
    isActive: v.isActive,
    doses: v.doses.map((d) => ({
      doseNo: d.doseNo,
      isBooster: d.isBooster,
      minAge: ageOf(d.minAgeValue, d.minAgeUnit),
      minInterval: d.minIntervalValue === null || d.minIntervalUnit === null ? null : { value: d.minIntervalValue, unit: d.minIntervalUnit as VaccineIntervalUnit },
      note: d.note,
    })),
    products: v.products.map(
      (p): VaccinePackProduct => ({ drugId: p.drugId, name: p.drug.name, manufacturerCode: p.drug.manufacturerCode, countryOfOrigin: p.drug.countryOfOrigin, isActive: p.drug.isActive, unitPrice: prices[p.drugId] ?? null }),
    ),
  };
}

/** Giá thấp nhất trong các sản phẩm ĐANG DÙNG có giá của vắc-xin — đơn giá "từ …" của dòng "Chọn khi bán". */
function lowestPrice(products: readonly VaccinePackProduct[]): number | null {
  const prices = products.filter((p) => p.isActive && p.unitPrice !== null).map((p) => p.unitPrice as number);
  return prices.length === 0 ? null : Math.min(...prices);
}

function toTemplate(row: VaccinePackTemplateWithItems, vaccineById: ReadonlyMap<string, VaccinePackCatalogVaccine>): VaccinePackTemplate {
  const items = row.items.map((i): VaccinePackTemplateItem => {
    const vaccine = vaccineById.get(i.vaccineId);
    const dose = vaccine?.doses.find((d) => d.doseNo === i.doseNo);
    // Sản phẩm mặc định đã bị gỡ khỏi vắc-xin sau khi lưu gói → hiện như "Chọn khi bán" (người bán chọn lại).
    const defaultProduct = (i.defaultDrugId && vaccine?.products.find((p) => p.drugId === i.defaultDrugId)) || null;
    const priceIsFrom = defaultProduct === null;
    return {
      vaccineId: i.vaccineId,
      vaccineName: vaccine?.name ?? '',
      doseNo: i.doseNo,
      doseCount: vaccine?.doses.length ?? 0,
      minAge: dose?.minAge ?? null,
      isBooster: dose?.isBooster ?? false,
      doseNote: dose?.note ?? null,
      defaultProduct,
      unitPrice: defaultProduct ? defaultProduct.unitPrice : lowestPrice(vaccine?.products ?? []),
      priceIsFrom,
    };
  });
  const pricingMode = row.pricingMode as VaccinePackPricingMode;
  const price = computeServicePackagePrice({
    mode: pricingMode,
    fixedPrice: row.fixedPrice === null ? null : Number(row.fixedPrice),
    discountType: 'PERCENT',
    discountValue: row.discountPercent,
    items: items.map((i) => ({ quantity: 1, unitPrice: i.unitPrice })),
  });
  return {
    id: row.id,
    name: row.name,
    fromAge: ageOf(row.fromAgeValue, row.fromAgeUnit),
    toAge: row.toAgeValue === null || row.toAgeUnit === null ? null : ageOf(row.toAgeValue, row.toAgeUnit),
    pricingMode,
    discountPercent: row.discountPercent,
    fixedPrice: row.fixedPrice === null ? null : Number(row.fixedPrice),
    maxExtraDiscountPercent: row.maxExtraDiscountPercent,
    validityMonths: row.validityMonths,
    isActive: row.isActive,
    items,
    retailTotal: price.retailTotal,
    packPrice: price.price,
    isEstimate: items.some((i) => i.priceIsFrom) || price.unpricedItemCount > 0,
    unpricedItemCount: price.unpricedItemCount,
    version: row.version,
  };
}

/**
 * Gói tiêm MẪU (docs/DECISIONS.md #341 lát 3a, mockup màn G). Dữ liệu CHUNG cả công ty. Ghi = MỘT transaction (gói + toàn bộ mũi, khoá lạc quan bằng `version`, nhật ký
 * cùng transaction). Giá lấy qua `PRICING_PORT` SAU khi transaction đọc/ghi đã đóng (port tự mở transaction riêng — CLAUDE.md "Một request = MỘT transaction").
 */
@Injectable()
export class VaccinePackTemplateService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: VaccinePackTemplateRepository,
    private readonly vaccines: VaccineRepository,
    @Inject(PRICING_PORT) private readonly pricing: PricingPort,
  ) {}

  async list(tenantId: string): Promise<ListVaccinePackTemplatesResponse> {
    const { templates, vaccines } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({
      templates: await this.repository.list(tx, tenantId),
      vaccines: await this.vaccines.list(tx, tenantId),
    }));
    const catalog = await this.priceCatalog(tenantId, vaccines);
    const byId = new Map(catalog.map((v) => [v.id, v]));
    const items = templates.map((t) => toTemplate(t, byId)).sort((a, b) => ageDays(a.fromAge) - ageDays(b.fromAge) || a.name.localeCompare(b.name, 'vi'));
    return { items, vaccines: catalog };
  }

  async create(tenantId: string, actorId: string, dto: CreateVaccinePackTemplateRequest, meta: RequestMeta): Promise<VaccinePackTemplate> {
    const id = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.assertItemsValid(tx, tenantId, dto.items);
      let created;
      try {
        created = await this.repository.create(tx, tenantId, actorId, toData(dto));
      } catch (err) {
        if (isUniqueViolation(err)) throw new VaccinePackTemplateDuplicateNameError();
        throw err;
      }
      await this.repository.replaceItems(tx, tenantId, created.id, actorId, dto.items);
      const saved = await this.requireTemplate(tx, tenantId, created.id);
      await writeAuditLog(tx, tenantId, { actorId, action: 'vaccine_pack_template.created', entityType: 'vaccine_pack_template', entityId: created.id, afterJson: snapshot(saved), ip: meta.ip, userAgent: meta.userAgent });
      return created.id;
    });
    return this.loadOne(tenantId, id);
  }

  async update(tenantId: string, actorId: string, id: string, dto: UpdateVaccinePackTemplateRequest, meta: RequestMeta): Promise<VaccinePackTemplate> {
    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.requireTemplate(tx, tenantId, id);
      await this.assertItemsValid(tx, tenantId, dto.items);
      let count: number;
      try {
        count = await this.repository.update(tx, tenantId, id, dto.version, actorId, toData(dto));
      } catch (err) {
        if (isUniqueViolation(err)) throw new VaccinePackTemplateDuplicateNameError();
        throw err;
      }
      if (count === 0) throw new ConcurrentModificationError();
      await this.repository.replaceItems(tx, tenantId, id, actorId, dto.items);
      const saved = await this.requireTemplate(tx, tenantId, id);
      await writeAuditLog(tx, tenantId, { actorId, action: 'vaccine_pack_template.updated', entityType: 'vaccine_pack_template', entityId: id, beforeJson: snapshot(existing), afterJson: snapshot(saved), ip: meta.ip, userAgent: meta.userAgent });
    });
    return this.loadOne(tenantId, id);
  }

  /** Mũi phải có trong lịch của vắc-xin (của công ty này); sản phẩm mặc định phải đã nối với đúng vắc-xin đó. Sai → 400 kèm lời cụ thể, không ghi gì. */
  private async assertItemsValid(tx: Prisma.TransactionClient, tenantId: string, items: readonly VaccinePackTemplateItemInput[]): Promise<void> {
    const vaccineIds = [...new Set(items.map((i) => i.vaccineId))];
    const doses = await this.repository.listDoseNos(tx, tenantId, vaccineIds);
    const links = await this.repository.listProductLinks(tx, tenantId, vaccineIds);
    const doseKeys = new Set(doses.map((d) => `${d.vaccineId}#${d.doseNo}`));
    const linkKeys = new Set(links.map((l) => `${l.vaccineId}#${l.drugId}`));
    items.forEach((item, index) => {
      if (!doseKeys.has(`${item.vaccineId}#${item.doseNo}`)) throw new BadRequestException(`Dòng ${index + 1}: mũi ${item.doseNo} không có trong lịch của vắc-xin đã chọn.`);
      if (item.defaultDrugId && !linkKeys.has(`${item.vaccineId}#${item.defaultDrugId}`)) throw new BadRequestException(`Dòng ${index + 1}: sản phẩm mặc định không thuộc vắc-xin đã chọn.`);
    });
  }

  private async loadOne(tenantId: string, id: string): Promise<VaccinePackTemplate> {
    const { template, vaccines } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({
      template: await this.requireTemplate(tx, tenantId, id),
      vaccines: await this.vaccines.list(tx, tenantId),
    }));
    const catalog = await this.priceCatalog(tenantId, vaccines);
    return toTemplate(template, new Map(catalog.map((v) => [v.id, v])));
  }

  /** Giá hôm nay (giờ Việt Nam) của mọi sản phẩm vắc-xin — gọi port NGOÀI transaction. */
  private async priceCatalog(tenantId: string, vaccines: readonly VaccineWithDoses[]): Promise<VaccinePackCatalogVaccine[]> {
    const drugIds = [...new Set(vaccines.flatMap((v) => v.products.map((p) => p.drugId)))];
    const prices = drugIds.length === 0 ? {} : await this.pricing.getDrugBaseUnitPrices(tenantId, getVietnamDateString(), drugIds);
    return vaccines.map((v) => toCatalogVaccine(v, prices));
  }

  /** Không thấy (hoặc của công ty khác) → 404, không lộ sự tồn tại. */
  private async requireTemplate(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<VaccinePackTemplateWithItems> {
    const row = await this.repository.findById(tx, tenantId, id);
    if (!row) throw new NotFoundException('Không tìm thấy gói mẫu này.');
    return row;
  }
}
