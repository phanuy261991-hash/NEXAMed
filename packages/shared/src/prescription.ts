import { z } from 'zod';
import { prescriptionKindSchema } from './business-code';
import { encounterInsuranceSchema } from './insurance-card';
import { patientAddressSchema } from './patient';
import { prescriptionPregnancyCheckSchema } from './pregnancy-drug';
import { pregnancyPrintSchema } from './pregnancy-episode';

/**
 * Kê đơn (Sprint 4, S4-01→04) — xem .claude/docs/clinical-workflow.md mục "Kê đơn (v1: chỉ in
 * đơn)". Đơn là bản nháp (`signedAt=null`, sửa tự do qua bulk-replace) cho tới khi ký — sau đó bất
 * biến, sửa = đính chính (`amend`, tạo bản ghi mới `supersedesId` trỏ về bản cũ). KHÔNG có
 * "chặn ký cứng" ở v1 (không có nguồn dữ liệu chống chỉ định/liều theo tuổi — PRE-06 hoãn P2 theo
 * `docs/DECISIONS.md` #072) — `warnings` dưới đây chỉ CẢNH BÁO MỀM.
 */
/**
 * "Kê thuốc tự do, không qua danh mục" (mở rộng Kho Thuốc GĐ5, đảo ngược 1 điểm của #190) — đúng
 * 1 trong 2: `drugId` (thuốc thật trong danh mục) HOẶC `freeTextDrugName` (tên tự do, không tính
 * tiền/tồn kho/không phát được qua "Phát thuốc"). CHECK DB (`prescription_item_drug_or_free_text_check`)
 * là nguồn sự thật cuối cùng — validate ở đây chỉ để báo lỗi sớm/rõ ràng hơn cho client.
 */
/**
 * Liều dùng theo buổi Sáng/Trưa/Chiều/Tối (docs/DECISIONS.md #196, mockup đã duyệt) — thay hẳn 2 ô
 * tự do `dose`/`frequency` cũ. `quantity` KHÔNG còn nhận từ client — Service tự tính
 * `computePrescriptionQuantity()` = tổng 4 buổi × `durationDays`, luôn theo đơn vị NHỎ NHẤT của
 * thuốc (không có ô chọn đơn vị — xem `unitCode` ở `prescriptionItemSchema`, chỉ để HIỂN THỊ).
 */
/**
 * Liều MỘT buổi (#241, mockup đã duyệt): bước nhỏ nhất ¼ viên (0, ¼, ½, ¾, 1, 1¼...). Số thực nhưng bội
 * của 0,25 nên biểu diễn chính xác; mọi phép tính tổng đi qua `doseToUnits` (số nguyên).
 */
/**
 * Cách kê liều của một thuốc / một dòng đơn (docs/DECISIONS.md #267): `SCHEDULED` = theo buổi (Sáng/Trưa/Chiều/Tối × số ngày, số lượng tự tính);
 * `AS_NEEDED` = "Khi cần" (liều mỗi lần + số lượng bác sĩ nhập thẳng + câu dặn). Đặt ở đây (không ở `drug.ts`) để `drug.ts` và dòng đơn cùng dùng mà không import vòng.
 */
export const doseModeSchema = z.enum(['SCHEDULED', 'AS_NEEDED']);
export type DoseMode = z.infer<typeof doseModeSchema>;

export const DOSE_STEP = 0.25;
export const MAX_DOSE_PER_PERIOD = 99.75;
/**
 * Lưới liều lưu trên đơn (#334): 1/20 đơn vị liều — bội chung nhỏ nhất của ¼ (viên/gói) và 0,1 (thuốc nước mL), nên cộng/nhân bằng SỐ NGUYÊN không sai số.
 * Lưới này chỉ là giới hạn DB/schema; bước liều thật của từng thuốc (¼, 0,5 hoặc 0,1) do `isDoseOnDrugGrid` kiểm ở máy chủ.
 */
export const DOSE_GRID = 20;
export const doseAmountSchema = z
  .number()
  .min(0)
  .max(MAX_DOSE_PER_PERIOD)
  .refine((v) => Math.abs(v * DOSE_GRID - Math.round(v * DOSE_GRID)) < 1e-9, { message: 'Liều phải là bội của ¼ (viên) hoặc 0,1 (thuốc nước), ví dụ ¼, ½, 1, 1½, 2,5.' });

export const prescriptionDosePeriodsSchema = z.object({
  doseMorning: doseAmountSchema,
  doseNoon: doseAmountSchema,
  doseAfternoon: doseAmountSchema,
  doseEvening: doseAmountSchema,
});
export type PrescriptionDosePeriods = z.infer<typeof prescriptionDosePeriodsSchema>;

/** Liều → số nguyên đơn vị 1/20 (1 đơn vị liều = 20), để cộng/nhân không sai số số thực. */
export function doseToUnits(dose: number): number {
  return Math.round(dose * DOSE_GRID);
}

/** `dose` có là bội của `step` không (sai số số thực ≤ 1e-9). */
function isMultipleOf(dose: number, step: number): boolean {
  return Math.abs(dose / step - Math.round(dose / step)) < 1e-9;
}

/**
 * Liều có nằm trên lưới được phép của thuốc không (#334). Lưới ¼ luôn hợp lệ (mọi đơn cũ đều nằm trên lưới này); riêng thuốc đặt bước 0,1 thì nhận thêm bội của 0,1.
 * Cố ý KHÔNG từ chối liều ¼ ở thuốc bước 0,1 hay bước 0,5 — đơn cũ nạp lại để sửa không bị chặn; bước chỉ quyết phần gợi ý và nút chọn ở giao diện.
 */
export function isDoseOnDrugGrid(dose: number, doseStep?: number | null): boolean {
  return isMultipleOf(dose, 0.25) || (doseStep === 0.1 && isMultipleOf(dose, 0.1));
}

/** Các liều của một dòng đơn (4 buổi + liều mỗi lần của "Khi cần") — đầu vào của `areItemDosesOnDrugGrid`. */
export interface ItemDoseAmounts extends PrescriptionDosePeriods {
  singleDose?: number | null;
}

/** Mọi liều của dòng đều nằm trên lưới của thuốc (#334). Dòng kê tự do (không có thuốc) truyền `doseStep` bỏ trống = chỉ lưới ¼. */
export function areItemDosesOnDrugGrid(item: ItemDoseAmounts, doseStep?: number | null): boolean {
  return [item.doseMorning, item.doseNoon, item.doseAfternoon, item.doseEvening, item.singleDose ?? 0].every((d) => isDoseOnDrugGrid(d, doseStep));
}

/** Dòng có liều LẺ (không phải số nguyên viên) ở bất kỳ buổi nào — dùng cho cảnh báo thuốc không chia được. */
export function hasFractionalDose(periods: PrescriptionDosePeriods): boolean {
  return [periods.doseMorning, periods.doseNoon, periods.doseAfternoon, periods.doseEvening].some((d) => doseToUnits(d) % DOSE_GRID !== 0);
}

/** Số lượng tối đa nhập thẳng ở dòng kiểu "Khi cần" (#267). */
export const MAX_AS_NEEDED_QUANTITY = 9999;

