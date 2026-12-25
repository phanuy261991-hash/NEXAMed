import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import {
  appointmentPhoneLookupQuerySchema,
  cancelAppointmentRequestSchema,
  createAppointmentRequestSchema,
  doctorWorkShiftsQuerySchema,
  editAppointmentRequestSchema,
  listAppointmentsQuerySchema,
  markNoShowRequestSchema,
  rescheduleAppointmentRequestSchema,
} from '@nexamed/shared';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { PermissionGuard } from '../../common/permission.guard';
import { RequirePermission } from '../../common/require-permission.decorator';
import { extractRequestMeta } from '../../common/request-meta';
import { requireBranchId } from '../../common/branch-context';
import { AppointmentService } from './appointment.service';

@Controller('appointments')
@UseGuards(JwtAuthGuard, PermissionGuard)
export class AppointmentController {
  constructor(private readonly appointmentService: AppointmentService) {}

  @Post()
  @RequirePermission('appointment', 'create')
  @HttpCode(200)
  async create(@Body() body: unknown, @Req() req: Request) {
    const dto = createAppointmentRequestSchema.parse(body);
    // req.user/req.dataScope luôn có giá trị ở đây — JwtAuthGuard/PermissionGuard đã chạy trước.
    const { userId, tenantId } = req.user!;
    return this.appointmentService.createAppointment(tenantId, requireBranchId(req.user!), userId, req.dataScope!, dto, extractRequestMeta(req));
  }

  @Get()
  @RequirePermission('appointment', 'read')
  async list(@Query() query: unknown, @Req() req: Request) {
    const dto = listAppointmentsQuerySchema.parse(query);
    const { userId, tenantId } = req.user!;
    return this.appointmentService.listAppointments(tenantId, requireBranchId(req.user!), userId, req.dataScope!, dto);
  }

  /**
   * Chiếu tối thiểu danh sách bác sĩ + cấu hình lịch cho màn hình Lịch hẹn (S2-09) — gắn quyền
   * `appointment.read` (lễ tân/bác sĩ đã có sẵn) thay vì `user_account.read`/`clinic_config.read`
   * (chỉ admin) — xem docs/DECISIONS.md. Khai báo TRƯỚC `@Get(':id')` — bắt buộc vì NestJS/Express
   * khớp route theo thứ tự khai báo, cùng lý do `check-duplicate` ở patient module.
   */
  @Get('doctors')
  @RequirePermission('appointment', 'read')
  async listDoctors(@Req() req: Request) {
    const { tenantId } = req.user!;
    return this.appointmentService.listDoctors(tenantId, requireBranchId(req.user!));
  }

  @Get('schedule-config')
  @RequirePermission('appointment', 'read')
  async getScheduleConfig(@Req() req: Request) {
    const { tenantId } = req.user!;
    return this.appointmentService.getScheduleConfig(tenantId);
  }

  /**
   * "Đăng ký ca làm việc" Giai đoạn 2 — ca đã đăng ký của TOÀN BỘ bác sĩ active cho 1 ngày, phục vụ
   * lưới Lịch hẹn (dải màu ca + gạch chéo ngoài ca). Tự-phục vụ qua `appointment.read` (không phải
   * `work_shift_assignment.read`, chỉ clinic_admin mặc định) — cùng khuôn `doctors`/`schedule-config`
   * ở trên. Khai TRƯỚC `@Get(':id')` cùng lý do các route tĩnh khác.
   */
  @Get('doctor-work-shifts')
  @RequirePermission('appointment', 'read')
  async getDoctorWorkShifts(@Query() query: unknown, @Req() req: Request) {
    const dto = doctorWorkShiftsQuerySchema.parse(query);
    const { tenantId } = req.user!;
    return this.appointmentService.getDoctorWorkShifts(tenantId, requireBranchId(req.user!), dto.date);
  }

  /**
   * Tra cứu theo SĐT lúc đặt lịch (docs/DECISIONS.md #032) — tự điền tên + cảnh báo spam phía
   * web. Khai báo trước `@Get(':id')` cùng lý do `doctors`/`schedule-config` ở trên.
   */
  @Get('lookup')
  @RequirePermission('appointment', 'read')
  async lookupByPhone(@Query() query: unknown, @Req() req: Request) {
    const dto = appointmentPhoneLookupQuerySchema.parse(query);
    const { tenantId } = req.user!;
    return this.appointmentService.lookupByPhone(tenantId, requireBranchId(req.user!), dto.phone);
  }

  @Get(':id')
  @RequirePermission('appointment', 'read', { entityIdParam: 'id' })
  async getById(@Param('id') id: string, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.appointmentService.getAppointment(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id);
  }

  /**
   * Mở đủ thông tin một lịch hẹn để TIẾP NHẬN bệnh nhân (#323) — dành cho vai trò bị giới hạn xem lịch do mình tạo nhưng vẫn phải tiếp nhận lịch người khác tạo.
   * Gắn `encounter.create` (quyền tiếp nhận), không gắn `appointment.read`; ghi nhật ký `appointment.revealed`.
   */
  @Post(':id/reveal-for-checkin')
  @RequirePermission('encounter', 'create')
  @HttpCode(200)
  async revealForCheckIn(@Param('id') id: string, @Req() req: Request) {
    const { userId, tenantId } = req.user!;
    return this.appointmentService.revealForCheckIn(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, extractRequestMeta(req));
  }

  @Post(':id/cancel')
  @RequirePermission('appointment', 'cancel', { entityIdParam: 'id' })
  @HttpCode(200)
  async cancel(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = cancelAppointmentRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.appointmentService.cancelAppointment(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /**
   * Đánh dấu "Không đến" thủ công (S5-07, APP-05) — dùng khi tenant tắt tự động đánh dấu. Tái dùng
   * `appointment.cancel` (cùng nhóm thao tác terminal trên lịch `SCHEDULED`, không thêm permission mới).
   */
  @Post(':id/no-show')
  @RequirePermission('appointment', 'cancel', { entityIdParam: 'id' })
  @HttpCode(200)
  async markNoShow(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = markNoShowRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.appointmentService.markNoShow(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  @Post(':id/reschedule')
  @RequirePermission('appointment', 'update', { entityIdParam: 'id' })
  @HttpCode(200)
  async reschedule(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = rescheduleAppointmentRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.appointmentService.rescheduleAppointment(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }

  /**
   * "Sửa lịch" TRONG NGÀY (khôi phục 2026-08-18) — tồn tại song song với `POST :id/reschedule`
   * ("Dời lịch", tạo lịch mới cho ngày khác). Sửa tại chỗ, cùng `id`.
   */
  @Patch(':id')
  @RequirePermission('appointment', 'update', { entityIdParam: 'id' })
  async edit(@Param('id') id: string, @Body() body: unknown, @Req() req: Request) {
    const dto = editAppointmentRequestSchema.parse(body);
    const { userId, tenantId } = req.user!;
    return this.appointmentService.editAppointment(tenantId, requireBranchId(req.user!), userId, req.dataScope!, id, dto, extractRequestMeta(req));
  }
}
