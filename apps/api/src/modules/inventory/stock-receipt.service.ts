import { forwardRef, Injectable, Inject, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  CLINIC_CONFIG_READER_PORT,
  checkManufactureDate,
  computeDiscountAmount,
  computeInvoiceDiscount,
  computeUnitConversion,
  computeWeightedAverageCost,
  ConcurrentModificationError,
  ControlledDrugReturnExceedsDispensedError,
  DOCTOR_DIRECTORY_PORT,
  StockReceiptLineUnitInvalidError,
  StockReceiptNotDraftError,
  StockReceiptVoidNotAllowedError,
  type ClinicConfigReaderPort,
  type DoctorDirectoryPort,
  vietnamDayStartUtc,
  vietnamDayEndUtc,
  getVietnamDateString,
  MANUFACTURE_DATE_ISSUE_MESSAGES,
} from '@nexamed/core';
import type {
  ApproveStockReceiptRequest,
  CreateStockReceiptRequest,
  DataScope,
  ListStockReceiptsQuery,
  ListStockReceiptsResponse,
  RejectStockReceiptRequest,
  StockReceiptDetail,
  StockReceiptSummary,
  UpdateStockReceiptRequest,
  VoidStockReceiptRequest,
} from '@nexamed/shared';
import type { DiscountType, Prisma, StockLedgerReason, StockReceipt, StockReceiptType } from '@prisma/client';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { assertWarehouseInScope, resolveActorDepartmentId } from '../../common/warehouse-scope.helper';
import type { RequestMeta } from '../../common/request-meta';
import type { DocumentBranchRef } from '../../common/document-branch-ref';
import { BusinessCodeService } from '../clinic/business-code.service';
import { DrugRepository, type DrugWithDetails } from '../drug/drug.repository';
import { WarehouseRepository } from '../drug/warehouse.repository';
import { SupplierRepository } from '../drug/supplier.repository';
import { SupplierDebtService } from '../supplier-debt/supplier-debt.service';
import { StockReceiptRepository, type StockReceiptWithLines, type StockReceiptLineData } from './stock-receipt.repository';
import { InventoryBatchRepository } from './inventory-batch.repository';
import { StockLedgerRepository } from './stock-ledger.repository';
import { StockBalanceRepository } from './stock-balance.repository';
import { StockIssueRepository } from './stock-issue.repository';
import { ControlledDrugReturnRepository } from './controlled-drug-return.repository';
import { PurchaseOrderLinkService } from './purchase-order-link.service';

/** "Phiếu nhập kho mở rộng" (Kho Thuốc GĐ4, docs/DECISIONS.md #170) mở khoá thêm `RETURN_FROM_USE`
 * (lập tay, Nháp→Duyệt đúng khuôn PURCHASE/OPENING_BALANCE — không cột đặc thù, "kiểm duyệt chặt
 * chẽ" chính là bước Duyệt sẵn có). `TRANSFER_IN`/`COUNT_SURPLUS` KHÔNG có trong danh sách này —
 * chỉ tự sinh qua `createTransferInReceipt()`/`createCountSurplusReceipt()`, không lập tay được. */
const SUPPORTED_RECEIPT_TYPES: readonly StockReceiptType[] = ['PURCHASE', 'OPENING_BALANCE', 'RETURN_FROM_USE'];

/** Ánh xạ ĐẦY ĐỦ mọi `receiptType` sang đúng `stock_ledger.reason` — rà soát lúc thêm TRANSFER_IN
 * (Điều chuyển kho, #170): bản trước dùng chuỗi if/else 2 nhánh rồi fallback OPENING_BALANCE cho
 * "mọi loại khác", sẽ ÂM THẦM gán sai reason cho TRANSFER_IN/RETURN_FROM_USE (đúng số lượng/tồn
 * kho vẫn khớp, nhưng thẻ kho/báo cáo lọc theo reason sẽ sai) — map tường minh để không tái diễn
 * khi thêm receiptType mới. RETURN_FROM_USE chưa có logic tạo (StockReceiptService.create() chỉ
 * PURCHASE/OPENING_BALANCE, createTransferInReceipt()/createCountSurplusReceipt() tự đặt receiptType
 * đúng) nhưng khai sẵn cho đối xứng, tránh sót khi GĐ4 mở khoá loại này.
 */
const RECEIPT_TYPE_TO_LEDGER_REASON: Record<StockReceiptType, StockLedgerReason> = {
  PURCHASE: 'RECEIPT_PURCHASE',
  OPENING_BALANCE: 'RECEIPT_OPENING_BALANCE',
  TRANSFER_IN: 'RECEIPT_TRANSFER_IN',
  TRANSFER_RETURN: 'RECEIPT_TRANSFER_RETURN',
  RETURN_FROM_USE: 'RECEIPT_RETURN_FROM_USE',
  COUNT_SURPLUS: 'RECEIPT_COUNT_SURPLUS',
};