/**
 * Các trường của kiểu "Khi cần" (#267) dùng chung cho dòng đơn và dòng đơn mẫu: `doseMode` bỏ trống = theo cấu hình của thuốc (máy chủ quyết, xem `EncounterService.toCreateItemData`);
 * `singleDose` = liều mỗi lần; `quantity` = số lượng bác sĩ nhập thẳng (chỉ dùng khi "Khi cần", kiểu "Theo buổi" luôn do máy chủ tính).
 */
/** Bốn liều theo buổi của dòng đơn/đơn mẫu GỬI LÊN: bỏ trống = 0 (dòng "Khi cần" không có buổi nào). Phản hồi vẫn luôn có đủ bốn số. */
export const prescriptionDosePeriodsInputShape = {
  doseMorning: doseAmountSchema.default(0),
  doseNoon: doseAmountSchema.default(0),
  doseAfternoon: doseAmountSchema.default(0),
  doseEvening: doseAmountSchema.default(0),
};

export const prescriptionDoseModeFieldsShape = {
  doseMode: doseModeSchema.optional(),
  singleDose: doseAmountSchema.optional(),
  quantity: z.number().int().min(0).max(MAX_AS_NEEDED_QUANTITY).optional(),
};

/**
 * "Theo buổi" (gửi tường minh) bắt buộc có số ngày; "Khi cần" thì số ngày là mức dùng tối đa, được để trống khi còn nháp. Bỏ trống `doseMode` thì máy chủ quyết theo cấu hình thuốc và tự từ chối nếu hoá ra "Theo buổi" mà thiếu số ngày.
 */
export function refineDoseModeFields(data: { doseMode?: DoseMode; durationDays?: number }, ctx: z.RefinementCtx): void {
  if (data.doseMode === 'SCHEDULED' && data.durationDays === undefined) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Nhập số ngày dùng thuốc.', path: ['durationDays'] });
  }
}

/** Thời điểm dùng thuốc so với bữa ăn (Thông tư 26/2025/TT-BYT). */
export const usageTimingSchema = z.enum(['BEFORE_MEAL', 'WITH_MEAL', 'AFTER_MEAL', 'BEFORE_SLEEP', 'ANY_TIME']);
export type UsageTiming = z.infer<typeof usageTimingSchema>;

const USAGE_TIMING_TEXT: Record<UsageTiming, string> = {
  BEFORE_MEAL: ' trước ăn',
  WITH_MEAL: ' trong bữa ăn',
  AFTER_MEAL: ' sau ăn',
  BEFORE_SLEEP: ' trước khi ngủ',
  ANY_TIME: ', không phụ thuộc bữa ăn',
};

/**
 * Câu hướng dẫn in dưới tên thuốc: "Uống sau ăn. Uống nhiều nước". Phần bác sĩ gõ đã mở đầu bằng đúng cụm đường dùng, thời điểm (đơn cũ) thì không lặp lại.
 * `apps/web` chỉ import kiểu từ gói này nên có bản riêng cùng quy tắc ở `prescription-usage.ts`.
 */
export function formatDrugUsage(item: { routeName: string | null; usageTiming: UsageTiming | null; instruction: string | null }): string {
  const timing = item.usageTiming ? USAGE_TIMING_TEXT[item.usageTiming] : '';
  const usage = item.routeName ? `${item.routeName}${timing}` : timing.replace(/^[ ,]+/, '').replace(/^./u, (c) => c.toUpperCase());
  const extra = item.instruction?.trim() ?? '';
  if (usage === '' || extra === '') return usage || extra;
  return extra.toLowerCase().startsWith(usage.toLowerCase()) ? extra : `${usage}. ${extra}`;
}

/** Đường dùng và thời điểm dùng của một dòng thuốc. Không gửi `routeCode` = lấy đường dùng khai ở danh mục thuốc. */
export const prescriptionUsageFieldsShape = {
  routeCode: z.string().trim().min(1).max(50).optional(),
  usageTiming: usageTimingSchema.nullable().optional(),
};

const prescriptionItemInputSchema = z
  .object({
    drugId: z.string().uuid().optional(),
    freeTextDrugName: z.string().min(1).max(200).optional(),
    ...prescriptionDosePeriodsInputShape,
    ...prescriptionDoseModeFieldsShape,
    ...prescriptionUsageFieldsShape,
    durationDays: z.number().int().positive().optional(),
    instruction: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    refineDoseModeFields(data, ctx);
    const hasDrug = data.drugId !== undefined;
    const hasFreeText = data.freeTextDrugName !== undefined;
    if (hasDrug === hasFreeText) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Mỗi dòng thuốc phải có đúng một trong hai: chọn thuốc trong danh mục HOẶC nhập tên thuốc tự do.',
        path: ['drugId'],
      });
    }
    // Liều KHÔNG bắt buộc ở đây: đơn NHÁP được lưu ngay khi vừa thêm thuốc (chưa nhập liều) để cảnh báo trùng hoạt chất hiện liền (#241).
    // Bắt buộc có liều ở lúc KÝ (server) và ĐÍNH CHÍNH (`amendPrescriptionRequestSchema`).
  });

/** Dòng đã có liều dùng ít nhất 1 buổi trong ngày (Sáng/Trưa/Chiều/Tối). */
export function hasAnyDose(periods: PrescriptionDosePeriods): boolean {
  return doseToUnits(periods.doseMorning) + doseToUnits(periods.doseNoon) + doseToUnits(periods.doseAfternoon) + doseToUnits(periods.doseEvening) > 0;
}

/** Dòng đơn đã đủ liều để ký (#267): "Theo buổi" cần ít nhất 1 buổi > 0; "Khi cần" cần liều mỗi lần > 0 VÀ số lượng > 0. */
export function isPrescriptionDoseComplete(item: PrescriptionDosePeriods & { doseMode?: DoseMode; singleDose?: number | null; quantity?: number }): boolean {
  if (item.doseMode === 'AS_NEEDED') return (item.singleDose ?? 0) > 0 && (item.quantity ?? 0) > 0;
  return hasAnyDose(item);
}

/**
 * Dòng có liều LẺ theo nghĩa "bẻ viên" (#241): kiểu "Khi cần" xét liều mỗi lần; thuốc tính liều bằng đơn vị khác viên/gói (ml...) KHÔNG có khái niệm bẻ nên không bao giờ coi là liều lẻ.
 */
export function hasFractionalPrescriptionDose(item: PrescriptionDosePeriods & { doseMode?: DoseMode; singleDose?: number | null; doseUnitName?: string | null }): boolean {
  if (item.doseUnitName) return false;
  if (item.doseMode === 'AS_NEEDED') return doseToUnits(item.singleDose ?? 0) % DOSE_GRID !== 0;
  return hasFractionalDose(item);
}

/** Tổng số lượng (đơn vị nhỏ nhất của thuốc) — dùng ở CẢ backend (tính `quantity` lúc lưu) lẫn
 * frontend (xem trước lúc còn đang gõ, trước khi lưu — `apps/web` không được import `@nexamed/core`,
 * #073, nên hàm thuần này đặt ở đây thay vì `packages/core`). */
