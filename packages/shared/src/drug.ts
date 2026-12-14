import { z } from 'zod';
import { allBranchesQuerySchema } from './branch';
import { doseModeSchema, doseAmountSchema, hasAnyDose } from './prescription';
import { MAX_DRUG_DOSE_RULES, doseStepSchema, doseStrengthSchema, drugDoseRuleInputSchema, drugDoseRuleItemSchema } from './drug-dose-rule';

/**
 * Danh mục Thuốc & Vật tư y tế (Sprint 4 S4-03, mở rộng Giai đoạn 1 của Kho Thuốc & Vật tư y tế —
 * docs/DECISIONS.md #146) — theo TENANT (phòng khám tự nhập), khác `reference_catalog`/
 * `allergen_catalog` toàn hệ thống. GĐ1 vẫn CHỈ ghi nhận danh mục — chưa có tồn kho/nhập-xuất
 * (GĐ2-3, chưa xây); `defaultSellPrice`/`minStockAlert`/`maxStockAlert` mới chỉ LƯU, chưa có logic
 * nào đọc lại (tồn kho thật + cảnh báo dưới định mức là GĐ2/GĐ4).
 *
 * `unit`/`activeIngredient`/`concentration` (cột cũ, S4-03) GIỮ NGUYÊN làm dữ liệu cũ — không xoá,
 * không bắt buộc với hồ sơ tạo trước GĐ1. Từ GĐ1, đơn vị/hoạt chất CÓ CẤU TRÚC lưu ở `units[]`/
 * `ingredients[]` (bulk-replace mỗi lần Lưu, đúng khuôn `exam_type_price`/`diagnosis`).
 */
export const drugItemTypeSchema = z.enum(['MEDICINE', 'SUPPLY', 'VACCINE']);
export type DrugItemType = z.infer<typeof drugItemTypeSchema>;

/** Phân loại kiểm soát đặc biệt (Thông tư 20/2017/TT-BYT, docs/DECISIONS.md #151) — CỐ ĐỊNH theo
 * pháp luật, chỉ có ý nghĩa khi `itemType==='MEDICINE'`. */
export const drugControlTypeSchema = z.enum(['NORMAL', 'TOXIC', 'NARCOTIC', 'PSYCHOTROPIC', 'PRECURSOR']);
export type DrugControlType = z.infer<typeof drugControlTypeSchema>;

/** "Tính chất sử dụng" của vật tư (docs/DECISIONS.md #297) — CHỈ là nhãn phân loại, không đổi cách tính giá. */
export const drugSupplyUsageNatureSchema = z.enum(['SINGLE_USE', 'REUSABLE']);
export type DrugSupplyUsageNature = z.infer<typeof drugSupplyUsageNatureSchema>;

/** 1 dòng "Hoạt chất & hàm lượng" — `activeIngredientCode` tham chiếu `reference_catalog` category
 * `ACTIVE_INGREDIENT` (không FK thật, cùng cách mọi cột khác tham chiếu bảng đa-category này).
 * `strengthValue` là số nguyên ×1000 (đúng tiền lệ `vital_sign` — cấm decimal cho số liệu y tế). */
export const drugIngredientInputSchema = z.object({
  activeIngredientCode: z.string().min(1),
  strengthValue: z.number().int().nonnegative(),
  strengthUnitCode: z.string().min(1),
});
export type DrugIngredientInput = z.infer<typeof drugIngredientInputSchema>;

/** 1 bậc trong chuỗi quy đổi đơn vị — `sortOrder` 0 = bậc ngay trên đơn vị nhỏ nhất,
 * `factorToUnitBelow` = hệ số quy đổi ra bậc NGAY DƯỚI (xem `computeUnitConversion`, @nexamed/core).
 * `sellPrice` — giá bán RIÊNG của bậc này, CHỈ bắt buộc khi `unitPricingEnabled=true` ở `drug`
 * (validate ở `checkUnitPricingRequired` dưới, không phải ở đây vì cần biết `unitPricingEnabled`
 * của object cha). */
export const drugUnitInputSchema = z.object({
  unitCode: z.string().min(1),
  sortOrder: z.number().int().nonnegative(),
  factorToUnitBelow: z.number().int().positive(),
  sellPrice: z.number().int().nonnegative().nullable().optional(),
});
export type DrugUnitInput = z.infer<typeof drugUnitInputSchema>;

/**
 * "Cách kê liều" (docs/DECISIONS.md #267, mockup đã chốt 28/10/2026): kiểu kê mặc định, đơn vị liều khác đơn vị nhỏ nhất (vd ml cho siro bán nguyên Hộp), và bảng "Liều mẫu" để bác sĩ bấm chọn.
 * Liều mẫu cùng bước ¼ với liều của dòng đơn (#241) và tính theo ĐƠN VỊ LIỀU của thuốc (không có đơn vị liều thì theo đơn vị nhỏ nhất).
 */
