import { z } from 'zod';

/**
 * "Loại phòng khám" của MỘT chi nhánh (docs/DECISIONS.md #329, mockup N0) — quyết định chi nhánh có thêm nhóm trường chuyên khoa nào (Nhi: vòng đầu, tiền sử
 * sinh...; Sản phụ khoa: hồ sơ thai kỳ). Lưu ở `branch.enabled_specialties`; một chi nhánh bật được nhiều loại (#359).
 * `general` hiện là "Khám tổng quát" (trước #377 là "Đa khoa", dễ hiểu nhầm là gồm cả nhi và sản); không thêm trường nào.
 *
 * Mã chuyên khoa khớp giá trị lưu ở `encounter.specialty` (đóng dấu lúc tiếp nhận) và `SpecialtyPack.id` của registry ở `packages/core`.
 */
export const SPECIALTY_IDS = ['general', 'pediatric', 'obstetric'] as const;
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
  { id: 'general', label: 'Khám tổng quát', description: 'Khám chung cho mọi lứa tuổi.' },
  { id: 'pediatric', label: 'Nhi khoa', description: 'Thêm vòng đầu, tiền sử sinh và tuổi theo tháng cho trẻ nhỏ.' },
  { id: 'obstetric', label: 'Sản phụ khoa', description: 'Thêm hồ sơ thai kỳ, tiền sử sản phụ khoa và phiếu khám phụ khoa.' },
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

/** Các loại đang bật, theo thứ tự khai báo. Mã lạ (dữ liệu cũ/hỏng) bị bỏ thay vì ném lỗi; danh sách rỗng → Đa khoa. */
export function enabledSpecialtyIds(enabled: readonly string[]): SpecialtyId[] {
  const ids = SPECIALTY_IDS.filter((id) => enabled.includes(id));
  return ids.length > 0 ? ids : [DEFAULT_SPECIALTY_ID];
}

/** Dưới tuổi này gợi ý Nhi khoa; nữ từ tuổi này trở lên gợi ý Sản phụ khoa. */
export const SPECIALTY_ADULT_AGE_YEARS = 16;

/**
 * Chuyên khoa gợi ý cho lượt khám MỚI (#359), chỉ trong các loại chi nhánh đang bật. Một loại → luôn là loại đó. Nhiều loại → theo tuổi và giới; không bật
 * loại hợp thì Đa khoa; không bật cả Đa khoa thì `null` (lễ tân phải chọn).
 */
export function suggestEncounterSpecialty(enabled: readonly string[], patient: { ageYears: number | null; gender: string }): SpecialtyId | null {
  const ids = enabledSpecialtyIds(enabled);
  if (ids.length === 1) return ids[0]!;
  const { ageYears, gender } = patient;
  if (ageYears !== null && ageYears < SPECIALTY_ADULT_AGE_YEARS && ids.includes('pediatric')) return 'pediatric';
  if (ageYears !== null && ageYears >= SPECIALTY_ADULT_AGE_YEARS && gender === 'female' && ids.includes('obstetric')) return 'obstetric';
  return ids.includes(DEFAULT_SPECIALTY_ID) ? DEFAULT_SPECIALTY_ID : null;
}

/** Nhóm trường/chức năng chuyên khoa một chi nhánh có. Khai báo MỘT chỗ — nơi dùng tra bảng này, không rẽ nhánh theo tên loại. */
export interface SpecialtyCapabilities {
  /** Ô "Vòng đầu" trong sinh hiệu (bé dưới 6 tuổi). */
  headCircumference: boolean;
  /** Ghi/sửa "Tiền sử sinh" của bệnh nhân. Chi nhánh không có thì chỉ ĐỌC dữ liệu đã có. */
  birthHistory: boolean;
  /** Bước nhập cân nặng (gram): 100 g như hiện nay, 10 g (2 số lẻ theo kg) cho nhi. Chỉ là độ mịn ô nhập — máy chủ không ép. */
  weightStepGram: number;
  /** Biểu đồ tăng trưởng WHO (tab "Tăng trưởng", khung ở màn khám, Z-score ở hộp sinh hiệu) cho bệnh nhân từ 19 tuổi trở xuống. */
  growthChart: boolean;
  /** Báo cáo có bộ lọc nhóm tuổi (Mùa bệnh, Tỷ lệ quay lại) mở sẵn "Dưới 16 tuổi"; không có thì mở "Mọi tuổi". */
  childReports: boolean;
  /** Mở hồ sơ thai kỳ; lượt khám loại này tự gắn vào hồ sơ đang mở. */
  pregnancyEpisode: boolean;
  /** Tiền sử sản phụ khoa (ghi, sửa) và phiếu khám phụ khoa của lượt khám. Chi nhánh không có thì chỉ ĐỌC tiền sử đã có. */
  obgynRecords: boolean;
}

const SPECIALTY_CAPABILITIES: Record<SpecialtyId, SpecialtyCapabilities> = {
  general: { headCircumference: false, birthHistory: false, weightStepGram: 100, growthChart: false, childReports: false, pregnancyEpisode: false, obgynRecords: false },
  pediatric: { headCircumference: true, birthHistory: true, weightStepGram: 10, growthChart: true, childReports: true, pregnancyEpisode: false, obgynRecords: false },
  obstetric: { headCircumference: false, birthHistory: false, weightStepGram: 100, growthChart: false, childReports: false, pregnancyEpisode: true, obgynRecords: true },
};

/** Tuổi tối đa (năm, không gồm) còn nhập vòng đầu ở loại Nhi — từ mốc này trở lên ô bị ẩn. */
export const HEAD_CIRCUMFERENCE_MAX_AGE_YEARS = 6;

/** Khả năng của chi nhánh = hợp khả năng của mọi loại đang bật. Mã lạ bị bỏ; danh sách rỗng → như Đa khoa. */
export function specialtyCapabilities(enabled: readonly string[]): SpecialtyCapabilities {
  const result: SpecialtyCapabilities = { ...SPECIALTY_CAPABILITIES.general };
  for (const id of enabled) {
    const parsed = specialtyIdSchema.safeParse(id);
    if (!parsed.success) continue;
    const caps = SPECIALTY_CAPABILITIES[parsed.data];
    result.headCircumference ||= caps.headCircumference;
    result.birthHistory ||= caps.birthHistory;
    result.growthChart ||= caps.growthChart;
    result.childReports ||= caps.childReports;
    result.pregnancyEpisode ||= caps.pregnancyEpisode;
    result.obgynRecords ||= caps.obgynRecords;
    result.weightStepGram = Math.min(result.weightStepGram, caps.weightStepGram);
  }
  return result;
}