export function computePrescriptionQuantity(periods: PrescriptionDosePeriods, durationDays: number, dosePerBaseUnit?: number | null): number {
  return Math.ceil(computePrescriptionExactUnits(periods, durationDays) / unitsPerBaseUnit(dosePerBaseUnit));
}

/**
 * Bao nhiêu "1/20 đơn vị liều" thì tròn 1 đơn vị nhỏ nhất (đơn vị kho): thuốc viên/gói = 20 (1 viên = 20 nấc); dung dịch tính theo ml = 20 × dung tích mỗi Hộp (60 ml → 1200).
 * Dung tích là bội của ¼ nên nhân 20 luôn ra số nguyên (#267, #334).
 */
export function unitsPerBaseUnit(dosePerBaseUnit?: number | null): number {
  return dosePerBaseUnit && dosePerBaseUnit > 0 ? Math.max(1, Math.round(dosePerBaseUnit * DOSE_GRID)) : DOSE_GRID;
}

/** Tổng số theo đơn vị 1/20 (số nguyên) trước khi làm tròn — `% DOSE_GRID !== 0` nghĩa là tổng lẻ, đã bị LÀM TRÒN LÊN. */
export function computePrescriptionExactUnits(periods: PrescriptionDosePeriods, durationDays: number): number {
  const perDay = doseToUnits(periods.doseMorning) + doseToUnits(periods.doseNoon) + doseToUnits(periods.doseAfternoon) + doseToUnits(periods.doseEvening);
  return perDay * durationDays;
}

/** Cấu hình "Cách kê liều" của thuốc (`drug.dose_mode`/`dose_unit_code` đã đổi sang tên, `dose_per_base_unit`, #267) — đầu vào của `resolvePrescriptionItemDose`. */
export interface DrugDoseConfigLike {
  doseMode: DoseMode;
  doseUnitName: string | null;
  dosePerBaseUnit: number | null;
}

/** Một dòng đơn/đơn mẫu khách gửi lên, ở mức `resolvePrescriptionItemDose` cần. */
export interface PrescriptionItemDoseInput extends PrescriptionDosePeriods {
  doseMode?: DoseMode;
  singleDose?: number;
  quantity?: number;
  durationDays?: number;
}

/** Phần "liều" của dòng đơn đã chốt để GHI DB — dùng chung cho đơn và đơn mẫu để hai nơi không lệch nhau. */
export interface ResolvedPrescriptionItemDose extends PrescriptionDosePeriods {
  doseMode: DoseMode;
  singleDose: number | null;
  /** "Khi cần": số ngày dùng TỐI ĐA, `null` = chưa nhập (chặn ở bước ký, TT 26/2025). Dòng "Theo buổi" thiếu số ngày thì `null` — nơi gọi phải từ chối (không tự bịa số ngày). */
  durationDays: number | null;
  doseUnitName: string | null;
  dosePerBaseUnit: number | null;
  quantity: number;
}

/**
 * Chốt kiểu kê + số lượng của một dòng đơn (#267). Quy tắc:
 * - Thuốc có ĐƠN VỊ LIỀU (ml...): kiểu kê cố định theo cấu hình thuốc, bỏ qua `doseMode` khách gửi. Thuốc viên/gói: theo khách gửi, bỏ trống thì theo cấu hình thuốc; dòng tự do (không có cấu hình) bỏ trống = "Theo buổi".
 * - "Theo buổi": số lượng LUÔN do máy chủ tính = LÀM TRÒN LÊN(tổng liều × số ngày ÷ dung tích mỗi đơn vị nhỏ nhất). "Khi cần": 4 liều theo buổi = 0, số ngày là số ngày dùng tối đa (không tính vào số lượng), số lượng lấy thẳng từ bác sĩ.
 * - Đơn vị liều + dung tích CHỤP vào dòng để đơn đã ký không đổi khi thuốc đổi cấu hình sau này.
 */
export function resolvePrescriptionItemDose(item: PrescriptionItemDoseInput, config: DrugDoseConfigLike | null): ResolvedPrescriptionItemDose {
  const doseUnitName = config?.doseUnitName ?? null;
  const dosePerBaseUnit = doseUnitName !== null ? (config?.dosePerBaseUnit ?? null) : null;
  const doseMode: DoseMode = doseUnitName !== null ? config!.doseMode : (item.doseMode ?? config?.doseMode ?? 'SCHEDULED');
  if (doseMode === 'AS_NEEDED') {
    return {
      doseMode,
      doseMorning: 0,
      doseNoon: 0,
      doseAfternoon: 0,
      doseEvening: 0,
      singleDose: item.singleDose ?? null,
      durationDays: item.durationDays ?? null,
      doseUnitName,
      dosePerBaseUnit,
      quantity: item.quantity ?? 0,
    };
  }
  const durationDays = item.durationDays ?? null;
  return {
    doseMode,
    doseMorning: item.doseMorning,
    doseNoon: item.doseNoon,
    doseAfternoon: item.doseAfternoon,
    doseEvening: item.doseEvening,
    singleDose: null,
    durationDays,
    doseUnitName,
    dosePerBaseUnit,
    quantity: durationDays === null ? 0 : computePrescriptionQuantity(item, durationDays, dosePerBaseUnit),
  };
}

/** Liều một buổi dạng đọc được: 0,5 → "½", 1,5 → "1½", 2 → "2", 0,25 → "¼". */
export function formatDoseAmount(dose: number): string {
  const units = doseToUnits(dose);
  // Không nằm trên lưới ¼ (thuốc nước bước 0,1 bị gọi nhầm): hiện số thập phân thay vì làm tròn sai.
  if (units % 5 !== 0) return formatDoseDecimal(dose);
  const whole = Math.floor(units / DOSE_GRID);
  const frac = ['', '¼', '½', '¾'][(units % DOSE_GRID) / 5] ?? '';
  if (whole === 0 && frac === '') return '0';
  return `${whole > 0 ? whole : ''}${frac}`;
}

/** Liều dạng số thập phân kiểu Việt cho đơn vị liều không phải viên (ml...): 2.5 → "2,5", 10 → "10". Không dùng ký hiệu ½ ¼ (#267). */
export function formatDoseDecimal(dose: number): string {
  return String(Math.round(dose * 100) / 100).replace('.', ',');
}

/** Chuỗi hiển thị "Sáng 1 - Chiều 1 - Tối ½" (bỏ buổi = 0) — dùng cho các nơi CHỈ ĐỌC không có 4 ô
 * riêng để hiện (in đơn, "Phát thuốc", bệnh án PDF). `"—"` khi cả 4 buổi đều 0 (dữ liệu cũ trước
 * #196, đã gộp nội dung gốc vào `instruction` lúc migrate — xem migration
 * `20260929110000_prescription_dose_periods`). */
