import { Body, Controller, Get, Param, Patch, Put, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import {
  businessCodeTypeSchema,
  updateBusinessCodeTemplateRequestSchema,
  updateClinicSettingsRequestSchema,
  updateNarcoticSettingsRequestSchema,
  updatePrescriptionKindMappingRequestSchema,
} from '@nexamed/shared';
import { z } from 'zod';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { ClinicSettingsService } from './clinic-settings.service';
import { NarcoticSettingsService } from './narcotic-settings.service';
import { BusinessCodeService } from './business-code.service';

@Controller('clinic-settings')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class ClinicSettingsController {
  constructor(
    private readonly clinicSettingsService: ClinicSettingsService,
    private readonly businessCodeService: BusinessCodeService,
    private readonly narcoticSettingsService: NarcoticSettingsService,
  ) {}

  @Get()
  @RequirePermission('clinic_config', 'read')
  async get(@Req() req: Request) {
    const { tenantId } = req.user!;
    return this.clinicSettingsService.getSettings(tenantId);
  }

  /**
   * Thu ngân cơ bản (Sprint 5/6) — tự-phục vụ, KHÔNG gắn `@RequirePermission` (đúng khuôn
   * `GET /appointments/doctors`, docs/DECISIONS.md #030): mọi user đã đăng nhập đọc được, không lộ
   * `businessHours`. Đặt TRƯỚC `@Get()` không cần thiết vì khác path cố định, không phải `:id`.
   */
  @Get('deferred-payment-enabled')
  async getDeferredPaymentEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getDeferredPaymentEnabled(tenantId);
    return { enabled };
  }

  /**
   * "Cấu hình chung" — tự-phục vụ, KHÔNG gắn `@RequirePermission` (đúng khuôn
   * `getDeferredPaymentEnabled` ở trên): MỌI nhân viên (không chỉ `clinic_admin`) cần biết công tắc
   * này để "Lịch làm việc của tôi" ẩn/hiện đúng thao tác tự đăng ký.
   */
  @Get('allow-staff-self-schedule-enabled')
  async getAllowStaffSelfScheduleEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getAllowStaffSelfScheduleEnabled(tenantId);
    return { enabled };
  }

  /**
   * "Chốt ca" — tự-phục vụ, KHÔNG gắn `@RequirePermission` (đúng khuôn `getDeferredPaymentEnabled`
   * ở trên): thu ngân (`cashier_shift.create=personal`, không có `clinic_config.read`) cần biết chế
   * độ Mù/Mở để hiện đúng UI popup Chốt ca.
   */
  @Get('cashier-shift-blind-close-enabled')
  async getCashierShiftBlindCloseEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getCashierShiftBlindCloseEnabled(tenantId);
    return { enabled };
  }

  /**
   * "Yêu cầu mở ca trước khi thu tiền" (2026-09-04) — tự-phục vụ, KHÔNG gắn `@RequirePermission`
   * (đúng khuôn `getCashierShiftBlindCloseEnabled` ở trên): `InvoiceDetailPage.tsx`/
   * `InvoiceListPage.tsx` cần biết công tắc này để gate "Thu tiền"/ẩn-hiện banner "Mở ca" đúng.
   */
  @Get('cashier-shift-required-enabled')
  async getCashierShiftRequiredEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getCashierShiftRequiredEnabled(tenantId);
    return { enabled };
  }

  /**
   * "Trả hỗn hợp ví + tiền mặt/CK" (docs/DECISIONS.md #208) — tự-phục vụ, KHÔNG gắn `@RequirePermission` (đúng khuôn
   * `getCashierShiftRequiredEnabled` ở trên): `InvoiceDetailPage.tsx` cần biết công tắc này, lễ tân/thu ngân không có
   * `clinic_config.read`.
   */
  @Get('wallet-mixed-payment-enabled')
  async getWalletMixedPaymentEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getWalletMixedPaymentEnabledStatus(tenantId);
    return { enabled };
  }

  /**
   * "Tự động thu gọn menu khi chuyển trang" (2026-09-07) — tự-phục vụ, KHÔNG gắn `@RequirePermission`
   * (đúng khuôn `getAllowStaffSelfScheduleEnabled` ở trên): MỌI nhân viên (không chỉ `clinic_admin`)
   * cần biết công tắc này để `Sidebar.tsx` tự thu gọn đúng theo cấu hình.
   */
  @Get('sidebar-auto-collapse-enabled')
  async getSidebarAutoCollapseEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getSidebarAutoCollapseEnabled(tenantId);
    return { enabled };
  }

  /**
   * "Chế độ phòng khám 1 người" (2026-09-14) — tự-phục vụ, KHÔNG gắn `@RequirePermission` (đúng
   * khuôn `getSidebarAutoCollapseEnabled` ở trên): bác sĩ (không chỉ `clinic_admin`) cần biết công
   * tắc này để `TopBar.tsx` mở đúng dialog "Đóng ca hôm nay" (nhỏ) hay "Kết thúc ngày làm việc" (gộp).
   */
  @Get('solo-clinic-workflow-enabled')
  async getSoloClinicWorkflowEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getSoloClinicWorkflowEnabled(tenantId);
    return { enabled };
  }

  /**
   * "Có kho thuốc" (Kho Thuốc GĐ5) — tự-phục vụ, KHÔNG gắn `@RequirePermission` (đúng khuôn
   * `getSoloClinicWorkflowEnabled` ở trên): bác sĩ/điều dưỡng (không chỉ `clinic_admin`) cần biết
   * công tắc này để màn Kê đơn hiện/ẩn đúng cột tồn kho + cảnh báo vượt tồn.
   */
  @Get('pharmacy-stock-tracking-enabled')
  async getPharmacyStockTrackingEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getPharmacyStockTrackingEnabled(tenantId);
    return { enabled };
  }

  /**
   * "Kê thuốc tự do, không qua danh mục" (mở rộng Kho Thuốc GĐ5) — tự-phục vụ, KHÔNG gắn
   * `@RequirePermission` (đúng khuôn `getPharmacyStockTrackingEnabled` ở trên): bác sĩ cần biết
   * công tắc này để `DrugPicker.tsx` hiện/ẩn đúng "+ Thêm ... ngoài danh mục".
   */
  @Get('allow-free-text-prescription-enabled')
  async getAllowFreeTextPrescriptionEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getAllowFreeTextPrescriptionEnabled(tenantId);
    return { enabled };
  }

  /**
   * "Chặn kê liều lẻ cho thuốc không chia được" (#241) — tự-phục vụ, KHÔNG gắn `@RequirePermission` (đúng khuôn
   * `getAllowFreeTextPrescriptionEnabled`): bác sĩ cần biết chế độ Chặn/Cảnh báo để màn kê đơn hiện đúng khung.
   */
  @Get('prescription-split-block-enabled')
  async getPrescriptionSplitBlockEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getPrescriptionSplitBlockEnabled(tenantId);
    return { enabled };
  }

  /** "Phiếu hướng dẫn dùng thuốc" (#351) — tự-phục vụ, KHÔNG gắn `@RequirePermission`: bác sĩ và dược sĩ cần biết có hiện nút in hay không. */
  @Get('medication-guide-enabled')
  async getMedicationGuideEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getMedicationGuideEnabled(tenantId);
    return { enabled };
  }

  /**
   * "Gợi ý mã ICD-10 từ ô Chẩn đoán" — tự-phục vụ, KHÔNG gắn `@RequirePermission` (đúng khuôn
   * `getAllowFreeTextPrescriptionEnabled` ở trên): bác sĩ cần biết công tắc này để màn khám hiện/ẩn
   * đúng khối gợi ý mã ICD-10.
   */
  @Get('icd10-suggestion-enabled')
  async getIcd10SuggestionEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getIcd10SuggestionEnabled(tenantId);
    return { enabled };
  }

  /**
   * "Áp dụng BHYT" (S2-04, #243) — tự-phục vụ, KHÔNG gắn `@RequirePermission` (đúng khuôn `getIcd10SuggestionEnabled` ở trên): lễ tân/bác sĩ/thu ngân
   * (không có `clinic_config.read`) cần biết công tắc để web ẩn/hiện khung thẻ, nhãn BHYT và ô tích in.
   */
  @Get('insurance-enabled')
  async getInsuranceEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getInsuranceEnabled(tenantId);
    return { enabled };
  }

  /**
   * "Dùng Hẹn tái khám" (#285) — tự-phục vụ, KHÔNG gắn `@RequirePermission` (đúng khuôn `getInsuranceEnabled` ở trên): lễ tân/bác sĩ (không có `clinic_config.read`)
   * cần biết công tắc để web ẩn/hiện mục menu "Hẹn tái khám" và khối hẹn tái khám ở Tổng quan lễ tân.
   */
  @Get('follow-up-enabled')
  async getFollowUpEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getFollowUpEnabled(tenantId);
    return { enabled };
  }

  /**
   * "Dùng đối tác xét nghiệm" (#291) — tự-phục vụ, KHÔNG gắn `@RequirePermission` (đúng khuôn `getFollowUpEnabled`): kỹ thuật viên/bác sĩ cần biết công tắc để web ẩn/hiện menu "Gửi mẫu đối tác" và phần đối tác ở form dịch vụ.
   */
  @Get('lab-partner-enabled')
  async getLabPartnerEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getLabPartnerEnabled(tenantId);
    return { enabled };
  }

  /** "Dùng yêu cầu cấp hàng" (#298) — tự-phục vụ, không gắn `@RequirePermission`: mọi nhân viên cần biết để web ẩn/hiện menu. */
  @Get('stock-request-enabled')
  async getStockRequestEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getStockRequestEnabled(tenantId);
    return { enabled };
  }

  /** "Dùng Hình ảnh & Tài liệu" (#299 giai đoạn 3) — tự-phục vụ, không gắn `@RequirePermission`: mọi nhân viên mở hồ sơ bệnh nhân cần biết để web ẩn/hiện tab. */
  @Get('patient-documents-enabled')
  async getPatientDocumentsEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getPatientDocumentsEnabled(tenantId);
    return { enabled };
  }

  /** "Dùng tệp DICOM" (#299 bổ sung 6) — tự-phục vụ, không gắn `@RequirePermission`: màn nhập kết quả, tab hồ sơ và trình xem cần biết để ẩn/hiện khối DICOM. */
  @Get('dicom-enabled')
  async getDicomEnabled(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getDicomEnabled(tenantId);
    return { enabled };
  }

  /** "Bắt buộc CCCD từ 18 tuổi" (#313) — tự-phục vụ, không gắn `@RequirePermission`: lễ tân (không có `clinic_config.read`) cần biết để form bệnh nhân đánh dấu ô CCCD bắt buộc hay không. */
  @Get('adult-national-id-required')
  async getAdultNationalIdRequired(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getAdultNationalIdRequired(tenantId);
    return { enabled };
  }

  /** "Gợi ý ưu tiên trẻ dưới 2 tháng" (#339) — tự-phục vụ, không gắn `@RequirePermission`: màn Tiếp nhận (lễ tân không có `clinic_config.read`) cần biết có hiện dải gợi ý hay không. */
  @Get('reception-infant-priority-suggestion')
  async getReceptionInfantPrioritySuggestion(@Req() req: Request) {
    const { tenantId } = req.user!;
    const enabled = await this.clinicSettingsService.getReceptionInfantPrioritySuggestionEnabled(tenantId);
    return { enabled };
  }

  /** 3 công tắc Đơn đặt hàng NCC (#298 giai đoạn 2) — tự-phục vụ, không gắn `@RequirePermission`: web cần để ẩn/hiện menu và dải "cần duyệt". */
  @Get('purchase-order-settings')
  async getPurchaseOrderSettings(@Req() req: Request) {
    const { tenantId } = req.user!;
    return this.clinicSettingsService.getPurchaseOrderSettings(tenantId);
  }

  @Patch()
  @RequirePermission('clinic_config', 'update')
  async update(@Body() body: unknown, @Req() req: Request) {
    const dto = updateClinicSettingsRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.clinicSettingsService.updateSettings(tenantId, userId, dto, extractRequestMeta(req));
  }

  /** "Cấu hình mẫu mã phát sinh" (docs/DECISIONS.md #114) — đường dẫn cố định `code-templates`,
   * không trùng `:id` nào khác trong controller này nên thứ tự khai báo không quan trọng. */
  @Get('code-templates')
  @RequirePermission('clinic_config', 'read')
  async listCodeTemplates(@Req() req: Request) {
    const { tenantId } = req.user!;
    const items = await this.businessCodeService.listTemplates(tenantId, req.user!.branchId);
    return { items };
  }

  /** Mã đơn thuốc chuẩn Bộ Y tế (#242): chi nhánh nào đã/chưa có mã cơ sở KCB, để bật được chế độ chuẩn. */
  @Get('code-templates/prescription-standard-readiness')
  @RequirePermission('clinic_config', 'read')
  async prescriptionStandardReadiness(@Req() req: Request) {
    return this.businessCodeService.getPrescriptionStandardReadiness(req.user!.tenantId);
  }

  /** Cấu hình đơn “N”: công tắc và danh sách người được kê, chung cả công ty (#356). */
  @Get('narcotic-prescription')
  @RequirePermission('clinic_config', 'read')
  async getNarcoticSettings(@Req() req: Request) {
    return this.narcoticSettingsService.get(req.user!.tenantId);
  }

  @Put('narcotic-prescription')
  @RequirePermission('clinic_config', 'update')
  async updateNarcoticSettings(@Body() body: unknown, @Req() req: Request) {
    const dto = updateNarcoticSettingsRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.narcoticSettingsService.update(tenantId, userId, dto, extractRequestMeta(req));
  }

  /** Bảng ánh xạ loại thuốc → loại đơn Bộ Y tế (#242, giai đoạn 2). */
  @Get('prescription-kind-mapping')
  @RequirePermission('clinic_config', 'read')
  async getPrescriptionKindMapping(@Req() req: Request) {
    return this.clinicSettingsService.getPrescriptionKindMappingResponse(req.user!.tenantId);
  }

  @Patch('prescription-kind-mapping')
  @RequirePermission('clinic_config', 'update')
  async updatePrescriptionKindMapping(@Body() body: unknown, @Req() req: Request) {
    const dto = updatePrescriptionKindMappingRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.clinicSettingsService.updatePrescriptionKindMapping(tenantId, userId, dto, extractRequestMeta(req));
  }

  @Patch('code-templates/:codeType')
  @RequirePermission('clinic_config', 'update')
  async updateCodeTemplate(@Param('codeType') codeTypeParam: string, @Body() body: unknown, @Req() req: Request) {
    const codeType = z.object({ codeType: businessCodeTypeSchema }).parse({ codeType: codeTypeParam }).codeType;
    const dto = updateBusinessCodeTemplateRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.businessCodeService.updateTemplate(tenantId, userId, codeType, dto, extractRequestMeta(req), req.user!.branchId);
  }
}
