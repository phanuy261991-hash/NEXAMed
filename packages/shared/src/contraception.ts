import { z } from 'zod';
import { addMonths } from './cervical-screening';

/**
 * Tránh thai (gói Sản phụ khoa S7, docs/DECISIONS.md #368): biện pháp đang dùng, mũi tiêm, hạn thay. Loại mặc định và khoảng cho phép theo Quyết định 1359/QĐ-BYT, đi kèm phần mềm và
 * không sửa được; phòng khám thêm loại khác. Web khai lại nhãn và hàm thuần, `obgyn-drift.spec.ts` giữ khớp.
 */
export const CONTRACEPTIVE_GROUPS = ['IUD', 'IMPLANT', 'INJECTION'] as const;
export const contraceptiveGroupSchema = z.enum(CONTRACEPTIVE_GROUPS);
export type ContraceptiveGroup = z.infer<typeof contraceptiveGroupSchema>;
export const CONTRACEPTIVE_GROUP_LABELS: Record<ContraceptiveGroup, string> = { IUD: 'Vòng', IMPLANT: 'Que cấy', INJECTION: 'Thuốc tiêm' };

export interface ContraceptiveType {
  /** Mã của loại mặc định, hoặc id của loại phòng khám thêm. */
  code: string;
  name: string;
  group: ContraceptiveGroup;
  months: number;
  /** Số ngày được tiêm trễ; chỉ thuốc tiêm. */
  lateDays: number | null;
  isDefault: boolean;
  isActive: boolean;
}
const builtIn = (code: string, group: ContraceptiveGroup, name: string, months: number, lateDays: number | null = null): ContraceptiveType => ({ code, name, group, months, lateDays, isDefault: true, isActive: true });
export const DEFAULT_CONTRACEPTIVE_TYPES: readonly ContraceptiveType[] = [
  builtIn('TCU380A', 'IUD', 'Vòng TCu-380A', 120),
  builtIn('CU380AG', 'IUD', 'Vòng Silverline Cu 380 Ag', 60),
  builtIn('LNG_IUD', 'IUD', 'Vòng nội tiết levonorgestrel 52 mg', 60),
  builtIn('ENG_IMPLANT', 'IMPLANT', 'Que cấy một nang (etonogestrel 68 mg)', 36),
  builtIn('LNG_IMPLANT', 'IMPLANT', 'Que cấy hai nang (levonorgestrel 150 mg)', 48),
  builtIn('DMPA', 'INJECTION', 'DMPA 150 mg', 3, 28),
  builtIn('NET_EN', 'INJECTION', 'NET-EN', 2, 14),
];

/** Biện pháp không có trong danh mục, chỉ để ghi lại đã dùng gì, không có hạn thay. */
export const OTHER_CONTRACEPTIVES = ['COMBINED_PILL', 'PROGESTIN_PILL', 'PILL', 'CONDOM', 'STERILIZATION', 'OTHER'] as const;
export const OTHER_CONTRACEPTIVE_LABELS: Record<(typeof OTHER_CONTRACEPTIVES)[number], string> = {
  COMBINED_PILL: 'Viên uống kết hợp',
  PROGESTIN_PILL: 'Viên chỉ có progestin',
  /** Dòng ghi trước khi tách loại viên; giao diện không cho chọn mới. */
  PILL: 'Thuốc uống',
  CONDOM: 'Bao cao su',
  STERILIZATION: 'Triệt sản',
  OTHER: 'Biện pháp khác',
};

export const INJECTION_EARLY_DAYS = 14;
export const INJECTION_OBSERVE_MINUTES = 30;
export const INJECTION_BACKUP_DAYS = 7;
export const INJECTION_SITES = ['Bắp tay trái', 'Bắp tay phải', 'Mông trái', 'Mông phải'] as const;
export const PREGNANCY_EXCLUSIONS = ['NEGATIVE_TEST', 'NO_SEX', 'BACKUP_METHOD', 'BREASTFEEDING'] as const;
export const PREGNANCY_EXCLUSION_LABELS: Record<(typeof PREGNANCY_EXCLUSIONS)[number], string> = {
  NEGATIVE_TEST: 'Thử thai âm tính',
  NO_SEX: 'Không giao hợp từ sau ngày hẹn tiêm',
  BACKUP_METHOD: 'Có dùng biện pháp hỗ trợ đúng cách',
  BREASTFEEDING: 'Cho con bú hoàn toàn, mới sinh trong 6 tháng, chưa có kinh',
};

