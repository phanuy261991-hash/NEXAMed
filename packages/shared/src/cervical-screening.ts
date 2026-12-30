import { z } from 'zod';

/**
 * Tầm soát ung thư cổ tử cung (gói Sản phụ khoa S7, docs/DECISIONS.md #368). Việc tiếp theo và ngày hẹn gợi ý theo phác đồ ở Phụ lục 3 đến 6B của Quyết định 3792/QĐ-BYT ngày
 * 17/12/2024; bác sĩ xác nhận từng người, phòng khám không sửa được quy tắc. Không tính nguy cơ ASCCP (cần phần mềm riêng). Web khai lại nhãn và hàm thuần, `obgyn-drift.spec.ts` giữ khớp.
 */
export const SCREENING_KINDS = ['HPV', 'CYTOLOGY', 'VIA', 'HISTOLOGY'] as const;
/** Phân loại khai ở dịch vụ xét nghiệm: màn nhập kết quả có thêm ô phân loại tương ứng. */
export const screeningKindSchema = z.enum(SCREENING_KINDS);
export type ScreeningKind = z.infer<typeof screeningKindSchema>;
export const SCREENING_KIND_LABELS: Record<ScreeningKind, string> = { HPV: 'HPV', CYTOLOGY: 'Tế bào', VIA: 'VIA', HISTOLOGY: 'Giải phẫu bệnh' };

/** Soi và điều trị vào dòng thời gian từ phiếu thủ thuật. */
export const SCREENING_METHODS = [...SCREENING_KINDS, 'COLPOSCOPY', 'TREATMENT'] as const;
export const screeningMethodSchema = z.enum(SCREENING_METHODS);
export type ScreeningMethod = z.infer<typeof screeningMethodSchema>;
export const SCREENING_METHOD_LABELS: Record<ScreeningMethod, string> = { ...SCREENING_KIND_LABELS, COLPOSCOPY: 'Soi cổ tử cung', TREATMENT: 'Điều trị cổ tử cung' };

export const SCREENING_OUTCOMES = {
  HPV: ['NEGATIVE', 'POSITIVE', 'UNSATISFACTORY'],
  CYTOLOGY: ['NILM', 'ASC_US', 'ASC_H', 'LSIL', 'HSIL', 'AGC', 'AIS', 'CANCER', 'UNSATISFACTORY'],
  VIA: ['NEGATIVE', 'POSITIVE', 'SUSPECT'],
  HISTOLOGY: ['BENIGN', 'CIN1', 'CIN2', 'CIN3', 'AIS', 'CANCER'],
  COLPOSCOPY: ['NORMAL', 'GRADE1', 'GRADE2', 'SUSPECT'],
  TREATMENT: ['ELECTROCAUTERY', 'LASER', 'CRYOTHERAPY', 'THERMAL', 'LEEP'],
} as const satisfies Record<ScreeningMethod, readonly string[]>;

export const SCREENING_OUTCOME_LABELS: Record<ScreeningMethod, Record<string, string>> = {
  HPV: { NEGATIVE: 'Âm tính', POSITIVE: 'Dương tính', UNSATISFACTORY: 'Mẫu không đạt' },
  CYTOLOGY: { NILM: 'NILM', ASC_US: 'ASC-US', ASC_H: 'ASC-H', LSIL: 'LSIL', HSIL: 'HSIL', AGC: 'AGC', AIS: 'AIS', CANCER: 'Ung thư', UNSATISFACTORY: 'Mẫu không đạt' },
  VIA: { NEGATIVE: 'Âm tính', POSITIVE: 'Dương tính', SUSPECT: 'Nghi ung thư' },
  HISTOLOGY: { BENIGN: 'Lành tính', CIN1: 'CIN 1', CIN2: 'CIN 2', CIN3: 'CIN 3', AIS: 'AIS', CANCER: 'Ung thư' },
  COLPOSCOPY: { NORMAL: 'Bình thường', GRADE1: 'Độ 1 (nhẹ)', GRADE2: 'Độ 2 (nặng)', SUSPECT: 'Nghi xâm lấn' },
  TREATMENT: { ELECTROCAUTERY: 'Đốt điện', LASER: 'Đốt laser', CRYOTHERAPY: 'Áp lạnh', THERMAL: 'Áp nhiệt', LEEP: 'Cắt vòng điện (LEEP)' },
};

