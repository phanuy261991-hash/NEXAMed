import { z } from 'zod';

/**
 * "Loại phòng khám" của MỘT chi nhánh (docs/DECISIONS.md #329, mockup N0) — quyết định chi nhánh có thêm nhóm trường chuyên khoa nào (Nhi: vòng đầu, tiền sử
 * sinh...). Lưu ở `branch.enabled_specialties` dạng danh sách để sau này mở "nhiều loại" không phải đổi dữ liệu; bản đầu giao diện chỉ cho chọn MỘT loại.
 * "Đa khoa" tự nó là một loại = hành vi hiện nay, không thêm trường nào.
 *
 * Mã chuyên khoa khớp giá trị lưu ở `encounter.specialty` (đóng dấu lúc tiếp nhận) và `SpecialtyPack.id` của registry ở `packages/core`.
 */
export const SPECIALTY_IDS = ['general', 'pediatric'] as const;
export const specialtyIdSchema = z.enum(SPECIALTY_IDS);
export type SpecialtyId = z.infer<typeof specialtyIdSchema>;

export const DEFAULT_SPECIALTY_ID: SpecialtyId = 'general';

export interface SpecialtyOption {
  id: SpecialtyId;
  label: string;
  description: string;
}

/** Thứ tự = thứ tự hiện ở màn chọn. Web không import giá trị từ gói này (chỉ kiểu) nên khai báo lại bằng `satisfies readonly SpecialtyOption[]`. */
export const SPECIALTY_OPTIONS: readonly SpecialtyOption[] = [
  { id: 'general', label: 'Đa khoa', description: 'Khám tổng quát cho mọi lứa tuổi, giữ nguyên như hiện nay.' },
  { id: 'pediatric', label: 'Nhi khoa', description: 'Thêm vòng đầu, tiền sử sinh và tuổi theo tháng cho trẻ nhỏ.' },
];

/** Danh sách loại phòng khám của chi nhánh: 1 phần tử trở lên, không trùng. */
export const enabledSpecialtiesSchema = z
  .array(specialtyIdSchema)
  .min(1, 'Chọn ít nhất một loại phòng khám.')
  .max(SPECIALTY_IDS.length)
  .refine((list) => new Set(list).size === list.length, 'Loại phòng khám bị trùng.');

export function specialtyLabel(id: string): string {
  return SPECIALTY_OPTIONS.find((o) => o.id === id)?.label ?? id;
}

/**
 * Chuyên khoa đóng dấu vào lượt khám MỚI của một chi nhánh: loại đầu tiên khác "Đa khoa" trong danh sách bật, không có thì "Đa khoa". Giá trị lạ (dữ liệu
 * cũ/hỏng) bị bỏ qua thay vì ném lỗi — lượt khám vẫn tạo được.
 */
export function resolveEncounterSpecialty(enabled: readonly string[]): SpecialtyId {
  for (const id of enabled) {
    const parsed = specialtyIdSchema.safeParse(id);
    if (parsed.success && parsed.data !== DEFAULT_SPECIALTY_ID) return parsed.data;
  }
  return DEFAULT_SPECIALTY_ID;
}