/** 120 → "10 năm", 3 → "3 tháng". */
export function contraceptiveDurationText(months: number): string {
  return months % 12 === 0 ? `${months / 12} năm` : `${months} tháng`;
}
export function contraceptiveExpiresOn(type: Pick<ContraceptiveType, 'months'>, startedOn: string): string {
  return addMonths(startedOn, type.months);
}

export type InjectionTiming = { status: 'FIRST' | 'ON_TIME' | 'EARLY' | 'TOO_EARLY' | 'LATE' | 'TOO_LATE'; days: number };
/** So ngày tiêm với ngày hẹn. `EARLY`, `LATE`: lệch nhưng còn trong mức cho phép; `TOO_LATE`: phải loại trừ thai trước khi tiêm. */
export function injectionTiming(dueOn: string | null, lateDays: number | null, on: string): InjectionTiming {
  if (dueOn === null) return { status: 'FIRST', days: 0 };
  const diff = Math.round((Date.parse(on) - Date.parse(dueOn)) / 86_400_000);
  if (diff === 0) return { status: 'ON_TIME', days: 0 };
  if (diff < 0) return { status: -diff > INJECTION_EARLY_DAYS ? 'TOO_EARLY' : 'EARLY', days: -diff };
  return { status: diff > (lateDays ?? 0) ? 'TOO_LATE' : 'LATE', days: diff };
}

export const CONTRACEPTION_LIMITS = { name: 200, lot: 100, place: 200, text: 500, maxMonths: 240, maxLateDays: 60 } as const;
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = (max: number) => z.string().trim().max(max);

/** Mặt hàng và lô: chọn từ kho, hoặc chỉ gõ số lô khi hàng không có trong kho. Không trừ kho ở đây. */
export const contraceptiveSupplySchema = z.object({
  drugId: z.string().uuid().nullable(),
  drugName: text(CONTRACEPTION_LIMITS.name),
  lotNumber: text(CONTRACEPTION_LIMITS.lot),
  lotExpiresOn: dateSchema.nullable(),
});
export type ContraceptiveSupply = z.infer<typeof contraceptiveSupplySchema>;

export const saveContraceptiveTypeRequestSchema = z
  .object({
    version: z.number().int().min(1).optional(),
    name: text(CONTRACEPTION_LIMITS.name).min(1, 'Nhập tên loại.'),
    group: contraceptiveGroupSchema,
    months: z.number().int().min(1, 'Nhập thời hạn.').max(CONTRACEPTION_LIMITS.maxMonths, 'Thời hạn tối đa 20 năm.'),
    lateDays: z.number().int().min(0).max(CONTRACEPTION_LIMITS.maxLateDays).nullable(),
    isActive: z.boolean(),
  })
  .refine((v) => (v.group === 'INJECTION') === (v.lateDays !== null), { message: 'Nhập số ngày được trễ của thuốc tiêm.', path: ['lateDays'] });
export type SaveContraceptiveTypeRequest = z.infer<typeof saveContraceptiveTypeRequestSchema>;

export const contraceptiveTypeSchema = z.object({
  code: z.string(),
  name: z.string(),
  group: contraceptiveGroupSchema,
  months: z.number().int(),
  lateDays: z.number().int().nullable(),
  isDefault: z.boolean(),
  isActive: z.boolean(),
  /** Chỉ loại phòng khám thêm. */
  version: z.number().int().nullable(),
});
export type ContraceptiveTypeView = z.infer<typeof contraceptiveTypeSchema>;
export const listContraceptiveTypesResponseSchema = z.object({ items: z.array(contraceptiveTypeSchema) });
export type ListContraceptiveTypesResponse = z.infer<typeof listContraceptiveTypesResponseSchema>;