export const MAX_DRUG_DOSE_PRESETS = 8;

/** Dung tích theo đơn vị liều ("mỗi Hộp chứa 60 ml"): dương, bội của ¼. */
export const dosePerBaseUnitSchema = z
  .number()
  .min(0.25)
  .max(100000)
  .refine((v) => Math.abs(v * 4 - Math.round(v * 4)) < 1e-9, { message: 'Dung tích phải là bội của ¼ (ví dụ 2,5 hoặc 60).' });

export const drugDosePresetInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Nhập tên nhóm (ví dụ Người lớn).').max(60),
    doseMorning: doseAmountSchema,
    doseNoon: doseAmountSchema,
    doseAfternoon: doseAmountSchema,
    doseEvening: doseAmountSchema,
  })
  .refine((p) => hasAnyDose(p), { message: 'Liều mẫu phải có ít nhất một buổi lớn hơn 0.', path: ['doseMorning'] });
export type DrugDosePresetInput = z.infer<typeof drugDosePresetInputSchema>;

/** Đơn vị liều và dung tích CÙNG có hoặc CÙNG không; tên liều mẫu không trùng nhau. Chỉ kiểm khi payload có mặt các trường (update một phần: `undefined` = không đổi). */
function checkDoseConfig(
  data: { doseUnitCode?: string | null; dosePerBaseUnit?: number | null; dosePresets?: { name: string }[]; doseStrengthMg?: number | null; doseStrengthPer?: number | null },
  ctx: z.RefinementCtx,
): void {
  if (data.doseUnitCode !== undefined || data.dosePerBaseUnit !== undefined) {
    const hasUnit = data.doseUnitCode !== undefined && data.doseUnitCode !== null;
    const hasPer = data.dosePerBaseUnit !== undefined && data.dosePerBaseUnit !== null;
    if (hasUnit && !hasPer) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Nhập "Mỗi đơn vị bán chứa bao nhiêu" khi đã chọn đơn vị liều.', path: ['dosePerBaseUnit'] });
    if (hasPer && !hasUnit) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Chọn đơn vị liều khi đã nhập dung tích.', path: ['doseUnitCode'] });
  }
  // Hàm lượng: hai ô CÙNG có hoặc CÙNG không; có quy tắc theo mg thì bắt buộc khai hàm lượng để đổi mg ↔ đơn vị liều.
  if (data.doseStrengthMg !== undefined || data.doseStrengthPer !== undefined) {
    const hasMg = data.doseStrengthMg !== undefined && data.doseStrengthMg !== null;
    const hasPer = data.doseStrengthPer !== undefined && data.doseStrengthPer !== null;
    if (hasMg && !hasPer) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Nhập “Trong mỗi” (số đơn vị liều chứa hàm lượng này).', path: ['doseStrengthPer'] });
    if (hasPer && !hasMg) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Nhập hàm lượng (mg).', path: ['doseStrengthMg'] });
  }
  const seen = new Set<string>();
  (data.dosePresets ?? []).forEach((p, i) => {
    const key = p.name.trim().toLocaleLowerCase('vi-VN');
    if (seen.has(key)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Tên nhóm liều mẫu bị trùng.', path: ['dosePresets', i, 'name'] });
    seen.add(key);
  });
}

/** Bắt buộc nhập đủ giá bán (đơn vị nhỏ nhất + MỌI bậc quy đổi) khi bật "Giá theo từng đơn vị cụ
 * thể" (mở rộng GĐ1, chủ dự án yêu cầu trực tiếp) — mặc định TẮT thì không bắt buộc gì thêm, giá
 * mỗi bậc suy ra theo tỷ lệ quy đổi từ `defaultSellPrice`. */
function checkUnitPricingRequired(
  data: { unitPricingEnabled?: boolean; defaultSellPrice?: number | null; units?: DrugUnitInput[] },
  ctx: z.RefinementCtx,
): void {
  if (!data.unitPricingEnabled) return;
  if (data.defaultSellPrice === undefined || data.defaultSellPrice === null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Bắt buộc nhập giá bán cho đơn vị nhỏ nhất khi bật "Giá theo từng đơn vị cụ thể".',
      path: ['defaultSellPrice'],
    });
  }
  (data.units ?? []).forEach((u, i) => {
    if (u.sellPrice === undefined || u.sellPrice === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Bắt buộc nhập giá bán cho đơn vị này khi bật "Giá theo từng đơn vị cụ thể".',
        path: ['units', i, 'sellPrice'],
      });
    }
  });
}

