import type { ResultTemplateItem, UltrasoundContext } from '@nexamed/shared';
import {
  SURVEY_PARTS,
  ULTRASOUND_FIELDS,
  ULTRASOUND_LIMITS,
  ULTRASOUND_LIST_LIMITS,
  cleanMeasurements,
  decimal,
  emptyFetus,
  emptyMeasurements,
  fillTemplate,
  hasTokens,
  isObstetricKind,
  type FetusScan,
  type MassFinding,
  type OvarySize,
  type SurveyPart,
  type UltrasoundKind,
  type UltrasoundMeasurements,
} from './ultrasound-model';

/** Bản đang nhập của số đo siêu âm (gói Sản phụ khoa S4, docs/DECISIONS.md #363): số để dạng chữ như người dùng gõ. Giữ ô của mọi loại mẫu nên đổi mẫu không mất số đã nhập. */
export type FetusNumber = 'crl' | 'nt' | 'bpd' | 'hc' | 'ac' | 'fl' | 'heartRate';
export type SharedNumber = 'sac' | 'afiCm' | 'cervix' | 'uterusLength' | 'uterusWidth' | 'uterusDepth' | 'endometrium';
export type SharedCode = 'sacLocation' | 'adnexa' | 'placenta' | 'amniotic' | 'uterusPosition' | 'freeFluid' | 'endometriumPattern';
type SharedText = 'rightOvary' | 'leftOvary' | 'rightFollicles' | 'leftFollicles' | 'cycleStartOn';
const FETUS_NUMBERS: readonly FetusNumber[] = ['crl', 'nt', 'bpd', 'hc', 'ac', 'fl', 'heartRate'];
const SHARED_NUMBERS: readonly SharedNumber[] = ['sac', 'afiCm', 'cervix', 'uterusLength', 'uterusWidth', 'uterusDepth', 'endometrium'];
const SHARED_CODES: readonly SharedCode[] = ['sacLocation', 'adnexa', 'placenta', 'amniotic', 'uterusPosition', 'freeFluid', 'endometriumPattern'];

export interface FetusDraft extends Record<FetusNumber, string> {
  name: string | null;
  presentation: string;
  nasalBone: string;
  survey: Record<SurveyPart, { status: string; note: string }>;
}
export interface MassDraft {
  location: string;
  kind: string;
  size: string;
  note: string;
}
export interface ScanDraft extends Record<SharedNumber | SharedCode | SharedText, string> {
  kind: UltrasoundKind;
  fetuses: FetusDraft[];
  masses: MassDraft[];
}

const text = (n: number | null): string => (n === null ? '' : decimal(n));
const sizeText = (o: { length: number; width: number | null } | null): string => (o === null ? '' : `${decimal(o.length)}${o.width === null ? '' : ` x ${decimal(o.width)}`}`);
const pick = <K extends string>(keys: readonly K[], from: (key: K) => string): Record<K, string> => Object.fromEntries(keys.map((key) => [key, from(key)])) as Record<K, string>;

const fetusDraft = (f: FetusScan): FetusDraft => ({
  ...pick(FETUS_NUMBERS, (key) => text(f[key])),
  name: f.name,
  presentation: f.presentation ?? '',
  nasalBone: f.nasalBone ?? '',
  survey: Object.fromEntries(SURVEY_PARTS.map((part) => [part, { status: '', note: '', ...f.survey.find((s) => s.part === part) }])) as FetusDraft['survey'],
});

export function scanDraft(m: UltrasoundMeasurements): ScanDraft {
  return {
    ...pick(SHARED_NUMBERS, (key) => text(m[key])),
    ...pick(SHARED_CODES, (key) => m[key] ?? ''),
    kind: m.kind,
    fetuses: (m.fetuses.length > 0 ? m.fetuses : [emptyFetus()]).map(fetusDraft),
    masses: m.masses.map((x) => ({ location: x.location, kind: x.kind, size: sizeText(x), note: x.note })),
    rightOvary: sizeText(m.rightOvary),
    leftOvary: sizeText(m.leftOvary),
    rightFollicles: m.rightFollicles.map(decimal).join(', '),
    leftFollicles: m.leftFollicles.map(decimal).join(', '),
    cycleStartOn: m.cycleStartOn ?? '',
  };
}

