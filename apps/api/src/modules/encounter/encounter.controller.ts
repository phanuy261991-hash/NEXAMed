import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res, UseGuards, UseInterceptors } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuditView } from '../../common/audit-view.decorator';
import { AuditViewInterceptor } from '../../common/audit-view.interceptor';
import {
  amendClinicalNoteRequestSchema,
  amendDiagnosesRequestSchema,
  amendPrescriptionRequestSchema,
  cancelEncounterRequestSchema,
  completeConsultationRequestSchema,
  diagnosisSuggestionRequestSchema,
  exportPatientMedicalRecordQuerySchema,
  exportAllMedicalRecordsRequestSchema,
  exportPatientMedicalRecordRequestSchema,
  listPatientEncounterHistoryQuerySchema,
  patientClinicalSummaryQuerySchema,
  prescriptionPrintInfoQuerySchema,
  recordPatientProgressPrintRequestSchema,
  reassignEncounterRequestSchema,
  acknowledgePrescriptionWarningRequestSchema,
  releaseEncounterRequestSchema,
  saveClinicalNoteRequestSchema,
  saveDiagnosesRequestSchema,
  saveEncounterInteropInfoRequestSchema,
  savePrescriptionItemsRequestSchema,
  saveNarcoticCommitmentRequestSchema,
  savePregnancyStatusRequestSchema,
  savePrescriptionRequiredInfoRequestSchema,
  signPrescriptionRequestSchema,
  startConsultationRequestSchema,
} from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { requireBranchId } from '../../common/branch-context';
import { DiagnosisSuggestionService } from './diagnosis-suggestion.service';
import { EncounterInteropInfoService } from './encounter-interop-info.service';
import { EncounterService } from './encounter.service';
import { NarcoticCommitmentService } from './narcotic-commitment.service';