export function formatDoseSummary(periods: PrescriptionDosePeriods, doseUnit?: string | null): string {
  const amount = doseUnit ? formatDoseDecimal : formatDoseAmount;
  const suffix = doseUnit ? ` ${doseUnit}` : '';
  const parts: string[] = [];
  if (periods.doseMorning > 0) parts.push(`Sáng ${amount(periods.doseMorning)}${suffix}`);
  if (periods.doseNoon > 0) parts.push(`Trưa ${amount(periods.doseNoon)}${suffix}`);
  if (periods.doseAfternoon > 0) parts.push(`Chiều ${amount(periods.doseAfternoon)}${suffix}`);
  if (periods.doseEvening > 0) parts.push(`Tối ${amount(periods.doseEvening)}${suffix}`);
  return parts.length > 0 ? parts.join(' - ') : '—';
}

/**
 * Cột "Liều dùng" của MỌI nơi chỉ đọc (bản in đơn, phiếu xuất, bệnh án PDF, gói liên thông, nhãn): "Theo buổi" → "Sáng 5 ml - Tối 5 ml"; "Khi cần" → "Mỗi lần 1,5 gói, khi cần" (#267).
 * `unitName` = tên đơn vị nhỏ nhất của thuốc ("gói"), chỉ dùng cho "Khi cần" không có đơn vị liều riêng; nơi gọi không biết tên đơn vị thì bỏ trống (câu vẫn đọc được: "Mỗi lần 1,5, khi cần").
 */
export function formatPrescriptionDose(
  item: PrescriptionDosePeriods & { doseMode?: DoseMode | null; singleDose?: number | null; doseUnitName?: string | null; unitName?: string | null },
): string {
  if (item.doseMode === 'AS_NEEDED') {
    const dose = item.singleDose ?? 0;
    if (dose <= 0) return 'Khi cần';
    const unit = item.doseUnitName ?? item.unitName?.trim().toLocaleLowerCase('vi-VN') ?? '';
    return `Mỗi lần ${formatDoseDecimal(dose)}${unit ? ` ${unit}` : ''}, khi cần`;
  }
  return formatDoseSummary(item, item.doseUnitName);
}

/**
 * Liều ghi cho NGƯỜI BỆNH đọc trên đơn in, bệnh án, nhãn thuốc và bảng đơn đã ký: mỗi buổi kèm đơn vị, "Sáng 1 viên, Tối ½ viên" (TT 26/2025: ghi rõ liều mỗi lần).
 * Khác `formatPrescriptionDose` (chuỗi gọn, dùng ở gói liên thông, nhật ký) ở đơn vị và dấu phẩy. Không biết đơn vị thì chỉ ghi số.
 */
export function formatPatientDose(item: Parameters<typeof formatPrescriptionDose>[0]): string {
  // "Giọt" → "giọt"; giữ nguyên ký hiệu như "ml", "IU".
  const doseUnitName = item.doseUnitName?.replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLocaleLowerCase('vi-VN'));
  if (item.doseMode === 'AS_NEEDED') return formatPrescriptionDose({ ...item, doseUnitName });
  const unit = doseUnitName ?? item.unitName?.trim().toLocaleLowerCase('vi-VN') ?? '';
  const amount = item.doseUnitName ? formatDoseDecimal : formatDoseAmount;
  const periods: Array<[string, number]> = [
    ['Sáng', item.doseMorning],
    ['Trưa', item.doseNoon],
    ['Chiều', item.doseAfternoon],
    ['Tối', item.doseEvening],
  ];
  const parts = periods.filter(([, dose]) => dose > 0).map(([label, dose]) => `${label} ${amount(dose)} ${unit}`.trim());
  return parts.length > 0 ? parts.join(', ') : '—';
}

/** `PUT /encounters/:id/prescription-items` — thay thế TOÀN BỘ danh sách dòng thuốc của đơn nháp hiện tại (tạo đơn nháp nếu chưa có). Chỉ dùng được khi đơn CHƯA ký (`PrescriptionAlreadySignedError` nếu đã ký). */
export const savePrescriptionItemsRequestSchema = z.object({
  items: z.array(prescriptionItemInputSchema),
  /** "Lời dặn của bác sĩ" riêng cho đơn thuốc (#241) — in cuối đơn. Bỏ trống/`''` = xoá lời dặn. Không gửi = giữ nguyên. */
  doctorAdvice: z.string().max(2000).optional(),
});
export type SavePrescriptionItemsRequest = z.infer<typeof savePrescriptionItemsRequestSchema>;

export const prescriptionItemSchema = z.object({
  id: z.string().uuid(),
  /** `null` = dòng "kê thuốc tự do, không qua danh mục" — xem `freeTextDrugName`. */
  drugId: z.string().uuid().nullable(),
  /** Tên hiển thị — LUÔN có giá trị dù nguồn là thuốc thật hay tên tự do (server resolve sẵn). */
  drugName: z.string(),
  /** Tên ghi trên đơn theo Thông tư 26/2025 ("paracetamol (Panadol) 500mg"); chụp lúc ký, đơn ký trước đó giữ tên trong danh mục. */
  printName: z.string(),
  /** Tên trên phiếu hướng dẫn cho người bệnh: "Panadol (paracetamol) 500mg". */
  patientName: z.string(),
  /** Thuốc độc luôn đứng đầu đơn. */
  isToxic: z.boolean(),
  /** Có giá trị CHỈ khi `drugId=null` (dòng tự do) — dùng để phân biệt hiển thị badge "Ngoài danh mục". */
  freeTextDrugName: z.string().nullable(),
  activeIngredient: z.string().nullable(),
  doseMorning: z.number(),
  doseNoon: z.number(),
  doseAfternoon: z.number(),
  doseEvening: z.number(),
  /** Dòng "Khi cần": số ngày dùng tối đa, `null` = chưa nhập hoặc đơn ký trước khi có quy định này. */
  durationDays: z.number().int().nullable(),
  /** Kiểu kê của dòng này (#267): theo buổi hay "Khi cần". */
  doseMode: doseModeSchema,
  /** Liều mỗi lần của kiểu "Khi cần" (cùng đơn vị với `doseUnitName` nếu có, không thì theo đơn vị nhỏ nhất); `null` khi "Theo buổi". */
  singleDose: z.number().nullable(),
  /** Đơn vị liều (TÊN hiển thị như "ml", không phải mã danh mục) CHỤP lúc lưu để đơn đã ký không đổi khi thuốc đổi cấu hình; `null` = liều tính theo chính đơn vị nhỏ nhất. */
  doseUnitName: z.string().nullable(),
  /** Dung tích mỗi đơn vị nhỏ nhất theo đơn vị liều (60 = mỗi Hộp 60 ml), chụp cùng `doseUnitName`. */
  dosePerBaseUnit: z.number().nullable(),
  /** Tổng số nguyên theo đơn vị nhỏ nhất, đã LÀM TRÒN LÊN (#241). */
  quantity: z.number().int(),
  /** "Cho phép chia nhỏ" của thuốc (#241) — `true` cho dòng tự do. Web dùng để hiện nhãn "không chia được" + lọc pill liều lẻ. */
  isSplittable: z.boolean(),
  /** Đơn vị nhỏ nhất của thuốc (`drug.baseUnitCode`), resolve qua JOIN — CHỈ hiển thị, không sửa
   * được (docs/DECISIONS.md #196). `null` cho dòng "kê thuốc tự do" hoặc thuốc chưa khai đơn vị cơ sở. */
  unitCode: z.string().nullable(),
  /** Đường dùng: mã danh mục + tên chụp lúc lưu. */
  routeCode: z.string().nullable(),
  routeName: z.string().nullable(),
  usageTiming: usageTimingSchema.nullable(),
  instruction: z.string().nullable(),
  /**
   * Loại đơn Bộ Y tế của dòng này (C/N/H/Y, #242) — CHỈ có giá trị khi phòng khám bật chế độ "Chuẩn Bộ Y tế" (`Prescription.standardMode`), `null` khi tắt hoặc đơn đã ký trước ngày bật.
   * Đơn nháp: tính lại theo ánh xạ hiện tại mỗi lần đọc; đơn đã ký: lấy từ đơn pháp lý đã cấp mã (không đổi theo ánh xạ sau này).
   */
  kind: prescriptionKindSchema.nullable(),
  /** Đơn pháp lý (mã chuẩn) chứa dòng này — `null` khi còn nháp hoặc đơn ký trước ngày bật chế độ chuẩn. */
  documentId: z.string().uuid().nullable(),
});
export type PrescriptionItem = z.infer<typeof prescriptionItemSchema>;

