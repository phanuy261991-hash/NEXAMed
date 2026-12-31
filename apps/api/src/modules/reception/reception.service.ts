import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Encounter, type VitalSign } from '@prisma/client';
import {
  AppointmentNotCancellableError,
  CLINIC_CONFIG_READER_PORT,
  ConcurrentModificationError,
  DOCTOR_DIRECTORY_PORT,
  DoctorNoShiftOnDateError,
  WORK_SHIFT_ASSIGNMENT_READER_PORT,
  type WorkShiftAssignmentReaderPort,
  PARACLINICAL_PROGRESS_READER_PORT,
  EncounterAlreadyExistsError,
  AntenatalExamNotApplicableError,
  EncounterSpecialtyNotEnabledError,
  EncounterSpecialtyRequiredError,
  ageInYears,
  EncounterNotCheckedInError,
  PatientAlreadyMergedError,
  SpecialtyNotEnabledError,
  computeReceptionDayCounts,
  computeReceptionTabCounts,
  decodeKeysetCursor,
  evaluateVitalSignWarnings,
  addDaysToDateString,
  getVietnamDateString,
  matchesReceptionSearch,
  matchesReceptionTab,
  pageAfterCursor,
  resolveDoctorDepartmentRouting,
  vietnamDayRange,
  MATERNITY_PACK_PORT,
  type ClinicConfigReaderPort,
  type DoctorDirectoryPort,
  type MaternityPackPort,
  type ParaclinicalProgressReaderPort,
  type ReceptionListTab,
} from '@nexamed/core';
import {
  calculateAgeYears,
  enabledSpecialtyIds,
  specialtyCapabilities,
  suggestEncounterSpecialty,
  type CheckInRequest,
  type DataScope,
  type EncounterServiceItemInput,
  type EncounterSummary,
  type ReceptionListItem,
  type ReceptionListResponse,
  type RecordVitalSignRequest,
  type UrineProtein,
  type RegisterReceptionRequest,
  type SpecialtyId,
  type StoredInsuranceSnapshot,
  type VitalSignResponse,
  type VitalSignWarning,
  toPregnancyTag,
  POSTPARTUM_MAX_DAYS,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { BusinessCodeService } from '../clinic/business-code.service';
import type { RequestMeta } from '../../common/request-meta';
import { AppointmentRepository } from '../appointment/appointment.repository';
import { EncounterRepository } from '../encounter/encounter.repository';
import { toEncounterSummary } from '../encounter/encounter.mapper';
import { InvoiceRepository } from '../billing/invoice.repository';
import { PaymentRepository } from '../billing/payment.repository';
import { PatientWalletService } from '../patient-wallet/patient-wallet.service';
import { PatientRepository } from '../patient/patient.repository';
import { PatientBirthHistoryRepository } from '../patient/patient-birth-history.repository';
import { CareEpisodeRepository } from '../care-episode/care-episode.repository';
import { PostpartumExamService } from '../encounter/postpartum-exam.service';
import { PatientInsuranceCardService } from '../patient/patient-insurance-card.service';
import { VitalSignRepository } from './vital-sign.repository';
import { EncounterServiceItemRepository, type CreateEncounterServiceItemData } from './encounter-service-item.repository';

/** "Chỉ định dịch vụ khám" (docs/DECISIONS.md #080) — map từ shape request web sang shape repository (BigInt hoá `examTypePrice`, field thiếu → `null`). */
function mapServiceItems(services: EncounterServiceItemInput[]): CreateEncounterServiceItemData[] {
  return services.map((s) => ({
    examTypeCode: s.examTypeCode,
    examTypeName: s.examTypeName,
    priceTypeCode: s.priceTypeCode ?? null,
    unitCode: s.unitCode ?? null,
    examTypePrice: s.examTypePrice !== undefined ? BigInt(s.examTypePrice) : null,
    quantity: s.quantity,
  }));
}

function isForeignKeyViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003';
}

function isUniqueConstraintViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

const TEMPERATURE_DECI_PER_CELSIUS = 10;

/** Chỉ số sinh hiệu tuỳ chọn nhập cùng lúc tiếp nhận — cùng shape ở cả `checkIn()`/`registerDirect()` (`intakeVitalSignFieldsSchema`, `packages/shared`). */
interface IntakeVitalSignFields {
  pulse?: number;
  temperatureC?: number;
  bpSystolic?: number;
  bpDiastolic?: number;
  respiratoryRate?: number;
  spo2?: number;
  weightGram?: number;
  heightMm?: number;
  headCircumferenceMm?: number;
  urineProtein?: UrineProtein;
  fundalHeightMm?: number;
  abdominalGirthMm?: number;
}

function hasAnyVitalSign(dto: IntakeVitalSignFields): boolean {
  return (
    dto.pulse !== undefined ||
    dto.temperatureC !== undefined ||
    dto.bpSystolic !== undefined ||
    dto.bpDiastolic !== undefined ||
    dto.respiratoryRate !== undefined ||
    dto.spo2 !== undefined ||
    dto.weightGram !== undefined ||
    dto.heightMm !== undefined ||
    dto.headCircumferenceMm !== undefined ||
    hasAntenatalMeasure(dto)
  );
}

