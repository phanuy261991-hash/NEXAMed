import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import {
  applyInvoiceDiscountRequestSchema,
  getBillingInvoiceQuerySchema,
  listBillingInvoicesQuerySchema,
  markInvoicePaidRequestSchema,
  payInvoiceBatchRequestSchema,
  payInvoiceWithWalletRequestSchema,
  printInvoiceRequestSchema,
  refundInvoiceItemsRequestSchema,
  refundInvoiceRequestSchema,
  revertInvoicePaymentRequestSchema,
  saveInvoiceDraftRequestSchema,
  topUpAndPayInvoiceBatchRequestSchema,
  topUpAndPayInvoiceWithWalletRequestSchema,
} from '@nexamed/shared';
import { requireBranchId } from '../../common/branch-context';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { InvoiceRefundService } from './invoice-refund.service';
import { InvoiceService } from './invoice.service';

/** Thu ngân cơ bản (Sprint 5/6, BIL-01→04) — tạo phiếu thu (BIL-01) thuộc `reception.controller.ts` (tự động lúc tiếp nhận), không phải đây. */
@Controller('billing/invoices')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class InvoiceController {
  constructor(
    private readonly invoiceService: InvoiceService,
    private readonly invoiceRefundService: InvoiceRefundService,
  ) {}

  /** "Thu ngân" (danh sách trong ngày) + tổng kết cuối ngày (BIL-04) — cùng 1 response. */
  @Get()
  @RequirePermission('invoice', 'read')
  async list(@Query() query: unknown, @Req() req: Request) {
    const dto = listBillingInvoicesQuerySchema.parse(query);
    const { tenantId } = req.user!;
    return this.invoiceService.listForDay(tenantId, requireBranchId(req.user!), dto.date, { tab: dto.tab, q: dto.q, limit: dto.limit, cursor: dto.cursor });
  }

  /** `?invoiceId=` tuỳ chọn (Kho Thuốc GĐ3, #165) — mở đúng 1 hoá đơn cụ thể của lượt khám (hoá đơn
   * thuốc riêng), khác hoá đơn SERVICE mặc định. Không đổi path/RBAC — vẫn scope theo `encounterId`. */
  @Get(':encounterId')
  @RequirePermission('invoice', 'read', { entityIdParam: 'encounterId' })
  async get(@Param('encounterId') encounterId: string, @Query() query: unknown, @Req() req: Request) {
    const { invoiceId } = getBillingInvoiceQuerySchema.parse(query);
    const { tenantId } = req.user!;
    return this.invoiceService.getByEncounterId(tenantId, requireBranchId(req.user!), encounterId, invoiceId);
  }

  /** Thẻ BHYT đã chụp của lượt khám, để in trên phiếu thu (S2-04, #243). `null` khi công tắc "Áp dụng BHYT" tắt. */
  @Get(':encounterId/insurance')
  @RequirePermission('invoice', 'read', { entityIdParam: 'encounterId' })
  async getInsurance(@Param('encounterId') encounterId: string, @Req() req: Request) {
    const { tenantId } = req.user!;
    return this.invoiceService.getInsuranceForEncounter(tenantId, requireBranchId(req.user!), encounterId);
  }

  @Post(':encounterId/pay')
  @RequirePermission('invoice', 'update', { entityIdParam: 'encounterId' })
  @HttpCode(200)
  async pay(@Param('encounterId') encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = markInvoicePaidRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.markPaid(tenantId, requireBranchId(req.user!), userId, { encounterId }, dto, extractRequestMeta(req));
  }

  /** Thu GỘP nhiều phiếu chờ thu của lượt khám trong một lần (docs/DECISIONS.md #346) — cùng quyền `invoice.update` như `pay`. */
  @Post(':encounterId/pay-batch')
  @RequirePermission('invoice', 'update', { entityIdParam: 'encounterId' })
  @HttpCode(200)
  async payBatch(@Param('encounterId') encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = payInvoiceBatchRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.payBatch(tenantId, requireBranchId(req.user!), userId, encounterId, dto, extractRequestMeta(req));
  }

  /** Nạp ví rồi thu gộp bằng ví — quyền `patient_wallet.topup`, không gắn `entityIdParam` (cùng lý do `topup-and-pay-with-wallet`). */
  @Post(':encounterId/topup-and-pay-batch')
  @RequirePermission('patient_wallet', 'topup')
  @HttpCode(200)
  async topUpAndPayBatch(@Param('encounterId') encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = topUpAndPayInvoiceBatchRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.topUpAndPayBatch(tenantId, requireBranchId(req.user!), userId, encounterId, dto, extractRequestMeta(req));
  }

  @Post(':encounterId/revert-payment')
  @RequirePermission('invoice', 'update', { entityIdParam: 'encounterId' })
  @HttpCode(200)
  async revertPayment(@Param('encounterId') encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = revertInvoicePaymentRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.revertPayment(tenantId, requireBranchId(req.user!), userId, { encounterId }, dto, extractRequestMeta(req));
  }

  /**
   * #085 — HOÀN TIỀN cho lượt khám đã huỷ. Quyền RIÊNG `invoice.refund` (KHÁC `invoice.update` của
   * mọi endpoint trên) — mặc định chỉ `clinic_admin` có, lễ tân không: tiền ra khỏi két là thao
   * tác nhạy cảm hơn hẳn thu tiền vào.
   */
  @Post(':encounterId/refund')
  @RequirePermission('invoice', 'refund', { entityIdParam: 'encounterId' })
  @HttpCode(200)
  async refund(@Param('encounterId') encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = refundInvoiceRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.refund(tenantId, requireBranchId(req.user!), userId, { encounterId }, dto, extractRequestMeta(req));
  }

  /**
   * #203 — HOÀN TIỀN MỘT PHẦN theo từng dòng thuốc (khách trả thuốc, lượt khám vẫn bình thường).
   * Quyền RIÊNG `invoice.refund_drug` (khác `invoice.refund` hoàn toàn phần khi huỷ lượt khám).
   */
  @Post(':encounterId/refund-items')
  @RequirePermission('invoice', 'refund_drug', { entityIdParam: 'encounterId' })
  @HttpCode(200)
  async refundItems(@Param('encounterId') encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = refundInvoiceItemsRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceRefundService.refundItems(tenantId, requireBranchId(req.user!), userId, encounterId, dto, extractRequestMeta(req));
  }

  /**
   * Ví tạm ứng — trừ số dư ví HIỆN CÓ (không nạp thêm). Cùng quyền `invoice.update` như `pay` — về
   * bản chất đây cũng là "Thu tiền", chỉ khác nguồn tiền.
   */
  @Post(':encounterId/pay-with-wallet')
  @RequirePermission('invoice', 'update', { entityIdParam: 'encounterId' })
  @HttpCode(200)
  async payWithWallet(@Param('encounterId') encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = payInvoiceWithWalletRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.payWithWallet(tenantId, requireBranchId(req.user!), userId, { encounterId }, dto, extractRequestMeta(req));
  }

  /**
   * Ví tạm ứng — nạp thêm rồi trừ ngay (Luồng 2 PRD). Quyền RIÊNG `patient_wallet.topup` (có hành
   * động nạp tiền thật, khác `pay-with-wallet` chỉ trừ ví có sẵn). KHÔNG gắn `entityIdParam` — quyền
   * này thuộc module `patient_wallet` (tài chính), không phải `invoice`, cùng lý do
   * `CashVoucherController` không dùng break-glass cho dữ liệu tài chính.
   */
  @Post(':encounterId/topup-and-pay-with-wallet')
  @RequirePermission('patient_wallet', 'topup')
  @HttpCode(200)
  async topUpAndPayWithWallet(@Param('encounterId') encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = topUpAndPayInvoiceWithWalletRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.topUpAndPayWithWallet(tenantId, requireBranchId(req.user!), userId, { encounterId }, dto, extractRequestMeta(req));
  }

  /** "Lưu tạm" (F8) — phương thức/tiền khách đưa đang nhập dở, chưa "Thu tiền". */
  @Post(':encounterId/save-draft')
  @RequirePermission('invoice', 'update', { entityIdParam: 'encounterId' })
  @HttpCode(200)
  async saveDraft(@Param('encounterId') encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = saveInvoiceDraftRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.saveDraft(tenantId, requireBranchId(req.user!), userId, { encounterId }, dto, extractRequestMeta(req));
  }

  /**
   * Chiết khấu — cùng quyền `invoice.update` như `pay`/`save-draft` (chốt qua `AskUserQuestion`:
   * mọi thu ngân/lễ tân đang xử lý phiếu đều làm được, không cần quyền/công tắc riêng).
   */
  @Post(':encounterId/discount')
  @RequirePermission('invoice', 'update', { entityIdParam: 'encounterId' })
  @HttpCode(200)
  async applyDiscount(@Param('encounterId') encounterId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = applyInvoiceDiscountRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.applyDiscount(tenantId, requireBranchId(req.user!), userId, { encounterId }, dto, extractRequestMeta(req));
  }

  /**
   * Phiếu thu tổng hợp — trả dữ liệu để in gộp MỌI phiếu thu chưa huỷ của lượt khám VÀ ghi nhận
   * `printedAt` cho từng phiếu. Cùng quyền `invoice.print` như `print` bên dưới.
   */
  @Post(':encounterId/print-combined')
  @RequirePermission('invoice', 'print', { entityIdParam: 'encounterId' })
  @HttpCode(200)
  async printCombined(@Param('encounterId') encounterId: string, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.invoiceService.printCombined(tenantId, requireBranchId(req.user!), userId, encounterId, extractRequestMeta(req));
  }

  /** In phiếu thu (BIL-02) — ghi nhận `printedAt`, idempotent. Bố cục in nằm ở tầng web. */
  @Post(':encounterId/print')
  @RequirePermission('invoice', 'print', { entityIdParam: 'encounterId' })
  @HttpCode(200)
  async print(@Param('encounterId') encounterId: string, @Body() body: unknown, @Req() req: Request) {
    // Body tuỳ chọn (chỉ `invoiceId`) — client cũ không gửi gì vẫn hợp lệ (`undefined` → `{}`).
    const dto = printInvoiceRequestSchema.parse(body ?? {});
    const { userId, tenantId } = req.user!;
    return this.invoiceService.markPrinted(tenantId, requireBranchId(req.user!), userId, { encounterId }, dto.invoiceId, extractRequestMeta(req));
  }
}