/** Tên từng thai của hồ sơ; một thai hoặc chưa gắn hồ sơ thì một dòng không tên. */
export const fetusNamesOf = (pregnancy: UltrasoundContext['pregnancy'] | undefined): (string | null)[] =>
  pregnancy && pregnancy.fetusCount > 1 ? Array.from({ length: pregnancy.fetusCount }, (_, i) => pregnancy.fetusNames[i] ?? `Thai ${i + 1}`) : [null];
export const emptyScanDraft = (kind: UltrasoundKind, names: readonly (string | null)[]): ScanDraft => scanDraft(emptyMeasurements(kind, isObstetricKind(kind) ? names.map((name) => emptyFetus(name)) : [emptyFetus()]));

/* ---------- Đọc chữ đã gõ ---------- */

/** `null` = để trống, `NaN` = sai. Nhận dấu phẩy hoặc chấm, một số lẻ. */
export function parseNumber(raw: string): number | null {
  const s = raw.trim().replace(',', '.');
  if (s === '') return null;
  return /^\d+(\.\d)?$/.test(s) ? Number(s) : Number.NaN;
}
/** "30 x 18"; `null` = để trống, `'INVALID'` = sai. */
export function parseSize(raw: string): { length: number; width: number | null } | null | 'INVALID' {
  if (raw.trim() === '') return null;
  const parts = raw.trim().split(/\s*[x×*]\s*/i).map(parseNumber);
  const [length, width = null] = parts;
  return parts.length > 2 || parts.some((n) => n === null || Number.isNaN(n)) ? 'INVALID' : { length: length!, width };
}
/** "19, 12" hoặc "19 12"; "9,5" là một nang 9,5 mm. */
export function parseSizes(raw: string): number[] | 'INVALID' {
  const parts = raw.trim().split(/[;\s]+|,\s+/).map((s) => s.replace(/,$/, '')).filter(Boolean).map(parseNumber);
  return parts.some((n) => n === null || Number.isNaN(n)) ? 'INVALID' : (parts as number[]);
}

const L = ULTRASOUND_LIMITS;
type Range = { min: number; max: number };
const inside = (n: number, r: Range): boolean => n >= r.min && n <= r.max;
const rangeText = (r: Range, unit: string): string => `Từ ${decimal(r.min)} đến ${decimal(r.max)} ${unit}, một số lẻ.`;
function numberError(raw: string, range: Range, unit: string, whole = false): string | null {
  const n = parseNumber(raw);
  if (n === null || (!Number.isNaN(n) && inside(n, range) && (!whole || Number.isInteger(n)))) return null;
  return whole ? `Từ ${range.min} đến ${range.max}, số nguyên.` : rangeText(range, unit);
}