/** Giá bán bắt buộc TRỪ khi mặt hàng "Chỉ dùng nội bộ, không bán" (#297, cả Thuốc lẫn Vật tư); mặt hàng nội bộ không dùng bảng giá theo đơn vị. Create: bắt buộc khi không phải nội bộ. */
function checkSellPriceRequired(data: { internalUseOnly?: boolean; defaultSellPrice?: number | null }, ctx: z.RefinementCtx): void {
  if (data.internalUseOnly) return;
  if (data.defaultSellPrice === undefined || data.defaultSellPrice === null) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Bắt buộc nhập giá bán (hoặc bật "Chỉ dùng nội bộ, không bán").', path: ['defaultSellPrice'] });
  }
}

/** Mặt hàng "Chỉ dùng nội bộ" không bán nên không có giá riêng từng đơn vị (#297). */
function checkInternalUseOnlyPricing(data: { internalUseOnly?: boolean; unitPricingEnabled?: boolean }, ctx: z.RefinementCtx): void {
  if (data.internalUseOnly && data.unitPricingEnabled) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Mặt hàng chỉ dùng nội bộ không có giá bán riêng từng đơn vị.', path: ['unitPricingEnabled'] });
  }
}

/** Vật tư y tế TẠO MỚI bắt buộc Số đăng ký + Phân nhóm VTYT (#297, chủ dự án chốt); Mã VTYT BYT tuỳ chọn. Vật tư cũ thiếu các trường này vẫn mở/sửa bình thường nên KHÔNG kiểm ở update. */
function checkSupplyRequiredFields(data: { itemType?: DrugItemType; drugGroupCode?: string | null; registrationNumber?: string | null }, ctx: z.RefinementCtx): void {
  if (data.itemType !== 'SUPPLY') return;
  if (!data.drugGroupCode) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Chọn phân nhóm của vật tư.', path: ['drugGroupCode'] });
  }
  if (!data.registrationNumber) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Nhập số đăng ký lưu hành hoặc số giấy phép nhập khẩu.', path: ['registrationNumber'] });
  }
}

/** Vắc-xin TẠO MỚI bắt buộc quản lý theo lô (chọn lô + hạn dùng lúc tiêm, truy vết lô) và có Số đăng ký lưu hành (#341). Mặt hàng cũ không bị chặn khi sửa trường khác. */
function checkVaccineRequiredFields(data: { itemType?: DrugItemType; isBatchManaged?: boolean; registrationNumber?: string | null; countryOfOrigin?: string | null }, ctx: z.RefinementCtx): void {
  if (data.itemType !== 'VACCINE') return;
  if (data.isBatchManaged === false) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Vắc-xin phải quản lý theo lô để chọn đúng lô và hạn dùng lúc tiêm.', path: ['isBatchManaged'] });
  }
  if (!data.registrationNumber) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Nhập số đăng ký lưu hành hoặc số giấy phép nhập khẩu.', path: ['registrationNumber'] });
  }
  if (!data.countryOfOrigin) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Chọn nước sản xuất.', path: ['countryOfOrigin'] });
  }
}

/** Trần của tổng hệ số quy đổi ra đơn vị nhỏ nhất (1 bậc cao nhất = tối đa chừng này đơn vị nhỏ nhất). Đủ cho mọi quy cách thực tế (thùng/hộp/vỉ) và giữ số lượng quy đổi trong giới hạn số nguyên an toàn + cột tồn kho. */
export const MAX_UNIT_CONVERSION_FACTOR = 1_000_000;

