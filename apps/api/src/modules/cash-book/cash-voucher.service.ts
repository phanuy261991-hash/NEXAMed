import { ForbiddenException, Inject, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import {
  CASHIER_SHIFT_READER_PORT,
  CashVoucherNotEditableError,
  CashVoucherNotPendingApprovalError,
  CLINIC_CONFIG_READER_PORT,
  ConcurrentModificationError,
  DOCTOR_DIRECTORY_PORT,
  maxDataScope,
  resolveRecentDateRange,
  type CashierShiftReaderPort,
  type ClinicConfigReaderPort,
  type DoctorDirectoryPort,
} from '@nexamed/core';
import type {
  CashVoucher as CashVoucherDto,
  CreateCashVoucherRequest,
  DataScope,
  ListCashVouchersQuery,
  ListCashVouchersResponse,
  RejectCashVoucherRequest,
  UpdateCashVoucherRequest,
  VoidCashVoucherRequest,
} from '@nexamed/shared';
import type { CashVoucher } from '@prisma/client';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findScopesForUserPermission } from '../../infrastructure/persistence/permission-lookup.helper';
import type { RequestMeta } from '../../common/request-meta';
import { BusinessCodeService } from '../clinic/business-code.service';
import { SupplierDebtService } from '../supplier-debt/supplier-debt.service';
import { CashAccountRepository } from './cash-account.repository';
import { CashVoucherRepository, type UpdateCashVoucherData } from './cash-voucher.repository';

/**
 * "Thu chi tại quầy" (Sổ quỹ & Thu chi GĐ1, mockup Artifact duyệt trước khi code) — Phiếu thu/chi
 * ngoài dịch vụ khám (tiền điện/nước, bán phế liệu...). Đơn giản hơn `InvoiceService`/
 * `CashierShiftService` ở chỗ KHÔNG có luồng trạng thái phức tạp (chỉ 3 trạng thái tuyến tính,
 * không có "sửa sau khi chốt"/"xử lý chênh lệch") nhưng CÓ 2 điều kiện khoá sửa/huỷ:
 * (1) đã bị Từ chối (`REJECTED`, chỉ đọc — lập phiếu mới thay vì hồi sinh); (2) ca thu ngân gắn
 * với phiếu (nếu có) đã chốt — cùng nguyên tắc "Chốt ca" tự khoá số liệu của chính nó. **Ngoại lệ
 * (2026-09-08, docs/DECISIONS.md #129)**: `clinic_admin` (`cashier_shift.manage`) được Huỷ (không
 * phải Sửa) XUYÊN qua khoá (2) — đường sửa sai duy nhất khi lỗi chỉ phát hiện sau khi đã chốt ca,
 * xem `voidVoucher()`.
 */
