import type { ObgynHistory, Para, Pregnancy, PregnancyOutcome, SaveObgynHistoryRequest } from '@nexamed/shared';

/**
 * Mô hình thuần của "Tiền sử sản phụ khoa" (gói Sản phụ khoa S1, docs/DECISIONS.md #360): giá trị ô nhập, kiểm khoảng, PARA và các dòng hiển thị. Web chỉ import KIỂU từ
 * `@nexamed/shared` nên nhãn, khoảng và phép tính khai lại ở đây; `obgyn-drift.spec.ts` ở API giữ hai bản khớp.
 */
export const RESTRICTED_INFO_NOTICE = 'Có thông tin hạn chế';
export const RESTRICTED_INFO_ENTITY = 'restricted_info';

/** Chẩn đoán bị che (#373): máy chủ trả mã rỗng, tên là câu báo chung. */
export const isRestrictedDiagnosis = (name: string | null | undefined): boolean => name === RESTRICTED_INFO_NOTICE;
export const hasRestrictedDiagnosis = (items: readonly { icd10Name: string }[]): boolean => items.some((d) => isRestrictedDiagnosis(d.icd10Name));
/** "Tên (mã) / Tên (mã)"; dòng bị che chỉ có câu báo. */
export const diagnosisListText = (items: readonly { icd10Code: string; icd10Name: string }[]): string => items.map((d) => (d.icd10Code ? `${d.icd10Name} (${d.icd10Code})` : d.icd10Name)).join(' / ');

