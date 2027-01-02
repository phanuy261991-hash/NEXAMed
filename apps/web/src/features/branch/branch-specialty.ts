import { Baby, GenderFemale, Stethoscope, type Icon } from '@phosphor-icons/react';
import type { SpecialtyId } from '@nexamed/shared';

/**
 * "Loại phòng khám" của chi nhánh (docs/DECISIONS.md #329, #330, mockup N0). Web chỉ import KIỂU từ `@nexamed/shared`, nên nhãn khai báo lại ở đây;
 * `Record<SpecialtyId, …>` buộc thêm loại mới ở shared thì chỗ này báo lỗi biên dịch cho tới khi khai báo đủ.
 */
export interface SpecialtyChoice {
  label: string;
  icon: Icon;
}

export const SPECIALTY_CHOICES: Record<SpecialtyId, SpecialtyChoice> = {
  general: {
    label: 'Khám tổng quát',
    icon: Stethoscope,
  },
  pediatric: {
    label: 'Nhi khoa',
    icon: Baby,
  },
  obstetric: {
    label: 'Sản phụ khoa',
    icon: GenderFemale,
  },
};

/** Thứ tự hiện ở màn chọn. */
export const SPECIALTY_ORDER: readonly SpecialtyId[] = ['general', 'pediatric', 'obstetric'];

/** Nhãn một mã loại; mã lạ (dữ liệu cũ/hỏng) hiện nguyên mã thay vì làm vỡ bảng. */
export function specialtyLabel(id: string): string {
  return id in SPECIALTY_CHOICES ? SPECIALTY_CHOICES[id as SpecialtyId].label : id;
}

/** Các loại đang bật, bỏ mã lạ, theo thứ tự hiện; rỗng → Đa khoa. */
export function enabledSpecialtyIds(enabled: readonly string[]): SpecialtyId[] {
  const ids = SPECIALTY_ORDER.filter((id) => enabled.includes(id));
  return ids.length > 0 ? ids : ['general'];
}

/** Danh sách gửi lên máy chủ khi lưu: `undefined` nếu người dùng không đổi (không gửi → không ghi nhật ký). `chosen` không rỗng. */
export function specialtiesToSubmit(original: readonly string[], chosen: readonly SpecialtyId[]): SpecialtyId[] | undefined {
  const next = enabledSpecialtyIds(chosen);
  return next.join() === enabledSpecialtyIds(original).join() ? undefined : next;
}

/** Ghi chú ở hộp xác nhận đổi loại: bỏ một loại thì nói rõ dữ liệu đã có không mất. */
export function specialtyChangeNote(original: readonly string[], chosen: readonly SpecialtyId[]): string {
  const removed = enabledSpecialtyIds(original).some((id) => !chosen.includes(id));
  return removed ? 'Chỉ áp cho lượt khám mới, dữ liệu đã có giữ nguyên.' : 'Chỉ áp cho lượt khám mới.';
}
