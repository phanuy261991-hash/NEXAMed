import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException, Logger } from '@nestjs/common';
import { z } from 'zod';
import {
  CLINIC_CONFIG_READER_PORT,
  DOCTOR_SHIFT_CLOSURE_PORT,
  DoctorShiftNotClosedError,
  formatVietnamDateDisplay,
  type DoctorShiftClosurePort,
  ClinicalRecordAlreadySignedError,
  DEFAULT_PRESCRIPTION_KIND_MAPPING,
  groupByPrescriptionKind,
  resolvePrescriptionKind,
  type PrescriptionKindMapping,
  type PatientReaderPort,
  ConcurrentModificationError,
  DiagnosisPrimaryRequiredError,
  DOCTOR_DIRECTORY_PORT,
  PATIENT_READER_PORT,
  DoctorNoShiftOnDateError,
  WORK_SHIFT_ASSIGNMENT_READER_PORT,
  type WorkShiftAssignmentReaderPort,
  EncounterAlreadyClaimedError,
  EncounterNotCompletedError,
  MedicalRecordNothingToExportError,
  InteropSubmissionNotSendableError,
  EncounterNotInConsultationError,
  EncounterNotReassignableError,
  EncounterPaymentRequiredError,
  FollowUpDateInvalidError,
  CLINICAL_ORDER_CANCELLATION_PORT,
  MATERNITY_PACK_PORT,
  type MaternityPackPort,
  VACCINATION_ORDER_ENCOUNTER_PORT,
  ENCOUNTER_BILLING_READER_PORT,
  PARACLINICAL_PROGRESS_READER_PORT,
  PARACLINICAL_RESULTS_READER_PORT,
  VACCINATION_BOOK_READER_PORT,
  type VaccinationBookReaderPort,
  isPediatricAt,
  vietnamDayRange,
  PDF_RENDERER_PORT,
  STORAGE_PORT,
  type StoragePort,
  PrescriptionAlreadySignedError,
  PrescriptionEmptyError,
  PrescriptionFreeTextDisabledError,
  PrescriptionItemMissingDoseError,
  PrescriptionNonSplittableDoseError,
  PrescriptionRequiresDiagnosisError,
  RestrictedDiagnosisLockedError,
  PrescriptionStockInsufficientError,
  PrescriptionWarningNotAcknowledgeableError,
  recordFormCodeForSpecialty,
  renderMedicalRecordHtml,
  REFERENCE_CATALOG_READER_PORT,
  type ReferenceCatalogReaderPort,
  type EncounterMedicalRecordDocument,
  type MedicalRecordPrintOptions,
  SIGNATURE_PORT,
  STOCK_AVAILABILITY_PORT,
  DOSE_RULES_READER_PORT,
  type DoseRulesReaderPort,
  type DoseRulesData,
  type DoseCheckPatient,
  NO_DOSE_RULES,
  type DoseCheckLine,
  evaluateDoseCheck,
  PrescriptionDoseViolationError,
  assertEncounterTransition,
  evaluateVitalSignWarnings,
  getVitalSignReferenceRanges,
  findAllergyMatches,
  findDuplicateActiveIngredients,
  findInsufficientStock,
  findNonSplittableFractionalDoses,
  formatDateStringVi,
  getVietnamDateString,
  addDaysToDateString,
  NARCOTIC_START_MAX_DAYS_AHEAD,
  planNarcoticCourses,
  resolveNarcoticStartDate,
  resolveFollowUpFromDate,
  vietnameseWeekdayLabel,
  resolveDoctorDepartmentRouting,
  type ClinicConfigReaderPort,
  type DoctorDirectoryPort,
  type MedicalRecordInsurance,
  type MedicalRecordVaccineCount,
  type ClinicalOrderCancellationPort,
  type VaccinationOrderEncounterPort,
  type EncounterBillingReaderPort,
  type ParaclinicalProgressReaderPort,
  type ParaclinicalResultsReaderPort,
  type PdfRendererPort,
  type PrescriptionDrugLine,
  type SignaturePort,
  type StockAvailabilityPort,
  BRANCH_DIRECTORY_PORT,
  type BranchDirectoryPort,
  maxDataScope,
  DrugInternalUseOnlyError,
  evaluatePrescriptionCompliance,
  findLongTermDisease,
  hasPrescriptionResidence,
  toxicFirst,
  MAX_DAYS_DEFAULT,
  PrescriptionNotCompliantError,
  type PrescriptionTreatmentTerm,
  findDrugInteractions,
  PrescriptionInteractionBlockedError,
  PrescriptionInteractionReasonRequiredError,
  PrescriptionPregnancyReasonRequiredError,
  type InteractionDrugLine,
} from '@nexamed/core';
import { FAMILY_RELATION_LABELS, RESTRICTED_INFO_NOTICE, TREATMENT_DIRECTION_LABELS, type PrescriptionKind, areItemDosesOnDrugGrid, calculateAgeMonths, calculateAgeYears, formatDrugUsage, formatAntenatalExamText, formatGynecologicalExamText, formatPatientDose, formatPrescriptionDose, hasFractionalPrescriptionDose, isPrescriptionDoseComplete, resolvePrescriptionItemDose, specialtyCapabilities } from '@nexamed/shared';
import type {
  AmendClinicalNoteRequest,
  AmendDiagnosesRequest,
  AmendPrescriptionRequest,
  CancelEncounterRequest,
  ClinicalNoteResponse,
  ClinicalNoteSection,
  CompleteConsultationRequest,
  ConsultationDetailResponse,
  DataScope,
  DiagnosisItem,
  EncounterSummary,
  ExportAllMedicalRecordsRequest,
  PatientAddress,
  PatientDetail,
  Prescription as PrescriptionDto,
  PrescriptionDocument as PrescriptionDocumentDto,
  PrescriptionItem as PrescriptionItemDto,
  PatientClinicalSummaryResponse,
  ListPatientEncounterHistoryQuery,
  MedicalRecordParaclinicalResponse,
  PatientEncounterHistoryResponse,
  PatientVitalSignHistoryItem,
  PatientVitalTrendResponse,
  RecordPatientProgressPrintRequest,
  PreviousPrescriptionResponse,
  PrescriptionPrintInfo,
  PrescriptionResponse,
  PrescriptionWarning,
  PrescriptionCompliance,
  PrescriptionDoseCheck,
  PrescriptionInteractionCheck,
  ReassignEncounterRequest,
  ReleaseEncounterRequest,
  SaveClinicalNoteRequest,
  SaveDiagnosesRequest,
  SaveDiagnosesResponse,
  SavePrescriptionItemsRequest,
  SavePregnancyStatusRequest,
  SavePrescriptionRequiredInfoRequest,
  AcknowledgePrescriptionWarningRequest,
  SignPrescriptionRequest,
  StartConsultationRequest,
  TreatmentPlanInput,
  VitalSignResponse,
} from '@nexamed/shared';
import { PDFDocument } from 'pdf-lib';
import type { ClinicalNote, Encounter, EncounterTreatmentPlan, Prisma, VitalSign } from '@prisma/client';
import { PrintTemplateService } from '../print-template/print-template.service';
import { ProcedureRecordRepository } from '../gyn-care/procedure-record.repository';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findAllPermissionsForUser, findScopesForUserPermission } from '../../infrastructure/persistence/permission-lookup.helper';
import type { RequestMeta } from '../../common/request-meta';
import { DrugInteractionRepository } from '../drug-interaction/drug-interaction.repository';
import { CurrentMedicationService, type CurrentMedicationLine } from './current-medication.service';
import { RestrictedDiagnosisService, type DiagnosisViewer } from '../restricted-diagnosis/restricted-diagnosis.service';
import { DiagnosisSuggestionService } from './diagnosis-suggestion.service';
import { selectIngredientDose } from './ingredient-dose-selection';
import { NO_PREGNANCY_CHECK, PregnancyDrugCheckService, type PregnancyCheckResult, type PregnancyControlConfig } from './pregnancy-drug-check.service';
import { EncounterRepository } from './encounter.repository';
import { DiagnosisRepository, type DiagnosisWithIcd10Name } from './diagnosis.repository';
import { ClinicalNoteRepository } from './clinical-note.repository';
import { TreatmentPlanRepository, dbDateToDateString } from './treatment-plan.repository';
import { NarcoticCommitmentRepository } from './narcotic-commitment.repository';
import { PrescriptionRepository, type CreatePrescriptionItemData, type DrugDoseConfig, type PrescriptionLegalFields, type PrescriptionWithItems } from './prescription.repository';
import { signedNarcoticCourses } from './signed-narcotic-courses';
import { appendPdfDocuments, loadPdfDocuments } from '../../common/pdf-merge';
import { toEncounterSummary } from './encounter.mapper';
import { PatientAllergenRepository } from '../patient/patient-allergen.repository';
import { PatientConditionRepository } from '../patient/patient-condition.repository';
import { UserAccountRepository } from '../iam/user-account.repository';
import { PatientFamilyHistoryRepository } from '../patient/patient-family-history.repository';
import { PatientRepository } from '../patient/patient.repository';
import { PatientService } from '../patient/patient.service';
import { VitalSignRepository } from '../reception/vital-sign.repository';
import { PatientBirthHistoryService } from '../patient/patient-birth-history.service';
import { PatientObgynHistoryService } from '../patient/patient-obgyn-history.service';
import { CareEpisodeRepository } from '../care-episode/care-episode.repository';
import { GynecologicalExamRepository } from './gynecological-exam.repository';
import { readExamContent } from './gynecological-exam.service';
import { AntenatalExamRepository } from './antenatal-exam.repository';
import { readAntenatalContent, toAntenatalVitals } from './antenatal-exam.service';
import { PostpartumExamService } from './postpartum-exam.service';
import { PatientInsuranceCardService } from '../patient/patient-insurance-card.service';
import { InvoiceRepository } from '../billing/invoice.repository';
import { ClinicProfileService } from '../clinic/clinic-profile.service';
import { BusinessCodeService } from '../clinic/business-code.service';
import { GeoRepository } from '../geo/geo.repository';
import { PrescriptionInteropService } from '../prescription-interop/prescription-interop.service';
import { PrescriptionSubmissionRepository } from '../prescription-interop/prescription-submission.repository';

const TEMPERATURE_DECI_PER_CELSIUS = 10;
/** Số lần khám cũ tối đa hiện trong panel tiền sử (ENC-01) — danh sách tóm tắt, không phân trang ở v1. */
const CONSULTATION_HISTORY_LIMIT = 20;
/** Số dòng sinh hiệu gần nhất hiện ở trang "Hồ sơ bệnh nhân" (dải KPI + bảng). */
const PATIENT_VITALS_HISTORY_LIMIT = 5;
/** Số lượt khám dựng trong một lần in PDF: thời gian in tăng nhanh theo số trang (đo 200 lượt một lần: 47 giây, quá hạn 30 giây của Chromium) nên chia đợt rồi ghép (#354). */
const MEDICAL_RECORD_VISITS_PER_RENDER = 25;
/** Nhãn giới tính — lặp lại nhỏ so với `GENDER_LABEL` (`apps/web/.../patient-form.utils.ts`), cùng lý do trên. */
const GENDER_LABEL: Record<string, string> = { male: 'Nam', female: 'Nữ', other: 'Khác' };

/** Mã "Việt Nam" trong danh mục Quốc tịch — người Việt Nam thì ô "Ngoại kiều" của bệnh án để trống. */
const VIETNAM_NATIONALITY_CODE = 'VNM';

/**
 * Điều phối use case chuyển trạng thái `encounter` (Sprint 3) — "Bắt đầu khám"
 * (`CHECKED_IN→IN_CONSULTATION`) và "bỏ về" (`CHECKED_IN→CANCELLED`). Tạo encounter (check-in)
 * KHÔNG thuộc module này — đó là `ReceptionService` (đúng ranh giới `architecture.md`: `reception`
 * = tạo encounter + sinh hiệu ban đầu; `encounter` = state machine + transition).
 */
/** Một cảnh báo trùng hoạt chất bác sĩ đã bỏ qua trên đơn nháp (#228) — cột JSONB `prescription.acknowledged_warnings`. */
interface AcknowledgedWarning {
  key: string;
  reason: string | null;
  by: string;
  byName: string;
  at: string;
}

const acknowledgedWarningsSchema = z.array(
  z.object({ key: z.string(), reason: z.string().nullable(), by: z.string(), byName: z.string(), at: z.string() }),
);

/** Dòng đơn → dòng kiểm tương tác (#338): tên hoạt chất có cấu trúc + tên khác; thuốc chưa khai cấu trúc dùng chữ hoạt chất cũ; còn lại `names` rỗng = chưa kiểm được. */
function toInteractionLine(item: PrescriptionWithItems['items'][number]): InteractionDrugLine {
  const structured = [...item.ingredientNames, ...item.ingredientAltNames];
  const legacy = item.activeIngredient?.trim();
  const names = structured.length > 0 ? structured : legacy ? [legacy] : [];
  return { drugId: item.drugId, drugName: item.drugName, names, groupCodes: item.ingredientGroupCodes };
}

