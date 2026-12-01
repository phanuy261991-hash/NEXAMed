import type { DataScope } from '@nexamed/shared';

/**
 * Lịch hẹn do người khác tạo có bị ẩn chi tiết với người đang xem không (#323). Chỉ khi công tắc "Chỉ xem chi tiết lịch hẹn do mình tạo" BẬT,
 * vai trò được gán phạm vi `created`, và lịch KHÔNG do chính người xem tạo (kể cả lịch đặt online/hệ thống, `createdBy` khác người xem).
 * Công tắc TẮT thì phạm vi `created` không còn hiệu lực (coi như "Toàn bộ").
 */
export function isAppointmentDetailRestricted(input: {
  creatorScopeEnabled: boolean;
  dataScope: DataScope;
  createdBy: string | null;
  actorId: string;
}): boolean {
  return input.creatorScopeEnabled && input.dataScope === 'created' && input.createdBy !== input.actorId;
}