/**
 * Đơn thuốc PHÁP LÝ (docs/DECISIONS.md #242, giai đoạn 2): một lần ký đơn có nhiều loại (C/N/H/Y) tự tách thành từng đơn, MỖI ĐƠN MỘT MÃ chuẩn Bộ Y tế
 * `xxxxxyyyyyyy-z`. Chỉ có khi đơn ký lúc chế độ "Chuẩn Bộ Y tế" đang bật.
 */
export const prescriptionDocumentSchema = z.object({
  id: z.string().uuid(),
  kind: prescriptionKindSchema,
  /** Mã chuẩn 14 ký tự, ví dụ `790010000043-C`. */
  nationalCode: z.string(),
  /** `false` = phòng khám chưa bật mã chuẩn: `nationalCode` là mã đơn nội bộ (thêm đuôi `-N`, `-H`), không gửi cổng liên thông. */
  isNational: z.boolean(),
  /** Các dòng thuốc (`PrescriptionItem.id`) thuộc đơn pháp lý này. */
  itemIds: z.array(z.string().uuid()),
});
export type PrescriptionDocument = z.infer<typeof prescriptionDocumentSchema>;

/**
 * `kind`: `duplicate_active_ingredient` (PRE-02, giữa các dòng trong đơn) / `allergy` (PRE-03, đối
 * chiếu danh mục "Dị nguyên" đã gán cho bệnh nhân — không phải `patient.allergyNote` tự do) /
 * `stock_insufficient` (Kho Thuốc GĐ5 — kê vượt tổng tồn kho toàn phòng khám, CHỈ tính khi
 * `pharmacyStockTrackingEnabled=true`). `label` là tên hoạt chất/tên dị nguyên/tên thuốc thiếu tồn;
 * `drugNames` liệt kê thuốc liên quan để bác sĩ đối chiếu.
 */
export const prescriptionWarningSchema = z.object({
  kind: z.enum(['duplicate_active_ingredient', 'allergy', 'stock_insufficient', 'not_splittable', 'interaction', 'pregnancy']),
  label: z.string(),
  drugNames: z.array(z.string()),
  /** Khoá định danh cảnh báo (`<kind>:<nhãn chuẩn hoá>`) — dùng để "Bỏ qua cảnh báo này" (#228). */
  key: z.string(),
  /** Có giá trị khi bác sĩ đã bỏ qua cảnh báo này TRÊN ĐƠN HIỆN TẠI (chỉ `duplicate_active_ingredient` và `not_splittable` bỏ qua được). */
  acknowledged: z.object({ at: z.string(), byName: z.string(), reason: z.string().nullable() }).nullable(),
  /** Chỉ `allergy` (#338): vì sao khớp khi KHÔNG phải do tên thuốc chứa tên dị nguyên (vd "Amoxicillin thuộc nhóm dị ứng chéo Penicillin."). */
  explanation: z.string().nullable().optional(),
  /** Chỉ `interaction` (#338) và `pregnancy` (#364): Chống chỉ định (đỏ) hoặc Thận trọng (vàng). */
  severity: z.enum(['CONTRAINDICATED', 'CAUTION']).optional(),
  /** Chỉ `interaction` (#338): nguồn và nội dung giải thích của cặp. `conditional` = cặp Bộ Y tế in đậm (chống chỉ định có điều kiện/nên tránh). */
  interaction: z
    .object({
      tier: z.enum(['BYT', 'CLINIC']),
      conditional: z.boolean(),
      mechanism: z.string().nullable(),
      consequence: z.string().nullable(),
      management: z.string().nullable(),
      /** Nguồn từng thuốc của cặp (#338): "đơn này" / "đơn đã ký 08/12/2026, còn 3 ngày" / "đang dùng ngoài phòng khám" — cùng thứ tự `drugNames`. */
      parties: z.array(z.object({ name: z.string(), note: z.string() })).optional(),
    })
    .optional(),
  /** Chỉ `pregnancy` (#364): giai đoạn đang áp, lý do, thuốc thay thế, nguồn; `note` ghi thuốc đang dùng từ đâu, `null` là thuốc của đơn này. */
  pregnancy: z
    .object({
      stage: z.enum(['TRIMESTER_1', 'TRIMESTER_2', 'TRIMESTER_3', 'PREGNANT_UNKNOWN', 'BREASTFEEDING']),
      reason: z.string().nullable(),
      alternative: z.string().nullable(),
      source: z.string(),
      note: z.string().nullable(),
    })
    .optional(),
});
export type PrescriptionWarning = z.infer<typeof prescriptionWarningSchema>;

/**
 * "Bỏ qua cảnh báo này cho đơn hiện tại" (#228) — CHỈ cảnh báo trùng hoạt chất, CHỈ đơn nháp, lý do không bắt buộc.
 * `acknowledged=false` = bật lại cảnh báo đã bỏ qua. `version` = version của đơn (optimistic locking).
 */
export const acknowledgePrescriptionWarningRequestSchema = z.object({
  key: z.string().min(1).max(200),
  acknowledged: z.boolean(),
  reason: z.string().trim().max(300).optional(),
  version: z.number().int().positive(),
});
export type AcknowledgePrescriptionWarningRequest = z.infer<typeof acknowledgePrescriptionWarningRequestSchema>;

/** Chẩn đoán ghi lên giấy của người bệnh. */
export const printDiagnosisSchema = z.object({ icd10Code: z.string(), icd10Name: z.string(), type: z.enum(['PRIMARY', 'SECONDARY']), note: z.string().nullable() });
export type PrintDiagnosis = z.infer<typeof printDiagnosisSchema>;

/** `forPrint=true`: gọi đúng lúc bấm In, trả chẩn đoán đủ cho giấy của người bệnh; không có thì mã hạn chế xem vẫn bị che (#373). */
export const prescriptionPrintInfoQuerySchema = z.object({ forPrint: z.enum(['true', 'false']).optional() });

