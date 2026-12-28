import { BadRequestException, ConflictException, forwardRef, Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  carryOverDispensed,
  CLINIC_CONFIG_READER_PORT,
  computeDiscountAmount,
  computeUnitConversion,
  ConcurrentModificationError,
  DOCTOR_DIRECTORY_PORT,
  getVietnamDateString,
  narcoticCourseDays,
  narcoticPickupTiming,
  PRICING_PORT,
  sortBatchesByFefo,
  StockIssueBatchExpiredError,
  StockIssueExceedsPrescribedQuantityError,
  StockIssueInsufficientStockError,
  StockIssueNotDraftError,
  StockIssueOtcRequiresNonPrescriptionDrugError,
  StockIssueVoidNotAllowedError,
  stripVietnameseDiacritics,
  type ClinicConfigReaderPort,
  type DoctorDirectoryPort,
  type NarcoticCourse,
  type PrescribedItem,
  type PricingPort,
  vietnamDayStartUtc,
  vietnamDayEndUtc,
} from '@nexamed/core';
import { formatPrescriptionDose, type MedicineLabelBatch, type MedicationGuide, type MedicineLabelItem, type MedicineLabelsResponse, type UsageTiming } from '@nexamed/shared';
import type {
  ApproveStockIssueRequest,
  CreateManualStockIssueRequest,
  CreateStockIssueRequest,
  DataScope,
  DispenseBatchOption,
  DispenseCourse,
  DispenseQueueItem,
  FreeTextPrescriptionLine,
  GetPrescriptionDispenseStatusResponse,
  ListDispenseQueueQuery,
  ListDispenseQueueResponse,
  ListStockIssuesQuery,
  ListStockIssuesResponse,
  ManualStockIssueType,
  PrescriptionDispenseLine,
  RejectStockIssueRequest,
  StockIssueDetail,
  StockIssueSummary,
  UpdateManualStockIssueRequest,
  VoidStockIssueRequest,
} from '@nexamed/shared';
import type { Prisma, StockIssue } from '@prisma/client';
import { encryptPii, tryDecryptPii } from '../../infrastructure/crypto/pii-encryption';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { assertWarehouseInScope, resolveActorDepartmentId } from '../../common/warehouse-scope.helper';
import type { RequestMeta } from '../../common/request-meta';
import type { DocumentBranchRef } from '../../common/document-branch-ref';
import { BusinessCodeService } from '../clinic/business-code.service';
import { DrugRepository, type DrugWithDetails } from '../drug/drug.repository';
import { WarehouseRepository } from '../drug/warehouse.repository';
import { PrescriptionRepository, composeDrugNames, loadIngredientCatalog, type PrescriptionWithItems } from '../encounter/prescription.repository';
import { signedNarcoticCourses, type SignedNarcoticSource } from '../encounter/signed-narcotic-courses';
import { DiagnosisRepository } from '../encounter/diagnosis.repository';
import { EncounterRepository } from '../encounter/encounter.repository';
import { InvoiceRepository } from '../billing/invoice.repository';
import { SupplierRepository } from '../drug/supplier.repository';
import { SupplierDebtService } from '../supplier-debt/supplier-debt.service';
import { ControlledDrugReturnRepository } from './controlled-drug-return.repository';
import { StockIssueRepository, type CreateStockIssueData, type StockIssueLineData, type StockIssueWithContext } from './stock-issue.repository';
import { StockReceiptRepository } from './stock-receipt.repository';
import { InventoryBatchRepository } from './inventory-batch.repository';
import { StockLedgerRepository } from './stock-ledger.repository';
import { StockBalanceRepository } from './stock-balance.repository';

/** Lô dùng được đến hết ngày hạn dùng (ngày Việt Nam). */
const isExpired = (expiryDate: Date | null, today: string): boolean => expiryDate !== null && expiryDate.toISOString().slice(0, 10) < today;

/** 3 loại phiếu xuất Nháp→Duyệt lập TAY ("Phiếu xuất kho mở rộng", docs/DECISIONS.md #170) — khác
 * `RETAIL_SALE` (1 bước) và `TRANSFER_OUT`/`COUNT_SHORTAGE` (tự sinh bởi hệ thống). */
const SUPPORTED_MANUAL_ISSUE_TYPES: readonly ManualStockIssueType[] = ['INTERNAL_ALLOCATION', 'RETURN_TO_SUPPLIER', 'WRITE_OFF'];

const MANUAL_ISSUE_TYPE_TO_LEDGER_REASON: Record<ManualStockIssueType, 'ISSUE_INTERNAL_ALLOCATION' | 'ISSUE_RETURN_TO_SUPPLIER' | 'ISSUE_WRITE_OFF'> = {
  INTERNAL_ALLOCATION: 'ISSUE_INTERNAL_ALLOCATION',
  RETURN_TO_SUPPLIER: 'ISSUE_RETURN_TO_SUPPLIER',
  WRITE_OFF: 'ISSUE_WRITE_OFF',
};

/** Các đợt phát được của đơn “N”. Thuốc số lượng rất ít có thể đã phát hết ở đợt trước, đợt không còn gì để phát thì bỏ. */
function dispensableCourses(prescription: SignedNarcoticSource): NarcoticCourse[] {
  return signedNarcoticCourses(prescription).filter((c) => c.lines.length > 0);
}

interface InvoiceLineToAppend {
  sourceStockIssueLineId: string;
  examTypeCode: string;
  examTypeName: string;
  unitPrice: bigint;
  quantity: number;
  lineTotal: bigint;
}

/**
 * Kho Thuốc & Vật tư y tế — Giai đoạn 3 (Xuất kho theo đơn + FEFO + tiền thuốc, docs/DECISIONS.md
 * #163, kế hoạch kỹ thuật fluttering-scribbling-liskov.md, mockup đã duyệt). Nguyên tắc cốt lõi
 * (#146, không đổi): đơn thuốc là Y LỆNH — CHỈ Phiếu xuất kho mới sinh tiền/trừ kho. Luồng 1 BƯỚC
 * (khác `StockReceiptService` Nháp→Duyệt) — chọn lô, xác nhận là trừ kho + sinh tiền NGAY.
 */
