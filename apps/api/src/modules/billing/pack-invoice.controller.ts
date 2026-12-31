import { Body, Controller, Get, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import {
  markInvoicePaidRequestSchema,
  payInvoiceWithWalletRequestSchema,
  printInvoiceRequestSchema,
  refundInvoiceRequestSchema,
  revertInvoicePaymentRequestSchema,
  saveInvoiceDraftRequestSchema,
  topUpAndPayInvoiceWithWalletRequestSchema,
} from '@nexamed/shared';
import { requireBranchId } from '../../common/branch-context';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { InvoiceService } from './invoice.service';

/**
 * Hoá đơn "Gói tiêm" (docs/DECISIONS.md #341 lát 3b) — KHÔNG có lượt khám nên không đi đường `billing/invoices/:encounterId`; định danh bằng id hoá đơn, chỉ nhận
 * hoá đơn loại `VACCINE_PACK` hoặc `MATERNITY_PACK` (gói thai sản #369, hoàn tiền làm ở màn Gói thai sản) của chi nhánh đang làm (loại khác / chi nhánh khác → 404). Cùng quyền và cùng thao tác với hoá đơn khám (thu, thu bằng ví, huỷ thu,
 * hoàn, lưu tạm, in); không có chiết khấu (giá gói chốt lúc bán) và không hoàn từng dòng (cả gói là một dòng). Không gắn `entityIdParam`: hoá đơn gói không
 * thuộc lượt khám nào để mở quyền xem khẩn cấp theo hồ sơ.
 */
@Controller('billing/pack-invoices')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class PackInvoiceController {
  constructor(private readonly invoiceService: InvoiceService) {}

  @Get(':invoiceId')
  @RequirePermission('invoice', 'read')
  async get(@Param('invoiceId') invoiceId: string, @Req() req: Request) {
    return this.invoiceService.getPackInvoice(req.user!.tenantId, requireBranchId(req.user!), invoiceId);
  }

  @Post(':invoiceId/pay')
  @RequirePermission('invoice', 'update')
  @HttpCode(200)
  async pay(@Param('invoiceId') invoiceId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = markInvoicePaidRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.markPaid(tenantId, requireBranchId(req.user!), userId, { packInvoiceId: invoiceId }, dto, extractRequestMeta(req));
  }

  @Post(':invoiceId/pay-with-wallet')
  @RequirePermission('invoice', 'update')
  @HttpCode(200)
  async payWithWallet(@Param('invoiceId') invoiceId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = payInvoiceWithWalletRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.payWithWallet(tenantId, requireBranchId(req.user!), userId, { packInvoiceId: invoiceId }, dto, extractRequestMeta(req));
  }

  /** Nạp thêm rồi trừ ví — quyền `patient_wallet.topup` như đường theo lượt khám. */
  @Post(':invoiceId/topup-and-pay-with-wallet')
  @RequirePermission('patient_wallet', 'topup')
  @HttpCode(200)
  async topUpAndPayWithWallet(@Param('invoiceId') invoiceId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = topUpAndPayInvoiceWithWalletRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.topUpAndPayWithWallet(tenantId, requireBranchId(req.user!), userId, { packInvoiceId: invoiceId }, dto, extractRequestMeta(req));
  }

  @Post(':invoiceId/revert-payment')
  @RequirePermission('invoice', 'update')
  @HttpCode(200)
  async revertPayment(@Param('invoiceId') invoiceId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = revertInvoicePaymentRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.revertPayment(tenantId, requireBranchId(req.user!), userId, { packInvoiceId: invoiceId }, dto, extractRequestMeta(req));
  }

  /** Hoàn tiền cả gói — quyền riêng `invoice.refund` như hoàn tiền lượt khám đã huỷ. */
  @Post(':invoiceId/refund')
  @RequirePermission('invoice', 'refund')
  @HttpCode(200)
  async refund(@Param('invoiceId') invoiceId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = refundInvoiceRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.refund(tenantId, requireBranchId(req.user!), userId, { packInvoiceId: invoiceId }, dto, extractRequestMeta(req));
  }

  @Post(':invoiceId/save-draft')
  @RequirePermission('invoice', 'update')
  @HttpCode(200)
  async saveDraft(@Param('invoiceId') invoiceId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = saveInvoiceDraftRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.invoiceService.saveDraft(tenantId, requireBranchId(req.user!), userId, { packInvoiceId: invoiceId }, dto, extractRequestMeta(req));
  }

  @Post(':invoiceId/print')
  @RequirePermission('invoice', 'print')
  @HttpCode(200)
  async print(@Param('invoiceId') invoiceId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = printInvoiceRequestSchema.parse(body ?? {});
    const { userId, tenantId } = req.user!;
    return this.invoiceService.markPrinted(tenantId, requireBranchId(req.user!), userId, { packInvoiceId: invoiceId }, dto.invoiceId, extractRequestMeta(req));
  }
}