export const MENSTRUAL_FLOW_LABELS: Record<NonNullable<ObgynHistory['flow']>, string> = { LIGHT: 'Ít', NORMAL: 'Vừa', HEAVY: 'Nhiều' };
export const DYSMENORRHEA_LABELS: Record<NonNullable<ObgynHistory['dysmenorrhea']>, string> = { NONE: 'Không', MILD: 'Nhẹ', MODERATE: 'Vừa', SEVERE: 'Nặng' };
export const CONTRACEPTION_LABELS: Record<NonNullable<ObgynHistory['contraceptionCurrent']>, string> = {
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
export const PREGNANCY_OUTCOME_LABELS: Record<PregnancyOutcome, string> = {
  TERM: 'Sinh đủ tháng',
  PRETERM: 'Sinh non',
  MISCARRIAGE: 'Sẩy thai',
  ABORTION: 'Phá thai',
  ECTOPIC: 'Thai ngoài tử cung',
};
export const ABORTION_METHOD_LABELS: Record<NonNullable<Pregnancy['abortionMethod']>, string> = { MEDICAL: 'Bằng thuốc', SURGICAL: 'Bằng thủ thuật' };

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

export const isBirthOutcome = (outcome: PregnancyOutcome): boolean => outcome === 'TERM' || outcome === 'PRETERM';

export function computePara(pregnancies: readonly { outcome: PregnancyOutcome; livingCount: number | null }[]): Para {
  const count = (test: (o: PregnancyOutcome) => boolean) => pregnancies.filter((p) => test(p.outcome)).length;
  return {
    term: count((o) => o === 'TERM'),
    preterm: count((o) => o === 'PRETERM'),
    abortion: count((o) => !isBirthOutcome(o)),
    living: pregnancies.reduce((sum, p) => sum + (isBirthOutcome(p.outcome) ? (p.livingCount ?? 0) : 0), 0),
  };
}

/** PARA hiển thị: danh sách chỉ gồm lần do hồ sơ thai kỳ tự ghi (#361) thì cộng thêm bốn số gõ tay (các lần trước đó); đã ghi tay lần nào thì tính từ danh sách. */
export function resolvePara(pregnancies: readonly { outcome: PregnancyOutcome; livingCount: number | null; careEpisodeId: string | null }[], manual: Para | null): Para | null {
  if (pregnancies.length === 0) return manual;
  const listed = computePara(pregnancies);
  if (manual === null || pregnancies.some((p) => p.careEpisodeId === null)) return listed;
  return { term: manual.term + listed.term, preterm: manual.preterm + listed.preterm, abortion: manual.abortion + listed.abortion, living: manual.living + listed.living };
}

export const formatPara = (p: Para): string => `${p.term}-${p.preterm}-${p.abortion}-${p.living}`;
const formatDate = (v: string): string => v.split('-').reverse().join('/');
const formatGram = (g: number): string => `${String(g).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} g`;
const lowerFirst = (s: string): string => s.charAt(0).toLocaleLowerCase('vi-VN') + s.slice(1);
const upperFirst = (s: string): string => s.charAt(0).toLocaleUpperCase('vi-VN') + s.slice(1);

type PregnancyFields = Omit<Pregnancy, 'id'>;

/** Phần chi tiết sau kết quả và tuổi thai: cách sinh, số con, cân nặng, tình trạng con, ghi chú. */
function pregnancyParts(p: PregnancyFields): string[] {
  const parts: string[] = [];
  if (p.infantCount !== null && p.infantCount > 1) parts.push(`${p.infantCount} con`);
  if (p.infantWeightGram !== null) parts.push(`bé ${formatGram(p.infantWeightGram)}`);
  if (p.infantCount !== null && p.livingCount !== null && p.livingCount < p.infantCount) parts.push(p.livingCount === 0 ? 'con đã mất' : `còn sống ${p.livingCount}`);
  if (p.note) parts.push(p.note);
  return parts;
}

export function pregnancySummary(p: PregnancyFields): string {
  const head = [PREGNANCY_OUTCOME_LABELS[p.outcome] + (p.abortionMethod ? ` ${ABORTION_METHOD_LABELS[p.abortionMethod].toLowerCase()}` : '')];
  if (p.deliveryMethodName) head.push(p.deliveryMethodName.toLowerCase());
  if (p.gestationalWeeks !== null) head.push(`${p.gestationalWeeks} tuần`);
  return [...head, ...pregnancyParts(p)].join(', ');
}

/** Cột "Chi tiết" của bảng trong hộp: kết quả và tuổi thai đã có cột riêng. */
export function pregnancyDetail(p: PregnancyFields): string {
  const head = [p.deliveryMethodName, p.abortionMethod ? ABORTION_METHOD_LABELS[p.abortionMethod] : null].filter((v): v is string => Boolean(v));
  return upperFirst([...head, ...pregnancyParts(p)].join(', '));
}

export function cycleSummary(h: Pick<ObgynHistory, 'cycleMinDays' | 'cycleMaxDays' | 'periodDays'>): string {
  const [a, b] = [h.cycleMinDays, h.cycleMaxDays];
  const cycle = a !== null && b !== null && a !== b ? `${a}–${b} ngày` : (a ?? b) !== null ? `${a ?? b} ngày` : '';
  return [cycle, h.periodDays !== null ? `hành kinh ${h.periodDays} ngày` : ''].filter(Boolean).join(', ');
}

export interface ObgynHistoryRow {
  label: string;
  value: string;
  restricted?: boolean;
}

/** Các dòng đã có thông tin, theo thứ tự hiển thị. PARA và từng lần mang thai hiện riêng. */
export function obgynHistoryRows(h: ObgynHistory): ObgynHistoryRow[] {
  const pain = h.dysmenorrhea ? (h.dysmenorrhea === 'NONE' ? 'không đau bụng kinh' : `đau bụng kinh ${DYSMENORRHEA_LABELS[h.dysmenorrhea].toLowerCase()}`) : '';
  const lastPeriod = h.lastPeriodOn ? formatDate(h.lastPeriodOn) : h.lastPeriodUnknown ? 'Không nhớ' : '';
  const contraception = [h.contraceptionCurrent ? CONTRACEPTION_LABELS[h.contraceptionCurrent] : '', h.contraceptionPast ? `đã dùng ${lowerFirst(h.contraceptionPast)}` : ''].filter(Boolean).join('; ');
  const rows: ObgynHistoryRow[] = [
    { label: 'Kinh nguyệt', value: h.menopausal ? `Đã mãn kinh${h.menopauseAge !== null ? `, năm ${h.menopauseAge} tuổi` : ''}` : '' },
    { label: 'Có kinh', value: h.menarcheAge !== null ? `Năm ${h.menarcheAge} tuổi` : '' },
    { label: 'Kinh cuối', value: lastPeriod },
    { label: 'Chu kỳ', value: upperFirst(cycleSummary(h)) },
    { label: 'Lượng kinh', value: upperFirst([h.flow ? MENSTRUAL_FLOW_LABELS[h.flow] : '', pain].filter(Boolean).join(', ')) },
    { label: 'Tránh thai', value: upperFirst(contraception) },
    { label: 'Phẫu thuật', value: h.surgeries ?? '' },
    { label: 'Bệnh đã mắc', value: h.gynecologicalDiseases ?? '' },
    { label: 'Bệnh lây qua đường tình dục', value: h.restrictedNote ?? '', restricted: true },
  ];
  return rows.filter((r) => r.value !== '');
}

export interface ObgynHistoryFormValues {
  menarcheAge: string;
  cycleMinDays: string;
  cycleMaxDays: string;
  periodDays: string;
  flow: string;
  dysmenorrhea: string;
  lastPeriodOn: string;
  lastPeriodUnknown: boolean;
  menopausal: boolean;
  menopauseAge: string;
  paraTerm: string;
  paraPreterm: string;
  paraAbortion: string;
  paraLiving: string;
  contraceptionCurrent: string;
  contraceptionPast: string;
  surgeries: string;
  gynecologicalDiseases: string;
  restrictedNote: string;
}
/** Một lần mang thai đang soạn; `id` vắng = dòng mới. */
export type PregnancyDraft = PregnancyFields & { key: string; id?: string };

const numberText = (n: number | null | undefined): string => (n === null || n === undefined ? '' : String(n));

export function obgynHistoryToFormValues(h: ObgynHistory | null): ObgynHistoryFormValues {
  return {
    menarcheAge: numberText(h?.menarcheAge),
    cycleMinDays: numberText(h?.cycleMinDays),
    cycleMaxDays: numberText(h?.cycleMaxDays),
    periodDays: numberText(h?.periodDays),
    flow: h?.flow ?? '',
    dysmenorrhea: h?.dysmenorrhea ?? '',
    lastPeriodOn: h?.lastPeriodOn ?? '',
    lastPeriodUnknown: h?.lastPeriodUnknown ?? false,
    menopausal: h?.menopausal ?? false,
    menopauseAge: numberText(h?.menopauseAge),
    paraTerm: numberText(h?.manualPara?.term),
    paraPreterm: numberText(h?.manualPara?.preterm),
    paraAbortion: numberText(h?.manualPara?.abortion),
    paraLiving: numberText(h?.manualPara?.living),
    contraceptionCurrent: h?.contraceptionCurrent ?? '',
    contraceptionPast: h?.contraceptionPast ?? '',
    surgeries: h?.surgeries ?? '',
    gynecologicalDiseases: h?.gynecologicalDiseases ?? '',
    restrictedNote: h?.restrictedNote ?? '',
  };
}

export const toPregnancyDrafts = (h: ObgynHistory | null): PregnancyDraft[] => (h?.pregnancies ?? []).map((p) => ({ ...p, key: p.id }));

/** Số nguyên không âm; rỗng → `null`; sai → `NaN`. Chấp nhận dấu chấm ngăn hàng nghìn ("3.100"). */
export function parseWhole(raw: string): number | null {
  const text = raw.trim();
  if (text === '') return null;
  if (/^\d+$/.test(text)) return Number(text);
  return /^\d{1,3}(\.\d{3})+$/.test(text) ? Number(text.replaceAll('.', '')) : Number.NaN;
}

const outside = (n: number | null, range: { min: number; max: number }): boolean => n !== null && (Number.isNaN(n) || n < range.min || n > range.max);

export type ObgynHistoryFieldErrors = Partial<Record<keyof ObgynHistoryFormValues, string>>;
const PARA_KEYS = ['paraTerm', 'paraPreterm', 'paraAbortion', 'paraLiving'] as const;

/** `manualPara`: bốn ô PARA đang gõ tay (chưa ghi lần mang thai nào, không có phần bị che). */
export function validateObgynHistory(v: ObgynHistoryFormValues, { today, manualPara }: { today: string; manualPara: boolean }): ObgynHistoryFieldErrors {
  const errors: ObgynHistoryFieldErrors = {};
  const check = (key: 'menarcheAge' | 'cycleMinDays' | 'cycleMaxDays' | 'periodDays' | 'menopauseAge', range: { min: number; max: number }, unit: string) => {
    if (outside(parseWhole(v[key]), range)) errors[key] = `Từ ${range.min} đến ${range.max} ${unit}.`;
  };
  check('menarcheAge', L.menarcheAge, 'tuổi');
  check('cycleMinDays', L.cycleDays, 'ngày');
  check('cycleMaxDays', L.cycleDays, 'ngày');
  check('periodDays', L.periodDays, 'ngày');
  if (v.menopausal) check('menopauseAge', L.menopauseAge, 'tuổi');
  const [min, max] = [parseWhole(v.cycleMinDays), parseWhole(v.cycleMaxDays)];
  if (!errors.cycleMinDays && !errors.cycleMaxDays && min !== null && max !== null && min > max) errors.cycleMaxDays = 'Phải bằng hoặc lớn hơn chu kỳ ngắn nhất.';
  if (!v.menopausal && !v.lastPeriodUnknown && v.lastPeriodOn > today) errors.lastPeriodOn = 'Không được sau hôm nay.';
  if (manualPara) {
    const para = PARA_KEYS.map((k) => parseWhole(v[k]));
    PARA_KEYS.forEach((k, i) => {
      if (outside(para[i]!, L.para)) errors[k] = `Từ ${L.para.min} đến ${L.para.max}.`;
      else if (para[i] === null && para.some((n) => n !== null)) errors[k] = 'Nhập đủ bốn số.';
    });
  }
  return errors;
}

export const hasAnyObgynHistoryInput = (v: ObgynHistoryFormValues, pregnancies: readonly PregnancyDraft[]): boolean => pregnancies.length > 0 || Object.values(v).some((x) => (typeof x === 'boolean' ? x : x.trim() !== ''));

/** Bốn số đang gõ, `null` khi chưa nhập đủ hoặc sai. */
export function manualParaOf(v: ObgynHistoryFormValues): Para | null {
  const [term, preterm, abortion, living] = PARA_KEYS.map((k) => parseWhole(v[k]));
  return [term, preterm, abortion, living].some((n) => n === null || n === undefined || Number.isNaN(n)) ? null : { term: term!, preterm: preterm!, abortion: abortion!, living: living! };
}

/** Gửi đủ mọi trường. Phần người dùng không thấy (`sawRestricted = false`) không gửi giá trị trống lên, máy chủ giữ nguyên. Gọi sau khi đã kiểm hợp lệ. */
export function obgynHistoryToRequest(
  v: ObgynHistoryFormValues,
  pregnancies: readonly PregnancyDraft[],
  { version, sawRestricted, manualPara }: { version?: number; sawRestricted: boolean; manualPara: boolean },
): SaveObgynHistoryRequest {
  const text = (s: string) => (s.trim() === '' ? null : s.trim());
  const code = <T extends string>(s: string) => (s === '' ? null : (s as T));
  const note = text(v.restrictedNote);
  return {
    menarcheAge: parseWhole(v.menarcheAge),
    cycleMinDays: parseWhole(v.cycleMinDays),
    cycleMaxDays: parseWhole(v.cycleMaxDays),
    periodDays: parseWhole(v.periodDays),
    flow: code<NonNullable<ObgynHistory['flow']>>(v.flow),
    dysmenorrhea: code<NonNullable<ObgynHistory['dysmenorrhea']>>(v.dysmenorrhea),
    lastPeriodOn: v.menopausal || v.lastPeriodUnknown ? null : text(v.lastPeriodOn),
    lastPeriodUnknown: v.lastPeriodUnknown && !v.menopausal,
    menopausal: v.menopausal,
    menopauseAge: v.menopausal ? parseWhole(v.menopauseAge) : null,
    contraceptionCurrent: code<NonNullable<ObgynHistory['contraceptionCurrent']>>(v.contraceptionCurrent),
    contraceptionPast: text(v.contraceptionPast),
    surgeries: text(v.surgeries),
    gynecologicalDiseases: text(v.gynecologicalDiseases),
    ...(manualPara ? { manualPara: manualParaOf(v) } : {}),
    pregnancies: pregnancies.map(({ key: _key, deliveryMethodName: _name, careEpisodeId: _episode, ...p }) => p),
    ...(sawRestricted || note !== null ? { restrictedNote: note } : {}),
    sawRestricted,
    ...(version !== undefined ? { version } : {}),
  };
}

export interface PregnancyFormValues {
  year: string;
  outcome: PregnancyOutcome | '';
  gestationalWeeks: string;
  deliveryMethod: string;
  abortionMethod: string;
  infantCount: string;
  infantWeightGram: string;
  /** Số con còn sống: '' chưa chọn. */
  livingCount: string;
  note: string;
  restricted: boolean;
}

export function pregnancyToFormValues(p: PregnancyDraft | null): PregnancyFormValues {
  return {
    year: numberText(p?.year),
    outcome: p?.outcome ?? '',
    gestationalWeeks: numberText(p?.gestationalWeeks),
    deliveryMethod: p?.deliveryMethod ?? '',
    abortionMethod: p?.abortionMethod ?? '',
    infantCount: p ? numberText(p.infantCount) : '1',
    infantWeightGram: p?.infantWeightGram ? formatGram(p.infantWeightGram).replace(' g', '') : '',
    livingCount: numberText(p?.livingCount),
    note: p?.note ?? '',
    restricted: p?.restricted ?? false,
  };
}

/** Lựa chọn "Tình trạng con" theo số con của lần sinh. */
export function livingOptions(infantCount: string): { value: string; label: string }[] {
  const n = parseWhole(infantCount);
  if (n === null || outside(n, L.infantCount)) return [];
  if (n === 1) return [{ value: '1', label: 'Còn sống' }, { value: '0', label: 'Đã mất' }];
  return Array.from({ length: n + 1 }, (_, i) => n - i).map((k) => ({ value: String(k), label: k === n ? `Còn sống cả ${n}` : k === 0 ? 'Đã mất' : `Còn sống ${k}` }));
}

export type PregnancyFieldErrors = Partial<Record<keyof PregnancyFormValues, string>>;

export function validatePregnancy(v: PregnancyFormValues, { minYear, maxYear }: { minYear: number; maxYear: number }): PregnancyFieldErrors {
  const errors: PregnancyFieldErrors = {};
  const year = parseWhole(v.year);
  if (year === null || outside(year, { min: minYear, max: maxYear })) errors.year = `Từ ${minYear} đến ${maxYear}.`;
  if (v.outcome === '') errors.outcome = 'Chọn kết quả.';
  if (outside(parseWhole(v.gestationalWeeks), L.gestationalWeeks)) errors.gestationalWeeks = `Từ ${L.gestationalWeeks.min} đến ${L.gestationalWeeks.max} tuần.`;
  if (v.outcome !== '' && isBirthOutcome(v.outcome)) {
    const count = parseWhole(v.infantCount);
    if (count === null || outside(count, L.infantCount)) errors.infantCount = `Từ ${L.infantCount.min} đến ${L.infantCount.max}.`;
    if (outside(parseWhole(v.infantWeightGram), L.infantWeightGram)) errors.infantWeightGram = `Từ ${L.infantWeightGram.min} đến ${formatGram(L.infantWeightGram.max)}.`;
    if (!errors.infantCount && !livingOptions(v.infantCount).some((o) => o.value === v.livingCount)) errors.livingCount = 'Chọn tình trạng con.';
  }
  return errors;
}

/** Bỏ các ô không thuộc kết quả đã chọn; phá thai luôn hạn chế xem. Gọi sau khi đã kiểm hợp lệ. */
export function pregnancyFromForm(v: PregnancyFormValues, base: { key: string; id?: string; careEpisodeId: string | null }, deliveryMethodName: string | null): PregnancyDraft {
  const outcome = v.outcome as PregnancyOutcome;
  const birth = isBirthOutcome(outcome);
  return {
    ...base,
    year: parseWhole(v.year)!,
    outcome,
    gestationalWeeks: parseWhole(v.gestationalWeeks),
    deliveryMethod: birth && v.deliveryMethod !== '' ? v.deliveryMethod : null,
    deliveryMethodName: birth && v.deliveryMethod !== '' ? deliveryMethodName : null,
    abortionMethod: outcome === 'ABORTION' && v.abortionMethod !== '' ? (v.abortionMethod as Pregnancy['abortionMethod']) : null,
    infantCount: birth ? parseWhole(v.infantCount) : null,
    infantWeightGram: birth ? parseWhole(v.infantWeightGram) : null,
    livingCount: birth ? parseWhole(v.livingCount) : null,
    note: v.note.trim() === '' ? null : v.note.trim(),
    restricted: v.restricted || outcome === 'ABORTION',
  };
}

export const sortPregnancies = (rows: readonly PregnancyDraft[]): PregnancyDraft[] => [...rows].sort((a, b) => a.year - b.year);