/** Chuỗi quy đổi đơn vị phải hợp lệ (docs/DECISIONS.md #275): không trùng mã đơn vị, không trùng thứ tự bậc, không lặp lại đơn vị nhỏ nhất, tổng hệ số không vượt trần. Chỉ kiểm khi payload có mặt `units` (undefined = không đổi); `baseUnitCode` chỉ so khi có mặt (update một phần — service so tiếp với giá trị đang lưu). */
function checkUnitChain(data: { baseUnitCode?: string | null; units?: DrugUnitInput[] }, ctx: z.RefinementCtx): void {
  const units = data.units;
  if (!units || units.length === 0) return;
  const seenCodes = new Set<string>();
  const seenOrders = new Set<number>();
  units.forEach((u, i) => {
    const code = u.unitCode.trim().toLocaleLowerCase('vi-VN');
    if (data.baseUnitCode && u.unitCode === data.baseUnitCode) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Đơn vị này trùng với đơn vị nhỏ nhất — chọn đơn vị khác.', path: ['units', i, 'unitCode'] });
    } else if (seenCodes.has(code)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Đơn vị bị trùng trong bảng quy đổi.', path: ['units', i, 'unitCode'] });
    }
    seenCodes.add(code);
    if (seenOrders.has(u.sortOrder)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Thứ tự bậc bị trùng trong bảng quy đổi.', path: ['units', i, 'sortOrder'] });
    }
    seenOrders.add(u.sortOrder);
  });
  const total = units.reduce((acc, u) => acc * u.factorToUnitBelow, 1);
  if (total > MAX_UNIT_CONVERSION_FACTOR) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Tổng quy đổi ra đơn vị nhỏ nhất không được vượt ${MAX_UNIT_CONVERSION_FACTOR.toLocaleString('vi-VN')}.`,
      path: ['units'],
    });
  }
}

/** Rà soát đối chiếu tài liệu quy chuẩn quản lý kho thuốc/VTYT (docs/DECISIONS.md #151) — các
 * trường tài liệu đánh dấu "Bắt buộc" cho thuốc (Nhóm thuốc/Đường dùng/Hoạt chất) CHỈ bắt buộc khi
 * `itemType==='MEDICINE'` (Vật tư y tế không có các khái niệm này). Chỉ kiểm khi trường tương ứng
 * THỰC SỰ có mặt trong payload (undefined = không đổi) — cùng cách nới lỏng `checkUnitPricingRequired`
 * đang làm cho update một phần. */
function checkMedicineRequiredFields(
  data: {
    itemType?: DrugItemType;
    drugGroupCode?: string | null;
    routeCode?: string | null;
    ingredients?: DrugIngredientInput[];
    registrationNumber?: string | null;
    dosageForm?: string | null;
    countryOfOrigin?: string | null;
  },
  ctx: z.RefinementCtx,
): void {
  if (data.itemType !== 'MEDICINE') return;
  if (!data.drugGroupCode) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Bắt buộc chọn Nhóm thuốc.', path: ['drugGroupCode'] });
  }
  if (!data.routeCode) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Bắt buộc chọn Đường dùng.', path: ['routeCode'] });
  }
  if (data.ingredients !== undefined && data.ingredients.length === 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Thuốc phải có ít nhất một Hoạt chất & hàm lượng.', path: ['ingredients'] });
  }
  if (!data.registrationNumber) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Bắt buộc nhập Số đăng ký lưu hành.', path: ['registrationNumber'] });
  }
  if (!data.dosageForm) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Bắt buộc nhập Dạng bào chế.', path: ['dosageForm'] });
  }
  if (!data.countryOfOrigin) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Bắt buộc nhập Nước sản xuất.', path: ['countryOfOrigin'] });
  }
}

export const createDrugRequestSchema = z
  .object({
    /** Bỏ trống thì máy chủ tự sinh mã ("Thêm mặt hàng mới" nhanh, #298 bổ sung 2); Danh mục và Nhập Excel vẫn truyền mã. */
    code: z.string().min(1).optional(),
    name: z.string().min(1),
    itemType: drugItemTypeSchema,
    isBatchManaged: z.boolean().default(true),
    // Bắt buộc ở tầng Zod cho mặt hàng TẠO MỚI (dù cột DB nullable — dữ liệu trước GĐ1 không có) —
    // cùng cách "bắt buộc ở ứng dụng, nullable ở DB" đã áp dụng cho reception_type_code/exam_form_code.
    baseUnitCode: z.string().min(1),
    // Bắt buộc (rà soát #151) cho cả Thuốc lẫn Vật tư TRỪ khi bật "Chỉ dùng nội bộ, không bán" (#297) — xem hàm kiểm `checkSellPriceRequired`.
    defaultSellPrice: z.number().int().nonnegative().optional(),
    // "Chỉ dùng nội bộ, không bán" (#297) — dùng chung Thuốc và Vật tư.
    internalUseOnly: z.boolean().default(false),
    // "Tính chất sử dụng" (#297) — chỉ có ý nghĩa với vật tư, chỉ là nhãn.
    supplyUsageNature: drugSupplyUsageNatureSchema.nullable().optional(),
    // Mặc định TẮT — xem `checkUnitPricingRequired`.
    unitPricingEnabled: z.boolean().default(false),
    // Bắt buộc khi itemType==='MEDICINE' — xem `checkMedicineRequiredFields`.
    drugGroupCode: z.string().min(1).optional(),
    routeCode: z.string().min(1).optional(),
    nationalCode: z.string().min(1).optional(),
    // Cột cũ (S4-03, text tự do) — vẫn nhận cho tương thích ngược, KHÔNG còn hiện trên form nhập
    // liệu mới (mở rộng #151 chuyển sang danh mục qua `manufacturerCode`).
    manufacturer: z.string().min(1).optional(),
    // Bắt buộc cho CẢ Thuốc lẫn Vật tư y tế (đúng phạm vi cũ của `manufacturer`) — mã tham chiếu
    // reference_catalog category MANUFACTURER, có "thêm nhanh" ngay tại ô chọn.
    manufacturerCode: z.string().min(1),
    minStockAlert: z.number().int().nonnegative().optional(),
    maxStockAlert: z.number().int().nonnegative().optional(),
    // Phân loại kiểm soát đặc biệt + Rx/OTC (docs/DECISIONS.md #151) — có default an toàn, không ép
    // người dùng chọn. CHỈ có ý nghĩa khi itemType==='MEDICINE' (service ép NORMAL/true cho SUPPLY).
    controlType: drugControlTypeSchema.default('NORMAL'),
    isPrescriptionOnly: z.boolean().default(true),
    // "Cho phép chia nhỏ" (#241) — tắt cho viên nang/bao tan trong ruột/giải phóng kéo dài. Chỉ có ý nghĩa với thuốc (MEDICINE).
    isSplittable: z.boolean().default(true),
    // "Thuốc y học cổ truyền (Đông y)" (#242) — đơn có thuốc này được cấp mã loại Y. Chỉ có ý nghĩa với thuốc (MEDICINE).
    isTraditional: z.boolean().default(false),
    // "Cách kê liều" (#267) — chỉ có ý nghĩa với thuốc (MEDICINE); service ép giá trị trung tính cho vật tư.
    doseMode: doseModeSchema.default('SCHEDULED'),
    doseUnitCode: z.string().min(1).nullable().optional(),
    dosePerBaseUnit: dosePerBaseUnitSchema.nullable().optional(),
    dosePresets: z.array(drugDosePresetInputSchema).max(MAX_DRUG_DOSE_PRESETS).default([]),
    // Kiểm soát liều (#334): hàm lượng "doseStrengthMg mg trong mỗi doseStrengthPer đơn vị liều" + các dòng quy tắc (bulk-replace).
    doseStrengthMg: doseStrengthSchema.nullable().optional(),
    doseStrengthPer: doseStrengthSchema.nullable().optional(),
    doseRules: z.array(drugDoseRuleInputSchema).max(MAX_DRUG_DOSE_RULES).default([]),
    doseStep: doseStepSchema.default(0.25),
    // Mở rộng #151 (rà soát chi tiết theo tài liệu quy chuẩn) — CHỈ có ý nghĩa với MEDICINE, bắt
    // buộc qua `checkMedicineRequiredFields` (3 dòng dưới), còn lại tùy chọn. `dosageForm`/
    // `countryOfOrigin`/`storageConditions` là MÃ tham chiếu reference_catalog (Combobox
    // `allowCreate`), không phải text tự do.
    registrationNumber: z.string().min(1).optional(),
    dosageForm: z.string().min(1).optional(),
    countryOfOrigin: z.string().min(1).optional(),
    defaultDosage: z.string().min(1).optional(),
    usageInstruction: z.string().min(1).optional(),
    contraindications: z.string().min(1).optional(),
    storageConditions: z.string().min(1).optional(),
    storageLocation: z.string().min(1).optional(),
    barcode: z.string().min(1).optional(),
    // "Quy cách đóng gói" (đảo ngược hoãn #151, chốt 17/09/2026) — web tự ghép gợi ý từ Bảng quy
    // đổi lúc field còn trống, sau đó là text tự do hoàn toàn (đóng gói phức tạp không diễn tả hết
    // bằng bảng quy đổi thuần số, vd "Hộp 1 lọ bột pha tiêm + 1 ống nước cất 5ml").
    packagingSpec: z.string().min(1).optional(),
    // "Gõ tắt tìm thuốc" (Kho Thuốc GĐ5) — mã ngắn bác sĩ tự đặt để tìm nhanh lúc kê đơn (vd "ptm"
    // → Paracetamol 500mg). Tuỳ chọn, duy nhất theo tenant (C-style: chữ/số không dấu, service tự
    // viết thường trước khi so khớp — xem `drug.repository.ts`).
    shortcutCode: z.string().min(1).max(20).optional(),
    // Vật tư y tế KHÔNG có hoạt chất/hàm lượng (yêu cầu chủ dự án) — validate ở service, không ở đây
    // (Zod không biết được itemType đã xác nhận đúng trước khi tới schema này).
    ingredients: z.array(drugIngredientInputSchema).default([]),
    units: z.array(drugUnitInputSchema).default([]),
    // Cột cũ (S4-03) — vẫn nhận được cho tương thích ngược, KHÔNG còn hiện trên form nhập liệu mới.
    activeIngredient: z.string().min(1).optional(),
    unit: z.string().min(1).optional(),
    concentration: z.string().min(1).optional(),
  })
  .superRefine(checkSellPriceRequired)
  .superRefine(checkInternalUseOnlyPricing)
  .superRefine(checkUnitPricingRequired)
  .superRefine(checkUnitChain)
  .superRefine(checkMedicineRequiredFields)
  .superRefine(checkSupplyRequiredFields)
  .superRefine(checkVaccineRequiredFields)
  .superRefine(checkDoseConfig);
export type CreateDrugRequest = z.infer<typeof createDrugRequestSchema>;

export const updateDrugRequestSchema = z
  .object({
    code: z.string().min(1).optional(),
    name: z.string().min(1).optional(),
    itemType: drugItemTypeSchema.optional(),
    isBatchManaged: z.boolean().optional(),
    baseUnitCode: z.string().min(1).nullable().optional(),
    defaultSellPrice: z.number().int().nonnegative().nullable().optional(),
    unitPricingEnabled: z.boolean().optional(),
    internalUseOnly: z.boolean().optional(),
    supplyUsageNature: drugSupplyUsageNatureSchema.nullable().optional(),
    drugGroupCode: z.string().min(1).nullable().optional(),
    routeCode: z.string().min(1).nullable().optional(),
    nationalCode: z.string().min(1).nullable().optional(),
    manufacturer: z.string().min(1).nullable().optional(),
    manufacturerCode: z.string().min(1).nullable().optional(),
    minStockAlert: z.number().int().nonnegative().nullable().optional(),
    maxStockAlert: z.number().int().nonnegative().nullable().optional(),
    controlType: drugControlTypeSchema.optional(),
    isPrescriptionOnly: z.boolean().optional(),
    isSplittable: z.boolean().optional(),
    isTraditional: z.boolean().optional(),
    doseMode: doseModeSchema.optional(),
    doseUnitCode: z.string().min(1).nullable().optional(),
    dosePerBaseUnit: dosePerBaseUnitSchema.nullable().optional(),
    dosePresets: z.array(drugDosePresetInputSchema).max(MAX_DRUG_DOSE_PRESETS).optional(),
    doseStrengthMg: doseStrengthSchema.nullable().optional(),
    doseStrengthPer: doseStrengthSchema.nullable().optional(),
    doseRules: z.array(drugDoseRuleInputSchema).max(MAX_DRUG_DOSE_RULES).optional(),
    doseStep: doseStepSchema.optional(),
    registrationNumber: z.string().min(1).nullable().optional(),
    dosageForm: z.string().min(1).nullable().optional(),
    countryOfOrigin: z.string().min(1).nullable().optional(),
    defaultDosage: z.string().min(1).nullable().optional(),
    usageInstruction: z.string().min(1).nullable().optional(),
    contraindications: z.string().min(1).nullable().optional(),
    storageConditions: z.string().min(1).nullable().optional(),
    storageLocation: z.string().min(1).nullable().optional(),
    barcode: z.string().min(1).nullable().optional(),
    packagingSpec: z.string().min(1).nullable().optional(),
    shortcutCode: z.string().min(1).max(20).nullable().optional(),
    ingredients: z.array(drugIngredientInputSchema).optional(),
    units: z.array(drugUnitInputSchema).optional(),
    activeIngredient: z.string().min(1).nullable().optional(),
    unit: z.string().min(1).nullable().optional(),
    concentration: z.string().min(1).nullable().optional(),
    isActive: z.boolean().optional(),
    version: z.number().int().positive(),
  })
  .superRefine(checkInternalUseOnlyPricing)
  .superRefine(checkUnitPricingRequired)
  .superRefine(checkUnitChain)
  .superRefine(checkMedicineRequiredFields)
  .superRefine(checkDoseConfig);
export type UpdateDrugRequest = z.infer<typeof updateDrugRequestSchema>;

export const drugIngredientItemSchema = drugIngredientInputSchema.and(z.object({ id: z.string().uuid() }));
export type DrugIngredientItem = z.infer<typeof drugIngredientItemSchema>;

export const drugUnitItemSchema = drugUnitInputSchema.and(z.object({ id: z.string().uuid() }));
export type DrugUnitItem = z.infer<typeof drugUnitItemSchema>;

export const drugDosePresetItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  sortOrder: z.number().int(),
  doseMorning: z.number(),
  doseNoon: z.number(),
  doseAfternoon: z.number(),
  doseEvening: z.number(),
});
export type DrugDosePresetItem = z.infer<typeof drugDosePresetItemSchema>;

export const drugSummarySchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  itemType: drugItemTypeSchema,
  isBatchManaged: z.boolean(),
  baseUnitCode: z.string().nullable(),
  defaultSellPrice: z.number().int().nullable(),
  unitPricingEnabled: z.boolean(),
  /** "Chỉ dùng nội bộ, không bán" (#297) và "Tính chất sử dụng" của vật tư (#297). */
  internalUseOnly: z.boolean(),
  supplyUsageNature: drugSupplyUsageNatureSchema.nullable(),
  drugGroupCode: z.string().nullable(),
  routeCode: z.string().nullable(),
  nationalCode: z.string().nullable(),
  manufacturer: z.string().nullable(),
  manufacturerCode: z.string().nullable(),
  minStockAlert: z.number().int().nullable(),
  maxStockAlert: z.number().int().nullable(),
  controlType: drugControlTypeSchema,
  isPrescriptionOnly: z.boolean(),
  isSplittable: z.boolean(),
  isTraditional: z.boolean(),
  /** "Cách kê liều" (#267): kiểu kê mặc định, đơn vị liều (null = dùng đơn vị nhỏ nhất), dung tích mỗi đơn vị nhỏ nhất theo đơn vị liều, và các liều mẫu theo `sortOrder`. */
  doseMode: doseModeSchema,
  doseUnitCode: z.string().nullable(),
  dosePerBaseUnit: z.number().nullable(),
  dosePresets: z.array(drugDosePresetItemSchema),
  /** Kiểm soát liều (#334): hàm lượng (mg trong mỗi `doseStrengthPer` đơn vị liều; null = chưa khai) + các dòng quy tắc theo `sortOrder`. */
  doseStrengthMg: z.number().nullable(),
  doseStrengthPer: z.number().nullable(),
  doseRules: z.array(drugDoseRuleItemSchema),
  /** Bước liều (#334): 0,25 / 0,5 / 0,1. */
  doseStep: doseStepSchema,
  registrationNumber: z.string().nullable(),
  dosageForm: z.string().nullable(),
  countryOfOrigin: z.string().nullable(),
  defaultDosage: z.string().nullable(),
  usageInstruction: z.string().nullable(),
  contraindications: z.string().nullable(),
  storageConditions: z.string().nullable(),
  storageLocation: z.string().nullable(),
  barcode: z.string().nullable(),
  packagingSpec: z.string().nullable(),
  shortcutCode: z.string().nullable(),
  // Kho Thuốc GĐ2 — cache "giá nhập gần nhất" theo đơn vị CƠ SỞ, chỉ cập nhật khi Duyệt phiếu nhập
  // receiptType=PURCHASE (packages/shared/src/inventory.ts).
  lastPurchaseUnitCost: z.number().int().nullable(),
  lastPurchaseAt: z.string().nullable(),
  ingredients: z.array(drugIngredientItemSchema),
  units: z.array(drugUnitItemSchema),
  activeIngredient: z.string().nullable(),
  unit: z.string().nullable(),
  concentration: z.string().nullable(),
  isActive: z.boolean(),
  version: z.number().int(),
});
export type DrugSummary = z.infer<typeof drugSummarySchema>;

/** `q` — tìm theo tên/hoạt chất/mã, không dấu (tái dùng `stripVietnameseDiacritics` ở service, cùng khuôn `patient`/`icd10`). */
export const listDrugsQuerySchema = z.object({
  q: z.string().min(1).max(100).optional(),
  itemType: drugItemTypeSchema.optional(),
  includeInactive: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .default(false)
    .transform((v) => (typeof v === 'string' ? v === 'true' : v)),
  /**
   * Kho Thuốc GĐ3 (#163) — lọc CHỈ hàng OTC (`isPrescriptionOnly=false`) cho khu vực "+ Thêm hàng
   * không theo đơn" ở `DispensePrescriptionDialog.tsx`. `undefined` = không lọc theo cột này (mọi
   * nơi dùng khác giữ nguyên hành vi cũ).
   */
  prescriptionOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => (typeof v === 'string' ? v === 'true' : v)),
  /**
   * Chỉ trả hàng CÓ THỂ BÁN/KÊ ĐƠN (loại hàng "Chỉ dùng nội bộ", #297) — màn kê đơn, đơn mẫu và phát thuốc đặt `true`. Không đặt = trả cả hàng nội bộ
   * (danh mục, nhập kho, xuất dùng nội bộ, kiểm kê, định mức tiêu hao cần thấy chúng).
   */
  sellableOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((v) => (typeof v === 'string' ? v === 'true' : v)),
  /**
   * Phân trang cursor (#325) — CHỈ Danh mục Thuốc & Vật tư truyền `limit` (kho nghìn mặt hàng, tải cả danh sách mất ~0,7 giây và 2 MB). Không truyền `limit` = trả TẤT CẢ như cũ
   * (màn kê đơn, nhập/xuất kho, kiểm kê... cần cả danh sách để chọn/tìm tại chỗ). Sắp theo tên rồi id, `cursor` là id của dòng cuối trang trước.
   */
  limit: z.coerce.number().int().min(1).max(200).optional(),
  cursor: z.string().uuid().optional(),
});
export type ListDrugsQuery = z.infer<typeof listDrugsQuerySchema>;

/** `nextCursor`/`totalCount` chỉ có khi truy vấn có `limit`; `totalCount` (tổng số dòng khớp bộ lọc) chỉ ở trang đầu (không có `cursor`). */
export const listDrugsResponseSchema = z.object({
  items: z.array(drugSummarySchema),
  nextCursor: z.string().nullable().optional(),
  totalCount: z.number().int().nonnegative().optional(),
});
export type ListDrugsResponse = z.infer<typeof listDrugsResponseSchema>;

// ============ Nhà cung cấp (docs/DECISIONS.md #146, GĐ1) ============
// `code` KHÔNG nhận từ client — server tự sinh (formatShortSequentialCode, tiền tố "NCC").
export const createSupplierRequestSchema = z.object({
  name: z.string().min(1),
  taxCode: z.string().min(1).optional(),
  phone: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
  contactName: z.string().min(1).optional(),
  /** Đánh dấu là ĐỐI TÁC XÉT NGHIỆM (#291) — mặc định không. */
  isLabPartner: z.boolean().optional(),
});
export type CreateSupplierRequest = z.infer<typeof createSupplierRequestSchema>;

export const updateSupplierRequestSchema = z.object({
  name: z.string().min(1).optional(),
  taxCode: z.string().min(1).nullable().optional(),
  phone: z.string().min(1).nullable().optional(),
  address: z.string().min(1).nullable().optional(),
  contactName: z.string().min(1).nullable().optional(),
  isActive: z.boolean().optional(),
  isLabPartner: z.boolean().optional(),
  version: z.number().int().positive(),
});
export type UpdateSupplierRequest = z.infer<typeof updateSupplierRequestSchema>;

export const supplierSummarySchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  taxCode: z.string().nullable(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  contactName: z.string().nullable(),
  isActive: z.boolean(),
  isLabPartner: z.boolean(),
  version: z.number().int(),
});
export type SupplierSummary = z.infer<typeof supplierSummarySchema>;

export const listSuppliersResponseSchema = z.object({ items: z.array(supplierSummarySchema) });
export type ListSuppliersResponse = z.infer<typeof listSuppliersResponseSchema>;

// ============ Kho (docs/DECISIONS.md #146, GĐ1) ============
// `code` KHÔNG nhận từ client — server tự sinh (formatShortSequentialCode, tiền tố "KH").
export const createWarehouseRequestSchema = z.object({
  name: z.string().min(1),
  // Đợt 2 chi nhánh (#233): chi nhánh sở hữu kho — bỏ trống = chi nhánh đang làm việc; phải là chi nhánh tài khoản được gán.
  branchId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
  isDefault: z.boolean().optional(),
});
export type CreateWarehouseRequest = z.infer<typeof createWarehouseRequestSchema>;

export const updateWarehouseRequestSchema = z.object({
  name: z.string().min(1).optional(),
  // Đổi chi nhánh CHỈ được khi kho chưa phát sinh phiếu/tồn nào (xem WarehouseService).
  branchId: z.string().uuid().optional(),
  departmentId: z.string().uuid().nullable().optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  version: z.number().int().positive(),
});
export type UpdateWarehouseRequest = z.infer<typeof updateWarehouseRequestSchema>;

export const warehouseSummarySchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  branchId: z.string().uuid(),
  branchName: z.string(),
  departmentId: z.string().uuid().nullable(),
  departmentName: z.string().nullable(),
  isDefault: z.boolean(),
  isActive: z.boolean(),
  version: z.number().int(),
});
export type WarehouseSummary = z.infer<typeof warehouseSummarySchema>;

export const listWarehousesQuerySchema = z.object({ allBranches: allBranchesQuerySchema });
export type ListWarehousesQuery = z.infer<typeof listWarehousesQuerySchema>;

export const listWarehousesResponseSchema = z.object({ items: z.array(warehouseSummarySchema) });
export type ListWarehousesResponse = z.infer<typeof listWarehousesResponseSchema>;

// Đợt 2 chi nhánh (#233): ô chọn KHO NHẬN ở form điều chuyển — mọi kho đang hoạt động của công ty (kể cả chi nhánh khác tài khoản không được gán), chỉ tối thiểu để chọn.
export const warehouseTransferDestinationSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  branchId: z.string().uuid(),
  branchName: z.string(),
});
export type WarehouseTransferDestination = z.infer<typeof warehouseTransferDestinationSchema>;

export const listWarehouseTransferDestinationsResponseSchema = z.object({ items: z.array(warehouseTransferDestinationSchema) });
export type ListWarehouseTransferDestinationsResponse = z.infer<typeof listWarehouseTransferDestinationsResponseSchema>;