/** Biện pháp đặt nơi khác hoặc đã dùng trước đây. */
export const saveExternalContraceptiveRequestSchema = z
  .object({
    /** Mã loại trong danh mục, hoặc một mã của `OTHER_CONTRACEPTIVES`. */
    typeCode: z.string().min(1, 'Chọn loại.').max(50),
    startedOn: dateSchema,
    place: text(CONTRACEPTION_LIMITS.place),
    lotNumber: text(CONTRACEPTION_LIMITS.lot),
    expiresOn: dateSchema.nullable(),
    endedOn: dateSchema.nullable(),
    endReason: text(CONTRACEPTION_LIMITS.text),
    note: text(CONTRACEPTION_LIMITS.text),
    /** Bắt buộc khi có cảnh báo sau sinh (#370). */
    postpartumReason: text(CONTRACEPTION_LIMITS.text).default(''),
  })
  .refine((v) => v.expiresOn === null || v.expiresOn > v.startedOn, { message: 'Hạn thay phải sau ngày đặt.', path: ['expiresOn'] })
  .refine((v) => v.endedOn === null || v.endedOn >= v.startedOn, { message: 'Ngày ngừng không được trước ngày đặt.', path: ['endedOn'] });
export type SaveExternalContraceptiveRequest = z.infer<typeof saveExternalContraceptiveRequestSchema>;

export const createInjectionRequestSchema = z.object({
  encounterId: z.string().uuid().nullable(),
  typeCode: z.string().min(1, 'Chọn loại.').max(50),
  supply: contraceptiveSupplySchema,
  site: text(CONTRACEPTION_LIMITS.name),
  injectedAt: z.string().datetime(),
  injectorId: z.string().uuid({ message: 'Chọn người tiêm.' }),
  nextOn: dateSchema,
  observed: z.boolean(),
  /** Bắt buộc khi trễ quá mức. */
  exclusion: z.enum(PREGNANCY_EXCLUSIONS).nullable(),
  counseled: z.boolean(),
  /** Bắt buộc khi đang có hồ sơ thai kỳ mở. */
  pregnancyReason: text(CONTRACEPTION_LIMITS.text),
  /** Bắt buộc khi có cảnh báo sau sinh (#370). */
  postpartumReason: text(CONTRACEPTION_LIMITS.text).default(''),
});
export type CreateInjectionRequest = z.infer<typeof createInjectionRequestSchema>;

export const stopContraceptiveRequestSchema = z.object({ version: z.number().int().min(1), endedOn: dateSchema, reason: text(CONTRACEPTION_LIMITS.text).min(1, 'Nhập lý do ngừng.') });
export type StopContraceptiveRequest = z.infer<typeof stopContraceptiveRequestSchema>;

export const contraceptiveUseSchema = z.object({
  id: z.string(),
  version: z.number().int(),
  typeCode: z.string(),
  typeName: z.string(),
  group: contraceptiveGroupSchema.nullable(),
  startedOn: z.string(),
  expiresOn: z.string().nullable(),
  reviewOn: z.string().nullable(),
  endedOn: z.string().nullable(),
  endReason: z.string(),
  drugName: z.string(),
  lotNumber: z.string(),
  site: z.string(),
  /** Nơi làm ngoài phòng khám; rỗng = tại phòng khám. */
  place: z.string(),
  external: z.boolean(),
  byName: z.string(),
  note: z.string(),
  lateDays: z.number().int().nullable(),
  /** Dòng chỉ định của phiếu thủ thuật đã đặt. */
  orderItemId: z.string().nullable(),
  injection: z.object({ injectedAt: z.string(), observed: z.boolean(), lateBy: z.number().int(), exclusion: z.enum(PREGNANCY_EXCLUSIONS).nullable() }).nullable(),
});
export type ContraceptiveUse = z.infer<typeof contraceptiveUseSchema>;

/** Mặt hàng còn tồn ở chi nhánh, kèm các lô; không có giá vốn, số lượng. */
export const gynSupplyOptionsResponseSchema = z.object({
  items: z.array(z.object({ drugId: z.string(), name: z.string(), lots: z.array(z.object({ lotNumber: z.string(), expiresOn: z.string().nullable(), expired: z.boolean() })) })),
});
export type GynSupplyOptionsResponse = z.infer<typeof gynSupplyOptionsResponseSchema>;
export const gynSupplyOptionsQuerySchema = z.object({ q: z.string().trim().max(100).default('') });

export const gynStaffSchema = z.object({ id: z.string(), name: z.string(), doctor: z.boolean() });
export type GynStaff = z.infer<typeof gynStaffSchema>;
