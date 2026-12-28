import { z } from 'zod';

/**
 * Tiền sử sản phụ khoa (gói Sản phụ khoa S1, docs/DECISIONS.md #360): kinh nguyệt, từng lần mang thai, phụ khoa. Theo BỆNH NHÂN nên chung cả công ty; ghi chỉ ở
 * chi nhánh có loại Sản phụ khoa. Phần HẠN CHẾ (phá thai, dòng được đánh dấu, bệnh lây qua đường tình dục và HIV) máy chủ không gửi cho người không được xem.
 */
export const MENSTRUAL_FLOWS = ['LIGHT', 'NORMAL', 'HEAVY'] as const;
export const MENSTRUAL_FLOW_LABELS: Record<(typeof MENSTRUAL_FLOWS)[number], string> = { LIGHT: 'Ít', NORMAL: 'Vừa', HEAVY: 'Nhiều' };

export const DYSMENORRHEA_LEVELS = ['NONE', 'MILD', 'MODERATE', 'SEVERE'] as const;
export const DYSMENORRHEA_LABELS: Record<(typeof DYSMENORRHEA_LEVELS)[number], string> = { NONE: 'Không', MILD: 'Nhẹ', MODERATE: 'Vừa', SEVERE: 'Nặng' };

export const CONTRACEPTION_METHODS = ['NONE', 'CONDOM', 'PILL', 'IUD', 'IMPLANT', 'INJECTION', 'STERILIZATION', 'NATURAL', 'OTHER'] as const;
export const CONTRACEPTION_LABELS: Record<(typeof CONTRACEPTION_METHODS)[number], string> = {
  NONE: 'Không dùng',
  CONDOM: 'Bao cao su',
  PILL: 'Thuốc uống',
  IUD: 'Dụng cụ tử cung',
  IMPLANT: 'Que cấy',
  INJECTION: 'Thuốc tiêm',
  STERILIZATION: 'Triệt sản',
  NATURAL: 'Biện pháp tự nhiên',
  OTHER: 'Khác',
};

export const PREGNANCY_OUTCOMES = ['TERM', 'PRETERM', 'MISCARRIAGE', 'ABORTION', 'ECTOPIC'] as const;
export type PregnancyOutcome = (typeof PREGNANCY_OUTCOMES)[number];
export const PREGNANCY_OUTCOME_LABELS: Record<PregnancyOutcome, string> = {
  TERM: 'Sinh đủ tháng',
  PRETERM: 'Sinh non',
  MISCARRIAGE: 'Sẩy thai',
  ABORTION: 'Phá thai',
  ECTOPIC: 'Thai ngoài tử cung',
};

export const ABORTION_METHODS = ['MEDICAL', 'SURGICAL'] as const;
export const ABORTION_METHOD_LABELS: Record<(typeof ABORTION_METHODS)[number], string> = { MEDICAL: 'Bằng thuốc', SURGICAL: 'Bằng thủ thuật' };

/** Khoảng hợp lệ — khớp CHECK ở migration `20261231100000_obgyn_history_exam`. */
export const OBGYN_HISTORY_LIMITS = {
  menarcheAge: { min: 8, max: 20 },
  cycleDays: { min: 10, max: 180 },
  periodDays: { min: 1, max: 30 },
  menopauseAge: { min: 30, max: 65 },
  para: { min: 0, max: 30 },
  gestationalWeeks: { min: 1, max: 45 },
  infantCount: { min: 1, max: 6 },
  infantWeightGram: { min: 200, max: 8000 },
  pregnancies: 30,
  text: 500,
} as const;

const L = OBGYN_HISTORY_LIMITS;
const int = (range: { min: number; max: number }) => z.number().int().min(range.min).max(range.max).nullable();
const text = z.string().trim().max(L.text).nullable();
const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const pregnancyFields = {
  year: z.number().int().min(1930).max(2200),
  outcome: z.enum(PREGNANCY_OUTCOMES),
  gestationalWeeks: int(L.gestationalWeeks),
  /** Mã danh mục "Cách sinh" (chỉ với lần sinh con). */
  deliveryMethod: z.string().trim().min(1).max(60).nullable(),
  /** Chỉ với phá thai. */
  abortionMethod: z.enum(ABORTION_METHODS).nullable(),
  infantCount: int(L.infantCount),
  infantWeightGram: int(L.infantWeightGram),
  /** Số con của lần sinh này hiện còn sống. */
  livingCount: z.number().int().min(0).max(L.infantCount.max).nullable(),
  note: text,
  restricted: z.boolean(),
};

