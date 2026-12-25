import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Appointment } from '@prisma/client';
import {
  AppointmentAllDayInvalidError,
  AppointmentAllDayNotEditableError,
  AppointmentDoctorOnLeaveError,
  AppointmentDoctorRequiredError,
  AppointmentManagedByVaccinePackError,
  DoctorNoShiftOnDateError,
  AppointmentInvalidReferenceError,
  AppointmentInvalidTypeError,
  AppointmentNotCancellableError,
  AppointmentOutsideWorkShiftError,
  AppointmentSlotConflictError,
  CLINIC_CONFIG_READER_PORT,
  ConcurrentModificationError,
  DOCTOR_DIRECTORY_PORT,
  LEAVE_READER_PORT,
  REFERENCE_CATALOG_READER_PORT,
  SYSTEM_ACTOR_ID,
  WORK_SHIFT_ASSIGNMENT_READER_PORT,
  appointmentOverlapsLeaveWindow,
  getVietnamDateString,
  isAppointmentDetailRestricted,
  vietnamDayRange,
  vietnamDayStartUtc,
  type ClinicConfigReaderPort,
  type DoctorDirectoryPort,
  type LeaveReaderPort,
  type ReferenceCatalogReaderPort,
  type WorkShiftAssignmentReaderPort,
} from '@nexamed/core';
import {
  VACCINATION_APPOINTMENT_TYPE_CODE,
  type AppointmentPhoneLookupResponse,
  type AppointmentSummary,
  type CancelAppointmentRequest,
  type ClinicSettings,
  type CreateAppointmentRequest,
  type DataScope,
  type DoctorWorkShiftsForDateResponse,
  type EditAppointmentRequest,
  type ListAppointmentsQuery,
  type ListAppointmentsResponse,
  type ListDoctorsResponse,
  type MarkNoShowRequest,
  type RescheduleAppointmentRequest,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { BusinessCodeService } from '../clinic/business-code.service';
import type { RequestMeta } from '../../common/request-meta';
import { TenantModuleService } from '../tenant-module/tenant-module.service';
import { AppointmentRepository } from './appointment.repository';

/** Lịch Tiêm chủng cả ngày (#341 lát lịch hẹn): giữ chỗ cả ngày, không giờ, không bác sĩ. */
const ALL_DAY_MINUTES = 24 * 60;

/** Lịch tự đặt theo gói tiêm do hệ thống tạo lúc thu tiền — không thuộc "lịch do người khác tạo" (#323), ai xem được lịch hẹn đều xem được chi tiết. */
const creatorOf = (a: Pick<Appointment, 'source' | 'createdBy'>, actorId: string) => (a.source === 'vaccine_pack' ? actorId : a.createdBy);

const EXCLUSION_CONSTRAINT_NAME = 'appointment_doctor_slot_excl';

/**
 * Postgres exclusion-constraint violation (SQLSTATE 23P01, C2 trong docs/ERD.md) không nằm
 * trong bảng mã lỗi Prisma đã biết (P2002 unique, P2003 FK...) — Prisma Client trả về
 * `PrismaClientUnknownRequestError` (không phải `PrismaClientKnownRequestError` như trùng CCCD
 * ở patient module), message thô kèm nguyên văn lỗi Postgres. Xác nhận thật bằng cách chạy test
 * đặt lịch trùng khung giờ trong appointment-http.spec.ts trước khi viết điều kiện này — không
 * đoán mã lỗi từ tài liệu Prisma. Kiểm cả mã SQLSTATE lẫn tên constraint để không nhầm với lỗi
 * DB khác cũng rơi vào nhánh Unknown.
 */
function isExclusionViolation(err: unknown): boolean {
  return (
    err instanceof Prisma.PrismaClientUnknownRequestError &&
    err.message.includes('23P01') &&
    err.message.includes(EXCLUSION_CONSTRAINT_NAME)
  );
}

function isForeignKeyViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003';
}

/**
 * Điều phối use case lịch hẹn (S2-05, APP-01/02/03) — sinh lỗi nghiệp vụ từ vi phạm constraint
 * DB, ghi audit trong cùng transaction. Xem .claude/docs/coding-standards.md mục "Tầng trong API".
 */