@Injectable()
export class StockIssueService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly stockIssueRepository: StockIssueRepository,
    private readonly drugRepository: DrugRepository,
    private readonly warehouseRepository: WarehouseRepository,
    private readonly prescriptionRepository: PrescriptionRepository,
    private readonly diagnosisRepository: DiagnosisRepository,
    private readonly encounterRepository: EncounterRepository,
    private readonly invoiceRepository: InvoiceRepository,
    private readonly supplierRepository: SupplierRepository,
    // Phần D — vòng phụ thuộc THẬT ở mức Service, đúng lý do đã ghi ở `StockReceiptService`.
    @Inject(forwardRef(() => SupplierDebtService)) private readonly supplierDebtService: SupplierDebtService,
    private readonly stockReceiptRepository: StockReceiptRepository,
    private readonly inventoryBatchRepository: InventoryBatchRepository,
    private readonly stockLedgerRepository: StockLedgerRepository,
    private readonly stockBalanceRepository: StockBalanceRepository,
    private readonly businessCodeService: BusinessCodeService,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfigReader: ClinicConfigReaderPort,
    // Cận lâm sàng GĐ2 (#212) — giá bán thuốc sau "Bảng giá có thời hạn", tính theo ngày LẬP PHIẾU.
    @Inject(PRICING_PORT) private readonly pricing: PricingPort,
    private readonly configService: ConfigService,
    private readonly controlledDrugReturnRepository: ControlledDrugReturnRepository,
  ) {}

  async create(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, dto: CreateStockIssueRequest, meta: RequestMeta): Promise<StockIssueDetail> {
    const pharmacySeparateInvoiceEnabled = await this.clinicConfigReader.getPharmacySeparateInvoiceEnabled(tenantId);
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);
    // Giá bán theo bảng giá có thời hạn — lấy TRƯỚC transaction: `PRICING_PORT` tự mở transaction riêng, gọi nó từ bên TRONG transaction dưới (đang giữ
    // `pg_advisory_xact_lock`) khiến mỗi lượt phát thuốc chiếm 2 kết nối cùng lúc → cạn bể kết nối khi nhiều quầy phát thuốc đồng thời (docs/DECISIONS.md #264,
    // cùng lớp lỗi với argon2-trong-transaction #244 và tra mã cơ sở KCB #242 GĐ1).
    const effectivePrices = await this.pricing.getDrugBaseUnitPrices(tenantId, getVietnamDateString(), [...new Set(dto.lines.map((l) => l.drugId))]);

    const createdId = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const warehouse = await this.warehouseRepository.findById(tx, tenantId, branchId, dto.warehouseId);
      if (!warehouse || !warehouse.isActive) throw new NotFoundException();
      assertWarehouseInScope(warehouse.departmentId, dataScope, actorDepartmentId);

      const prescription = await this.prescriptionRepository.findById(tx, tenantId, dto.prescriptionId);
      if (!prescription || prescription.signedAt === null) throw new NotFoundException();
      // Đợt 2 chi nhánh (#233): đơn thuốc của lượt khám ở chi nhánh khác → 404 (kho đã khoá theo chi nhánh ở trên).
      const encounter = await this.encounterRepository.findById(tx, tenantId, branchId, prescription.encounterId);
      if (!encounter) throw new NotFoundException();

      // Khoá tay theo TỪNG mặt hàng trong phiếu — tần suất phát thuốc cao, đồng thời tại 1 quầy
      // hoặc auto-dispense là race THẬT (khác GĐ2 chấp nhận rủi ro hiếm giữa 2 phiếu NHẬP).
      const distinctDrugIds = [...new Set(dto.lines.map((l) => l.drugId))];
      for (const drugId of distinctDrugIds) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:${dto.warehouseId}:${drugId}`}, 0))`;
      }

      const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : new Date();
      const narcotic = await this.checkNarcoticCourse(tx, tenantId, prescription, dto, occurredAt);
      const lineData = await this.buildAndValidateLines(tx, tenantId, dto.warehouseId, prescription, dto.lines, effectivePrices);
      const totalAmount = lineData.reduce((sum, l) => sum + l.lineAmount, 0n);
      const issueNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'STOCK_ISSUE', occurredAt);

      const created = await this.stockIssueRepository.create(tx, tenantId, actorId, {
        issueNo,
        warehouseId: dto.warehouseId,
        prescriptionId: dto.prescriptionId,
        issueType: 'RETAIL_SALE',
        countId: null,
        transferId: null,
        departmentId: null,
        supplierId: null,
        sourceReceiptId: null,
        occurredAt,
        note: dto.note ?? null,
        narcotic,
        totalAmount,
        lines: lineData,
      });

      for (const line of created.lines) {
        await this.stockLedgerRepository.create(tx, tenantId, actorId, {
          drugId: line.drugId,
          warehouseId: dto.warehouseId,
          batchId: line.batchId,
          quantityChange: -line.quantity,
          unitCost: line.unitCost,
          reason: 'ISSUE_RETAIL_SALE',
          sourceReceiptId: null,
          sourceIssueId: created.id,
          occurredAt,
          note: null,
        });
        await this.stockBalanceRepository.upsertQuantity(tx, tenantId, actorId, {
          drugId: line.drugId,
          warehouseId: dto.warehouseId,
          batchId: line.batchId,
          quantityDelta: -line.quantity,
        });
      }

      const invoiceLines: InvoiceLineToAppend[] = created.lines.map((line) => ({
        sourceStockIssueLineId: line.id,
        examTypeCode: line.drug.code,
        examTypeName: line.drug.name,
        unitPrice: line.sellPrice,
        quantity: line.quantity,
        lineTotal: line.lineAmount,
      }));
      await this.attachInvoiceLines(tx, tenantId, branchId, actorId, prescription.encounterId, pharmacySeparateInvoiceEnabled, invoiceLines);

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'stock_issue.created',
        entityType: 'stock_issue',
        entityId: created.id,
        // Không ghi họ tên, số giấy tờ người nhận vào nhật ký.
        afterJson: {
          issueNo,
          prescriptionId: dto.prescriptionId,
          warehouseId: dto.warehouseId,
          lineCount: created.lines.length,
          totalAmount: totalAmount.toString(),
          ...(narcotic ? { narcoticCourseNo: narcotic.narcoticCourseNo, offSchedule: narcotic.offScheduleReason !== null } : {}),
        },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return created.id;
    });

    return this.getById(tenantId, branchId, actorId, dataScope, createdId);
  }

  /**
   * Phát đơn “N” (Thông tư 26/2025): mỗi phiếu đúng một đợt, lần lượt từng đợt, đủ số lượng đã chia. Đợt 2, 3 ngoài ngày được lĩnh vẫn phát được nhưng phải ghi lý do.
   * Trả các cột ghi vào phiếu; `null` = phiếu không có thuốc “N”.
   */
  private async checkNarcoticCourse(tx: Prisma.TransactionClient, tenantId: string, prescription: PrescriptionWithItems, dto: CreateStockIssueRequest, occurredAt: Date): Promise<CreateStockIssueData['narcotic']> {
    const courses = dispensableCourses(prescription);
    const input = dto.narcotic;
    if (!input) {
      const itemIds = new Set(courses.flatMap((c) => c.lines.map((l) => l.itemId)));
      const drugIds = new Set(prescription.items.filter((i) => itemIds.has(i.id)).map((i) => i.drugId));
      // So theo thuốc nên thêm thuốc “N” như hàng mua ngoài đơn cũng bị chặn.
      if (dto.lines.some((l) => drugIds.has(l.drugId))) throw new BadRequestException('Thuốc của đơn “N” phát theo từng đợt, kèm họ tên và số giấy tờ người nhận.');
      return null;
    }

    const no = input.courseNo;
    const course = courses.find((c) => c.no === no);
    if (!course) throw new BadRequestException(`Đơn này không có đợt ${no} để phát.`);

    // Hai quầy phát cùng một đợt ở hai kho khác nhau thì khoá theo kho không chặn được.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:narcotic-course:${prescription.encounterId}`}, 0))`;
    const issued = await this.stockIssueRepository.listNarcoticCourseIssues(tx, tenantId, [prescription.encounterId]);
    const existing = issued.find((i) => i.narcoticCourseNo === no);
    if (existing) throw new ConflictException(`Đợt ${no} đã phát ở phiếu ${existing.issueNo}.`);
    const skipped = courses.find((c) => c.no < no && !issued.some((i) => i.narcoticCourseNo === c.no));
    if (skipped) throw new ConflictException(`Chưa phát đợt ${skipped.no}. Các đợt phát lần lượt.`);

    const sent = new Map<string | null, number>();
    for (const line of dto.lines) sent.set(line.prescriptionItemId ?? null, (sent.get(line.prescriptionItemId ?? null) ?? 0) + line.quantity);
    if (sent.size !== course.lines.length || course.lines.some((l) => sent.get(l.itemId) !== l.quantity)) {
      throw new UnprocessableEntityException(`Đợt ${no} phải phát đúng thuốc và số lượng đã chia, không kèm hàng khác.`);
    }
    const onTime = narcoticPickupTiming(course, getVietnamDateString(occurredAt)) === 'ON_TIME';
    if (!onTime && !input.offScheduleReason) throw new UnprocessableEntityException(`Hôm nay ngoài ngày được lĩnh của đợt ${no}. Phải ghi lý do.`);

    return {
      narcoticCourseNo: no,
      recipientName: input.recipientName,
      recipientIdNoEnc: encryptPii(input.recipientIdNo, this.encryptionKey()),
      recipientRelation: input.recipientRelation || null,
      offScheduleReason: onTime ? null : input.offScheduleReason!,
    };
  }

  private encryptionKey(): string {
    return this.configService.getOrThrow<string>('ENCRYPTION_KEY');
  }

  /** Đọc/validate mọi dòng hàng — dùng chung cho `create()` (thủ công) và `autoDispenseForPrescription()`. */
  private async buildAndValidateLines(
    tx: Prisma.TransactionClient,
    tenantId: string,
    warehouseId: string,
    prescription: PrescriptionWithItems,
    lines: { prescriptionItemId?: string | null; drugId: string; batchId?: string | null; quantity: number }[],
    /** Giá bán theo đơn vị cơ sở sau bảng giá có thời hạn, do caller lấy TRƯỚC khi mở transaction (xem `create()`). */
    effectivePrices: Record<string, number | null>,
  ): Promise<StockIssueLineData[]> {
    const dispensedMap = await this.dispensedByItem(tx, tenantId, [{ encounterId: prescription.encounterId, items: prescription.items }]);
    const today = getVietnamDateString();
    const drugCache = new Map<string, DrugWithDetails>();
    // Kho Thuốc GĐ3 (#165, "tách nhiều lô/dòng") — 1 request giờ có thể chứa NHIỀU dòng cho CÙNG
    // 1 `prescriptionItemId` (mỗi lô 1 dòng) hoặc CÙNG 1 `(drugId, batchId)` — 2 map dưới đây cộng
    // dồn NGAY TRONG request này, tránh lỗ hổng "mỗi dòng kiểm riêng lẻ đều qua dù tổng vượt số đã
    // kê/vượt tồn thật" (chỉ kiểm độc lập là đủ khi trước đây LUÔN đúng 1 dòng/thuốc mỗi request).
    const claimedByItem = new Map<string, number>();
    const claimedByStockKey = new Map<string, number>();

    const result: StockIssueLineData[] = [];
    for (const line of lines) {
      let drug = drugCache.get(line.drugId);
      if (!drug) {
        const found = await this.drugRepository.findByIdWithDetails(tx, tenantId, line.drugId);
        if (!found) throw new NotFoundException();
        drug = found;
        drugCache.set(line.drugId, drug);
      }

      if (line.prescriptionItemId) {
        const item = prescription.items.find((i) => i.id === line.prescriptionItemId);
        if (!item) throw new NotFoundException();
        const dispensedSoFar = dispensedMap.get(line.prescriptionItemId) ?? 0;
        const claimedSoFar = claimedByItem.get(line.prescriptionItemId) ?? 0;
        const remaining = item.quantity - dispensedSoFar - claimedSoFar;
        if (line.quantity > remaining) {
          throw new StockIssueExceedsPrescribedQuantityError(drug.name, remaining);
        }
        claimedByItem.set(line.prescriptionItemId, claimedSoFar + line.quantity);
      } else if (drug.isPrescriptionOnly) {
        throw new StockIssueOtcRequiresNonPrescriptionDrugError(drug.name);
      }

      let unitCost: bigint;
      let batchId: string | null = null;
      if (drug.isBatchManaged) {
        if (!line.batchId) {
          throw new UnprocessableEntityException(`Thuốc/vật tư "${drug.name}" quản lý theo lô — phải chọn lô.`);
        }
        const batch = await this.inventoryBatchRepository.findById(tx, tenantId, line.batchId);
        if (!batch || batch.drugId !== line.drugId || batch.warehouseId !== warehouseId) {
          throw new NotFoundException();
        }
        if (isExpired(batch.expiryDate, today)) throw new StockIssueBatchExpiredError(drug.name, batch.batchNo);
        const stockKey = `${line.drugId}:${line.batchId}`;
        const claimedStock = claimedByStockKey.get(stockKey) ?? 0;
        const balance = await this.stockBalanceRepository.findByKey(tx, tenantId, line.drugId, warehouseId, line.batchId);
        if ((balance?.quantityOnHand ?? 0) - claimedStock < line.quantity) {
          throw new StockIssueInsufficientStockError(drug.name);
        }
        claimedByStockKey.set(stockKey, claimedStock + line.quantity);
        unitCost = batch.unitCost;
        batchId = line.batchId;
      } else {
        const stockKey = `${line.drugId}:`;
        const claimedStock = claimedByStockKey.get(stockKey) ?? 0;
        const balance = await this.stockBalanceRepository.findByKey(tx, tenantId, line.drugId, warehouseId, null);
        if ((balance?.quantityOnHand ?? 0) - claimedStock < line.quantity) {
          throw new StockIssueInsufficientStockError(drug.name);
        }
        claimedByStockKey.set(stockKey, claimedStock + line.quantity);
        unitCost = balance?.averageUnitCost ?? 0n;
      }

      // Giá bán LUÔN theo đơn vị NHỎ NHẤT (`drug.defaultSellPrice`) — quantity ở đây vốn đã là đơn
      // vị cơ sở (đúng khuôn `prescription_item.quantity`), KHÔNG cần tra `unitPricingEnabled`/
      // `DrugUnit.sellPrice` như lúc nhập kho (chỉ có ý nghĩa khi bán theo vỉ/hộp).
      const effectivePrice = effectivePrices[line.drugId];
      const sellPrice = effectivePrice === undefined || effectivePrice === null ? (drug.defaultSellPrice ?? 0n) : BigInt(effectivePrice);
      const lineAmount = sellPrice * BigInt(line.quantity);
      result.push({ prescriptionItemId: line.prescriptionItemId ?? null, drugId: line.drugId, batchId, quantity: line.quantity, unitCost, sellPrice, lineAmount, returnUnitPrice: null });
    }
    return result;
  }

  /** Số đã phát của từng dòng đơn, gồm cả phần phát theo bản đơn trước khi đính chính. */
  private async dispensedByItem(tx: Prisma.TransactionClient, tenantId: string, prescriptions: { encounterId: string; items: PrescribedItem[] }[]): Promise<Map<string, number>> {
    const own = await this.stockIssueRepository.sumDispensedForItems(tx, tenantId, prescriptions.flatMap((p) => p.items.map((i) => i.id)));
    const earlier = await this.stockIssueRepository.listDispensedOnReplacedPrescriptions(tx, tenantId, prescriptions.map((p) => p.encounterId));
    if (earlier.length === 0) return own;
    return prescriptions.reduce((map, p) => carryOverDispensed(p.items, map, earlier.filter((e) => e.encounterId === p.encounterId)), own);
  }

  /**
   * Gắn tiền vào hoá đơn (#146, không đổi nguyên tắc): hoá đơn SERVICE đang mở (UNPAID) VÀ tenant
   * KHÔNG bật tách hoá đơn thuốc → cộng vào đó; ngược lại → cộng vào hoá đơn DRUG UNPAID gần nhất
   * của cùng lượt khám, hoặc tạo mới nếu chưa có. Retry 1 lần khi version lệch (hiếm — dispensing 2
   * phiếu gần như đồng thời cho CÙNG 1 lượt khám), rơi hẳn sang tạo hoá đơn DRUG riêng nếu vẫn kẹt.
   */
  private async attachInvoiceLines(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    actorId: string,
    encounterId: string,
    pharmacySeparateInvoiceEnabled: boolean,
    invoiceLines: InvoiceLineToAppend[],
  ): Promise<void> {
    const serviceInvoice = pharmacySeparateInvoiceEnabled ? null : await this.invoiceRepository.findByEncounterId(tx, tenantId, branchId, encounterId);
    if (serviceInvoice && serviceInvoice.status === 'UNPAID') {
      const count = await this.invoiceRepository.appendLines(tx, tenantId, serviceInvoice.id, serviceInvoice.version, actorId, invoiceLines);
      if (count > 0) return;
    }

    const openDrugInvoice = await this.invoiceRepository.findOpenDrugInvoiceForEncounter(tx, tenantId, encounterId);
    if (openDrugInvoice) {
      const count = await this.invoiceRepository.appendLines(tx, tenantId, openDrugInvoice.id, openDrugInvoice.version, actorId, invoiceLines);
      if (count > 0) return;
    }

    await this.invoiceRepository.createDrugInvoice(tx, tenantId, actorId, encounterId, invoiceLines);
  }

  async voidIssue(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, dto: VoidStockIssueRequest, meta: RequestMeta): Promise<StockIssueDetail> {
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);

    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.stockIssueRepository.findByIdAnyWithContext(tx, tenantId, branchId, id);
      if (!existing) throw new NotFoundException();
      assertWarehouseInScope(existing.warehouse.departmentId, dataScope, actorDepartmentId);
      // Phiếu tiêu hao dịch vụ (#297 GĐ4) chỉ đảo được qua `POST /service-consumption/records/:id/reverse` (quyền `service_consumption.reverse`, lý do bắt buộc, nhật ký riêng).
      if (existing.issueType === 'SERVICE_CONSUMPTION') {
        throw new ConflictException('Phiếu tiêu hao dịch vụ được đảo ở phần "Vật tư và thuốc đã dùng" của dịch vụ đó, không huỷ ở danh sách phiếu xuất.');
      }
      // Phiếu xuất tiêm chủng (#341 lát 4b) gắn với bản ghi mũi tiêm đã ký — không huỷ ở danh sách phiếu xuất.
      if (existing.issueType === 'VACCINATION') {
        throw new ConflictException('Phiếu xuất tiêm chủng gắn với mũi tiêm đã ghi, không huỷ ở danh sách phiếu xuất.');
      }

      await this.voidPostedCore(tx, tenantId, actorId, existing, dto.version, dto.reason, meta);
    });

    return this.getById(tenantId, branchId, actorId, dataScope, id);
  }

  /**
   * "Công nợ nhà cung cấp" Phần D, mục 5 (docs/DECISIONS.md #180/#182) — Tầng 2 "Huỷ chứng từ" khi
   * `SupplierDebtService.approveAdjustment()` duyệt 1 "Đề nghị huỷ" (`VOID_REQUEST`, người KHÔNG có
   * `stock_issue.create` đã lập). Chạy TRONG transaction của caller — cùng khuôn
   * `voidPostedForAdjustment()` ở `StockReceiptService`, không kiểm `dataScope`/Khoa-Phòng.
   */
  async voidPostedForAdjustment(tx: Prisma.TransactionClient, tenantId: string, branchId: string, actorId: string, id: string, reason: string, meta: RequestMeta): Promise<void> {
    const existing = await this.stockIssueRepository.findByIdAnyWithContext(tx, tenantId, branchId, id);
    if (!existing) throw new NotFoundException();
    await this.voidPostedCore(tx, tenantId, actorId, existing, existing.version, reason, meta);
  }

  /** Lõi "Huỷ phiếu xuất ĐÃ Duyệt" dùng chung cho `voidIssue()` (Huỷ trực tiếp, đã qua kiểm
   * `dataScope`) và `voidPostedForAdjustment()` (hệ thống thực thi thay lúc duyệt "Đề nghị huỷ") —
   * tách khỏi `voidIssue()` (24/09/2026) để CẢ HAI đường đều tự đảo công nợ NCC trong CÙNG
   * transaction (đúng khuôn `StockReceiptService.voidPostedCore()`). */
  private async voidPostedCore(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    existing: StockIssueWithContext,
    expectedVersion: number,
    reason: string,
    meta: RequestMeta,
  ): Promise<void> {
    if (existing.status !== 'POSTED') throw new StockIssueVoidNotAllowedError();

    const lineIds = existing.lines.map((l) => l.id);
    const invoice = await this.invoiceRepository.findByStockIssueLineIds(tx, tenantId, lineIds);
    if (invoice && invoice.status !== 'UNPAID') {
      throw new StockIssueVoidNotAllowedError();
    }
    // Hàng đã trả về kho theo phiếu này thì huỷ phiếu sẽ cộng tồn lần nữa.
    const [restocked] = await this.stockReceiptRepository.listReturnLinesForSourceIssues(tx, tenantId, [existing.id]);
    if (restocked) throw new StockIssueVoidNotAllowedError(`Không huỷ được phiếu xuất này: đã có phiếu nhập hoàn trả ${restocked.receipt.receiptNo}. Huỷ hoặc từ chối phiếu nhập đó trước.`);
    // Huỷ phiếu là cộng lại tồn: thuốc người bệnh đã nộp lại chờ huỷ thì không quay về kho được.
    if (existing.issueType === 'RETAIL_SALE') {
      await this.controlledDrugReturnRepository.lockIssueLines(tx, tenantId, lineIds);
      const returned = await this.controlledDrugReturnRepository.findReturnNoByIssueLines(tx, tenantId, lineIds);
      if (returned) throw new StockIssueVoidNotAllowedError(`Không huỷ được phiếu xuất này: người bệnh đã nộp lại thuốc ở biên bản ${returned.returnNo}.`);
    }

    const count = await this.stockIssueRepository.voidPosted(tx, tenantId, existing.id, expectedVersion, actorId, reason);
    if (count === 0) throw new ConcurrentModificationError();

    const originalEntries = await this.stockLedgerRepository.listForSourceIssue(tx, tenantId, existing.id);
    for (const entry of originalEntries) {
      await this.stockLedgerRepository.create(tx, tenantId, actorId, {
        drugId: entry.drugId,
        warehouseId: entry.warehouseId,
        batchId: entry.batchId,
        quantityChange: -entry.quantityChange,
        unitCost: entry.unitCost,
        reason: 'ISSUE_VOID',
        sourceReceiptId: null,
        sourceIssueId: existing.id,
        occurredAt: new Date(),
        note: 'Đảo dòng thẻ kho do huỷ phiếu xuất kho',
      });
      await this.stockBalanceRepository.upsertQuantity(tx, tenantId, actorId, {
        drugId: entry.drugId,
        warehouseId: entry.warehouseId,
        batchId: entry.batchId,
        quantityDelta: -entry.quantityChange,
      });
    }

    if (invoice) {
      await this.invoiceRepository.removeStockIssueLines(tx, tenantId, invoice.id, lineIds, actorId, existing.totalAmount);
    }

    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'stock_issue.voided',
      entityType: 'stock_issue',
      entityId: existing.id,
      afterJson: { reason },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    // Phần D, Tầng 2 — tự đảo công nợ NCC TRONG CÙNG transaction nếu phiếu này gắn NCC
    // (RETURN_TO_SUPPLIER có supplierId). No-op cho mọi issueType khác.
    if (existing.issueType === 'RETURN_TO_SUPPLIER' && existing.supplierId) {
      await this.supplierDebtService.reverseStockEntry(tx, tenantId, actorId, { stockReceiptId: null, stockIssueId: existing.id }, reason, meta);
    }
  }

  // ============ "Phiếu xuất kho mở rộng" (docs/DECISIONS.md #170, kế hoạch kỹ thuật
  // bright-bubbling-axolotl.md mục 4, mockup đã duyệt) — 3 loại Nháp→Duyệt lập tay: Xuất dùng nội
  // bộ/Xuất trả nhà cung cấp/Xuất huỷ. KHÔNG gắn đơn thuốc/hoá đơn (sellPrice/lineAmount luôn 0,
  // đúng bản chất COUNT_SHORTAGE/TRANSFER_OUT). Kiểm đủ tồn CHỈ lúc Duyệt (đọc SỐNG), không chặn lúc
  // lập Nháp — đúng khuôn `StockTransferService.approveShip()`, KHÔNG dùng advisory lock (thao tác
  // không tần suất cao như "Phát thuốc" tại quầy). ============

  async createManual(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, dto: CreateManualStockIssueRequest, meta: RequestMeta): Promise<StockIssueDetail> {
    if (!SUPPORTED_MANUAL_ISSUE_TYPES.includes(dto.issueType)) {
      throw new UnprocessableEntityException(`Loại phiếu "${dto.issueType}" chưa được hỗ trợ ở giai đoạn này.`);
    }
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);
    // Danh mục Khoa/Phòng lấy TRƯỚC transaction — `DOCTOR_DIRECTORY_PORT` tự mở transaction riêng (xem docs/DECISIONS.md #264).
    const departmentNames = dto.departmentId ? await this.doctorDirectory.getDepartmentNames(tenantId) : null;

    const created = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const warehouse = await this.warehouseRepository.findById(tx, tenantId, branchId, dto.warehouseId);
      if (!warehouse) throw new NotFoundException();
      assertWarehouseInScope(warehouse.departmentId, dataScope, actorDepartmentId);
      if (dto.departmentId && !departmentNames!.has(dto.departmentId)) throw new NotFoundException();
      await this.validateReturnSupplierRefs(tx, tenantId, branchId, dto.supplierId, dto.sourceReceiptId);

      const lines = await this.buildManualLineData(tx, tenantId, branchId, dto.warehouseId, dto.issueType, dto.sourceReceiptId ?? null, dto.lines);
      const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : new Date();
      const issueNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'STOCK_ISSUE', occurredAt);
      const totalAmount = lines.reduce((sum, l) => sum + l.lineAmount, 0n);

      const row = await this.stockIssueRepository.create(tx, tenantId, actorId, {
        issueNo,
        warehouseId: dto.warehouseId,
        prescriptionId: null,
        issueType: dto.issueType,
        countId: null,
        transferId: null,
        departmentId: dto.departmentId ?? null,
        supplierId: dto.supplierId ?? null,
        sourceReceiptId: dto.sourceReceiptId ?? null,
        occurredAt,
        note: dto.note,
        totalAmount,
        status: 'DRAFT',
        lines,
      });

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'stock_issue.created',
        entityType: 'stock_issue',
        entityId: row.id,
        afterJson: { issueNo, issueType: dto.issueType, warehouseId: dto.warehouseId, lineCount: lines.length },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return row;
    });

    return this.getById(tenantId, branchId, actorId, dataScope, created.id);
  }

  /** Sửa Nháp — bulk-replace toàn bộ dòng hàng + header, chỉ khi `status='DRAFT'`. Kiểm scope CẢ 2
   * đầu (kho HIỆN TẠI của phiếu VÀ kho MỚI trong `dto`) — đúng khuôn `StockReceiptService.update()`. */
  async updateManual(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, dto: UpdateManualStockIssueRequest, meta: RequestMeta): Promise<StockIssueDetail> {
    if (!SUPPORTED_MANUAL_ISSUE_TYPES.includes(dto.issueType)) {
      throw new UnprocessableEntityException(`Loại phiếu "${dto.issueType}" chưa được hỗ trợ ở giai đoạn này.`);
    }
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);
    // Danh mục Khoa/Phòng lấy TRƯỚC transaction — `DOCTOR_DIRECTORY_PORT` tự mở transaction riêng (xem docs/DECISIONS.md #264).
    const departmentNames = dto.departmentId ? await this.doctorDirectory.getDepartmentNames(tenantId) : null;

    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.stockIssueRepository.findById(tx, tenantId, branchId, id);
      if (!existing) throw new NotFoundException();
      if (existing.status !== 'DRAFT') throw new StockIssueNotDraftError();

      const currentWarehouse = await this.warehouseRepository.findById(tx, tenantId, branchId, existing.warehouseId);
      assertWarehouseInScope(currentWarehouse?.departmentId ?? null, dataScope, actorDepartmentId);

      const warehouse = await this.warehouseRepository.findById(tx, tenantId, branchId, dto.warehouseId);
      if (!warehouse) throw new NotFoundException();
      assertWarehouseInScope(warehouse.departmentId, dataScope, actorDepartmentId);
      if (dto.departmentId && !departmentNames!.has(dto.departmentId)) throw new NotFoundException();
      await this.validateReturnSupplierRefs(tx, tenantId, branchId, dto.supplierId, dto.sourceReceiptId);

      const lines = await this.buildManualLineData(tx, tenantId, branchId, dto.warehouseId, dto.issueType, dto.sourceReceiptId ?? null, dto.lines);
      const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : existing.occurredAt;
      const totalAmount = lines.reduce((sum, l) => sum + l.lineAmount, 0n);

      const count = await this.stockIssueRepository.updateManualDraft(tx, tenantId, id, dto.version, actorId, {
        warehouseId: dto.warehouseId,
        issueType: dto.issueType,
        departmentId: dto.departmentId ?? null,
        supplierId: dto.supplierId ?? null,
        sourceReceiptId: dto.sourceReceiptId ?? null,
        occurredAt,
        note: dto.note,
        totalAmount,
        lines,
      });
      if (count === 0) throw new ConcurrentModificationError();

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'stock_issue.updated',
        entityType: 'stock_issue',
        entityId: id,
        afterJson: { issueType: dto.issueType, warehouseId: dto.warehouseId, lineCount: lines.length },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    });

    return this.getById(tenantId, branchId, actorId, dataScope, id);
  }

  /** Duyệt — đọc lại tồn kho SỐNG cho từng dòng, chặn nếu bất kỳ dòng nào không đủ tồn, rồi trừ tồn
   * + ghi thẻ kho (mirror `applyPostedLines()` phía `StockReceiptService` nhưng CỘNG→TRỪ). */
  async approveManual(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, dto: ApproveStockIssueRequest, meta: RequestMeta): Promise<StockIssueDetail> {
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);

    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.stockIssueRepository.findByIdAnyWithContext(tx, tenantId, branchId, id);
      if (!existing) throw new NotFoundException();
      if (existing.status !== 'DRAFT') throw new StockIssueNotDraftError();
      assertWarehouseInScope(existing.warehouse.departmentId, dataScope, actorDepartmentId);

      for (const line of existing.lines) {
        const balance = await this.stockBalanceRepository.findByKey(tx, tenantId, line.drugId, existing.warehouseId, line.batchId);
        if ((balance?.quantityOnHand ?? 0) < line.quantity) {
          throw new StockIssueInsufficientStockError(line.drug.name);
        }
      }

      const count = await this.stockIssueRepository.approveManual(tx, tenantId, id, dto.version, actorId);
      if (count === 0) throw new ConcurrentModificationError();

      for (const line of existing.lines) {
        await this.stockLedgerRepository.create(tx, tenantId, actorId, {
          drugId: line.drugId,
          warehouseId: existing.warehouseId,
          batchId: line.batchId,
          quantityChange: -line.quantity,
          unitCost: line.unitCost,
          reason: MANUAL_ISSUE_TYPE_TO_LEDGER_REASON[existing.issueType as ManualStockIssueType],
          sourceReceiptId: null,
          sourceIssueId: id,
          occurredAt: existing.occurredAt,
          note: null,
        });
        await this.stockBalanceRepository.upsertQuantity(tx, tenantId, actorId, {
          drugId: line.drugId,
          warehouseId: existing.warehouseId,
          batchId: line.batchId,
          quantityDelta: -line.quantity,
        });
      }

      // "Công nợ nhà cung cấp" Phần C — Duyệt phiếu xuất trả NCC ghi bút toán RETURN TRONG CÙNG
      // transaction, đúng khuôn `StockReceiptService.approve()` gọi `recordPurchaseApproval()`.
      if (existing.issueType === 'RETURN_TO_SUPPLIER' && existing.supplierId) {
        const totalAmount = existing.lines.reduce((sum, line) => sum + line.lineAmount, 0n);
        await this.supplierDebtService.recordReturnApproval(tx, tenantId, actorId, {
          supplierId: existing.supplierId,
          totalAmount,
          stockIssueId: id,
          occurredAt: existing.occurredAt,
          targetStockReceiptId: existing.sourceReceiptId,
          meta,
        });
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'stock_issue.approved',
        entityType: 'stock_issue',
        entityId: id,
        beforeJson: { status: 'DRAFT' },
        afterJson: { status: 'POSTED' },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    });

    return this.getById(tenantId, branchId, actorId, dataScope, id);
  }

  async rejectManual(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, dto: RejectStockIssueRequest, meta: RequestMeta): Promise<StockIssueDetail> {
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);

    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.stockIssueRepository.findById(tx, tenantId, branchId, id);
      if (!existing) throw new NotFoundException();
      if (existing.status !== 'DRAFT') throw new StockIssueNotDraftError();

      const warehouse = await this.warehouseRepository.findById(tx, tenantId, branchId, existing.warehouseId);
      assertWarehouseInScope(warehouse?.departmentId ?? null, dataScope, actorDepartmentId);

      const count = await this.stockIssueRepository.rejectManual(tx, tenantId, id, dto.version, actorId, dto.reason);
      if (count === 0) throw new ConcurrentModificationError();

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'stock_issue.rejected',
        entityType: 'stock_issue',
        entityId: id,
        beforeJson: { status: 'DRAFT' },
        afterJson: { status: 'REJECTED', reason: dto.reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    });

    return this.getById(tenantId, branchId, actorId, dataScope, id);
  }

  /** "Công nợ nhà cung cấp" Phần C — `supplierId`/`sourceReceiptId` bắt buộc/không tuỳ theo
   * `issueType` đã ép ở Zod (`checkManualStockIssueDepartment`), Service chỉ còn kiểm TỒN TẠI +
   * ĐÚNG TENANT. `sourceReceiptId` (nếu có) phải là phiếu nhập `PURCHASE` ĐÃ DUYỆT của ĐÚNG NCC đó
   * (chọn "phiếu nhập gốc" của NCC khác, hoặc phiếu còn Nháp — CHƯA từng ghi PURCHASE vào sổ công
   * nợ nên không có gì để "trừ vào đúng phiếu đó trước" — không có ý nghĩa gì). */
  private async validateReturnSupplierRefs(tx: Prisma.TransactionClient, tenantId: string, branchId: string, supplierId: string | undefined, sourceReceiptId: string | undefined): Promise<void> {
    if (!supplierId) return;
    const supplier = await this.supplierRepository.findById(tx, tenantId, supplierId);
    if (!supplier) throw new NotFoundException();
    if (!sourceReceiptId) return;
    const receipt = await this.stockReceiptRepository.findById(tx, tenantId, branchId, sourceReceiptId);
    if (!receipt || receipt.receiptType !== 'PURCHASE' || receipt.status !== 'POSTED' || receipt.supplierId !== supplierId) {
      throw new UnprocessableEntityException('Phiếu nhập gốc không hợp lệ — phải là phiếu nhập ĐÃ DUYỆT từ đúng nhà cung cấp đã chọn.');
    }
  }

  /** Đọc/validate mọi dòng hàng lúc lập/sửa Nháp phiếu xuất mở rộng — KHÔNG kiểm đủ tồn ở đây (chỉ
   * lúc Duyệt, đúng khuôn `StockTransferService.buildLineData()`). `unitCost` lấy từ lô/tồn kho hiện
   * có CHỈ để hiển thị/ghi thẻ kho — không chặn nếu lô đang tạm hết hàng lúc lập Nháp.
   * `returnUnitPrice`/`lineAmount` CHỈ có giá trị cho `issueType='RETURN_TO_SUPPLIER'` (Phần C) —
   * xem `resolveReturnUnitPrice()`. */
  private async buildManualLineData(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    warehouseId: string,
    issueType: ManualStockIssueType,
    sourceReceiptId: string | null,
    lines: { drugId: string; batchId?: string | null; quantity: number; returnUnitPrice?: number }[],
  ): Promise<StockIssueLineData[]> {
    const drugCache = new Map<string, DrugWithDetails>();
    const result: StockIssueLineData[] = [];
    for (const line of lines) {
      let drug = drugCache.get(line.drugId);
      if (!drug) {
        const found = await this.drugRepository.findByIdWithDetails(tx, tenantId, line.drugId);
        if (!found) throw new NotFoundException();
        drug = found;
        drugCache.set(line.drugId, drug);
      }

      let unitCost: bigint;
      let batchId: string | null = null;
      if (drug.isBatchManaged) {
        if (!line.batchId) {
          throw new UnprocessableEntityException(`Thuốc/vật tư "${drug.name}" quản lý theo lô — phải chọn lô.`);
        }
        const batch = await this.inventoryBatchRepository.findById(tx, tenantId, line.batchId);
        if (!batch || batch.drugId !== line.drugId || batch.warehouseId !== warehouseId) throw new NotFoundException();
        unitCost = batch.unitCost;
        batchId = line.batchId;
      } else {
        const balance = await this.stockBalanceRepository.findByKey(tx, tenantId, line.drugId, warehouseId, null);
        unitCost = balance?.averageUnitCost ?? 0n;
      }

      if (issueType === 'RETURN_TO_SUPPLIER') {
        const returnUnitPrice = await this.resolveReturnUnitPrice(tx, tenantId, branchId, warehouseId, sourceReceiptId, drug, batchId, unitCost, line.returnUnitPrice);
        const lineAmount = returnUnitPrice * BigInt(line.quantity);
        result.push({ prescriptionItemId: null, drugId: line.drugId, batchId, quantity: line.quantity, unitCost, sellPrice: 0n, lineAmount, returnUnitPrice });
      } else {
        result.push({ prescriptionItemId: null, drugId: line.drugId, batchId, quantity: line.quantity, unitCost, sellPrice: 0n, lineAmount: 0n, returnUnitPrice: null });
      }
    }
    return result;
  }

  /**
   * "Công nợ nhà cung cấp" Phần C — giá trả NCC (đơn vị CƠ SỞ) cho 1 dòng của phiếu xuất trả.
   * Ưu tiên: (1) giá client gửi kèm (đã sửa tay ở form, luôn thắng); (2) có "Phiếu nhập gốc" và tìm
   * thấy đúng dòng khớp (`drugId` + `batchNo` nếu có lô) → giá SAU chiết khấu dòng của phiếu đó, quy
   * đổi ra đơn vị cơ sở (`computeUnitConversion`); (3) fallback `unitCost` đã tính sẵn (giá vốn lô/
   * bình quân gia quyền — LƯU Ý: giá vốn lô là giá TRƯỚC chiết khấu phiếu nhập, #179 — chỉ là gợi ý,
   * người dùng tự kiểm lại theo biên bản NCC, đúng ghi chú ở mockup màn 6).
   */
  private async resolveReturnUnitPrice(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    warehouseId: string,
    sourceReceiptId: string | null,
    drug: DrugWithDetails,
    batchId: string | null,
    fallbackUnitCost: bigint,
    explicitPrice: number | undefined,
  ): Promise<bigint> {
    if (explicitPrice !== undefined) return BigInt(explicitPrice);

    if (sourceReceiptId && drug.baseUnitCode) {
      const receipt = await this.stockReceiptRepository.findByIdAnyWithLines(tx, tenantId, branchId, sourceReceiptId);
      if (receipt) {
        let batchNo: string | null = null;
        if (batchId) {
          const batch = await this.inventoryBatchRepository.findById(tx, tenantId, batchId);
          batchNo = batch?.batchNo ?? null;
        }
        const matchedLine = receipt.lines.find((l) => l.drugId === drug.id && (batchNo === null || l.batchNo === batchNo));
        if (matchedLine && matchedLine.quantity > 0) {
          const grossAmount = Number(matchedLine.lineAmount);
          const discount = computeDiscountAmount(grossAmount, matchedLine.discountType, matchedLine.discountValue !== null ? Number(matchedLine.discountValue) : null);
          const unitPriceEnteredUnit = (grossAmount - discount) / matchedLine.quantity;
          const factor = computeUnitConversion(drug.baseUnitCode, drug.units).find((l) => l.unitCode === matchedLine.unitCode)?.factorToBaseUnit ?? 1;
          return BigInt(Math.round(unitPriceEnteredUnit / factor));
        }
      }
    }

    void warehouseId; // giữ tham số cho đúng chữ ký gọi thống nhất (fallback đã tính sẵn ở caller)
    return fallbackUnitCost;
  }

  /**
   * Kho Thuốc GĐ4 (docs/DECISIONS.md #170) — Kiểm kê phát hiện THIẾU: `StockCountService.approve()`
   * gọi hàm này TRONG CÙNG transaction để tự sinh 1 `StockIssue` (`issueType='COUNT_SHORTAGE'`),
   * không gắn đơn thuốc/hoá đơn nào — CHỈ trừ tồn + ghi thẻ kho, khác `create()` (luồng phát thuốc
   * theo đơn, có gắn tiền vào invoice).
   */
  async createCountShortageIssue(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    params: { warehouseId: string; countId: string; occurredAt: Date; countNo: string; lines: { drugId: string; batchId: string | null; quantity: number; unitCost: bigint }[] },
  ): Promise<StockIssueWithContext> {
    return this.createSystemGeneratedIssue(tx, tenantId, actorId, {
      warehouseId: params.warehouseId,
      issueType: 'COUNT_SHORTAGE',
      countId: params.countId,
      transferId: null,
      occurredAt: params.occurredAt,
      note: `Tự sinh từ phiếu kiểm kê ${params.countNo}`,
      ledgerReason: 'ISSUE_COUNT_SHORTAGE',
      lines: params.lines,
    });
  }

  /**
   * Kho Thuốc GĐ4, phần "Điều chuyển kho" (docs/DECISIONS.md #170) — `StockTransferService.
   * approveShip()` gọi hàm này TRONG CÙNG transaction để tự sinh 1 `StockIssue`
   * (`issueType='TRANSFER_OUT'`) lúc Duyệt xuất — xuất kho NGUỒN NGAY, không gắn đơn thuốc/hoá đơn
   * nào (cùng bản chất `createCountShortageIssue()`, tách hàm dùng chung `createSystemGeneratedIssue()`
   * vì đây là lần lặp lại THỨ HAI của cùng 1 khuôn "phiếu xuất tự sinh, không gắn tiền").
   */
  async createTransferOutIssue(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    params: { warehouseId: string; transferId: string; occurredAt: Date; transferNo: string; lines: { drugId: string; batchId: string | null; quantity: number; unitCost: bigint }[] },
  ): Promise<StockIssueWithContext> {
    return this.createSystemGeneratedIssue(tx, tenantId, actorId, {
      warehouseId: params.warehouseId,
      issueType: 'TRANSFER_OUT',
      countId: null,
      transferId: params.transferId,
      occurredAt: params.occurredAt,
      note: `Tự sinh từ phiếu điều chuyển kho ${params.transferNo}`,
      ledgerReason: 'ISSUE_TRANSFER_OUT',
      lines: params.lines,
    });
  }

  /**
   * "Chi phí vật tư theo dịch vụ" (#297 GĐ4) — `ServiceConsumptionService.record()` gọi hàm này TRONG CÙNG transaction để sinh phiếu xuất `SERVICE_CONSUMPTION` (POSTED ngay, trừ tồn +
   * ghi thẻ kho, không gắn hoá đơn, giá bán 0). Các dòng đã được phân bổ lô (FEFO) ở caller.
   */
  async createServiceConsumptionIssue(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    params: {
      warehouseId: string;
      encounterId: string;
      clinicalOrderItemId: string | null;
      encounterServiceItemId: string | null;
      performedBy: string;
      occurredAt: Date;
      note: string;
      lines: { drugId: string; batchId: string | null; quantity: number; unitCost: bigint }[];
    },
  ): Promise<StockIssueWithContext> {
    return this.createSystemGeneratedIssue(tx, tenantId, actorId, {
      warehouseId: params.warehouseId,
      issueType: 'SERVICE_CONSUMPTION',
      countId: null,
      transferId: null,
      occurredAt: params.occurredAt,
      note: params.note,
      ledgerReason: 'ISSUE_SERVICE_CONSUMPTION',
      lines: params.lines,
      consumption: { encounterId: params.encounterId, clinicalOrderItemId: params.clinicalOrderItemId, encounterServiceItemId: params.encounterServiceItemId, performedBy: params.performedBy },
    });
  }

  /**
   * "Xuất tiêm chủng" (docs/DECISIONS.md #341 lát 4b): điều dưỡng ký mũi tiêm → trừ ĐÚNG lô đã chọn, POSTED ngay, không thu tiền (tiền đã thu theo chỉ định).
   * Chạy trong transaction của người gọi.
   */
  async createVaccinationIssue(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    params: {
      warehouseId: string;
      encounterId: string;
      vaccinationOrderItemId: string;
      performedBy: string;
      occurredAt: Date;
      note: string;
      lines: { drugId: string; batchId: string | null; quantity: number; unitCost: bigint }[];
    },
  ): Promise<StockIssueWithContext> {
    return this.createSystemGeneratedIssue(tx, tenantId, actorId, {
      warehouseId: params.warehouseId,
      issueType: 'VACCINATION',
      countId: null,
      transferId: null,
      occurredAt: params.occurredAt,
      note: params.note,
      ledgerReason: 'ISSUE_VACCINATION',
      lines: params.lines,
      consumption: { encounterId: params.encounterId, clinicalOrderItemId: null, encounterServiceItemId: null, performedBy: params.performedBy },
      vaccinationOrderItemId: params.vaccinationOrderItemId,
    });
  }

  /** Khuôn dùng chung cho MỌI phiếu xuất TỰ SINH bởi hệ thống (không gắn đơn thuốc/hoá đơn nào,
   * `sellPrice`/`lineAmount` luôn 0) — `POSTED` NGAY, trừ tồn + ghi thẻ kho. Dùng bởi
   * `createCountShortageIssue()`/`createTransferOutIssue()` ở trên. */
  private async createSystemGeneratedIssue(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    params: {
      warehouseId: string;
      issueType: 'COUNT_SHORTAGE' | 'TRANSFER_OUT' | 'SERVICE_CONSUMPTION' | 'VACCINATION';
      countId: string | null;
      transferId: string | null;
      occurredAt: Date;
      note: string;
      ledgerReason: 'ISSUE_COUNT_SHORTAGE' | 'ISSUE_TRANSFER_OUT' | 'ISSUE_SERVICE_CONSUMPTION' | 'ISSUE_VACCINATION';
      lines: { drugId: string; batchId: string | null; quantity: number; unitCost: bigint }[];
      /** Chỉ cho `SERVICE_CONSUMPTION` (#297 GĐ4). */
      consumption?: { encounterId: string; clinicalOrderItemId: string | null; encounterServiceItemId: string | null; performedBy: string };
      /** Chỉ cho `VACCINATION` (#341 lát 4b). */
      vaccinationOrderItemId?: string;
    },
  ): Promise<StockIssueWithContext> {
    const lineData: StockIssueLineData[] = params.lines.map((l) => ({
      prescriptionItemId: null,
      drugId: l.drugId,
      batchId: l.batchId,
      quantity: l.quantity,
      unitCost: l.unitCost,
      // Không có "giá bán" — đây là điều chỉnh/di chuyển tồn kho thuần, không gắn hoá đơn nào.
      sellPrice: 0n,
      lineAmount: 0n,
      returnUnitPrice: null,
    }));
    const issueNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'STOCK_ISSUE', params.occurredAt);

    const created = await this.stockIssueRepository.create(tx, tenantId, actorId, {
      issueNo,
      warehouseId: params.warehouseId,
      prescriptionId: null,
      issueType: params.issueType,
      countId: params.countId,
      transferId: params.transferId,
      departmentId: null,
      supplierId: null,
      sourceReceiptId: null,
      encounterId: params.consumption?.encounterId ?? null,
      clinicalOrderItemId: params.consumption?.clinicalOrderItemId ?? null,
      encounterServiceItemId: params.consumption?.encounterServiceItemId ?? null,
      performedBy: params.consumption?.performedBy ?? null,
      vaccinationOrderItemId: params.vaccinationOrderItemId ?? null,
      occurredAt: params.occurredAt,
      note: params.note,
      totalAmount: 0n,
      lines: lineData,
    });

    for (const line of created.lines) {
      await this.stockLedgerRepository.create(tx, tenantId, actorId, {
        drugId: line.drugId,
        warehouseId: params.warehouseId,
        batchId: line.batchId,
        quantityChange: -line.quantity,
        unitCost: line.unitCost,
        reason: params.ledgerReason,
        sourceReceiptId: null,
        sourceIssueId: created.id,
        occurredAt: params.occurredAt,
        note: null,
      });
      await this.stockBalanceRepository.upsertQuantity(tx, tenantId, actorId, {
        drugId: line.drugId,
        warehouseId: params.warehouseId,
        batchId: line.batchId,
        quantityDelta: -line.quantity,
      });
    }

    return created;
  }

  async getById(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string): Promise<StockIssueDetail> {
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);

    const row = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.stockIssueRepository.findByIdAnyWithContext(tx, tenantId, branchId, id));
    if (!row) throw new NotFoundException();
    assertWarehouseInScope(row.warehouse.departmentId, dataScope, actorDepartmentId);
    const names = await this.doctorDirectory.getUserFullNames(tenantId, row.voidedBy ? [row.createdBy, row.voidedBy] : [row.createdBy]);
    // Kho Thuốc GĐ3 (#165) — hoá đơn ĐÃ cộng tiền của chính phiếu xuất này, cho nút "Xem hoá đơn" ở
    // màn thành công `DispensePrescriptionDialog.tsx`. Tính lại qua `findByStockIssueLineIds()` có
    // sẵn (đúng khuôn kiểm tra lúc huỷ phiếu) — KHÔNG lưu `invoiceId` trên `stock_issue` (tránh 2
    // nguồn sự thật, hoá đơn có thể đổi nếu dòng bị xoá/gộp lại sau này).
    const attachedInvoice = await this.unitOfWork.runInTenantScope(tenantId, (tx) =>
      this.invoiceRepository.findByStockIssueLineIds(tx, tenantId, row.lines.map((l) => l.id)),
    );
    return this.toDetailDto(row, names, attachedInvoice ? { invoiceId: attachedInvoice.id, invoiceNo: attachedInvoice.invoiceNo, invoiceType: attachedInvoice.invoiceType } : null);
  }

  /**
   * `GET /inventory/issues/:id/medicine-labels` — dữ liệu in "Nhãn dán bì thuốc" (docs/DECISIONS.md #267). Số lượng là số THỰC PHÁT: các dòng phiếu cùng một dòng đơn (phát từ nhiều lô) gộp thành một nhãn,
   * hàng khách mua thêm không theo đơn gộp theo thuốc. Chỉ phiếu đã xuất (POSTED) có nhãn; phiếu đã huỷ/chưa duyệt trả danh sách rỗng. Lọc chi nhánh qua kho và Khoa/Phòng như `getById`.
   */
  async getMedicineLabels(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string): Promise<MedicineLabelsResponse> {
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);
    const { row, catalog } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const found = await this.stockIssueRepository.findForMedicineLabels(tx, tenantId, branchId, id);
      if (!found) throw new NotFoundException();
      return { row: found, catalog: await loadIngredientCatalog(tx, tenantId, found.lines.map((l) => l.drug)) };
    });
    assertWarehouseInScope(row.warehouse.departmentId, dataScope, actorDepartmentId);

    const patientRow = row.prescription?.encounter.patient ?? null;
    const patient = patientRow ? { fullName: patientRow.fullName, patientCode: patientRow.patientCode, birthYear: patientRow.dob ? patientRow.dob.getUTCFullYear() : null } : null;

    const items = new Map<string, MedicineLabelItem>();
    if (row.status === 'POSTED') {
      for (const line of row.lines) {
        const key = line.prescriptionItemId ?? `otc:${line.drugId}`;
        const batch: MedicineLabelBatch | null = line.batch ? { batchNo: line.batch.batchNo, expiryDate: line.batch.expiryDate ? line.batch.expiryDate.toISOString().slice(0, 10) : null } : null;
        const existing = items.get(key);
        if (existing) {
          existing.quantity += line.quantity;
          if (batch && !existing.batches.some((b) => b.batchNo === batch.batchNo)) existing.batches.push(batch);
          continue;
        }
        const item = line.prescriptionItem;
        const { patientName } = composeDrugNames(line.drug, catalog);
        items.set(key, {
          key: line.prescriptionItemId ?? line.id,
          prescriptionItemId: line.prescriptionItemId,
          drugId: line.drugId,
          drugName: line.drug.name,
          labelName: patientName === line.drug.name ? null : patientName,
          activeIngredient: line.drug.activeIngredient,
          concentration: line.drug.concentration,
          quantity: line.quantity,
          unitCode: line.drug.baseUnitCode,
          doseMorning: item ? Number(item.doseMorning) : 0,
          doseNoon: item ? Number(item.doseNoon) : 0,
          doseAfternoon: item ? Number(item.doseAfternoon) : 0,
          doseEvening: item ? Number(item.doseEvening) : 0,
          durationDays: item && item.durationDays !== null && row.narcoticCourseNo !== null ? narcoticCourseDays(item.durationDays, row.narcoticCourseNo) : (item?.durationDays ?? null),
          doseMode: item ? item.doseMode : 'SCHEDULED',
          singleDose: item && item.singleDose !== null ? Number(item.singleDose) : null,
          doseUnitName: item ? item.doseUnitName : null,
          routeName: item?.routeName ?? null,
          usageTiming: (item?.usageTiming ?? null) as UsageTiming | null,
          instruction: item?.instruction ?? null,
          batches: batch ? [batch] : [],
        });
      }
    }
    return { issueId: row.id, issueNo: row.issueNo, issuedAt: row.occurredAt.toISOString(), patient, items: [...items.values()] };
  }

  /** Cho sổ công nợ NCC liên chi nhánh (#233 Q4): số phiếu + chi nhánh của phiếu xuất, KHÔNG lọc chi nhánh/Khoa — chỉ trả hai thông tin đó, không mở nội dung phiếu. */
  findBranchRefs(tx: Prisma.TransactionClient, tenantId: string, ids: string[]): Promise<DocumentBranchRef[]> {
    return this.stockIssueRepository.findBranchRefsByIds(tx, tenantId, ids);
  }

  async list(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, query: ListStockIssuesQuery): Promise<ListStockIssuesResponse> {
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);
    // Scope `department` nhưng actor CHƯA gán Khoa/Phòng nào — trả rỗng ngay, đúng khuôn
    // `StockCountService.list()`/`StockReceiptService.list()`.
    if (dataScope === 'department' && actorDepartmentId === null) {
      return { items: [], nextCursor: null };
    }

    const rows = await this.unitOfWork.runInTenantScope(tenantId, (tx) =>
      this.stockIssueRepository.list(tx, tenantId, {
        branchIds: [branchId],
        warehouseId: query.warehouseId,
        status: query.status,
        issueType: query.issueType,
        from: query.from ? vietnamDayStartUtc(query.from) : undefined,
        to: query.to ? vietnamDayEndUtc(query.to) : undefined,
        q: query.q,
        cursor: query.cursor,
        take: query.limit + 1,
        departmentId: dataScope === 'department' ? (actorDepartmentId ?? undefined) : undefined,
        supplierId: query.supplierId,
      }),
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore ? (page[page.length - 1]?.id ?? null) : null;

    const ids = new Set<string>();
    for (const row of page) {
      ids.add(row.createdBy);
      if (row.voidedBy) ids.add(row.voidedBy);
    }
    const names = ids.size > 0 ? await this.doctorDirectory.getUserFullNames(tenantId, [...ids]) : new Map<string, string>();

    return {
      items: page.map((row) =>
        this.toSummaryDto(row, row.warehouse.name, row.prescription?.encounter ?? null, row.prescription?.documents ?? [], row._count.lines, names, null, row.supplier?.name ?? null, row.sourceReceipt?.receiptNo ?? null),
      ),
      nextCursor,
    };
  }

  /** `GET /inventory/prescriptions/:id/dispense-status` — kê/đã phát/còn lại từng dòng + gợi ý FEFO. */
  async getDispenseStatus(tenantId: string, branchId: string, prescriptionId: string, warehouseId: string | undefined): Promise<GetPrescriptionDispenseStatusResponse> {
    // Đọc đơn thuốc + kiểm chi nhánh ở một transaction ĐÃ ĐÓNG trước, để gọi các port (tự mở transaction riêng) mà không lồng
    // transaction — lồng thì mỗi request chiếm 2 kết nối cùng lúc và cạn bể khi nhiều người mở cùng lúc (docs/DECISIONS.md #264).
    const prescription = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const found = await this.prescriptionRepository.findById(tx, tenantId, prescriptionId);
      if (!found || found.signedAt === null) throw new NotFoundException();
      const encounter = await this.encounterRepository.findById(tx, tenantId, branchId, found.encounterId);
      if (!encounter) throw new NotFoundException();
      return found;
    });
    const effectivePrices = await this.pricing.getDrugBaseUnitPrices(
      tenantId,
      getVietnamDateString(),
      prescription.items.map((i) => i.drugId).filter((id): id is string => id !== null),
    );
    // "Mã đơn thuốc thật" (docs/DECISIONS.md #169) — khối thông tin đầu dialog "Phát thuốc".
    const signedByNames = prescription.signedBy ? await this.doctorDirectory.getUserFullNames(tenantId, [prescription.signedBy]) : new Map<string, string>();

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      if (warehouseId && !(await this.warehouseRepository.findById(tx, tenantId, branchId, warehouseId))) throw new NotFoundException();

      const resolvedWarehouseId = warehouseId ?? (await this.warehouseRepository.findDefault(tx, tenantId, branchId))?.id ?? null;
      const dispensedMap = await this.dispensedByItem(tx, tenantId, [{ encounterId: prescription.encounterId, items: prescription.items }]);
      const today = getVietnamDateString();
      const courses = dispensableCourses(prescription);
      const courseIssues = courses.length > 0 ? await this.stockIssueRepository.listNarcoticCourseIssues(tx, tenantId, [prescription.encounterId]) : [];
      this.countIssuedCourses(dispensedMap, courses, courseIssues);

      const drugCache = new Map<string, DrugWithDetails>();
      const lines: PrescriptionDispenseLine[] = [];
      // "Kê thuốc tự do" (mở rộng Kho Thuốc GĐ5) — dòng không có `drugId` KHÔNG dispensable (không
      // tồn kho/lô/giá), tách hẳn khỏi `lines` — hiện đọc-only kèm ghi chú ở `DispensePrescriptionDialog.tsx`.
      const freeTextLines: FreeTextPrescriptionLine[] = [];
      for (const item of prescription.items) {
        if (item.drugId === null) {
          freeTextLines.push({
            prescriptionItemId: item.id,
            drugName: item.drugName,
            prescribedQuantity: item.quantity,
            doseSummary: formatPrescriptionDose(item),
            instruction: item.instruction,
            documentId: item.documentId,
          });
          continue;
        }
        let drug = drugCache.get(item.drugId);
        if (!drug) {
          const found = await this.drugRepository.findByIdWithDetails(tx, tenantId, item.drugId);
          if (!found) continue;
          drug = found;
          drugCache.set(item.drugId, drug);
        }
        const dispensedQuantity = dispensedMap.get(item.id) ?? 0;
        let suggestedBatches: DispenseBatchOption[] = [];
        let warehouseStockOnHand = 0;
        let expiredStockOnHand = 0;
        if (resolvedWarehouseId) {
          if (drug.isBatchManaged) {
            const batches = await this.inventoryBatchRepository.listWithBalanceForDrug(tx, tenantId, branchId, item.drugId, resolvedWarehouseId);
            const usable = batches.filter((b) => !isExpired(b.expiryDate, today));
            const withStringExpiry = usable.map((b) => ({ ...b, expiryDate: b.expiryDate ? b.expiryDate.toISOString().slice(0, 10) : null }));
            suggestedBatches = sortBatchesByFefo(withStringExpiry).map((b) => ({
              batchId: b.batchId,
              batchNo: b.batchNo,
              expiryDate: b.expiryDate,
              quantityOnHand: b.quantityOnHand,
              unitCost: Number(b.unitCost),
            }));
            // Tồn kho hiển thị cho dược sĩ là TỔNG mọi lô còn hạn — tách biệt hoàn toàn với
            // `remainingQuantity` (còn lại theo đơn), tránh nhầm lẫn đã gặp thật (báo "không đủ" dù
            // đơn "còn lại" 1 trong khi kho có 3300, chỉ là chưa nhìn thấy vì kẹt dưới lô khác cờ).
            warehouseStockOnHand = suggestedBatches.reduce((sum, b) => sum + b.quantityOnHand, 0);
            expiredStockOnHand = batches.reduce((sum, b) => sum + b.quantityOnHand, 0) - warehouseStockOnHand;
          } else {
            const balance = await this.stockBalanceRepository.findByKey(tx, tenantId, item.drugId, resolvedWarehouseId, null);
            warehouseStockOnHand = balance?.quantityOnHand ?? 0;
          }
        }
        lines.push({
          prescriptionItemId: item.id,
          drugId: item.drugId,
          drugName: item.drugName,
          unitCode: drug.baseUnitCode,
          isBatchManaged: drug.isBatchManaged,
          isPrescriptionOnly: drug.isPrescriptionOnly,
          prescribedQuantity: item.quantity,
          dispensedQuantity,
          remainingQuantity: Math.max(0, item.quantity - dispensedQuantity),
          sellPrice: effectivePrices[item.drugId] ?? (drug.defaultSellPrice === null ? 0 : Number(drug.defaultSellPrice)),
          suggestedBatches,
          warehouseStockOnHand,
          expiredStockOnHand,
          documentId: item.documentId,
        });
      }

      const diagnoses = await this.diagnosisRepository.listForEncounter(tx, tenantId, prescription.encounterId);
      const diagnosisLabel = diagnoses.length > 0 ? diagnoses.map((d) => `${d.icd10.nameVi} (${d.icd10Code})`).join(' / ') : null;
      // Rà soát 22/09/2026 (chủ dự án phát hiện): dialog "Phát thuốc" trước đây không hiện đang phát
      // cho bệnh nhân nào — chỉ trang danh sách hàng đợi mới có tên/mã, API dialog gọi lại thiếu.
      const patient = await this.encounterRepository.findPatientIdentityById(tx, tenantId, prescription.encounterId);

      return {
        prescriptionId: prescription.id,
        encounterId: prescription.encounterId,
        patientFullName: patient?.fullName ?? '—',
        patientCode: patient?.patientCode ?? '—',
        signedAt: prescription.signedAt?.toISOString() ?? null,
        prescriptionNo: prescription.prescriptionNo,
        signedByName: prescription.signedBy ? (signedByNames.get(prescription.signedBy) ?? null) : null,
        diagnosisLabel,
        lines,
        freeTextLines,
        narcoticCourses: courses.map(({ no, from, to, pickupFrom, pickupTo, lines: planned }) => {
          const issue = courseIssues.find((i) => i.narcoticCourseNo === no);
          return {
            no,
            from,
            to,
            pickupFrom,
            pickupTo,
            pickupTiming: narcoticPickupTiming({ no, pickupFrom, pickupTo }, getVietnamDateString()),
            lines: issue ? this.issuedCourseLines(issue.lines) : planned.map(({ itemId, quantity }) => {
              const item = prescription.items.find((i) => i.id === itemId)!;
              return { prescriptionItemId: itemId, drugName: item.drugName, unitCode: item.unitCode, quantity };
            }),
            issue: issue ? { id: issue.id, issueNo: issue.issueNo } : null,
          };
        }),
        documents: prescription.documents.map((d) => ({ id: d.id, kind: d.kind, nationalCode: d.nationalCode })),
      };
    });
  }

  /** Số đã phát của thuốc “N” tính theo đợt chứ không theo dòng đơn: sau đính chính, dòng đơn là dòng mới nhưng đợt đã phát vẫn là đã phát. */
  private countIssuedCourses(dispensed: Map<string, number>, courses: NarcoticCourse[], issues: { narcoticCourseNo: number | null }[]): void {
    for (const line of courses.flatMap((c) => c.lines)) dispensed.set(line.itemId, 0);
    for (const course of courses.filter((c) => issues.some((i) => i.narcoticCourseNo === c.no))) {
      for (const line of course.lines) dispensed.set(line.itemId, dispensed.get(line.itemId)! + line.quantity);
    }
  }

  /** Gộp các lô của cùng một thuốc trong phiếu đã phát. */
  private issuedCourseLines(lines: { prescriptionItemId: string | null; quantity: number; drug: { name: string; baseUnitCode: string | null } }[]): DispenseCourse['lines'] {
    const merged = new Map<string, DispenseCourse['lines'][number]>();
    for (const { prescriptionItemId, quantity, drug } of lines) {
      if (prescriptionItemId === null) continue;
      const existing = merged.get(prescriptionItemId);
      if (existing) existing.quantity += quantity;
      else merged.set(prescriptionItemId, { prescriptionItemId, drugName: drug.name, unitCode: drug.baseUnitCode, quantity });
    }
    return [...merged.values()];
  }

  /** `GET /inventory/prescriptions/:id/medication-guide` (#351) — phiếu hướng dẫn in TRỌN đơn đã ký, kể cả thuốc khách mua ngoài hoặc chưa lấy. */
  async getMedicationGuide(tenantId: string, branchId: string, prescriptionId: string): Promise<MedicationGuide> {
    const { prescription, signedAt, encounter } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const found = await this.prescriptionRepository.findById(tx, tenantId, prescriptionId);
      if (!found || found.signedAt === null) throw new NotFoundException();
      const row = await this.encounterRepository.findForMedicationGuide(tx, tenantId, branchId, found.encounterId);
      if (!row) throw new NotFoundException();
      return { prescription: found, signedAt: found.signedAt, encounter: row };
    });
    // Port tự mở transaction riêng nên gọi sau khi transaction trên đã đóng (#264).
    const names = prescription.signedBy ? await this.doctorDirectory.getUserFullNames(tenantId, [prescription.signedBy]) : new Map<string, string>();
    return {
      patientFullName: encounter.patient.fullName,
      patientDob: encounter.patient.dob.toISOString().slice(0, 10),
      weightGram: encounter.vitalSigns[0]?.weightGram ?? null,
      signedAt: signedAt.toISOString(),
      doctorName: prescription.signedBy ? (names.get(prescription.signedBy) ?? null) : null,
      advice: prescription.doctorAdvice?.trim() || encounter.clinicalNotes[0]?.content.trim() || null,
      followUpDate: encounter.treatmentPlans[0]?.followUpDate?.toISOString().slice(0, 10) ?? null,
      items: prescription.items.map((i) => ({
        id: i.id,
        patientName: i.patientName,
        doseMorning: i.doseMorning,
        doseNoon: i.doseNoon,
        doseAfternoon: i.doseAfternoon,
        doseEvening: i.doseEvening,
        durationDays: i.durationDays,
        doseMode: i.doseMode,
        singleDose: i.singleDose,
        doseUnitName: i.doseUnitName,
        unitCode: i.unitCode,
        routeName: i.routeName,
        usageTiming: i.usageTiming,
        instruction: i.instruction,
      })),
    };
  }

  /** `GET /inventory/dispense-queue` — đơn ĐÃ KÝ còn thuốc chưa phát hết. */
  async listDispenseQueue(tenantId: string, branchId: string, query: ListDispenseQueueQuery): Promise<ListDispenseQueueResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const qRaw = query.q?.trim() || undefined;
      const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const prescriptions = await this.stockIssueRepository.listSignedPrescriptionsForDispenseQueue(tx, tenantId, {
        branchId,
        qRaw,
        qNormalized: qRaw ? stripVietnameseDiacritics(qRaw) : undefined,
        includeOlder: query.includeOlder,
        cutoff,
      });

      const dispensedMap = await this.dispensedByItem(tx, tenantId, prescriptions.map((p) => ({ encounterId: p.encounter.id, items: p.items })));

      const coursesOf = new Map(prescriptions.map((p) => [p.id, dispensableCourses(p)]));
      const narcoticEncounterIds = prescriptions.filter((p) => coursesOf.get(p.id)!.length > 0).map((p) => p.encounter.id);
      const courseIssues = narcoticEncounterIds.length > 0 ? await this.stockIssueRepository.listNarcoticCourseIssues(tx, tenantId, narcoticEncounterIds) : [];

      const items: DispenseQueueItem[] = [];
      for (const p of prescriptions) {
        const courses = coursesOf.get(p.id)!;
        const issues = courseIssues.filter((i) => i.prescription?.encounterId === p.encounter.id);
        this.countIssuedCourses(dispensedMap, courses, issues);
        const next = courses.find((c) => !issues.some((i) => i.narcoticCourseNo === c.no));
        const totalPrescribedQuantity = p.items.reduce((sum, i) => sum + i.quantity, 0);
        const totalDispensedQuantity = p.items.reduce((sum, i) => sum + (dispensedMap.get(i.id) ?? 0), 0);
        const fullyDispensed = totalDispensedQuantity >= totalPrescribedQuantity;
        if (fullyDispensed) continue;
        items.push({
          prescriptionId: p.id,
          encounterId: p.encounter.id,
          encounterNo: p.encounter.encounterNo,
          patientId: p.encounter.patient.id,
          patientCode: p.encounter.patient.patientCode,
          patientFullName: p.encounter.patient.fullName,
          phone: p.encounter.patient.phone,
          signedAt: p.signedAt!.toISOString(),
          totalPrescribedQuantity,
          totalDispensedQuantity,
          fullyDispensed,
          nextNarcoticCourse: next ? { no: next.no, pickupFrom: next.pickupFrom, pickupTo: next.pickupTo } : null,
        });
      }
      return { items };
    });
  }

  private toSummaryDto(
    row: StockIssue,
    warehouseName: string,
    // Nullable từ Kho Thuốc GĐ4 (#170) — `COUNT_SHORTAGE` tự sinh không gắn đơn thuốc/lượt khám nào.
    encounter: { id: string; encounterNo: string; patient: { patientCode: string; fullName: string } } | null,
    // Đơn pháp lý mang mã chuẩn Bộ Y tế của đơn thuốc nguồn (#242) — rỗng cho phiếu không theo đơn hoặc đơn ký trước ngày bật chế độ chuẩn.
    prescriptionDocuments: { kind: 'C' | 'N' | 'H' | 'Y'; nationalCode: string }[],
    lineCount: number,
    names: Map<string, string>,
    // "Phiếu xuất kho mở rộng" (#170) — `null` cho mọi phiếu không phải INTERNAL_ALLOCATION.
    departmentName: string | null = null,
    // "Công nợ nhà cung cấp" Phần C — `null` cho mọi phiếu không phải RETURN_TO_SUPPLIER.
    supplierName: string | null = null,
    sourceReceiptNo: string | null = null,
  ): StockIssueSummary {
    return {
      id: row.id,
      issueNo: row.issueNo,
      issueType: row.issueType,
      status: row.status,
      warehouseId: row.warehouseId,
      warehouseName,
      prescriptionId: row.prescriptionId,
      encounterId: encounter?.id ?? null,
      patientCode: encounter?.patient.patientCode ?? null,
      patientFullName: encounter?.patient.fullName ?? null,
      // Phiếu phát một đợt chỉ gồm thuốc của tờ “N”.
      prescriptionDocuments: row.narcoticCourseNo === null ? prescriptionDocuments : prescriptionDocuments.filter((d) => d.kind === 'N'),
      occurredAt: row.occurredAt.toISOString(),
      note: row.note,
      totalAmount: Number(row.totalAmount),
      lineCount,
      createdByName: names.get(row.createdBy) ?? 'Không rõ',
      approvedByName: row.approvedBy ? (names.get(row.approvedBy) ?? 'Không rõ') : null,
      approvedAt: row.approvedAt?.toISOString() ?? null,
      rejectionReason: row.rejectionReason,
      departmentId: row.departmentId,
      departmentName,
      voidedByName: row.voidedBy ? (names.get(row.voidedBy) ?? 'Không rõ') : null,
      voidedAt: row.voidedAt?.toISOString() ?? null,
      voidReason: row.voidReason,
      version: row.version,
      supplierId: row.supplierId,
      supplierName,
      sourceReceiptId: row.sourceReceiptId,
      sourceReceiptNo,
    };
  }

  private toDetailDto(row: StockIssueWithContext, names: Map<string, string>, attachedInvoice: StockIssueDetail['attachedInvoice'] = null): StockIssueDetail {
    return {
      ...this.toSummaryDto(
        row,
        row.warehouse.name,
        row.prescription?.encounter ?? null,
        (row.prescription?.documents ?? []).map((d) => ({ kind: d.kind as 'C' | 'N' | 'H' | 'Y', nationalCode: d.nationalCode })),
        row.lines.length,
        names,
        row.department?.name ?? null,
        row.supplier?.name ?? null,
        row.sourceReceipt?.receiptNo ?? null,
      ),
      attachedInvoice,
      narcotic:
        row.narcoticCourseNo !== null
          ? {
              courseNo: row.narcoticCourseNo,
              recipientName: row.recipientName ?? '',
              recipientIdNo: row.recipientIdNoEnc ? tryDecryptPii(Buffer.from(row.recipientIdNoEnc), this.encryptionKey()) : null,
              recipientRelation: row.recipientRelation,
              offScheduleReason: row.offScheduleReason,
            }
          : null,
      lines: row.lines.map((line) => ({
        id: line.id,
        prescriptionItemId: line.prescriptionItemId,
        drugId: line.drugId,
        drugCode: line.drug.code,
        drugName: line.drug.name,
        batchId: line.batchId,
        batchNo: line.batch?.batchNo ?? null,
        quantity: line.quantity,
        unitCost: Number(line.unitCost),
        sellPrice: Number(line.sellPrice),
        lineAmount: Number(line.lineAmount),
        returnUnitPrice: line.returnUnitPrice !== null ? Number(line.returnUnitPrice) : null,
      })),
    };
  }
}