/** Lỗi theo khoá ô: `fetus.0.bpd`, `endometrium`, `mass.0.size`. Chỉ xét ô của loại mẫu đang chọn. */
export function scanErrors(d: ScanDraft): Record<string, string> {
  const { fetus, shared } = ULTRASOUND_FIELDS[d.kind];
  const errors: Record<string, string> = {};
  const put = (key: string, message: string | null) => message && (errors[key] = message);
  if (isObstetricKind(d.kind)) {
    d.fetuses.forEach((f, i) => {
      for (const key of FETUS_NUMBERS) if (fetus.includes(key)) put(`fetus.${i}.${key}`, numberError(f[key], L[key], 'mm', key === 'heartRate'));
      if (fetus.includes('survey')) for (const part of SURVEY_PARTS) put(`fetus.${i}.survey.${part}`, f.survey[part].status === '' && f.survey[part].note.trim() !== '' ? 'Chọn kết quả.' : null);
    });
  }
  for (const key of SHARED_NUMBERS) if (shared.includes(key)) put(key, numberError(d[key], L[key], key === 'afiCm' ? 'cm' : 'mm'));
  for (const key of ['rightOvary', 'leftOvary'] as const) {
    const size = shared.includes(key) ? parseSize(d[key]) : null;
    if (size !== null && (size === 'INVALID' || size.width === null || !inside(size.length, L.ovary) || !inside(size.width, L.ovary))) put(key, 'Ghi dài x rộng, ví dụ 30 x 18.');
  }
  for (const key of ['rightFollicles', 'leftFollicles'] as const) {
    const sizes = shared.includes(key) ? parseSizes(d[key]) : [];
    if (sizes === 'INVALID' || sizes.some((n) => !inside(n, L.follicle))) put(key, 'Ghi từng nang, ví dụ 19, 12.');
    else if (sizes.length > ULTRASOUND_LIST_LIMITS.follicles) put(key, `Tối đa ${ULTRASOUND_LIST_LIMITS.follicles} nang.`);
  }
  if (shared.includes('masses')) {
    d.masses.forEach((x, i) => {
      if (x.kind === '') put(`mass.${i}.kind`, 'Chọn loại.');
      const size = parseSize(x.size);
      if (size === null || size === 'INVALID' || !inside(size.length, L.mass) || (size.width !== null && !inside(size.width, L.mass))) put(`mass.${i}.size`, 'Ví dụ 28 x 24.');
    });
  }
  return errors;
}

export interface ScanContext {
  dueDate: string | null;
  /** Ngày siêu âm. */
  on: string;
}
const DAY_MS = 86_400_000;
/** Cùng khoảng máy chủ nhận: 0 đến 330 ngày. */
export function gestationalDaysAt({ dueDate, on }: ScanContext): number | null {
  if (dueDate === null || on === '') return null;
  const days = 280 - Math.round((Date.parse(`${dueDate}T00:00:00Z`) - Date.parse(`${on}T00:00:00Z`)) / DAY_MS);
  return Number.isNaN(days) || days < 0 || days > 330 ? null : days;
}

/** Số đo để tính, vẽ và gửi đi; ô gõ sai coi như trống (đã báo đỏ và chặn lưu). */
export function measurementsOf(d: ScanDraft, context: ScanContext): UltrasoundMeasurements {
  const number = (raw: string): number | null => {
    const n = parseNumber(raw);
    return n === null || Number.isNaN(n) ? null : n;
  };
  const code = <T>(v: string): T => (v === '' ? null : v) as T;
  const ovary = (raw: string): OvarySize | null => {
    const size = parseSize(raw);
    return size === null || size === 'INVALID' || size.width === null ? null : { length: size.length, width: size.width };
  };
  const sizes = (raw: string): number[] => {
    const list = parseSizes(raw);
    return list === 'INVALID' ? [] : list;
  };
  const m: UltrasoundMeasurements = {
    ...emptyMeasurements(d.kind),
    ...(Object.fromEntries(SHARED_NUMBERS.map((key) => [key, number(d[key])])) as Record<SharedNumber, number | null>),
    ...(Object.fromEntries(SHARED_CODES.map((key) => [key, code(d[key])])) as Pick<UltrasoundMeasurements, SharedCode>),
    gestationalDays: gestationalDaysAt(context),
    dueDate: context.dueDate,
    fetuses: d.fetuses.map((f) => ({
      ...emptyFetus(f.name),
      ...(Object.fromEntries(FETUS_NUMBERS.map((key) => [key, number(f[key])])) as Record<FetusNumber, number | null>),
      presentation: code(f.presentation),
      nasalBone: code(f.nasalBone),
      survey: SURVEY_PARTS.flatMap((part) => (f.survey[part].status === '' ? [] : [{ part, status: f.survey[part].status as 'NORMAL', note: f.survey[part].note.trim() }])),
    })),
    rightOvary: ovary(d.rightOvary),
    leftOvary: ovary(d.leftOvary),
    masses: d.masses.flatMap((x): MassFinding[] => {
      const size = parseSize(x.size);
      return x.kind === '' || size === null || size === 'INVALID' ? [] : [{ location: x.location.trim(), kind: x.kind as MassFinding['kind'], ...size, note: x.note.trim() }];
    }),
    cycleStartOn: d.cycleStartOn || null,
    rightFollicles: sizes(d.rightFollicles),
    leftFollicles: sizes(d.leftFollicles),
  };
  return cleanMeasurements(m);
}