@Injectable()
export class CashVoucherService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly cashVoucherRepository: CashVoucherRepository,
    private readonly cashAccountRepository: CashAccountRepository,
    private readonly businessCodeService: BusinessCodeService,
    private readonly supplierDebtService: SupplierDebtService,
    @Inject(CASHIER_SHIFT_READER_PORT) private readonly cashierShiftReader: CashierShiftReaderPort,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfigReader: ClinicConfigReaderPort,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
  ) {}

  async create(tenantId: string, branchId: string, actorId: string, dto: CreateCashVoucherRequest, meta: RequestMeta): Promise<CashVoucherDto> {
    // "Chuyển quỹ" (GĐ2) — di chuyển tiền giữa 2 quỹ NỘI BỘ, không phải Thu/Chi thật: server luôn
    // ép direction='EXPENSE' (nghĩa: cashAccountId là quỹ NGUỒN bị trừ, counterAccountId là quỹ
    // ĐÍCH được cộng), KHÔNG có Loại thu chi, KHÔNG qua duyệt (tiền vẫn ở lại phòng khám, rủi ro
    // thấp hơn phiếu CHI thật — xem `.claude/plans/jiggly-meandering-leaf.md` quyết định #3/#4).
    const isTransfer = Boolean(dto.counterAccountId);
    const direction = isTransfer ? 'EXPENSE' : dto.direction!;

    // Đúng khuôn InvoiceService.markPaid() — port tự mở transaction đọc riêng, resolve TRƯỚC
    // transaction chính, không lồng runInTenantScope.
    const cashierShiftId = await this.cashierShiftReader.getRelevantOpenShiftId(tenantId, branchId, actorId);
    // Chỉ phiếu CHI THẬT mới cần duyệt (chủ đích — tiền ra khỏi két mới cần kiểm soát chặt, phiếu
    // THU và Chuyển quỹ không ảnh hưởng, xem comment `cashVoucherApprovalEnabled` ở packages/shared/src/clinic.ts).
    const approvalEnabled = !isTransfer && direction === 'EXPENSE' && (await this.clinicConfigReader.getCashVoucherApprovalEnabled(tenantId));

    const created = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const account = await this.cashAccountRepository.findById(tx, tenantId, branchId, dto.cashAccountId);
      if (!account) {
        throw new NotFoundException();
      }
      if (isTransfer) {
        const counterAccount = await this.cashAccountRepository.findByIdAnyBranch(tx, tenantId, dto.counterAccountId!);
        if (!counterAccount) {
          throw new NotFoundException();
        }
        // Đợt 2 chi nhánh (#233): chuyển quỹ chỉ giữa hai quỹ CÙNG chi nhánh — đưa tiền sang chi nhánh khác phải chi ở nơi này rồi thu ở nơi kia.
        if (counterAccount.branchId !== branchId) {
          throw new UnprocessableEntityException('Chuyển quỹ chỉ được thực hiện giữa hai quỹ cùng chi nhánh.');
        }
        // Chuyển quỹ LẬP TAY chỉ cho ai có `cash_account.manage` (mặc định chỉ clinic_admin) —
        // KHÁC hẳn `cash_voucher.create` (receptionist cũng có) gác chung cho endpoint này. Tránh
        // mở lỗ hổng để lễ tân tự ý điều chuyển tiền giữa 2 quỹ bất kỳ, kể cả rút khỏi két riêng
        // của người khác (`.claude/plans/jiggly-meandering-leaf.md` quyết định #6). Phiếu tự sinh
        // lúc Chốt ca (Thủ quỹ riêng) KHÔNG qua nhánh này (gọi thẳng repository, không qua Service).
        const scopes = await findScopesForUserPermission(tx, tenantId, actorId, 'cash_account', 'manage');
        if (maxDataScope(scopes) === 'none') {
          throw new ForbiddenException({ code: 'PERMISSION_SCOPE_DENIED', message: 'Chỉ tài khoản có quyền quản lý quỹ mới lập được phiếu chuyển quỹ.' });
        }
      }

      const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : new Date();
      const codeType = isTransfer ? 'CASH_TRANSFER' : direction === 'INCOME' ? 'CASH_RECEIPT' : 'CASH_PAYMENT';
      const voucherNo = await this.businessCodeService.generate(tx, tenantId, actorId, codeType, occurredAt);
      const status = approvalEnabled ? 'PENDING_APPROVAL' : 'POSTED';

      const row = await this.cashVoucherRepository.create(tx, tenantId, actorId, {
        voucherNo,
        direction,
        incomeExpenseTypeCode: isTransfer ? null : (dto.incomeExpenseTypeCode ?? null),
        cashAccountId: dto.cashAccountId,
        counterAccountId: isTransfer ? dto.counterAccountId : null,
        paymentMethodCode: dto.paymentMethodCode,
        amount: BigInt(dto.amount),
        occurredAt,
        partnerName: dto.partnerName ?? null,
        description: dto.description,
        note: dto.note ?? null,
        status,
        cashierShiftId,
      });

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'cash_voucher.created',
        entityType: 'cash_voucher',
        entityId: row.id,
        afterJson: { voucherNo, direction, isTransfer, amount: dto.amount, status },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return row;
    });

    return this.toDto(tenantId, created);
  }

  async getById(tenantId: string, branchId: string, dataScope: DataScope, actorId: string, id: string): Promise<CashVoucherDto> {
    const row = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.cashVoucherRepository.findByIdAny(tx, tenantId, branchId, id));
    if (!row || (dataScope === 'personal' && row.createdBy !== actorId)) {
      throw new NotFoundException();
    }
    return this.toDto(tenantId, row);
  }

  /** `to` mặc định = hôm nay (giờ Việt Nam), `from` mặc định = 90 ngày trước `to` — chỉ áp dụng khi
   * client bỏ trống tham số tương ứng (S6-03 #142). */
  private resolveDateRange(query: ListCashVouchersQuery): { from: Date; to: Date } {
    return resolveRecentDateRange(query.from, query.to);
  }

  /** Phạm vi `personal` chỉ thấy (và chỉ cộng) phiếu do chính mình lập — cùng quy tắc `getById()`. */
  async list(tenantId: string, branchId: string, dataScope: DataScope, actorId: string, query: ListCashVouchersQuery): Promise<ListCashVouchersResponse> {
    // S6-03 (rà soát bảo mật): `from`/`to` bỏ trống trước đây khiến Prisma bỏ hẳn điều kiện lọc
    // ngày, trả VỀ TOÀN BỘ lịch sử thu-chi của tenant không giới hạn — vi phạm .claude/docs/
    // security-audit.md ("không thêm endpoint trả danh sách... không phân trang"). Web luôn gửi
    // kèm from/to (mặc định "đầu tháng → hôm nay", CashVoucherListPage.tsx) nên hành vi UI không
    // đổi; chỉ chặn đường gọi API trực tiếp bỏ qua bộ lọc. Mặc định 90 ngày gần nhất — không ép
    // `from`/`to` bắt buộc ở schema để không phá `cash-voucher-http.spec.ts` đang gọi không kèm
    // tham số (kỳ vọng thấy MỌI phiếu test vừa tạo, thường trong vài giây/phút gần đây).
    const { from, to } = this.resolveDateRange(query);
    const rows = await this.unitOfWork.runInTenantScope(tenantId, (tx) =>
      this.cashVoucherRepository.list(tx, tenantId, {
        branchIds: [branchId],
        from,
        to,
        direction: query.direction,
        status: query.status,
        cashierShiftId: query.cashierShiftId,
        createdBy: dataScope === 'personal' ? actorId : undefined,
      }),
    );

    let totalIncomeAmount = 0;
    let totalExpenseAmount = 0;
    let pendingApprovalCount = 0;
    for (const row of rows) {
      if (row.deletedAt) continue; // Phiếu đã huỷ vẫn HIỆN trong `items` (xem findByIdAny/list) nhưng không tính vào tổng kết.
      if (row.status === 'PENDING_APPROVAL') pendingApprovalCount += 1;
      if (row.status !== 'POSTED') continue;
      if (row.counterAccountId) continue; // Chuyển quỹ (GĐ2) — không phải Thu/Chi thật, loại khỏi tổng kết trang này (xem Sổ quỹ/Báo cáo dòng tiền).
      if (row.direction === 'INCOME') totalIncomeAmount += Number(row.amount);
      else totalExpenseAmount += Number(row.amount);
    }

    const items = await this.toDtoList(tenantId, rows);
    return { items, totalIncomeAmount, totalExpenseAmount, pendingApprovalCount };
  }

  async update(tenantId: string, branchId: string, dataScope: DataScope, actorId: string, id: string, dto: UpdateCashVoucherRequest, meta: RequestMeta): Promise<CashVoucherDto> {
    const existing = await this.findOwnedOrThrow(tenantId, branchId, dataScope, actorId, id);
    await this.assertEditable(tenantId, existing);

    const patch: UpdateCashVoucherData = {};
    if (dto.incomeExpenseTypeCode !== undefined) patch.incomeExpenseTypeCode = dto.incomeExpenseTypeCode;
    if (dto.cashAccountId !== undefined) patch.cashAccountId = dto.cashAccountId;
    if (dto.counterAccountId !== undefined) patch.counterAccountId = dto.counterAccountId;
    if (dto.paymentMethodCode !== undefined) patch.paymentMethodCode = dto.paymentMethodCode;
    if (dto.amount !== undefined) patch.amount = BigInt(dto.amount);
    if (dto.occurredAt !== undefined) patch.occurredAt = new Date(dto.occurredAt);
    if (dto.partnerName !== undefined) patch.partnerName = dto.partnerName;
    if (dto.description !== undefined) patch.description = dto.description;
    if (dto.note !== undefined) patch.note = dto.note;

    const updated = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      for (const accountId of [dto.cashAccountId, dto.counterAccountId]) {
        if (accountId && !(await this.cashAccountRepository.findById(tx, tenantId, branchId, accountId))) {
          throw new NotFoundException();
        }
      }
      const count = await this.cashVoucherRepository.updateIfVersionMatches(tx, tenantId, id, dto.version, actorId, patch);
      if (count === 0) {
        throw new ConcurrentModificationError();
      }
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'cash_voucher.updated',
        entityType: 'cash_voucher',
        entityId: id,
        afterJson: { ...patch, amount: patch.amount?.toString() },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return this.cashVoucherRepository.findById(tx, tenantId, branchId, id);
    });
    return this.toDto(tenantId, updated!);
  }

  /**
   * Huỷ phiếu — điều kiện khoá RIÊNG với `update()`/`assertEditable()` (docs/DECISIONS.md #129,
   * chủ dự án phản hồi trực tiếp "không có đường lui khi nhập sai"): (1) đã Từ chối/tự sinh vẫn
   * chặn TUYỆT ĐỐI, kể cả admin — REJECTED chưa từng POSTED nên không có gì để huỷ, phiếu tự sinh
   * lúc Chốt ca (Thủ quỹ riêng) gắn 1-1 với snapshot của chính ca đó, huỷ tay sẽ làm lệch số liệu
   * đã chốt; (2) ca CHỨA phiếu đã Chốt — mặc định khoá như `update()`, NHƯNG `clinic_admin`
   * (`cashier_shift.manage`, đúng quyền "Mở khoá để sửa" đã có, không thêm permission mới) được
   * phép Huỷ XUYÊN qua khoá này. Cố ý KHÔNG mở lại đường Sửa (đổi số tại chỗ) xuyên ca đã chốt —
   * giữ nguyên bản ghi lịch sử đã in ra lúc chốt ca, đúng triết lý "sửa = bản ghi mới" của
   * `CLAUDE.md`: muốn điều chỉnh thì Huỷ phiếu sai rồi lập phiếu mới ở ngày hiện tại.
   */
  async voidVoucher(tenantId: string, branchId: string, dataScope: DataScope, actorId: string, id: string, dto: VoidCashVoucherRequest, meta: RequestMeta): Promise<CashVoucherDto> {
    const existing = await this.findOwnedOrThrow(tenantId, branchId, dataScope, actorId, id);
    if (existing.status === 'REJECTED' || existing.isAutoGenerated) {
      throw new CashVoucherNotEditableError();
    }
    // Đúng khuôn "port tự mở transaction đọc riêng, không lồng bên trong tx" — gọi TRƯỚC transaction
    // chính, giống `assertEditable()`/`create()` (Chuyển quỹ) đã làm.
    const shiftClosed = existing.cashierShiftId ? !(await this.cashierShiftReader.isCashierShiftOpen(tenantId, existing.cashierShiftId)) : false;

    const updated = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      if (shiftClosed) {
        const scopes = await findScopesForUserPermission(tx, tenantId, actorId, 'cashier_shift', 'manage');
        if (maxDataScope(scopes) === 'none') {
          throw new CashVoucherNotEditableError();
        }
      }

      const count = await this.cashVoucherRepository.voidById(tx, tenantId, id, dto.version, actorId, dto.reason);
      if (count === 0) {
        throw new ConcurrentModificationError();
      }
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'cash_voucher.voided',
        entityType: 'cash_voucher',
        entityId: id,
        afterJson: { reason: dto.reason, forcedAfterShiftClosed: shiftClosed },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      // "Công nợ nhà cung cấp" (#180/#182) — voucher gắn NCC vừa bị huỷ, đảo bút toán PAYMENT/
      // REFUND_RECEIVED nếu có (no-op nếu voucher chưa từng POSTED, xem `reverseVoucherPayment()`).
      if (existing.supplierId) {
        await this.supplierDebtService.reverseVoucherPayment(tx, tenantId, actorId, existing, dto.reason, meta);
      }
      // `findById` lọc `deletedAt: null` (vừa huỷ xong sẽ trả null) — dùng `findByIdAny` để đọc
      // lại đúng bản ghi vừa huỷ (voided=true), không tái tạo DTO thủ công.
      return this.cashVoucherRepository.findByIdAny(tx, tenantId, branchId, id);
    });
    return this.toDto(tenantId, updated!);
  }

  /** Chỉ `clinic_admin` (`cash_voucher.approve=global`) — không kiểm sở hữu. */
  async approve(tenantId: string, branchId: string, actorId: string, id: string, version: number, meta: RequestMeta): Promise<CashVoucherDto> {
    const existing = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.cashVoucherRepository.findById(tx, tenantId, branchId, id));
    if (!existing) {
      throw new NotFoundException();
    }
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new CashVoucherNotPendingApprovalError();
    }

    const updated = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const count = await this.cashVoucherRepository.approve(tx, tenantId, id, version, actorId);
      if (count === 0) {
        throw new ConcurrentModificationError();
      }
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'cash_voucher.approved',
        entityType: 'cash_voucher',
        entityId: id,
        beforeJson: { status: 'PENDING_APPROVAL' },
        afterJson: { status: 'POSTED' },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      const posted = await this.cashVoucherRepository.findById(tx, tenantId, branchId, id);
      // "Công nợ nhà cung cấp" (docs/DECISIONS.md #180/#182) — voucher gắn NCC vừa POSTED, ghi bút
      // toán PAYMENT/REFUND_RECEIVED TRONG CÙNG transaction (đúng khuôn mọi nơi khác gọi hook xuyên
      // module qua Service, không phải port — xem comment `supplier-debt.module.ts`).
      if (posted?.supplierId) {
        await this.supplierDebtService.recordVoucherPosted(tx, tenantId, actorId, posted, meta);
      }
      return posted;
    });
    return this.toDto(tenantId, updated!);
  }

  async reject(tenantId: string, branchId: string, actorId: string, id: string, dto: RejectCashVoucherRequest, meta: RequestMeta): Promise<CashVoucherDto> {
    const existing = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.cashVoucherRepository.findById(tx, tenantId, branchId, id));
    if (!existing) {
      throw new NotFoundException();
    }
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new CashVoucherNotPendingApprovalError();
    }

    const updated = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const count = await this.cashVoucherRepository.reject(tx, tenantId, id, dto.version, actorId, dto.reason);
      if (count === 0) {
        throw new ConcurrentModificationError();
      }
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'cash_voucher.rejected',
        entityType: 'cash_voucher',
        entityId: id,
        beforeJson: { status: 'PENDING_APPROVAL' },
        afterJson: { status: 'REJECTED', reason: dto.reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return this.cashVoucherRepository.findById(tx, tenantId, branchId, id);
    });
    return this.toDto(tenantId, updated!);
  }

  async markPrinted(tenantId: string, branchId: string, dataScope: DataScope, actorId: string, id: string, meta: RequestMeta): Promise<CashVoucherDto> {
    const existing = await this.findOwnedOrThrow(tenantId, branchId, dataScope, actorId, id);
    const updated = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.cashVoucherRepository.markPrintedIfNotYet(tx, tenantId, id, actorId);
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'cash_voucher.printed',
        entityType: 'cash_voucher',
        entityId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return this.cashVoucherRepository.findById(tx, tenantId, branchId, id);
    });
    return this.toDto(tenantId, updated ?? existing);
  }

  private async findOwnedOrThrow(tenantId: string, branchId: string, dataScope: DataScope, actorId: string, id: string): Promise<CashVoucher> {
    const row = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.cashVoucherRepository.findById(tx, tenantId, branchId, id));
    if (!row || (dataScope === 'personal' && row.createdBy !== actorId)) {
      throw new NotFoundException();
    }
    return row;
  }

  /** CHỈ dùng cho `update()` (Sửa tại chỗ) — không có đường bỏ qua nào, kể cả admin, vì cố ý KHÔNG
   * cho đổi số liệu đã chốt (xem `voidVoucher()` cho đường "Huỷ xuyên khoá" dành riêng cho
   * `clinic_admin`, #129). Đã Từ chối → chỉ đọc (lập phiếu mới thay vì hồi sinh). Tự sinh lúc Chốt
   * ca (Thủ quỹ riêng, GĐ2) → chỉ đọc (gắn 1-1 với snapshot chốt ca của chính nó, sửa/huỷ tay sẽ
   * làm lệch số liệu đã chốt). Gắn ca đã chốt → khoá theo đúng nguyên tắc "Chốt ca" tự khoá số liệu
   * của chính nó sau khi CLOSED/APPROVED. */
  private async assertEditable(tenantId: string, voucher: CashVoucher): Promise<void> {
    if (voucher.status === 'REJECTED' || voucher.isAutoGenerated) {
      throw new CashVoucherNotEditableError();
    }
    if (voucher.cashierShiftId) {
      const open = await this.cashierShiftReader.isCashierShiftOpen(tenantId, voucher.cashierShiftId);
      if (!open) {
        throw new CashVoucherNotEditableError();
      }
    }
  }

  private async toDtoList(tenantId: string, rows: CashVoucher[]): Promise<CashVoucherDto[]> {
    const ids = new Set<string>();
    for (const row of rows) {
      ids.add(row.createdBy);
      if (row.approvedBy) ids.add(row.approvedBy);
    }
    const names = ids.size > 0 ? await this.doctorDirectory.getUserFullNames(tenantId, [...ids]) : new Map<string, string>();
    return rows.map((row) => this.toDtoWithNames(row, names));
  }

  private async toDto(tenantId: string, row: CashVoucher): Promise<CashVoucherDto> {
    const ids = row.approvedBy ? [row.createdBy, row.approvedBy] : [row.createdBy];
    const names = await this.doctorDirectory.getUserFullNames(tenantId, ids);
    return this.toDtoWithNames(row, names);
  }

  private toDtoWithNames(row: CashVoucher, names: Map<string, string>): CashVoucherDto {
    return {
      id: row.id,
      voucherNo: row.voucherNo,
      direction: row.direction,
      incomeExpenseTypeCode: row.incomeExpenseTypeCode,
      cashAccountId: row.cashAccountId,
      counterAccountId: row.counterAccountId,
      paymentMethodCode: row.paymentMethodCode,
      amount: Number(row.amount),
      occurredAt: row.occurredAt.toISOString(),
      partnerName: row.partnerName,
      description: row.description,
      note: row.note,
      status: row.status,
      voided: row.deletedAt !== null,
      approvedByName: row.approvedBy ? (names.get(row.approvedBy) ?? 'Không rõ') : null,
      approvedAt: row.approvedAt?.toISOString() ?? null,
      rejectionReason: row.rejectionReason,
      createdByName: names.get(row.createdBy) ?? 'Không rõ',
      printedAt: row.printedAt?.toISOString() ?? null,
      isAutoGenerated: row.isAutoGenerated,
      version: row.version,
    };
  }
}
