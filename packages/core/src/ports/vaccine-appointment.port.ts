/**
 * Lịch hẹn Tiêm chủng cả ngày tự đặt từ gói (docs/DECISIONS.md #341 lát lịch hẹn). Hai port, hai chiều, để `vaccine` và `appointment` không import nhau:
 *
 * - `VaccineAppointmentBookingPort` (adapter ở `appointment`): tạo / dời / huỷ lịch cả ngày trong CÙNG transaction của người gọi (thu tiền gói, đổi ngày mũi, hoàn gói).
 *   `tx` mờ (`unknown`), adapter ép về `Prisma.TransactionClient`, KHÔNG tự mở transaction.
 * - `VaccineAppointmentSyncPort` (adapter ở `vaccine`): bật công tắc "Tự đặt lịch hẹn thật" thì đặt bù lịch cho mũi từ hôm nay của gói đã thu. Tự mở transaction —
 *   người gọi gọi SAU khi đóng transaction của mình.
 */
export interface VaccineAllDayAppointmentInput {
  tenantId: string;
  branchId: string;
  patientId: string;
  fullName: string;
  phone: string;
  /** Ngày hẹn `YYYY-MM-DD` (giờ Việt Nam). */
  date: string;
  actorId: string;
}

export interface VaccineAppointmentBookingPort {
  /** Tạo lịch cả ngày loại Tiêm chủng, nguồn "Gói tiêm", trạng thái "Đã đặt". Trả id lịch mới. */
  createAllDay(tx: unknown, input: VaccineAllDayAppointmentInput): Promise<string>;
  /** Trạng thái hiện tại của các lịch (id không có → vắng trong Map). */
  statusesOf(tx: unknown, tenantId: string, ids: readonly string[]): Promise<Map<string, string>>;
  /**
   * Gỡ lịch còn "Đã đặt": `RESCHEDULED` khi mọi mũi của lịch đã dời sang ngày khác, `CANCELLED` (kèm lý do) khi gói huỷ / hoàn / thu nhầm. Lịch không còn "Đã đặt" thì bỏ qua
   * (trả `false`).
   */
  retire(tx: unknown, tenantId: string, id: string, to: 'RESCHEDULED' | 'CANCELLED', reason: string | null, actorId: string): Promise<boolean>;
}

export const VACCINE_APPOINTMENT_BOOKING_PORT = Symbol('VACCINE_APPOINTMENT_BOOKING_PORT');

export interface VaccineAppointmentSyncPort {
  /** Đặt lịch cho mọi mũi có ngày dự kiến từ hôm nay của gói đã thu (chưa có lịch còn "Đã đặt"). Trả số lịch mới tạo. */
  backfill(tenantId: string, actorId: string): Promise<number>;
}

export const VACCINE_APPOINTMENT_SYNC_PORT = Symbol('VACCINE_APPOINTMENT_SYNC_PORT');
