import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  ConcurrentModificationError,
  getVietnamDateString,
  planVaccinePackProductChange,
  PRICING_PORT,
  VaccinePackStateError,
  vaccinePackPaidUnitPrice,
  type PricingPort,
  type VaccinePackChangeLine as CoreChangeLine,
} from '@nexamed/core';
import type {
  CancelVaccinePackChangeRequest,
  ChangeVaccinePackProductRequest,
  ChangeVaccinePackProductResponse,
  PatientVaccinePack,
  VaccinePackChangePreview,
  VaccinePackProduct,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { InvoiceRepository } from '../billing/invoice.repository';
import { VaccineRepository, type VaccineWithDoses } from './vaccine.repository';
import { VaccinePackRepository, type VaccinePackSaleRow } from './vaccine-pack.repository';
import { VaccinePackPatientService } from './vaccine-pack-patient.service';
import { doseCountsOf, toDateOnly } from './vaccine-pack-detail';
import { vnDate } from './vaccination-order.helpers';
import { VaccinationOrderRepository } from './vaccination-order.repository';


/** Gói + mũi đang đổi + vắc-xin (sản phẩm nối) + mũi đang chờ thu thêm — đọc trong transaction. */
interface ChangeContext {
  row: VaccinePackSaleRow;
  target: VaccinePackSaleRow['items'][number];
  vaccine: VaccineWithDoses;
  doseCounts: Map<string, number>;
  pendingItemIds: Set<string>;
  /** Mũi đang nằm trong chỉ định tiêm còn hiệu lực (#341 lát 4a) — không đổi sản phẩm được. */
  orderedItemIds: Set<string>;
}

/** Kết quả tính: xem trước trả giao diện + các dòng thô để ghi. */
interface ChangeDecision {
  preview: VaccinePackChangePreview;
  lines: CoreChangeLine[];
}

/**
 * "Đổi sản phẩm" một mũi của gói ĐÃ THU (docs/DECISIONS.md #341 lát 3b mục 5c, mockup I2/I3/I4). Chênh = giá lẻ hôm nay của sản phẩm mới − đơn giá đã chụp, không áp
 * chiết khấu gói. Chênh dương → lần đổi "Chờ thu thêm" + phiếu "Gói tiêm – thu thêm" ở Thu ngân, sản phẩm mới chỉ áp khi thu xong (`VaccinePackPaymentService.onChangesPaid`);
 * chênh ≤ 0 → đổi ngay, không thu, không hoàn. Chỉ ở chi nhánh bán (chi nhánh khác → 404). Giá (PRICING_PORT tự mở transaction) đọc NGOÀI transaction ghi.
 */
@Injectable()
export class VaccinePackChangeService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly packs: VaccinePackRepository,
    private readonly vaccines: VaccineRepository,
    private readonly invoices: InvoiceRepository,
    private readonly patientPacks: VaccinePackPatientService,
    private readonly vaccinationOrders: VaccinationOrderRepository,
    @Inject(PRICING_PORT) private readonly pricing: PricingPort,
  ) {}

  /** Xem trước: lý do chặn, sản phẩm chọn được (giá hôm nay), mũi sau đổi kèm được, và — khi đã chọn sản phẩm — các dòng chênh. Không ghi gì. */
  async preview(tenantId: string, branchId: string, packId: string, itemId: string, toDrugId: string | undefined, includeLater: boolean): Promise<VaccinePackChangePreview> {
    const ctx = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.load(tx, tenantId, branchId, packId, itemId));
    const drugIds = ctx.vaccine.products.filter((p) => p.drug.isActive).map((p) => p.drugId);
    const prices = drugIds.length === 0 ? {} : await this.pricing.getDrugBaseUnitPrices(tenantId, getVietnamDateString(), drugIds);
    return this.decide(ctx, prices, toDrugId, includeLater).preview;
  }

  async change(tenantId: string, branchId: string, actorId: string, packId: string, itemId: string, dto: ChangeVaccinePackProductRequest, meta: RequestMeta): Promise<ChangeVaccinePackProductResponse> {
    const prices = await this.pricing.getDrugBaseUnitPrices(tenantId, getVietnamDateString(), [dto.toDrugId]);
    const { vaccinePackHoldDays } = await this.patientPacks.vaccinationSettings(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const ctx = await this.load(tx, tenantId, branchId, packId, itemId);
      if (ctx.row.version !== dto.version) throw new ConcurrentModificationError();
      const { preview, lines } = this.decide(ctx, prices, dto.toDrugId, dto.includeLater);
      if (preview.blockedReason !== null) throw new BadRequestException(preview.blockedReason);
      if (lines.length === 0) throw new BadRequestException('Sản phẩm mới không thuộc vắc-xin này, đã ngừng dùng hoặc chưa có giá bán.');
      if (!ctx.row.patientId) throw new VaccinePackStateError();
      if ((await this.packs.bumpPaidVersion(tx, tenantId, branchId, packId, dto.version, actorId)) === 0) throw new ConcurrentModificationError();

      const now = new Date();
      const toProduct = ctx.vaccine.products.find((p) => p.drugId === dto.toDrugId)!.drug;
      const invoiceLines: { changeId: string; code: string; name: string; amount: bigint }[] = [];
      const created: { changeId: string; itemId: string; diffAmount: number; status: string }[] = [];
      for (const line of lines) {
        const charged = line.diffAmount > 0;
        const { id: changeId } = await this.packs.createChange(tx, tenantId, actorId, {
          packId,
          itemId: line.key,
          fromDrugId: line.fromDrugId,
          toDrugId: dto.toDrugId,
          fromUnitPrice: BigInt(line.fromUnitPrice),
          toUnitPrice: BigInt(line.toUnitPrice),
          status: charged ? 'PENDING_PAYMENT' : 'APPLIED',
          reason: dto.reason,
          appliedAt: charged ? null : now,
        });
        created.push({ changeId, itemId: line.key, diffAmount: line.diffAmount, status: charged ? 'PENDING_PAYMENT' : 'APPLIED' });
        if (charged) {
          const fromName = ctx.row.items.find((i) => i.id === line.key)?.drug?.name ?? '';
          invoiceLines.push({
            changeId,
            code: ctx.row.packNo,
            name: `${ctx.vaccine.name} ${line.doseNo}/${ctx.doseCounts.get(ctx.vaccine.id) ?? line.doseNo}: ${fromName} → ${toProduct.name}`,
            amount: BigInt(line.diffAmount),
          });
        } else {
          const unitPrice = BigInt(vaccinePackPaidUnitPrice(line.fromUnitPrice, line.toUnitPrice));
          if ((await this.packs.applyItemProduct(tx, tenantId, line.key, line.fromDrugId, dto.toDrugId, unitPrice, actorId)) === 0) throw new ConcurrentModificationError();
        }
      }
      const invoice = invoiceLines.length > 0 ? await this.invoices.createVaccinePackChangeInvoice(tx, tenantId, actorId, { branchId, patientId: ctx.row.patientId, lines: invoiceLines }) : null;

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'vaccine_pack.product_change_requested',
        entityType: 'vaccine_pack',
        entityId: packId,
        afterJson: { toDrugId: dto.toDrugId, changes: created, chargeAmount: preview.chargeAmount, invoiceId: invoice?.id ?? null, reason: dto.reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return { pack: await this.patientPacks.loadPatientPack(tx, tenantId, branchId, packId, vaccinePackHoldDays), invoiceId: invoice?.id ?? null };
    });
  }

  /** "Huỷ đổi": huỷ lần đổi đang chờ thu thêm của mũi, cùng các mũi chung phiếu thu thêm và phiếu đó (phiếu đã thu thì 409). */
  async cancel(tenantId: string, branchId: string, actorId: string, packId: string, itemId: string, dto: CancelVaccinePackChangeRequest, meta: RequestMeta): Promise<PatientVaccinePack> {
    const { vaccinePackHoldDays } = await this.patientPacks.vaccinationSettings(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const row = await this.packs.findSaleDetail(tx, tenantId, branchId, packId);
      if (!row) throw new NotFoundException('Không tìm thấy gói tiêm này ở chi nhánh đang làm việc.');
      if (!row.items.some((i) => i.id === itemId)) throw new NotFoundException('Không tìm thấy mũi này trong gói.');
      if (row.status !== 'PAID') throw new VaccinePackStateError();
      if (row.version !== dto.version) throw new ConcurrentModificationError();
      const pending = await this.packs.findPendingChangeOfItem(tx, tenantId, packId, itemId);
      if (!pending) throw new BadRequestException('Mũi này không có lần đổi đang chờ thu thêm.');
      const invoice = await this.invoices.findVaccinePackChangeInvoice(tx, tenantId, pending.id);
      if (!invoice || invoice.status !== 'UNPAID') throw new VaccinePackStateError();
      if ((await this.packs.bumpPaidVersion(tx, tenantId, branchId, packId, dto.version, actorId)) === 0) throw new ConcurrentModificationError();
      if ((await this.invoices.cancelVaccinePackChangeInvoice(tx, tenantId, actorId, invoice.id)) === 0) throw new VaccinePackStateError();
      const cancelled = await this.packs.cancelPendingChanges(tx, tenantId, { ids: invoice.changeIds }, { source: 'MANUAL', by: actorId, reason: dto.reason, at: new Date() }, actorId);
      if (cancelled !== invoice.changeIds.length) throw new VaccinePackStateError();
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'vaccine_pack.product_change_cancelled',
        entityType: 'vaccine_pack',
        entityId: packId,
        afterJson: { changeIds: invoice.changeIds, invoiceId: invoice.id, reason: dto.reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return this.patientPacks.loadPatientPack(tx, tenantId, branchId, packId, vaccinePackHoldDays);
    });
  }

  // ---------- nội bộ ----------

  private async load(tx: Prisma.TransactionClient, tenantId: string, branchId: string, packId: string, itemId: string): Promise<ChangeContext> {
    const row = await this.packs.findSaleDetail(tx, tenantId, branchId, packId);
    if (!row) throw new NotFoundException('Không tìm thấy gói tiêm này ở chi nhánh đang làm việc.');
    const target = row.items.find((i) => i.id === itemId);
    if (!target) throw new NotFoundException('Không tìm thấy mũi này trong gói.');
    const vaccine = await this.vaccines.findById(tx, tenantId, target.vaccineId);
    if (!vaccine) throw new NotFoundException('Vắc-xin của mũi này không còn trong danh mục.');
    const rules = await this.packs.findDoseRules(tx, tenantId, [target.vaccineId]);
    const changes = await this.packs.listChangesForPacks(tx, tenantId, [packId]);
    const orderedItemIds = await this.vaccinationOrders.findOrderedPackItemIds(tx, tenantId, row.items.map((i) => i.id));
    return { row, target, vaccine, doseCounts: doseCountsOf(rules), pendingItemIds: new Set(changes.filter((c) => c.status === 'PENDING_PAYMENT').map((c) => c.itemId)), orderedItemIds };
  }

  /** Lý do chặn (câu tiếng Việt) → sản phẩm chọn được → các dòng chênh (luật thuần ở core). */
  private decide(ctx: ChangeContext, prices: Record<string, number | null>, toDrugId: string | undefined, includeLater: boolean): ChangeDecision {
    const { row, target, vaccine, doseCounts, pendingItemIds, orderedItemIds } = ctx;
    const doseCount = doseCounts.get(vaccine.id) ?? target.doseNo;
    const currentProduct: VaccinePackProduct | null = target.drug
      ? {
          drugId: target.drug.id,
          name: target.drug.name,
          manufacturerCode: target.drug.manufacturerCode,
          countryOfOrigin: target.drug.countryOfOrigin,
          isActive: target.drug.isActive,
          unitPrice: target.unitPrice === null ? null : Number(target.unitPrice),
        }
      : null;
    const products: VaccinePackProduct[] = vaccine.products
      .filter((p) => p.drug.isActive && p.drugId !== target.drugId && prices[p.drugId] != null)
      .map((p) => ({ drugId: p.drugId, name: p.drug.name, manufacturerCode: p.drug.manufacturerCode, countryOfOrigin: p.drug.countryOfOrigin, isActive: true, unitPrice: prices[p.drugId]! }));
    const changeItems = row.items.map((i) => ({
      key: i.id,
      vaccineId: i.vaccineId,
      doseNo: i.doseNo,
      drugId: i.drugId,
      unitPrice: i.unitPrice === null ? null : Number(i.unitPrice),
      // Mũi đã chỉ định coi như "đang khoá": không kéo theo khi đổi các mũi sau.
      hasPendingChange: pendingItemIds.has(i.id) || orderedItemIds.has(i.id),
    }));
    const laterDoses = changeItems
      .filter((i) => i.vaccineId === target.vaccineId && i.doseNo > target.doseNo && !i.hasPendingChange && i.drugId !== null && i.unitPrice !== null && i.drugId !== toDrugId)
      .sort((a, b) => a.doseNo - b.doseNo)
      .map((i) => ({ doseNo: i.doseNo, doseCount }));
    const base: VaccinePackChangePreview = {
      blockedReason: null,
      vaccineName: vaccine.name,
      doseNo: target.doseNo,
      doseCount,
      packName: row.name,
      currentProduct,
      currentUnitPrice: target.unitPrice === null ? null : Number(target.unitPrice),
      products,
      laterDoses,
      lines: [],
      chargeAmount: 0,
    };
    const blocked = (reason: string): ChangeDecision => ({ preview: { ...base, blockedReason: reason }, lines: [] });

    if (row.status !== 'PAID') return blocked('Chỉ đổi sản phẩm được cho gói đã thanh toán.');
    const expiresOn = row.expiresOn ? toDateOnly(row.expiresOn) : null;
    if (expiresOn && expiresOn < getVietnamDateString()) return blocked(`Gói đã hết hạn dùng từ ${vnDate(expiresOn)}, không đổi sản phẩm được.`);
    if (pendingItemIds.has(target.id)) return blocked('Mũi này đang chờ thu thêm cho lần đổi trước. Thu tiền hoặc huỷ đổi trước.');
    if (orderedItemIds.has(target.id)) return blocked('Mũi này đã được bác sĩ chỉ định tiêm, không đổi sản phẩm được. Huỷ chỉ định trước nếu cần đổi.');
    if (!target.drugId || target.unitPrice === null) return blocked('Mũi này chưa có sản phẩm, không đổi được.');
    if (!toDrugId && products.length === 0) return blocked('Vắc-xin này không có sản phẩm khác đang có giá bán.');
    if (!toDrugId) return { preview: base, lines: [] };

    const product = products.find((p) => p.drugId === toDrugId);
    if (!product) return { preview: base, lines: [] };
    const plan = planVaccinePackProductChange({ items: changeItems, targetKey: target.id, toDrugId, toUnitPrice: product.unitPrice!, includeLater });
    if (!plan.ok) {
      return blocked(plan.reason === 'SAME_PRODUCT' ? 'Mũi này đang dùng đúng sản phẩm đã chọn.' : plan.reason === 'PENDING' ? 'Mũi này đang chờ thu thêm cho lần đổi trước.' : 'Mũi này chưa có sản phẩm, không đổi được.');
    }
    return {
      preview: {
        ...base,
        lines: plan.lines.map((l) => ({ itemId: l.key, doseNo: l.doseNo, doseCount, fromUnitPrice: l.fromUnitPrice, toUnitPrice: l.toUnitPrice, diffAmount: l.diffAmount })),
        chargeAmount: plan.chargeAmount,
      },
      lines: plan.lines,
    };
  }
}