/**
 * Thông tin bệnh nhân IN THÊM trên đơn thuốc (docs/DECISIONS.md #242, mockup 20/10/2026) — chỉ lấy khi bấm In, KHÔNG nằm trong `GET .../consultation` để không giải mã CCCD mỗi lần mở màn khám.
 * `nationalId` đã giải mã; `null` nếu bệnh nhân chưa có CCCD HOẶC người in không có quyền xem hồ sơ bệnh nhân (`patient.read`).
 */
export const prescriptionPrintInfoSchema = z.object({
  patientCode: z.string(),
  nationalId: z.string().nullable(),
  address: patientAddressSchema.nullable(),
  phone: z.string(),
  /** Cân nặng (gram) lấy từ sinh hiệu MỚI NHẤT của lượt khám có ghi cân nặng; `null` = chưa đo. */
  weightGram: z.number().int().nullable(),
  /** Tuổi tính theo tháng tại thời điểm in — web dùng để chỉ in người giám hộ cho trẻ dưới 72 tháng. */
  ageMonths: z.number().int().nonnegative(),
  /** Người thân trong hồ sơ (họ tên + quan hệ); `null` nếu hồ sơ chưa ghi. */
  guardian: z.object({ fullName: z.string(), relationship: z.string().nullable() }).nullable(),
  /** Thẻ BHYT đã chụp lúc tiếp nhận (S2-04, #243) — `null` khi công tắc "Áp dụng BHYT" tắt hoặc người in không có `patient.read`. Web in dòng này khi ô tích của bản mẫu đơn thuốc bật. */
  insurance: encounterInsuranceSchema.nullable(),
  /** Dòng "Tuổi thai" (#361); `null` khi không mang thai hoặc chưa rõ tuổi thai. */
  pregnancy: pregnancyPrintSchema.nullable(),
  /** Đủ cả mã hạn chế xem khi gọi với `forPrint=true` (#373). */
  diagnoses: z.array(printDiagnosisSchema),
});
export type PrescriptionPrintInfo = z.infer<typeof prescriptionPrintInfoSchema>;

/**
 * Kiểm soát liều khi kê đơn (docs/DECISIONS.md #334) — API tính sẵn (web không import hàm tính từ core): cảnh báo, dòng "trong quy tắc", gợi ý liều và nhắc cân nặng.
 * `itemId` = `PrescriptionItem.id` của dòng mà khung hiện DƯỚI hàng liều. Chỉ có ở đơn NHÁP khi công tắc "Kiểm soát liều" bật.
 */
export const prescriptionDoseFindingSchema = z.object({
  /** Khoá ổn định để "Bỏ qua cảnh báo này" (#228). */
  key: z.string(),
  code: z.enum(['CONTRAINDICATED_AGE', 'OVER_MAX_PER_DOSE', 'OVER_MAX_PER_DAY', 'ABOVE_RULE_DOSE', 'BELOW_RULE_DOSE', 'DOSES_PER_DAY_OUT_OF_RULE']),
  itemId: z.string().uuid(),
  drugId: z.string().uuid(),
  /** `blockable`: chặn ký khi phòng khám bật "Chặn ký khi liều vi phạm" (chống chỉ định tuổi, vượt mức tối đa). `warning`: luôn chỉ cảnh báo. */
  severity: z.enum(['warning', 'blockable']),
  message: z.string(),
  acknowledged: z.object({ at: z.string(), byName: z.string(), reason: z.string().nullable() }).nullable(),
});
export type PrescriptionDoseFinding = z.infer<typeof prescriptionDoseFindingSchema>;

export const prescriptionDoseCheckSchema = z.object({
  /** Phòng khám đang bật chặn ký: cảnh báo `blockable` KHÔNG bỏ qua được. */
  blockEnabled: z.boolean(),
  /** `true` = lần này máy chủ chưa kiểm được liều (lỗi đọc quy tắc/cấu hình): web báo "Chưa kiểm được liều, thử lại sau" kèm Thử lại và KHÔNG chặn ký. */
  unavailable: z.boolean(),
  findings: z.array(prescriptionDoseFindingSchema),
  inRule: z.array(z.object({ itemId: z.string().uuid(), drugId: z.string().uuid(), message: z.string() })),
  suggestions: z.array(
    z.object({
      itemId: z.string().uuid(),
      drugId: z.string().uuid(),
      text: z.string(),
      low: z.number(),
      high: z.number(),
      /** Giá trị nút "Áp dụng" theo đơn vị liều, đã làm tròn theo bước liều của thuốc. */
      applyValue: z.number(),
      unit: z.string(),
    }),
  ),
  weightNotice: z.object({ code: z.enum(['WEIGHT_MISSING', 'WEIGHT_STALE']), message: z.string() }).nullable(),
  /** Thuốc đang kiểm theo quy tắc liều trẻ em của HOẠT CHẤT (#366): câu nói rõ theo quy tắc nào, `ruleId` để mở xem. */
  ingredientRules: z.array(z.object({ itemId: z.string().uuid(), drugId: z.string().uuid(), ruleId: z.string().uuid(), message: z.string() })),
  /** Thuốc của trẻ em chưa kiểm được theo hoạt chất: chưa có quy tắc, hoặc chưa khai hàm lượng để đổi ra mg. */
  unchecked: z.array(z.object({ itemId: z.string().uuid(), drugId: z.string().uuid(), message: z.string() })),
  /** Có bộ quy tắc liều trẻ em mặc định nhưng phòng khám chưa duyệt dòng nào. */
  defaultRulesPending: z.boolean(),
});
export type PrescriptionDoseCheck = z.infer<typeof prescriptionDoseCheckSchema>;

/**
 * "Kiểm tương tác thuốc" (#338) — chỉ đơn NHÁP khi phòng khám bật công tắc; `null` = tắt hoặc đơn đã ký.
 * `unverifiedDrugNames`: thuốc chưa có hoạt chất có cấu trúc (kê tự do/chưa khai) nên CHƯA kiểm được — web nói rõ để bác sĩ tự đối chiếu.
 * `blockEnabled`: bật "Chặn ký khi có chống chỉ định tương tác" — cặp Chống chỉ định chưa bỏ qua (kèm lý do) thì không ký được.
 */
export const prescriptionInteractionCheckSchema = z.object({
  blockEnabled: z.boolean(),
  unverifiedDrugNames: z.array(z.string()),
});
export type PrescriptionInteractionCheck = z.infer<typeof prescriptionInteractionCheckSchema>;

/** Đơn "N"/"H" điều trị bệnh cấp tính hay cần chữa trị dài ngày. */
export const prescriptionTreatmentTermSchema = z.enum(['ACUTE', 'LONG_TERM']);
export type PrescriptionTreatmentTermValue = z.infer<typeof prescriptionTreatmentTermSchema>;

