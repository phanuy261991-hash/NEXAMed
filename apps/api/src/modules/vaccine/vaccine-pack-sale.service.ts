import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import {
  addDaysToDateString,
  computeVaccinePackPrice,
  ConcurrentModificationError,
  getVietnamDateString,
  isVaccinePackCustomized,
  planVaccinePackDates,
  PRICING_PORT,
  resolveVaccinePackPricing,
  VaccinePackStateError,
  vietnamDayRange,
  type PricingPort,
  type VaccinePackScheduleItem,
} from '@nexamed/core';
import {
  calculateAgeYears,
  createPatientFieldsSchema,
  VACCINE_PACK_AUTO_CANCEL_DAYS_DEFAULT,
  type CancelVaccinePackRequest,
  type CreateVaccinePackRequest,
  type DoseAgeBound,
  type ListVaccinePacksQuery,
  type ListVaccinePacksResponse,
  type ListVaccinePackTemplatesResponse,
  type PatientGender,
  type UpdateVaccinePackRequest,
  type VaccineIntervalUnit,
  type VaccinePackBuyerInfo,
  type VaccinePackDetail,
  type VaccinePackListItem,
  type VaccinePackOtherDosesResponse,
  type VaccinePackPricingMode,
  type VaccinePackStatus,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { InvoiceRepository } from '../billing/invoice.repository';
import { BusinessCodeService } from '../clinic/business-code.service';
import { PatientService } from '../patient/patient.service';
import { VaccineRepository, type VaccineWithDoses } from './vaccine.repository';
import { VaccinePackTemplateRepository, type VaccinePackTemplateWithItems } from './vaccine-pack-template.repository';
import { VaccinePackTemplateService } from './vaccine-pack-template.service';
import { VaccinePackRepository, type VaccinePackItemData, type VaccinePackListRow, type VaccinePackSaleData, type VaccinePackSaleRow } from './vaccine-pack.repository';

/** Cột DATE ↔ `YYYY-MM-DD` (Prisma đọc/ghi DATE dưới dạng nửa đêm UTC). */
const toDateOnly = (date: Date): string => date.toISOString().slice(0, 10);
const fromDateOnly = (date: string): Date => new Date(`${date}T00:00:00.000Z`);
const ADULT_AGE = 18;

type SaveRequest = CreateVaccinePackRequest | UpdateVaccinePackRequest;
type PatientRow = NonNullable<VaccinePackSaleRow['patient']>;

/** Gói + mũi đã tính xong (giá, ngày dự kiến, khác mẫu) — sẵn để ghi. */
interface ComputedPack {
  data: VaccinePackSaleData;
  items: VaccinePackItemData[];
}

function buyerOf(row: { patient: PatientRow | null } & Pick<VaccinePackSaleRow, 'buyerFullName' | 'buyerDob' | 'buyerGender' | 'buyerGuardianName' | 'buyerPhone'>): Omit<VaccinePackBuyerInfo, 'latestWeightGram'> {
  if (row.patient) {
    return {
      patientId: row.patient.id,
      patientCode: row.patient.patientCode,
      fullName: row.patient.fullName,
      dob: toDateOnly(row.patient.dob),
      gender: row.patient.gender as PatientGender,
      phone: row.patient.phone,
      guardianName: row.patient.relativeFullName,
    };
  }
  return {
    patientId: null,
    patientCode: null,
    fullName: row.buyerFullName ?? '',
    dob: row.buyerDob ? toDateOnly(row.buyerDob) : '',
    gender: (row.buyerGender ?? 'other') as PatientGender,
    phone: row.buyerPhone,
    guardianName: row.buyerGuardianName,
  };
}

/** Ngày tự huỷ (nháp: tính từ lần lưu cuối; chờ thu: từ lúc chốt) — job tự huỷ và số ngày cấu hình được làm ở mục 6. */
function autoCancelOnOf(row: { status: string; updatedAt: Date; confirmedAt: Date | null }): string | null {
  const base = row.status === 'DRAFT' ? row.updatedAt : row.status === 'PENDING_PAYMENT' ? row.confirmedAt : null;
  return base ? addDaysToDateString(getVietnamDateString(base), VACCINE_PACK_AUTO_CANCEL_DAYS_DEFAULT) : null;
}

function invoiceOf(row: { invoiceLines: { invoice: { id: string; invoiceNo: string; status: string } }[] }): { invoiceId: string | null; invoiceNo: string | null } {
  const invoice = row.invoiceLines[0]?.invoice;
  return { invoiceId: invoice?.id ?? null, invoiceNo: invoice?.invoiceNo ?? null };
}

/** Tóm tắt để ghi nhật ký — KHÔNG có họ tên/SĐT người mua. */
function snapshot(computed: ComputedPack): Prisma.InputJsonValue {
  const d = computed.data;
  return {
    templateId: d.templateId,
    patientId: d.patientId,
    isCustomized: d.isCustomized,
    extraDiscountPercent: d.extraDiscountPercent,
    subtotalAmount: Number(d.subtotalAmount),
    totalAmount: Number(d.totalAmount),
    items: computed.items.map((i) => ({ vaccineId: i.vaccineId, doseNo: i.doseNo, drugId: i.drugId, unitPrice: i.unitPrice === null ? null : Number(i.unitPrice) })),
  };
}

/**
 * BÁN gói tiêm (docs/DECISIONS.md #341 lát 3b mục 5a, mockup H/H2/H3/L). Dữ liệu THEO CHI NHÁNH bán: mọi đọc/ghi lọc chi nhánh đang làm việc (chi nhánh khác → 404).
 * Giá và ngày dự kiến giao diện tự tính cho tức thì; máy chủ TÍNH LẠI chính thức ở đây khi lưu (giá hôm nay, ngày bắt đầu = hôm nay) và lúc thu (`VaccinePackPaymentService`).
 * Một request = MỘT transaction: giá (PRICING_PORT) và công tắc CCCD đọc TRƯỚC khi mở transaction.
 */
@Injectable()
export class VaccinePackSaleService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly packs: VaccinePackRepository,
    private readonly templates: VaccinePackTemplateRepository,
    private readonly templateService: VaccinePackTemplateService,
    private readonly vaccines: VaccineRepository,
    private readonly invoices: InvoiceRepository,
    private readonly businessCodes: BusinessCodeService,
    private readonly patientService: PatientService,
    private readonly configService: ConfigService,
    @Inject(PRICING_PORT) private readonly pricing: PricingPort,
  ) {}

  /**
   * Gói mẫu + danh mục vắc-xin kèm giá hôm nay (màn Tư vấn). Trả cả gói mẫu đang tạm tắt (cờ `isActive`) để mở lại nháp lập từ gói đó vẫn tính được dòng khác mẫu;
   * ô chọn gói mẫu ở giao diện chỉ liệt kê gói đang dùng, máy chủ chặn bán gói mẫu tạm tắt.
   */
  catalog(tenantId: string): Promise<ListVaccinePackTemplatesResponse> {
    return this.templateService.list(tenantId);
  }

  async list(tenantId: string, branchId: string, query: ListVaccinePacksQuery): Promise<ListVaccinePacksResponse> {
    const { startUtc, endUtc } = vietnamDayRange(getVietnamDateString());
    const { rows, pending, soldToday, names } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rows = await this.packs.listForSale(tx, tenantId, branchId, { tab: query.tab, q: query.q, dayStart: startUtc, dayEnd: endUtc });
      return {
        rows,
        pending: await this.packs.countForSale(tx, tenantId, branchId, 'pending', startUtc, endUtc),
        soldToday: await this.packs.countForSale(tx, tenantId, branchId, 'sold_today', startUtc, endUtc),
        names: await this.packs.findUserNames(tx, tenantId, rows.map((r) => r.createdBy)),
      };
    });
    return { items: rows.map((r) => this.toListItem(r, names)), counts: { pending, soldToday } };
  }

  async get(tenantId: string, branchId: string, id: string): Promise<VaccinePackDetail> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.loadDetail(tx, tenantId, branchId, id));
  }

  /** Mũi của các gói khác còn hiệu lực của người mua — cảnh báo "Đã có trong gói …". Hồ sơ dùng chung cả công ty nên không lọc chi nhánh. */
  async otherDoses(tenantId: string, patientId: string, excludePackId?: string): Promise<VaccinePackOtherDosesResponse> {
    const today = fromDateOnly(getVietnamDateString());
    const { packs, latestWeightGram } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({
      packs: await this.packs.listActiveDosesOfPatient(tx, tenantId, patientId, today, excludePackId),
      latestWeightGram: await this.packs.findLatestWeightGram(tx, tenantId, patientId),
    }));
    const items: VaccinePackOtherDosesResponse['items'] = [];
    for (const pack of packs) {
      const counts = new Map<string, number>();
      for (const item of pack.items) counts.set(item.vaccineId, (counts.get(item.vaccineId) ?? 0) + 1);
      for (const [vaccineId, doseCount] of counts) items.push({ packId: pack.id, packNo: pack.packNo, name: pack.name, vaccineId, doseCount });
    }
    return { items, latestWeightGram };
  }

  async create(tenantId: string, branchId: string, actorId: string, dto: CreateVaccinePackRequest, meta: RequestMeta): Promise<VaccinePackDetail> {
    const prices = await this.pricesFor(tenantId, dto);
    if (dto.confirm && dto.buyer.kind === 'NEW') await this.assertNewBuyerAllowed(tenantId, dto.buyer.dob);
    const encryptionKey = this.configService.getOrThrow<string>('ENCRYPTION_KEY');

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const template = await this.requireTemplate(tx, tenantId, dto.templateId, { mustBeActive: true });
      const computed = await this.compute(tx, tenantId, template, dto, prices);
      const packNo = await this.businessCodes.generate(tx, tenantId, actorId, 'VACCINE_PACK', new Date());
      const { id } = await this.packs.createForSale(tx, tenantId, branchId, actorId, packNo, computed.data);
      await this.packs.replaceItems(tx, tenantId, id, actorId, computed.items);
      await writeAuditLog(tx, tenantId, { actorId, action: 'vaccine_pack.draft_saved', entityType: 'vaccine_pack', entityId: id, afterJson: snapshot(computed), ip: meta.ip, userAgent: meta.userAgent });
      await this.auditExtraDiscount(tx, tenantId, actorId, id, 0, computed, meta);
      if (dto.confirm) await this.confirm(tx, tenantId, branchId, actorId, id, packNo, dto, computed, encryptionKey, meta);
      return this.loadDetail(tx, tenantId, branchId, id);
    });
  }

  /** Sửa nháp (lưu nháp lại hoặc chốt) hoặc sửa gói "Chờ thanh toán" (hoá đơn chờ thu cập nhật theo). */
  async update(tenantId: string, branchId: string, actorId: string, id: string, dto: UpdateVaccinePackRequest, meta: RequestMeta): Promise<VaccinePackDetail> {
    const prices = await this.pricesFor(tenantId, dto);
    if (dto.confirm && dto.buyer.kind === 'NEW') await this.assertNewBuyerAllowed(tenantId, dto.buyer.dob);
    const encryptionKey = this.configService.getOrThrow<string>('ENCRYPTION_KEY');

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.requirePack(tx, tenantId, branchId, id);
      if (existing.status !== 'DRAFT' && existing.status !== 'PENDING_PAYMENT') throw new VaccinePackStateError();
      if (existing.version !== dto.version) throw new ConcurrentModificationError();
      const isPending = existing.status === 'PENDING_PAYMENT';
      if (isPending && (dto.buyer.kind !== 'PATIENT' || dto.buyer.patientId !== existing.patientId)) {
        throw new BadRequestException('Gói đã chốt không đổi được người mua. Huỷ gói này rồi tư vấn gói mới.');
      }
      if (isPending && dto.templateId !== existing.templateId) throw new BadRequestException('Gói đã chốt không đổi được gói mẫu. Huỷ gói này rồi tư vấn gói mới.');

      // Gói mẫu đã tạm tắt sau khi lưu nháp vẫn sửa được gói đang có; chỉ chặn khi đổi sang một mẫu khác đang tắt.
      const template = await this.requireTemplate(tx, tenantId, dto.templateId, { mustBeActive: dto.templateId !== existing.templateId });
      const computed = await this.compute(tx, tenantId, template, { ...dto, confirm: dto.confirm || isPending }, prices);
      if ((await this.packs.updateForSale(tx, tenantId, branchId, id, dto.version, actorId, computed.data)) === 0) throw new ConcurrentModificationError();
      await this.packs.replaceItems(tx, tenantId, id, actorId, computed.items);
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: isPending ? 'vaccine_pack.updated' : 'vaccine_pack.draft_saved',
        entityType: 'vaccine_pack',
        entityId: id,
        beforeJson: { extraDiscountPercent: existing.extraDiscountPercent, totalAmount: Number(existing.totalAmount) },
        afterJson: snapshot(computed),
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      await this.auditExtraDiscount(tx, tenantId, actorId, id, existing.extraDiscountPercent, computed, meta);
      if (isPending) {
        // Thu ngân đã thu / đã huỷ hoá đơn trong lúc sửa → 409, cả lần sửa lùi theo.
        if ((await this.invoices.updateVaccinePackInvoice(tx, tenantId, actorId, id, { name: computed.data.name, totalAmount: computed.data.totalAmount })) === 0) throw new VaccinePackStateError();
      } else if (dto.confirm) {
        await this.confirm(tx, tenantId, branchId, actorId, id, existing.packNo, dto, computed, encryptionKey, meta);
      }
      return this.loadDetail(tx, tenantId, branchId, id);
    });
  }

  /** Huỷ nháp / gói chờ thu (bắt buộc lý do); gói chờ thu thì hoá đơn chờ thu cũng huỷ. */
  async cancel(tenantId: string, branchId: string, actorId: string, id: string, dto: CancelVaccinePackRequest, meta: RequestMeta): Promise<VaccinePackDetail> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.requirePack(tx, tenantId, branchId, id);
      if (existing.status !== 'DRAFT' && existing.status !== 'PENDING_PAYMENT') throw new VaccinePackStateError();
      if (existing.version !== dto.version) throw new ConcurrentModificationError();
      if ((await this.packs.cancelManual(tx, tenantId, branchId, id, dto.version, actorId, dto.reason, new Date())) === 0) throw new ConcurrentModificationError();
      if (existing.status === 'PENDING_PAYMENT' && (await this.invoices.cancelVaccinePackInvoice(tx, tenantId, actorId, id)) === 0) throw new VaccinePackStateError();
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'vaccine_pack.cancelled',
        entityType: 'vaccine_pack',
        entityId: id,
        beforeJson: { status: existing.status },
        afterJson: { status: 'CANCELLED', reason: dto.reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return this.loadDetail(tx, tenantId, branchId, id);
    });
  }

  // ---------- nội bộ ----------

  /** Giá hôm nay của các sản phẩm đã chọn — port tự mở transaction nên gọi TRƯỚC transaction ghi. */
  private async pricesFor(tenantId: string, dto: SaveRequest): Promise<Record<string, number | null>> {
    const drugIds = [...new Set(dto.items.map((i) => i.drugId).filter((d): d is string => d !== null))];
    return drugIds.length === 0 ? {} : this.pricing.getDrugBaseUnitPrices(tenantId, getVietnamDateString(), drugIds);
  }

  /** Khách mới từ 18 tuổi khi công ty bắt buộc CCCD: không tạo hồ sơ từ màn này (thiếu CCCD) — đề nghị chọn "Đã có hồ sơ". */
  private async assertNewBuyerAllowed(tenantId: string, dob: string): Promise<void> {
    if (calculateAgeYears(dob) >= ADULT_AGE && (await this.patientService.isAdultNationalIdRequired(tenantId))) {
      throw new BadRequestException('Người mua từ 18 tuổi cần CCCD. Tạo hồ sơ ở màn Bệnh nhân rồi chọn "Đã có hồ sơ".');
    }
  }

  /** Kiểm mũi/sản phẩm, tính giá + ngày dự kiến chính thức. Sai → 400 kèm số dòng, không ghi gì. */
  private async compute(
    tx: Prisma.TransactionClient,
    tenantId: string,
    template: VaccinePackTemplateWithItems,
    dto: SaveRequest,
    prices: Record<string, number | null>,
  ): Promise<ComputedPack> {
    const today = getVietnamDateString();
    let buyer: Pick<VaccinePackSaleData, 'patientId' | 'buyerFullName' | 'buyerDob' | 'buyerGender' | 'buyerGuardianName' | 'buyerPhone'>;
    let dob: string;
    if (dto.buyer.kind === 'PATIENT') {
      const patient = await this.packs.findBuyerPatient(tx, tenantId, dto.buyer.patientId);
      if (!patient) throw new BadRequestException('Không tìm thấy hồ sơ người mua. Chọn lại bệnh nhân.');
      buyer = { patientId: patient.id, buyerFullName: null, buyerDob: null, buyerGender: null, buyerGuardianName: null, buyerPhone: null };
      dob = toDateOnly(patient.dob);
    } else {
      if (dto.buyer.dob > today) throw new BadRequestException('Ngày sinh người mua không được sau hôm nay.');
      buyer = { patientId: null, buyerFullName: dto.buyer.fullName, buyerDob: fromDateOnly(dto.buyer.dob), buyerGender: dto.buyer.gender, buyerGuardianName: dto.buyer.guardianName, buyerPhone: dto.buyer.phone };
      dob = dto.buyer.dob;
    }

    if (dto.extraDiscountPercent > template.maxExtraDiscountPercent) {
      throw new BadRequestException(`Gói mẫu này chỉ cho hạ thêm tối đa ${template.maxExtraDiscountPercent}%.`);
    }

    const vaccines = await this.vaccines.findManyByIds(tx, tenantId, dto.items.map((i) => i.vaccineId));
    const vaccineById = new Map<string, VaccineWithDoses>(vaccines.map((v) => [v.id, v]));
    const templateDrugOf = new Map(template.items.map((t) => [`${t.vaccineId}#${t.doseNo}`, t.defaultDrugId]));

    const scheduleItems: VaccinePackScheduleItem[] = [];
    const unitPrices: (number | null)[] = [];
    dto.items.forEach((item, index) => {
      const line = `Dòng ${index + 1}`;
      const vaccine = vaccineById.get(item.vaccineId);
      if (!vaccine) throw new BadRequestException(`${line}: vắc-xin không còn trong danh mục.`);
      const dose = vaccine.doses.find((d) => d.doseNo === item.doseNo);
      if (!dose) throw new BadRequestException(`${line}: mũi ${item.doseNo} không có trong lịch của ${vaccine.name}.`);
      const product = item.drugId ? vaccine.products.find((p) => p.drugId === item.drugId) : undefined;
      if (item.drugId && !product) throw new BadRequestException(`${line}: sản phẩm không thuộc vắc-xin ${vaccine.name}.`);
      const price = item.drugId ? (prices[item.drugId] ?? null) : null;
      if (dto.confirm) {
        if (!product) throw new BadRequestException(`${line}: chọn sản phẩm cho ${vaccine.name} trước khi chốt gói.`);
        if (!product.drug.isActive) throw new BadRequestException(`${line}: sản phẩm ${product.drug.name} đã ngừng dùng, chọn sản phẩm khác.`);
        if (price === null) throw new BadRequestException(`${line}: sản phẩm ${product.drug.name} chưa có giá bán.`);
      }
      unitPrices.push(price);
      scheduleItems.push({
        key: String(index),
        vaccineId: item.vaccineId,
        doseNo: item.doseNo,
        minAge: { value: dose.minAgeValue, unit: dose.minAgeUnit as DoseAgeBound['unit'] },
        minInterval: dose.minIntervalValue !== null && dose.minIntervalUnit !== null ? { value: dose.minIntervalValue, unit: dose.minIntervalUnit as VaccineIntervalUnit } : null,
        manualDate: item.manualPlannedDate,
      });
    });

    const isCustomized = isVaccinePackCustomized(template.items, dto.items);
    const pricing = resolveVaccinePackPricing(
      { pricingMode: template.pricingMode as VaccinePackPricingMode, discountPercent: template.discountPercent, fixedPrice: template.fixedPrice === null ? null : Number(template.fixedPrice) },
      isCustomized,
    );
    if (dto.confirm && pricing.pricingMode === 'FIXED' && pricing.fixedPrice === null) throw new BadRequestException('Gói mẫu chưa nhập giá cố định — sửa gói mẫu trước khi chốt.');
    const price = computeVaccinePackPrice({ ...pricing, extraDiscountPercent: dto.extraDiscountPercent, unitPrices });
    const planned = planVaccinePackDates({ dob, startDate: today, items: scheduleItems });

    return {
      data: {
        ...buyer,
        templateId: template.id,
        name: template.name,
        isCustomized,
        pricingMode: pricing.pricingMode,
        discountPercent: pricing.discountPercent,
        maxExtraDiscountPercent: template.maxExtraDiscountPercent,
        extraDiscountPercent: dto.extraDiscountPercent,
        subtotalAmount: BigInt(price.subtotal),
        basePriceAmount: BigInt(price.basePrice),
        extraDiscountAmount: BigInt(price.extraDiscountAmount),
        totalAmount: BigInt(price.total),
        validityMonths: template.validityMonths,
      },
      items: dto.items.map((item, index) => {
        const key = `${item.vaccineId}#${item.doseNo}`;
        const fromTemplate = templateDrugOf.has(key);
        const plan = planned.get(String(index));
        const unitPrice = unitPrices[index] ?? null;
        return {
          vaccineId: item.vaccineId,
          doseNo: item.doseNo,
          drugId: item.drugId,
          unitPrice: unitPrice === null ? null : BigInt(unitPrice),
          fromTemplate,
          templateDrugId: fromTemplate ? (templateDrugOf.get(key) ?? null) : null,
          plannedDate: plan ? fromDateOnly(plan.date) : null,
          plannedDateIsManual: plan?.isManual ?? false,
        };
      }),
    };
  }

  /** Chốt gói: khách mới thì tạo hồ sơ (cùng luật form thêm hồ sơ), gói → "Chờ thanh toán", tạo hoá đơn chờ thu ở chi nhánh bán. */
  private async confirm(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    actorId: string,
    id: string,
    packNo: string,
    dto: SaveRequest,
    computed: ComputedPack,
    encryptionKey: string,
    meta: RequestMeta,
  ): Promise<void> {
    let patientId = computed.data.patientId;
    if (dto.buyer.kind === 'NEW') {
      const patientDto = createPatientFieldsSchema.parse({
        fullName: dto.buyer.fullName,
        dob: dto.buyer.dob,
        gender: dto.buyer.gender,
        phone: dto.buyer.phone,
        relativeFullName: dto.buyer.guardianName,
        relativePhone: dto.buyer.phone,
      });
      const patient = await this.patientService.createInTx(tx, tenantId, actorId, patientDto, meta, encryptionKey);
      patientId = patient.id;
      const data: VaccinePackSaleData = { ...computed.data, patientId, buyerFullName: null, buyerDob: null, buyerGender: null, buyerGuardianName: null, buyerPhone: null };
      const current = await this.requirePack(tx, tenantId, branchId, id);
      if ((await this.packs.updateForSale(tx, tenantId, branchId, id, current.version, actorId, data)) === 0) throw new ConcurrentModificationError();
    }
    if (!patientId) throw new VaccinePackStateError();
    if ((await this.packs.markConfirmed(tx, tenantId, id, actorId, new Date())) === 0) throw new VaccinePackStateError();
    await this.invoices.createVaccinePackInvoice(tx, tenantId, actorId, { id, branchId, patientId, packNo, name: computed.data.name, totalAmount: computed.data.totalAmount });
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'vaccine_pack.confirmed',
      entityType: 'vaccine_pack',
      entityId: id,
      afterJson: { status: 'PENDING_PAYMENT', patientId, totalAmount: Number(computed.data.totalAmount) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  /** Mỗi lần mức hạ thêm thay đổi ghi một dòng nhật ký riêng (ai hạ, hạ bao nhiêu). */
  private async auditExtraDiscount(tx: Prisma.TransactionClient, tenantId: string, actorId: string, id: string, before: number, computed: ComputedPack, meta: RequestMeta): Promise<void> {
    const after = computed.data.extraDiscountPercent;
    if (after === before) return;
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'vaccine_pack.extra_discount',
      entityType: 'vaccine_pack',
      entityId: id,
      beforeJson: { extraDiscountPercent: before },
      afterJson: { extraDiscountPercent: after, extraDiscountAmount: Number(computed.data.extraDiscountAmount), totalAmount: Number(computed.data.totalAmount) },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  private async requireTemplate(tx: Prisma.TransactionClient, tenantId: string, id: string, opts: { mustBeActive: boolean }): Promise<VaccinePackTemplateWithItems> {
    const template = await this.templates.findById(tx, tenantId, id);
    if (!template) throw new BadRequestException('Không tìm thấy gói mẫu đã chọn.');
    if (opts.mustBeActive && !template.isActive) throw new BadRequestException('Gói mẫu này đang tạm tắt, chọn gói mẫu khác.');
    return template;
  }

  /** Gói của chi nhánh khác / công ty khác → 404, không lộ sự tồn tại. */
  private async requirePack(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string): Promise<VaccinePackSaleRow> {
    const row = await this.packs.findSaleDetail(tx, tenantId, branchId, id);
    if (!row) throw new NotFoundException('Không tìm thấy gói tiêm này ở chi nhánh đang làm việc.');
    return row;
  }

  private async loadDetail(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string): Promise<VaccinePackDetail> {
    const row = await this.requirePack(tx, tenantId, branchId, id);
    const doseCounts = new Map<string, number>();
    for (const rule of await this.packs.findDoseRules(tx, tenantId, [...new Set(row.items.map((i) => i.vaccineId))])) {
      doseCounts.set(rule.vaccineId, (doseCounts.get(rule.vaccineId) ?? 0) + 1);
    }
    const names = await this.packs.findUserNames(tx, tenantId, [row.createdBy]);
    const latestWeightGram = row.patientId ? await this.packs.findLatestWeightGram(tx, tenantId, row.patientId) : null;
    return {
      id: row.id,
      packNo: row.packNo,
      status: row.status as VaccinePackStatus,
      branchName: row.branch.name,
      buyer: { ...buyerOf(row), latestWeightGram },
      templateId: row.templateId,
      name: row.name,
      isCustomized: row.isCustomized,
      pricingMode: row.pricingMode as VaccinePackPricingMode,
      discountPercent: row.discountPercent,
      maxExtraDiscountPercent: row.maxExtraDiscountPercent,
      extraDiscountPercent: row.extraDiscountPercent,
      subtotalAmount: Number(row.subtotalAmount),
      basePriceAmount: Number(row.basePriceAmount),
      extraDiscountAmount: Number(row.extraDiscountAmount),
      totalAmount: Number(row.totalAmount),
      validityMonths: row.validityMonths,
      sellerName: names.get(row.createdBy) ?? '',
      savedAt: row.updatedAt.toISOString(),
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      paidAt: row.paidAt?.toISOString() ?? null,
      expiresOn: row.expiresOn ? toDateOnly(row.expiresOn) : null,
      autoCancelOn: autoCancelOnOf(row),
      cancelledAt: row.cancelledAt?.toISOString() ?? null,
      cancelReason: row.cancelReason,
      ...invoiceOf(row),
      items: row.items.map((item) => ({
        id: item.id,
        vaccineId: item.vaccineId,
        vaccineName: item.vaccine.name,
        doseNo: item.doseNo,
        doseCount: doseCounts.get(item.vaccineId) ?? 0,
        drugId: item.drugId,
        product: item.drug
          ? { drugId: item.drug.id, name: item.drug.name, manufacturerCode: item.drug.manufacturerCode, countryOfOrigin: item.drug.countryOfOrigin, isActive: item.drug.isActive, unitPrice: item.unitPrice === null ? null : Number(item.unitPrice) }
          : null,
        unitPrice: item.unitPrice === null ? null : Number(item.unitPrice),
        fromTemplate: item.fromTemplate,
        differsFromTemplate: !item.fromTemplate || (item.templateDrugId !== null && item.drugId !== item.templateDrugId),
        plannedDate: item.plannedDate ? toDateOnly(item.plannedDate) : null,
        plannedDateIsManual: item.plannedDateIsManual,
      })),
      version: row.version,
    };
  }

  private toListItem(row: VaccinePackListRow, names: ReadonlyMap<string, string>): VaccinePackListItem {
    return {
      id: row.id,
      packNo: row.packNo,
      status: row.status as VaccinePackStatus,
      buyer: buyerOf(row),
      name: row.name,
      isCustomized: row.isCustomized,
      itemCount: row._count.items,
      totalAmount: Number(row.totalAmount),
      sellerName: names.get(row.createdBy) ?? '',
      savedAt: row.updatedAt.toISOString(),
      confirmedAt: row.confirmedAt?.toISOString() ?? null,
      paidAt: row.paidAt?.toISOString() ?? null,
      expiresOn: row.expiresOn ? toDateOnly(row.expiresOn) : null,
      autoCancelOn: autoCancelOnOf(row),
      ...invoiceOf(row),
      version: row.version,
    };
  }
}