/* ---------- Chữ theo mẫu ---------- */

/** Phần chữ và số đo của một dịch vụ đang nhập. `…Source` là câu mẫu còn tự cập nhật theo số; sửa tay thì về `null`. */
export interface ReportDraft {
  templateId: string;
  scan: ScanDraft | null;
  description: string;
  descriptionSource: string | null;
  conclusion: string;
  conclusionSource: string | null;
}
type Template = Pick<ResultTemplateItem, 'id' | 'measureKind' | 'isDefault' | 'descriptionText' | 'conclusionText'>;

export const reportTexts = (d: ReportDraft, m: UltrasoundMeasurements | null): { description: string; conclusion: string } => ({
  description: m && !ULTRASOUND_FIELDS[m.kind].description ? '' : m && d.descriptionSource !== null ? fillTemplate(d.descriptionSource, m) : d.description,
  conclusion: m && d.conclusionSource !== null ? fillTemplate(d.conclusionSource, m) : d.conclusion,
});

/** Chọn mẫu: đổi bộ ô số, giữ số đã nhập, thay câu bằng câu của mẫu. */
export function applyTemplate(d: ReportDraft, t: Template, names: readonly (string | null)[]): ReportDraft {
  if (t.measureKind === null) return { ...d, templateId: t.id, scan: null, description: t.descriptionText ?? d.description, descriptionSource: null, conclusion: t.conclusionText ?? d.conclusion, conclusionSource: null };
  return {
    templateId: t.id,
    scan: d.scan ? { ...d.scan, kind: t.measureKind } : emptyScanDraft(t.measureKind, names),
    description: '',
    descriptionSource: t.descriptionText ?? '',
    conclusion: '',
    conclusionSource: t.conclusionText ?? '',
  };
}

/** Mẫu tự dùng khi mở phiếu trống: mẫu mặc định, hoặc mẫu có ô số duy nhất của dịch vụ. */
export function initialTemplate<T extends Template>(templates: readonly T[]): T | null {
  const measured = templates.filter((t) => t.measureKind !== null);
  return measured.find((t) => t.isDefault) ?? (measured.length === 1 ? measured[0]! : null);
}

/** Mở lại bản đã lưu: câu còn nguyên như mẫu thì tiếp tục tự cập nhật theo số, câu đã sửa tay thì giữ. */
export function adoptTemplate(d: ReportDraft, saved: UltrasoundMeasurements, templates: readonly Template[]): ReportDraft {
  const matches = (source: string | null, current: string): boolean => source !== null && current !== '' && hasTokens(source) && fillTemplate(source, saved).trim() === current.trim();
  const same = templates.filter((t) => t.measureKind === saved.kind);
  const t = same.find((x) => matches(x.conclusionText, d.conclusion)) ?? same.find((x) => matches(x.descriptionText, d.description)) ?? same[0];
  if (!t) return d;
  return { ...d, templateId: t.id, descriptionSource: matches(t.descriptionText, d.description) ? t.descriptionText : null, conclusionSource: matches(t.conclusionText, d.conclusion) ? t.conclusionText : null };
}