const hasAntenatalMeasure = (dto: IntakeVitalSignFields): boolean => dto.urineProtein !== undefined || dto.fundalHeightMm !== undefined || dto.abdominalGirthMm !== undefined;

/** Số đo khám thai (#362) chỉ nhận ở lượt loại Sản phụ khoa. Vòng đầu (gói Nhi N1, #330) chỉ nhận ở lượt khám loại Nhi — chuyên khoa đã đóng dấu vào lượt khám lúc tiếp nhận. Vi phạm → 409 `SPECIALTY_NOT_ENABLED`. */
function assertSpecialtyMeasuresAllowed(encounterSpecialty: string, dto: IntakeVitalSignFields): void {
  const caps = specialtyCapabilities([encounterSpecialty]);
  if ((dto.headCircumferenceMm !== undefined && !caps.headCircumference) || (hasAntenatalMeasure(dto) && !caps.pregnancyEpisode)) {
    throw new SpecialtyNotEnabledError();
  }
}

/**
 * Điều phối use case Tiếp nhận (Sprint 3, REC-01→03) — check-in (từ lịch hẹn có sẵn), "Tiếp nhận
 * bệnh nhân" (tạo `encounter` trực tiếp, không qua `appointment` — khách đến thẳng phòng khám),
 * danh sách theo dõi trạng thái, sinh hiệu ban đầu. Đúng ranh giới `architecture.md`: module
 * `reception` KHÔNG sở hữu bảng `encounter` (đó là `encounter` module) — dùng
 * `AppointmentRepository`/`EncounterRepository` được export từ 2 module kia (xem
 * docs/DECISIONS.md quyết định kiến trúc "chia sẻ Repository giữa module trong 1 transaction").
 */