/** Giải thích chữ viết tắt của tế bào, hiện dưới ô chọn. */
export const CYTOLOGY_HINTS: Record<string, string> = {
  NILM: 'NILM: không có tổn thương trong biểu mô hoặc ung thư.',
  ASC_US: 'ASC-US: tế bào vảy không điển hình, ý nghĩa không xác định.',
  ASC_H: 'ASC-H: tế bào vảy không điển hình, chưa loại trừ tổn thương độ cao.',
  LSIL: 'LSIL: tổn thương trong biểu mô vảy độ thấp.',
  HSIL: 'HSIL: tổn thương trong biểu mô vảy độ cao.',
  AGC: 'AGC: tế bào tuyến không điển hình.',
  AIS: 'AIS: ung thư biểu mô tuyến tại chỗ.',
};

export const HPV_TYPES = ['16', '18', 'OTHER'] as const;
export const hpvTypeSchema = z.enum(HPV_TYPES);
export type HpvType = z.infer<typeof hpvTypeSchema>;
export const HPV_TYPE_LABELS: Record<HpvType, string> = { '16': 'Týp 16', '18': 'Týp 18', OTHER: '12 týp nguy cơ cao khác' };

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Phân loại một kết quả. `hpvTypes` chỉ có khi HPV dương tính; rỗng = kết quả không ghi týp. */
export const screeningResultSchema = z
  .object({ method: screeningMethodSchema, outcome: z.string(), hpvTypes: z.array(hpvTypeSchema).max(HPV_TYPES.length) })
  .refine((r) => (SCREENING_OUTCOMES[r.method] as readonly string[]).includes(r.outcome), { message: 'Kết quả không hợp với phương pháp.', path: ['outcome'] })
  .refine((r) => r.hpvTypes.length === 0 || (r.method === 'HPV' && r.outcome === 'POSITIVE'), { message: 'Chỉ HPV dương tính mới có týp.', path: ['hpvTypes'] })
  .refine((r) => new Set(r.hpvTypes).size === r.hpvTypes.length, { message: 'Týp HPV bị trùng.', path: ['hpvTypes'] });
export type ScreeningResult = z.infer<typeof screeningResultSchema>;

export const SCREENING_ACTIONS = ['COLPOSCOPY', 'TREATMENT', 'CYTOLOGY', 'HPV', 'VIA', 'TRANSFER', 'STOP'] as const;
export const screeningActionSchema = z.enum(SCREENING_ACTIONS);
export type ScreeningAction = z.infer<typeof screeningActionSchema>;
export const SCREENING_ACTION_LABELS: Record<ScreeningAction, string> = {
  COLPOSCOPY: 'Soi cổ tử cung',
  TREATMENT: 'Điều trị',
  CYTOLOGY: 'Tế bào',
  HPV: 'HPV',
  VIA: 'VIA',
  TRANSFER: 'Chuyển tuyến',
  STOP: 'Dừng tầm soát',
};

/** Kết quả bình thường: lần sau là tầm soát thường quy. */
export function isScreeningNormal(r: Pick<ScreeningResult, 'method' | 'outcome'>): boolean {
  return ['NEGATIVE', 'NILM', 'BENIGN', 'NORMAL'].includes(r.outcome);
}
/** Kết quả bất thường cần làm tiếp; mẫu không đạt và lần điều trị không tính. */
export function isScreeningAbnormal(r: Pick<ScreeningResult, 'method' | 'outcome'>): boolean {
  return r.method !== 'TREATMENT' && r.outcome !== 'UNSATISFACTORY' && !isScreeningNormal(r);
}

/** "Dương tính týp 16", "Bình thường (NILM)", "Độ 1 (nhẹ)"... */
export function screeningResultText(r: Pick<ScreeningResult, 'method' | 'outcome' | 'hpvTypes'>): string {
  const label = SCREENING_OUTCOME_LABELS[r.method][r.outcome] ?? r.outcome;
  if (r.method === 'CYTOLOGY' && r.outcome === 'NILM') return 'Bình thường (NILM)';
  if (r.method !== 'HPV' || r.outcome !== 'POSITIVE') return label;
  const named = r.hpvTypes.filter((t) => t !== 'OTHER');
  const parts = [named.length > 0 ? `týp ${named.join(', ')}` : '', r.hpvTypes.includes('OTHER') ? '12 týp khác' : ''].filter(Boolean);
  return parts.length === 0 ? `${label}, không ghi týp` : `${label} ${parts.join(' và ')}`;
}

/** Tên việc tiếp theo ở danh sách: sau kết quả bình thường thì gọi là "Tầm soát lại". */
export function screeningActionText(action: ScreeningAction, after: Pick<ScreeningResult, 'method' | 'outcome'>): string {
  const test = action === 'HPV' || action === 'CYTOLOGY' || action === 'VIA';
  if (!test) return SCREENING_ACTION_LABELS[action];
  return isScreeningNormal(after) && after.method !== 'COLPOSCOPY' && after.method !== 'HISTOLOGY' ? 'Tầm soát lại' : `Làm ${action === 'CYTOLOGY' ? 'tế bào' : action}`;
}

