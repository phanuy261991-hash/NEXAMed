import { Baby, Stethoscope, type Icon } from '@phosphor-icons/react';
import type { SpecialtyId } from '@nexamed/shared';

/**
 * "Loại phòng khám" của chi nhánh (docs/DECISIONS.md #329, #330, mockup N0). Web chỉ import KIỂU từ `@nexamed/shared`, nên nhãn/mô tả khai báo lại ở đây;
 * `Record<SpecialtyId, …>` buộc thêm loại mới ở shared thì chỗ này báo lỗi biên dịch cho tới khi khai báo đủ.
 */
export interface SpecialtyChoice {
  label: string;
  description: string;
  icon: Icon;
  /** Ghi chú ở hộp xác nhận khi ĐỔI SANG loại này. */
  confirmNote: string;
}

export const SPECIALTY_CHOICES: Record<SpecialtyId, SpecialtyChoice> = {
  general: {
    label: 'Đa khoa',
    description: 'Khám tổng quát như hiện nay.',
    icon: Stethoscope,
    confirmNote: 'Chỉ ẩn ô nhập, dữ liệu nhi giữ nguyên.',
  },
  pediatric: {
    label: 'Nhi khoa',
    description: 'Thêm vòng đầu, tiền sử sinh, tuổi theo tháng.',
    icon: Baby,
    confirmNote: 'Chỉ áp cho lượt khám mới.',
  },
};

/** Thứ tự hiện ở màn chọn. */
export const SPECIALTY_ORDER: readonly SpecialtyId[] = ['general', 'pediatric'];

/** Nhãn một mã loại; mã lạ (dữ liệu cũ/hỏng) hiện nguyên mã thay vì làm vỡ bảng. */
export function specialtyLabel(id: string): string {
  return id in SPECIALTY_CHOICES ? SPECIALTY_CHOICES[id as SpecialtyId].label : id;
}

/**
 * Loại đang chọn trên giao diện (bản đầu chỉ chọn MỘT loại): loại đầu tiên khác "Đa khoa" trong danh sách bật, không có thì "Đa khoa" — cùng quy tắc máy chủ
 * dùng để đóng dấu lượt khám (`resolveEncounterSpecialty` ở shared).
 */
export function selectedSpecialty(enabled: readonly string[]): SpecialtyId {
  for (const id of enabled) {
    if (id !== 'general' && id in SPECIALTY_CHOICES) return id as SpecialtyId;
  }
  return 'general';
}

/**
 * Danh sách gửi lên máy chủ khi lưu: `undefined` nếu người dùng không đổi loại (không gửi → không ghi nhật ký, không đè danh sách nhiều loại nếu sau này có),
 * ngược lại danh sách một phần tử.
 */
export function specialtiesToSubmit(original: readonly string[], chosen: SpecialtyId): SpecialtyId[] | undefined {
  return selectedSpecialty(original) === chosen ? undefined : [chosen];
}