/** Transition endpoints của lượt khám (Sprint 3) — tạo encounter (check-in) thuộc `reception.controller.ts`, không phải đây. */
@Controller('encounters')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class EncounterController {
  constructor(
    private readonly encounterService: EncounterService,
    private readonly diagnosisSuggestionService: DiagnosisSuggestionService,
    private readonly interopInfoService: EncounterInteropInfoService,
    private readonly narcoticCommitmentService: NarcoticCommitmentService,
  ) {}

  /**
   * Trang "Hồ sơ bệnh nhân" (`apps/web/src/features/patient/`) — dải KPI + bảng "Sinh hiệu theo
   * lượt khám". Gate bằng `patient.read` (global mọi vai trò) thay vì `encounter.read` — cố ý xem
   * đầy đủ mọi bác sĩ, không giới hạn `data_scope=personal` (đã chốt qua `AskUserQuestion`). Query
   * param (không phải `:id`) nên khai TRƯỚC mọi route `:id/...` không quan trọng thứ tự vì khác số
   * đoạn đường dẫn, nhưng đặt đầu cho dễ đọc, đúng thói quen `patient.controller.ts`.
   */
  @Get('patient-clinical-summary')
  @RequirePermission('patient', 'read')
  async getPatientClinicalSummary(@Query() query: unknown, @Req() req: Request) {
    const dto = patientClinicalSummaryQuerySchema.parse(query);
    const { tenantId } = req.user!;
    return this.encounterService.getPatientClinicalSummary(tenantId, dto.patientId);
  }

  /** "Diễn biến" ở màn khám, tab Sinh hiệu (docs/DECISIONS.md #317): sinh hiệu theo thời gian của bệnh nhân qua mọi lượt khám còn hiệu lực. Dữ liệu lâm sàng → `encounter.read_clinical` + ghi nhật ký xem. */
  @Get('by-patient/:patientId/vital-trend')
  @RequirePermission('encounter', 'read_clinical')
  @AuditView('patient', { paramName: 'patientId' })
  @UseInterceptors(AuditViewInterceptor)
  async getPatientVitalTrend(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Req() req: Request) {
    return this.encounterService.getPatientVitalTrend(req.user!.tenantId, patientId);
  }

  /** Ghi nhật ký "In biểu đồ diễn biến" (lúc người dùng bấm In; việc in là của trình duyệt). */
  @Post('by-patient/:patientId/progress-print')
  @HttpCode(200)
  @RequirePermission('encounter', 'read_clinical')
  async recordPatientProgressPrint(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Body() body: unknown, @Req() req: Request) {
    const dto = recordPatientProgressPrintRequestSchema.parse(body);
    const { tenantId, userId } = req.user!;
    await this.encounterService.recordPatientProgressPrint(tenantId, userId, patientId, dto, extractRequestMeta(req));
    return { ok: true };
  }

  /**
   * Tab "Lịch sử khám chữa bệnh" ở hồ sơ bệnh nhân (docs/DECISIONS.md #223). Gate `patient.read` (mọi vai trò xem được hồ sơ thấy danh sách); nội dung lâm sàng/chi phí do
   * service lọc theo `encounter.read_clinical`/`invoice.read` của chính actor. Ghi audit "xem hồ sơ bệnh nhân" vì danh sách chứa chẩn đoán/đơn thuốc.
   */
  @Get('by-patient/:patientId/history')
  @RequirePermission('patient', 'read')
  @AuditView('patient', { paramName: 'patientId' })
  @UseInterceptors(AuditViewInterceptor)
  async listPatientHistory(@Param('patientId', new ParseUUIDPipe()) patientId: string, @Query() query: unknown, @Req() req: Request) {
    const dto = listPatientEncounterHistoryQuerySchema.parse(query);
    const { tenantId, userId } = req.user!;
    return this.encounterService.listPatientEncounterHistory(tenantId, requireBranchId(req.user!), userId, patientId, dto, extractRequestMeta(req));
  }

  /**
   * "Xuất bệnh án PDF" (S6-06, ADM-05) — POST (không GET) vì `reason` bắt buộc nằm ở BODY, không
   * phải query string (`.claude/docs/security-audit.md`: cấm PII/PHI vào URL — lý do xuất do nhân
   * viên gõ tay có thể vô tình chứa tên/chẩn đoán bệnh nhân). `patientId` vẫn ở query (không nhạy
   * cảm, chỉ là tham chiếu, cùng khuôn `patient-clinical-summary`). Quyền riêng
   * `patient.export_medical_record` (KHÁC `patient.read`) — xem docstring `EncounterService.
   * exportMedicalRecordPdf()`.
   */
  @Post('patient-medical-record/export')
  @HttpCode(200)
  @RequirePermission('patient', 'export_medical_record')
  async exportPatientMedicalRecord(@Query() query: unknown, @Body() body: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const { patientId } = exportPatientMedicalRecordQuerySchema.parse(query);
    const dto = exportAllMedicalRecordsRequestSchema.parse(body);
    const { tenantId, userId } = req.user!;
    const { pdf, patientCode, encounterCount } = await this.encounterService.exportMedicalRecordPdf(tenantId, userId, req.dataScope!, patientId, dto, extractRequestMeta(req));
    await this.encounterService.recordMedicalRecordExportAudit(tenantId, userId, patientId, dto, encounterCount, extractRequestMeta(req));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="benh-an-${patientCode}.pdf"`);
    res.send(pdf);
  }

  /**
   * "In bộ hồ sơ" của MỘT lượt khám (#269) — một PDF gồm tờ khám theo mẫu bệnh án ngoại trú + phiếu kết quả cận lâm sàng đã duyệt + đơn thuốc. Cùng quyền với "Xuất toàn bộ bệnh án"
   * (`patient.export_medical_record`) và cùng yêu cầu `reason` ở BODY (không phải query string — `.claude/docs/security-audit.md`).
   */
  @Post(':id/medical-record/export')
  @HttpCode(200)
  @RequirePermission('patient', 'export_medical_record')
  async exportEncounterMedicalRecord(@Param('id', new ParseUUIDPipe()) id: string, @Body() body: unknown, @Req() req: Request, @Res() res: Response): Promise<void> {
    const { reason } = exportPatientMedicalRecordRequestSchema.parse(body);
    const { tenantId, userId } = req.user!;
    const { pdf, patientId, fileLabel } = await this.encounterService.exportEncounterMedicalRecordPdf(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, reason, extractRequestMeta(req));
    await this.encounterService.recordEncounterMedicalRecordExportAudit(tenantId, userId, id, patientId, reason, extractRequestMeta(req));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="ho-so-benh-an-${fileLabel.replace(/[^A-Za-z0-9._-]/g, '')}.pdf"`);
    res.send(pdf);
  }

  @Post(':id/start')
  @RequirePermission('encounter', 'update', { entityIdParam: 'id' })
  @HttpCode(200)
  async start(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = startConsultationRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.startConsultation(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  @Post(':id/cancel')
  @RequirePermission('encounter', 'cancel', { entityIdParam: 'id' })
  @HttpCode(200)
  async cancel(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = cancelEncounterRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.cancelEncounter(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /** #085 "Trả về hàng chờ" — bác sĩ nhả ca (nhận nhầm/bận đột xuất), dùng chung quyền `encounter.update` với "Bắt đầu khám". */
  @Post(':id/release')
  @RequirePermission('encounter', 'update', { entityIdParam: 'id' })
  @HttpCode(200)
  async release(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = releaseEncounterRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.releaseEncounter(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /** "Trung tâm Điều phối Tiếp nhận" — lễ tân đổi bác sĩ/Khoa phụ trách, chỉ khi còn `CHECKED_IN`. */
  @Patch(':id/reassign')
  @RequirePermission('encounter', 'reassign', { entityIdParam: 'id' })
  @HttpCode(200)
  async reassign(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = reassignEncounterRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.reassignEncounter(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /**
   * Màn hình khám (S3-05) — gộp tiền sử + dị ứng + sinh hiệu trong một request. `@AuditView` +
   * `AuditViewInterceptor` (Thông tư 46/2018/TT-BYT (đã hết hiệu lực 06/06/2025, xem docs/DECISIONS.md #270) — bắt buộc ghi "ngày, giờ xem dữ liệu" hồ sơ
   * bệnh án, phát hiện lúc rà soát S5-05: trước đây CHỈ `GET /patients/:id` được ghi audit xem,
   * endpoint xem hồ sơ khám thật (chẩn đoán/ghi chú khám/đơn thuốc/sinh hiệu) lại bỏ sót) — cùng
   * khuôn `patient.controller.ts`. Bao gồm cả lượt truy cập qua "Xem chi tiết đợt khám cũ"
   * (`EncounterHistoryDetailDialog.tsx`, #090) vì tái dùng đúng endpoint này.
   */
  @Get(':id/consultation')
  @RequirePermission('encounter', 'read_clinical', { entityIdParam: 'id' })
  @AuditView('encounter')
  @UseInterceptors(AuditViewInterceptor)
  async getConsultation(@Param('id') id: string, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.encounterService.getConsultationDetail(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, extractRequestMeta(req));
  }

  /**
   * Thông tin bệnh nhân in thêm trên đơn thuốc (#242) — gọi khi bấm In. Cùng quyền xem hồ sơ khám (`encounter.read_clinical`) và CŨNG ghi nhật ký xem (`@AuditView`), vì trả về CCCD đã giải mã.
   * Khai TRƯỚC `:id/consultation` không cần vì path khác nhau; đặt ngay sau cho dễ đọc.
   */
  /**
   * Mục V "Các xét nghiệm cận lâm sàng" của tab "Hồ sơ bệnh án" (#269): kết quả cận lâm sàng ĐÃ DUYỆT của lượt khám, kèm chỉ số. Cùng quyền xem hồ sơ khám (`encounter.read_clinical`)
   * và cùng quy tắc nhìn thấy lượt khám với `GET :id/consultation` (chi nhánh khác chỉ xem được khi đã hoàn tất); ghi nhật ký xem.
   */
  @Get(':id/medical-record/paraclinical')
  @RequirePermission('encounter', 'read_clinical', { entityIdParam: 'id' })
  @AuditView('encounter')
  @UseInterceptors(AuditViewInterceptor)
  async getMedicalRecordParaclinical(@Param('id') id: string, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.encounterService.getMedicalRecordParaclinical(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, extractRequestMeta(req));
  }

  @Get(':id/prescription-print-info')
  @RequirePermission('encounter', 'read_clinical', { entityIdParam: 'id' })
  @AuditView('encounter')
  @UseInterceptors(AuditViewInterceptor)
  async getPrescriptionPrintInfo(@Param('id') id: string, @Query() query: unknown, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    const forPrint = prescriptionPrintInfoQuerySchema.parse(query).forPrint === 'true';
    return this.encounterService.getPrescriptionPrintInfo(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, forPrint, extractRequestMeta(req));
  }

  /**
   * Thông tin liên thông đơn thuốc quốc gia của lượt khám (#242 GĐ3, mockup 8a/8b): các ô bổ sung đã lưu + gợi ý tự điền + người giám hộ + dải kiểm dữ liệu. Công tắc liên thông tắt → `enabled=false`.
   * `encounter.read_clinical` + ghi nhật ký xem (có thông tin người thân của bệnh nhân).
   */
  @Get(':id/prescription-interop')
  @RequirePermission('encounter', 'read_clinical', { entityIdParam: 'id' })
  @AuditView('encounter')
  @UseInterceptors(AuditViewInterceptor)
  async getPrescriptionInterop(@Param('id') id: string, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.interopInfoService.getInfo(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id);
  }

  /** Lưu các ô bổ sung (và người giám hộ → hồ sơ bệnh nhân). Cùng quyền với sửa đơn nháp; sửa được tới khi đơn được gửi. */
  @Put(':id/prescription-interop')
  @RequirePermission('prescription', 'create', { entityIdParam: 'id' })
  async savePrescriptionInterop(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = saveEncounterInteropInfoRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.interopInfoService.saveInfo(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  @Put(':id/diagnoses')
  @RequirePermission('diagnosis', 'create', { entityIdParam: 'id' })
  async saveDiagnoses(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = saveDiagnosesRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.saveDiagnoses(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /**
   * "Gợi ý mã ICD-10 từ ô Chẩn đoán" — chỉ ĐỀ XUẤT, không ghi dữ liệu nào (POST để nội dung chẩn đoán
   * không lọt vào URL/access log). Cùng quyền với lưu chẩn đoán (`diagnosis.create`): ai được chọn mã
   * thì được nhận gợi ý mã. `HttpCode(200)` vì đây là truy vấn, không tạo tài nguyên.
   */
  @Post(':id/diagnosis-suggestions')
  @RequirePermission('diagnosis', 'create', { entityIdParam: 'id' })
  @HttpCode(200)
  async suggestDiagnoses(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = diagnosisSuggestionRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.diagnosisSuggestionService.suggest(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto);
  }

  @Put(':id/clinical-note')
  @RequirePermission('clinical_note', 'create', { entityIdParam: 'id' })
  async saveClinicalNote(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = saveClinicalNoteRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.saveClinicalNote(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /** "Đính chính chẩn đoán" (Sprint 5, S5-02/03) — chỉ khi đã ký (`status=COMPLETED`), bắt buộc lý do. */
  @Post(':id/diagnoses/amend')
  @RequirePermission('diagnosis', 'sign', { entityIdParam: 'id' })
  @HttpCode(200)
  async amendDiagnoses(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = amendDiagnosesRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.amendDiagnoses(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /** "Đính chính ghi chú khám" (Sprint 5, S5-02/03) — chỉ khi đã ký, chỉ sửa đúng section đổi nội dung. */
  @Post(':id/clinical-note/amend')
  @RequirePermission('clinical_note', 'sign', { entityIdParam: 'id' })
  @HttpCode(200)
  async amendClinicalNote(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = amendClinicalNoteRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.amendClinicalNote(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /** "Hoàn tất khám" — IN_CONSULTATION → COMPLETED, chỉ yêu cầu đúng một chẩn đoán chính. Ký hồ sơ khám ngay trong cùng transaction (Sprint 5, S5-02/03). */
  @Post(':id/complete')
  @RequirePermission('encounter', 'update', { entityIdParam: 'id' })
  @HttpCode(200)
  async complete(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = completeConsultationRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.completeConsultation(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /** Kê đơn (Sprint 4, S4-01/02) — thay thế toàn bộ dòng thuốc của đơn NHÁP hiện tại. */
  @Put(':id/prescription-items')
  @RequirePermission('prescription', 'create', { entityIdParam: 'id' })
  async savePrescriptionItems(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = savePrescriptionItemsRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.savePrescriptionItems(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /** "Bỏ qua cảnh báo này cho đơn hiện tại" (#228) — CHỈ trùng hoạt chất, CHỈ đơn nháp; cùng quyền với sửa đơn nháp. */
  @Post(':id/prescription/warnings/acknowledge')
  @RequirePermission('prescription', 'create', { entityIdParam: 'id' })
  @HttpCode(200)
  async acknowledgePrescriptionWarning(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = acknowledgePrescriptionWarningRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.acknowledgePrescriptionWarning(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /** Người bệnh đang mang thai, cho con bú hay không (#364). Quyền kê đơn: chỉ bác sĩ trả lời. */
  @Put(':id/pregnancy-status')
  @RequirePermission('prescription', 'create', { entityIdParam: 'id' })
  async savePregnancyStatus(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = savePregnancyStatusRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.savePregnancyStatus(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /** Bổ sung thông tin còn thiếu để ký đơn (TT 26/2025). Địa chỉ/cân nặng đòi thêm `patient.update`/`vital_sign.create` — service kiểm. */
  @Put(':id/prescription/required-info')
  @RequirePermission('prescription', 'create', { entityIdParam: 'id' })
  async savePrescriptionRequiredInfo(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = savePrescriptionRequiredInfoRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.savePrescriptionRequiredInfo(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /** Cam kết sử dụng thuốc gây nghiện của đơn “N” (TT 26/2025). Trả ĐỦ số giấy tờ để in bản cam kết nên cần quyền kê đơn, không chỉ quyền xem. */
  @Get(':id/prescription/narcotic-commitment')
  @RequirePermission('prescription', 'create', { entityIdParam: 'id' })
  @AuditView('encounter')
  @UseInterceptors(AuditViewInterceptor)
  async getNarcoticCommitment(@Param('id') id: string, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.narcoticCommitmentService.get(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id);
  }

  @Put(':id/prescription/narcotic-commitment')
  @RequirePermission('prescription', 'create', { entityIdParam: 'id' })
  async saveNarcoticCommitment(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = saveNarcoticCommitmentRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.narcoticCommitmentService.save(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /** "Sao chép đơn thuốc lần khám trước" (docs/DECISIONS.md #196) — đơn ĐÃ KÝ gần nhất của cùng bệnh
   * nhân, khác lượt khám này. Cùng quyền với sửa đơn nháp (`prescription.create`) — chỉ ai đang được
   * kê đơn mới cần xem để chèn vào bản đang soạn. */
  @Get(':id/prescription/previous')
  @RequirePermission('prescription', 'create', { entityIdParam: 'id' })
  async getPreviousPrescription(@Param('id') id: string, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.encounterService.getPreviousPrescription(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id);
  }

  /** Ký đơn thuốc — sau khi ký đơn bất biến (trigger C8 chặn UPDATE), sửa = "Sửa đơn" (đính chính). */
  @Post(':id/prescription/sign')
  @RequirePermission('prescription', 'sign', { entityIdParam: 'id' })
  @HttpCode(200)
  async signPrescription(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = signPrescriptionRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.signPrescription(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /** In đơn (PRE-04) — ghi nhận `printedAt`, idempotent. Bố cục in nằm ở tầng web. */
  @Post(':id/prescription/print')
  @RequirePermission('prescription', 'print', { entityIdParam: 'id' })
  @HttpCode(200)
  async printPrescription(@Param('id') id: string, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.encounterService.markPrescriptionPrinted(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, extractRequestMeta(req));
  }

  /** "Sửa đơn" — đính chính đơn đã ký, tạo đơn mới đã ký ngay, bắt buộc lý do. */
  @Post(':id/prescription/amend')
  @RequirePermission('prescription', 'sign', { entityIdParam: 'id' })
  @HttpCode(200)
  async amendPrescription(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = amendPrescriptionRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.encounterService.amendPrescription(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }
}