/** Đọc cột JSONB an toàn — dữ liệu hỏng/không đúng khuôn coi như chưa bỏ qua cảnh báo nào (không bao giờ làm hỏng việc xem đơn). */
function parseAcknowledgedWarnings(value: unknown): AcknowledgedWarning[] {
  const parsed = acknowledgedWarningsSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

/** Chế độ mã đơn "Chuẩn Bộ Y tế" + ánh xạ loại thuốc → loại đơn (#242), đọc TRƯỚC transaction chính của mỗi thao tác kê đơn. */
interface PrescriptionKindContext {
  standardMode: boolean;
  mapping: PrescriptionKindMapping;
  /** Số giấy phép hành nghề của người đang thao tác; `null` = chưa khai (TT 26/2025, bản này chỉ nhắc). */
  signerLicenseNo: string | null;
  actorId: string;
  /** “Được kê đơn N” đang bật cho công ty. */
  narcoticEnabled: boolean;
}

/** Cách đánh mã các tờ khi tách đơn: mã chuẩn Bộ Y tế, hoặc mã đơn nội bộ thêm đuôi `-N`, `-H`. */
/** Nội dung kê của một tờ đơn, để biết đính chính có đổi tờ đó không (#372). Tên thuốc lấy theo danh mục hiện tại ở cả hai bản nên không lệch vì bản chụp. */
function prescribedContentKey(items: PrescriptionWithItems['items']): string {
  return JSON.stringify(
    items.map((i) => [
      i.drugId, i.freeTextDrugName, i.routeCode, i.routeName, i.usageTiming, i.doseMorning, i.doseNoon, i.doseAfternoon, i.doseEvening,
      i.durationDays, i.doseMode, i.singleDose, i.doseUnitName, i.dosePerBaseUnit, i.quantity, i.instruction,
    ]),
  );
}

type PrescriptionDocumentCoding = { type: 'NATIONAL'; facilityCode: string; reuse: Map<string, string> | null } | { type: 'INTERNAL'; prescriptionNo: string };

function toTreatmentTerm(value: string | null): PrescriptionTreatmentTerm | null {
  return value === 'ACUTE' || value === 'LONG_TERM' ? value : null;
}

/** Phần thông tin theo TT 26/2025 của đơn gốc, để bản đính chính kế thừa. */
function pickLegalFields(row: PrescriptionLegalFields): PrescriptionLegalFields {
  const { escortName, escortRelation, stableConfirmed, treatmentTermN, treatmentTermH, narcoticStartDate } = row;
  return { escortName, escortRelation, stableConfirmed, treatmentTermN, treatmentTermH, narcoticStartDate };
}

/** Chỉ các trường khách THẬT SỰ gửi; chuỗi rỗng = xoá. */
function toLegalFieldsPatch(dto: Partial<Pick<SavePrescriptionRequiredInfoRequest, keyof PrescriptionLegalFields>>): Partial<PrescriptionLegalFields> {
  const patch: Partial<PrescriptionLegalFields> = {};
  if (dto.escortName !== undefined) patch.escortName = dto.escortName || null;
  if (dto.escortRelation !== undefined) patch.escortRelation = dto.escortRelation || null;
  if (dto.stableConfirmed !== undefined) patch.stableConfirmed = dto.stableConfirmed;
  if (dto.treatmentTermN !== undefined) patch.treatmentTermN = dto.treatmentTermN;
  if (dto.treatmentTermH !== undefined) patch.treatmentTermH = dto.treatmentTermH;
  if (dto.narcoticStartDate !== undefined) patch.narcoticStartDate = dto.narcoticStartDate === null ? null : new Date(dto.narcoticStartDate);
  return patch;
}

/** Công tắc "Kiểm tương tác thuốc" (#338): `enabled` mặc định BẬT; `blockEnabled` = chặn ký khi còn cặp Chống chỉ định chưa bỏ qua; `currentMedsEnabled` = kiểm cả thuốc bệnh nhân đang dùng (đơn đã ký còn hạn + ngoài phòng khám), mặc định BẬT. */
interface InteractionControlConfig {
  enabled: boolean;
  blockEnabled: boolean;
  currentMedsEnabled: boolean;
}

/** Kết quả kiểm tương tác của một đơn nháp: cảnh báo (kind `interaction`) + thông tin chung cho web. */
interface InteractionCheckResult {
  warnings: PrescriptionWarning[];
  check: PrescriptionInteractionCheck | null;
}

const NO_INTERACTION_CHECK: InteractionCheckResult = { warnings: [], check: null };

/** "Kiểm soát liều" (#334): công tắc + quy tắc của các thuốc trong đơn, đọc TRƯỚC transaction chính (hai port tự mở transaction riêng). `enabled=false` hoặc không thuốc nào có quy tắc → không kiểm. */
interface DoseControlContext {
  enabled: boolean;
  blockEnabled: boolean;
  /** Quy tắc riêng của từng thuốc và quy tắc liều trẻ em theo hoạt chất (#366). */
  rules: DoseRulesData;
  /** "Kiểm tương tác thuốc" (#338) đi cùng ngữ cảnh này vì cùng chỗ đọc (TRƯỚC transaction chính, qua port cấu hình). */
  interaction: InteractionControlConfig;
  /** "Kiểm thuốc cho thai phụ và người cho con bú" (#364), cùng chỗ đọc. */
  pregnancy: PregnancyControlConfig;
  /** Không đọc được công tắc/quy tắc: trả "chưa kiểm được liều" và KHÔNG chặn ký (kiểm soát liều là lớp bổ trợ, không được làm hỏng việc kê đơn). */
  unavailable?: boolean;
}

@Injectable()
export class EncounterService {
  private readonly logger = new Logger(EncounterService.name);

  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly encounterRepository: EncounterRepository,
    private readonly diagnosisRepository: DiagnosisRepository,
    private readonly clinicalNoteRepository: ClinicalNoteRepository,
    private readonly treatmentPlanRepository: TreatmentPlanRepository,
    private readonly gynecologicalExamRepository: GynecologicalExamRepository,
    private readonly antenatalExamRepository: AntenatalExamRepository,
    private readonly postpartumExamService: PostpartumExamService,
    private readonly procedureRecordRepository: ProcedureRecordRepository,
    private readonly careEpisodeRepository: CareEpisodeRepository,
    private readonly prescriptionRepository: PrescriptionRepository,
    private readonly patientAllergenRepository: PatientAllergenRepository,
    private readonly patientConditionRepository: PatientConditionRepository,
    private readonly patientFamilyHistoryRepository: PatientFamilyHistoryRepository,
    private readonly patientService: PatientService,
    private readonly userRepository: UserAccountRepository,
    private readonly birthHistoryService: PatientBirthHistoryService,
    private readonly obgynHistoryService: PatientObgynHistoryService,
    private readonly restrictedDiagnosis: RestrictedDiagnosisService,
    private readonly insuranceCardService: PatientInsuranceCardService,
    private readonly invoiceRepository: InvoiceRepository,
    private readonly clinicProfileService: ClinicProfileService,
    private readonly businessCodeService: BusinessCodeService,
    private readonly geoRepository: GeoRepository,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
    @Inject(PATIENT_READER_PORT) private readonly patientReader: PatientReaderPort,
    @Inject(SIGNATURE_PORT) private readonly signaturePort: SignaturePort,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfigReader: ClinicConfigReaderPort,
    @Inject(BRANCH_DIRECTORY_PORT) private readonly branchDirectory: BranchDirectoryPort,
    @Inject(PDF_RENDERER_PORT) private readonly pdfRenderer: PdfRendererPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    @Inject(STOCK_AVAILABILITY_PORT) private readonly stockAvailability: StockAvailabilityPort,
    @Inject(DOSE_RULES_READER_PORT) private readonly doseRulesReader: DoseRulesReaderPort,
    @Inject(PARACLINICAL_RESULTS_READER_PORT) private readonly paraclinicalResultsReader: ParaclinicalResultsReaderPort,
    @Inject(VACCINATION_BOOK_READER_PORT) private readonly vaccinationBook: VaccinationBookReaderPort,
    @Inject(REFERENCE_CATALOG_READER_PORT) private readonly referenceCatalogReader: ReferenceCatalogReaderPort,
    @Inject(PARACLINICAL_PROGRESS_READER_PORT) private readonly paraclinicalProgress: ParaclinicalProgressReaderPort,
    @Inject(WORK_SHIFT_ASSIGNMENT_READER_PORT) private readonly workShiftAssignmentReader: WorkShiftAssignmentReaderPort,
    @Inject(DOCTOR_SHIFT_CLOSURE_PORT) private readonly doctorShiftClosure: DoctorShiftClosurePort,
    @Inject(ENCOUNTER_BILLING_READER_PORT) private readonly encounterBillingReader: EncounterBillingReaderPort,
    @Inject(CLINICAL_ORDER_CANCELLATION_PORT) private readonly clinicalOrderCancellation: ClinicalOrderCancellationPort,
    @Inject(VACCINATION_ORDER_ENCOUNTER_PORT) private readonly vaccinationOrders: VaccinationOrderEncounterPort,
    @Inject(MATERNITY_PACK_PORT) private readonly maternityPacks: MaternityPackPort,
    private readonly pregnancyCheckService: PregnancyDrugCheckService,
    private readonly diagnosisSuggestionService: DiagnosisSuggestionService,
    private readonly printTemplateService: PrintTemplateService,
    private readonly interopService: PrescriptionInteropService,
    private readonly submissionRepository: PrescriptionSubmissionRepository,
    private readonly drugInteractionRepository: DrugInteractionRepository,
    private readonly currentMedicationService: CurrentMedicationService,
    private readonly patientRepository: PatientRepository,
    private readonly vitalSignRepository: VitalSignRepository,
    private readonly narcoticCommitmentRepository: NarcoticCommitmentRepository,
  ) {}

  /**
   * "Bắt đầu khám" — 2 nhánh tuỳ `existing.doctorId` ("Hàng đợi ảo", #064):
   * - Đã có bác sĩ phụ trách (bình thường): chỉ chính bác sĩ đó (`data_scope=personal`, mirror
   *   `appointment.update`) hoặc actor scope rộng hơn mới thao tác được.
   * - Chưa có ai (`doctorId=NULL`, ticket trong hàng chờ chung Khoa): đây là "Nhận ca" — chỉ bác sĩ
   *   (`personal`) CÙNG Khoa với ticket mới claim được (chặn claim chéo Khoa), set `doctorId=actor`
   *   ngay lúc chuyển trạng thái. Chống trùng khi 2 bác sĩ bấm gần như đồng thời là FALLBACK (ghi
   *   có điều kiện `WHERE doctor_id IS NULL`, không WebSocket) — người thua nhận
   *   `EncounterAlreadyClaimedError` thay vì lỗi version chung chung.
   */
  async startConsultation(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: StartConsultationRequest,
    meta: RequestMeta,
  ): Promise<EncounterSummary> {
    // `DoctorDirectoryPort` tự mở transaction RIÊNG (adapter chỉ nhận `tenantId`) — resolve Khoa
    // của actor TRƯỚC khi vào transaction chính bên dưới để tránh $transaction lồng nhau (đúng
    // nguyên tắc port không dùng chung tx với thao tác cần atomic, xem docs/DECISIONS.md). Chỉ cần
    // cho bác sĩ (scope `personal`) — actor khác không bao giờ "Nhận ca" được (nhánh else dưới).
    const actorDepartmentId = dataScope === 'personal' ? await this.doctorDirectory.getDoctorDepartmentId(tenantId, actorId) : null;
    // Thu ngân cơ bản (Sprint 5/6) — cấu hình cấp phòng khám, đọc TRƯỚC transaction chính cùng lý
    // do actorDepartmentId ở trên (port tự mở transaction riêng).
    const deferredPaymentEnabled = await this.clinicConfigReader.getDeferredPaymentEnabled(tenantId);
    // Phiên trước chưa đóng thì chưa được nhận bệnh nhân mới (mockup duyệt 28/10/2026). Chỉ bác sĩ (`personal`) bắt đầu
    // khám; cổng tự mở transaction riêng nên hỏi TRƯỚC transaction chính. Lượt đang khám dở vẫn hoàn tất bình thường —
    // cổng chỉ chặn việc BẮT ĐẦU/NHẬN lượt mới.
    if (dataScope === 'personal') {
      const pendingClosures = await this.doctorShiftClosure.listPendingClosures(tenantId, branchId, actorId, actorId);
      if (pendingClosures.length > 0) {
        throw new DoctorShiftNotClosedError(pendingClosures.map((day) => formatVietnamDateDisplay(day.date)));
      }
    }

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findByIdWithInvoiceStatus(tx, tenantId, branchId, id);
      if (!existing) {
        throw new NotFoundException();
      }

      // Ý nghĩa thật checkbox "Thanh toán sau" (docs/DECISIONS.md #080) — chặn "Bắt đầu khám"/"Nhận
      // ca" khi còn phiếu thu UNPAID và không được phép nợ. Tắt tính năng ở cấp phòng khám thì
      // `allowsDeferredPayment` đã lưu bị BỎ QUA hoàn toàn (luôn coi như false), không chỉ đọc cột).
      // Kiểm SAU nhánh 404 scope (không phải trước) — tránh lộ trạng thái thanh toán của lượt khám
      // ngoài phạm vi actor (personal) qua mã lỗi trả về, cùng triết lý multi-tenancy.md "404 not 403".
      const paymentRequired = existing.status === 'CHECKED_IN' && existing.invoice?.status === 'UNPAID' && !(deferredPaymentEnabled && existing.allowsDeferredPayment);

      if (existing.doctorId !== null) {
        // Cùng triết lý 404 (không 403) khi ngoài scope personal — .claude/docs/multi-tenancy.md,
        // đúng mẫu AppointmentService.getAppointment().
        if (dataScope === 'personal' && existing.doctorId !== actorId) {
          throw new NotFoundException();
        }
        if (paymentRequired) {
          throw new EncounterPaymentRequiredError();
        }
        assertEncounterTransition(existing.status, 'IN_CONSULTATION');
        const count = await this.encounterRepository.startConsultation(tx, tenantId, id, dto.version, actorId);
        if (count === 0) {
          throw new ConcurrentModificationError();
        }
      } else {
        // "Nhận ca" — chỉ bác sĩ (personal), và chỉ khi Khoa của actor khớp Khoa của ticket.
        if (dataScope !== 'personal' || actorDepartmentId === null || actorDepartmentId !== existing.departmentId) {
          throw new NotFoundException();
        }
        if (paymentRequired) {
          throw new EncounterPaymentRequiredError();
        }
        assertEncounterTransition(existing.status, 'IN_CONSULTATION');
        const count = await this.encounterRepository.claimFromPool(tx, tenantId, id, dto.version, actorId);
        if (count === 0) {
          const recheck = await this.encounterRepository.findById(tx, tenantId, branchId, id);
          if (recheck && recheck.doctorId !== null) {
            throw new EncounterAlreadyClaimedError();
          }
          throw new ConcurrentModificationError();
        }
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'encounter.consultation_started',
        entityType: 'encounter',
        entityId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const updated = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!updated) {
        throw new NotFoundException();
      }
      return toEncounterSummary(updated);
    });
  }

  /**
   * "Khách bỏ về" — bắt buộc lý do (.claude/docs/clinical-workflow.md). `data_scope=personal` cho
   * bác sĩ (chỉ ca của chính mình), `global` cho lễ tân/clinic_admin (mọi ca). Từ #085 nhận cả
   * `CHECKED_IN` lẫn `IN_CONSULTATION` làm trạng thái nguồn (khách bỏ về giữa chừng sau khi bác sĩ
   * đã "Nhận ca"), xem `docs/DECISIONS.md` #085.
   *
   * Phiếu thu đi kèm xử lý trong CÙNG transaction (`InvoiceRepository` dùng chung, đúng "chia sẻ
   * Repository giữa module trong 1 transaction" #042): `UNPAID → CANCELLED`; `PAID` GIỮ NGUYÊN chờ
   * hoàn tiền riêng qua `POST /billing/invoices/:encounterId/refund` (quyền `invoice.refund`) —
   * lễ tân không có quyền hoàn tiền vẫn huỷ được ca ngay, không kẹt chờ admin.
   */
  async cancelEncounter(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: CancelEncounterRequest,
    meta: RequestMeta,
  ): Promise<EncounterSummary> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      assertEncounterTransition(existing.status, 'CANCELLED');
      // v1 không có luồng nào tạo encounter ở SCHEDULED (luôn thẳng CHECKED_IN, xem comment đầu
      // encounter-state-machine.ts) — `assertEncounterTransition` ở trên đã chặn mọi cạnh khác,
      // narrow an toàn cho tham số `fromStatus` của repository.
      const fromStatus = existing.status as 'CHECKED_IN' | 'IN_CONSULTATION';

      const count = await this.encounterRepository.cancel(tx, tenantId, id, fromStatus, dto.version, dto.cancelReason, actorId);
      if (count === 0) {
        throw new ConcurrentModificationError();
      }

      // #085 — đóng phiếu thu CHƯA thu (nếu có). `count=0` là bình thường (phiếu đã PAID chờ hoàn
      // tiền riêng, hoặc lượt khám không có phiếu thu), không phải lỗi.
      const cancelledInvoiceCount = await this.invoiceRepository.cancelUnpaidForEncounter(tx, tenantId, id, actorId);
      // #219 — đóng dòng chỉ định cận lâm sàng CHƯA BẮT ĐẦU (cùng transaction). Dòng đang làm dở/đã duyệt giữ nguyên; hoá đơn đã thu đi theo luồng hoàn tiền.
      const cancelledOrderItemCount = await this.clinicalOrderCancellation.cancelNotStartedItems(tx, tenantId, id, actorId);
      // #341 lát 4a — bỏ phiếu chỉ định tiêm nháp, huỷ mũi đã ký mà tiền chưa thu (hoá đơn vừa đóng ở trên); mũi gói trả về gói.
      await this.vaccinationOrders.releaseForCancelledEncounter(tx, { tenantId, branchId, encounterId: id, actorId });
      // #369 — dịch vụ chưa làm thì lượt về lại gói thai sản.
      await this.maternityPacks.releaseCancelledEncounter(tx, tenantId, id, actorId);

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'encounter.cancelled',
        entityType: 'encounter',
        entityId: id,
        afterJson: { cancelReason: dto.cancelReason, fromStatus, ...(cancelledOrderItemCount > 0 ? { cancelledOrderItemCount } : {}) },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      if (cancelledInvoiceCount > 0) {
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'invoice.cancelled',
          entityType: 'encounter',
          entityId: id,
          afterJson: { status: 'CANCELLED', reason: 'encounter_cancelled' },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }

      const updated = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!updated) {
        throw new NotFoundException();
      }
      return toEncounterSummary(updated);
    });
  }

  /**
   * #085 "Trả về hàng chờ" — `IN_CONSULTATION → CHECKED_IN`, nhả `doctorId` về `null` để lượt
   * khám quay lại hàng chờ chung Khoa ("Hàng đợi ảo" #064) cho bác sĩ khác nhận. Dùng khi bác sĩ
   * nhận nhầm ca của người khác hoặc bận đột xuất — KHÁC "Khách bỏ về": khách vẫn đang chờ khám,
   * không đóng ca, không đụng phiếu thu. `data_scope=personal` chỉ nhả được ca của chính mình.
   */
  async releaseEncounter(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: ReleaseEncounterRequest,
    meta: RequestMeta,
  ): Promise<EncounterSummary> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      assertEncounterTransition(existing.status, 'CHECKED_IN');

      const count = await this.encounterRepository.release(tx, tenantId, id, dto.version, actorId);
      if (count === 0) {
        throw new ConcurrentModificationError();
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'encounter.released',
        entityType: 'encounter',
        entityId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const updated = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!updated) {
        throw new NotFoundException();
      }
      return toEncounterSummary(updated);
    });
  }

  /**
   * "Trung tâm Điều phối Tiếp nhận" — lễ tân chủ động đổi bác sĩ/Khoa phụ trách một lượt khám còn
   * `CHECKED_IN` (đã hỏi và chốt: KHÔNG áp dụng cho `IN_CONSULTATION`, tránh đụng ca đang khám dở
   * — 409 `ENCOUNTER_NOT_REASSIGNABLE` cho mọi trạng thái khác). Tái dùng đúng
   * `resolveDoctorDepartmentRouting()` đã trích xuất từ `ReceptionService.resolveRouting()` (dùng
   * lần 2, CLAUDE.md) — "đích danh bác sĩ" server tự suy Khoa, "theo Khoa" giữ `doctorId=null`.
   */
  async reassignEncounter(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: ReassignEncounterRequest,
    meta: RequestMeta,
  ): Promise<EncounterSummary> {
    // `DoctorDirectoryPort` tự mở transaction RIÊNG — resolve TRƯỚC transaction chính, cùng lý do
    // đã áp dụng ở `ReceptionService.checkIn()`/`registerDirect()`.
    const routing = await resolveDoctorDepartmentRouting(this.doctorDirectory, tenantId, dto);
    // Công tắc con "Chặn cả khi bác sĩ không có ca nào trong ngày" (09/10/2026, #226): đổi sang bác sĩ không có ca hôm
    // nay cũng bị chặn cứng, nếu không lễ tân tiếp nhận bác sĩ có ca rồi đổi sang bác sĩ không ca là lách được quy tắc.
    if (routing.doctorId && (await this.workShiftAssignmentReader.isDoctorBookingBlockedForNoShift(tenantId, branchId, routing.doctorId, getVietnamDateString()))) {
      throw new DoctorNoShiftOnDateError();
    }

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      if (existing.status !== 'CHECKED_IN') {
        throw new EncounterNotReassignableError();
      }

      const count = await this.encounterRepository.reassign(tx, tenantId, id, routing.doctorId, routing.departmentId, dto.version, actorId);
      if (count === 0) {
        throw new ConcurrentModificationError();
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'encounter.reassigned',
        entityType: 'encounter',
        entityId: id,
        beforeJson: { doctorId: existing.doctorId, departmentId: existing.departmentId },
        afterJson: { doctorId: routing.doctorId, departmentId: routing.departmentId },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const updated = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!updated) {
        throw new NotFoundException();
      }
      return toEncounterSummary(updated);
    });
  }

  /**
   * Màn hình khám (S3-05) — gộp tiền sử + dị ứng + sinh hiệu trong MỘT request (.claude/docs/
   * data-model.md). `encounter.read` đã `global` cho doctor/nurse/receptionist (xem
   * `packages/core/src/rbac/permissions.ts`) nên đọc không giới hạn theo bác sĩ phụ trách — vẫn
   * kiểm `personal` phòng khi vai trò tuỳ biến gán scope hẹp hơn, cùng triết lý mọi method khác.
   */
  /**
   * Tồn kho cho cảnh báo `stock_insufficient` của đơn NHÁP hiện tại (`null` = không tính: tenant tắt theo dõi tồn, chưa có đơn,
   * đơn đã ký hoặc chưa có dòng nào). Đọc TRƯỚC transaction chính vì các port tự mở transaction riêng.
   */
  private async loadDraftOnHand(tenantId: string, branchId: string, encounterId: string): Promise<Record<string, number> | null> {
    const pharmacyStockTrackingEnabled = await this.clinicConfigReader.getPharmacyStockTrackingEnabled(tenantId);
    if (!pharmacyStockTrackingEnabled) return null;
    const draftPreview = await this.unitOfWork.runInTenantScope(tenantId, (previewTx) =>
      this.prescriptionRepository.findActiveForEncounter(previewTx, tenantId, encounterId),
    );
    if (!draftPreview || draftPreview.signedAt !== null || draftPreview.items.length === 0) return null;
    // Dòng "kê thuốc tự do" (`drugId=null`) không có khái niệm tồn kho — lọc bỏ trước khi tra.
    const realDrugIds = draftPreview.items.map((i) => i.drugId).filter((v): v is string => v !== null);
    return this.stockAvailability.getOnHandQuantities(tenantId, branchId, [...new Set(realDrugIds)]);
  }

  /**
   * Thông tin bệnh nhân IN THÊM trên đơn thuốc (#242, mockup 20/10/2026): mã BN, CCCD đã giải mã, địa chỉ, SĐT, cân nặng, người giám hộ. Gọi khi bấm In (không nằm trong `getConsultationDetail` để
   * không giải mã CCCD mỗi lần mở màn khám). Chỉ lượt khám của CHI NHÁNH đang làm việc; CCCD chỉ trả cho người có quyền `patient.read` (không có thì `null` — bản in tự ẩn/để chấm). Ghi nhật ký xem ở controller.
   */
  async getPrescriptionPrintInfo(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    forPrint: boolean,
    meta: RequestMeta,
  ): Promise<PrescriptionPrintInfo> {
    // "Áp dụng BHYT" (#243) — đọc TRƯỚC transaction (port tự mở transaction riêng).
    const insuranceEnabled = await this.clinicConfigReader.getInsuranceEnabled(tenantId);
    const context = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const encounter = await this.encounterRepository.findForPrescriptionPrint(tx, tenantId, id);
      if (!encounter || encounter.branchId !== branchId || (dataScope === 'personal' && encounter.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      const patientScope = maxDataScope(await findScopesForUserPermission(tx, tenantId, actorId, 'patient', 'read'));
      const prescription = await this.prescriptionRepository.findActiveForEncounter(tx, tenantId, id);
      const escort = prescription?.escortName ? { fullName: prescription.escortName, relationship: prescription.escortRelation } : null;
      const rows = await this.diagnosisRepository.listForEncounter(tx, tenantId, id);
      const viewer = { tenantId, userId: actorId, meta };
      // Chẩn đoán đủ chỉ dành cho người in được đơn này; thiếu quyền in thì tham số `forPrint` không mở được mã bị che (#373).
      const printScope = forPrint ? maxDataScope(await findScopesForUserPermission(tx, tenantId, actorId, 'prescription', 'print')) : 'none';
      const canPrint = printScope !== 'none' && (printScope !== 'personal' || encounter.doctorId === actorId);
      const diagnoses = await this.restrictedDiagnosis.printDiagnoses(tx, viewer, encounter, rows, canPrint);
      return { diagnoses, patientId: encounter.patientId, escort, weightGram: encounter.vitalSigns[0]?.weightGram ?? null, canReadPatient: patientScope !== 'none', insuranceSnapshot: encounter.insuranceSnapshot, pregnancy: await this.careEpisodeRepository.findPregnancyPrint(tx, tenantId, actorId, encounter) };
    });
    // `PatientService` tự mở transaction riêng — gọi NGOÀI transaction trên (cùng nguyên tắc `exportMedicalRecordPdf()`).
    const patient = await this.patientService.getPatient(tenantId, context.patientId, 'INTERNAL');
    const nationalId = context.canReadPatient ? patient.nationalId : null;
    if (nationalId) {
      // Số CCCD đã giải mã đang rời máy chủ để in ra giấy — dòng nhật ký RIÊNG (ngoài `encounter.viewed` chung của `@AuditView`) để truy được "ai đã in CCCD của bệnh nhân này". KHÔNG ghi giá trị CCCD.
      await this.unitOfWork.runInTenantScope(tenantId, (tx) =>
        writeAuditLog(tx, tenantId, {
          actorId,
          action: 'encounter.prescription_printed_with_national_id',
          entityType: 'encounter',
          entityId: id,
          afterJson: { patientId: context.patientId, branchId },
          ip: meta.ip,
          userAgent: meta.userAgent,
        }),
      );
    }
    return {
      patientCode: patient.patientCode,
      nationalId,
      address: patient.address,
      phone: patient.phone,
      weightGram: context.weightGram,
      ageMonths: calculateAgeMonths(patient.dob),
      // Người đưa trẻ ghi trên chính đơn này (TT 26/2025) được ưu tiên; đơn cũ chưa có thì lấy Người thân trong hồ sơ.
      guardian: context.escort ?? (patient.relativeFullName ? { fullName: patient.relativeFullName, relationship: patient.relativeRelationship } : null),
      // Số thẻ BHYT hiện rõ cho người có quyền xem hồ sơ bệnh nhân (chủ dự án chốt, #243) — không có quyền thì không trả.
      insurance: context.canReadPatient ? this.insuranceCardService.toEncounterInsurance(context.insuranceSnapshot, insuranceEnabled) : null,
      pregnancy: context.pregnancy,
      diagnoses: context.diagnoses,
    };
  }

  /**
   * Kết quả cận lâm sàng ĐÃ DUYỆT của một lượt khám cho tab "Hồ sơ bệnh án" (#269). Quy tắc nhìn thấy lượt khám GIỐNG HỆT `getConsultationDetail()`: ngoài scope `personal` hoặc lượt chưa hoàn tất ở chi nhánh khác → 404.
   * Port đọc kết quả tự mở transaction riêng nên gọi NGOÀI transaction kiểm tra quyền xem (nguyên tắc một request = một transaction).
   */
  async getMedicalRecordParaclinical(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, meta: RequestMeta): Promise<MedicalRecordParaclinicalResponse> {
    const patientId = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const encounter = await this.encounterRepository.findByIdWithConsultationContext(tx, tenantId, id);
      if (!encounter || (dataScope === 'personal' && encounter.doctorId !== actorId)) throw new NotFoundException();
      if (encounter.branchId !== branchId && encounter.status !== 'COMPLETED') throw new NotFoundException();
      return encounter.patientId;
    });
    const { byEncounter } = await this.readParaclinicalForViewer({ tenantId, userId: actorId, meta }, patientId, [id]);
    const declinedByEncounter = await this.paraclinicalResultsReader.listDeclinedForEncounters(tenantId, [id]);
    const results = (byEncounter[id] ?? []).flatMap(({ hasHidden: _hasHidden, ...r }) => (r.itemId ? [{ ...r, itemId: r.itemId }] : []));
    return { results, declined: declinedByEncounter[id] ?? [] };
  }

  /** Kết quả cận lâm sàng cho bệnh án. HIV, giang mai chỉ có trong bản trả về khi người xem được thấy thông tin hạn chế của người bệnh này (#362). Gọi NGOÀI transaction. */
  private async readParaclinicalForViewer(viewer: { tenantId: string; userId: string; meta: RequestMeta }, patientId: string, encounterIds: string[]) {
    const { tenantId } = viewer;
    const masked = await this.paraclinicalResultsReader.listSignedForEncounters(tenantId, encounterIds);
    if (!Object.values(masked).some((list) => list.some((r) => r.hasHidden))) return { byEncounter: masked, revealRestricted: false };
    const revealRestricted = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.obgynHistoryService.canViewRestricted(tx, viewer, patientId, true));
    return { byEncounter: revealRestricted ? await this.paraclinicalResultsReader.listSignedForEncounters(tenantId, encounterIds, { revealRestricted }) : masked, revealRestricted };
  }

  async getConsultationDetail(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, meta?: RequestMeta): Promise<ConsultationDetailResponse> {
    // Kho Thuốc GĐ5 — đọc cấu hình + tồn kho TRƯỚC transaction chính, cùng nguyên tắc `signPrescription()`
    // (`ClinicConfigReaderPort`/`StockAvailabilityPort` tự mở transaction riêng, không lồng được).
    // Bug thật phát hiện lúc verify Playwright: thiếu đúng đoạn này khiến cảnh báo `stock_insufficient`
    // trả về ĐÚNG ở response `PUT .../prescription-items` nhưng biến mất ngay sau khi trang tự
    // `invalidateQueries` refetch lại `GET .../consultation` (route NÀY, trước đó gọi
    // `toPrescriptionResponse()` không truyền `onHandByDrugId` nên luôn mặc định `null` = không tính
    // cảnh báo tồn kho) — cảnh báo chỉ kịp hiện trong khoảnh khắc trước khi bị ghi đè bởi dữ liệu vừa
    // refetch, coi như KHÔNG BAO GIỜ hiển thị được cho bác sĩ trong thực tế. Chỉ tính cho đơn CHƯA KÝ
    // (đơn đã ký xem như "đã xong", giữ nguyên `null` — đúng khuôn PrescriptionPrintView/lịch sử).
    const onHandByDrugId = await this.loadDraftOnHand(tenantId, branchId, id);
    // Mã đơn thuốc chuẩn Bộ Y tế (#242): chế độ + bảng ánh xạ đọc TRƯỚC transaction chính (port tự mở transaction riêng).
    const kindCtx = await this.loadKindContext(tenantId, actorId);
    // "Áp dụng BHYT" (#243) — đọc TRƯỚC transaction chính (port tự mở transaction riêng); tắt thì `insurance = null`.
    const insuranceEnabled = await this.clinicConfigReader.getInsuranceEnabled(tenantId);
    // "Kiểm soát liều" (#334) — công tắc + quy tắc đọc TRƯỚC transaction chính (hai port tự mở transaction riêng).
    const doseCtx = await this.loadDoseContext(tenantId, { encounterId: id });

    const { history: historyWithDoctorId, ...rest } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const encounter = await this.encounterRepository.findByIdWithConsultationContext(tx, tenantId, id);
      if (!encounter || (dataScope === 'personal' && encounter.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      // Lượt khám ở chi nhánh KHÁC (docs/DECISIONS.md #231): chỉ XEM được khi đã hoàn tất (xem lịch sử khám của bệnh nhân) — lượt đang diễn ra ở nơi khác coi như không tồn tại.
      if (encounter.branchId !== branchId && encounter.status !== 'COMPLETED') {
        throw new NotFoundException();
      }
      if (encounter.branchId !== branchId) {
        // Dữ liệu lâm sàng của chi nhánh khác — ghi dấu vết riêng ngoài nhật ký xem thông thường.
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'encounter.history_viewed_cross_branch',
          entityType: 'encounter',
          entityId: id,
          afterJson: { viewerBranchId: branchId, encounterBranchId: encounter.branchId },
        });
      }

      const latestVitalSign = encounter.vitalSigns[0] ?? null;
      const vitalSigns = latestVitalSign ? this.toVitalSignResponse(latestVitalSign, encounter.patient.dob) : null;

      const historyRows = await this.encounterRepository.listHistoryForPatient(tx, tenantId, encounter.patientId, id, CONSULTATION_HISTORY_LIMIT);
      const diagnosisRows = await this.diagnosisRepository.listForEncounter(tx, tenantId, id);
      // Bệnh lý nền + thói quen/lối sống và tiền sử gia đình có cấu trúc (Sprint 5): CHỈ XEM ở màn khám, sửa qua hồ sơ bệnh nhân/Tiếp nhận (PatientHistoryDialog).
      const conditionRows = await this.patientConditionRepository.listForPatient(tx, tenantId, encounter.patientId);
      const familyHistoryRows = await this.patientFamilyHistoryRepository.listForPatient(tx, tenantId, encounter.patientId);
      // Che mã bệnh nhạy cảm (#373): xét một lần cho mọi mã sắp trả về.
      const historyCodes = [...conditionRows, ...familyHistoryRows].map((r) => r.icd10Code);
      const hidesFor = await this.restrictedDiagnosis.hidesFor(
        tx,
        { tenantId, userId: actorId, meta },
        [...historyCodes, ...diagnosisRows.map((d) => d.icd10Code), ...historyRows.flatMap((h) => h.diagnoses.map((d) => d.icd10Code))].map((code) => ({ patientId: encounter.patientId, code })),
      );
      const hides = (code: string) => hidesFor(encounter.patientId, code);

      const history = historyRows.map((row) => ({
        encounterId: row.id,
        branchId: row.branchId,
        checkedInAt: row.checkedInAt.toISOString(),
        doctorId: row.doctorId,
        chiefComplaint: row.chiefComplaint,
        primaryDiagnosisName: row.diagnoses[0] ? (hides(row.diagnoses[0].icd10Code) ? RESTRICTED_INFO_NOTICE : row.diagnoses[0].icd10.nameVi) : null,
      }));

      const diagnoses = diagnosisRows.map((row) => this.toDiagnosisItem(row, hides(row.icd10Code)));

      const noteRows = await this.clinicalNoteRepository.listForEncounter(tx, tenantId, id);
      const treatmentPlanRow = await this.treatmentPlanRepository.findActive(tx, tenantId, id);

      // Kê đơn (Sprint 4) — dị nguyên đã biết của bệnh nhân (PRE-03) + đơn thuốc đang hiệu lực.
      const allergenRows = await this.patientAllergenRepository.listForPatient(tx, tenantId, encounter.patientId);
      const prescriptionRow = await this.prescriptionRepository.findActiveForEncounter(tx, tenantId, id);

      return {
        encounter: toEncounterSummary(encounter),
        patient: {
          id: encounter.patient.id,
          patientCode: encounter.patient.patientCode,
          fullName: encounter.patient.fullName,
          dob: encounter.patient.dob.toISOString().slice(0, 10),
          gender: encounter.patient.gender,
          phone: encounter.patient.phone,
          personalHistory: encounter.patient.personalHistory,
          allergens: allergenRows.map((a) => ({ id: a.allergenId, name: a.allergenName, allergenGroupName: a.allergenGroupName })),
          hasRestrictedHistory: historyCodes.some(hides),
          conditions: conditionRows.filter((c) => !hides(c.icd10Code)).map((c) => ({ icd10Code: c.icd10Code, icd10Name: c.icd10Name })),
          familyHistoryRows: familyHistoryRows.filter((f) => !hides(f.icd10Code)).map((f) => ({
            id: f.id,
            relation: f.relation,
            relationLabel: FAMILY_RELATION_LABELS[f.relation],
            icd10Code: f.icd10Code,
            icd10Name: f.icd10Name,
            ageOfOnsetYears: f.ageOfOnsetYears,
          })),
          version: encounter.patient.version,
        },
        vitalSigns,
        insurance: this.insuranceCardService.toEncounterInsurance(encounter.insuranceSnapshot, insuranceEnabled),
        history,
        diagnoses,
        clinicalNote: this.toClinicalNoteResponse(noteRows, treatmentPlanRow),
        prescription: prescriptionRow ? await this.toPrescriptionResponseWithDose(tx, tenantId, encounter.patientId, prescriptionRow, allergenRows.map((a) => a.allergenName), onHandByDrugId, kindCtx, doseCtx) : null,
      };
    });

    // Tên bác sĩ từng lượt khám cũ (panel tiền sử, yêu cầu chủ dự án) — `DoctorDirectoryPort` tự mở
    // transaction RIÊNG (cùng nguyên tắc `startConsultation()`), nên phải gọi NGOÀI transaction
    // chính ở trên để tránh `$transaction` lồng nhau.
    const doctorIds = [...new Set(historyWithDoctorId.map((h) => h.doctorId).filter((v): v is string => v !== null))];
    const doctorNames = doctorIds.length > 0 ? await this.doctorDirectory.getUserFullNames(tenantId, doctorIds) : new Map<string, string>();
    // Tên chi nhánh chỉ ghi khi lượt khám cũ ở chi nhánh KHÁC chi nhánh đang làm (cùng chi nhánh → không ghi gì; phòng khám 1 chi nhánh không thấy khác biệt).
    const branchNames = historyWithDoctorId.some((h) => h.branchId !== branchId) ? await this.branchDirectory.getBranchNames(tenantId) : new Map<string, string>();
    const history = historyWithDoctorId.map(({ doctorId, branchId: rowBranchId, ...h }) => ({
      ...h,
      doctorName: doctorId ? (doctorNames.get(doctorId) ?? null) : null,
      branchName: rowBranchId !== branchId ? (branchNames.get(rowBranchId) ?? null) : null,
    }));

    return { ...rest, history };
  }

  /**
   * Trang "Hồ sơ bệnh nhân" (dải KPI + bảng "Sinh hiệu theo lượt khám") — gate bằng `patient.read`
   * ở controller (global cho mọi vai trò), CỐ Ý không nhận `dataScope`/`actorId`: xem đầy đủ mọi
   * bác sĩ, không giới hạn `personal` như `encounter.read` ở nơi khác (đã chốt qua `AskUserQuestion`
   * — liên tục chăm sóc, cùng lý do "Lịch sử khám" sẽ hiện đủ mọi bác sĩ).
   */
  async getPatientClinicalSummary(tenantId: string, patientId: string): Promise<PatientClinicalSummaryResponse> {
    const summary = await this.unitOfWork.runInTenantScope(tenantId, (tx) =>
      this.encounterRepository.findPatientClinicalSummary(tx, tenantId, patientId, PATIENT_VITALS_HISTORY_LIMIT),
    );
    return {
      totalCompletedVisits: summary.totalCompletedVisits,
      lastCompletedVisitAt: summary.lastCompletedVisitAt?.toISOString() ?? null,
      recentVitalSigns: summary.vitalSigns.map((v) => this.toPatientVitalSignHistoryItem(v)),
    };
  }

  /** Số lần đo tối đa trả về cho biểu đồ diễn biến sinh hiệu (mới nhất trước); thừa cho vài năm khám đều đặn. */
  private static readonly VITAL_TREND_LIMIT = 200;

  /**
   * "Diễn biến" ở màn khám, tab Sinh hiệu (docs/DECISIONS.md #317) — gate `encounter.read_clinical` ở controller (sinh hiệu là dữ liệu lâm sàng). Đi theo NGƯỜI BỆNH: mọi lượt khám còn hiệu lực ở mọi chi nhánh,
   * không giới hạn `data_scope` (như Lịch sử khám, #130). Bệnh nhân không có trong công ty → 404. Dải bình thường chỉ có với bệnh nhân từ 13 tuổi (`getVitalSignReferenceRanges`).
   */
  async getPatientVitalTrend(tenantId: string, patientId: string): Promise<PatientVitalTrendResponse> {
    const found = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.encounterRepository.findPatientVitalTrend(tx, tenantId, patientId, EncounterService.VITAL_TREND_LIMIT));
    if (!found) throw new NotFoundException();
    // Cổng tên bác sĩ tự mở transaction riêng — gọi NGOÀI transaction trên (#264).
    const doctorIds = [...new Set(found.rows.map((r) => r.encounter.doctorId).filter((v): v is string => v !== null))];
    const doctorNames = doctorIds.length > 0 ? await this.doctorDirectory.getUserFullNames(tenantId, doctorIds) : new Map<string, string>();
    const ageYears = calculateAgeYears(found.dob.toISOString().slice(0, 10));
    return {
      items: found.rows.map((r) => ({
        ...this.toPatientVitalSignHistoryItem(r),
        encounterNo: r.encounter.encounterNo,
        doctorName: r.encounter.doctorId ? (doctorNames.get(r.encounter.doctorId) ?? null) : null,
      })),
      ageYears,
      ranges: getVitalSignReferenceRanges(ageYears),
    };
  }

  /** Ghi nhật ký "In biểu đồ diễn biến" — chỉ loại + số biểu đồ, KHÔNG chứa giá trị (không PHI trong nhật ký). Bệnh nhân không có trong công ty → 404. */
  async recordPatientProgressPrint(tenantId: string, actorId: string, patientId: string, dto: RecordPatientProgressPrintRequest, meta: RequestMeta): Promise<void> {
    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      if (!(await tx.patient.findFirst({ where: { tenantId, id: patientId, deletedAt: null }, select: { id: true } }))) throw new NotFoundException();
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'patient_progress.printed',
        entityType: 'patient',
        entityId: patientId,
        afterJson: { kind: dto.kind, count: dto.count },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    });
  }

  /**
   * Tab "Lịch sử khám chữa bệnh" ở hồ sơ bệnh nhân (docs/DECISIONS.md #223, mockup đã duyệt) — gate `patient.read` ở controller, CỐ Ý không giới hạn `data_scope=personal` (xem đủ mọi
   * bác sĩ, #130). Nội dung lâm sàng (chẩn đoán, kết luận, hẹn tái khám, đơn thuốc, cận lâm sàng) CHỈ được đọc/gửi khi actor có `encounter.read_clinical`; chi phí chỉ khi có
   * `invoice.read` — máy chủ không gửi trường nào actor không được xem (không chỉ ẩn ở giao diện). Chỉ lấy bản ĐÃ KÝ của chẩn đoán/ghi chú/kế hoạch điều trị/đơn thuốc: lượt khám
   * đang dở không lộ bản nháp.
   */
  async listPatientEncounterHistory(tenantId: string, branchId: string, actorId: string, patientId: string, query: ListPatientEncounterHistoryQuery, meta?: RequestMeta): Promise<PatientEncounterHistoryResponse> {
    // Mã bệnh nhân không thuộc công ty này → 404 như MỌI endpoint theo bệnh nhân khác (`/patients/:id`, thẻ BHYT, ví, kết quả cận lâm sàng). Trước đây trả 200 + danh sách rỗng: không rò rỉ
    // dữ liệu (đã kiểm chứng ở bản SaaS chạy thật, docs/DECISIONS.md #244) nhưng khác biệt với các endpoint còn lại, và để lộ được 'mã này có tồn tại hay không' qua so sánh phản hồi.
    const [patient] = await this.patientReader.findSummariesByIds(tenantId, [patientId]);
    if (!patient) throw new NotFoundException();
    const permissions = await this.unitOfWork.runInTenantScope(tenantId, (tx) => findAllPermissionsForUser(tx, tenantId, actorId));
    const canViewClinical = 'encounter.read_clinical' in permissions;
    const canViewBilling = 'invoice.read' in permissions;
    // Hồ sơ dài hạn (#359): thiếu quyền thì không gửi liên kết và không cho lọc theo hồ sơ.
    const canViewCareEpisode = 'care_episode.read' in permissions;
    if (query.careEpisodeId !== undefined && !canViewCareEpisode) throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Bạn không có quyền xem hồ sơ thai kỳ.' });
    const episodeFilter = query.careEpisodeId === 'none' ? null : query.careEpisodeId;
    // "Áp dụng BHYT" (#243) — đọc ngoài transaction; tắt thì mỗi lượt khám trả `insurance = null`.
    const insuranceEnabled = await this.clinicConfigReader.getInsuranceEnabled(tenantId);

    const page = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rows = await this.encounterRepository.listHistoryPageForPatient(tx, tenantId, patientId, query.status === 'COMPLETED', query.cursor, query.limit, episodeFilter);
      const counts = await this.encounterRepository.countHistoryForPatient(tx, tenantId, patientId);
      const hasMore = rows.length > query.limit;
      const encounters = hasMore ? rows.slice(0, query.limit) : rows;
      const ids = encounters.map((e) => e.id);
      const clinicalRows = canViewClinical
        ? await Promise.all([
            this.diagnosisRepository.listForEncounters(tx, tenantId, ids),
            this.clinicalNoteRepository.listForEncounters(tx, tenantId, ids),
            this.treatmentPlanRepository.findActiveForEncounters(tx, tenantId, ids),
            this.prescriptionRepository.findActiveForEncounters(tx, tenantId, ids),
          ]).then(([diagnoses, notes, plans, prescriptions]) => ({ diagnoses, notes, plans, prescriptions }))
        : null;
      const hides = await this.restrictedDiagnosis.hidesFor(tx, { tenantId, userId: actorId, meta }, [...(clinicalRows?.diagnoses.values() ?? [])].flat().map((d) => ({ patientId, code: d.icd10Code })));
      return { hides, encounters, counts, nextCursor: hasMore ? (encounters[encounters.length - 1]?.id ?? null) : null, clinicalRows };
    });

    // Các port dưới đây tự mở transaction riêng — gọi NGOÀI transaction trên (cùng nguyên tắc `getConsultationDetail`).
    const ids = page.encounters.map((e) => e.id);
    const doctorIds = [...new Set(page.encounters.map((e) => e.doctorId).filter((v): v is string => v !== null))];
    // Lịch sử khám đi theo NGƯỜI BỆNH nên hiện mọi chi nhánh (docs/DECISIONS.md #231); tiền là của chi nhánh → che nếu actor không được gán chi nhánh đó.
    const [branchNames, assignedBranchIds, multiBranch] = await Promise.all([
      this.branchDirectory.getBranchNames(tenantId),
      this.branchDirectory.listAssignedBranchIds(tenantId, actorId),
      this.branchDirectory.isMultiBranch(tenantId),
    ]);
    const assigned = new Set(assignedBranchIds);
    const [doctorNames, departmentNames, clsCounts, billing] = await Promise.all([
      doctorIds.length > 0 ? this.doctorDirectory.getUserFullNames(tenantId, doctorIds) : Promise.resolve(new Map<string, string>()),
      this.doctorDirectory.getDepartmentNames(tenantId),
      canViewClinical ? this.paraclinicalProgress.getResultCountsByEncounter(tenantId, ids) : Promise.resolve(new Map<string, { total: number; withResult: number }>()),
      canViewBilling ? this.encounterBillingReader.getSummaryByEncounter(tenantId, ids) : Promise.resolve(new Map()),
    ]);

    const items = page.encounters.map((e) => {
      let clinical: PatientEncounterHistoryResponse['items'][number]['clinical'] = null;
      let reason = e.chiefComplaint;
      if (page.clinicalRows) {
        const rows = page.clinicalRows;
        const signedDiagnoses = (rows.diagnoses.get(e.id) ?? []).filter((d) => d.signedAt !== null);
        const primary = signedDiagnoses.find((d) => d.type === 'PRIMARY') ?? null;
        const primaryHidden = primary !== null && page.hides(patientId, primary.icd10Code);
        const signedNotes = (rows.notes.get(e.id) ?? []).filter((n) => n.signedAt !== null);
        const noteContent = (section: string) => signedNotes.find((n) => n.section === section)?.content.trim() || null;
        const plan = rows.plans.get(e.id);
        const signedPlan = plan && plan.signedAt !== null ? plan : null;
        const prescription = rows.prescriptions.get(e.id);
        const signedPrescription = prescription && prescription.signedAt !== null ? prescription : null;
        const cls = clsCounts.get(e.id);
        if (!reason) reason = noteContent('REASON_FOR_VISIT');
        clinical = {
          primaryDiagnosisCode: primaryHidden ? null : (primary?.icd10Code ?? null),
          primaryDiagnosisName: primaryHidden ? RESTRICTED_INFO_NOTICE : (primary?.icd10.nameVi ?? null),
          otherDiagnosisCount: primary ? signedDiagnoses.length - 1 : signedDiagnoses.length,
          conclusion: noteContent('CONCLUSION'),
          followUpDate: signedPlan && signedPlan.directions.includes('FOLLOW_UP') && signedPlan.followUpDate ? signedPlan.followUpDate.toISOString().slice(0, 10) : null,
          prescriptionNo: signedPrescription?.prescriptionNo ?? null,
          prescriptionDocuments: (signedPrescription?.documents ?? []).map((d) => ({ kind: d.kind, nationalCode: d.nationalCode })),
          prescriptionItemCount: signedPrescription ? signedPrescription.items.length : 0,
          paraclinical: cls ? { total: cls.total, withResult: cls.withResult } : null,
        };
      }
      const billingHidden = !assigned.has(e.branchId);
      const summary = billingHidden ? undefined : billing.get(e.id);
      return {
        encounterId: e.id,
        encounterNo: e.encounterNo,
        archiveNo: e.archiveNo,
        status: e.status,
        checkedInAt: e.checkedInAt.toISOString(),
        examTypeName: e.examTypeName,
        receptionTypeCode: e.receptionTypeCode,
        doctorName: e.doctorId ? (doctorNames.get(e.doctorId) ?? null) : null,
        departmentName: departmentNames.get(e.departmentId) ?? null,
        reason: reason?.trim() ? reason : null,
        clinical,
        billing: summary ? { netAmount: summary.netAmount, paymentState: summary.paymentState } : null,
        careEpisodeId: canViewCareEpisode ? e.careEpisodeId : null,
        branchName: branchNames.get(e.branchId) ?? null,
        isOtherBranch: e.branchId !== branchId,
        billingHidden,
        // Thẻ đã chụp lúc khám (#243) — không phải dữ liệu tiền nên không bị che theo chi nhánh.
        insurance: this.insuranceCardService.toEncounterInsurance(e.insuranceSnapshot, insuranceEnabled),
      };
    });

    return {
      items,
      nextCursor: page.nextCursor,
      completedCount: page.counts.completed,
      totalCount: page.counts.total,
      canViewClinical,
      canViewBilling,
      multiBranch,
    };
  }

  /**
   * "Xuất toàn bộ bệnh án" (S6-06, ADM-05, #354): mọi lượt khám `COMPLETED` của bệnh nhân ở MỌI chi nhánh (hồ sơ đi theo người bệnh), cũ → mới, mỗi lượt đúng mẫu MS 15/BV-01 như
   * "In bộ hồ sơ" một lượt. Quyền `patient.export_medical_record` ở controller, KHÁC `patient.read`, vì bản PDF chứa trọn vẹn nội dung đã ký.
   */
  async exportMedicalRecordPdf(tenantId: string, actorId: string, dataScope: DataScope, patientId: string, request: ExportAllMedicalRecordsRequest, meta: RequestMeta): Promise<{ pdf: Buffer; patientCode: string; encounterCount: number }> {
    const { from, to, reason } = request;
    const patient = await this.patientService.getPatient(tenantId, patientId, { userId: actorId, meta });
    const heads = await this.unitOfWork.runInTenantScope(tenantId, (tx) =>
      this.encounterRepository.listAllCompletedForPatient(tx, tenantId, patientId, {
        from: from ? vietnamDayRange(from).startUtc : undefined,
        before: to ? vietnamDayRange(to).endUtc : undefined,
        // Phạm vi cá nhân: chỉ các lượt do chính mình khám, như xuất từng lượt.
        doctorId: dataScope === 'personal' ? actorId : undefined,
      }),
    );
    if (heads.length === 0) throw new MedicalRecordNothingToExportError(Boolean(from || to));
    const pdf = await this.renderMedicalRecordPdf(tenantId, { userId: actorId, meta }, patient, heads, reason);
    return { pdf, patientCode: patient.patientCode, encounterCount: heads.length };
  }

  /** Thẻ BHYT đã chụp của một lượt khám → dạng in trong bệnh án PDF (số thẻ đã giải mã); công tắc tắt → `null`. */
  private toMedicalRecordInsurance(snapshotJson: unknown, enabled: boolean): MedicalRecordInsurance | null {
    const insurance = this.insuranceCardService.toEncounterInsurance(snapshotJson, enabled);
    if (!insurance) return null;
    return {
      selfPay: insurance.selfPay,
      cardNo: insurance.cardNo,
      cardNoUnreadable: insurance.cardNoUnreadable,
      kind: insurance.kind,
      validFrom: insurance.validFrom,
      validTo: insurance.validTo,
      benefitRate: insurance.benefitRate,
      facilityName: insurance.facilityName,
    };
  }

  /** Tuỳ chọn trình bày + lề của bản mẫu in `MEDICAL_RECORD` — dùng chung cho "Xuất toàn bộ bệnh án" và "In bộ hồ sơ" một lượt khám (#269). */
  private toMedicalRecordPrintOptions(
    template: Awaited<ReturnType<PrintTemplateService['resolveOne']>>,
    insuranceEnabled: boolean,
  ): { printOptions: MedicalRecordPrintOptions; margins: { topMm: number; rightMm: number; bottomMm: number; leftMm: number } } {
    const { header, margins } = template.config;
    const printOptions: MedicalRecordPrintOptions = {
      header: { showLogo: header.showLogo, showClinicName: header.showClinicName, showAddress: header.showAddress, showPhone: header.showPhone, showTaxCode: header.showTaxCode, showDivider: header.showDivider },
      footerNote: template.config.footer.note.trim() || null,
      // Ô tích "Số thẻ BHYT" của bản mẫu in Bệnh án (S2-04, #243) — công tắc tổng tắt thì không in.
      ...(insuranceEnabled && template.config.insurance ? { insurance: template.config.insurance } : {}),
      // Phần kèm theo của từng lượt khám (#272).
      ...(template.config.recordBundle ? { bundle: template.config.recordBundle } : {}),
      // Tên Sở Y tế + vai trò người ký trên mẫu MS 15/BV-01 (#348).
      ...(template.config.recordForm ? { form: template.config.recordForm } : {}),
    };
    return { printOptions, margins };
  }

  private toMedicalRecordVitals(vitalSign: VitalSign | undefined): EncounterMedicalRecordDocument['vitalSigns'] {
    if (!vitalSign) return null;
    return {
      measuredAt: vitalSign.measuredAt.toISOString(),
      pulse: vitalSign.pulse,
      temperatureC: vitalSign.temperatureDeciC !== null ? vitalSign.temperatureDeciC / TEMPERATURE_DECI_PER_CELSIUS : null,
      bpSystolic: vitalSign.bpSystolic,
      bpDiastolic: vitalSign.bpDiastolic,
      respiratoryRate: vitalSign.respiratoryRate,
      spo2: vitalSign.spo2,
      weightGram: vitalSign.weightGram,
      heightMm: vitalSign.heightMm,
      headCircumferenceMm: vitalSign.headCircumferenceMm,
    };
  }

  /** Mã → tên đơn vị tính (`reference_catalog` UNIT) để bản in hiện "14 viên" thay vì mã thô "14 VIEN". Gọi NGOÀI transaction. */
  private async listUnitNames(tenantId: string): Promise<Map<string, string>> {
    const units = await this.referenceCatalogReader.listByCategory(tenantId, 'UNIT');
    return new Map(units.map((u) => [u.code, u.name]));
  }

  private toMedicalRecordRxItems(
    row: { items: Array<Parameters<typeof formatPrescriptionDose>[0] & { printName: string; durationDays: number | null; quantity: number; unitCode: string | null } & Parameters<typeof formatDrugUsage>[0]> } | undefined,
    unitNames: Map<string, string>,
  ): EncounterMedicalRecordDocument['prescriptionItems'] {
    return (row?.items ?? []).map((i) => ({
      drugName: i.printName,
      doseSummary: formatPatientDose({ ...i, unitName: i.unitCode ? (unitNames.get(i.unitCode) ?? null) : null }),
      durationDays: i.durationDays,
      asNeeded: i.doseMode === 'AS_NEEDED',
      quantity: i.quantity,
      unitCode: i.unitCode ? (unitNames.get(i.unitCode) ?? i.unitCode) : null,
      instruction: formatDrugUsage(i) || null,
    }));
  }

  /**
   * "In bộ hồ sơ" của MỘT lượt khám đã hoàn tất (docs/DECISIONS.md #269, #348): một tệp PDF gồm hai trang ĐÚNG mẫu MS 15/BV-01 của Bộ Y tế đã điền dữ liệu, từng phiếu kết quả cận lâm sàng ĐÃ DUYỆT và đơn thuốc ĐÃ KÝ.
   * Quy tắc nhìn thấy lượt khám giống `getConsultationDetail()` (ngoài scope `personal`, hoặc lượt chưa hoàn tất ở chi nhánh khác → 404); lượt chưa hoàn tất của chính chi nhánh → 409.
   */
  async exportEncounterMedicalRecordPdf(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    encounterId: string,
    reason: string,
    meta: RequestMeta,
  ): Promise<{ pdf: Buffer; patientId: string; fileLabel: string }> {
    const head = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const e = await this.encounterRepository.findByIdWithConsultationContext(tx, tenantId, encounterId);
      if (!e || (dataScope === 'personal' && e.doctorId !== actorId)) throw new NotFoundException();
      if (e.branchId !== branchId && e.status !== 'COMPLETED') throw new NotFoundException();
      if (e.status !== 'COMPLETED') throw new EncounterNotCompletedError();
      return e;
    });

    const patient = await this.patientService.getPatient(tenantId, head.patientId, { userId: actorId, meta });
    const pdf = await this.renderMedicalRecordPdf(tenantId, { userId: actorId, meta }, patient, [head], reason);
    return { pdf, patientId: head.patientId, fileLabel: head.archiveNo ?? head.encounterNo };
  }

  /**
   * Dựng PDF bộ hồ sơ của các lượt khám ĐÃ hoàn tất của MỘT bệnh nhân (nơi gọi đã kiểm quyền nhìn thấy từng lượt). Đầu phiếu theo CHI NHÁNH của từng lượt (#233).
   * Mọi cổng tự mở transaction riêng nên gọi NGOÀI transaction đọc dữ liệu.
   */
  private async renderMedicalRecordPdf(tenantId: string, printedBy: { userId: string; meta: RequestMeta }, patient: PatientDetail, heads: Encounter[], reason: string): Promise<Buffer> {
    const encounterIds = heads.map((h) => h.id);
    const insuranceEnabled = await this.clinicConfigReader.getInsuranceEnabled(tenantId);
    const branchIds = [...new Set(heads.map((h) => h.branchId))];
    const { byEncounter: paraclinicalByEncounter, revealRestricted } = await this.readParaclinicalForViewer({ tenantId, ...printedBy }, patient.id, encounterIds);
    const [clinicHeaders, template, declinedByEncounter, pdfRefsByEncounter] = await Promise.all([
      Promise.all(branchIds.map(async (id) => [id, await this.clinicProfileService.getPrintHeader(tenantId, id)] as const)).then((entries) => new Map(entries)),
      this.printTemplateService.resolveOne(tenantId, 'MEDICAL_RECORD'),
      this.paraclinicalResultsReader.listDeclinedForEncounters(tenantId, encounterIds),
      this.paraclinicalResultsReader.listSignedPdfFilesForEncounters(tenantId, encounterIds, { revealRestricted }),
    ]);
    // Tệp PDF kết quả của đối tác (#291): đọc + mở TRƯỚC khi dựng bản in để bản in ghi đúng số tệp sẽ được ghép vào cuối bộ hồ sơ. Tệp hỏng/có mật khẩu bị bỏ qua, không làm hỏng lần xuất.
    const pdfRefs = encounterIds.flatMap((id) => pdfRefsByEncounter[id] ?? []);
    const loadedPdfs = await loadPdfDocuments(
      pdfRefs.map((r) => r.storageKey),
      (key) => this.storage.read(tenantId, key),
    );
    const loadedKeys = new Set(loadedPdfs.map((l) => l.key));
    const attachedCountByItem = new Map<string, number>();
    for (const ref of pdfRefs) {
      if (!loadedKeys.has(ref.storageKey)) continue;
      for (const itemId of ref.itemIds) attachedCountByItem.set(itemId, (attachedCountByItem.get(itemId) ?? 0) + 1);
    }
    const doctorIds = [...new Set(heads.map((h) => h.doctorId).filter((v): v is string => v !== null))];
    const [doctorNames, departmentNames, branchNames, multiBranch] = await Promise.all([
      doctorIds.length > 0 ? this.doctorDirectory.getUserFullNames(tenantId, doctorIds) : Promise.resolve(new Map<string, string>()),
      this.doctorDirectory.getDepartmentNames(tenantId),
      this.branchDirectory.getBranchNames(tenantId),
      this.branchDirectory.isMultiBranch(tenantId),
    ]);
    // Bệnh nhân dưới 16 tuổi lúc khám: nối tiền sử sinh và số mũi đã tiêm (tính hết ngày khám) vào "Tiền sử bản thân" (#348). Hai nguồn đều chung cả công ty, tự mở transaction riêng.
    const pediatricHeads = heads.filter((h) => isPediatricAt(patient.dob, h.checkedInAt.toISOString()));
    const [ethnicities, nationalities, occupations, unitNames, birthHistory] = await Promise.all([
      this.referenceCatalogReader.listByCategory(tenantId, 'ETHNICITY'),
      this.referenceCatalogReader.listByCategory(tenantId, 'NATIONALITY'),
      this.referenceCatalogReader.listByCategory(tenantId, 'OCCUPATION'),
      this.listUnitNames(tenantId),
      pediatricHeads.length > 0 ? this.birthHistoryService.getForPatient(tenantId, patient.id, null).then((r) => r.item) : null,
    ]);
    // Lượt loại Sản phụ khoa: nối tiền sử sản phụ khoa vào "Tiền sử bản thân", phần hạn chế theo quyền của NGƯỜI IN (#360).
    const hasObgynVisit = heads.some((h) => specialtyCapabilities([h.specialty]).obgynRecords);
    const obgynHistoryText = hasObgynVisit ? await this.obgynHistoryService.getPrintText({ tenantId, ...printedBy }, patient.id) : '';
    const vaccineCounts = new Map<string, MedicalRecordVaccineCount[]>();
    for (const h of pediatricHeads) {
      vaccineCounts.set(h.id, await this.vaccinationBook.countDosesBefore(tenantId, patient.id, vietnamDayRange(getVietnamDateString(h.checkedInAt)).endUtc));
    }
    const nameOf = (items: { code: string; name: string }[], code: string | null): string | null => (code ? (items.find((i) => i.code === code)?.name ?? code) : null);

    const provinceCode = patient.address?.province;
    const wardCode = patient.address?.ward;
    const data = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const [provinces, wards, diagnoses, notes, plans, prescriptions, vitals, gynecologicalExams, antenatalExams, postpartumTexts, procedures] = await Promise.all([
        this.geoRepository.findProvincesByCodes(tx, provinceCode ? [provinceCode] : []),
        this.geoRepository.findWardsByCodes(tx, wardCode ? [wardCode] : []),
        this.diagnosisRepository.listForEncounters(tx, tenantId, encounterIds),
        this.clinicalNoteRepository.listForEncounters(tx, tenantId, encounterIds),
        this.treatmentPlanRepository.findActiveForEncounters(tx, tenantId, encounterIds),
        this.prescriptionRepository.findActiveForEncounters(tx, tenantId, encounterIds),
        this.encounterRepository.listLatestVitalSignsForEncounters(tx, tenantId, encounterIds),
        this.gynecologicalExamRepository.findActiveForEncounters(tx, tenantId, encounterIds),
        this.antenatalExamRepository.findActiveForEncounters(tx, tenantId, encounterIds),
        this.postpartumExamService.findRecordTexts(tx, tenantId, encounterIds),
        this.procedureRecordRepository.listSignedForEncounters(tx, tenantId, encounterIds),
      ]);
      const hides = await this.restrictedDiagnosis.hidesFor(tx, { tenantId, ...printedBy }, [...diagnoses.values()].flat().map((d) => ({ patientId: patient.id, code: d.icd10Code })));
      return { provinces, wards, diagnoses, hides, notes, plans, prescriptions, vitals, gynecologicalExams, antenatalExams, postpartumTexts, procedures };
    });

    const wardName = data.wards[0]?.name ?? wardCode ?? null;
    const provinceName = data.provinces[0]?.name ?? provinceCode ?? null;
    const relativeName = [patient.relativeFullName, patient.relativeRelationship ? `(${patient.relativeRelationship})` : ''].filter(Boolean).join(' ');
    const patientInfo: EncounterMedicalRecordDocument['patient'] = {
      patientCode: patient.patientCode,
      fullName: patient.fullName,
      dob: patient.dob,
      genderLabel: GENDER_LABEL[patient.gender] ?? patient.gender,
      phone: patient.phone,
      address: [patient.address?.street, patient.address?.neighborhood, wardName, provinceName].filter(Boolean).join(', ') || null,
      nationalId: patient.nationalId,
      occupation: nameOf(occupations, patient.occupation),
      ethnicity: nameOf(ethnicities, patient.ethnicity),
      nationality: nameOf(nationalities, patient.nationality),
      personalHistory: patient.personalHistory,
      allergenNames: patient.allergens.map((a) => a.name),
      conditionNames: [...patient.conditions.map((c) => c.icd10Name), ...(patient.hasRestrictedHistory ? [RESTRICTED_INFO_NOTICE] : [])],
      familyHistoryLines: patient.familyHistoryRows.map((f) => `${f.relationLabel}: ${f.icd10Name}${f.ageOfOnsetYears != null ? ` (${f.ageOfOnsetYears} tuổi)` : ''}`),
      relative: [relativeName, patient.relativeAddress].filter(Boolean).join(', ') || null,
      relativePhone: patient.relativePhone,
      addressParts: {
        street: patient.address?.street ?? null,
        neighborhood: patient.address?.neighborhood ?? null,
        ward: wardName,
        province: provinceName,
        provinceCode: provinceCode ?? null,
      },
      ethnicityCode: patient.ethnicity,
      foreignNationality: patient.nationality === VIETNAM_NATIONALITY_CODE ? null : nameOf(nationalities, patient.nationality),
      birthHistory: birthHistory ? { ...birthHistory, deliveryMethodLabel: birthHistory.deliveryMethodName } : null,
    };
    const { printOptions, margins } = this.toMedicalRecordPrintOptions(template, insuranceEnabled);
    const logoDataUri = template.config.header.showLogo ? await this.clinicProfileService.getPrintLogoDataUri(tenantId) : undefined;
    const generatedAt = new Date().toISOString();
    const text = (section: { content: string } | null | undefined): string => section?.content.trim() ?? '';

    const documents = heads.map((head): EncounterMedicalRecordDocument => {
      const clinicHeader = clinicHeaders.get(head.branchId)!;
      const noteResponse = this.toClinicalNoteResponse(data.notes.get(head.id) ?? [], data.plans.get(head.id) ?? null);
      const prescriptionRow = data.prescriptions.get(head.id);
      const signedPrescription = prescriptionRow?.signedAt ? prescriptionRow : undefined;
      const examRow = data.gynecologicalExams.get(head.id);
      const exam = examRow ? readExamContent(examRow) : null;
      const antenatalRow = data.antenatalExams.get(head.id);
      const vitalRow = data.vitals.get(head.id);
      const antenatalText = antenatalRow ? formatAntenatalExamText(readAntenatalContent(antenatalRow), vitalRow ? toAntenatalVitals(vitalRow, null) : null) : '';
      const postpartumText = data.postpartumTexts.get(head.id) ?? '';
      return {
        clinic: { name: clinicHeader.name, address: clinicHeader.address, phone: clinicHeader.phone, taxCode: clinicHeader.taxCode, logoDataUri },
        patient: { ...patientInfo, vaccineCounts: vaccineCounts.get(head.id) ?? [], obgynHistoryText: specialtyCapabilities([head.specialty]).obgynRecords ? obgynHistoryText : '' },
        record: {
          archiveNo: head.archiveNo,
          formCode: head.recordFormCode,
          encounterNo: head.encounterNo,
          checkedInAt: head.checkedInAt.toISOString(),
          doctorName: head.doctorId ? (doctorNames.get(head.doctorId) ?? null) : null,
          departmentName: departmentNames.get(head.departmentId) ?? null,
          branchName: multiBranch ? (branchNames.get(head.branchId) ?? null) : null,
          signedAt: head.completedAt ? head.completedAt.toISOString() : null,
        },
        insurance: this.toMedicalRecordInsurance(head.insuranceSnapshot, insuranceEnabled),
        vitalSigns: this.toMedicalRecordVitals(data.vitals.get(head.id)),
        diagnoses: (data.diagnoses.get(head.id) ?? []).map((d) =>
          data.hides(patient.id, d.icd10Code) ? { icd10Code: '', icd10Name: RESTRICTED_INFO_NOTICE, type: d.type, note: null } : { icd10Code: d.icd10Code, icd10Name: d.icd10.nameVi, type: d.type, note: d.note },
        ),
        notes: {
          reason: text(noteResponse.reasonForVisit) || (head.chiefComplaint ?? '').trim(),
          illness: text(noteResponse.illnessProgress),
          preliminaryDiagnosis: text(noteResponse.preliminaryDiagnosis),
          generalExam: text(noteResponse.generalExam),
          regionalExam: text(noteResponse.regionalExam),
          summary: text(noteResponse.summary),
          prognosis: text(noteResponse.prognosis),
          advice: text(noteResponse.doctorAdvice),
        },
        gynecologicalExam: exam || antenatalText || postpartumText ? { text: [exam ? formatGynecologicalExamText(exam) : '', antenatalText, postpartumText].filter(Boolean).join('\n'), marks: exam?.marks ?? [] } : null,
        treatment: this.toMedicalRecordTreatment(noteResponse),
        paraclinicalResults: (paraclinicalByEncounter[head.id] ?? []).map((r) => ({ ...r, pdfAttachedCount: r.itemId ? (attachedCountByItem.get(r.itemId) ?? 0) : 0 })),
        declinedOrderItems: declinedByEncounter[head.id] ?? [],
        procedures: data.procedures.filter((p) => p.encounterId === head.id).map(({ encounterId: _encounterId, ...p }) => p),
        prescriptionItems: this.toMedicalRecordRxItems(signedPrescription, unitNames),
        prescriptionDocuments: (signedPrescription?.documents ?? []).map((d) => ({ kind: d.kind, nationalCode: d.nationalCode })),
        generatedAt,
        reason,
      };
    });

    const marginsMm = { top: margins.topMm, right: margins.rightMm, bottom: margins.bottomMm, left: margins.leftMm };
    const parts: Buffer[] = [];
    for (let i = 0; i < documents.length; i += MEDICAL_RECORD_VISITS_PER_RENDER) {
      parts.push(await this.pdfRenderer.renderHtmlToPdf(renderMedicalRecordHtml(documents.slice(i, i + MEDICAL_RECORD_VISITS_PER_RENDER), printOptions), { marginsMm }));
    }
    const [firstPart, ...restParts] = parts;
    // Ghép nguyên các trang PDF của đối tác vào cuối bộ hồ sơ (theo thứ tự lượt khám, rồi thứ tự chỉ định).
    return appendPdfDocuments(firstPart!, [...(await Promise.all(restParts.map((part) => PDFDocument.load(part)))), ...loadedPdfs.map((l) => l.document)]);
  }

  /** Ghi audit cho "In bộ hồ sơ" một lượt khám — gọi SAU khi render thành công (cùng khuôn `recordMedicalRecordExportAudit`). Ghi lý do + số bệnh án, KHÔNG ghi nội dung lâm sàng. */
  async recordEncounterMedicalRecordExportAudit(tenantId: string, actorId: string, encounterId: string, patientId: string, reason: string, meta: RequestMeta): Promise<void> {
    await this.unitOfWork.runInTenantScope(tenantId, (tx) =>
      writeAuditLog(tx, tenantId, {
        actorId,
        action: 'encounter.medical_record_exported',
        entityType: 'encounter',
        entityId: encounterId,
        afterJson: { patientId, reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      }),
    );
  }

  /**
   * Ghi audit cho "Xuất bệnh án PDF" (S6-06) — TÁCH khỏi `exportMedicalRecordPdf()` để controller
   * tự quyết định gọi sau khi render THÀNH CÔNG (không ghi audit cho lần render lỗi giữa chừng).
   * Bắt buộc có `reason` — `.claude/docs/security-audit.md`: "Export dữ liệu ghi audit kèm phạm vi
   * bản ghi và lý do export" (khác các export Excel #142 không thu thập lý do vì UI khi đó không
   * có ô nhập nào).
   */
  async recordMedicalRecordExportAudit(tenantId: string, actorId: string, patientId: string, { reason, from, to }: ExportAllMedicalRecordsRequest, encounterCount: number, meta: RequestMeta): Promise<void> {
    await this.unitOfWork.runInTenantScope(tenantId, (tx) =>
      writeAuditLog(tx, tenantId, {
        actorId,
        action: 'patient.medical_record_exported',
        entityType: 'patient',
        entityId: patientId,
        afterJson: { reason, encounterCount, ...(from ? { from } : {}), ...(to ? { to } : {}) },
        ip: meta.ip,
        userAgent: meta.userAgent,
      }),
    );
  }

  /**
   * Thay thế toàn bộ danh sách chẩn đoán của lượt khám — `diagnosis.create` (`personal`, kế thừa
   * quyền sở hữu qua `encounter.doctorId` vì bảng `diagnosis` không có cột `doctorId` riêng, xem
   * `.claude/docs/security-audit.md`). `saveDiagnosesRequestSchema` (Zod) đã chặn phần lớn payload
   * sai (không có/nhiều hơn 1 PRIMARY) — kiểm lại ở đây là lớp phòng thủ thứ hai, không phải kiểm
   * dư thừa (service không tin tưởng input đã qua Zod là bất biến nghiệp vụ đúng tuyệt đối).
   *
   * **`status=COMPLETED` (đã ký, Sprint 5 S5-02/03) không còn sửa được qua đây** — thay thế cơ chế
   * "sửa tại chỗ" cũ (#066, khi `diagnosis` v1 chưa có khái niệm ký): `ClinicalRecordAlreadySignedError`
   * (409), chỉ dẫn dùng `POST .../diagnoses/amend` (đính chính, bắt buộc lý do).
   */
  async saveDiagnoses(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: SaveDiagnosesRequest,
    meta: RequestMeta,
  ): Promise<SaveDiagnosesResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      if (existing.status === 'COMPLETED') {
        throw new ClinicalRecordAlreadySignedError();
      }
      if (existing.status !== 'IN_CONSULTATION') {
        throw new EncounterNotInConsultationError();
      }
      // Danh sách rỗng hợp lệ ở bước nháp (bác sĩ gỡ hết mã) — "Hoàn tất khám" mới bắt buộc đúng 1 PRIMARY.
      const primaryCount = dto.diagnoses.filter((d) => d.type === 'PRIMARY').length;
      if (dto.diagnoses.length > 0 && primaryCount !== 1) {
        throw new DiagnosisPrimaryRequiredError();
      }

      await this.assertNoHiddenDiagnosis(tx, { tenantId, userId: actorId, meta }, existing.patientId, await this.diagnosisRepository.listForEncounter(tx, tenantId, id));
      await this.diagnosisRepository.replaceForEncounter(
        tx,
        tenantId,
        id,
        actorId,
        dto.diagnoses.map((d) => ({ icd10Code: d.icd10Code, type: d.type, note: d.note ?? null })),
      );

      const rows = await this.diagnosisRepository.listForEncounter(tx, tenantId, id);

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'encounter.diagnosis_saved',
        entityType: 'encounter',
        entityId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return { items: await this.toVisibleDiagnosisItems(tx, { tenantId, userId: actorId, meta }, existing.patientId, rows) };
    });
  }

  /**
   * "Đính chính chẩn đoán" (Sprint 5, S5-02/03) — CHỈ gọi được khi `status=COMPLETED` (đã ký, đúng
   * khuôn `amendPrescription()`: coi "chưa ký" là 404, không phải lỗi domain riêng). Đính chính là
   * hành động xác nhận trọn vẹn — bản mới ĐÃ KÝ NGAY, không qua lại bước nháp.
   */
  async amendDiagnoses(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: AmendDiagnosesRequest,
    meta: RequestMeta,
  ): Promise<SaveDiagnosesResponse> {
    // "Học từ lịch sử chọn mã" (#206) — đọc cấu hình TRƯỚC khi mở transaction (`ClinicConfigReaderPort` tự mở transaction riêng), cùng khuôn `completeConsultation()`.
    const learnedPairs = dto.learnedPairs ?? [];
    const learningEnabled =
      learnedPairs.length > 0 &&
      (await this.clinicConfigReader.getIcd10SuggestionEnabled(tenantId)) &&
      (await this.clinicConfigReader.getIcd10SuggestionLearningEnabled(tenantId));
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId) || existing.status !== 'COMPLETED') {
        throw new NotFoundException();
      }

      const beforeRows = await this.diagnosisRepository.listForEncounter(tx, tenantId, id);
      await this.assertNoHiddenDiagnosis(tx, { tenantId, userId: actorId, meta }, existing.patientId, beforeRows);
      const auditCode = await this.restrictedDiagnosis.auditCode(tx, tenantId);
      const auditRow = (d: { icd10Code: string; type: string; note?: string | null }) => {
        const code = auditCode(d.icd10Code);
        return { icd10Code: code, type: d.type, note: code === d.icd10Code ? (d.note ?? null) : null };
      };
      const signature = await this.signaturePort.sign(tenantId, actorId, { entityType: 'diagnosis', entityId: id });
      await this.diagnosisRepository.amendForEncounter(
        tx,
        tenantId,
        id,
        actorId,
        dto.diagnoses.map((d) => ({ icd10Code: d.icd10Code, type: d.type, note: d.note ?? null })),
        signature.signedAt,
        signature.signedBy,
        dto.amendmentReason,
      );
      const rows = await this.diagnosisRepository.listForEncounter(tx, tenantId, id);

      if (learningEnabled) {
        await this.diagnosisSuggestionService.recordLearnedPairs(
          tx,
          tenantId,
          actorId,
          dto.diagnoses.map((d) => d.icd10Code),
          learnedPairs,
        );
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'diagnosis.amended',
        entityType: 'encounter',
        entityId: id,
        beforeJson: beforeRows.map(auditRow),
        afterJson: { amendmentReason: dto.amendmentReason, diagnoses: dto.diagnoses.map(auditRow) },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return { items: await this.toVisibleDiagnosisItems(tx, { tenantId, userId: actorId, meta }, existing.patientId, rows) };
    });
  }

  /**
   * Lưu cả 6 mục ghi chú lâm sàng trong một request (khớp form 1 lần bấm "Lưu" HOẶC autosave định
   * kỳ từ web). Bản nháp — `signedAt` null tới khi "Hoàn tất khám" (ký tự động, xem
   * `completeConsultation()`).
   *
   * **`status=COMPLETED` (đã ký, Sprint 5 S5-02/03) không còn sửa được qua đây** — thay thế cơ chế
   * "sửa tại chỗ" cũ (#066): `ClinicalRecordAlreadySignedError` (409), chỉ dẫn dùng
   * `POST .../clinical-note/amend` (đính chính, bắt buộc lý do).
   */
  async saveClinicalNote(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: SaveClinicalNoteRequest,
    meta: RequestMeta,
  ): Promise<ClinicalNoteResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      if (existing.status === 'COMPLETED') {
        throw new ClinicalRecordAlreadySignedError();
      }
      if (existing.status !== 'IN_CONSULTATION') {
        throw new EncounterNotInConsultationError();
      }

      const sections: { section: ClinicalNoteSection; input: SaveClinicalNoteRequest['reasonForVisit'] }[] = [
        { section: 'REASON_FOR_VISIT', input: dto.reasonForVisit },
        { section: 'ILLNESS_PROGRESS', input: dto.illnessProgress },
        { section: 'PRELIMINARY_DIAGNOSIS', input: dto.preliminaryDiagnosis },
        { section: 'GENERAL_EXAM', input: dto.generalExam },
        { section: 'REGIONAL_EXAM', input: dto.regionalExam },
        { section: 'PLAN', input: dto.plan },
      ];
      // #222 — Kết luận + Lời dặn: tuỳ chọn trong request (client cũ không gửi thì giữ nguyên).
      if (dto.conclusion) sections.push({ section: 'CONCLUSION', input: dto.conclusion });
      if (dto.doctorAdvice) sections.push({ section: 'DOCTOR_ADVICE', input: dto.doctorAdvice });
      // #269 — Tóm tắt bệnh án + Tiên lượng (tuỳ chọn, cùng khuôn Kết luận/Lời dặn).
      if (dto.summary) sections.push({ section: 'SUMMARY', input: dto.summary });
      if (dto.prognosis) sections.push({ section: 'PROGNOSIS', input: dto.prognosis });
      for (const { section, input } of sections) {
        const result = await this.clinicalNoteRepository.upsertSection(tx, tenantId, id, section, input.content, input.version, actorId);
        if (result === 0) {
          throw new ConcurrentModificationError();
        }
      }

      if (dto.treatmentPlan) {
        this.assertFollowUpValid(existing.checkedInAt, dto.treatmentPlan);
        const result = await this.treatmentPlanRepository.upsert(
          tx,
          tenantId,
          id,
          { directions: dto.treatmentPlan.directions, followUpDate: dto.treatmentPlan.followUpDate },
          dto.treatmentPlan.version,
          actorId,
        );
        if (result === 0) {
          throw new ConcurrentModificationError();
        }
      }

      const rows = await this.clinicalNoteRepository.listForEncounter(tx, tenantId, id);
      const planRow = await this.treatmentPlanRepository.findActive(tx, tenantId, id);

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'encounter.clinical_note_saved',
        entityType: 'encounter',
        entityId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return this.toClinicalNoteResponse(rows, planRow);
    });
  }

  /**
   * "Đính chính ghi chú khám" (Sprint 5, S5-02/03) — CHỈ gọi được khi `status=COMPLETED`. Khác
   * `amendDiagnoses()` (danh sách không "slot" cố định), mỗi section là 1-1 nên chỉ đính chính
   * ĐÚNG những section web gửi lên (đã tự tính diff) — section không đổi giữ nguyên bản đã ký.
   */
  async amendClinicalNote(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: AmendClinicalNoteRequest,
    meta: RequestMeta,
  ): Promise<ClinicalNoteResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId) || existing.status !== 'COMPLETED') {
        throw new NotFoundException();
      }

      const beforeRows = await this.clinicalNoteRepository.listForEncounter(tx, tenantId, id);
      const beforePlan = await this.treatmentPlanRepository.findActive(tx, tenantId, id);
      const signature = await this.signaturePort.sign(tenantId, actorId, { entityType: 'clinical_note', entityId: id });
      for (const item of dto.sections) {
        const result = await this.clinicalNoteRepository.amendSection(
          tx,
          tenantId,
          id,
          item.section,
          item.content,
          item.version,
          actorId,
          signature.signedAt,
          signature.signedBy,
          dto.amendmentReason,
        );
        if (result === null) {
          throw new ConcurrentModificationError();
        }
      }
      if (dto.treatmentPlan) {
        this.assertFollowUpValid(existing.checkedInAt, dto.treatmentPlan);
        const unchanged =
          beforePlan !== null &&
          beforePlan.directions.length === dto.treatmentPlan.directions.length &&
          beforePlan.directions.every((d) => dto.treatmentPlan!.directions.includes(d)) &&
          dbDateToDateString(beforePlan.followUpDate) === dto.treatmentPlan.followUpDate;
        // Không đổi gì thì giữ nguyên bản đã ký (không tạo lịch sử vô ích) — đúng khuôn từng mục ghi chú.
        if (!unchanged) {
          const amended = await this.treatmentPlanRepository.amend(
            tx,
            tenantId,
            id,
            { directions: dto.treatmentPlan.directions, followUpDate: dto.treatmentPlan.followUpDate },
            dto.treatmentPlan.version,
            actorId,
            signature.signedAt,
            signature.signedBy,
            dto.amendmentReason,
          );
          if (amended === null) {
            throw new ConcurrentModificationError();
          }
        }
      }
      const rows = await this.clinicalNoteRepository.listForEncounter(tx, tenantId, id);
      const planRow = await this.treatmentPlanRepository.findActive(tx, tenantId, id);

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'clinical_note.amended',
        entityType: 'encounter',
        entityId: id,
        beforeJson: {
          ...Object.fromEntries(beforeRows.map((r) => [r.section, r.content])),
          ...(beforePlan ? { treatmentPlan: { directions: beforePlan.directions, followUpDate: dbDateToDateString(beforePlan.followUpDate) } } : {}),
        } as Prisma.InputJsonValue,
        afterJson: { amendmentReason: dto.amendmentReason, sections: dto.sections, treatmentPlan: dto.treatmentPlan ?? null } as unknown as Prisma.InputJsonValue,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return this.toClinicalNoteResponse(rows, planRow);
    });
  }

  /**
   * "Hoàn tất khám" — `IN_CONSULTATION → COMPLETED`. Chỉ yêu cầu đúng một chẩn đoán chính
   * (.claude/docs/clinical-workflow.md) — KHÔNG phụ thuộc Kê đơn (module `prescription`, Sprint 4)
   * theo xác nhận của chủ dự án. Tái dùng permission `encounter.update` (đã dùng cho "bắt đầu
   * khám") — coi đây là một dạng chuyển trạng thái khác của cùng hành động, không thêm permission
   * mới.
   *
   * **Ký hồ sơ khám (Sprint 5, S5-02/03, ENC-04)** — TRONG CÙNG transaction, ký NGAY mọi `diagnosis`/
   * `clinical_note` đang hiệu lực (1 lần gọi `SignaturePort.sign()`, dùng chung `signedAt/signedBy`
   * cho cả hai — "Ký hồ sơ khám" là một hành động duy nhất, không tách theo bảng). Từ đây trở đi 2
   * bảng đó bất biến (trigger C8) — sửa phải qua đính chính (`amendDiagnoses()`/`amendClinicalNote()`).
   */
  async completeConsultation(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: CompleteConsultationRequest,
    meta: RequestMeta,
  ): Promise<EncounterSummary> {
    // "Học từ lịch sử chọn mã" — đọc cấu hình TRƯỚC khi mở transaction (`ClinicConfigReaderPort` tự mở transaction riêng). Chỉ đọc khi client gửi `learnedPairs`.
    const learnedPairs = dto.learnedPairs ?? [];
    const learningEnabled =
      learnedPairs.length > 0 &&
      (await this.clinicConfigReader.getIcd10SuggestionEnabled(tenantId)) &&
      (await this.clinicConfigReader.getIcd10SuggestionLearningEnabled(tenantId));
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      assertEncounterTransition(existing.status, 'COMPLETED');

      const primaryCount = await this.diagnosisRepository.countPrimary(tx, tenantId, id);
      if (primaryCount !== 1) {
        throw new DiagnosisPrimaryRequiredError();
      }
      // #341 lát 4a — ký chỉ định tiêm là bước riêng: còn phiếu nháp có mũi thì chặn và nhắc (nháp rỗng tự bỏ).
      await this.vaccinationOrders.assertNoPendingDraft(tx, { tenantId, branchId, encounterId: id, actorId });

      await this.postpartumExamService.assertActionRecorded(tx, tenantId, existing);

      // Chữ ký logic cấp TRƯỚC khi chuyển trạng thái để lấy `signedAt` làm mốc năm của "Số lưu trữ" (#269). Số được cấp cùng transaction: `complete()` thất bại (khoá lạc quan) thì rollback cả bộ đếm.
      const signature = await this.signaturePort.sign(tenantId, actorId, { entityType: 'clinical_record', entityId: id });
      const archiveNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'ARCHIVE_NO', signature.signedAt);

      const count = await this.encounterRepository.complete(tx, tenantId, id, dto.version, actorId, archiveNo, recordFormCodeForSpecialty(existing.specialty));
      if (count === 0) {
        throw new ConcurrentModificationError();
      }
      await this.diagnosisRepository.signAllForEncounter(tx, tenantId, id, actorId, signature.signedAt, signature.signedBy);
      await this.clinicalNoteRepository.signAllForEncounter(tx, tenantId, id, actorId, signature.signedAt, signature.signedBy);
      await this.treatmentPlanRepository.signAllForEncounter(tx, tenantId, id, actorId, signature.signedAt, signature.signedBy);
      await this.gynecologicalExamRepository.signForEncounter(tx, tenantId, id, actorId, signature.signedAt, signature.signedBy);
      await this.antenatalExamRepository.signForEncounter(tx, tenantId, id, actorId, signature.signedAt, signature.signedBy);
      await this.postpartumExamService.signForEncounter(tx, tenantId, id, actorId, signature.signedAt, signature.signedBy);

      if (learningEnabled) {
        const finalDiagnoses = await this.diagnosisRepository.listForEncounter(tx, tenantId, id);
        await this.diagnosisSuggestionService.recordLearnedPairs(
          tx,
          tenantId,
          actorId,
          finalDiagnoses.map((d) => d.icd10Code),
          learnedPairs,
        );
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'encounter.completed',
        entityType: 'encounter',
        entityId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const updated = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!updated) {
        throw new NotFoundException();
      }
      return toEncounterSummary(updated);
    });
  }

  /**
   * Kê đơn (Sprint 4, S4-01/02) — thay thế TOÀN BỘ dòng thuốc của đơn NHÁP hiện tại (tạo đơn nháp
   * nếu chưa có). Cùng điều kiện trạng thái với `saveDiagnoses()`/`saveClinicalNote()`
   * (IN_CONSULTATION hoặc COMPLETED — cho sửa sau hoàn tất, đọc docstring 2 hàm đó). Bắt buộc đã có
   * chẩn đoán chính (.claude/docs/clinical-workflow.md: "Tạo được khi encounter IN_CONSULTATION và
   * đã có chẩn đoán chính") — `PrescriptionRequiresDiagnosisError` nếu chưa. Đơn ĐÃ KÝ không sửa
   * được qua đây (`PrescriptionAlreadySignedError` — lớp phòng thủ ở service, DB có trigger C8 chặn
   * cứng hơn; UI bình thường không cho bấm nút này sau khi ký, chỉ hiện "Sửa đơn"/`amendPrescription`).
   */
  async savePrescriptionItems(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: SavePrescriptionItemsRequest,
    meta: RequestMeta,
  ): Promise<PrescriptionResponse> {
    // Kho Thuốc GĐ5 — đọc tồn kho TRƯỚC transaction chính (`ClinicConfigReaderPort`/
    // `StockAvailabilityPort` tự mở transaction riêng, không lồng được — cùng nguyên tắc
    // `DoctorDirectoryPort` ở `startConsultation()`). `dto.items` đã có sẵn `drugId` ngay trong
    // request, không cần đọc DB trước như `signPrescription()`.
    const pharmacyStockTrackingEnabled = await this.clinicConfigReader.getPharmacyStockTrackingEnabled(tenantId);
    // "Kê thuốc tự do" — đọc TRƯỚC transaction chính, cùng lý do `pharmacyStockTrackingEnabled`.
    const allowFreeTextPrescriptionEnabled = await this.clinicConfigReader.getAllowFreeTextPrescriptionEnabled(tenantId);
    this.assertFreeTextAllowed(dto.items, allowFreeTextPrescriptionEnabled);
    // `null` = KHÔNG tính cảnh báo tồn kho (khác `{}` — nghĩa là "đã tra, xác nhận tồn = 0" cho MỌI
    // thuốc, sẽ báo vượt tồn SAI cho mọi dòng khi tenant tắt tính năng này). Lọc bỏ dòng tự do
    // (`drugId=undefined`) — không có khái niệm tồn kho.
    const realDrugIds = [...new Set(dto.items.map((i) => i.drugId).filter((v): v is string => v !== undefined))];
    const onHandByDrugId: Record<string, number> | null = pharmacyStockTrackingEnabled
      ? await this.stockAvailability.getOnHandQuantities(tenantId, branchId, realDrugIds)
      : null;
    // Mã đơn thuốc chuẩn Bộ Y tế (#242): chế độ + bảng ánh xạ đọc TRƯỚC transaction chính (port tự mở transaction riêng).
    const kindCtx = await this.loadKindContext(tenantId, actorId);
    // "Kiểm soát liều" (#334) — đọc TRƯỚC transaction chính, nguồn thuốc là các dòng vừa gửi lên.
    const doseCtx = await this.loadDoseContext(tenantId, { drugIds: realDrugIds });

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      const isPostCompletionEdit = existing.status === 'COMPLETED';
      if (existing.status !== 'IN_CONSULTATION' && !isPostCompletionEdit) {
        throw new EncounterNotInConsultationError();
      }

      const primaryCount = await this.diagnosisRepository.countPrimary(tx, tenantId, id);
      if (primaryCount !== 1) {
        throw new PrescriptionRequiresDiagnosisError();
      }

      let active = await this.prescriptionRepository.findActiveForEncounter(tx, tenantId, id);
      if (active && active.signedAt !== null) {
        throw new PrescriptionAlreadySignedError();
      }
      if (!active) {
        const created = await this.prescriptionRepository.createDraft(tx, tenantId, id, actorId);
        active = { ...created, items: [], documents: [], narcoticCommitment: null };
      }

      const doseConfigs = await this.prescriptionRepository.findDrugDoseConfigs(tx, tenantId, realDrugIds);
      this.assertDrugsPrescribable(doseConfigs);
      await this.prescriptionRepository.replaceItems(tx, tenantId, active.id, actorId, await this.toCreateItems(tx, tenantId, dto.items, doseConfigs));
      // "Lời dặn của bác sĩ" riêng của đơn (#241) — không gửi = giữ nguyên, '' = xoá.
      // Chỉ ghi khi nội dung ĐỔI THẬT — lưu nháp lặp lại không làm nhảy `version` của đơn (ký/bỏ qua cảnh báo đang dùng version đã đọc).
      if (dto.doctorAdvice !== undefined) {
        const nextAdvice = dto.doctorAdvice.trim() || null;
        if (nextAdvice !== (active.doctorAdvice ?? null)) {
          await this.prescriptionRepository.setDoctorAdvice(tx, tenantId, active.id, nextAdvice, actorId);
        }
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'prescription.items_saved',
        entityType: 'encounter',
        entityId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const allergenRows = await this.patientAllergenRepository.listForPatient(tx, tenantId, existing.patientId);
      const updated = await this.prescriptionRepository.findById(tx, tenantId, active.id);
      if (!updated) {
        throw new NotFoundException();
      }
      return this.toPrescriptionResponseWithDose(tx, tenantId, existing.patientId, updated, allergenRows.map((a) => a.allergenName), onHandByDrugId, kindCtx, doseCtx);
    });
  }

  /**
   * "Bỏ qua cảnh báo này cho đơn hiện tại" (#228, chủ dự án chốt: CHỈ cảnh báo trùng hoạt chất, lưu cùng đơn có dấu vết, lý do không
   * bắt buộc). Chỉ đơn NHÁP; `acknowledged=false` bật lại cảnh báo. Ghi nhật ký hoạt động; trả đơn sau khi cập nhật.
   */
  async acknowledgePrescriptionWarning(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: AcknowledgePrescriptionWarningRequest,
    meta: RequestMeta,
  ): Promise<PrescriptionResponse> {
    const onHandByDrugId = await this.loadDraftOnHand(tenantId, branchId, id);
    // Mã đơn thuốc chuẩn Bộ Y tế (#242): chế độ + bảng ánh xạ đọc TRƯỚC transaction chính (port tự mở transaction riêng).
    const kindCtx = await this.loadKindContext(tenantId, actorId);
    // Chế độ "Chặn" thì cảnh báo thuốc không chia được KHÔNG bỏ qua được (#241).
    const prescriptionSplitBlockEnabled = await this.clinicConfigReader.getPrescriptionSplitBlockEnabled(tenantId);
    // `DoctorDirectoryPort` tự mở transaction riêng — tra tên người bỏ qua TRƯỚC transaction chính (lưu snapshot vào dấu vết).
    const actorName = (await this.doctorDirectory.getUserFullNames(tenantId, [actorId])).get(actorId) ?? '—';
    // "Kiểm soát liều" (#334) — cảnh báo liều cũng bỏ qua được (trừ loại chặn ký khi phòng khám bật chế độ chặn).
    const doseCtx = await this.loadDoseContext(tenantId, { encounterId: id });

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      if (existing.status !== 'IN_CONSULTATION' && existing.status !== 'COMPLETED') {
        throw new EncounterNotInConsultationError();
      }
      const active = await this.prescriptionRepository.findActiveForEncounter(tx, tenantId, id);
      if (!active) {
        throw new NotFoundException();
      }
      if (active.signedAt !== null) {
        throw new PrescriptionAlreadySignedError();
      }

      const allergenNames = (await this.patientAllergenRepository.listForPatient(tx, tenantId, existing.patientId)).map((a) => a.allergenName);
      if (dto.acknowledged) {
        const target = this.computeWarnings(active.items, allergenNames).find((w) => w.key === dto.key);
        const doseTarget = dto.key.startsWith('dose:') ? (await this.buildDoseCheck(tx, tenantId, existing.patientId, active.items, [], doseCtx))?.findings.find((f) => f.key === dto.key) : undefined;
        const interactionTarget = dto.key.startsWith('interaction:') ? (await this.buildInteractionCheck(tx, tenantId, existing.patientId, existing.id, active.items, [], doseCtx.interaction)).warnings.find((w) => w.key === dto.key) : undefined;
        const pregnancyTarget = dto.key.startsWith('pregnancy:') ? (await this.buildPregnancyCheck(tx, tenantId, actorId, existing, active.items, [], doseCtx.pregnancy)).warnings.find((w) => w.key === dto.key) : undefined;
        const acknowledgeable =
          interactionTarget !== undefined ||
          pregnancyTarget !== undefined ||
          target?.kind === 'duplicate_active_ingredient' ||
          (target?.kind === 'not_splittable' && !prescriptionSplitBlockEnabled) ||
          (doseTarget !== undefined && (doseTarget.severity === 'warning' || !doseCtx.blockEnabled));
        if ((!target && !doseTarget && !interactionTarget && !pregnancyTarget) || !acknowledgeable) {
          throw new PrescriptionWarningNotAcknowledgeableError();
        }
        // Tương tác thuốc (#338, mockup đã duyệt): lý do KHÔNG bắt buộc, trừ khi phòng khám bật "Chặn ký" và cặp là Chống chỉ định — lúc đó phải có lý do mới mở được chữ ký.
        if (interactionTarget?.severity === 'CONTRAINDICATED' && doseCtx.interaction.enabled && doseCtx.interaction.blockEnabled && !dto.reason?.trim()) {
          throw new PrescriptionInteractionReasonRequiredError();
        }
        if (pregnancyTarget?.severity === 'CONTRAINDICATED' && doseCtx.pregnancy.blockEnabled && !dto.reason?.trim()) {
          throw new PrescriptionPregnancyReasonRequiredError();
        }
      }

      const next = parseAcknowledgedWarnings(active.acknowledgedWarnings).filter((a) => a.key !== dto.key);
      if (dto.acknowledged) {
        next.push({ key: dto.key, reason: dto.reason?.trim() ? dto.reason.trim() : null, by: actorId, byName: actorName, at: new Date().toISOString() });
      }
      const count = await this.prescriptionRepository.setAcknowledgedWarnings(tx, tenantId, active.id, dto.version, next, actorId);
      if (count === 0) {
        throw new ConcurrentModificationError();
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: dto.acknowledged ? 'prescription.warning_acknowledged' : 'prescription.warning_restored',
        entityType: 'encounter',
        entityId: id,
        afterJson: { key: dto.key, reason: dto.acknowledged ? (dto.reason?.trim() || null) : null },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const updated = await this.prescriptionRepository.findById(tx, tenantId, active.id);
      if (!updated) {
        throw new NotFoundException();
      }
      return this.toPrescriptionResponseWithDose(tx, tenantId, existing.patientId, updated, allergenNames, onHandByDrugId, kindCtx, doseCtx);
    });
  }

  /** Ghi người bệnh đang mang thai, cho con bú hay không ở lượt khám (#364), khi đơn còn nháp. Trả đơn đã kiểm lại theo câu trả lời mới. */
  async savePregnancyStatus(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, dto: SavePregnancyStatusRequest, meta: RequestMeta): Promise<PrescriptionResponse> {
    const onHandByDrugId = await this.loadDraftOnHand(tenantId, branchId, id);
    const kindCtx = await this.loadKindContext(tenantId, actorId);
    const doseCtx = await this.loadDoseContext(tenantId, { encounterId: id });

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) throw new NotFoundException();
      if (existing.status !== 'IN_CONSULTATION' && existing.status !== 'COMPLETED') throw new EncounterNotInConsultationError();
      const active = await this.prescriptionRepository.findActiveForEncounter(tx, tenantId, id);
      if (!active) throw new NotFoundException();
      if (active.signedAt !== null) throw new PrescriptionAlreadySignedError();

      const saved = await this.pregnancyCheckService.saveStatus(tx, tenantId, actorId, existing, dto);
      await writeAuditLog(tx, tenantId, { actorId, action: 'encounter.pregnancy_status_answered', entityType: 'encounter', entityId: id, afterJson: saved, ip: meta.ip, userAgent: meta.userAgent });
      const allergenNames = (await this.patientAllergenRepository.listForPatient(tx, tenantId, existing.patientId)).map((a) => a.allergenName);
      return this.toPrescriptionResponseWithDose(tx, tenantId, existing.patientId, active, allergenNames, onHandByDrugId, kindCtx, doseCtx);
    });
  }

  /**
   * Bổ sung thông tin còn thiếu để ký đơn theo Thông tư 26/2025, trong MỘT transaction: nơi cư trú vào hồ sơ bệnh nhân, cân nặng vào sinh hiệu của lượt khám, người đưa trẻ/bệnh ổn định/
   * cấp tính-dài ngày vào đơn nháp. Đơn đã ký thì chỉ nhận nơi cư trú và cân nặng (chuẩn bị đính chính). Guard chỉ kiểm `prescription.create` nên quyền sửa hồ sơ và ghi sinh hiệu kiểm thêm ở đây.
   */
  async savePrescriptionRequiredInfo(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: SavePrescriptionRequiredInfoRequest,
    meta: RequestMeta,
  ): Promise<PrescriptionResponse> {
    if (dto.narcoticStartDate) {
      const today = getVietnamDateString(new Date());
      if (dto.narcoticStartDate < today || dto.narcoticStartDate > addDaysToDateString(today, NARCOTIC_START_MAX_DAYS_AHEAD)!) {
        throw new BadRequestException(`Ngày bắt đầu đơn “N” phải từ hôm nay đến ${NARCOTIC_START_MAX_DAYS_AHEAD} ngày sau.`);
      }
    }
    const onHandByDrugId = await this.loadDraftOnHand(tenantId, branchId, id);
    const kindCtx = await this.loadKindContext(tenantId, actorId);
    const doseCtx = await this.loadDoseContext(tenantId, { encounterId: id });

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      if (existing.status !== 'IN_CONSULTATION' && existing.status !== 'COMPLETED') {
        throw new EncounterNotInConsultationError();
      }
      const active = await this.prescriptionRepository.findActiveForEncounter(tx, tenantId, id);
      if (!active) {
        throw new NotFoundException();
      }

      if (dto.address !== undefined && dto.patientVersion !== undefined) {
        await this.assertUserPermission(tx, tenantId, actorId, 'patient', 'update');
        const patient = await this.patientRepository.findById(tx, tenantId, existing.patientId);
        if (!patient) {
          throw new NotFoundException();
        }
        const count = await this.patientRepository.updateIfVersionMatches(tx, tenantId, patient.id, dto.patientVersion, actorId, {
          addressJson: { ...((patient.addressJson as PatientAddress | null) ?? {}), ...dto.address },
        });
        if (count === 0) {
          throw new ConcurrentModificationError();
        }
        await writeAuditLog(tx, tenantId, { actorId, action: 'patient.updated', entityType: 'patient', entityId: patient.id, ip: meta.ip, userAgent: meta.userAgent });
      }

      if (dto.weightGram !== undefined) {
        await this.assertUserPermission(tx, tenantId, actorId, 'vital_sign', 'create');
        // Màn khám đọc dòng sinh hiệu MỚI NHẤT: chép các chỉ số đã đo để dòng mới không che mất mạch, huyết áp...
        const last = await this.encounterRepository.findLatestVitalSign(tx, tenantId, id);
        const created = await this.vitalSignRepository.create(tx, tenantId, actorId, {
          encounterId: id,
          pulse: last?.pulse ?? null,
          temperatureDeciC: last?.temperatureDeciC ?? null,
          bpSystolic: last?.bpSystolic ?? null,
          bpDiastolic: last?.bpDiastolic ?? null,
          respiratoryRate: last?.respiratoryRate ?? null,
          spo2: last?.spo2 ?? null,
          weightGram: dto.weightGram,
          heightMm: last?.heightMm ?? null,
          headCircumferenceMm: last?.headCircumferenceMm ?? null,
          urineProtein: last?.urineProtein ?? null,
          fundalHeightMm: last?.fundalHeightMm ?? null,
          abdominalGirthMm: last?.abdominalGirthMm ?? null,
          measuredAt: new Date(),
        });
        await writeAuditLog(tx, tenantId, { actorId, action: 'vital_sign.created', entityType: 'vital_sign', entityId: created.id, ip: meta.ip, userAgent: meta.userAgent });
      }

      const legalPatch = toLegalFieldsPatch(dto);
      if (Object.keys(legalPatch).length > 0) {
        if (active.signedAt !== null) {
          throw new PrescriptionAlreadySignedError();
        }
        const count = await this.prescriptionRepository.setLegalFields(tx, tenantId, active.id, legalPatch, actorId);
        if (count === 0) {
          throw new ConcurrentModificationError();
        }
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'prescription.required_info_saved',
          entityType: 'encounter',
          entityId: id,
          // Chỉ ghi TÊN trường: tên người đưa trẻ là dữ liệu cá nhân.
          afterJson: { fields: Object.keys(legalPatch) },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }

      const allergenNames = (await this.patientAllergenRepository.listForPatient(tx, tenantId, existing.patientId)).map((a) => a.allergenName);
      const updated = await this.prescriptionRepository.findById(tx, tenantId, active.id);
      if (!updated) {
        throw new NotFoundException();
      }
      return this.toPrescriptionResponseWithDose(tx, tenantId, existing.patientId, updated, allergenNames, onHandByDrugId, kindCtx, doseCtx);
    });
  }

  /** Quyền phụ của một thao tác gộp (guard chỉ kiểm được quyền chính) — cùng mã lỗi với `PermissionGuard`. */
  private async assertUserPermission(tx: Prisma.TransactionClient, tenantId: string, userId: string, module: string, action: string): Promise<void> {
    if (maxDataScope(await findScopesForUserPermission(tx, tenantId, userId, module, action)) === 'none') {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Bạn không có quyền thực hiện thao tác này.' });
    }
  }

  /**
   * Ký đơn NHÁP hiện tại — chữ ký logic qua `SignaturePort` (adapter no-op, xem .claude/docs/
   * security-audit.md). Bắt buộc ≥1 dòng thuốc (`PrescriptionEmptyError`). KHÔNG "chặn ký cứng" cho
   * PRE-02/03 — đã hỏi và chốt với chủ dự án (2026-08-25): không có nguồn dữ liệu chống chỉ định/
   * liều theo tuổi (PRE-06 hoãn P2, `docs/DECISIONS.md` #072) nên 2 cảnh báo đó CHỈ MỀM, không chặn
   * ký; có cảnh báo mà bác sĩ vẫn ký thì ghi audit action riêng liệt kê cảnh báo đã bỏ qua. Kho
   * Thuốc GĐ5: "kê vượt tồn" (`stock_insufficient`) MẶC ĐỊNH cũng chỉ cảnh báo mềm như trên, NHƯNG
   * chặn CỨNG (`PrescriptionStockInsufficientError`, 422) khi tenant bật
   * `prescriptionStockBlockEnabled` — đã chốt qua AskUserQuestion, khác PRE-02/03 vì "đủ tồn để
   * phát thuốc" là điều kiện vận hành có thể kiểm chứng khách quan, không phải phán đoán lâm sàng.
   */
  async signPrescription(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: SignPrescriptionRequest,
    meta: RequestMeta,
  ): Promise<PrescriptionResponse> {
    // Kho Thuốc GĐ5 — đọc cấu hình + tồn kho TRƯỚC transaction chính (`ClinicConfigReaderPort`/
    // `StockAvailabilityPort` tự mở transaction riêng, không lồng được — cùng nguyên tắc
    // `DoctorDirectoryPort` ở `startConsultation()`). Đọc trước NGUYÊN VẸN đơn nháp hiện tại chỉ để
    // biết danh sách `drugId` cần tra tồn (khác `savePrescriptionItems`/`amendPrescription`, dto ở
    // đây chỉ có `version`, không có `items`) — bản CHÍNH THỨC đọc lại trong transaction bên dưới
    // trước khi ký, không có TOCTOU thật (tồn kho lệch nhẹ giữa 2 lần đọc chỉ ảnh hưởng độ chính
    // xác của cảnh báo/chặn, không ảnh hưởng tính đúng đắn của việc ký đơn).
    const pharmacyStockTrackingEnabled = await this.clinicConfigReader.getPharmacyStockTrackingEnabled(tenantId);
    // `null` = KHÔNG tính cảnh báo/chặn tồn kho (khác `{}` — nghĩa là "đã tra, xác nhận tồn = 0" cho
    // MỌI thuốc, sẽ chặn/báo SAI cho mọi dòng khi tenant tắt tính năng này).
    let onHandByDrugId: Record<string, number> | null = null;
    if (pharmacyStockTrackingEnabled) {
      const draftPreview = await this.unitOfWork.runInTenantScope(tenantId, (previewTx) =>
        this.prescriptionRepository.findActiveForEncounter(previewTx, tenantId, id),
      );
      if (draftPreview) {
        // Dòng "kê thuốc tự do" (`drugId=null`) không có khái niệm tồn kho — lọc bỏ trước khi tra.
        const realDrugIds = draftPreview.items.map((i) => i.drugId).filter((v): v is string => v !== null);
        onHandByDrugId = await this.stockAvailability.getOnHandQuantities(tenantId, branchId, [...new Set(realDrugIds)]);
      }
    }
    const prescriptionStockBlockEnabled = pharmacyStockTrackingEnabled && (await this.clinicConfigReader.getPrescriptionStockBlockEnabled(tenantId));
    // Mã đơn thuốc chuẩn Bộ Y tế (#242): chế độ + bảng ánh xạ đọc TRƯỚC transaction chính (port tự mở transaction riêng).
    const kindCtx = await this.loadKindContext(tenantId, actorId);
    // Tra mã cơ sở KCB TRƯỚC khi mở transaction ký (tra qua port chi nhánh mở transaction riêng — gọi từ bên trong sẽ cạn bể kết nối khi nhiều người ký cùng lúc).
    const facilityCode = kindCtx.standardMode ? await this.businessCodeService.resolveFacilityCodeForBranch(tenantId, branchId) : null;
    // Khuôn mã TUỲ CHỈNH có token [Mã cơ sở KCB] cũng cần mã cơ sở khi sinh `prescription_no` (#248) — tra TRƯỚC transaction ký, cùng lý do như trên.
    const templateFacilityCode = kindCtx.standardMode ? facilityCode : await this.businessCodeService.resolveFacilityCodeIfPrescriptionTemplateNeedsIt(tenantId, branchId);
    const prescriptionSplitBlockEnabled = await this.clinicConfigReader.getPrescriptionSplitBlockEnabled(tenantId);
    // "Kiểm soát liều" (#334) — đọc TRƯỚC transaction ký (hai port tự mở transaction riêng).
    const doseCtx = await this.loadDoseContext(tenantId, { encounterId: id });
    // Liên thông đơn thuốc quốc gia (#242 GĐ3): công tắc tổng đọc TRƯỚC transaction (service tự mở transaction riêng) — bật thì xếp mỗi đơn pháp lý vào hàng chờ gửi ngay trong giao dịch ký.
    const interopEnabled = (await this.interopService.getRawSettings(tenantId)).enabled;

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      const isPostCompletionEdit = existing.status === 'COMPLETED';
      if (existing.status !== 'IN_CONSULTATION' && !isPostCompletionEdit) {
        throw new EncounterNotInConsultationError();
      }

      const active = await this.prescriptionRepository.findActiveForEncounter(tx, tenantId, id);
      if (!active || active.signedAt !== null) {
        throw new NotFoundException();
      }
      if (active.items.length === 0) {
        throw new PrescriptionEmptyError();
      }
      // Đơn nháp được lưu ngay khi thêm thuốc (chưa có liều) — ký thì mọi dòng phải có liều (#241).
      const missingDose = active.items.filter((i) => !isPrescriptionDoseComplete(i));
      if (missingDose.length > 0) {
        throw new PrescriptionItemMissingDoseError(missingDose.map((i) => ({ drugId: i.drugId, drugName: i.drugName })));
      }
      this.assertCompliant(await this.buildCompliance(tx, tenantId, active, kindCtx, existing.patientId));
      this.assertNoNonSplittableFractionalDose(active.items, prescriptionSplitBlockEnabled);
      // Chặn ký khi liều vi phạm quy tắc (#334) — chỉ khi phòng khám bật chế độ chặn; ngược lại chỉ ghi vào nhật ký ký đơn.
      const doseCheck = await this.buildDoseCheck(tx, tenantId, existing.patientId, active.items, parseAcknowledgedWarnings(active.acknowledgedWarnings), doseCtx);
      this.assertNoBlockingDoseViolation(doseCheck, active.items);
      // Tương tác thuốc (#338): đọc quy tắc đang bật trong transaction này; chặn ký chỉ khi công tắc bật và còn cặp Chống chỉ định chưa bỏ qua.
      const interaction = await this.buildInteractionCheck(tx, tenantId, existing.patientId, existing.id, active.items, parseAcknowledgedWarnings(active.acknowledgedWarnings), doseCtx.interaction);
      this.assertNoBlockingInteraction(interaction.warnings, doseCtx.interaction);
      const pregnancy = await this.buildPregnancyCheck(tx, tenantId, actorId, existing, active.items, parseAcknowledgedWarnings(active.acknowledgedWarnings), doseCtx.pregnancy);
      this.pregnancyCheckService.assertNotBlocked(pregnancy);

      if (prescriptionStockBlockEnabled && onHandByDrugId !== null) {
        const shortages = findInsufficientStock(
          active.items
            .filter((i): i is PrescriptionWithItems['items'][number] & { drugId: string } => i.drugId !== null)
            .map((i) => ({ drugId: i.drugId, drugName: i.drugName, quantity: i.quantity })),
          onHandByDrugId,
        );
        if (shortages.length > 0) {
          throw new PrescriptionStockInsufficientError(shortages);
        }
      }

      const allergenRows = await this.patientAllergenRepository.listForPatient(tx, tenantId, existing.patientId);
      const allergenNames = allergenRows.map((a) => a.allergenName);
      const warnings = [...this.computeWarnings(active.items, allergenNames, onHandByDrugId), ...interaction.warnings, ...pregnancy.warnings];
      // Cảnh báo liều còn hiệu lực lúc ký (kể cả đã bỏ qua) vào nhật ký, cùng khuôn cảnh báo trùng hoạt chất.
      const doseAudit = (doseCheck?.findings ?? []).map((f) => ({ kind: 'dose', key: f.key, message: f.message, acknowledged: f.acknowledged !== null }));

      const signature = await this.signaturePort.sign(tenantId, actorId, { entityType: 'prescription', entityId: active.id });
      const prescriptionNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'PRESCRIPTION', signature.signedAt, { facilityCode: templateFacilityCode ?? undefined });
      // Chế độ "Chuẩn Bộ Y tế": tách theo loại đơn C/N/H/Y, mỗi loại một đơn pháp lý có mã chuẩn riêng (#242).
      if (kindCtx.standardMode && facilityCode !== null) {
        const documents = await this.issuePrescriptionDocuments(tx, tenantId, actorId, active.id, active.items, kindCtx.mapping, { type: 'NATIONAL', facilityCode, reuse: null });
        if (interopEnabled) {
          // Đơn ký lúc công tắc liên thông đang TẮT không tự xếp hàng khi bật lại (đã chốt, #242 bổ sung 5).
          for (const doc of documents) {
            await this.submissionRepository.enqueue(tx, tenantId, actorId, {
              branchId: existing.branchId,
              encounterId: id,
              documentId: doc.id,
              nationalCode: doc.nationalCode,
              kind: doc.kind,
              doctorUserId: actorId,
              signedAt: signature.signedAt,
            });
          }
        }
      } else {
        // Chưa bật mã chuẩn: Thông tư 26/2025 vẫn bắt buộc đơn “N”, “H” là tờ riêng. Không xếp hàng gửi cổng.
        await this.issuePrescriptionDocuments(tx, tenantId, actorId, active.id, active.items, kindCtx.mapping, { type: 'INTERNAL', prescriptionNo });
      }
      await this.prescriptionRepository.snapshotPrintNames(tx, tenantId, actorId, active.items);
      const count = await this.prescriptionRepository.sign(tx, tenantId, active.id, dto.version, actorId, signature.signedAt, signature.signedBy, prescriptionNo, this.narcoticStartAt(active, kindCtx.mapping, signature.signedAt));
      if (count === 0) {
        throw new ConcurrentModificationError();
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: warnings.length > 0 || doseAudit.length > 0 ? 'prescription.signed_with_warnings' : 'prescription.signed',
        entityType: 'encounter',
        entityId: id,
        afterJson: warnings.length > 0 || doseAudit.length > 0 ? ([...warnings, ...doseAudit] as unknown as Prisma.InputJsonValue) : undefined,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const updated = await this.prescriptionRepository.findById(tx, tenantId, active.id);
      if (!updated) {
        throw new NotFoundException();
      }
      return this.toPrescriptionResponse(tx, tenantId, updated, allergenNames, onHandByDrugId, kindCtx);
    });
  }

  /**
   * In đơn (PRE-04) — chỉ đơn ĐÃ KÝ mới in được (bố cục in nằm ở tầng web, đây chỉ ghi nhận
   * `printedAt`). Idempotent — in lại không lỗi, không đổi thời điểm in đầu tiên
   * (`markPrintedIfNotYet`).
   */
  async markPrescriptionPrinted(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, meta: RequestMeta): Promise<PrescriptionResponse> {
    // Mã đơn thuốc chuẩn Bộ Y tế (#242): chế độ + bảng ánh xạ đọc TRƯỚC transaction chính (port tự mở transaction riêng).
    const kindCtx = await this.loadKindContext(tenantId, actorId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }

      const active = await this.prescriptionRepository.findActiveForEncounter(tx, tenantId, id);
      if (!active || active.signedAt === null) {
        throw new NotFoundException();
      }

      await this.prescriptionRepository.markPrintedIfNotYet(tx, tenantId, active.id, actorId);

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'prescription.printed',
        entityType: 'encounter',
        entityId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const allergenRows = await this.patientAllergenRepository.listForPatient(tx, tenantId, existing.patientId);
      const updated = await this.prescriptionRepository.findById(tx, tenantId, active.id);
      if (!updated) {
        throw new NotFoundException();
      }
      return this.toPrescriptionResponse(tx, tenantId, updated, allergenRows.map((a) => a.allergenName), null, kindCtx);
    });
  }

  /**
   * Đính chính đơn ĐÃ KÝ (.claude/docs/clinical-workflow.md mục "Amendment hồ sơ") — tạo đơn MỚI
   * ĐÃ KÝ NGAY (đính chính là một hành động xác nhận trọn vẹn, không qua lại bước nháp),
   * `supersedesId` trỏ về đơn cũ, đơn cũ soft-delete (`deletedReason='amended'`). `items` là danh
   * sách ĐẦY ĐỦ của bản đính chính (không diff so với bản cũ, cùng khuôn `saveDiagnoses()`).
   */
  async amendPrescription(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: AmendPrescriptionRequest,
    meta: RequestMeta,
  ): Promise<PrescriptionResponse> {
    // Kho Thuốc GĐ5 — cùng lý do đọc TRƯỚC transaction chính ở `savePrescriptionItems()`. `null` =
    // KHÔNG tính cảnh báo tồn kho (khác `{}` — xem comment ở `savePrescriptionItems`).
    const pharmacyStockTrackingEnabled = await this.clinicConfigReader.getPharmacyStockTrackingEnabled(tenantId);
    // "Kê thuốc tự do" — cùng lý do đọc TRƯỚC transaction chính ở `savePrescriptionItems()`.
    const allowFreeTextPrescriptionEnabled = await this.clinicConfigReader.getAllowFreeTextPrescriptionEnabled(tenantId);
    this.assertFreeTextAllowed(dto.items, allowFreeTextPrescriptionEnabled);
    const realDrugIds = [...new Set(dto.items.map((i) => i.drugId).filter((v): v is string => v !== undefined))];
    const onHandByDrugId: Record<string, number> | null = pharmacyStockTrackingEnabled
      ? await this.stockAvailability.getOnHandQuantities(tenantId, branchId, realDrugIds)
      : null;
    const prescriptionSplitBlockEnabled = await this.clinicConfigReader.getPrescriptionSplitBlockEnabled(tenantId);
    // "Kiểm soát liều" (#334) — đọc TRƯỚC transaction chính, nguồn thuốc là các dòng bản đính chính.
    const doseCtx = await this.loadDoseContext(tenantId, { drugIds: realDrugIds });
    // Mã đơn thuốc chuẩn Bộ Y tế (#242): chế độ + bảng ánh xạ đọc TRƯỚC transaction chính (port tự mở transaction riêng).
    const kindCtx = await this.loadKindContext(tenantId, actorId);
    // Mã cơ sở KCB tra TRƯỚC transaction (chỉ khi chế độ chuẩn đang bật); khi chế độ tắt mà đơn gốc đã có mã chuẩn thì lấy 5 số đầu của mã đã cấp (cùng cơ sở).
    const facilityCode = kindCtx.standardMode ? await this.businessCodeService.resolveFacilityCodeForBranch(tenantId, branchId) : null;
    // Liên thông đơn thuốc quốc gia (#242 GĐ3) — xem `signPrescription`.
    const interopEnabled = (await this.interopService.getRawSettings(tenantId)).enabled;

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      const isPostCompletionEdit = existing.status === 'COMPLETED';
      if (existing.status !== 'IN_CONSULTATION' && !isPostCompletionEdit) {
        throw new EncounterNotInConsultationError();
      }

      const active = await this.prescriptionRepository.findActiveForEncounter(tx, tenantId, id);
      if (!active || active.signedAt === null) {
        throw new NotFoundException();
      }
      if (dto.items.length === 0) {
        throw new PrescriptionEmptyError();
      }

      const supersedeCount = await this.prescriptionRepository.supersede(tx, tenantId, active.id, dto.version, actorId);
      if (supersedeCount === 0) {
        throw new ConcurrentModificationError();
      }

      const signature = await this.signaturePort.sign(tenantId, actorId, { entityType: 'prescription', entityId: active.id });
      const created = await this.prescriptionRepository.createAmendment(tx, tenantId, id, actorId, {
        supersedesId: active.id,
        amendmentReason: dto.amendmentReason,
        signedAt: signature.signedAt,
        signedBy: signature.signedBy,
        // Giữ nguyên mã đơn gốc (#169, chốt qua AskUserQuestion) — không gọi businessCodeService.generate() ở đây.
        prescriptionNo: active.prescriptionNo,
        // Lời dặn riêng của đơn (#241): không gửi = chép từ bản bị đính chính, '' = xoá.
        doctorAdvice: dto.doctorAdvice === undefined ? active.doctorAdvice : dto.doctorAdvice.trim() || null,
        ...pickLegalFields(active),
        ...toLegalFieldsPatch(dto),
        // Các đợt giữ theo đơn gốc; đơn gốc chưa có thuốc “N” thì bắt đầu từ hôm nay (không dùng tới nếu bản mới cũng không có thuốc “N”).
        narcoticStartDate: active.narcoticStartDate ?? new Date(getVietnamDateString(signature.signedAt)),
      });
      await this.narcoticCommitmentRepository.copyToAmendment(tx, tenantId, active.id, created.id, actorId);
      const amendDoseConfigs = await this.prescriptionRepository.findDrugDoseConfigs(tx, tenantId, [...new Set(dto.items.map((i) => i.drugId).filter((v): v is string => v !== undefined))]);
      this.assertDrugsPrescribable(amendDoseConfigs);
      await this.prescriptionRepository.createItems(tx, tenantId, created.id, actorId, await this.toCreateItems(tx, tenantId, dto.items, amendDoseConfigs));
      const fresh = await this.prescriptionRepository.findById(tx, tenantId, created.id);
      if (!fresh) {
        throw new NotFoundException();
      }
      await this.prescriptionRepository.snapshotPrintNames(tx, tenantId, actorId, fresh.items);
      // Đơn gốc đã có mã chuẩn (ký lúc chế độ chuẩn bật): đơn pháp lý cùng loại GIỮ mã cũ, loại mới nhận mã mới, loại bị bỏ hết thì mã đó không dùng lại (#242).
      // Tờ đã gửi lên cổng mà nội dung đổi thì nhận mã MỚI vì cổng không cho sửa đơn đã gửi (#372).
      // Đơn gốc ký TRƯỚC ngày bật chế độ chuẩn (không có mã chuẩn) thì đính chính cũng không cấp mã chuẩn (không hồi tố).
      if (active.documents.some((d) => d.isNational)) {
        await this.prescriptionRepository.supersedeDocuments(tx, tenantId, active.id, actorId);
        const submissionStates = await this.submissionRepository.lockStatesForAmend(tx, tenantId, id);
        if (active.documents.some((d) => submissionStates.get(d.nationalCode)?.sending)) throw new InteropSubmissionNotSendableError('BUSY');
        const adviceChanged = created.doctorAdvice !== active.doctorAdvice;
        const reuse = new Map<string, string>(
          active.documents
            .filter((d) => {
              if (!submissionStates.get(d.nationalCode)?.onGateway) return true;
              const before = active.items.filter((i) => i.documentId === d.id);
              const after = fresh.items.filter((i) => this.kindByMapping(i, kindCtx.mapping) === d.kind);
              return !adviceChanged && prescribedContentKey(before) === prescribedContentKey(after);
            })
            .map((d) => [d.kind, d.nationalCode]),
        );
        const reissued = await this.issuePrescriptionDocuments(tx, tenantId, actorId, created.id, fresh.items, kindCtx.mapping, { type: 'NATIONAL', facilityCode: facilityCode ?? active.documents[0]!.nationalCode.slice(0, 5), reuse });
        // Hàng chờ gửi: mã giữ nguyên thì trỏ sang đơn mới; mã đã gửi bị thay thì thành "Đã thay bằng đơn mới"; mã mới thì xếp hàng (nếu đang bật liên thông).
        await this.submissionRepository.syncAfterAmend(tx, tenantId, actorId, {
          branchId: existing.branchId,
          encounterId: id,
          previousCodes: active.documents.map((d) => d.nationalCode),
          newDocuments: reissued,
          doctorUserId: actorId,
          signedAt: signature.signedAt,
          enqueueNew: interopEnabled,
        });
      } else if (active.prescriptionNo !== null) {
        await this.prescriptionRepository.supersedeDocuments(tx, tenantId, active.id, actorId);
        await this.issuePrescriptionDocuments(tx, tenantId, actorId, created.id, fresh.items, kindCtx.mapping, { type: 'INTERNAL', prescriptionNo: active.prescriptionNo });
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'prescription.amended',
        entityType: 'encounter',
        entityId: id,
        beforeJson: active.items.map((i) => ({ drugId: i.drugId, doseSummary: formatPrescriptionDose(i), quantity: i.quantity })) as unknown as Prisma.InputJsonValue,
        afterJson: { amendmentReason: dto.amendmentReason, items: dto.items } as unknown as Prisma.InputJsonValue,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const allergenRows = await this.patientAllergenRepository.listForPatient(tx, tenantId, existing.patientId);
      const updated = await this.prescriptionRepository.findById(tx, tenantId, created.id);
      if (!updated) {
        throw new NotFoundException();
      }
      // Kiểm theo Thông tư 26/2025 trên bản mới (cần loại đơn, số ngày đã chốt) — ném lỗi thì cả đính chính bị huỷ.
      this.assertCompliant(await this.buildCompliance(tx, tenantId, updated, kindCtx, existing.patientId));
      // Chặn sau khi đã dựng bản mới trong transaction: ném lỗi thì cả đính chính bị huỷ (cần `is_splittable` của từng thuốc nên chỉ biết được ở đây).
      this.assertNoNonSplittableFractionalDose(updated.items, prescriptionSplitBlockEnabled);
      // Chặn cả bản đính chính khi liều vi phạm quy tắc và phòng khám bật chế độ chặn (#334) — ném lỗi thì cả đính chính bị huỷ.
      this.assertNoBlockingDoseViolation(await this.buildDoseCheck(tx, tenantId, existing.patientId, updated.items, [], doseCtx), updated.items);
      // Bản đính chính giữ các cảnh báo tương tác đã bỏ qua trên đơn gốc (cùng cặp thuốc, cùng khoá).
      this.assertNoBlockingInteraction((await this.buildInteractionCheck(tx, tenantId, existing.patientId, existing.id, updated.items, parseAcknowledgedWarnings(active.acknowledgedWarnings), doseCtx.interaction)).warnings, doseCtx.interaction);
      this.pregnancyCheckService.assertNotBlocked(await this.buildPregnancyCheck(tx, tenantId, actorId, existing, updated.items, parseAcknowledgedWarnings(active.acknowledgedWarnings), doseCtx.pregnancy));
      return this.toPrescriptionResponse(tx, tenantId, updated, allergenRows.map((a) => a.allergenName), onHandByDrugId, kindCtx);
    });
  }

  /** "Sao chép đơn thuốc lần khám trước" (docs/DECISIONS.md #196, mockup đã duyệt) — đơn ĐÃ KÝ gần
   * nhất của CÙNG bệnh nhân, ở lượt khám KHÁC lượt khám này. `null` nếu chưa từng có đơn nào trước
   * đó. Web chèn cả cụm vào đơn đang kê rồi bác sĩ tự sửa/bấm "Lưu đơn nháp" — KHÔNG tự lưu ngay,
   * đúng khuôn "Đơn thuốc mẫu". Không tính `warnings` (chỉ đọc để chèn, `computeWarnings()` sẽ tự
   * chạy lại đúng lúc `savePrescriptionItems()` lưu thật).
   */
  async getPreviousPrescription(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string): Promise<PreviousPrescriptionResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.encounterRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      const previous = await this.prescriptionRepository.findMostRecentSignedForPatient(tx, tenantId, existing.patientId, id);
      if (!previous) return null;
      return { items: previous.items.map((item) => this.toPrescriptionItem(item)) };
    });
  }

  /** Mặt hàng "Chỉ dùng nội bộ, không bán" (#297, cả Thuốc lẫn Vật tư) không được kê đơn — danh sách kê đã ẩn, đây là chốt chặn ở máy chủ cho client cũ/gọi trực tiếp. */
  private assertDrugsPrescribable(configs: Map<string, DrugDoseConfig>): void {
    const internalOnly = [...configs.values()].filter((c) => c.internalUseOnly).map((c) => c.name);
    if (internalOnly.length > 0) throw new DrugInternalUseOnlyError(internalOnly);
  }

  /**
   * `quantity` của kiểu "Theo buổi" LUÔN do backend tính (docs/DECISIONS.md #196) = Sáng/Trưa/Chiều/Tối × Số ngày, theo đơn vị nhỏ nhất của thuốc (thuốc tính liều bằng ml thì chia cho dung tích mỗi Hộp
   * rồi làm tròn lên). Kiểu "Khi cần" lấy số lượng bác sĩ nhập. Kiểu kê + đơn vị liều chốt theo cấu hình thuốc hiện tại và CHỤP vào dòng (#267) — `resolvePrescriptionItemDose`.
   */
  private toCreateItemData(item: SavePrescriptionItemsRequest['items'][number], doseConfigs: Map<string, DrugDoseConfig>, routeNames: Map<string, string>, sortOrder: number): CreatePrescriptionItemData {
    const config = item.drugId !== undefined ? (doseConfigs.get(item.drugId) ?? null) : null;
    // Lưới liều theo bước của thuốc (#334): thuốc không đặt bước 0,1 chỉ nhận bội của ¼ như trước; dòng tự do cũng chỉ ¼.
    if (!areItemDosesOnDrugGrid(item, config?.doseStep)) {
      throw new BadRequestException(`Liều của ${config?.name ?? 'thuốc kê tự do'} không đúng bước liều của thuốc (¼ hoặc 0,1 nếu thuốc đặt bước 0,1).`);
    }
    const dose = resolvePrescriptionItemDose(item, config);
    if (dose.doseMode === 'SCHEDULED' && dose.durationDays === null) {
      // Chỉ xảy ra khi thuốc tính liều bằng ml cấu hình "Theo buổi" mà khách gửi dòng "Khi cần" (bỏ số ngày) — không tự bịa số ngày.
      throw new BadRequestException('Thuốc này kê theo buổi nên cần nhập số ngày dùng.');
    }
    // Mã khai ở thuốc nhưng đã mất khỏi danh mục thì để trống, bước ký báo thiếu.
    const wanted = item.routeCode ?? config?.routeCode ?? null;
    const routeCode = wanted !== null && routeNames.has(wanted) ? wanted : null;
    return {
      drugId: item.drugId ?? null,
      freeTextDrugName: item.freeTextDrugName ?? null,
      doseMorning: dose.doseMorning,
      doseNoon: dose.doseNoon,
      doseAfternoon: dose.doseAfternoon,
      doseEvening: dose.doseEvening,
      durationDays: dose.durationDays,
      doseMode: dose.doseMode,
      singleDose: dose.singleDose,
      doseUnitName: dose.doseUnitName,
      dosePerBaseUnit: dose.dosePerBaseUnit,
      quantity: dose.quantity,
      instruction: item.instruction ?? null,
      routeCode,
      routeName: routeCode === null ? null : (routeNames.get(routeCode) ?? null),
      usageTiming: item.usageTiming ?? null,
      sortOrder,
    };
  }

  /** Dòng đơn sắp ghi: thuốc độc lên đầu, đường dùng không gửi thì lấy ở danh mục thuốc, tên đường dùng chụp luôn vào dòng (TT 26/2025). */
  private async toCreateItems(tx: Prisma.TransactionClient, tenantId: string, items: SavePrescriptionItemsRequest['items'], doseConfigs: Map<string, DrugDoseConfig>): Promise<CreatePrescriptionItemData[]> {
    const configOf = (item: (typeof items)[number]) => (item.drugId === undefined ? undefined : doseConfigs.get(item.drugId));
    const codes = [...new Set(items.flatMap((i) => [i.routeCode, configOf(i)?.routeCode]).filter((c): c is string => c !== undefined && c !== null))];
    const routeNames = await this.prescriptionRepository.findRouteNames(tx, tenantId, codes);
    // Mã đã mất khỏi danh mục nhưng trùng đường dùng khai ở thuốc (đơn mẫu cũ): coi như chưa chọn, bước ký báo thiếu.
    if (items.some((i) => i.routeCode !== undefined && !routeNames.has(i.routeCode) && i.routeCode !== configOf(i)?.routeCode)) {
      throw new BadRequestException('Đường dùng đã chọn không có trong danh mục.');
    }
    return toxicFirst(items, (i) => configOf(i)?.isToxic ?? false).map((item, index) => this.toCreateItemData(item, doseConfigs, routeNames, index));
  }

  /**
   * "Kê thuốc tự do, không qua danh mục" (mở rộng Kho Thuốc GĐ5) — chặn bypass qua gọi API thẳng
   * khi tenant CHƯA bật `allowFreeTextPrescriptionEnabled` (`DrugPicker.tsx` đã tự ẩn nút, đây là
   * lớp phòng thủ thật ở server, cùng nguyên tắc mọi gate khác trong dự án không tin tưởng riêng
   * frontend).
   */
  private assertFreeTextAllowed(items: SavePrescriptionItemsRequest['items'], allowed: boolean): void {
    if (!allowed && items.some((i) => i.freeTextDrugName !== undefined)) {
      throw new PrescriptionFreeTextDisabledError();
    }
  }

  /** Thuốc không chia được (`is_splittable=false`) đang kê liều lẻ trên đơn (#241) — dùng cho cảnh báo lẫn chặn. */
  private findNonSplittableDoses(items: PrescriptionWithItems['items']) {
    return findNonSplittableFractionalDoses(
      items.map((i) => ({ drugId: i.drugId, drugName: i.drugName, isSplittable: i.isSplittable, hasFractionalDose: hasFractionalPrescriptionDose(i) })),
    );
  }

  /** Chế độ "Chặn kê liều lẻ" bật thì KHÔNG ký/đính chính được đơn có thuốc không chia được kê liều lẻ (422, kèm danh sách thuốc). */
  private assertNoNonSplittableFractionalDose(items: PrescriptionWithItems['items'], blockEnabled: boolean): void {
    if (!blockEnabled) return;
    const offenders = this.findNonSplittableDoses(items);
    if (offenders.length > 0) {
      throw new PrescriptionNonSplittableDoseError(offenders);
    }
  }

  /**
   * PRE-02 (trùng hoạt chất) + PRE-03 (đối chiếu dị nguyên đã biết) — CẢNH BÁO MỀM, không chặn ký
   * (xem docstring `signPrescription`). Kho Thuốc GĐ5: thêm `stock_insufficient` (kê vượt TỔNG tồn
   * kho toàn phòng khám) — CŨNG chỉ cảnh báo mềm ở đây; `signPrescription()` mới là nơi chặn CỨNG
   * khi tenant bật `prescriptionStockBlockEnabled` (xem `PrescriptionStockInsufficientError`).
   * `onHandByDrugId=null` (mặc định) — caller ở path KHÔNG cần cảnh báo tồn kho (in đơn, xem lịch
   * sử) cứ để mặc định, BỎ QUA hoàn toàn việc tính `stock_insufficient` — KHÁC hẳn truyền `{}` (nghĩa
   * là "đã tra tồn kho thật, xác nhận = 0" cho MỌI thuốc, sẽ báo vượt tồn SAI cho mọi dòng).
   */
  private computeWarnings(
    items: PrescriptionWithItems['items'],
    allergenNames: string[],
    onHandByDrugId: Record<string, number> | null = null,
    acknowledged: AcknowledgedWarning[] = [],
  ): PrescriptionWarning[] {
    const lines: PrescriptionDrugLine[] = items.map((i) => ({ drugId: i.drugId, drugName: i.drugName, activeIngredient: i.activeIngredient, ingredientNames: i.ingredientNames, ingredientAliases: i.ingredientAliases, ingredientDetails: i.ingredientDetails }));
    const duplicates = findDuplicateActiveIngredients(lines).map((d): PrescriptionWarning => {
      const key = `duplicate_active_ingredient:${d.key}`;
      const ack = acknowledged.find((a) => a.key === key);
      return {
        kind: 'duplicate_active_ingredient',
        label: d.activeIngredient,
        drugNames: d.drugNames,
        key,
        acknowledged: ack ? { at: ack.at, byName: ack.byName, reason: ack.reason } : null,
      };
    });
    // "Thuốc không chia được nhưng kê liều lẻ" (#241) — bỏ qua được (trừ khi phòng khám bật chế độ Chặn).
    const notSplittable = this.findNonSplittableDoses(items).map((w): PrescriptionWarning => {
      const key = `not_splittable:${w.drugId}`;
      const ack = acknowledged.find((a) => a.key === key);
      return {
        kind: 'not_splittable',
        label: w.drugName,
        drugNames: [w.drugName],
        key,
        acknowledged: ack ? { at: ack.at, byName: ack.byName, reason: ack.reason } : null,
      };
    });
    const allergies = findAllergyMatches(lines, allergenNames).map(
      (a): PrescriptionWarning => ({ kind: 'allergy', label: a.allergenName, drugNames: a.drugNames, key: `allergy:${a.allergenName}`, acknowledged: null, explanation: a.explanation }),
    );
    // Dòng "kê thuốc tự do" không có khái niệm tồn kho — loại khỏi tính `stock_insufficient`.
    const stockLines = items
      .filter((i): i is PrescriptionWithItems['items'][number] & { drugId: string } => i.drugId !== null)
      .map((i) => ({ drugId: i.drugId, drugName: i.drugName, quantity: i.quantity }));
    const shortages = onHandByDrugId === null
      ? []
      : findInsufficientStock(stockLines, onHandByDrugId).map(
          (s): PrescriptionWarning => ({
            kind: 'stock_insufficient',
            label: s.drugName,
            drugNames: [`cần ${s.required}, còn ${s.onHand}`],
            key: `stock_insufficient:${s.drugId}`,
            acknowledged: null,
          }),
        );
    return [...duplicates, ...notSplittable, ...allergies, ...shortages];
  }

  /**
   * "Kiểm soát liều" (#334): đọc công tắc + quy tắc của các thuốc TRƯỚC transaction chính. Nguồn thuốc: `drugIds` đã biết (lưu/đính chính đơn), hoặc đơn NHÁP hiện tại của lượt khám (xem, ký, bỏ qua cảnh báo).
   * Công tắc tắt / đơn đã ký / không có thuốc nào có quy tắc → ngữ cảnh rỗng (không tốn thêm truy vấn ở transaction chính).
   */
  private async loadDoseContext(tenantId: string, source: { drugIds: string[] } | { encounterId: string }): Promise<DoseControlContext> {
    const [interaction, pregnancy] = [await this.loadInteractionConfig(tenantId), await this.loadPregnancyConfig(tenantId)];
    return { ...(await this.loadDoseRules(tenantId, source)), interaction, pregnancy };
  }

  /** Công tắc kiểm tương tác (#338). Không đọc được → coi như TẮT (lớp bổ trợ, không được làm hỏng việc kê đơn). */
  private async loadInteractionConfig(tenantId: string): Promise<InteractionControlConfig> {
    try {
      return await this.clinicConfigReader.getPrescriptionInteractionControl(tenantId);
    } catch (err) {
      this.logger.warn(`Không đọc được công tắc kiểm tương tác thuốc (tenant ${tenantId}): ${err instanceof Error ? err.name : 'lỗi không rõ'}`);
      return { enabled: false, blockEnabled: false, currentMedsEnabled: false };
    }
  }

  /** Công tắc kiểm thuốc cho thai phụ (#364). Không đọc được thì coi như TẮT, cùng nguyên tắc với kiểm tương tác. */
  private async loadPregnancyConfig(tenantId: string): Promise<PregnancyControlConfig> {
    try {
      return await this.clinicConfigReader.getPrescriptionPregnancyControl(tenantId);
    } catch (err) {
      this.logger.warn(`Không đọc được công tắc kiểm thuốc cho thai phụ (tenant ${tenantId}): ${err instanceof Error ? err.name : 'lỗi không rõ'}`);
      return { enabled: false, blockEnabled: false, currentMedsEnabled: false };
    }
  }

  private async loadDoseRules(tenantId: string, source: { drugIds: string[] } | { encounterId: string }): Promise<Omit<DoseControlContext, 'interaction' | 'pregnancy'>> {
    try {
      const { enabled, blockEnabled } = await this.clinicConfigReader.getPrescriptionDoseControl(tenantId);
      const empty: Omit<DoseControlContext, 'interaction' | 'pregnancy'> = { enabled, blockEnabled, rules: NO_DOSE_RULES };
      if (!enabled) return empty;
      let drugIds: string[];
      if ('drugIds' in source) {
        drugIds = source.drugIds;
      } else {
        const draft = await this.unitOfWork.runInTenantScope(tenantId, (previewTx) => this.prescriptionRepository.findActiveForEncounter(previewTx, tenantId, source.encounterId));
        if (!draft || draft.signedAt !== null) return empty;
        drugIds = draft.items.map((i) => i.drugId).filter((v): v is string => v !== null);
      }
      if (drugIds.length === 0) return empty;
      return { enabled, blockEnabled, rules: await this.doseRulesReader.getForDrugs(tenantId, [...new Set(drugIds)]) };
    } catch (err) {
      // Không ghi dữ liệu bệnh nhân vào nhật ký — chỉ loại lỗi.
      this.logger.warn(`Không đọc được quy tắc liều (tenant ${tenantId}): ${err instanceof Error ? err.name : 'lỗi không rõ'}`);
      return { enabled: true, blockEnabled: false, rules: NO_DOSE_RULES, unavailable: true };
    }
  }

  /**
   * Tính "Kiểm soát liều" cho các dòng thuốc của đơn (#334): quy tắc riêng của thuốc, chưa có thì quy tắc theo hoạt chất cho trẻ dưới 16 tuổi (#366). Chạy TRONG transaction chính (chỉ đọc bệnh nhân + sinh hiệu, không gọi port). `null` khi không có gì để kiểm.
   * Ngày kê đơn lấy theo giờ Việt Nam (không cắt mốc ngày bằng `new Date()` thô).
   */
  private async buildDoseCheck(
    tx: Prisma.TransactionClient,
    tenantId: string,
    patientId: string,
    items: PrescriptionWithItems['items'],
    acknowledged: AcknowledgedWarning[],
    ctx: DoseControlContext,
  ): Promise<PrescriptionDoseCheck | null> {
    if (ctx.unavailable) return { blockEnabled: false, unavailable: true, findings: [], inRule: [], suggestions: [], weightNotice: null, ingredientRules: [], unchecked: [], defaultRulesPending: false };
    const { byDrug: ownRules, ingredientByDrug, defaultRulesPending } = ctx.rules;
    if (!ctx.enabled || (Object.keys(ownRules).length === 0 && Object.keys(ingredientByDrug).length === 0 && !defaultRulesPending)) return null;
    const info = await this.encounterRepository.findDoseCheckPatientInfo(tx, tenantId, patientId);
    if (!info) return null;
    const patient: DoseCheckPatient = {
      dob: info.dob.toISOString().slice(0, 10),
      asOf: getVietnamDateString(),
      weightKg: info.weightGram === null ? null : info.weightGram / 1000,
      weightMeasuredOn: info.weightMeasuredAt === null ? null : getVietnamDateString(info.weightMeasuredAt),
    };
    const ingredient = selectIngredientDose(items, ctx.rules, patient);
    const byDrug = { ...ingredient.byDrug, ...ownRules };
    const checkedItems = items.filter((i): i is PrescriptionWithItems['items'][number] & { drugId: string } => i.drugId !== null && byDrug[i.drugId] !== undefined);
    if (checkedItems.length === 0 && ingredient.unchecked.length === 0 && !ingredient.defaultRulesPending) return null;
    const unitNames = await this.prescriptionRepository.findUnitNames(tx, tenantId, [...new Set(checkedItems.map((i) => i.unitCode).filter((c): c is string => c !== null))]);

    const lines: DoseCheckLine[] = checkedItems.map((item) => {
      const data = byDrug[item.drugId]!;
      const scheduled = item.doseMode === 'SCHEDULED';
      const amounts = scheduled ? [item.doseMorning, item.doseNoon, item.doseAfternoon, item.doseEvening].filter((n) => n > 0) : item.singleDose !== null && item.singleDose > 0 ? [item.singleDose] : [];
      return {
        lineKey: item.id,
        drugId: item.drugId,
        drugName: item.drugName,
        mgPerDoseUnit: data.mgPerDoseUnit,
        doseUnitName: item.doseUnitName ?? (item.unitCode !== null ? (unitNames.get(item.unitCode) ?? item.unitCode) : 'đơn vị'),
        doseStep: data.doseStep,
        doseAmounts: amounts,
        dailyKnown: scheduled,
      };
    });
    const result = evaluateDoseCheck({
      lines,
      rulesByDrugId: Object.fromEntries(Object.entries(byDrug).map(([drugId, d]) => [drugId, d.rules])),
      patient,
      ingredientNameByDrugId: ingredient.ingredientNameByDrugId,
    });
    return {
      blockEnabled: ctx.blockEnabled,
      unavailable: false,
      findings: result.findings.map((f) => {
        const ack = acknowledged.find((a) => a.key === f.key);
        return { key: f.key, code: f.code, itemId: f.lineKey, drugId: f.drugId, severity: f.severity, message: f.message, acknowledged: ack ? { at: ack.at, byName: ack.byName, reason: ack.reason } : null };
      }),
      inRule: result.inRule.map((r) => ({ itemId: r.lineKey, drugId: r.drugId, message: r.message })),
      suggestions: result.suggestions.map((g) => ({ itemId: g.lineKey, drugId: g.drugId, text: g.text, low: g.low, high: g.high, applyValue: g.applyValue, unit: g.unit })),
      weightNotice: result.weightNotice ? { code: result.weightNotice.code, message: result.weightNotice.message } : null,
      ingredientRules: ingredient.ingredientRules,
      unchecked: ingredient.unchecked,
      defaultRulesPending: ingredient.defaultRulesPending,
    };
  }

  /**
   * "Kiểm tương tác thuốc" (#338) — chạy TRONG transaction chính, chỉ ĐỌC quy tắc đang bật của công ty (không gọi port). Chỉ có nghĩa với đơn nháp.
   * Dòng chưa có hoạt chất có cấu trúc (kê tự do, thuốc chưa khai) không kiểm được → `unverifiedDrugNames`. Công tắc "Kiểm cả thuốc bệnh nhân đang dùng" bật thì ghép thêm thuốc trong đơn đã ký
   * còn trong số ngày dùng và thuốc ngoài phòng khám; chỉ báo cặp có ít nhất một thuốc của đơn đang kê. Quy tắc chỉ đọc khi có thuốc đang kê kiểm được và tổng ít nhất 2 thuốc kiểm được.
   */
  private async buildInteractionCheck(
    tx: Prisma.TransactionClient,
    tenantId: string,
    patientId: string,
    encounterId: string,
    items: PrescriptionWithItems['items'],
    acknowledged: AcknowledgedWarning[],
    config: InteractionControlConfig,
  ): Promise<InteractionCheckResult> {
    if (!config.enabled) return NO_INTERACTION_CHECK;
    const lines = items.map(toInteractionLine);
    const draftCheckable = lines.filter((l) => l.names.length > 0);
    const unverified = [...new Set(lines.filter((l) => l.names.length === 0).map((l) => l.drugName))];
    const current: CurrentMedicationLine[] = config.currentMedsEnabled && draftCheckable.length > 0 ? await this.currentMedicationService.linesForInteractionCheck(tx, tenantId, patientId, encounterId) : [];
    const noteOf = new Map<InteractionDrugLine, string>(current.map((c) => [c.line, c.note]));
    const checkable = [...draftCheckable, ...current.map((c) => c.line).filter((l) => l.names.length > 0)];
    const rules = draftCheckable.length > 0 && checkable.length >= 2 ? await this.drugInteractionRepository.listActiveRules(tx, tenantId) : [];
    const warnings = findDrugInteractions(checkable, rules).map((match): PrescriptionWarning => {
      const ids = [match.first.drugId ?? match.first.drugName, match.second.drugId ?? match.second.drugName].sort();
      const key = `interaction:${match.rule.id}:${ids.join(':')}`;
      const ack = acknowledged.find((a) => a.key === key);
      return {
        kind: 'interaction',
        label: `${match.rule.a.label} + ${match.rule.b.label}`,
        drugNames: [match.first.drugName, match.second.drugName],
        key,
        acknowledged: ack ? { at: ack.at, byName: ack.byName, reason: ack.reason } : null,
        severity: match.rule.severity,
        interaction: {
          tier: match.rule.tier,
          conditional: match.rule.conditional,
          mechanism: match.rule.mechanism ?? null,
          consequence: match.rule.consequence ?? null,
          management: match.rule.management ?? null,
          parties: [match.first, match.second].map((l) => ({ name: l.drugName, note: noteOf.get(l) ?? 'đơn này' })),
        },
      };
    });
    return { warnings, check: { blockEnabled: config.blockEnabled, unverifiedDrugNames: unverified } };
  }

  private buildPregnancyCheck(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    encounter: { id: string; patientId: string },
    items: PrescriptionWithItems['items'],
    acknowledged: AcknowledgedWarning[],
    config: PregnancyControlConfig,
  ): Promise<PregnancyCheckResult> {
    return this.pregnancyCheckService.check(tx, { tenantId, actorId, encounterId: encounter.id, patientId: encounter.patientId, lines: items.map(toInteractionLine), acknowledged, config });
  }

  /** Chống chỉ định tương tác chưa được bỏ qua (kèm lý do) — chỉ chặn khi phòng khám bật "Chặn ký khi có chống chỉ định tương tác". */
  private assertNoBlockingInteraction(warnings: PrescriptionWarning[], config: InteractionControlConfig): void {
    if (!config.enabled || !config.blockEnabled) return;
    const blocking = warnings.filter((w) => w.severity === 'CONTRAINDICATED' && w.acknowledged === null);
    if (blocking.length === 0) return;
    throw new PrescriptionInteractionBlockedError(blocking.map((w) => ({ label: w.label, drugNames: w.drugNames })));
  }

  /** Vi phạm chặn ký được (chống chỉ định tuổi, vượt mức tối đa) chưa được bỏ qua — chỉ có nghĩa khi phòng khám bật "Chặn ký khi liều vi phạm" (lúc đó không bỏ qua được). */
  private assertNoBlockingDoseViolation(doseCheck: PrescriptionDoseCheck | null, items: PrescriptionWithItems['items']): void {
    if (!doseCheck || !doseCheck.blockEnabled) return;
    const blocking = doseCheck.findings.filter((f) => f.severity === 'blockable' && f.acknowledged === null);
    if (blocking.length === 0) return;
    const nameOf = (itemId: string) => items.find((i) => i.id === itemId)?.drugName ?? '';
    throw new PrescriptionDoseViolationError(blocking.map((f) => ({ drugId: f.drugId, drugName: nameOf(f.itemId), message: f.message })));
  }

  /** Dựng phản hồi đơn kèm "Kiểm soát liều" (#334) — chỉ tính cho đơn NHÁP; đơn đã ký trả `doseCheck = null`. */
  private async toPrescriptionResponseWithDose(
    tx: Prisma.TransactionClient,
    tenantId: string,
    patientId: string,
    row: PrescriptionWithItems,
    allergenNames: string[],
    onHandByDrugId: Record<string, number> | null,
    kindCtx: PrescriptionKindContext,
    doseCtx: DoseControlContext,
  ): Promise<PrescriptionDto> {
    const acknowledged = parseAcknowledgedWarnings(row.acknowledgedWarnings);
    const doseCheck = row.signedAt === null ? await this.buildDoseCheck(tx, tenantId, patientId, row.items, acknowledged, doseCtx) : null;
    const interaction = row.signedAt === null ? await this.buildInteractionCheck(tx, tenantId, patientId, row.encounterId, row.items, acknowledged, doseCtx.interaction) : NO_INTERACTION_CHECK;
    const pregnancy = row.signedAt === null ? await this.buildPregnancyCheck(tx, tenantId, kindCtx.actorId, { id: row.encounterId, patientId }, row.items, acknowledged, doseCtx.pregnancy) : NO_PREGNANCY_CHECK;
    const compliance = row.signedAt === null ? await this.buildCompliance(tx, tenantId, row, kindCtx, patientId) : null;
    return this.toPrescriptionResponse(tx, tenantId, row, allergenNames, onHandByDrugId, kindCtx, doseCheck, interaction, compliance, pregnancy);
  }

  /** Kiểm đơn theo Thông tư 26/2025/TT-BYT — chạy TRONG transaction chính, chỉ đọc. Loại đơn tính theo ánh xạ kể cả khi phòng khám tắt chế độ mã chuẩn. */
  private async buildCompliance(tx: Prisma.TransactionClient, tenantId: string, row: PrescriptionWithItems, kindCtx: PrescriptionKindContext, patientId: string): Promise<PrescriptionCompliance> {
    const info = await this.encounterRepository.findComplianceInfo(tx, tenantId, row.encounterId);
    if (!info) throw new NotFoundException();
    const diagnoses = await this.diagnosisRepository.listForEncounter(tx, tenantId, row.encounterId);
    const icd10Codes = diagnoses.map((d) => d.icd10Code);
    const lines = row.items.map((item) => ({
      itemId: item.id,
      drugName: item.drugName,
      kind: resolvePrescriptionKind({ isFreeText: item.drugId === null, controlType: item.controlType, isTraditional: item.isTraditional }, kindCtx.mapping),
      durationDays: item.durationDays,
      hasRoute: item.routeName !== null,
      hasUsageTiming: item.usageTiming !== null,
      asNeeded: item.doseMode === 'AS_NEEDED',
    }));
    const issues = evaluatePrescriptionCompliance({
      hasResidence: hasPrescriptionResidence(info.addressJson as PatientAddress | null),
      ageMonths: calculateAgeMonths(info.dob.toISOString().slice(0, 10)),
      weightGram: info.weightGram,
      escortName: row.escortName,
      icd10Codes,
      stableConfirmed: row.stableConfirmed,
      termN: toTreatmentTerm(row.treatmentTermN),
      termH: toTreatmentTerm(row.treatmentTermH),
      licenseNo: kindCtx.signerLicenseNo,
      narcotic: lines.some((l) => l.kind === 'N')
        ? {
            enabled: kindCtx.narcoticEnabled,
            signerListed: await this.narcoticCommitmentRepository.isPrescriberListed(tx, tenantId, kindCtx.actorId),
            hasCommitment: row.narcoticCommitment?.signedCopyReceived ?? false,
          }
        : null,
      lines,
    });
    const over30 = lines.some((l) => l.kind === 'C' && (l.durationDays ?? 0) > MAX_DAYS_DEFAULT);
    // Tên theo chẩn đoán bác sĩ đã chọn: Phụ lục VII có nhiều dòng cùng mã (I10 có cả "Tăng huyết áp" lẫn "có biến chứng").
    const disease = over30 ? diagnoses.find((d) => findLongTermDisease(d.icd10Code) !== null) : undefined;
    const hides = await this.restrictedDiagnosis.hidesFor(tx, { tenantId, userId: kindCtx.actorId }, disease ? [{ patientId, code: disease.icd10Code }] : []);
    return {
      issues,
      stableDiseaseName: disease ? (hides(patientId, disease.icd10Code) ? RESTRICTED_INFO_NOTICE : disease.icd10.nameVi) : null,
      termKinds: (['N', 'H'] as const).filter((kind) => lines.some((l) => l.kind === kind)),
    };
  }

  private assertCompliant(compliance: PrescriptionCompliance): void {
    const blocking = compliance.issues.filter((i) => i.blocking);
    if (blocking.length > 0) throw new PrescriptionNotCompliantError(blocking);
  }

  /** Chế độ mã đơn chuẩn + bảng ánh xạ loại thuốc → loại đơn (#242) và số giấy phép hành nghề của người thao tác (TT 26/2025) — đọc TRƯỚC transaction chính. */
  private async loadKindContext(tenantId: string, actorId: string): Promise<PrescriptionKindContext> {
    const [standardMode, mapping, narcoticEnabled] = await Promise.all([
      this.clinicConfigReader.getPrescriptionStandardMode(tenantId),
      this.clinicConfigReader.getPrescriptionKindMapping(tenantId),
      this.clinicConfigReader.getNarcoticPrescriptionEnabled(tenantId),
    ]);
    return { standardMode, mapping, actorId, narcoticEnabled, signerLicenseNo: await this.doctorDirectory.getUserLicenseNo(tenantId, actorId) };
  }

  /**
   * Tách đơn theo loại C/N/H/Y và cấp mã cho từng tờ (#242). Chạy TRONG transaction ký/đính chính. `reuse` (đính chính): loại đã có đơn pháp lý ở bản gốc
   * giữ nguyên mã cũ, loại chưa có mới sinh mã. Thứ tự cấp mã C, N, H, Y.
   * Mã nội bộ (`INTERNAL`): chỉ tách khi có thuốc “N” hoặc “H”; thuốc còn lại, gồm cả cổ truyền, nằm chung tờ mang đúng mã đơn.
   */
  private async issuePrescriptionDocuments(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    prescriptionId: string,
    items: PrescriptionWithItems['items'],
    mapping: PrescriptionKindMapping,
    coding: PrescriptionDocumentCoding,
  ): Promise<{ id: string; kind: PrescriptionKind; nationalCode: string }[]> {
    const issued: { id: string; kind: PrescriptionKind; nationalCode: string }[] = [];
    const withKind = items.map((i) => {
      const kind = this.kindByMapping(i, mapping);
      return { id: i.id, kind: coding.type === 'INTERNAL' && kind === 'Y' ? ('C' as const) : kind };
    });
    if (coding.type === 'INTERNAL' && !withKind.some((i) => i.kind === 'N' || i.kind === 'H')) return [];
    for (const group of groupByPrescriptionKind(withKind)) {
      const nationalCode =
        coding.type === 'INTERNAL'
          ? group.kind === 'C' ? coding.prescriptionNo : `${coding.prescriptionNo}-${group.kind}`
          : (coding.reuse?.get(group.kind) ?? (await this.businessCodeService.generatePrescriptionNationalCode(tx, tenantId, actorId, coding.facilityCode, group.kind)));
      const document = await this.prescriptionRepository.createDocument(tx, tenantId, prescriptionId, actorId, { kind: group.kind, nationalCode, isNational: coding.type === 'NATIONAL' });
      await this.prescriptionRepository.assignItemsToDocument(tx, tenantId, group.items.map((i) => i.id), document.id, actorId);
      issued.push({ id: document.id, kind: group.kind, nationalCode });
    }
    return issued;
  }

  private kindByMapping(item: PrescriptionWithItems['items'][number], mapping: PrescriptionKindMapping): PrescriptionKind {
    return resolvePrescriptionKind({ isFreeText: item.drugId === null, controlType: item.controlType, isTraditional: item.isTraditional }, mapping);
  }

  /** Ngày bắt đầu chốt lúc ký; `null` khi đơn không có thuốc “N”. */
  private narcoticStartAt(row: PrescriptionWithItems, mapping: PrescriptionKindMapping, signedAt: Date): Date | null {
    if (!row.items.some((i) => this.kindByMapping(i, mapping) === 'N')) return null;
    return new Date(resolveNarcoticStartDate(row.narcoticStartDate?.toISOString().slice(0, 10) ?? null, getVietnamDateString(signedAt)));
  }

  /** Các đợt của đơn “N”. Đơn đã ký tính theo tờ “N” và ngày bắt đầu đã chốt; đơn nháp tính như thể ký hôm nay. */
  private buildNarcoticCourses(row: PrescriptionWithItems, mapping: PrescriptionKindMapping): PrescriptionDto['narcoticCourses'] {
    if (row.signedAt !== null) return signedNarcoticCourses(row);
    const items = row.items.filter((i) => this.kindByMapping(i, mapping) === 'N');
    const start = resolveNarcoticStartDate(row.narcoticStartDate?.toISOString().slice(0, 10) ?? null, getVietnamDateString(new Date()));
    return planNarcoticCourses(start, items.map((i) => ({ itemId: i.id, quantity: i.quantity, durationDays: i.durationDays ?? 0 })));
  }

  private async toPrescriptionResponse(
    tx: Prisma.TransactionClient,
    tenantId: string,
    row: PrescriptionWithItems,
    allergenNames: string[],
    onHandByDrugId: Record<string, number> | null = null,
    kindCtx: Pick<PrescriptionKindContext, 'standardMode' | 'mapping'> = { standardMode: false, mapping: DEFAULT_PRESCRIPTION_KIND_MAPPING },
    doseCheck: PrescriptionDoseCheck | null = null,
    interaction: InteractionCheckResult = NO_INTERACTION_CHECK,
    compliance: PrescriptionCompliance | null = null,
    pregnancy: PregnancyCheckResult = NO_PREGNANCY_CHECK,
  ): Promise<PrescriptionDto> {
    const [signer] = row.signedBy ? await this.userRepository.findFullNamesByIds(tx, tenantId, [row.signedBy]) : [];
    const documentKindById = new Map(row.documents.map((d) => [d.id, d.kind]));
    const kindOf = (item: PrescriptionWithItems['items'][number]) => {
      // Đã có đơn pháp lý: loại cố định theo đơn đã cấp mã. Còn nháp: tính theo ánh xạ HIỆN TẠI; chế độ chuẩn tắt thì chỉ báo “N”, “H” (hai loại này luôn tách tờ). Đơn cũ: không có loại.
      if (item.documentId !== null) return documentKindById.get(item.documentId) ?? null;
      if (row.signedAt !== null) return null;
      const kind = this.kindByMapping(item, kindCtx.mapping);
      return kindCtx.standardMode || kind === 'N' || kind === 'H' ? kind : null;
    };
    const documents: PrescriptionDocumentDto[] = row.documents.map((d) => ({
      id: d.id,
      kind: d.kind,
      nationalCode: d.nationalCode,
      isNational: d.isNational,
      itemIds: row.items.filter((i) => i.documentId === d.id).map((i) => i.id),
    }));
    return {
      id: row.id,
      encounterId: row.encounterId,
      items: row.items.map((item) => this.toPrescriptionItem(item, kindOf(item))),
      standardMode: kindCtx.standardMode,
      documents,
      warnings: [...this.computeWarnings(row.items, allergenNames, onHandByDrugId, parseAcknowledgedWarnings(row.acknowledgedWarnings)), ...interaction.warnings, ...pregnancy.warnings],
      doseCheck,
      interactionCheck: interaction.check,
      pregnancyCheck: pregnancy.check,
      compliance,
      escortName: row.escortName,
      escortRelation: row.escortRelation,
      stableConfirmed: row.stableConfirmed,
      treatmentTermN: toTreatmentTerm(row.treatmentTermN),
      treatmentTermH: toTreatmentTerm(row.treatmentTermH),
      narcoticCourses: this.buildNarcoticCourses(row, kindCtx.mapping),
      narcoticCommitment: row.narcoticCommitment && {
        signerType: row.narcoticCommitment.signerType === 'REPRESENTATIVE' ? 'REPRESENTATIVE' : 'PATIENT',
        signerName: row.narcoticCommitment.signerName,
        signedDate: row.narcoticCommitment.signedDate.toISOString().slice(0, 10),
        signedCopyReceived: row.narcoticCommitment.signedCopyReceived,
      },
      doctorAdvice: row.doctorAdvice,
      prescriptionNo: row.prescriptionNo,
      signedAt: row.signedAt ? row.signedAt.toISOString() : null,
      signedBy: row.signedBy,
      signedByName: signer?.fullName ?? null,
      printedAt: row.printedAt ? row.printedAt.toISOString() : null,
      supersedesId: row.supersedesId,
      amendmentReason: row.amendmentReason,
      version: row.version,
    };
  }

  private toPrescriptionItem(item: PrescriptionWithItems['items'][number], kind: PrescriptionItemDto['kind'] = null): PrescriptionItemDto {
    return {
      id: item.id,
      drugId: item.drugId,
      drugName: item.drugName,
      printName: item.printName,
      patientName: item.patientName,
      isToxic: item.controlType === 'TOXIC',
      freeTextDrugName: item.freeTextDrugName,
      activeIngredient: item.activeIngredient,
      doseMorning: item.doseMorning,
      doseNoon: item.doseNoon,
      doseAfternoon: item.doseAfternoon,
      doseEvening: item.doseEvening,
      durationDays: item.durationDays,
      doseMode: item.doseMode,
      singleDose: item.singleDose,
      doseUnitName: item.doseUnitName,
      dosePerBaseUnit: item.dosePerBaseUnit,
      quantity: item.quantity,
      unitCode: item.unitCode,
      routeCode: item.routeCode,
      routeName: item.routeName,
      usageTiming: item.usageTiming,
      instruction: item.instruction,
      isSplittable: item.isSplittable,
      kind,
      documentId: item.documentId,
    };
  }

  private toVitalSignResponse(vitalSign: VitalSign, dob: Date): VitalSignResponse {
    const ageYears = calculateAgeYears(dob.toISOString().slice(0, 10), vitalSign.measuredAt);
    const warnings = evaluateVitalSignWarnings(
      {
        pulse: vitalSign.pulse ?? undefined,
        temperatureC: vitalSign.temperatureDeciC !== null ? vitalSign.temperatureDeciC / TEMPERATURE_DECI_PER_CELSIUS : undefined,
        bpSystolic: vitalSign.bpSystolic ?? undefined,
        bpDiastolic: vitalSign.bpDiastolic ?? undefined,
        respiratoryRate: vitalSign.respiratoryRate ?? undefined,
        spo2: vitalSign.spo2 ?? undefined,
        weightGram: vitalSign.weightGram ?? undefined,
        heightMm: vitalSign.heightMm ?? undefined,
      },
      ageYears,
    );
    return {
      id: vitalSign.id,
      encounterId: vitalSign.encounterId,
      pulse: vitalSign.pulse,
      temperatureC: vitalSign.temperatureDeciC !== null ? vitalSign.temperatureDeciC / TEMPERATURE_DECI_PER_CELSIUS : null,
      bpSystolic: vitalSign.bpSystolic,
      bpDiastolic: vitalSign.bpDiastolic,
      respiratoryRate: vitalSign.respiratoryRate,
      spo2: vitalSign.spo2,
      weightGram: vitalSign.weightGram,
      heightMm: vitalSign.heightMm,
      headCircumferenceMm: vitalSign.headCircumferenceMm,
      urineProtein: vitalSign.urineProtein as VitalSignResponse['urineProtein'],
      fundalHeightMm: vitalSign.fundalHeightMm,
      abdominalGirthMm: vitalSign.abdominalGirthMm,
      measuredAt: vitalSign.measuredAt.toISOString(),
      warnings,
    };
  }

  private toPatientVitalSignHistoryItem(vitalSign: VitalSign): PatientVitalSignHistoryItem {
    return {
      id: vitalSign.id,
      encounterId: vitalSign.encounterId,
      measuredAt: vitalSign.measuredAt.toISOString(),
      weightGram: vitalSign.weightGram,
      heightMm: vitalSign.heightMm,
      headCircumferenceMm: vitalSign.headCircumferenceMm,
      bpSystolic: vitalSign.bpSystolic,
      bpDiastolic: vitalSign.bpDiastolic,
      temperatureC: vitalSign.temperatureDeciC !== null ? vitalSign.temperatureDeciC / TEMPERATURE_DECI_PER_CELSIUS : null,
      pulse: vitalSign.pulse,
      spo2: vitalSign.spo2,
    };
  }

  /** Người lưu không thấy hết chẩn đoán đang có thì danh sách gửi lên sẽ làm mất mã bị che: từ chối (#373). */
  private async assertNoHiddenDiagnosis(tx: Prisma.TransactionClient, viewer: DiagnosisViewer, patientId: string, rows: DiagnosisWithIcd10Name[]): Promise<void> {
    const hides = await this.restrictedDiagnosis.hidesFor(tx, viewer, rows.map((r) => ({ patientId, code: r.icd10Code })));
    if (rows.some((r) => hides(patientId, r.icd10Code))) throw new RestrictedDiagnosisLockedError();
  }

  private async toVisibleDiagnosisItems(tx: Prisma.TransactionClient, viewer: DiagnosisViewer, patientId: string, rows: DiagnosisWithIcd10Name[]): Promise<DiagnosisItem[]> {
    const hides = await this.restrictedDiagnosis.hidesFor(tx, viewer, rows.map((r) => ({ patientId, code: r.icd10Code })));
    return rows.map((row) => this.toDiagnosisItem(row, hides(patientId, row.icd10Code)));
  }

  /** `hidden`: mã để rỗng, tên thay bằng "Có thông tin hạn chế"; vẫn giữ dòng để biết lượt khám có chẩn đoán. */
  private toDiagnosisItem(row: DiagnosisWithIcd10Name, hidden: boolean): DiagnosisItem {
    return {
      id: row.id,
      icd10Code: hidden ? '' : row.icd10Code,
      icd10Name: hidden ? RESTRICTED_INFO_NOTICE : row.icd10.nameVi,
      type: row.type,
      note: hidden ? null : row.note,
      signedAt: row.signedAt ? row.signedAt.toISOString() : null,
      signedBy: row.signedBy,
      supersedesId: row.supersedesId,
      amendmentReason: hidden ? null : row.amendmentReason,
      version: row.version,
    };
  }

  /**
   * Hẹn tái khám (#222) — ngày hẹn phải SAU ngày khám (ngày lịch giờ Việt Nam của `checkedInAt`) và không quá 365 ngày; có hướng "Hẹn tái khám" ⇔ có ngày (Zod đã kiểm, kiểm lại ở đây
   * vì cần ngày khám). Ném `FollowUpDateInvalidError` (422).
   */
  private assertFollowUpValid(checkedInAt: Date, plan: TreatmentPlanInput): void {
    if (plan.followUpDate === null) return;
    const resolved = resolveFollowUpFromDate(getVietnamDateString(checkedInAt), plan.followUpDate);
    if (!resolved.ok) {
      throw new FollowUpDateInvalidError(resolved.message);
    }
  }

  /** Mục "Điều trị" của bệnh án PDF (#222): hướng điều trị + nội dung điều trị + lời dặn + hẹn tái khám. */
  private toMedicalRecordTreatment(note: ClinicalNoteResponse): NonNullable<EncounterMedicalRecordDocument['treatment']> {
    const followUp = note.treatmentPlan?.followUpDate ?? null;
    return {
      directionLabels: (note.treatmentPlan?.directions ?? []).map((d) => TREATMENT_DIRECTION_LABELS[d]),
      content: note.plan?.content ?? '',
      advice: note.doctorAdvice?.content ?? '',
      followUpDateLabel: followUp ? `${vietnameseWeekdayLabel(followUp)}, ${formatDateStringVi(followUp)}` : null,
      followUpDate: followUp,
    };
  }

  private toClinicalNoteResponse(rows: ClinicalNote[], plan: EncounterTreatmentPlan | null = null): ClinicalNoteResponse {
    const bySection = new Map(
      rows.map((row) => [
        row.section,
        {
          content: row.content,
          version: row.version,
          signedAt: row.signedAt ? row.signedAt.toISOString() : null,
          signedBy: row.signedBy,
          supersedesId: row.supersedesId,
          amendmentReason: row.amendmentReason,
        },
      ]),
    );
    return {
      reasonForVisit: bySection.get('REASON_FOR_VISIT') ?? null,
      illnessProgress: bySection.get('ILLNESS_PROGRESS') ?? null,
      preliminaryDiagnosis: bySection.get('PRELIMINARY_DIAGNOSIS') ?? null,
      generalExam: bySection.get('GENERAL_EXAM') ?? null,
      regionalExam: bySection.get('REGIONAL_EXAM') ?? null,
      plan: bySection.get('PLAN') ?? null,
      conclusion: bySection.get('CONCLUSION') ?? null,
      doctorAdvice: bySection.get('DOCTOR_ADVICE') ?? null,
      summary: bySection.get('SUMMARY') ?? null,
      prognosis: bySection.get('PROGNOSIS') ?? null,
      treatmentPlan: plan
        ? {
            directions: plan.directions,
            followUpDate: dbDateToDateString(plan.followUpDate),
            version: plan.version,
            signedAt: plan.signedAt ? plan.signedAt.toISOString() : null,
            signedBy: plan.signedBy,
            supersedesId: plan.supersedesId,
            amendmentReason: plan.amendmentReason,
          }
        : null,
    };
  }
}