/** Kiểm đơn theo Thông tư 26/2025/TT-BYT — máy chủ tính, chỉ có ở đơn NHÁP. */
export const prescriptionComplianceIssueSchema = z.object({
  code: z.enum([
    'RESIDENCE_MISSING',
    'CHILD_WEIGHT_MISSING',
    'CHILD_ESCORT_MISSING',
    'TREATMENT_TERM_MISSING',
    'LONG_TERM_NOT_CANCER',
    'NARCOTIC_DISABLED',
    'NARCOTIC_PRESCRIBER_NOT_LISTED',
    'NARCOTIC_COMMITMENT_MISSING',
    'STABLE_NOT_CONFIRMED',
    'DURATION_MISSING',
    'DURATION_EXCEEDED',
    'ROUTE_MISSING',
    'USAGE_TIMING_MISSING',
    'LICENSE_MISSING',
  ]),
  /** `true` = phải bổ sung mới ký được; `false` = chỉ nhắc. */
  blocking: z.boolean(),
  message: z.string(),
  itemId: z.string().nullable(),
  /** Tên thuốc của dòng có lỗi; thiếu cam kết thì là tên mọi thuốc “N” của đơn, cách nhau dấu phẩy; `null` với lỗi không gắn thuốc nào. */
  drugName: z.string().nullable(),
  maxDays: z.number().int().nullable(),
  kind: z.enum(['N', 'H']).nullable(),
});
export type PrescriptionComplianceIssueDto = z.infer<typeof prescriptionComplianceIssueSchema>;

export const prescriptionComplianceSchema = z.object({
  issues: z.array(prescriptionComplianceIssueSchema),
  /** Tên chẩn đoán thuộc Phụ lục VII khi đơn đang kê trên 30 ngày: web hiện ô xác nhận "Bệnh đang ổn định". `null` = không cần. */
  stableDiseaseName: z.string().nullable(),
  /** Các loại đơn phải chọn cấp tính/dài ngày. */
  termKinds: z.array(z.enum(['N', 'H'])),
});
export type PrescriptionCompliance = z.infer<typeof prescriptionComplianceSchema>;

const isoDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ.').refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v), 'Ngày không hợp lệ.');

/** Phần thông tin theo Thông tư 26/2025 lưu CÙNG đơn; không gửi = giữ nguyên, `''`/`null` = xoá. */
const prescriptionLegalFieldsShape = {
  escortName: z.string().trim().max(200).optional(),
  escortRelation: z.string().trim().max(100).optional(),
  stableConfirmed: z.boolean().optional(),
  treatmentTermN: prescriptionTreatmentTermSchema.nullable().optional(),
  treatmentTermH: prescriptionTreatmentTermSchema.nullable().optional(),
};

/**
 * `PUT /encounters/:id/prescription/required-info` — bổ sung thông tin còn thiếu để ký đơn, lưu trong MỘT giao dịch: địa chỉ vào hồ sơ bệnh nhân (cần thêm quyền sửa hồ sơ), cân nặng vào
 * sinh hiệu của lượt khám (cần thêm quyền ghi sinh hiệu), phần còn lại vào đơn nháp. Đơn đã ký thì chỉ nhận địa chỉ và cân nặng; phần còn lại gửi kèm yêu cầu đính chính.
 */
export const savePrescriptionRequiredInfoRequestSchema = z
  .object({
    ...prescriptionLegalFieldsShape,
    address: patientAddressSchema.optional(),
    /** Bắt buộc khi gửi `address` — chống ghi đè hồ sơ vừa được người khác sửa. */
    patientVersion: z.number().int().optional(),
    weightGram: z.number().int().min(500, 'Cân nặng không hợp lệ.').max(300_000, 'Cân nặng không hợp lệ.').optional(),
    /** Ngày bắt đầu đơn “N”: từ hôm nay đến 5 ngày sau. `null` = theo ngày ký. */
    narcoticStartDate: isoDaySchema.nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.address !== undefined && data.patientVersion === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Thiếu phiên bản hồ sơ bệnh nhân.', path: ['patientVersion'] });
    }
    if (Object.values(data).every((v) => v === undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Chưa có thông tin nào để lưu.' });
    }
  });
export type SavePrescriptionRequiredInfoRequest = z.infer<typeof savePrescriptionRequiredInfoRequestSchema>;

/** `GET /icd10/long-term-diseases` — Phụ lục VII, Thông tư 26/2025: bệnh được kê đơn trên 30 ngày (tối đa 90). Chỉ đọc. */
export const longTermDiseaseListResponseSchema = z.object({
  items: z.array(z.object({ no: z.number().int(), itemNo: z.string(), name: z.string(), group: z.string(), icd10: z.string() })),
});
export type LongTermDiseaseListResponse = z.infer<typeof longTermDiseaseListResponseSchema>;

/** Số CCCD hoặc hộ chiếu của người ký cam kết, người nhận thuốc. */
export const identityDocumentNoSchema = z.string().trim().regex(/^[0-9A-Za-z]{6,20}$/, 'Số CCCD hoặc hộ chiếu không hợp lệ.');

/** Người ký cam kết sử dụng thuốc gây nghiện. */
export const narcoticSignerTypeSchema = z.enum(['PATIENT', 'REPRESENTATIVE']);

/** `PUT /encounters/:id/prescription/narcotic-commitment` — cam kết của đơn “N” (Phụ lục IV, Thông tư 26/2025). `version` bắt buộc khi sửa bản đã có. */
export const saveNarcoticCommitmentRequestSchema = z.object({
  signerType: narcoticSignerTypeSchema,
  signerName: z.string().trim().min(1, 'Phải nhập họ tên người cam kết.').max(200),
  signerIdNo: identityDocumentNoSchema,
  signerAddress: z.string().trim().max(500).optional(),
  signerPhone: z.string().trim().max(20).optional(),
  signedDate: isoDaySchema,
  signedCopyReceived: z.boolean(),
  /** Tệp bản đã ký ở Hình ảnh & Tài liệu của đúng bệnh nhân này; không gửi = giữ nguyên, `null` = bỏ đính kèm. */
  patientDocumentId: z.string().uuid().nullable().optional(),
  version: z.number().int().optional(),
});
export type SaveNarcoticCommitmentRequest = z.infer<typeof saveNarcoticCommitmentRequestSchema>;

export const narcoticCommitmentSchema = z.object({
  signerType: narcoticSignerTypeSchema,
  signerName: z.string(),
  /** `null` = không giải mã được bằng khoá hiện tại. */
  signerIdNo: z.string().nullable(),
  signerAddress: z.string().nullable(),
  signerPhone: z.string().nullable(),
  signedDate: z.string(),
  signedCopyReceived: z.boolean(),
  /** Tệp bản đã ký; `null` = chưa đính kèm hoặc tệp đã bị xoá. */
  attachment: z.object({ id: z.string().uuid(), name: z.string() }).nullable(),
  version: z.number().int(),
});
/** `null` = đơn chưa có cam kết. */
export const narcoticCommitmentResponseSchema = narcoticCommitmentSchema.nullable();
export type NarcoticCommitmentResponse = z.infer<typeof narcoticCommitmentResponseSchema>;