export function addMonths(on: string, months: number): string {
  const [y, m, d] = on.split('-').map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export interface ScreeningPoint extends ScreeningResult {
  id: string;
  performedOn: string;
  /** Soi có sinh thiết hoặc nạo ống, chưa có kết quả giải phẫu bệnh. */
  awaitingHistology: boolean;
}
export interface ScreeningSuggestion {
  text: string;
  /** `null` = phần mềm không gợi ý được, bác sĩ tự chọn. */
  action: ScreeningAction | null;
  /** Số tháng kể từ ngày có kết quả; 0 = làm ngay. */
  months: number;
  alternative: { action: ScreeningAction; months: number } | null;
}

/** Hai xét nghiệm cách nhau tối đa ngần này ngày thì đọc chung (HPV dương rồi làm tế bào, ASC-US rồi làm HPV). */
export const SCREENING_PAIR_DAYS = 183;
const ORIGIN_DAYS = 550;
const REPEAT_DAYS = 730;
const TREATED_DAYS = 1096;
export const SCREENING_STOP_AGE = 65;
const CO_TEST_AGE = 30;

const step = (text: string, action: ScreeningAction | null, months = 0, alternative: ScreeningSuggestion['alternative'] = null): ScreeningSuggestion => ({ text, action, months, alternative });

/**
 * Việc tiếp theo sau `target`. `earlier`: các lần khác của người bệnh làm trước hoặc cùng ngày (thứ tự bất kỳ). `ageYears`: tuổi ngày làm.
 */
export function suggestScreeningStep(target: Omit<ScreeningPoint, 'id'>, earlier: readonly Omit<ScreeningPoint, 'id'>[], ageYears: number): ScreeningSuggestion {
  const before = [...earlier].filter((e) => e.performedOn <= target.performedOn).sort((a, b) => b.performedOn.localeCompare(a.performedOn));
  const within = (days: number, test: (e: Omit<ScreeningPoint, 'id'>) => boolean) => before.find((e) => daysBetween(e.performedOn, target.performedOn) <= days && test(e)) ?? null;
  const pair = (method: ScreeningMethod) => within(SCREENING_PAIR_DAYS, (e) => e.method === method && e.outcome !== 'UNSATISFACTORY');

  const routine = (text: string, action: ScreeningAction, months: number): ScreeningSuggestion => {
    const treated = within(TREATED_DAYS, (e) => e.method === 'TREATMENT');
    if (treated) return step('Đã điều trị cổ tử cung trong 3 năm qua, bác sĩ chọn lịch theo dõi.', null);
    if (ageYears >= SCREENING_STOP_AGE) {
      const last = before.find((e) => e.performedOn < target.performedOn && (e.method === 'HPV' || e.method === 'CYTOLOGY' || e.method === 'VIA') && e.outcome !== 'UNSATISFACTORY');
      if (last && isScreeningNormal(last)) return step('Từ 65 tuổi, hai lần liên tiếp bình thường: dừng tầm soát.', 'STOP');
    }
    return step(text, action, months);
  };
  const cotest = (hpv: ScreeningResult | Omit<ScreeningPoint, 'id'>, cytology: string, sameDay: boolean): ScreeningSuggestion | null => {
    const high = hpv.hpvTypes.includes('16') || hpv.hpvTypes.includes('18');
    if (hpv.outcome === 'POSITIVE') {
      if (high) return step('HPV týp 16 hoặc 18 dương tính: soi cổ tử cung.', 'COLPOSCOPY');
      if (cytology !== 'NILM') return step('HPV dương tính, tế bào bất thường: soi cổ tử cung.', 'COLPOSCOPY');
      return hpv.hpvTypes.length === 0 ? null : step('12 týp khác dương tính, tế bào bình thường: làm lại sau 1 năm.', 'HPV', 12);
    }
    if (cytology !== 'NILM' && cytology !== 'ASC_US') return step('Tế bào từ ASC-H trở lên hoặc LSIL: soi cổ tử cung.', 'COLPOSCOPY');
    if (sameDay && ageYears >= CO_TEST_AGE) {
      const repeated = within(REPEAT_DAYS, (e) => e.method === 'HPV' && e.outcome === 'POSITIVE' && e.performedOn < target.performedOn);
      return repeated ? routine('Làm lại đều bình thường: tầm soát lại sau 3 năm.', 'HPV', 36) : routine('HPV âm tính, tế bào không quá ASC-US: tầm soát lại sau 5 năm.', 'HPV', 60);
    }
    return cytology === 'ASC_US' ? routine('ASC-US, HPV âm tính: làm tế bào sau 3 năm.', 'CYTOLOGY', 36) : null;
  };

  switch (target.method) {
    case 'HPV': {
      if (target.outcome === 'UNSATISFACTORY') return step('Mẫu không đạt: lấy lại mẫu.', 'HPV');
      const cytology = pair('CYTOLOGY');
      const paired = cytology && cotest(target, cytology.outcome, cytology.performedOn === target.performedOn);
      if (paired) return paired;
      if (target.outcome === 'NEGATIVE') return routine('HPV âm tính: tầm soát lại sau 5 năm.', 'HPV', 60);
      if (target.hpvTypes.includes('16') || target.hpvTypes.includes('18')) return step('HPV týp 16 hoặc 18 dương tính: soi cổ tử cung.', 'COLPOSCOPY');
      if (target.hpvTypes.length === 0) return step('Kết quả không ghi týp, bác sĩ chọn việc tiếp theo.', null);
      const via = pair('VIA');
      if (via?.outcome === 'NEGATIVE') return step('HPV dương tính, VIA âm tính: làm lại HPV sau 1 năm.', 'HPV', 12);
      return step('12 týp khác dương tính: làm tế bào.', 'CYTOLOGY');
    }
    case 'CYTOLOGY': {
      if (target.outcome === 'UNSATISFACTORY') return step('Mẫu không đạt: lấy lại mẫu.', 'CYTOLOGY');
      const hpv = pair('HPV');
      const paired = hpv && cotest(hpv, target.outcome, hpv.performedOn === target.performedOn);
      if (paired) return paired;
      if (target.outcome === 'NILM') return hpv?.outcome === 'POSITIVE' ? step('HPV dương tính không ghi týp, bác sĩ chọn việc tiếp theo.', null) : routine('Tế bào bình thường: tầm soát lại sau 3 năm.', 'CYTOLOGY', 36);
      if (target.outcome === 'ASC_US') return step('ASC-US: làm HPV ngay, hoặc tế bào sau 1 năm.', 'HPV', 0, { action: 'CYTOLOGY', months: 12 });
      return step('Tế bào từ ASC-H trở lên hoặc LSIL: soi cổ tử cung.', 'COLPOSCOPY');
    }
    case 'VIA': {
      if (target.outcome === 'SUSPECT') return step('Nghi ung thư: chuyển tuyến để khẳng định và điều trị.', 'TRANSFER');
      if (target.outcome === 'POSITIVE') return step('VIA dương tính: điều trị nếu đủ điều kiện, không thì chuyển tuyến.', 'TREATMENT', 0, { action: 'TRANSFER', months: 0 });
      return pair('HPV')?.outcome === 'POSITIVE' ? step('HPV dương tính, VIA âm tính: làm lại HPV sau 1 năm.', 'HPV', 12) : routine('VIA âm tính: tầm soát lại sau 3 năm.', 'VIA', 36);
    }
    case 'COLPOSCOPY': {
      if (target.outcome === 'SUSPECT') return step('Nghi ung thư: chuyển tuyến để khẳng định và điều trị.', 'TRANSFER');
      if (target.awaitingHistology) return step('Chờ kết quả giải phẫu bệnh.', null);
      if (target.outcome !== 'NORMAL') return step('Soi bất thường, không sinh thiết: điều trị.', 'TREATMENT');
      const origin = within(ORIGIN_DAYS, (e) => e.method === 'HPV' && e.outcome === 'POSITIVE') ?? within(ORIGIN_DAYS, (e) => e.method === 'CYTOLOGY' && isScreeningAbnormal(e));
      if (!origin) return step('Soi bình thường, chưa rõ lần tầm soát trước, bác sĩ chọn việc tiếp theo.', null);
      return origin.method === 'HPV' ? step('Soi bình thường sau HPV dương tính: làm tế bào sau 2 năm.', 'CYTOLOGY', 24) : step('Soi bình thường sau tế bào bất thường: tầm soát lại sau 3 năm.', 'CYTOLOGY', 36);
    }
    case 'HISTOLOGY':
      switch (target.outcome) {
        case 'BENIGN':
          return step('Sinh thiết lành tính: làm tế bào sau 2 năm.', 'CYTOLOGY', 24);
        case 'CIN1':
          return step('CIN 1: làm tế bào sau 1 năm.', 'CYTOLOGY', 12);
        case 'CANCER':
          return step('Ung thư: chuyển tuyến.', 'TRANSFER');
        case 'AIS':
          return step('AIS: bác sĩ chọn điều trị hoặc chuyển tuyến.', null);
        default:
          return step('Từ CIN 2 trở lên: điều trị.', 'TREATMENT');
      }
    case 'TREATMENT':
      return step('Sau điều trị: làm lại HPV sau 12 tháng.', 'HPV', 12);
  }
}

export const SCREENING_LIMITS = { text: 500, place: 200, documents: 10 } as const;
/** Hẹn muộn hơn gợi ý quá ngần này ngày thì phải ghi lý do. */
export const SCREENING_LATE_DAYS = 31;

/** Khác gợi ý thì phải ghi lý do: chọn việc khác, hoặc hẹn muộn hơn hẳn ngày gợi ý. */
export function screeningNeedsReason(s: ScreeningSuggestion, performedOn: string, today: string, action: ScreeningAction, dueOn: string | null): boolean {
  if (s.action === null) return false;
  const options = [{ action: s.action, months: s.months }, ...(s.alternative ? [s.alternative] : [])];
  const chosen = options.find((o) => o.action === action);
  if (!chosen) return true;
  if (dueOn === null) return false;
  const planned = addMonths(performedOn, chosen.months);
  return daysBetween(planned < today ? today : planned, dueOn) > SCREENING_LATE_DAYS;
}

/** Ngày hẹn điền sẵn: làm ngay hoặc đã quá ngày thì hôm nay. */
export function screeningDueOn(performedOn: string, months: number, today: string): string {
  const due = addMonths(performedOn, months);
  return due < today ? today : due;
}

const trimmed = (max: number) => z.string().trim().max(max);

export const saveExternalScreeningRequestSchema = z.object({
  /** Có khi sửa. */
  version: z.number().int().min(1).optional(),
  performedOn: dateSchema,
  place: trimmed(SCREENING_LIMITS.place).min(1, 'Nhập nơi làm.'),
  result: screeningResultSchema,
  note: trimmed(SCREENING_LIMITS.text),
  documentIds: z.array(z.string().uuid()).max(SCREENING_LIMITS.documents),
});
export type SaveExternalScreeningRequest = z.infer<typeof saveExternalScreeningRequestSchema>;

export const confirmScreeningStepRequestSchema = z
  .object({ version: z.number().int().min(1), action: screeningActionSchema, dueOn: dateSchema.nullable(), reason: trimmed(SCREENING_LIMITS.text) })
  .refine((v) => (v.action === 'STOP') === (v.dueOn === null), { message: 'Nhập ngày hẹn.', path: ['dueOn'] });
export type ConfirmScreeningStepRequest = z.infer<typeof confirmScreeningStepRequestSchema>;

export const voidGynCareEntryRequestSchema = z.object({ version: z.number().int().min(1), reason: trimmed(SCREENING_LIMITS.text).min(1, 'Nhập lý do.') });
export type VoidGynCareEntryRequest = z.infer<typeof voidGynCareEntryRequestSchema>;

export const gynCareDocumentSchema = z.object({ id: z.string(), name: z.string(), url: z.string() });

export const screeningSuggestionSchema = z.object({
  text: z.string(),
  action: screeningActionSchema.nullable(),
  months: z.number().int(),
  alternative: z.object({ action: screeningActionSchema, months: z.number().int() }).nullable(),
});

export const screeningEntrySchema = z.object({
  id: z.string(),
  version: z.number().int(),
  performedOn: z.string(),
  method: screeningMethodSchema,
  outcome: z.string(),
  hpvTypes: z.array(hpvTypeSchema),
  awaitingHistology: z.boolean(),
  note: z.string(),
  source: z.enum(['RESULT', 'PROCEDURE', 'EXTERNAL']),
  /** Số phiếu chỉ định, hoặc nơi làm. */
  sourceText: z.string(),
  /** Dòng chỉ định gốc, để mở kết quả hoặc phiếu thủ thuật. */
  orderItemId: z.string().nullable(),
  /** Tên dịch vụ ở phòng khám. */
  serviceName: z.string().nullable(),
  documents: z.array(gynCareDocumentSchema),
  next: z.object({ action: screeningActionSchema, dueOn: z.string().nullable(), reason: z.string(), byName: z.string(), confirmedAt: z.string() }).nullable(),
  /** Chỉ có ở lần mới nhất. */
  suggestion: screeningSuggestionSchema.nullable(),
});
export type ScreeningEntry = z.infer<typeof screeningEntrySchema>;