export const paraSchema = z.object({ term: z.number().int(), preterm: z.number().int(), abortion: z.number().int(), living: z.number().int() });
export type Para = z.infer<typeof paraSchema>;
const paraInput = z.object({
  term: z.number().int().min(L.para.min).max(L.para.max),
  preterm: z.number().int().min(L.para.min).max(L.para.max),
  abortion: z.number().int().min(L.para.min).max(L.para.max),
  living: z.number().int().min(L.para.min).max(L.para.max),
});

export const isBirthOutcome = (outcome: PregnancyOutcome): boolean => outcome === 'TERM' || outcome === 'PRETERM';

type ParaRow = { outcome: PregnancyOutcome; livingCount: number | null };

/** PARA tính từ các lần mang thai đã ghi: đủ tháng, non tháng, sẩy hoặc phá hoặc ngoài tử cung, con hiện sống. */
export function computePara(pregnancies: readonly ParaRow[]): Para {
  const count = (test: (o: PregnancyOutcome) => boolean) => pregnancies.filter((p) => test(p.outcome)).length;
  return {
    term: count((o) => o === 'TERM'),
    preterm: count((o) => o === 'PRETERM'),
    abortion: count((o) => !isBirthOutcome(o)),
    living: pregnancies.reduce((sum, p) => sum + (isBirthOutcome(p.outcome) ? (p.livingCount ?? 0) : 0), 0),
  };
}

/**
 * PARA hiển thị. Danh sách chỉ gồm lần do hồ sơ thai kỳ tự ghi (#361) thì bốn số gõ tay là của các lần TRƯỚC đó nên cộng thêm; bác sĩ đã ghi tay lần nào thì danh sách
 * coi như đủ, tính từ danh sách.
 */
export function resolvePara(pregnancies: readonly (ParaRow & { careEpisodeId: string | null })[], manual: Para | null): Para | null {
  if (pregnancies.length === 0) return manual;
  const listed = computePara(pregnancies);
  if (manual === null || pregnancies.some((p) => p.careEpisodeId === null)) return listed;
  return { term: manual.term + listed.term, preterm: manual.preterm + listed.preterm, abortion: manual.abortion + listed.abortion, living: manual.living + listed.living };
}

const historyFields = {
  menarcheAge: int(L.menarcheAge),
  cycleMinDays: int(L.cycleDays),
  cycleMaxDays: int(L.cycleDays),
  periodDays: int(L.periodDays),
  flow: z.enum(MENSTRUAL_FLOWS).nullable(),
  dysmenorrhea: z.enum(DYSMENORRHEA_LEVELS).nullable(),
  lastPeriodOn: dateString.nullable(),
  lastPeriodUnknown: z.boolean(),
  menopausal: z.boolean(),
  menopauseAge: int(L.menopauseAge),
  contraceptionCurrent: z.enum(CONTRACEPTION_METHODS).nullable(),
  contraceptionPast: text,
  surgeries: text,
  gynecologicalDiseases: text,
};

export const savePregnancySchema = z.object({ id: z.string().uuid().optional(), ...pregnancyFields });
export type SavePregnancy = z.infer<typeof savePregnancySchema>;