@Injectable()
export class StockReceiptService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly stockReceiptRepository: StockReceiptRepository,
    private readonly drugRepository: DrugRepository,
    private readonly warehouseRepository: WarehouseRepository,
    private readonly supplierRepository: SupplierRepository,
    private readonly inventoryBatchRepository: InventoryBatchRepository,
    private readonly stockLedgerRepository: StockLedgerRepository,
    private readonly stockBalanceRepository: StockBalanceRepository,
    private readonly stockIssueRepository: StockIssueRepository,
    private readonly businessCodeService: BusinessCodeService,
    // Phần D (docs/DECISIONS.md #180/#182) làm `supplier-debt ⇄ inventory` thành vòng phụ thuộc THẬT
    // ở mức Service (SupplierDebtService.approveAdjustment() giờ gọi ngược StockReceiptService.
    // voidPostedForAdjustment()) — bọc forwardRef() ở CẢ HAI đầu injection, đúng khuyến nghị NestJS
    // cho circular provider dependency (khác forwardRef Ở MODULE chỉ giải quyết thứ tự require() CommonJS).
    @Inject(forwardRef(() => SupplierDebtService)) private readonly supplierDebtService: SupplierDebtService,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
    // Đơn đặt hàng NCC (#298 giai đoạn 2): kiểm chi nhánh được nhập mua riêng + nhận theo đơn; cấu hình đọc TRƯỚC khi mở transaction (#264).
    private readonly purchaseOrderLink: PurchaseOrderLinkService,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfigReader: ClinicConfigReaderPort,
    private readonly controlledDrugReturnRepository: ControlledDrugReturnRepository,
  ) {}

  async create(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, dto: CreateStockReceiptRequest, meta: RequestMeta): Promise<StockReceiptDetail> {
    if (!SUPPORTED_RECEIPT_TYPES.includes(dto.receiptType)) {
      throw new UnprocessableEntityException(`Loại phiếu "${dto.receiptType}" chưa được hỗ trợ ở giai đoạn này.`);
    }
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);
    const orderSettings = dto.receiptType === 'PURCHASE' ? await this.clinicConfigReader.getPurchaseOrderSettings(tenantId) : null;

    const created = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const warehouse = await this.warehouseRepository.findById(tx, tenantId, branchId, dto.warehouseId);
      if (!warehouse) throw new NotFoundException();
      assertWarehouseInScope(warehouse.departmentId, dataScope, actorDepartmentId);
      if (dto.supplierId) {
        const supplier = await this.supplierRepository.findById(tx, tenantId, dto.supplierId);
        if (!supplier) throw new NotFoundException();
      }
      await this.validateSourceIssueRef(tx, tenantId, branchId, dto.sourceIssueId);
      await this.assertPurchaseOrderRules(tx, tenantId, branchId, dto, orderSettings);

      const lines = await this.buildLineData(tx, tenantId, dto.lines);
      await this.assertReturnWithinIssued(tx, tenantId, dto.receiptType, dto.sourceIssueId, lines);
      const totalAmount = lines.reduce((sum, l) => sum + l.lineAmount, 0n);
      const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : new Date();
      const receiptNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'STOCK_RECEIPT', occurredAt);

      const row = await this.stockReceiptRepository.create(tx, tenantId, actorId, {
        receiptNo,
        warehouseId: dto.warehouseId,
        supplierId: dto.supplierId ?? null,
        receiptType: dto.receiptType,
        occurredAt,
        note: dto.note ?? null,
        supplierInvoiceNo: dto.supplierInvoiceNo ?? null,
        totalAmount,
        discountType: (dto.discountType ?? null) as DiscountType | null,
        discountValue: dto.discountValue != null ? BigInt(dto.discountValue) : null,
        discountReason: dto.discountReason ?? null,
        prepaidAmount: BigInt(dto.prepaidAmount ?? 0),
        prepaidPaymentMethodCode: dto.prepaidPaymentMethodCode ?? null,
        prepaidCashAccountId: dto.prepaidCashAccountId ?? null,
        lines,
        countId: null,
        transferId: null,
        sourceIssueId: dto.sourceIssueId ?? null,
        purchaseOrderId: dto.purchaseOrderId ?? null,
      });

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'stock_receipt.created',
        entityType: 'stock_receipt',
        entityId: row.id,
        afterJson: { receiptNo, receiptType: dto.receiptType, warehouseId: dto.warehouseId, lineCount: lines.length, totalAmount: totalAmount.toString() },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return row;
    });

    return this.getById(tenantId, branchId, actorId, dataScope, created.id);
  }

  /** Sửa Nháp — bulk-replace toàn bộ dòng hàng + header, chỉ khi `status='DRAFT'`. Kiểm scope CẢ 2
   * đầu: kho HIỆN TẠI của phiếu (không cho sửa phiếu ngoài Khoa mình) VÀ kho MỚI trong `dto` (không
   * cho "chuyển" phiếu sang kho ngoài Khoa mình) — đúng khuôn `StockCountService.update()`. */
  async update(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, dto: UpdateStockReceiptRequest, meta: RequestMeta): Promise<StockReceiptDetail> {
    if (!SUPPORTED_RECEIPT_TYPES.includes(dto.receiptType)) {
      throw new UnprocessableEntityException(`Loại phiếu "${dto.receiptType}" chưa được hỗ trợ ở giai đoạn này.`);
    }
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);
    const orderSettings = dto.receiptType === 'PURCHASE' ? await this.clinicConfigReader.getPurchaseOrderSettings(tenantId) : null;

    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.stockReceiptRepository.findById(tx, tenantId, branchId, id);
      if (!existing) throw new NotFoundException();
      if (existing.status !== 'DRAFT') throw new StockReceiptNotDraftError();

      const currentWarehouse = await this.warehouseRepository.findById(tx, tenantId, branchId, existing.warehouseId);
      assertWarehouseInScope(currentWarehouse?.departmentId ?? null, dataScope, actorDepartmentId);

      const warehouse = await this.warehouseRepository.findById(tx, tenantId, branchId, dto.warehouseId);
      if (!warehouse) throw new NotFoundException();
      assertWarehouseInScope(warehouse.departmentId, dataScope, actorDepartmentId);
      if (dto.supplierId) {
        const supplier = await this.supplierRepository.findById(tx, tenantId, dto.supplierId);
        if (!supplier) throw new NotFoundException();
      }
      await this.validateSourceIssueRef(tx, tenantId, branchId, dto.sourceIssueId);
      await this.assertPurchaseOrderRules(tx, tenantId, branchId, dto, orderSettings);

      const lines = await this.buildLineData(tx, tenantId, dto.lines);
      await this.assertReturnWithinIssued(tx, tenantId, dto.receiptType, dto.sourceIssueId, lines, id);
      const totalAmount = lines.reduce((sum, l) => sum + l.lineAmount, 0n);
      const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : existing.occurredAt;

      const count = await this.stockReceiptRepository.updateDraft(tx, tenantId, id, dto.version, actorId, {
        warehouseId: dto.warehouseId,
        supplierId: dto.supplierId ?? null,
        receiptType: dto.receiptType,
        occurredAt,
        note: dto.note ?? null,
        supplierInvoiceNo: dto.supplierInvoiceNo ?? null,
        totalAmount,
        discountType: (dto.discountType ?? null) as DiscountType | null,
        discountValue: dto.discountValue != null ? BigInt(dto.discountValue) : null,
        discountReason: dto.discountReason ?? null,
        prepaidAmount: BigInt(dto.prepaidAmount ?? 0),
        prepaidPaymentMethodCode: dto.prepaidPaymentMethodCode ?? null,
        prepaidCashAccountId: dto.prepaidCashAccountId ?? null,
        lines,
        sourceIssueId: dto.sourceIssueId ?? null,
        purchaseOrderId: dto.purchaseOrderId ?? null,
      });
      if (count === 0) throw new ConcurrentModificationError();

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'stock_receipt.updated',
        entityType: 'stock_receipt',
        entityId: id,
        afterJson: { receiptType: dto.receiptType, warehouseId: dto.warehouseId, lineCount: lines.length, totalAmount: totalAmount.toString() },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    });

    return this.getById(tenantId, branchId, actorId, dataScope, id);
  }

  async getById(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string): Promise<StockReceiptDetail> {
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);

    const row = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const receipt = await this.stockReceiptRepository.findByIdAnyWithLines(tx, tenantId, branchId, id);
      if (!receipt) throw new NotFoundException();
      const warehouse = await this.warehouseRepository.findById(tx, tenantId, branchId, receipt.warehouseId);
      assertWarehouseInScope(warehouse?.departmentId ?? null, dataScope, actorDepartmentId);
      const supplier = receipt.supplierId ? await this.supplierRepository.findById(tx, tenantId, receipt.supplierId) : null;
      return { receipt, warehouseName: warehouse?.name ?? '—', supplierName: supplier?.name ?? null };
    });

    const names = await this.doctorDirectory.getUserFullNames(tenantId, row.receipt.approvedBy ? [row.receipt.createdBy, row.receipt.approvedBy] : [row.receipt.createdBy]);
    return this.toLineDetailDto(row.receipt, row.warehouseName, row.supplierName, names);
  }

  /** Cho sổ công nợ NCC liên chi nhánh (#233 Q4): số phiếu + chi nhánh của phiếu nhập, KHÔNG lọc chi nhánh/Khoa — chỉ trả hai thông tin đó, không mở nội dung phiếu. */
  findBranchRefs(tx: Prisma.TransactionClient, tenantId: string, ids: string[]): Promise<DocumentBranchRef[]> {
    return this.stockReceiptRepository.findBranchRefsByIds(tx, tenantId, ids);
  }

  async list(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, query: ListStockReceiptsQuery): Promise<ListStockReceiptsResponse> {
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);
    // Scope `department` nhưng actor CHƯA gán Khoa/Phòng nào — không thể khớp bất kỳ kho nào, trả
    // rỗng ngay (không lỗi) thay vì query rồi lọc ra 0 kết quả, đúng khuôn `StockCountService.list()`.
    if (dataScope === 'department' && actorDepartmentId === null) {
      return { items: [], nextCursor: null };
    }

    const rows = await this.unitOfWork.runInTenantScope(tenantId, (tx) =>
      this.stockReceiptRepository.list(tx, tenantId, {
        branchIds: [branchId],
        warehouseId: query.warehouseId,
        receiptType: query.receiptType,
        status: query.status,
        from: query.from ? vietnamDayStartUtc(query.from) : undefined,
        to: query.to ? vietnamDayEndUtc(query.to) : undefined,
        q: query.q,
        supplierId: query.supplierId,
        fromOrder: query.fromOrder,
        purchaseOrderId: query.purchaseOrderId,
        cursor: query.cursor,
        take: query.limit + 1,
        departmentId: dataScope === 'department' ? (actorDepartmentId ?? undefined) : undefined,
      }),
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const nextCursor = hasMore ? (page[page.length - 1]?.id ?? null) : null;

    const ids = new Set<string>();
    for (const row of page) {
      ids.add(row.createdBy);
      if (row.approvedBy) ids.add(row.approvedBy);
    }
    const names = ids.size > 0 ? await this.doctorDirectory.getUserFullNames(tenantId, [...ids]) : new Map<string, string>();

    return { items: page.map((row) => this.toSummaryDto(row, row.warehouse.name, row.supplier?.name ?? null, row._count.lines, names)), nextCursor };
  }

  async approve(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, dto: ApproveStockReceiptRequest, meta: RequestMeta): Promise<StockReceiptDetail> {
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);
    // Công tắc duyệt phiếu chi + ca thu ngân cho "Trả ngay": đi qua port tự mở transaction nên lấy TRƯỚC khi mở transaction
    // (docs/DECISIONS.md #296) — hai lần đọc nhẹ, cả với phiếu không có "Trả ngay".
    const purchaseContext = await this.supplierDebtService.loadPurchaseApprovalContext(tenantId, branchId, actorId);
    const orderSettings = await this.clinicConfigReader.getPurchaseOrderSettings(tenantId);

    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.stockReceiptRepository.findByIdAnyWithLines(tx, tenantId, branchId, id);
      if (!existing) throw new NotFoundException();
      if (existing.status !== 'DRAFT') throw new StockReceiptNotDraftError();

      const existingWarehouse = await this.warehouseRepository.findById(tx, tenantId, branchId, existing.warehouseId);
      assertWarehouseInScope(existingWarehouse?.departmentId ?? null, dataScope, actorDepartmentId);

      // Nhận theo Đơn đặt hàng NCC: kiểm lại lúc Duyệt (đơn có thể đã đóng/huỷ hoặc phiếu khác đã nhận phần còn thiếu từ lúc lập Nháp).
      if (existing.purchaseOrderId) {
        await this.purchaseOrderLink.validateReceiptAgainstOrder(
          tx,
          tenantId,
          branchId,
          {
            purchaseOrderId: existing.purchaseOrderId,
            supplierId: existing.supplierId,
            warehouseId: existing.warehouseId,
            lines: existing.lines.map((l) => ({ purchaseOrderLineId: l.purchaseOrderLineId ?? '', drugId: l.drugId, unitCode: l.unitCode, quantity: l.quantity })),
          },
          orderSettings.allowOverReceipt,
        );
      }

      // "Công nợ nhà cung cấp" (docs/DECISIONS.md #180/#182) — ghi PURCHASE + xử lý "Trả ngay" TRƯỚC
      // khi chuyển phiếu sang POSTED, để `prepaidVoucherId` (nếu có) gắn được ngay trong CÙNG lệnh
      // `updateMany` bên dưới (tránh 1 lệnh UPDATE riêng chỉ để gắn cột này).
      let prepaidVoucherId: string | undefined;
      if (existing.receiptType === 'PURCHASE' && existing.supplierId) {
        const supplier = await this.supplierRepository.findById(tx, tenantId, existing.supplierId);
        if (!supplier) throw new NotFoundException();
        const discount = computeInvoiceDiscount({
          totalAmount: Number(existing.totalAmount),
          discountType: existing.discountType,
          discountValue: existing.discountValue !== null ? Number(existing.discountValue) : null,
          lines: existing.lines.map((l) => ({ lineTotal: Number(l.lineAmount), discountType: l.discountType, discountValue: l.discountValue !== null ? Number(l.discountValue) : null })),
        });
        const { prepaidVoucherId: voucherId } = await this.supplierDebtService.recordPurchaseApproval(tx, tenantId, branchId, actorId, {
          supplierId: existing.supplierId,
          supplierName: supplier.name,
          netAmount: BigInt(discount.dueAmount),
          stockReceiptId: id,
          receiptNo: existing.receiptNo,
          occurredAt: existing.occurredAt,
          prepaidAmount: existing.prepaidAmount,
          prepaidPaymentMethodCode: existing.prepaidPaymentMethodCode,
          prepaidCashAccountId: existing.prepaidCashAccountId,
          context: purchaseContext,
          meta,
        });
        prepaidVoucherId = voucherId ?? undefined;
      }

      const count = await this.stockReceiptRepository.approve(tx, tenantId, id, dto.version, actorId, prepaidVoucherId);
      if (count === 0) throw new ConcurrentModificationError();

      await this.applyPostedLines(tx, tenantId, actorId, existing);
      if (existing.purchaseOrderId) await this.purchaseOrderLink.syncStatus(tx, tenantId, actorId, existing.purchaseOrderId);

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'stock_receipt.approved',
        entityType: 'stock_receipt',
        entityId: id,
        beforeJson: { status: 'DRAFT' },
        afterJson: { status: 'POSTED' },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    });

    return this.getById(tenantId, branchId, actorId, dataScope, id);
  }

  /**
   * Kho Thuốc GĐ4 (docs/DECISIONS.md #170) — Kiểm kê phát hiện DƯ: `StockCountService.approve()`
   * gọi hàm này TRONG CÙNG transaction để tự sinh 1 `StockReceipt` (`receiptType='COUNT_SURPLUS'`)
   * đã ở trạng thái `POSTED` NGAY (khác `create()` thường luôn tạo `DRAFT` rồi chờ Duyệt riêng) —
   * dùng lại đúng `applyPostedLines()` cho phần cộng tồn/ghi thẻ kho, không lặp lại logic.
   */
  async createCountSurplusReceipt(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    params: { warehouseId: string; countId: string; occurredAt: Date; countNo: string; lines: StockReceiptLineData[] },
  ): Promise<StockReceiptWithLines> {
    const totalAmount = params.lines.reduce((sum, l) => sum + l.lineAmount, 0n);
    const receiptNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'STOCK_RECEIPT', params.occurredAt);

    const created = await this.stockReceiptRepository.create(tx, tenantId, actorId, {
      receiptNo,
      warehouseId: params.warehouseId,
      supplierId: null,
      receiptType: 'COUNT_SURPLUS',
      occurredAt: params.occurredAt,
      note: `Tự sinh từ phiếu kiểm kê ${params.countNo}`,
      supplierInvoiceNo: null,
      totalAmount,
      discountType: null,
      discountValue: null,
      discountReason: null,
      prepaidAmount: 0n,
      prepaidPaymentMethodCode: null,
      prepaidCashAccountId: null,
      lines: params.lines,
      countId: params.countId,
      transferId: null,
      sourceIssueId: null,
    });

    // Chuyển thẳng DRAFT→POSTED (vừa tạo, version chắc chắn = 1, không tranh chấp ai khác trong
    // cùng transaction) — dùng lại nguyên `approve()` repository, không viết lệnh SQL riêng.
    const postedCount = await this.stockReceiptRepository.approve(tx, tenantId, created.id, created.version, actorId);
    if (postedCount === 0) throw new ConcurrentModificationError();

    await this.applyPostedLines(tx, tenantId, actorId, created);
    return created;
  }

  /**
   * Hoàn tiền MỘT PHẦN theo dòng thuốc (docs/DECISIONS.md #203) — thu ngân chọn "nhập lại kho" cho
   * dòng thuốc khách trả: `InvoiceRefundService` gọi hàm này TRONG CÙNG transaction. Nhận danh sách
   * (dòng phiếu xuất gốc, số lượng trả) rồi GOM THEO PHIẾU XUẤT GỐC — mỗi phiếu xuất sinh đúng 1 phiếu
   * `RETURN_FROM_USE` đã `POSTED` NGAY (không qua Nháp→Duyệt như `create()` lập tay), gắn
   * `sourceIssueId` = phiếu xuất đó, đúng kho đã xuất. Dùng lại `applyPostedLines()` cho phần cộng
   * tồn/ghi thẻ kho.
   *
   * Dữ liệu kho (lô, hạn dùng, giá vốn, kho) tự tra từ chính dòng phiếu xuất — người gọi (module
   * billing) không phải đọc bảng kho. Nhập lại ĐÚNG lô cũ (`applyPostedLines()` tra lô theo
   * `batchNo`), đúng giá vốn lúc xuất, đơn vị CƠ SỞ (số lượng hoá đơn/phiếu xuất vốn đã ở đơn vị cơ sở).
   *
   * Như `createCountSurplusReceipt()`: KHÔNG kiểm quyền/Khoa-Phòng — thao tác hệ thống thay thu ngân
   * (người hoàn không cần `stock_receipt.create`); người gọi chịu trách nhiệm kiểm quyền hoàn tiền.
   *
   * Trả về map `stockIssueLineId → id phiếu nhập hoàn trả` để lưu vết ở từng dòng hoàn.
   */
  async createReturnFromUseReceipts(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    params: { occurredAt: Date; refundNo: string; lines: { stockIssueLineId: string; quantity: number }[] },
  ): Promise<Map<string, string>> {
    const issueLines = await this.stockIssueRepository.findLinesForReturn(tx, tenantId, params.lines.map((l) => l.stockIssueLineId));
    const byId = new Map(issueLines.map((l) => [l.id, l]));

    // Thuốc “N”, “H” đã nộp lại chờ huỷ thì không nhập lại kho để bán (Thông tư 26/2025).
    await this.controlledDrugReturnRepository.lockIssueLines(tx, tenantId, issueLines.map((l) => l.id));
    const returned = await this.controlledDrugReturnRepository.sumReturned(tx, tenantId, issueLines.map((l) => l.id));
    const restocked = returned.size > 0 ? await this.controlledDrugReturnRepository.sumRestocked(tx, tenantId, [...returned.keys()]) : new Map<string, number>();
    for (const { stockIssueLineId: lineId, quantity } of params.lines) {
      if (returned.has(lineId) && returned.get(lineId)! + (restocked.get(lineId) ?? 0) + quantity > (byId.get(lineId)?.quantity ?? 0)) {
        throw new ControlledDrugReturnExceedsDispensedError('Người bệnh đã nộp lại thuốc này để huỷ nên không nhập lại kho được. Bỏ chọn nhập lại kho để hoàn tiền.');
      }
    }

    const groups = new Map<string, { warehouseId: string; lineIds: string[]; lines: { drugId: string; quantity: number; unitCost: bigint; batchNo: string | null; expiryDate: Date | null; manufactureDate: Date | null }[] }>();
    for (const requested of params.lines) {
      const issueLine = byId.get(requested.stockIssueLineId);
      if (!issueLine) {
        throw new UnprocessableEntityException('Dòng phiếu xuất gốc của thuốc cần nhập lại kho không tồn tại.');
      }
      if (issueLine.issue.status !== 'POSTED') {
        throw new UnprocessableEntityException('Phiếu xuất gốc không còn hiệu lực — không nhập lại kho được.');
      }
      const group = groups.get(issueLine.issueId) ?? { warehouseId: issueLine.issue.warehouseId, lineIds: [], lines: [] };
      group.lineIds.push(issueLine.id);
      group.lines.push({
        drugId: issueLine.drugId,
        quantity: requested.quantity,
        unitCost: issueLine.unitCost,
        batchNo: issueLine.batch?.batchNo ?? null,
        expiryDate: issueLine.batch?.expiryDate ?? null,
        manufactureDate: issueLine.batch?.manufactureDate ?? null,
      });
      groups.set(issueLine.issueId, group);
    }

    const drugs = await this.drugRepository.findByIds(tx, tenantId, [...new Set(issueLines.map((l) => l.drugId))]);
    const baseUnitByDrugId = new Map(drugs.map((d) => [d.id, d.baseUnitCode ?? '']));

    const receiptIdByLineId = new Map<string, string>();
    for (const [sourceIssueId, group] of groups) {
      const lines: StockReceiptLineData[] = group.lines.map((l) => ({
        drugId: l.drugId,
        unitCode: baseUnitByDrugId.get(l.drugId) ?? '',
        quantity: l.quantity,
        unitCost: l.unitCost,
        batchNo: l.batchNo,
        expiryDate: l.expiryDate,
        manufactureDate: l.manufactureDate,
        lineAmount: l.unitCost * BigInt(l.quantity),
        discountType: null,
        discountValue: null,
      }));
      const totalAmount = lines.reduce((sum, l) => sum + l.lineAmount, 0n);
      const receiptNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'STOCK_RECEIPT', params.occurredAt);

      const created = await this.stockReceiptRepository.create(tx, tenantId, actorId, {
        receiptNo,
        warehouseId: group.warehouseId,
        supplierId: null,
        receiptType: 'RETURN_FROM_USE',
        occurredAt: params.occurredAt,
        note: `Tự sinh từ phiếu hoàn tiền ${params.refundNo}`,
        supplierInvoiceNo: null,
        totalAmount,
        discountType: null,
        discountValue: null,
        discountReason: null,
        prepaidAmount: 0n,
        prepaidPaymentMethodCode: null,
        prepaidCashAccountId: null,
        lines,
        countId: null,
        transferId: null,
        sourceIssueId,
      });

      const postedCount = await this.stockReceiptRepository.approve(tx, tenantId, created.id, created.version, actorId);
      if (postedCount === 0) throw new ConcurrentModificationError();
      await this.applyPostedLines(tx, tenantId, actorId, created);

      for (const lineId of group.lineIds) receiptIdByLineId.set(lineId, created.id);
    }
    return receiptIdByLineId;
  }

  /**
   * Kho Thuốc GĐ4, phần "Điều chuyển kho" (docs/DECISIONS.md #170) — Xác nhận nhận hàng:
   * `StockTransferService.confirmReceive()` gọi hàm này TRONG CÙNG transaction để tự sinh 1
   * `StockReceipt` (`receiptType='TRANSFER_IN'`) đã ở trạng thái `POSTED` NGAY tại kho ĐÍCH, cộng
   * đúng SL THỰC NHẬN (có thể thấp hơn SL đã xuất) — dùng lại đúng `applyPostedLines()`, không lặp
   * lại logic. `unitCost` của từng dòng ĐÃ snapshot sẵn từ lúc Duyệt xuất
   * (`StockTransferLine.unitCost`), không tính lại/đọc lại giá vốn kho nguồn ở đây.
   */
  async createTransferInReceipt(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    params: { warehouseId: string; transferId: string; occurredAt: Date; transferNo: string; lines: StockReceiptLineData[] },
  ): Promise<StockReceiptWithLines> {
    const totalAmount = params.lines.reduce((sum, l) => sum + l.lineAmount, 0n);
    const receiptNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'STOCK_RECEIPT', params.occurredAt);

    const created = await this.stockReceiptRepository.create(tx, tenantId, actorId, {
      receiptNo,
      warehouseId: params.warehouseId,
      supplierId: null,
      receiptType: 'TRANSFER_IN',
      occurredAt: params.occurredAt,
      note: `Tự sinh từ phiếu điều chuyển kho ${params.transferNo}`,
      supplierInvoiceNo: null,
      totalAmount,
      discountType: null,
      discountValue: null,
      discountReason: null,
      prepaidAmount: 0n,
      prepaidPaymentMethodCode: null,
      prepaidCashAccountId: null,
      lines: params.lines,
      countId: null,
      transferId: params.transferId,
      sourceIssueId: null,
    });

    const postedCount = await this.stockReceiptRepository.approve(tx, tenantId, created.id, created.version, actorId);
    if (postedCount === 0) throw new ConcurrentModificationError();

    await this.applyPostedLines(tx, tenantId, actorId, created);
    return created;
  }

  /**
   * Đợt 2 chi nhánh (docs/DECISIONS.md #233) — hàng bị nhận THIẾU hoặc bị TỪ CHỐI nhận quay VỀ KHO GỬI: `StockTransferService` gọi hàm này TRONG CÙNG
   * transaction để tự sinh 1 `StockReceipt` (`receiptType='TRANSFER_RETURN'`) đã `POSTED` NGAY tại kho GỬI. Đối xứng `createTransferInReceipt()`: dùng
   * đúng `unitCost` đã snapshot lúc Duyệt xuất và nhập lại ĐÚNG lô cũ (`applyPostedLines()` tra lô theo `batchNo`).
   */
  async createTransferReturnReceipt(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    params: { warehouseId: string; transferId: string; occurredAt: Date; transferNo: string; lines: StockReceiptLineData[]; reasonNote: string },
  ): Promise<StockReceiptWithLines> {
    const totalAmount = params.lines.reduce((sum, l) => sum + l.lineAmount, 0n);
    const receiptNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'STOCK_RECEIPT', params.occurredAt);

    const created = await this.stockReceiptRepository.create(tx, tenantId, actorId, {
      receiptNo,
      warehouseId: params.warehouseId,
      supplierId: null,
      receiptType: 'TRANSFER_RETURN',
      occurredAt: params.occurredAt,
      note: `Tự sinh từ phiếu điều chuyển kho ${params.transferNo} — ${params.reasonNote}`,
      supplierInvoiceNo: null,
      totalAmount,
      discountType: null,
      discountValue: null,
      discountReason: null,
      prepaidAmount: 0n,
      prepaidPaymentMethodCode: null,
      prepaidCashAccountId: null,
      lines: params.lines,
      countId: null,
      transferId: params.transferId,
      sourceIssueId: null,
    });

    const postedCount = await this.stockReceiptRepository.approve(tx, tenantId, created.id, created.version, actorId);
    if (postedCount === 0) throw new ConcurrentModificationError();

    await this.applyPostedLines(tx, tenantId, actorId, created);
    return created;
  }

  /** Cộng tồn kho + ghi thẻ kho cho từng dòng của 1 phiếu VỪA chuyển POSTED — dùng chung cho
   * `approve()` (phiếu lập tay) và `createCountSurplusReceipt()` (phiếu tự sinh từ Kiểm kê, GĐ4). */
  private async applyPostedLines(tx: Prisma.TransactionClient, tenantId: string, actorId: string, receipt: StockReceiptWithLines): Promise<void> {
    const drugCache = new Map<string, DrugWithDetails>();
    for (const line of receipt.lines) {
      let drug = drugCache.get(line.drugId);
      if (!drug) {
        const found = await this.drugRepository.findByIdWithDetails(tx, tenantId, line.drugId);
        if (!found) throw new NotFoundException();
        drug = found;
        drugCache.set(line.drugId, drug);
      }

      const { baseQuantity, baseUnitCost } = this.convertLineToBaseUnit(drug, line.unitCode, line.quantity, line.unitCost);
      const reason = RECEIPT_TYPE_TO_LEDGER_REASON[receipt.receiptType];

      let batchId: string | null = null;
      if (drug.isBatchManaged) {
        if (!line.batchNo) throw new UnprocessableEntityException(`Thuốc/vật tư "${drug.name}" quản lý theo lô — phải nhập Số lô.`);
        const batch = await this.inventoryBatchRepository.findByKey(tx, tenantId, drug.id, receipt.warehouseId, line.batchNo);
        if (batch) {
          await this.reconcileBatchManufactureDate(tx, tenantId, actorId, drug.name, batch, line.manufactureDate);
          const existingBalance = await this.stockBalanceRepository.findByKey(tx, tenantId, drug.id, receipt.warehouseId, batch.id);
          const newCost = computeWeightedAverageCost(existingBalance?.quantityOnHand ?? 0, batch.unitCost, baseQuantity, baseUnitCost);
          await this.inventoryBatchRepository.updateCost(tx, tenantId, batch.id, actorId, newCost);
          batchId = batch.id;
        } else {
          const created = await this.inventoryBatchRepository.create(tx, tenantId, actorId, {
            drugId: drug.id,
            warehouseId: receipt.warehouseId,
            batchNo: line.batchNo,
            expiryDate: line.expiryDate,
            manufactureDate: line.manufactureDate,
            unitCost: baseUnitCost,
          });
          batchId = created.id;
        }
        await this.stockBalanceRepository.upsertQuantity(tx, tenantId, actorId, { drugId: drug.id, warehouseId: receipt.warehouseId, batchId, quantityDelta: baseQuantity });
      } else {
        const existingBalance = await this.stockBalanceRepository.findByKey(tx, tenantId, drug.id, receipt.warehouseId, null);
        const newAverage = computeWeightedAverageCost(existingBalance?.quantityOnHand ?? 0, existingBalance?.averageUnitCost ?? 0n, baseQuantity, baseUnitCost);
        await this.stockBalanceRepository.upsertQuantity(tx, tenantId, actorId, {
          drugId: drug.id,
          warehouseId: receipt.warehouseId,
          batchId: null,
          quantityDelta: baseQuantity,
          averageUnitCost: newAverage,
        });
      }

      await this.stockLedgerRepository.create(tx, tenantId, actorId, {
        drugId: drug.id,
        warehouseId: receipt.warehouseId,
        batchId,
        quantityChange: baseQuantity,
        unitCost: baseUnitCost,
        reason,
        sourceReceiptId: receipt.id,
        occurredAt: receipt.occurredAt,
        note: null,
      });

      if (receipt.receiptType === 'PURCHASE') {
        await this.drugRepository.updateLastPurchase(tx, tenantId, drug.id, actorId, baseUnitCost, receipt.occurredAt);
      }
    }
  }

  async reject(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, dto: RejectStockReceiptRequest, meta: RequestMeta): Promise<StockReceiptDetail> {
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);

    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.stockReceiptRepository.findById(tx, tenantId, branchId, id);
      if (!existing) throw new NotFoundException();
      if (existing.status !== 'DRAFT') throw new StockReceiptNotDraftError();

      const warehouse = await this.warehouseRepository.findById(tx, tenantId, branchId, existing.warehouseId);
      assertWarehouseInScope(warehouse?.departmentId ?? null, dataScope, actorDepartmentId);

      const count = await this.stockReceiptRepository.reject(tx, tenantId, id, dto.version, actorId, dto.reason);
      if (count === 0) throw new ConcurrentModificationError();

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'stock_receipt.rejected',
        entityType: 'stock_receipt',
        entityId: id,
        beforeJson: { status: 'DRAFT' },
        afterJson: { status: 'REJECTED', reason: dto.reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    });

    return this.getById(tenantId, branchId, actorId, dataScope, id);
  }

  /** Huỷ phiếu ĐÃ DUYỆT — đảo NGƯỢC đúng các dòng `stock_ledger` mà chính phiếu này đã sinh ra
   * (`sourceReceiptId=id`), KHÔNG tính lại từ `stock_receipt_line`/chuỗi quy đổi hiện tại (tránh
   * lệch nếu đơn vị quy đổi của thuốc đã đổi sau khi phiếu được duyệt). Chặn huỷ nếu tồn hiện có
   * của bất kỳ lô/dòng nào không đủ để trừ ngược (đã bị dùng bớt — GĐ2 chưa có xuất kho nên trường
   * hợp này chỉ xảy ra khi GĐ3 đã chạy, để sẵn logic đúng từ bây giờ). */
  async voidReceipt(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, dto: VoidStockReceiptRequest, meta: RequestMeta): Promise<StockReceiptDetail> {
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, tenantId, actorId, dataScope);

    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.stockReceiptRepository.findById(tx, tenantId, branchId, id);
      if (!existing) throw new NotFoundException();

      const warehouse = await this.warehouseRepository.findById(tx, tenantId, branchId, existing.warehouseId);
      assertWarehouseInScope(warehouse?.departmentId ?? null, dataScope, actorDepartmentId);

      await this.voidPostedCore(tx, tenantId, actorId, existing, dto.version, dto.reason, meta);
    });

    return this.getById(tenantId, branchId, actorId, dataScope, id);
  }

  /**
   * "Công nợ nhà cung cấp" Phần D, mục 5 (docs/DECISIONS.md #180/#182) — Tầng 2 "Huỷ chứng từ" khi
   * `SupplierDebtService.approveAdjustment()` duyệt 1 "Đề nghị huỷ" (`VOID_REQUEST`, người KHÔNG có
   * `stock_receipt.approve` đã lập). Chạy TRONG transaction của caller (nhận `tx`, không tự mở
   * transaction riêng) — cùng khuôn `createCountSurplusReceipt()`/`createTransferInReceipt()`
   * (method nội bộ "hệ thống tự sinh/thao tác thay", KHÔNG kiểm `dataScope`/Khoa-Phòng — người duyệt
   * chỉ cần `supplier_debt.approve`, đã chốt qua AskUserQuestion). Đọc `version` hiện tại NGAY TRƯỚC
   * khi huỷ (không nhận từ caller — caller không biết trước).
   */
  async voidPostedForAdjustment(tx: Prisma.TransactionClient, tenantId: string, branchId: string, actorId: string, id: string, reason: string, meta: RequestMeta): Promise<void> {
    const existing = await this.stockReceiptRepository.findById(tx, tenantId, branchId, id);
    if (!existing) throw new NotFoundException();
    await this.voidPostedCore(tx, tenantId, actorId, existing, existing.version, reason, meta);
  }

  /** Lõi "Huỷ phiếu nhập ĐÃ Duyệt" dùng chung cho `voidReceipt()` (Huỷ trực tiếp, đã qua kiểm
   * `dataScope`) và `voidPostedForAdjustment()` (hệ thống thực thi thay lúc duyệt "Đề nghị huỷ") —
   * tách khỏi `voidReceipt()` (24/09/2026) để CẢ HAI đường đều tự đảo công nợ NCC trong CÙNG
   * transaction (đúng đặc tả mục 4.1 tầng 2, thay vì gọi lại public API mở transaction riêng — mất
   * tính nguyên tử giữa Huỷ chứng từ và đảo công nợ). */
  private async voidPostedCore(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    existing: StockReceipt,
    expectedVersion: number,
    reason: string,
    meta: RequestMeta,
  ): Promise<void> {
    if (existing.status !== 'POSTED') throw new StockReceiptVoidNotAllowedError('Phiếu này chưa được duyệt hoặc đã bị huỷ trước đó.');

    const originalEntries = await this.stockLedgerRepository.listForSourceReceipt(tx, tenantId, existing.id);

    for (const entry of originalEntries) {
      const balance = await this.stockBalanceRepository.findByKey(tx, tenantId, entry.drugId, entry.warehouseId, entry.batchId);
      if (!balance || balance.quantityOnHand < entry.quantityChange) {
        throw new StockReceiptVoidNotAllowedError();
      }
    }

    const count = await this.stockReceiptRepository.voidPosted(tx, tenantId, existing.id, expectedVersion, actorId, reason);
    if (count === 0) throw new ConcurrentModificationError();

    for (const entry of originalEntries) {
      await this.stockLedgerRepository.create(tx, tenantId, actorId, {
        drugId: entry.drugId,
        warehouseId: entry.warehouseId,
        batchId: entry.batchId,
        quantityChange: -entry.quantityChange,
        unitCost: entry.unitCost,
        reason: 'RECEIPT_VOID',
        sourceReceiptId: existing.id,
        occurredAt: new Date(),
        note: 'Đảo dòng thẻ kho do huỷ phiếu nhập kho',
      });
      await this.stockBalanceRepository.upsertQuantity(tx, tenantId, actorId, {
        drugId: entry.drugId,
        warehouseId: entry.warehouseId,
        batchId: entry.batchId,
        quantityDelta: -entry.quantityChange,
      });
    }

    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'stock_receipt.voided',
      entityType: 'stock_receipt',
      entityId: existing.id,
      afterJson: { reason, reversedEntryCount: originalEntries.length },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    // Phần D, Tầng 2 — tự đảo công nợ NCC TRONG CÙNG transaction nếu phiếu này gắn NCC (PURCHASE có
    // supplierId). No-op (không tìm thấy bút toán PURCHASE gốc) cho mọi receiptType khác.
    if (existing.receiptType === 'PURCHASE' && existing.supplierId) {
      await this.supplierDebtService.reverseStockEntry(tx, tenantId, actorId, { stockReceiptId: existing.id, stockIssueId: null }, reason, meta);
    }
    // Đơn đặt hàng NCC (#298 giai đoạn 2): số đã nhận giảm → trạng thái đơn lùi theo.
    if (existing.purchaseOrderId) await this.purchaseOrderLink.syncStatus(tx, tenantId, actorId, existing.purchaseOrderId);
  }

  /** Chi nhánh phụ không lập được Phiếu nhập mua hàng khi tắt "đặt hàng NCC riêng"; phiếu nhận theo đơn phải khớp đơn (NCC, kho, mặt hàng, đơn vị) và không nhận vượt. */
  private async assertPurchaseOrderRules(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    dto: CreateStockReceiptRequest,
    settings: { branchPurchasingEnabled: boolean; allowOverReceipt: boolean } | null,
  ): Promise<void> {
    if (dto.receiptType !== 'PURCHASE' || !settings) return;
    await this.purchaseOrderLink.assertBranchMayPurchase(tx, tenantId, branchId, settings.branchPurchasingEnabled);
    if (!dto.purchaseOrderId) return;
    await this.purchaseOrderLink.validateReceiptAgainstOrder(
      tx,
      tenantId,
      branchId,
      {
        purchaseOrderId: dto.purchaseOrderId,
        supplierId: dto.supplierId ?? null,
        warehouseId: dto.warehouseId,
        lines: dto.lines.map((l) => ({ purchaseOrderLineId: l.purchaseOrderLineId ?? '', drugId: l.drugId, unitCode: l.unitCode, quantity: l.quantity })),
      },
      settings.allowOverReceipt,
    );
  }

  // ============ helpers ============

  /** "Nhập hoàn trả từ bệnh nhân/khoa phòng" (docs/DECISIONS.md #195) — `sourceIssueId` (nếu có,
   * TUỲ CHỌN) phải là phiếu xuất ĐÃ DUYỆT tồn tại trong đúng tenant. Không chọn (`undefined`) luôn
   * hợp lệ — chủ dự án yêu cầu chủ động KHÔNG bắt buộc, không tìm ra phiếu xuất gốc vẫn phải lập
   * được phiếu trả hàng vào kho. Cùng khuôn `validateReturnSupplierRefs()` của `StockIssueService`. */
  private async validateSourceIssueRef(tx: Prisma.TransactionClient, tenantId: string, branchId: string, sourceIssueId: string | null | undefined): Promise<void> {
    if (!sourceIssueId) return;
    const issue = await this.stockIssueRepository.findById(tx, tenantId, branchId, sourceIssueId);
    if (!issue || issue.status !== 'POSTED') {
      throw new UnprocessableEntityException('Phiếu xuất gốc không hợp lệ — phải là phiếu xuất ĐÃ DUYỆT.');
    }
  }

  /**
   * Phiếu nhập hoàn trả lập TAY có chọn "Phiếu xuất gốc" (#195) — tổng số lượng nhập lại từng thuốc (kể cả các
   * phiếu hoàn trả Nháp/Đã duyệt khác cùng phiếu xuất gốc, kể cả phiếu tự sinh từ "Hoàn tiền thuốc" #203) KHÔNG
   * được vượt số đã xuất của thuốc đó trên phiếu xuất gốc, thuốc không có trên phiếu xuất gốc cũng bị chặn.
   * Không chọn phiếu xuất gốc → không có gì để đối chiếu (giữ nguyên quyết định #195: không bắt buộc). So sánh
   * ở đơn vị CƠ SỞ (phiếu xuất luôn lưu đơn vị cơ sở, dòng nhập có thể đơn vị đóng gói). `excludeReceiptId` = phiếu
   * đang sửa (không tự cộng dồn với chính mình).
   */
  private async assertReturnWithinIssued(
    tx: Prisma.TransactionClient,
    tenantId: string,
    receiptType: string,
    sourceIssueId: string | null | undefined,
    lines: StockReceiptLineData[],
    excludeReceiptId?: string,
  ): Promise<void> {
    if (receiptType !== 'RETURN_FROM_USE' || !sourceIssueId) return;
    const issued = await this.stockIssueRepository.sumIssuedQuantityByDrug(tx, tenantId, sourceIssueId);
    const prior = await this.stockReceiptRepository.listReturnLinesForSourceIssue(tx, tenantId, sourceIssueId, excludeReceiptId);

    const drugCache = new Map<string, DrugWithDetails>();
    // `lenient`: các dòng nhập lại TRƯỚC ĐÓ là lịch sử đã duyệt — nếu chuỗi đơn vị đã sửa sau đó, không để chặn oan các lần nhập lại mới (đơn vị dòng đang lập được `buildLineData` kiểm riêng).
    const toBase = async (drugId: string, unitCode: string, quantity: number): Promise<number> => {
      const cached = drugCache.get(drugId);
      const drug = cached ?? (await this.drugRepository.findByIdWithDetails(tx, tenantId, drugId));
      if (!drug) throw new NotFoundException();
      drugCache.set(drugId, drug);
      return this.convertLineToBaseUnit(drug, unitCode, quantity, 0n, { lenient: true }).baseQuantity;
    };

    const returnedBefore = new Map<string, number>();
    for (const p of prior) {
      returnedBefore.set(p.drugId, (returnedBefore.get(p.drugId) ?? 0) + (await toBase(p.drugId, p.unitCode, p.quantity)));
    }
    const returningNow = new Map<string, number>();
    for (const l of lines) {
      returningNow.set(l.drugId, (returningNow.get(l.drugId) ?? 0) + (await toBase(l.drugId, l.unitCode, l.quantity)));
    }
    for (const [drugId, quantity] of returningNow) {
      const issuedQty = issued.get(drugId) ?? 0;
      const before = returnedBefore.get(drugId) ?? 0;
      if (quantity + before > issuedQty) {
        const name = drugCache.get(drugId)?.name ?? '';
        throw new UnprocessableEntityException(
          issuedQty === 0
            ? `"${name}" không có trên phiếu xuất gốc đã chọn.`
            : `Số lượng nhập lại "${name}" vượt số đã xuất theo phiếu xuất gốc (đã xuất ${issuedQty}, đã nhập lại trước đó ${before}, còn nhập lại được ${Math.max(0, issuedQty - before)}).`,
        );
      }
    }
  }

  /** Lô đã có (#297 GĐ2): lô chưa có Ngày sản xuất mà dòng nhập có → điền vào; lô đã có mà khác ngày → chặn, báo rõ để sửa. */
  private async reconcileBatchManufactureDate(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    drugName: string,
    batch: { id: string; batchNo: string; manufactureDate: Date | null },
    incoming: Date | null,
  ): Promise<void> {
    if (!incoming) return;
    if (!batch.manufactureDate) {
      await this.inventoryBatchRepository.fillManufactureDate(tx, tenantId, batch.id, actorId, incoming);
      return;
    }
    if (batch.manufactureDate.getTime() !== incoming.getTime()) {
      const display = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('/');
      throw new UnprocessableEntityException(
        `Lô "${batch.batchNo}" của "${drugName}" đã có Ngày sản xuất ${display(batch.manufactureDate)}, khác ${display(incoming)} trên phiếu. Sửa lại Ngày sản xuất hoặc Số lô.`,
      );
    }
  }

  private async buildLineData(tx: Prisma.TransactionClient, tenantId: string, lines: CreateStockReceiptRequest['lines']): Promise<StockReceiptLineData[]> {
    const result: StockReceiptLineData[] = [];
    const drugCache = new Map<string, DrugWithDetails>();
    for (const line of lines) {
      let drug = drugCache.get(line.drugId);
      if (!drug) {
        const found = await this.drugRepository.findByIdWithDetails(tx, tenantId, line.drugId);
        if (!found) throw new NotFoundException();
        drug = found;
        drugCache.set(line.drugId, drug);
      }
      // Đơn vị dòng phải là đơn vị cơ sở hoặc thuộc bảng quy đổi (#275) — chặn từ lúc lập Nháp, không đợi tới lúc Duyệt.
      this.assertLineUnitInChain(drug, line.unitCode);
      if (drug.isBatchManaged && !line.batchNo) {
        throw new UnprocessableEntityException(`Thuốc/vật tư "${drug.name}" quản lý theo lô — phải nhập Số lô.`);
      }
      // Ngày sản xuất (#297 GĐ2): không sau hôm nay (giờ Việt Nam), phải trước hạn dùng — chặn từ lúc lập Nháp.
      const manufactureIssue = checkManufactureDate(line.manufactureDate, line.expiryDate, getVietnamDateString());
      if (manufactureIssue) throw new UnprocessableEntityException(`"${drug.name}": ${MANUFACTURE_DATE_ISSUE_MESSAGES[manufactureIssue]}`);
      result.push({
        drugId: line.drugId,
        unitCode: line.unitCode,
        quantity: line.quantity,
        unitCost: BigInt(line.unitCost),
        batchNo: line.batchNo ?? null,
        expiryDate: line.expiryDate ? new Date(`${line.expiryDate}T00:00:00Z`) : null,
        manufactureDate: line.manufactureDate ? new Date(`${line.manufactureDate}T00:00:00Z`) : null,
        lineAmount: BigInt(line.quantity) * BigInt(line.unitCost),
        discountType: (line.discountType ?? null) as DiscountType | null,
        discountValue: line.discountValue != null ? BigInt(line.discountValue) : null,
        purchaseOrderLineId: line.purchaseOrderLineId ?? null,
      });
    }
    return result;
  }

  /** Đơn vị của 1 dòng phiếu nhập phải là đơn vị cơ sở hoặc nằm trong bảng quy đổi của mặt hàng
   * (#275). `drug.baseUnitCode` rỗng (dữ liệu cũ trước GĐ1) → không có chuỗi để đối chiếu, bỏ qua. */
  private assertLineUnitInChain(drug: DrugWithDetails, unitCode: string): void {
    if (!drug.baseUnitCode || unitCode === drug.baseUnitCode) return;
    if (!drug.units.some((u) => u.unitCode === unitCode)) {
      throw new StockReceiptLineUnitInvalidError(drug.name, unitCode);
    }
  }

  /** Quy đổi số lượng/giá của 1 dòng sang đơn vị CƠ SỞ. `drug.baseUnitCode` rỗng (dữ liệu cũ trước
   * GĐ1) → coi `unitCode` của dòng CHÍNH LÀ đơn vị cơ sở (không quy đổi gì). Đơn vị ngoài chuỗi →
   * ném `StockReceiptLineUnitInvalidError` (#275) thay vì âm thầm coi hệ số 1; `lenient` CHỈ dùng
   * khi đọc lại dòng LỊCH SỬ đã duyệt (chuỗi có thể đã sửa sau đó), không dùng khi ghi tồn. */
  private convertLineToBaseUnit(
    drug: DrugWithDetails,
    unitCode: string,
    quantity: number,
    unitCost: bigint,
    options: { lenient?: boolean } = {},
  ): { baseQuantity: number; baseUnitCost: bigint } {
    if (!drug.baseUnitCode || unitCode === drug.baseUnitCode) {
      return { baseQuantity: quantity, baseUnitCost: unitCost };
    }
    if (!options.lenient) this.assertLineUnitInChain(drug, unitCode);
    const levels = computeUnitConversion(drug.baseUnitCode, drug.units);
    const level = levels.find((l) => l.unitCode === unitCode);
    const factor = level?.factorToBaseUnit ?? 1;
    const baseQuantity = quantity * factor;
    // unitCost là giá/1 đơn vị `unitCode` → giá/1 đơn vị CƠ SỞ = unitCost / factor, round-half-up.
    const divisor = BigInt(factor);
    const quotient = unitCost / divisor;
    const remainder = unitCost % divisor;
    const baseUnitCost = remainder * 2n >= divisor ? quotient + 1n : quotient;
    return { baseQuantity, baseUnitCost };
  }

  private toSummaryDto(
    row: StockReceipt & { sourceIssue: { issueNo: string } | null; purchaseOrder?: { orderNo: string } | null },
    warehouseName: string,
    supplierName: string | null,
    lineCount: number,
    names: Map<string, string>,
  ): StockReceiptSummary {
    return {
      id: row.id,
      receiptNo: row.receiptNo,
      receiptType: row.receiptType,
      status: row.status,
      warehouseId: row.warehouseId,
      warehouseName,
      supplierId: row.supplierId,
      supplierName,
      occurredAt: row.occurredAt.toISOString(),
      note: row.note,
      supplierInvoiceNo: row.supplierInvoiceNo,
      totalAmount: Number(row.totalAmount),
      discountType: row.discountType,
      discountValue: row.discountValue !== null ? Number(row.discountValue) : null,
      discountReason: row.discountReason,
      prepaidAmount: Number(row.prepaidAmount),
      prepaidPaymentMethodCode: row.prepaidPaymentMethodCode,
      prepaidCashAccountId: row.prepaidCashAccountId,
      prepaidVoucherId: row.prepaidVoucherId,
      sourceIssueId: row.sourceIssueId,
      sourceIssueNo: row.sourceIssue?.issueNo ?? null,
      purchaseOrderId: row.purchaseOrderId,
      purchaseOrderNo: row.purchaseOrder?.orderNo ?? null,
      lineCount,
      createdByName: names.get(row.createdBy) ?? 'Không rõ',
      approvedByName: row.approvedBy ? (names.get(row.approvedBy) ?? 'Không rõ') : null,
      approvedAt: row.approvedAt?.toISOString() ?? null,
      rejectionReason: row.rejectionReason,
      voided: row.deletedAt !== null,
      version: row.version,
    };
  }

  private toLineDetailDto(row: StockReceiptWithLines, warehouseName: string, supplierName: string | null, names: Map<string, string>): StockReceiptDetail {
    // Chiết khấu (Kho Thuốc GĐ4, docs/DECISIONS.md #170) — tái dùng NGUYÊN `computeInvoiceDiscount()`
    // đã có ở Thu ngân (#137), map `lineAmount`→`lineTotal` (tên khác nhau, cùng ý nghĩa "thành tiền
    // dòng trước chiết khấu"). `lines[].discountType!=null` bất kỳ dòng nào ⇒ mode PER_LINE, BỎ QUA
    // discount cấp header — đúng logic hàm dùng chung, KHÔNG viết lại.
    const discount = computeInvoiceDiscount({
      totalAmount: Number(row.totalAmount),
      discountType: row.discountType,
      discountValue: row.discountValue !== null ? Number(row.discountValue) : null,
      lines: row.lines.map((l) => ({
        lineTotal: Number(l.lineAmount),
        discountType: l.discountType,
        discountValue: l.discountValue !== null ? Number(l.discountValue) : null,
      })),
    });
    return {
      ...this.toSummaryDto(row, warehouseName, supplierName, row.lines.length, names),
      discountMode: discount.mode,
      discountAmount: discount.discountAmount,
      netAmount: discount.dueAmount,
      lines: row.lines.map((line) => ({
        id: line.id,
        drugId: line.drugId,
        drugCode: line.drug.code,
        drugName: line.drug.name,
        unitCode: line.unitCode,
        quantity: line.quantity,
        unitCost: Number(line.unitCost),
        batchNo: line.batchNo,
        expiryDate: line.expiryDate ? line.expiryDate.toISOString().slice(0, 10) : null,
        manufactureDate: line.manufactureDate ? line.manufactureDate.toISOString().slice(0, 10) : null,
        lineAmount: Number(line.lineAmount),
        discountType: line.discountType,
        discountValue: line.discountValue !== null ? Number(line.discountValue) : null,
        discountAmount: computeDiscountAmount(Number(line.lineAmount), line.discountType, line.discountValue !== null ? Number(line.discountValue) : null),
        purchaseOrderLineId: line.purchaseOrderLineId,
      })),
    };
  }

}