@Injectable()
export class ReceptionService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly appointmentRepository: AppointmentRepository,
    private readonly encounterRepository: EncounterRepository,
    private readonly vitalSignRepository: VitalSignRepository,
    private readonly encounterServiceItemRepository: EncounterServiceItemRepository,
    private readonly invoiceRepository: InvoiceRepository,
    private readonly paymentRepository: PaymentRepository,
    private readonly walletService: PatientWalletService,
    private readonly businessCodeService: BusinessCodeService,
    private readonly patientRepository: PatientRepository,
    private readonly branchSpecialties: PatientBirthHistoryRepository,
    private readonly careEpisodeRepository: CareEpisodeRepository,
    private readonly insuranceCardService: PatientInsuranceCardService,
    private readonly postpartumExamService: PostpartumExamService,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfig: ClinicConfigReaderPort,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
    @Inject(PARACLINICAL_PROGRESS_READER_PORT) private readonly paraclinicalProgress: ParaclinicalProgressReaderPort,
    @Inject(WORK_SHIFT_ASSIGNMENT_READER_PORT) private readonly workShiftAssignmentReader: WorkShiftAssignmentReaderPort,
    @Inject(MATERNITY_PACK_PORT) private readonly maternityPacks: MaternityPackPort,
  ) {}

  /**
   * "Ngừng cho tạo mới" cho hồ sơ đã gộp (S5-06, PAT-04, `.claude/docs/clinical-workflow.md` mục
   * Edge case) — gọi TRƯỚC khi tạo `encounter` ở cả `checkIn()`/`registerDirect()`. Không tồn tại
   * thì để FK violation ở bước tạo `encounter` xử lý tiếp (giữ nguyên hành vi cũ, 404 xuyên tenant).
   */
  private async assertPatientNotMerged(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<void> {
    const patient = await this.patientRepository.findById(tx, tenantId, patientId);
    if (patient?.mergedIntoId) {
      throw new PatientAlreadyMergedError();
    }
  }

  /**
   * Chuyên khoa đóng dấu vào lượt khám mới (#329, #359): lễ tân chọn thì phải là loại chi nhánh đang bật; không gửi thì máy chủ gợi ý theo tuổi (tại ngày khám) và
   * giới. Loại có hồ sơ thai kỳ thì tự gắn vào hồ sơ đang mở của người bệnh (bác sĩ gỡ được).
   */
  private async resolveSpecialty(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    patientId: string,
    requested: SpecialtyId | undefined,
    visitAt: Date,
  ): Promise<{ specialty: SpecialtyId; careEpisodeId: string | null }> {
    const enabled = await this.branchSpecialties.findEnabledSpecialties(tx, tenantId, branchId);
    if (requested !== undefined && !enabledSpecialtyIds(enabled).includes(requested)) throw new EncounterSpecialtyNotEnabledError();
    const patient = await this.patientRepository.findById(tx, tenantId, patientId);
    if (!patient) throw new NotFoundException();
    const ageYears = ageInYears(patient.dob.toISOString().slice(0, 10), getVietnamDateString(visitAt));
    const specialty = requested ?? suggestEncounterSpecialty(enabled, { ageYears, gender: patient.gender });
    if (specialty === null) throw new EncounterSpecialtyRequiredError();
    if (!specialtyCapabilities([specialty]).pregnancyEpisode) return { specialty, careEpisodeId: null };
    // Không có thai kỳ đang mở mà mới sinh trong 12 tuần thì là lượt khám sau sinh (#370).
    const visitOn = getVietnamDateString(visitAt);
    const episode = (await this.careEpisodeRepository.findOpen(tx, tenantId, patientId, 'PREGNANCY')) ?? (await this.careEpisodeRepository.findBirthSince(tx, tenantId, patientId, addDaysToDateString(visitOn, -POSTPARTUM_MAX_DAYS)!, visitOn));
    return { specialty, careEpisodeId: episode?.id ?? null };
  }

  /**
   * Điều phối Bác sĩ/Khoa lúc Tiếp nhận ("Hàng đợi ảo", #064) — dùng chung cho `checkIn()` VÀ
   * `registerDirect()`. Chọn "đích danh bác sĩ" (`routing.doctorId` có giá trị): server TỰ SUY
   * `departmentId` từ hồ sơ bác sĩ đó, KHÔNG tin `departmentId` client có thể gửi kèm cho nhánh này
   * (chặn client giả mạo gán sai Khoa hiển thị) — fallback Khoa mặc định nếu bác sĩ chưa gán Khoa
   * nào (không throw, vẫn tạo được lượt khám). Chọn "theo Khoa, chưa rõ bác sĩ"
   * (`routing.doctorId` vắng mặt): `doctorId=null`, `departmentId` lấy thẳng từ client (Zod đã ép
   * bắt buộc có `departmentId` trong trường hợp này — `intakeRoutingFieldsSchema.superRefine`).
   */
  private resolveRouting(tenantId: string, routing: { doctorId?: string; departmentId?: string }) {
    return resolveDoctorDepartmentRouting(this.doctorDirectory, tenantId, routing);
  }

  /**
   * Công tắc con "Chặn cả khi bác sĩ không có ca nào trong ngày" (09/10/2026) — chặn CỨNG khi tiếp nhận đích
   * danh một bác sĩ không có ca. Chọn "theo Khoa" (chưa rõ bác sĩ) thì không có gì để kiểm. Gọi NGOÀI transaction.
   */
  private async assertDoctorHasShift(tenantId: string, branchId: string, doctorId: string | null, date: string): Promise<void> {
    if (!doctorId) return;
    if (await this.workShiftAssignmentReader.isDoctorBookingBlockedForNoShift(tenantId, branchId, doctorId, date)) {
      throw new DoctorNoShiftOnDateError();
    }
  }

  /**
   * `dto.patientId` đã resolve xong ở web TRƯỚC khi gọi (chọn từ danh sách trùng SĐT, tìm kiếm,
   * hoặc `POST /patients` tạo mới riêng — xem docs/DECISIONS.md). Atomic trong 1 transaction: tạo
   * `encounter` + cập nhật `appointment.status→CONVERTED` + gắn `patientId` — lỗi ở bước nào cũng
   * rollback toàn bộ (kể cả dòng `encounter` vừa tạo), không có trạng thái nửa vời.
   */
  async checkIn(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, dto: CheckInRequest, meta: RequestMeta): Promise<EncounterSummary> {
    // `DoctorDirectoryPort` tự mở transaction RIÊNG (adapter chỉ nhận `tenantId`, không có `tx`
    // của caller) — resolve TRƯỚC khi vào transaction chính bên dưới để tránh $transaction lồng
    // nhau (đúng nguyên tắc "không dùng port cho phần cần atomic cùng check-in", docs/DECISIONS.md).
    const routing = await this.resolveRouting(tenantId, dto);
    await this.assertDoctorHasShift(tenantId, branchId, routing.doctorId, getVietnamDateString());
    // "Áp dụng BHYT" (#243) — port mở transaction riêng nên ĐỌC TRƯỚC transaction chính.
    const insuranceEnabled = await this.clinicConfig.getInsuranceEnabled(tenantId);

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const appointment = await this.appointmentRepository.findById(tx, tenantId, branchId, dto.appointmentId);
      // Cùng triết lý 404 (không 403) khi ngoài scope personal — .claude/docs/multi-tenancy.md.
      if (!appointment || (dataScope === 'personal' && appointment.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      if (appointment.status !== 'SCHEDULED') {
        throw new AppointmentNotCancellableError();
      }
      await this.assertPatientNotMerged(tx, tenantId, dto.patientId);
      const insuranceSnapshot = await this.insuranceCardService.buildEncounterSnapshot(tx, tenantId, dto.patientId, dto.insuranceCardId, insuranceEnabled);

      const created = await this.createEncounterAndConvert(tx, tenantId, branchId, actorId, {
        insuranceSnapshot,
        ...(await this.resolveSpecialty(tx, tenantId, branchId, dto.patientId, dto.specialty, new Date())),
        appointmentId: appointment.id,
        doctorId: routing.doctorId,
        departmentId: routing.departmentId,
        patientId: dto.patientId,
        appointmentVersion: dto.version,
        chiefComplaint: dto.chiefComplaint ?? appointment.reason,
        patientSourceCode: dto.patientSourceCode ?? null,
        receptionTypeCode: dto.receptionTypeCode,
        examFormCode: dto.examFormCode,
        isPriority: dto.isPriority,
        priorityReasonCode: dto.priorityReasonCode ?? null,
        allowsDeferredPayment: dto.allowsDeferredPayment,
        meta,
      });
      await this.encounterServiceItemRepository.createMany(tx, tenantId, actorId, created.id, mapServiceItems(dto.services));
      await this.createInvoiceForEncounter(tx, tenantId, actorId, created.id, dto.patientId, dto.services, meta);
      if (hasAnyVitalSign(dto)) {
        assertSpecialtyMeasuresAllowed(created.specialty, dto);
        await this.createIntakeVitalSign(tx, tenantId, actorId, created.id, dto, meta);
      }
      return toEncounterSummary(created);
    });
  }

  /**
   * "Tiếp nhận bệnh nhân" (`POST /reception/direct`) — khách đến thẳng phòng khám, KHÔNG qua đặt
   * lịch trước, KHÔNG tạo/đụng `appointment`. Đơn giản hơn nhiều so với `checkIn()`: chỉ tạo
   * thẳng `encounter` với `appointmentId=null`, không có bước cập nhật `appointment` nào để rollback
   * kèm theo — 1 lệnh `create`, thất bại thì tự rollback nguyên transaction.
   */
  async registerDirect(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, dto: RegisterReceptionRequest, meta: RequestMeta): Promise<EncounterSummary> {
    // Resolve routing TRƯỚC transaction chính — cùng lý do đã ghi ở checkIn().
    const routing = await this.resolveRouting(tenantId, dto);
    if (dataScope === 'personal' && routing.doctorId !== actorId) {
      throw new ForbiddenException({ code: 'PERMISSION_SCOPE_DENIED', message: 'Vai trò của bạn chỉ tiếp nhận được bệnh nhân cho chính mình. Chọn bác sĩ khám là bạn rồi thử lại.' });
    }
    await this.assertDoctorHasShift(tenantId, branchId, routing.doctorId, getVietnamDateString(new Date(dto.checkedInAt)));
    // "Áp dụng BHYT" (#243) — port mở transaction riêng nên ĐỌC TRƯỚC transaction chính.
    const insuranceEnabled = await this.clinicConfig.getInsuranceEnabled(tenantId);

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.assertPatientNotMerged(tx, tenantId, dto.patientId);
      const insuranceSnapshot = await this.insuranceCardService.buildEncounterSnapshot(tx, tenantId, dto.patientId, dto.insuranceCardId, insuranceEnabled);

      const stamp = await this.resolveSpecialty(tx, tenantId, branchId, dto.patientId, dto.specialty, new Date(dto.checkedInAt));
      const encounterNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'ENCOUNTER', new Date());

      let created: Encounter;
      try {
        created = await this.encounterRepository.create(tx, tenantId, branchId, actorId, {
          encounterNo,
          ...stamp,
          patientId: dto.patientId,
          doctorId: routing.doctorId,
          departmentId: routing.departmentId,
          appointmentId: null,
          checkedInAt: new Date(dto.checkedInAt),
          chiefComplaint: dto.chiefComplaint ?? null,
          insuranceSnapshot,
          patientSourceCode: dto.patientSourceCode ?? null,
          receptionTypeCode: dto.receptionTypeCode,
          examFormCode: dto.examFormCode,
          isPriority: dto.isPriority,
          priorityReasonCode: dto.priorityReasonCode ?? null,
          allowsDeferredPayment: dto.allowsDeferredPayment,
        });
      } catch (err) {
        if (isForeignKeyViolation(err)) {
          // patientId/doctorId không tồn tại/thuộc tenant khác — cùng triết lý 404 xuyên tenant.
          throw new NotFoundException();
        }
        throw err;
      }

      await this.encounterServiceItemRepository.createMany(tx, tenantId, actorId, created.id, mapServiceItems(dto.services));
      await this.createInvoiceForEncounter(tx, tenantId, actorId, created.id, dto.patientId, dto.services, meta);

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'encounter.registered_direct',
        entityType: 'encounter',
        entityId: created.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      if (hasAnyVitalSign(dto)) {
        assertSpecialtyMeasuresAllowed(created.specialty, dto);
        await this.createIntakeVitalSign(tx, tenantId, actorId, created.id, dto, meta);
      }

      return toEncounterSummary(created);
    });
  }

  /**
   * Sinh hiệu nhập CÙNG LÚC tiếp nhận (cả 2 luồng `checkIn()`/`registerDirect()`) — tuỳ chọn,
   * thiếu thì bác sĩ tự bổ sung sau ở form phiếu khám qua endpoint `recordVitalSigns()` riêng
   * (`docs/DECISIONS.md` #044). KHÔNG tính `warnings` ở đây (REC-03 chỉ áp cho endpoint bổ sung
   * sau — nhập lúc tiếp nhận không cần bước xem cảnh báo riêng, tránh làm phức tạp biểu mẫu).
   */
  private async createIntakeVitalSign(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    encounterId: string,
    dto: IntakeVitalSignFields,
    meta: RequestMeta,
  ): Promise<void> {
    const created = await this.vitalSignRepository.create(tx, tenantId, actorId, {
      encounterId,
      pulse: dto.pulse ?? null,
      temperatureDeciC: dto.temperatureC !== undefined ? Math.round(dto.temperatureC * TEMPERATURE_DECI_PER_CELSIUS) : null,
      bpSystolic: dto.bpSystolic ?? null,
      bpDiastolic: dto.bpDiastolic ?? null,
      respiratoryRate: dto.respiratoryRate ?? null,
      spo2: dto.spo2 ?? null,
      weightGram: dto.weightGram ?? null,
      heightMm: dto.heightMm ?? null,
      headCircumferenceMm: dto.headCircumferenceMm ?? null,
      urineProtein: dto.urineProtein ?? null,
      fundalHeightMm: dto.fundalHeightMm ?? null,
      abdominalGirthMm: dto.abdominalGirthMm ?? null,
      measuredAt: new Date(),
    });
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'vital_sign.created',
      entityType: 'vital_sign',
      entityId: created.id,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  /**
   * Thu ngân cơ bản (Sprint 5/6, BIL-01) — tự động tạo phiếu thu ngay lúc tiếp nhận, dùng chung
   * cho cả `checkIn()`/`registerDirect()`. Đọc lại các dòng `encounter_service_item` VỪA tạo
   * (`createMany()` không trả về bản ghi) rồi giao cho `InvoiceRepository` tính tổng + snapshot
   * (`docs/DECISIONS.md` #080 — chỉ tính dòng có giá). Không tạo gì nếu không có dòng nào có giá
   * (không có gì để thu, không chặn hàng đợi khám).
   *
   * Ví tạm ứng — NGAY SAU KHI phiếu thu tạo xong, thử cấn trừ tự động (chỉ khi bệnh nhân có ví
   * ACTIVE VÀ số dư ĐỦ 100%, đúng quyết định đã chốt — không tự động khi thiếu, để lại cho thu
   * ngân xử lý ở màn thanh toán). Đủ tiền → trừ ví + đánh dấu PAID ngay, bệnh nhân vào thẳng hàng
   * đợi khám không qua quầy. Không đủ/không có ví → bỏ qua, phiếu giữ nguyên UNPAID như trước đây.
   */
  private async createInvoiceForEncounter(tx: Prisma.TransactionClient, tenantId: string, actorId: string, encounterId: string, patientId: string, services: EncounterServiceItemInput[], meta: RequestMeta): Promise<void> {
    const serviceItems = await this.encounterServiceItemRepository.findByEncounterId(tx, tenantId, encounterId);
    // Gói thai sản (#369): dịch vụ còn lượt thì trừ lượt, không lên hoá đơn. `createMany` không trả id nên ghép lý do thu lẻ theo loại khám và loại giá.
    const priceKey = (i: { examTypeCode: string; priceTypeCode?: string | null; unitCode?: string | null }) => [i.examTypeCode, i.priceTypeCode ?? '', i.unitCode ?? ''].join('|');
    const optOut = new Map(services.map((s) => [priceKey(s), s.packOptOutReason]));
    const covered = await this.maternityPacks.cover(
      tx,
      { tenantId, encounterId, patientId, actorId, ip: meta.ip, userAgent: meta.userAgent },
      serviceItems.map((i) => ({
        source: 'SERVICE_ITEM' as const,
        sourceId: i.id,
        kind: 'EXAM_TYPE' as const,
        ref: i.examTypeCode,
        quantity: i.quantity,
        listPrice: i.examTypePrice === null ? null : Number(i.examTypePrice),
        optOutReason: optOut.get(priceKey(i)),
      })),
    );
    const invoice = await this.invoiceRepository.createFromServiceItems(tx, tenantId, actorId, encounterId, serviceItems.filter((i) => !covered.has(i.id)));
    if (!invoice) {
      return;
    }
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'invoice.created',
      entityType: 'invoice',
      entityId: invoice.id,
      afterJson: { invoiceNo: invoice.invoiceNo, totalAmount: invoice.totalAmount.toString() },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    const wallet = await this.walletService.tryGetActiveWallet(tx, tenantId, patientId);
    if (!wallet || wallet.balance < invoice.totalAmount) {
      return;
    }
    await this.walletService.deduct(tx, tenantId, actorId, patientId, invoice.totalAmount, invoice.id, meta);
    const paidAt = new Date();
    const count = await this.invoiceRepository.markPaid(tx, tenantId, invoice.id, invoice.version, actorId);
    if (count === 0) {
      // Không nên xảy ra (phiếu vừa tạo trong CÙNG transaction, chưa ai khác chạm tới) — nhưng nếu
      // có thì để invoice giữ nguyên UNPAID, KHÔNG rollback cả lượt tiếp nhận vì lý do phụ này.
      return;
    }
    await this.paymentRepository.createMany(tx, tenantId, actorId, invoice.id, [{ method: 'WALLET', amount: invoice.totalAmount, cashAccountId: null }], paidAt);
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'invoice.paid',
      entityType: 'invoice',
      entityId: invoice.id,
      afterJson: { method: 'WALLET', amount: invoice.totalAmount.toString(), auto: true },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  /**
   * Phần dùng chung giữa `checkIn()` (từ lịch hẹn có sẵn) và `walkIn()` (vừa tạo lịch xong) — tạo
   * `encounter` rồi chuyển `appointment` sang `CONVERTED`, ghi 2 dòng audit. Cả hai caller đều đã
   * mở transaction riêng và biết chắc `appointment` đang `SCHEDULED` (walkIn: vừa tạo, luôn đúng;
   * checkIn: đã kiểm tra trước khi gọi).
   */
  private async createEncounterAndConvert(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    actorId: string,
    params: {
      /** Bản chụp thẻ BHYT (S2-04, #243) — dựng sẵn trong transaction của caller. */
      insuranceSnapshot: StoredInsuranceSnapshot;
      specialty: SpecialtyId;
      careEpisodeId: string | null;
      appointmentId: string;
      doctorId: string | null;
      departmentId: string;
      patientId: string;
      appointmentVersion: number;
      chiefComplaint: string | null;
      patientSourceCode: string | null;
      receptionTypeCode: string;
      examFormCode: string;
      isPriority: boolean;
      priorityReasonCode: string | null;
      allowsDeferredPayment: boolean;
      meta: RequestMeta;
    },
  ): Promise<Encounter> {
    const encounterNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'ENCOUNTER', new Date());

    let created: Encounter;
    try {
      created = await this.encounterRepository.create(tx, tenantId, branchId, actorId, {
        encounterNo,
        specialty: params.specialty,
        careEpisodeId: params.careEpisodeId,
        patientId: params.patientId,
        doctorId: params.doctorId,
        departmentId: params.departmentId,
        appointmentId: params.appointmentId,
        checkedInAt: new Date(),
        chiefComplaint: params.chiefComplaint,
        insuranceSnapshot: params.insuranceSnapshot,
        patientSourceCode: params.patientSourceCode,
        // Trước đây bị BỎ SÓT (bug phát hiện thật lúc chạm lại hàm này cho #064) — checkIn() từ
        // lịch hẹn có sẵn không lưu 4 trường "Thông tin tiếp nhận" dù registerDirect() (Tiếp nhận
        // trực tiếp) đã lưu đúng từ #052. Sửa cùng lúc. "Chỉ định dịch vụ khám" tách riêng thành
        // encounter_service_item, tạo ở caller sau khi có created.id (docs/DECISIONS.md #080).
        receptionTypeCode: params.receptionTypeCode,
        examFormCode: params.examFormCode,
        isPriority: params.isPriority,
        priorityReasonCode: params.priorityReasonCode,
        allowsDeferredPayment: params.allowsDeferredPayment,
      });
    } catch (err) {
      if (isUniqueConstraintViolation(err)) {
        throw new EncounterAlreadyExistsError();
      }
      if (isForeignKeyViolation(err)) {
        // patientId không tồn tại/thuộc tenant khác — cùng triết lý 404 xuyên tenant.
        throw new NotFoundException();
      }
      throw err;
    }

    const checkinCount = await this.appointmentRepository.checkin(
      tx,
      tenantId,
      params.appointmentId,
      params.patientId,
      params.appointmentVersion,
      actorId,
    );
    if (checkinCount === 0) {
      // Ném lỗi ở đây rollback CẢ transaction (Prisma $transaction) — dòng encounter vừa tạo ở
      // trên cũng bị huỷ theo, không để lại encounter mồ côi khi appointment version lệch.
      throw new ConcurrentModificationError();
    }

    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'appointment.checked_in',
      entityType: 'appointment',
      entityId: params.appointmentId,
      ip: params.meta.ip,
      userAgent: params.meta.userAgent,
    });
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'encounter.checked_in',
      entityType: 'encounter',
      entityId: created.id,
      ip: params.meta.ip,
      userAgent: params.meta.userAgent,
    });

    return created;
  }

  /**
   * Danh sách Tiếp nhận — CHỈ encounter (đã có mặt), theo dõi trạng thái trong ngày (`date`, mặc
   * định "hôm nay" giờ Việt Nam). KHÔNG gồm lịch hẹn `SCHEDULED` chưa check-in — xem
   * `packages/shared/src/encounter.ts` (`receptionListItemSchema`). `doctorIdFilter` — trang
   * "Hàng đợi khám" lọc theo 1 bác sĩ cụ thể; chỉ áp dụng khi scope `global` (scope `personal`
   * luôn tự ép về chính actor, bỏ qua tham số này — bác sĩ không thể lọc xem người khác).
   * `includeDepartmentPool` ("Hàng đợi ảo", #064) — cờ TƯỜNG MINH do client gửi: khi `true` VÀ có
   * `doctorId` hiệu lực, gộp thêm "hàng chờ chung Khoa của doctorId đó" vào cùng kết quả. Mặc định
   * `false` — "Danh sách tiếp nhận" (lễ tân, không truyền cờ này) giữ nguyên hành vi cũ tuyệt đối.
   */
  async listReceptions(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    date?: string,
    doctorIdFilter?: string,
    includeDepartmentPool?: boolean,
    queueView?: boolean,
    paging?: { tab?: ReceptionListTab; q?: string; limit?: number; cursor?: string },
  ): Promise<ReceptionListResponse> {
    const targetDate = date ?? getVietnamDateString();
    const dayRange = vietnamDayRange(targetDate);
    const doctorId = dataScope === 'personal' ? actorId : doctorIdFilter;

    // Resolve TRƯỚC transaction chính — cùng lý do đã ghi ở checkIn()/registerDirect() (port tự mở
    // transaction riêng, tránh $transaction lồng nhau).
    const poolDepartmentId =
      includeDepartmentPool && doctorId ? ((await this.doctorDirectory.getDoctorDepartmentId(tenantId, doctorId)) ?? undefined) : undefined;
    // "Áp dụng BHYT" (#243) — tắt thì danh sách không mang nhãn BHYT nào; đọc ngoài transaction (port tự mở transaction riêng).
    const insuranceEnabled = await this.clinicConfig.getInsuranceEnabled(tenantId);

    const { encounters, pregnancies, urgent } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rows = await this.encounterRepository.listForDay(tx, tenantId, branchId, {
        dayStart: dayRange.startUtc,
        dayEnd: dayRange.endUtc,
        doctorId,
        poolDepartmentId,
        requirePaymentCleared: queueView,
      });
      // Nhãn thai kỳ (#361) theo người bệnh, chung cả công ty; tuổi thai tính ở ngày đang xem.
      const open = await this.careEpisodeRepository.listOpenPregnancies(tx, tenantId, rows.map((r) => r.patientId));
      const urgent = await this.postpartumExamService.findUrgentVisits(tx, tenantId, rows.map((r) => r.id), actorId);
      return { encounters: rows, urgent, pregnancies: new Map(open.map((p) => [p.patientId, toPregnancyTag({ ...p, dueDate: p.dueDate?.toISOString().slice(0, 10) ?? null }, targetDate)])) };
    });

    // Resolve tên "Người tiếp nhận" SAU transaction đọc chính — `DoctorDirectoryPort` tự mở
    // transaction riêng (cùng nguyên tắc đã áp dụng cho routing ở checkIn()/registerDirect()).
    const receivedByNames = await this.doctorDirectory.getUserFullNames(tenantId, encounters.map((e) => e.createdBy));
    // Tiến độ cận lâm sàng (#221) — port tự mở transaction riêng, cùng nguyên tắc trên.
    const progress = await this.paraclinicalProgress.getProgressForDay(tenantId, branchId, dayRange.startUtc, dayRange.endUtc);

    const items: ReceptionListItem[] = encounters.map((e) => ({
      encounterId: e.id,
      encounterNo: e.encounterNo,
      appointmentId: e.appointmentId,
      patientId: e.patientId,
      patientCode: e.patient.patientCode,
      fullName: e.patient.fullName,
      dob: e.patient.dob.toISOString().slice(0, 10),
      phone: e.patient.phone,
      doctorId: e.doctorId,
      departmentId: e.departmentId,
      isPriority: e.isPriority,
      chiefComplaint: e.chiefComplaint,
      receivedByName: receivedByNames.get(e.createdBy) ?? null,
      status: e.status,
      invoiceStatus: e.invoice?.status ?? null,
      checkedInAt: e.checkedInAt.toISOString(),
      startedAt: e.startedAt?.toISOString() ?? null,
      completedAt: e.completedAt?.toISOString() ?? null,
      paraclinicalPendingCount: progress.get(e.id)?.pendingCount ?? 0,
      paraclinicalUnseenResultCount: progress.get(e.id)?.unseenResultCount ?? 0,
      insurance: this.insuranceCardService.toBadge(e.insuranceSnapshot, insuranceEnabled),
      pregnancy: pregnancies.get(e.patientId) ?? null,
      needsUrgentVisit: urgent.has(e.id),
      version: e.version,
    }));

    // Số liệu CẢ NGÀY tính một lần ở đây (docs/DECISIONS.md #251) — web không đếm lại trên các dòng đã tải. `counts` KHÔNG áp tab/từ khoá (thẻ KPI); `tabCounts` áp từ khoá (số trên tab khớp từ khoá).
    const counts = computeReceptionDayCounts(items);
    const doctorIdsWithEncounters = [...new Set(items.filter((i) => i.doctorId !== null && i.status !== 'CANCELLED' && i.status !== 'NO_SHOW').map((i) => i.doctorId as string))];
    const searched = items.filter((i) => matchesReceptionSearch(i, paging?.q));
    const tabCounts = computeReceptionTabCounts(searched);
    const tabbed = searched.filter((i) => matchesReceptionTab(i, paging?.tab ?? 'ALL'));

    if (paging?.limit === undefined) {
      // Không phân trang (Hàng đợi khám của bác sĩ, form Tiếp nhận, xuất Excel, bảng "Tải theo Bác sĩ" với `tab=ACTIVE`): trả toàn bộ phần đã lọc như trước.
      return { items: tabbed, counts, tabCounts, nextCursor: null, doctorIdsWithEncounters };
    }
    const cursor = paging.cursor ? decodeKeysetCursor(paging.cursor) : null;
    if (paging.cursor && !cursor) throw new BadRequestException('Con trỏ phân trang không hợp lệ.');
    // Sắp lại bằng CHÍNH khoá của con trỏ (`checkedInAt` ISO, `encounterId`) — thứ tự do Postgres trả (micro-giây) có thể lệch khoá này khi hai lượt khám cùng một mili-giây.
    const ordered = [...tabbed].sort((a, b) => (a.checkedInAt === b.checkedInAt ? (a.encounterId < b.encounterId ? -1 : a.encounterId > b.encounterId ? 1 : 0) : a.checkedInAt < b.checkedInAt ? -1 : 1));
    const { page, nextCursor } = pageAfterCursor(ordered, (i) => ({ sortKey: i.checkedInAt, id: i.encounterId }), { limit: paging.limit, cursor });
    return { items: page, counts, tabCounts, nextCursor, doctorIdsWithEncounters };
  }

  /** Chấm số ở menu "Hàng đợi khám" (#221) — số bệnh nhân đang khám của CHÍNH bác sĩ có kết quả cận lâm sàng mới chưa xem. */
  async countDoctorUnseenResults(tenantId: string, branchId: string, actorId: string): Promise<{ patientCount: number }> {
    return { patientCount: await this.paraclinicalProgress.countEncountersWithUnseenResults(tenantId, branchId, actorId) };
  }

  /**
   * "Xuất Excel" Bệnh nhân trong ngày (`ReceptionExportService`) — LUÔN toàn bộ trong ngày, bỏ qua
   * tab/tìm kiếm đang chọn trên màn hình (chốt qua AskUserQuestion, không truyền `doctorIdFilter`).
   * Resolve kèm tên bác sĩ + tên Khoa/Phòng cho đúng cột "Bác sĩ/Khoa phụ trách" như bảng hiển thị.
   */
  async getReceptionListForExport(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    date?: string,
  ): Promise<{ targetDate: string; items: ReceptionListItem[]; doctorNameById: Map<string, string>; departmentNameById: Map<string, string> }> {
    const targetDate = date ?? getVietnamDateString();
    const { items } = await this.listReceptions(tenantId, branchId, actorId, dataScope, targetDate);

    const doctorIds = [...new Set(items.map((i) => i.doctorId).filter((id): id is string => id !== null))];
    const [doctorNameById, departmentNameById] = await Promise.all([
      this.doctorDirectory.getUserFullNames(tenantId, doctorIds),
      this.doctorDirectory.getDepartmentNames(tenantId),
    ]);

    return { targetDate, items, doctorNameById, departmentNameById };
  }

  async recordReceptionListExportAudit(tenantId: string, actorId: string, date: string, meta: RequestMeta): Promise<void> {
    await this.unitOfWork.runInTenantScope(tenantId, (tx) =>
      writeAuditLog(tx, tenantId, {
        actorId,
        action: 'reception_list.exported',
        entityType: 'reception_list_export',
        entityId: tenantId,
        afterJson: { date },
        ip: meta.ip,
        userAgent: meta.userAgent,
      }),
    );
  }

  /**
   * REC-02/03 — luôn cho lưu (kể cả không chỉ số nào trong ngưỡng), `warnings` chỉ để hiển thị
   * cảnh báo phía web, không bao giờ chặn. `temperatureC` (độ C thập phân, web-facing) quy đổi
   * sang `temperature_deci_c` (DB) ở đây — xem `packages/shared/src/encounter.ts`.
   */
  async recordVitalSigns(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    encounterId: string,
    dto: RecordVitalSignRequest,
    meta: RequestMeta,
  ): Promise<VitalSignResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const encounter = await this.encounterRepository.findByIdWithPatientDob(tx, tenantId, branchId, encounterId);
      if (!encounter || (dataScope === 'personal' && encounter.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      if (encounter.status !== 'CHECKED_IN' && encounter.status !== 'IN_CONSULTATION') {
        throw new EncounterNotCheckedInError();
      }

      assertSpecialtyMeasuresAllowed(encounter.specialty, dto);
      const temperatureDeciC = dto.temperatureC !== undefined ? Math.round(dto.temperatureC * TEMPERATURE_DECI_PER_CELSIUS) : null;
      const measuredAt = new Date();

      const created: VitalSign = await this.vitalSignRepository.create(tx, tenantId, actorId, {
        encounterId,
        pulse: dto.pulse ?? null,
        temperatureDeciC,
        bpSystolic: dto.bpSystolic ?? null,
        bpDiastolic: dto.bpDiastolic ?? null,
        respiratoryRate: dto.respiratoryRate ?? null,
        spo2: dto.spo2 ?? null,
        weightGram: dto.weightGram ?? null,
        heightMm: dto.heightMm ?? null,
        headCircumferenceMm: dto.headCircumferenceMm ?? null,
        urineProtein: dto.urineProtein ?? null,
        fundalHeightMm: dto.fundalHeightMm ?? null,
        abdominalGirthMm: dto.abdominalGirthMm ?? null,
        measuredAt,
      });

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'vital_sign.created',
        entityType: 'vital_sign',
        entityId: created.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      // Cân nặng trước mang thai nằm ở hồ sơ thai kỳ; lượt chưa gắn hồ sơ thì không có chỗ lưu.
      if (dto.prePregnancyWeightGram !== undefined) {
        if (encounter.careEpisodeId === null) throw new AntenatalExamNotApplicableError();
        await this.careEpisodeRepository.setPrePregnancyWeight(tx, tenantId, encounter.careEpisodeId, actorId, dto.prePregnancyWeightGram);
      }

      const ageYears = calculateAgeYears(encounter.patient.dob.toISOString().slice(0, 10), measuredAt);
      const warnings = evaluateVitalSignWarnings(
        {
          pulse: dto.pulse,
          temperatureC: dto.temperatureC,
          bpSystolic: dto.bpSystolic,
          bpDiastolic: dto.bpDiastolic,
          respiratoryRate: dto.respiratoryRate,
          spo2: dto.spo2,
          weightGram: dto.weightGram,
          heightMm: dto.heightMm,
        },
        ageYears,
      );

      return this.toVitalSignResponse(created, warnings);
    });
  }

  private toVitalSignResponse(vitalSign: VitalSign, warnings: VitalSignWarning[]): VitalSignResponse {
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
}