/** `PUT /patients/:patientId/obgyn-history` — gửi ĐỦ mọi trường; không `version` = tạo mới. */
export const saveObgynHistoryRequestSchema = z
  .object({
    ...historyFields,
    /** Bốn số gõ tay, chỉ dùng khi chưa ghi lần mang thai nào. Vắng = giữ nguyên. */
    manualPara: paraInput.nullable().optional(),
    pregnancies: z.array(savePregnancySchema).max(L.pregnancies),
    /** Bệnh lây qua đường tình dục, HIV. Người không xem được mà gửi thì máy chủ ghi NỐI THÊM, không đè. Vắng = giữ nguyên. */
    restrictedNote: text.optional(),
    /** Lúc mở hộp có thấy phần hạn chế không. `false` thì máy chủ giữ nguyên các mục hạn chế đang có. */
    sawRestricted: z.boolean(),
    version: z.number().int().min(1).optional(),
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (v.cycleMinDays !== null && v.cycleMaxDays !== null && v.cycleMinDays > v.cycleMaxDays) issue('cycleMaxDays', 'Chu kỳ dài nhất phải bằng hoặc lớn hơn chu kỳ ngắn nhất.');
    if (v.lastPeriodOn !== null && (v.lastPeriodUnknown || v.menopausal)) issue('lastPeriodOn', 'Bỏ ngày kinh cuối khi đã chọn "Không nhớ" hoặc "Đã mãn kinh".');
    if (v.menopauseAge !== null && !v.menopausal) issue('menopauseAge', 'Chỉ nhập tuổi mãn kinh khi đã mãn kinh.');
    v.pregnancies.forEach((p, i) => {
      const at = (key: string, message: string) => ctx.addIssue({ code: 'custom', path: ['pregnancies', i, key], message });
      if (isBirthOutcome(p.outcome)) {
        if (p.infantCount === null || p.livingCount === null) at('infantCount', 'Nhập số con và tình trạng con.');
        else if (p.livingCount > p.infantCount) at('livingCount', 'Số con còn sống không được lớn hơn số con.');
        if (p.abortionMethod !== null) at('abortionMethod', 'Phương pháp chỉ dùng cho phá thai.');
      } else {
        if (p.infantCount !== null || p.livingCount !== null || p.infantWeightGram !== null || p.deliveryMethod !== null) at('infantCount', 'Thông tin con chỉ dùng cho lần sinh.');
        if (p.outcome !== 'ABORTION' && p.abortionMethod !== null) at('abortionMethod', 'Phương pháp chỉ dùng cho phá thai.');
      }
    });
  });
export type SaveObgynHistoryRequest = z.infer<typeof saveObgynHistoryRequestSchema>;

export const pregnancySchema = z.object({
  id: z.string().uuid(),
  ...pregnancyFields,
  deliveryMethodName: z.string().nullable(),
  /** Hồ sơ thai kỳ đã tự ghi dòng này (#361); `null` = ghi tay. */
  careEpisodeId: z.string().uuid().nullable(),
});
export type Pregnancy = z.infer<typeof pregnancySchema>;

export const obgynHistorySchema = z.object({
  id: z.string().uuid(),
  ...historyFields,
  /** `null` = chưa có, hoặc bị che (xem `hasHidden`). */
  para: paraSchema.nullable(),
  /** Bốn số gõ tay đã lưu; vẫn trả khi `para` tính từ danh sách để bỏ hết danh sách thì còn số cũ. */
  manualPara: paraSchema.nullable(),
  pregnancies: z.array(pregnancySchema),
  restrictedNote: z.string().nullable(),
  /** Có mục hạn chế mà người đang xem không được thấy: hiện "Có thông tin hạn chế". */
  hasHidden: z.boolean(),
  updatedAt: z.string(),
  updatedByName: z.string().nullable(),
  version: z.number().int(),
});
export type ObgynHistory = z.infer<typeof obgynHistorySchema>;

export const obgynHistoryResponseSchema = z.object({
  item: obgynHistorySchema.nullable(),
  /** Người đang xem được thấy phần hạn chế của người bệnh này. */
  canViewRestricted: z.boolean(),
  /** Chi nhánh đang làm việc có loại Sản phụ khoa và người bệnh không phải nam. */
  branchAllowsWrite: z.boolean(),
});
export type ObgynHistoryResponse = z.infer<typeof obgynHistoryResponseSchema>;

export const RESTRICTED_INFO_NOTICE = 'Có thông tin hạn chế';
/** `entityType` của phiên mở khẩn phần hạn chế (`POST /break-glass`), `entityId` = bệnh nhân. */
export const RESTRICTED_INFO_ENTITY = 'restricted_info';

export const formatPara = (p: Para): string => `${p.term}-${p.preterm}-${p.abortion}-${p.living}`;
const formatDate = (v: string): string => v.split('-').reverse().join('/');
const formatGram = (g: number): string => `${String(g).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} g`;