/** Một đợt của đơn “N”: tính từ ngày bắt đầu, không lưu riêng. Đợt 2, 3 lĩnh trước ngày bắt đầu 1 đến 3 ngày. */
export const narcoticCourseSchema = z.object({
  no: z.number().int(),
  from: z.string(),
  to: z.string(),
  days: z.number().int(),
  pickupFrom: z.string(),
  pickupTo: z.string(),
  lines: z.array(z.object({ itemId: z.string(), quantity: z.number().int() })),
});

export const prescriptionSchema = z.object({
  id: z.string().uuid(),
  encounterId: z.string().uuid(),
  items: z.array(prescriptionItemSchema),
  /** "Lời dặn của bác sĩ" riêng cho đơn này (#241); `null` = chưa nhập → in lời dặn ở tab Điều trị. */
  doctorAdvice: z.string().nullable(),
  /** Tính lại server-side mỗi lần đọc — không lưu DB, chỉ cảnh báo, không chặn ký. */
  warnings: z.array(prescriptionWarningSchema),
  /** Kiểm soát liều (#334); `null` = công tắc tắt, đơn đã ký hoặc không có thuốc nào có quy tắc. */
  doseCheck: prescriptionDoseCheckSchema.nullable(),
  /** Kiểm tương tác thuốc (#338); `null` = công tắc tắt hoặc đơn đã ký. Cảnh báo tương tác nằm trong `warnings` (kind `interaction`). */
  interactionCheck: prescriptionInteractionCheckSchema.nullable(),
  /** Kiểm thuốc cho thai phụ và người cho con bú (#364); `null` = công tắc tắt, đơn đã ký, hoặc người bệnh không thuộc diện kiểm. */
  pregnancyCheck: prescriptionPregnancyCheckSchema.nullable(),
  /** Kiểm đơn theo Thông tư 26/2025; `null` = đơn đã ký. */
  compliance: prescriptionComplianceSchema.nullable(),
  /** Người đưa trẻ dưới 72 tháng đến khám, ghi trên đơn. */
  escortName: z.string().nullable(),
  escortRelation: z.string().nullable(),
  /** Bác sĩ xác nhận bệnh đang ổn định để kê trên 30 ngày. */
  stableConfirmed: z.boolean(),
  treatmentTermN: prescriptionTreatmentTermSchema.nullable(),
  treatmentTermH: prescriptionTreatmentTermSchema.nullable(),
  /** Các đợt của đơn “N”; rỗng = không có thuốc “N”, thuốc chưa có số ngày, hoặc đơn ký trước khi có chức năng này. */
  narcoticCourses: z.array(narcoticCourseSchema),
  /** Cam kết của đơn “N”, không kèm số giấy tờ (xem `GET …/narcotic-commitment`). */
  narcoticCommitment: narcoticCommitmentSchema.pick({ signerType: true, signerName: true, signedDate: true, signedCopyReceived: true }).nullable(),
  /** "Mã đơn thuốc thật" (docs/DECISIONS.md #169) — sinh lúc KÝ (`null` khi còn nháp). Đính chính
   * (`amend`) GIỮ NGUYÊN mã của bản gốc, không sinh mã mới. */
  prescriptionNo: z.string().nullable(),
  /** Phòng khám đang bật chế độ mã đơn "Chuẩn Bộ Y tế" (#242) — web dùng để hiện chữ cái loại đơn từng dòng, dải "sẽ ký thành N đơn" và nhãn nút ký. */
  standardMode: z.boolean(),
  /** Các đơn pháp lý đã cấp mã chuẩn khi ký (rỗng: còn nháp, hoặc ký trước ngày bật chế độ chuẩn — in như đơn cũ). Thứ tự C, N, H, Y. */
  documents: z.array(prescriptionDocumentSchema),
  signedAt: z.string().nullable(),
  signedBy: z.string().uuid().nullable(),
  /** Tên bác sĩ đã ký, dùng trên màn hình và giấy in (#375); `null` khi còn nháp. */
  signedByName: z.string().nullable(),
  printedAt: z.string().nullable(),
  supersedesId: z.string().uuid().nullable(),
  amendmentReason: z.string().nullable(),
  version: z.number().int(),
});
export type Prescription = z.infer<typeof prescriptionSchema>;

/** `null` = lượt khám chưa có đơn thuốc nào (chưa bấm "Kê đơn"). */
export const prescriptionResponseSchema = prescriptionSchema.nullable();
export type PrescriptionResponse = z.infer<typeof prescriptionResponseSchema>;

/** `POST /encounters/:id/prescription/sign` — `version` là version của đơn NHÁP hiện tại. */
export const signPrescriptionRequestSchema = z.object({ version: z.number().int() });
export type SignPrescriptionRequest = z.infer<typeof signPrescriptionRequestSchema>;

/**
 * `POST /encounters/:id/prescription/amend` — đính chính: tạo đơn MỚI (đã ký ngay, cùng hành động
 * xác nhận đính chính) thay thế đơn đã ký hiện tại (`supersedesId` trỏ về, bản cũ soft-delete).
 * `items` là danh sách dòng thuốc ĐẦY ĐỦ của bản đính chính (không diff so với bản cũ). `version`
 * là version của đơn ĐÃ KÝ hiện tại (optimistic lock, chống đính chính trùng khi 2 request gần
 * đồng thời).
 */
export const amendPrescriptionRequestSchema = savePrescriptionItemsRequestSchema
  .extend({
    amendmentReason: z.string().min(1, 'Phải nhập lý do đính chính.'),
    version: z.number().int(),
    ...prescriptionLegalFieldsShape,
  })
  .superRefine((data, ctx) => {
    // Đính chính là bản ĐÃ KÝ ngay nên mọi dòng phải có liều (khác lưu nháp).
    data.items.forEach((item, index) => {
      if (!isPrescriptionDoseComplete(item)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: item.doseMode === 'AS_NEEDED' ? 'Phải nhập liều mỗi lần và số lượng kê cho thuốc "Khi cần".' : 'Phải nhập liều dùng ít nhất 1 buổi trong ngày (Sáng/Trưa/Chiều/Tối).',
          path: ['items', index, item.doseMode === 'AS_NEEDED' ? 'singleDose' : 'doseMorning'],
        });
      }
    });
  });
export type AmendPrescriptionRequest = z.infer<typeof amendPrescriptionRequestSchema>;

/**
 * `GET /encounters/:id/prescription/previous` (docs/DECISIONS.md #196, mockup đã duyệt) — đơn ĐÃ
 * KÝ gần nhất của CÙNG bệnh nhân, ở lượt khám KHÁC lượt khám này. `null` nếu bệnh nhân chưa từng có
 * đơn thuốc nào trước đó. Web dùng để chèn cả cụm vào đơn đang kê ("Sao chép đơn lần trước") — CHƯA
 * lưu ngay, bác sĩ sửa tiếp rồi tự bấm "Lưu đơn nháp", đúng khuôn "Đơn thuốc mẫu".
 */
export const previousPrescriptionResponseSchema = z.object({ items: z.array(prescriptionItemSchema) }).nullable();
export type PreviousPrescriptionResponse = z.infer<typeof previousPrescriptionResponseSchema>;