@Injectable()
export class AppointmentService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly appointmentRepository: AppointmentRepository,
    private readonly businessCodeService: BusinessCodeService,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfigReader: ClinicConfigReaderPort,
    @Inject(WORK_SHIFT_ASSIGNMENT_READER_PORT) private readonly workShiftAssignmentReader: WorkShiftAssignmentReaderPort,
    @Inject(LEAVE_READER_PORT) private readonly leaveReader: LeaveReaderPort,
    @Inject(REFERENCE_CATALOG_READER_PORT) private readonly referenceCatalog: ReferenceCatalogReaderPort,
    private readonly tenantModules: TenantModuleService,
  ) {}

  /**
   * `GET /appointments/doctors` (S2-09) — chiếu tối thiểu, gắn quyền `appointment.read` (xem
   * docs/DECISIONS.md). Mở rộng (#054): kèm `currentRoomName` nếu bác sĩ đã chọn phòng làm việc
   * hôm nay — chỉ hiển thị, không ảnh hưởng việc chọn bác sĩ. Tenant chưa dùng mô hình nhiều
   * phòng thì `getTodayDoctorRoomAssignments` trả object rỗng, mọi `currentRoomName` là `null`.
   */
  async listDoctors(tenantId: string, branchId: string): Promise<ListDoctorsResponse> {
    const [doctors, roomAssignments] = await Promise.all([
      this.doctorDirectory.listActiveDoctors(tenantId, branchId),
      this.clinicConfigReader.getTodayDoctorRoomAssignments(tenantId, branchId),
    ]);
    return {
      items: doctors.map((d) => ({ ...d, currentRoomName: roomAssignments[d.id]?.roomName ?? null })),
    };
  }

  /** `GET /appointments/schedule-config` (S2-09) — cùng dữ liệu `GET /clinic-settings` nhưng gắn quyền `appointment.read`. */
  async getScheduleConfig(tenantId: string): Promise<ClinicSettings> {
    return this.clinicConfigReader.getScheduleConfig(tenantId) as Promise<ClinicSettings>;
  }

  /**
   * `GET /appointments/doctor-work-shifts?date=` ("Đăng ký ca làm việc" Giai đoạn 2) — chiếu tối
   * thiểu TỰ-PHỤC VỤ cho lưới Lịch hẹn (dải màu ca + gạch chéo ngoài ca theo cột bác sĩ), gắn quyền
   * `appointment.read` thay vì `work_shift_assignment.read` (chỉ clinic_admin mặc định) — đúng khuôn
   * `listDoctors()`/`getScheduleConfig()` ở trên, tránh lỗ hổng "lễ tân không có quyền đọc module
   * khác" đã gặp 2 lần (#030/#064). Chỉ trả bác sĩ CÓ ít nhất 1 ca đăng ký đúng ngày đó.
   */
  async getDoctorWorkShifts(tenantId: string, branchId: string, date: string): Promise<DoctorWorkShiftsForDateResponse> {
    const doctors = await this.doctorDirectory.listActiveDoctors(tenantId, branchId);
    const doctorIds = doctors.map((d) => d.id);
    const [byDoctorId, leaves] = await Promise.all([
      this.workShiftAssignmentReader.getWorkShiftsForUsersOnDate(tenantId, branchId, doctorIds, date),
      // "Đơn xin nghỉ" (#224): khung nghỉ chờ duyệt + đã duyệt trong ngày, đi cùng response để lưới Lịch
      // hẹn/picker Đặt lịch/Tiếp nhận dùng chung 1 request.
      this.leaveReader.getLeaveInRange(tenantId, branchId, doctorIds, date, date),
    ]);
    const leaveByDoctorId: DoctorWorkShiftsForDateResponse['leaveByDoctorId'] = {};
    for (const leave of leaves) {
      (leaveByDoctorId[leave.userId] ??= []).push({
        status: leave.status,
        startMinute: leave.startMinute,
        endMinute: leave.endMinute,
        isWholeDay: leave.isWholeDay,
        workShiftName: leave.workShiftName,
      });
    }
    return { byDoctorId, leaveByDoctorId };
  }

  /**
   * Tra cứu theo SĐT lúc đặt lịch (docs/DECISIONS.md #032) — tự điền Họ tên nếu SĐT đã từng đặt,
   * kèm số lần huỷ để phía web tự quyết định hiện cảnh báo spam (ngưỡng
   * `APPOINTMENT_SPAM_CANCELLED_THRESHOLD`, không chặn đặt lịch — chỉ cảnh báo).
   */
  async lookupByPhone(tenantId: string, branchId: string, phone: string): Promise<AppointmentPhoneLookupResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.appointmentRepository.findByPhone(tx, tenantId, branchId, phone));
  }

  async createAppointment(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    dto: CreateAppointmentRequest,
    meta: RequestMeta,
  ): Promise<AppointmentSummary> {
    // scope `personal` (doctor.appointment.create = personal, .claude/docs/security-audit.md):
    // chỉ tạo được lịch cho chính mình, không đặt hộ bác sĩ khác. scope `global`
    // (receptionist/clinic_admin) không bị giới hạn field này.
    if (dataScope === 'personal' && dto.doctorId !== actorId) {
      throw new ForbiddenException({
        code: 'PERMISSION_DENIED',
        message: dto.isAllDay ? 'Vai trò của bạn chỉ đặt được lịch cho chính mình, không đặt được lịch tiêm cả ngày.' : 'Chỉ có thể tạo lịch hẹn cho chính mình.',
      });
    }
    const allDay = dto.isAllDay === true;
    if (allDay) {
      // Lịch Tiêm chủng cả ngày (#341 lát lịch hẹn): không bác sĩ nên không kiểm ca/nghỉ; chỉ khi công ty bật gói Tiêm chủng.
      if (dto.doctorId || dto.appointmentTypeCode !== VACCINATION_APPOINTMENT_TYPE_CODE || !(await this.tenantModules.isEnabled(tenantId, 'vaccination'))) {
        throw new AppointmentAllDayInvalidError();
      }
    } else {
      if (!dto.doctorId) throw new AppointmentDoctorRequiredError();
      await this.assertWithinWorkShift(tenantId, branchId, dto.doctorId, dto.scheduledAt, dto.durationMinutes);
      await this.assertDoctorNotOnLeave(tenantId, branchId, dto.doctorId, dto.scheduledAt, dto.durationMinutes);
    }
    // Loại lịch hẹn (#339): port tự mở transaction nên kiểm TRƯỚC `runInTenantScope`; chỉ nhận mã đang hoạt động của danh mục (mục đã ẩn không chọn mới được).
    if (dto.appointmentTypeCode && !(await this.referenceCatalog.findActiveByCode(tenantId, 'APPOINTMENT_TYPE', dto.appointmentTypeCode))) {
      throw new AppointmentInvalidTypeError();
    }

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      // Mã đặt lịch cấp qua BusinessCodeService (docs/DECISIONS.md #114), loại mã
      // `APPOINTMENT_BOOKING` — cùng khuôn `patient_code` (PatientService.createPatient()).
      const bookingCode = await this.businessCodeService.generate(tx, tenantId, actorId, 'APPOINTMENT_BOOKING', new Date());

      let created: Appointment;
      try {
        created = await this.appointmentRepository.create(tx, tenantId, branchId, actorId, {
          bookingCode,
          fullName: dto.fullName,
          phone: dto.phone,
          reason: dto.reason ?? null,
          appointmentTypeCode: dto.appointmentTypeCode ?? null,
          doctorId: allDay ? null : (dto.doctorId ?? null),
          roomId: allDay ? null : (dto.roomId ?? null),
          // Cả ngày: chỉ lấy NGÀY (giờ Việt Nam) của `scheduledAt`, ghi 0h.
          scheduledAt: allDay ? vietnamDayStartUtc(getVietnamDateString(new Date(dto.scheduledAt))) : new Date(dto.scheduledAt),
          durationMinutes: allDay ? ALL_DAY_MINUTES : dto.durationMinutes,
          source: dto.source,
          isAllDay: allDay,
        });
      } catch (err) {
        if (isExclusionViolation(err)) {
          throw new AppointmentSlotConflictError();
        }
        if (isForeignKeyViolation(err)) {
          throw new AppointmentInvalidReferenceError();
        }
        throw err;
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'appointment.created',
        entityType: 'appointment',
        entityId: created.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return this.toSummary(created);
    });
  }

  async getAppointment(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string): Promise<AppointmentSummary> {
    const creatorScopeEnabled = await this.clinicConfigReader.getAppointmentCreatorScopeEnabled(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const appointment = await this.appointmentRepository.findById(tx, tenantId, branchId, id);
      if (!appointment || (dataScope === 'personal' && appointment.doctorId !== actorId)) {
        // Lịch hẹn của bác sĩ khác, ngoài scope `personal` của actor, coi như không tồn tại —
        // cùng triết lý 404 thay vì 403 khi xuyên tenant (.claude/docs/multi-tenancy.md).
        // Break-glass cho tình huống này CHƯA nối vào PermissionGuard: guard hiện chỉ escalate
        // break-glass khi scope=none (xem permission.guard.ts), không phải khi scope=personal
        // nhưng bản ghi ngoài phạm vi cá nhân — khác giới hạn đã ghi ở permission.guard.ts cho
        // `patient` (personal/department coi như global vì patient không có "chủ sở hữu"):
        // `appointment` CÓ chủ sở hữu rõ ràng (`doctor_id`) nên áp dụng lọc thật ở đây, chỉ chưa
        // nối break-glass cho riêng trường hợp bị lọc bởi ownership (không phải bị chặn permission
        // hoàn toàn) — để dành khi có yêu cầu nghiệp vụ cụ thể cần vượt qua tình huống này.
        throw new NotFoundException();
      }
      this.assertDetailAllowed(creatorScopeEnabled, dataScope, creatorOf(appointment, actorId), actorId);
      return this.toSummary(appointment);
    });
  }

  /**
   * "Mở lịch hẹn để Tiếp nhận" (#323): vai trò bị giới hạn (phạm vi `created`) vẫn phải tiếp nhận được bệnh nhân đến theo lịch do người khác tạo. Trả ĐỦ thông tin lịch (kể cả họ tên, SĐT)
   * và ghi nhật ký `appointment.revealed` — route gắn quyền `encounter.create`, không gắn `appointment.read`. Lịch của chi nhánh khác → 404 như mọi nơi khác.
   */
  async revealForCheckIn(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, meta: RequestMeta): Promise<AppointmentSummary> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const appointment = await this.appointmentRepository.findById(tx, tenantId, branchId, id);
      if (!appointment || (dataScope === 'personal' && appointment.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'appointment.revealed',
        entityType: 'appointment',
        entityId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return this.toSummary(appointment);
    });
  }

  async listAppointments(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    query: ListAppointmentsQuery,
  ): Promise<ListAppointmentsResponse> {
    const creatorScopeEnabled = await this.clinicConfigReader.getAppointmentCreatorScopeEnabled(tenantId);
    const page = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      // scope `personal`: ép lọc theo chính actor, bỏ qua `doctorId` client gửi lên nếu có —
      // không cho dò lịch của bác sĩ khác qua query param.
      const doctorId = dataScope === 'personal' ? actorId : query.doctorId;
      // `date` (S2-09, chế độ lưới): quy đổi biên ngày theo giờ Việt Nam, không cắt mốc theo UTC
      // server (CLAUDE.md) — xem packages/core/src/date/vietnam-day-range.ts.
      const dayRange = query.date ? vietnamDayRange(query.date) : null;
      const rows = await this.appointmentRepository.list(tx, tenantId, branchId, {
        cursor: query.cursor,
        take: query.limit + 1,
        doctorId,
        appointmentTypeCode: query.appointmentTypeCode,
        scheduledAtFrom: dayRange?.startUtc,
        scheduledAtTo: dayRange?.endUtc,
      });
      const hasMore = rows.length > query.limit;
      const items = hasMore ? rows.slice(0, query.limit) : rows;
      const lastItem = items[items.length - 1];
      const nextCursor = hasMore && lastItem ? lastItem.id : null;
      // Công tắc BẬT: tra tên người tạo cho cột "Người tạo" (một truy vấn cho cả trang).
      const creatorNames = creatorScopeEnabled ? await this.appointmentRepository.findUserNames(tx, tenantId, items.map((a) => a.createdBy)) : null;
      return { items, nextCursor, creatorNames };
    });
    // Đọc nghỉ NGOÀI transaction (adapter tự mở transaction riêng).
    const onLeaveIds = await this.findAppointmentsOnLeave(tenantId, branchId, page.items);
    return {
      items: page.items.map((a) =>
        this.toSummary(
          a,
          onLeaveIds.has(a.id),
          page.creatorNames
            ? { restricted: isAppointmentDetailRestricted({ creatorScopeEnabled, dataScope, createdBy: creatorOf(a, actorId), actorId }), name: page.creatorNames.get(a.createdBy) ?? null }
            : undefined,
        ),
      ),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * S2-06, APP-04 — huỷ lịch bắt buộc lý do, ghi audit. Chỉ huỷ được lịch còn `SCHEDULED`
   * (.claude/docs/clinical-workflow.md mục "Đặt lịch") — đã `CANCELLED`/`NO_SHOW`/`CONVERTED`
   * thì không huỷ lại được qua đường này.
   */
  async cancelAppointment(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: CancelAppointmentRequest,
    meta: RequestMeta,
  ): Promise<AppointmentSummary> {
    const creatorScopeEnabled = await this.clinicConfigReader.getAppointmentCreatorScopeEnabled(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.appointmentRepository.findById(tx, tenantId, branchId, id);
      // Cùng triết lý 404 (không phải 403) với getAppointment() — xem comment ở đó.
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      this.assertDetailAllowed(creatorScopeEnabled, dataScope, creatorOf(existing, actorId), actorId);
      if (existing.status !== 'SCHEDULED') {
        throw new AppointmentNotCancellableError();
      }

      const count = await this.appointmentRepository.cancel(tx, tenantId, id, dto.version, dto.cancelReason, actorId);
      if (count === 0) {
        throw new ConcurrentModificationError();
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'appointment.cancelled',
        entityType: 'appointment',
        entityId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const updated = await this.appointmentRepository.findById(tx, tenantId, branchId, id);
      if (!updated) {
        throw new NotFoundException();
      }
      return this.toSummary(updated);
    });
  }

  /**
   * Đánh dấu "Không đến" THỦ CÔNG (S5-07, APP-05) — dùng khi tenant tắt tự động đánh dấu
   * (`noShowAutoEnabled=false`). Cùng triết lý 404/409 với `cancelAppointment()`.
   */
  async markNoShow(tenantId: string, branchId: string, actorId: string, dataScope: DataScope, id: string, dto: MarkNoShowRequest, meta: RequestMeta): Promise<AppointmentSummary> {
    const creatorScopeEnabled = await this.clinicConfigReader.getAppointmentCreatorScopeEnabled(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.appointmentRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      this.assertDetailAllowed(creatorScopeEnabled, dataScope, creatorOf(existing, actorId), actorId);
      if (existing.status !== 'SCHEDULED') {
        throw new AppointmentNotCancellableError();
      }

      const count = await this.appointmentRepository.markNoShowManual(tx, tenantId, id, dto.version, actorId);
      if (count === 0) {
        throw new ConcurrentModificationError();
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'appointment.no_show',
        entityType: 'appointment',
        entityId: id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const updated = await this.appointmentRepository.findById(tx, tenantId, branchId, id);
      if (!updated) {
        throw new NotFoundException();
      }
      return this.toSummary(updated);
    });
  }

  /**
   * Sửa lịch hẹn TRONG NGÀY (khôi phục 2026-08-18, tồn tại song song với `rescheduleAppointment()`
   * bên dưới — chủ dự án yêu cầu 2 thao tác tách biệt: "Sửa lịch" đổi giờ/bác sĩ/phòng/thời lượng
   * TẠI CHỖ, cùng id, không đổi ngày; "Dời lịch" tạo lịch mới cho ngày khác). Cùng khuôn
   * `cancelAppointment()`: 404 khi ngoài tenant/scope, 409 khi không còn `SCHEDULED` hoặc version
   * lệch, bắt lỗi exclusion/FK giống `createAppointment()`.
   */
  async editAppointment(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: EditAppointmentRequest,
    meta: RequestMeta,
  ): Promise<AppointmentSummary> {
    if (dataScope === 'personal' && dto.doctorId !== actorId) {
      throw new ForbiddenException({
        code: 'PERMISSION_DENIED',
        message: 'Chỉ có thể sửa lịch hẹn cho chính mình.',
      });
    }
    // Lịch cả ngày không có giờ/bác sĩ để sửa (#341 lát lịch hẹn) — chặn TRƯỚC khi kiểm ca/nghỉ để báo đúng lỗi.
    const current = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.appointmentRepository.findById(tx, tenantId, branchId, id));
    if (current?.isAllDay) throw new AppointmentAllDayNotEditableError();
    await this.assertWithinWorkShift(tenantId, branchId, dto.doctorId, dto.scheduledAt, dto.durationMinutes);
    await this.assertDoctorNotOnLeave(tenantId, branchId, dto.doctorId, dto.scheduledAt, dto.durationMinutes);

    const creatorScopeEnabled = await this.clinicConfigReader.getAppointmentCreatorScopeEnabled(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.appointmentRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      this.assertDetailAllowed(creatorScopeEnabled, dataScope, existing.createdBy, actorId);
      if (existing.isAllDay) throw new AppointmentAllDayNotEditableError();
      if (existing.status !== 'SCHEDULED') {
        throw new AppointmentNotCancellableError();
      }

      let count: number;
      try {
        count = await this.appointmentRepository.updateDetails(
          tx,
          tenantId,
          id,
          dto.version,
          {
            doctorId: dto.doctorId,
            roomId: dto.roomId ?? null,
            scheduledAt: new Date(dto.scheduledAt),
            durationMinutes: dto.durationMinutes,
          },
          actorId,
        );
      } catch (err) {
        if (isExclusionViolation(err)) {
          throw new AppointmentSlotConflictError();
        }
        if (isForeignKeyViolation(err)) {
          throw new AppointmentInvalidReferenceError();
        }
        throw err;
      }
      if (count === 0) {
        throw new ConcurrentModificationError();
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'appointment.updated',
        entityType: 'appointment',
        entityId: id,
        beforeJson: { scheduledAt: existing.scheduledAt.toISOString(), doctorId: existing.doctorId },
        afterJson: { scheduledAt: dto.scheduledAt, doctorId: dto.doctorId },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const updated = await this.appointmentRepository.findById(tx, tenantId, branchId, id);
      if (!updated) {
        throw new NotFoundException();
      }
      return this.toSummary(updated);
    });
  }

  /**
   * Dời lịch hẹn (thay thế mô hình S2-09 "sửa tại chỗ" — yêu cầu chủ dự án 2026-08-18): lịch cũ
   * đánh dấu `RESCHEDULED` (giữ nguyên làm lịch sử, không sửa/xoá), tạo MỘT lịch hẹn mới cho
   * ngày/giờ đã chọn — kế thừa `fullName`/`phone`/`reason`/`roomId`/`durationMinutes`/`source` từ
   * lịch cũ (client chỉ gửi `doctorId`+`scheduledAt` mới). Cùng khuôn `cancelAppointment()`: 404
   * khi ngoài tenant/scope, 409 khi không còn `SCHEDULED` hoặc version lệch. Bắt lỗi exclusion/FK
   * giống hệt `createAppointment()` (lịch mới trùng giờ bác sĩ khác vẫn báo
   * `APPOINTMENT_SLOT_CONFLICT`, không có đường tắt bỏ qua constraint) — cả hai bước (đánh dấu +
   * tạo mới) chạy trong CÙNG transaction, lỗi ở bước tạo mới sẽ rollback luôn bước đánh dấu.
   */
  async rescheduleAppointment(
    tenantId: string,
    branchId: string,
    actorId: string,
    dataScope: DataScope,
    id: string,
    dto: RescheduleAppointmentRequest,
    meta: RequestMeta,
  ): Promise<AppointmentSummary> {
    // scope `personal`: không được dời lịch của mình sang cho bác sĩ khác — cùng điều kiện
    // `createAppointment()` (không đặt/không chuyển hộ bác sĩ khác).
    if (dataScope === 'personal' && dto.doctorId !== actorId) {
      throw new ForbiddenException({
        code: 'PERMISSION_DENIED',
        message: 'Chỉ có thể dời lịch hẹn cho chính mình.',
      });
    }
    // Đọc trước (ngoài transaction ghi) CHỈ để biết `durationMinutes` hiện có — lịch mới kế thừa
    // giá trị này (client không gửi), nên phải biết trước khi gọi `assertWithinWorkShift()` (không
    // gọi port — tự mở transaction riêng — từ BÊN TRONG transaction ghi đang mở, xem docstring
    // `assertWithinWorkShift()`). `existing` được đọc lại đầy đủ ngay dưới, trong transaction ghi
    // thật, nên race hiếm gặp (đổi status/version giữa 2 lần đọc) vẫn được optimistic lock chặn
    // đúng như trước — đọc thêm 1 lần chỉ tốn thêm 1 round-trip, không ảnh hưởng tính đúng đắn.
    const preview = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.appointmentRepository.findById(tx, tenantId, branchId, id));
    if (!preview || (dataScope === 'personal' && preview.doctorId !== actorId)) {
      throw new NotFoundException();
    }
    // Lịch cả ngày (#341 lát lịch hẹn): lịch theo gói dời bằng "Dời lịch tiêm" (đổi luôn ngày mũi); lịch đặt tay dời sang NGÀY khác, vẫn cả ngày, không bác sĩ.
    if (preview.source === 'vaccine_pack') throw new AppointmentManagedByVaccinePackError();
    const allDay = preview.isAllDay;
    if (allDay) {
      if (dto.doctorId) throw new AppointmentAllDayInvalidError();
    } else {
      if (!dto.doctorId) throw new AppointmentDoctorRequiredError();
      await this.assertWithinWorkShift(tenantId, branchId, dto.doctorId, dto.scheduledAt, preview.durationMinutes);
      await this.assertDoctorNotOnLeave(tenantId, branchId, dto.doctorId, dto.scheduledAt, preview.durationMinutes);
    }

    const creatorScopeEnabled = await this.clinicConfigReader.getAppointmentCreatorScopeEnabled(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.appointmentRepository.findById(tx, tenantId, branchId, id);
      if (!existing || (dataScope === 'personal' && existing.doctorId !== actorId)) {
        throw new NotFoundException();
      }
      this.assertDetailAllowed(creatorScopeEnabled, dataScope, existing.createdBy, actorId);
      if (existing.isAllDay !== allDay || existing.source === 'vaccine_pack') throw new ConcurrentModificationError();
      if (existing.status !== 'SCHEDULED') {
        throw new AppointmentNotCancellableError();
      }

      const supersededCount = await this.appointmentRepository.markRescheduled(tx, tenantId, id, dto.version, actorId);
      if (supersededCount === 0) {
        throw new ConcurrentModificationError();
      }

      const bookingCode = await this.businessCodeService.generate(tx, tenantId, actorId, 'APPOINTMENT_BOOKING', new Date());

      let created: Appointment;
      try {
        created = await this.appointmentRepository.create(tx, tenantId, branchId, actorId, {
          bookingCode,
          fullName: existing.fullName,
          phone: existing.phone,
          reason: existing.reason,
          appointmentTypeCode: existing.appointmentTypeCode,
          doctorId: allDay ? null : (dto.doctorId ?? null),
          roomId: existing.roomId,
          scheduledAt: allDay ? vietnamDayStartUtc(getVietnamDateString(new Date(dto.scheduledAt))) : new Date(dto.scheduledAt),
          durationMinutes: existing.durationMinutes,
          source: existing.source,
          isAllDay: allDay,
          rescheduledFromId: existing.id,
        });
      } catch (err) {
        if (isExclusionViolation(err)) {
          throw new AppointmentSlotConflictError();
        }
        if (isForeignKeyViolation(err)) {
          throw new AppointmentInvalidReferenceError();
        }
        throw err;
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'appointment.rescheduled',
        entityType: 'appointment',
        entityId: existing.id,
        beforeJson: { status: 'SCHEDULED', scheduledAt: existing.scheduledAt.toISOString(), doctorId: existing.doctorId },
        afterJson: { status: 'RESCHEDULED', newAppointmentId: created.id, scheduledAt: dto.scheduledAt, doctorId: dto.doctorId },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      return this.toSummary(created);
    });
  }

  /**
   * "Đăng ký ca làm việc" Giai đoạn 2 — chặn đặt/sửa/dời lịch ra ngoài ca bác sĩ đã đăng ký khi
   * `ClinicSettings.blockBookingOutsideWorkShiftEnabled=true`. Gọi port TRƯỚC khi mở
   * `unitOfWork.runInTenantScope()` của chính hàm gọi (không gọi port — tự mở transaction riêng —
   * TỪ BÊN TRONG một transaction khác đang mở, cùng nguyên tắc `DoctorAvailabilityService.setStatus()`
   * đã áp dụng cho `getDoctorAvailabilityPolicy()`). Bác sĩ CHƯA đăng ký ca nào cho đúng ngày đó
   * thì KHÔNG bị giới hạn gì thêm (chốt qua AskUserQuestion — tránh khoá cứng toàn bộ lịch hẹn
   * ngay khi mới bật tính năng lúc chưa ai kịp đăng ký đủ ca).
   */
  private async assertWithinWorkShift(tenantId: string, branchId: string, doctorId: string, scheduledAtIso: string, durationMinutes: number): Promise<void> {
    const blockEnabled = await this.clinicConfigReader.getBlockBookingOutsideWorkShiftEnabled(tenantId);
    if (!blockEnabled) return;

    const scheduledAt = new Date(scheduledAtIso);
    const date = getVietnamDateString(scheduledAt);
    const byDoctorId = await this.workShiftAssignmentReader.getWorkShiftsForUsersOnDate(tenantId, branchId, [doctorId], date);
    const shifts = byDoctorId[doctorId];
    if (!shifts || shifts.length === 0) {
      // Công tắc con "Chặn cả khi bác sĩ không có ca nào trong ngày" (09/10/2026).
      if (await this.workShiftAssignmentReader.isDoctorBookingBlockedForNoShift(tenantId, branchId, doctorId, date)) {
        throw new DoctorNoShiftOnDateError();
      }
      return;
    }

    const toMinutes = (hhmm: string) => {
      const [h, m] = hhmm.split(':').map(Number);
      return (h ?? 0) * 60 + (m ?? 0);
    };
    const startMin = (scheduledAt.getUTCHours() * 60 + scheduledAt.getUTCMinutes() + 7 * 60) % (24 * 60);
    const endMin = startMin + durationMinutes;
    const within = shifts.some((s) => startMin >= toMinutes(s.startTime) && endMin <= toMinutes(s.endTime));
    if (!within) {
      throw new AppointmentOutsideWorkShiftError();
    }
  }

  /**
   * "Đơn xin nghỉ" (#224) — chặn đặt/sửa/dời lịch vào khung bác sĩ đã được DUYỆT nghỉ. Khác
   * `assertWithinWorkShift`: LUÔN bật (không phụ thuộc công tắc "Chặn đặt lịch ngoài ca"), chỉ đơn
   * `APPROVED` chặn (đơn chờ duyệt chỉ hiện nhãn ở web). Gọi NGOÀI transaction, cùng lý do ở trên.
   */
  private async assertDoctorNotOnLeave(tenantId: string, branchId: string, doctorId: string, scheduledAtIso: string, durationMinutes: number): Promise<void> {
    const scheduledAt = new Date(scheduledAtIso);
    const date = getVietnamDateString(scheduledAt);
    const leaves = await this.leaveReader.getLeaveInRange(tenantId, branchId, [doctorId], date, date);
    const blocked = leaves.some(
      (l) => l.status === 'APPROVED' && appointmentOverlapsLeaveWindow(scheduledAt, durationMinutes, { startMinute: l.startMinute, endMinute: l.endMinute }),
    );
    if (blocked) {
      throw new AppointmentDoctorOnLeaveError();
    }
  }

  /**
   * Tập id lịch hẹn `SCHEDULED` đang nằm trong khung nghỉ ĐÃ DUYỆT của bác sĩ ("Cần xử lý", #224) —
   * tính lúc đọc, không lưu cột. Một lần đọc cho cả trang (khoảng ngày nhỏ nhất bao hết các lịch).
   */
  private async findAppointmentsOnLeave(tenantId: string, branchId: string, rows: Appointment[]): Promise<Set<string>> {
    const scheduled = rows.filter((a) => a.status === 'SCHEDULED');
    if (scheduled.length === 0) return new Set();
    const dates = scheduled.map((a) => getVietnamDateString(a.scheduledAt)).sort();
    const doctorIds = [...new Set(scheduled.flatMap((a) => (a.doctorId ? [a.doctorId] : [])))];
    if (doctorIds.length === 0) return new Set();
    const leaves = await this.leaveReader.getLeaveInRange(tenantId, branchId, doctorIds, dates[0] as string, dates[dates.length - 1] as string);
    const approved = leaves.filter((l) => l.status === 'APPROVED');
    if (approved.length === 0) return new Set();
    const result = new Set<string>();
    for (const a of scheduled) {
      const date = getVietnamDateString(a.scheduledAt);
      if (
        approved.some(
          (l) =>
            l.userId === a.doctorId &&
            l.date === date &&
            appointmentOverlapsLeaveWindow(a.scheduledAt, a.durationMinutes, { startMinute: l.startMinute, endMinute: l.endMinute }),
        )
      ) {
        result.add(a.id);
      }
    }
    return result;
  }

  /** Thao tác trên lịch do người khác tạo khi vai trò bị giới hạn (#323) → 403 có mã riêng để web hiện thông báo cụ thể. */
  private assertDetailAllowed(creatorScopeEnabled: boolean, dataScope: DataScope, createdBy: string, actorId: string): void {
    if (isAppointmentDetailRestricted({ creatorScopeEnabled, dataScope, createdBy, actorId })) {
      throw new ForbiddenException({
        code: 'APPOINTMENT_DETAIL_RESTRICTED',
        message: 'Lịch hẹn này do người khác tạo. Vai trò của bạn chỉ xem và sửa được lịch do chính mình tạo.',
      });
    }
  }

  /**
   * `creator` chỉ truyền khi công tắc "Chỉ xem chi tiết lịch hẹn do mình tạo" BẬT (#323). `creator.restricted`: XOÁ họ tên, SĐT, mã đặt lịch, lý do, nguồn, lý do huỷ ngay ở máy chủ — chỉ còn giờ, bác sĩ,
   * trạng thái để hiện ô bận; không trông cậy vào việc web ẩn đi.
   */
  private toSummary(appointment: Appointment, doctorOnLeave?: boolean, creator?: { restricted: boolean; name: string | null }): AppointmentSummary {
    if (creator?.restricted) {
      return {
        id: appointment.id,
        bookingCode: '',
        patientId: null,
        fullName: '',
        phone: '',
        reason: null,
        appointmentTypeCode: null,
        doctorId: appointment.doctorId,
        roomId: appointment.roomId,
        scheduledAt: appointment.scheduledAt.toISOString(),
        durationMinutes: appointment.durationMinutes,
        isAllDay: appointment.isAllDay,
        status: appointment.status,
        source: null,
        cancelReason: null,
        rescheduledFromId: null,
        noShowAutoMarked: appointment.status === 'NO_SHOW' && appointment.updatedBy === SYSTEM_ACTOR_ID,
        ...(doctorOnLeave !== undefined ? { doctorOnLeave } : {}),
        restricted: true,
        createdByName: creator.name,
        version: appointment.version,
      };
    }
    return {
      id: appointment.id,
      bookingCode: appointment.bookingCode,
      patientId: appointment.patientId,
      fullName: appointment.fullName,
      phone: appointment.phone,
      reason: appointment.reason,
      appointmentTypeCode: appointment.appointmentTypeCode,
      doctorId: appointment.doctorId,
      roomId: appointment.roomId,
      scheduledAt: appointment.scheduledAt.toISOString(),
      durationMinutes: appointment.durationMinutes,
      isAllDay: appointment.isAllDay,
      status: appointment.status,
      source: appointment.source,
      cancelReason: appointment.cancelReason,
      rescheduledFromId: appointment.rescheduledFromId,
      noShowAutoMarked: appointment.status === 'NO_SHOW' && appointment.updatedBy === SYSTEM_ACTOR_ID,
      ...(doctorOnLeave !== undefined ? { doctorOnLeave } : {}),
      ...(creator ? { restricted: false, createdByName: creator.name } : {}),
      version: appointment.version,
    };
  }
}