export function pregnancySummary(p: Pregnancy): string {
  const parts: string[] = [PREGNANCY_OUTCOME_LABELS[p.outcome] + (p.abortionMethod ? ` ${ABORTION_METHOD_LABELS[p.abortionMethod].toLowerCase()}` : '')];
  if (p.deliveryMethodName) parts.push(p.deliveryMethodName.toLowerCase());
  if (p.gestationalWeeks !== null) parts.push(`${p.gestationalWeeks} tuần`);
  if (p.infantCount !== null && p.infantCount > 1) parts.push(`${p.infantCount} con`);
  if (p.infantWeightGram !== null) parts.push(`bé ${formatGram(p.infantWeightGram)}`);
  if (p.infantCount !== null && p.livingCount !== null && p.livingCount < p.infantCount) parts.push(p.livingCount === 0 ? 'con đã mất' : `còn sống ${p.livingCount}`);
  if (p.note) parts.push(p.note);
  return parts.join(', ');
}

export function cycleSummary(h: Pick<ObgynHistory, 'cycleMinDays' | 'cycleMaxDays' | 'periodDays'>): string {
  const [a, b] = [h.cycleMinDays, h.cycleMaxDays];
  const cycle = a !== null && b !== null && a !== b ? `${a}–${b} ngày` : (a ?? b) !== null ? `${a ?? b} ngày` : '';
  return [cycle, h.periodDays !== null ? `hành kinh ${h.periodDays} ngày` : ''].filter(Boolean).join(', ');
}

/** Đoạn "Tiền sử bản thân" (III.2) của bệnh án in. Mỗi câu cách nhau bằng dấu chấm; không có gì thì rỗng. */
export function formatObgynHistoryText(h: ObgynHistory | null): string {
  if (!h) return '';
  const cycle = cycleSummary(h);
  const menses = [
    h.menarcheAge !== null ? `có kinh năm ${h.menarcheAge} tuổi` : '',
    cycle ? (h.cycleMinDays !== null || h.cycleMaxDays !== null ? `chu kỳ ${cycle}` : cycle) : '',
    h.flow ? `lượng kinh ${MENSTRUAL_FLOW_LABELS[h.flow].toLowerCase()}` : '',
    h.dysmenorrhea ? (h.dysmenorrhea === 'NONE' ? 'không đau bụng kinh' : `đau bụng kinh ${DYSMENORRHEA_LABELS[h.dysmenorrhea].toLowerCase()}`) : '',
  ].filter(Boolean).join(', ');
  const last = h.menopausal ? `Đã mãn kinh${h.menopauseAge !== null ? ` năm ${h.menopauseAge} tuổi` : ''}` : h.lastPeriodOn ? `Kinh cuối ${formatDate(h.lastPeriodOn)}` : h.lastPeriodUnknown ? 'Không nhớ ngày kinh cuối' : '';
  const contraception = [h.contraceptionCurrent ? CONTRACEPTION_LABELS[h.contraceptionCurrent].toLowerCase() : '', h.contraceptionPast ? `đã dùng ${lowerFirst(h.contraceptionPast)}` : ''].filter(Boolean).join('; ');
  return [
    h.para ? `PARA ${formatPara(h.para)}` : '',
    h.pregnancies.map((p) => `${p.year}: ${lowerFirst(pregnancySummary(p))}`).join('; '),
    upperFirst(menses),
    last,
    contraception ? `Tránh thai: ${contraception}` : '',
    h.surgeries ? `Phẫu thuật phụ khoa: ${h.surgeries}` : '',
    h.gynecologicalDiseases ? `Bệnh phụ khoa: ${h.gynecologicalDiseases}` : '',
    h.restrictedNote ? `Bệnh lây qua đường tình dục: ${h.restrictedNote}` : '',
    h.hasHidden ? RESTRICTED_INFO_NOTICE : '',
  ]
    .map((s) => s.trim().replace(/[.\s]+$/, ''))
    .filter(Boolean)
    .join('. ');
}

const lowerFirst = (s: string): string => s.charAt(0).toLocaleLowerCase('vi-VN') + s.slice(1);
const upperFirst = (s: string): string => s.charAt(0).toLocaleUpperCase('vi-VN') + s.slice(1);
