import type { AntenatalAlert, AntenatalExamContent, AntenatalExamResponse, AntenatalFetus, AntenatalMeasures, AntenatalVisit, AntenatalVitals, UrineProtein } from '@nexamed/shared';
import { formatDay, formatGestationalAge } from '../care-episode/pregnancy-view';

/**
 * Mô hình thuần của phiếu khám thai (gói Sản phụ khoa S3, docs/DECISIONS.md #362). Web chỉ import KIỂU từ `@nexamed/shared` nên nhãn, ngưỡng và phép tính khai lại ở nửa đầu
 * tệp; `obgyn-drift.spec.ts` ở API giữ hai bản khớp.
 */
export const URINE_PROTEIN_LABELS: Record<UrineProtein, string> = { NEGATIVE: 'Âm tính', TRACE: 'Vết', PLUS_1: '1+', PLUS_2: '2+', PLUS_3: '3+', PLUS_4: '4+' };
export const EDEMA_LABELS = { NONE: 'Không', LEGS: 'Chi dưới', GENERAL: 'Toàn thân' } as const;
export const ANEMIA_LABELS = { NONE: 'Không', MILD: 'Nhẹ', MARKED: 'Rõ' } as const;
export const PELVIS_LABELS = { NOT_EXAMINED: 'Chưa khám', NORMAL: 'Bình thường', NARROW: 'Hẹp' } as const;
export const FETAL_PRESENTATION_LABELS = { UNKNOWN: 'Chưa xác định', CEPHALIC: 'Đầu', BREECH: 'Mông', TRANSVERSE: 'Ngang' } as const;
export const FETAL_MOVEMENT_LABELS = { NOT_YET: 'Chưa thấy', NORMAL: 'Bình thường', REDUCED: 'Giảm', ABSENT: 'Mất' } as const;
export const BIRTH_PROGNOSIS_LABELS = { NOT_ASSESSED: 'Chưa đánh giá', NORMAL: 'Đẻ thường', RISK: 'Đẻ có nguy cơ' } as const;
export const COUNSELING_LABELS = { DANGER_SIGNS: 'Dấu hiệu nguy hiểm', NUTRITION: 'Dinh dưỡng, sắt và folic', BIRTH_PLACE: 'Nơi sinh' } as const;

export const ANTENATAL_LIMITS = {
  prePregnancyWeightGram: { min: 25_000, max: 200_000 },
  fundalHeightMm: { min: 10, max: 600 },
  abdominalGirthMm: { min: 300, max: 2_000 },
  fetalHeartRate: { min: 30, max: 260 },
  hemoglobinGPerL: { min: 20, max: 250 },
  text: 500,
} as const;

/** Phiếu chưa có thông tin nào. Tên thai không tính là thông tin. */
export function isEmptyAntenatalExam(c: AntenatalExamContent): boolean {
  const { fetuses, counseling, counselingNote, conclusion, nextVisitNote, ...rest } = c;
  return (
    Object.values(rest).every((v) => v === null) &&
    counseling.length === 0 &&
    [counselingNote, conclusion, nextVisitNote].every((t) => t.trim() === '') &&
    fetuses.every((f) => f.heartRate === null && f.presentation === null && f.movement === null)
  );
}

/** BMI làm tròn một số lẻ, đúng số hiện trên màn hình; `null` khi thiếu số đo. */
export function bmiOf(weightGram: number | null, heightMm: number | null): number | null {
  if (!weightGram || !heightMm) return null;
  return Math.round((weightGram / 1000 / (heightMm / 1000) ** 2) * 10) / 10;
}

/** Tổng mức tăng cân nên có của MỘT thai theo BMI trước mang thai, tính bằng gram (Quyết định 1139/QĐ-BYT, ngưỡng BMI IDI & WPRO). */
export function recommendedGainGram(bmi: number): { min: number; max: number } {
  if (bmi < 18.5) return { min: 12_500, max: 18_000 };
  if (bmi < 23) return { min: 11_500, max: 16_000 };
  if (bmi < 25) return { min: 7_000, max: 11_500 };
  return { min: 5_000, max: 9_000 };
}

const FIRST_TRIMESTER_DAYS = 13 * 7;
const TERM_DAYS_FOR_GAIN = 40 * 7;
/** Khoảng tăng cân nên có ở một tuổi thai: 0,5 đến 2 kg tới tuần 13 rồi tăng đều tới tổng cả thai kỳ ở tuần 40 (IOM). */
export function gainBandGram(gestationalDays: number, total: { min: number; max: number }): { min: number; max: number } {
  const days = Math.min(Math.max(gestationalDays, 0), TERM_DAYS_FOR_GAIN);
  const at = (early: number, end: number) =>
    Math.round(days <= FIRST_TRIMESTER_DAYS ? (early * days) / FIRST_TRIMESTER_DAYS : early + ((end - early) * (days - FIRST_TRIMESTER_DAYS)) / (TERM_DAYS_FOR_GAIN - FIRST_TRIMESTER_DAYS));
  return { min: at(500, total.min), max: at(2_000, total.max) };
}

/** Bề cao tử cung theo tuổi thai, chỉ dùng từ tuần 20 đến 36: số xăng-ti-mét bằng số tuần, lệch 3 cm. */
export function fundalHeightBandMm(gestationalDays: number): { min: number; max: number } | null {
  if (gestationalDays < 20 * 7 || gestationalDays >= 37 * 7) return null;
  const expected = Math.round((gestationalDays / 7) * 10);
  return { min: expected - 30, max: expected + 30 };
}

/** Ngưỡng cảnh báo. Chờ bác sĩ sản thẩm định. */
export const ANTENATAL_ALERT_THRESHOLDS = { bpSystolic: 140, bpDiastolic: 90, fetalHeartRateMin: 110, fetalHeartRateMax: 160 } as const;
const kg = (gram: number): string => (gram / 1000).toFixed(1).replace('.', ',');
const cm = (mm: number): string => String(Math.round(mm) / 10).replace('.', ',');

/** Chỉ số bất thường của một lần khám: chỉ để hiện đỏ, không chặn lưu hay ký. Đa thai không xét tăng cân và bề cao tử cung vì mức khuyến nghị dành cho một thai. */
export function antenatalAlerts(m: AntenatalMeasures): AntenatalAlert[] {
  const T = ANTENATAL_ALERT_THRESHOLDS;
  const alerts: AntenatalAlert[] = [];
  if ((m.bpSystolic ?? 0) >= T.bpSystolic || (m.bpDiastolic ?? 0) >= T.bpDiastolic) {
    alerts.push({ field: 'bloodPressure', text: `huyết áp ${m.bpSystolic ?? '?'}/${m.bpDiastolic ?? '?'}`, hint: `Từ ${T.bpSystolic}/${T.bpDiastolic}` });
  }
  if (m.urineProtein !== null && m.urineProtein !== 'NEGATIVE' && m.urineProtein !== 'TRACE') {
    alerts.push({ field: 'urineProtein', text: `protein niệu ${URINE_PROTEIN_LABELS[m.urineProtein]}`, hint: 'Dương tính' });
  }
  if (m.fetusCount === 1 && m.gestationalDays !== null) {
    const bmi = bmiOf(m.prePregnancyWeightGram, m.heightMm);
    if (bmi !== null && m.weightGram !== null) {
      const gain = m.weightGram - m.prePregnancyWeightGram!;
      const band = gainBandGram(m.gestationalDays, recommendedGainGram(bmi));
      const week = Math.floor(m.gestationalDays / 7);
      if (gain > band.max) alerts.push({ field: 'weightGain', text: 'tăng cân vượt mức khuyến nghị', hint: `Trên mức ${kg(band.max)} kg ở tuần ${week}` });
      else if (gain < band.min) alerts.push({ field: 'weightGain', text: 'tăng cân dưới mức khuyến nghị', hint: `Dưới mức ${kg(band.min)} kg ở tuần ${week}` });
    }
    const height = fundalHeightBandMm(m.gestationalDays);
    if (height && m.fundalHeightMm !== null && (m.fundalHeightMm < height.min || m.fundalHeightMm > height.max)) {
      alerts.push({ field: 'fundalHeight', text: `bề cao tử cung ${cm(m.fundalHeightMm)} cm`, hint: `Theo tuần thai ${cm(height.min)} đến ${cm(height.max)} cm` });
    }
  }
  const rates = m.fetalHeartRates.filter((r): r is number => r !== null && (r < T.fetalHeartRateMin || r > T.fetalHeartRateMax));
  if (rates.length > 0) alerts.push({ field: 'fetalHeartRate', text: `tim thai ${rates.join(', ')}`, hint: `Ngoài ${T.fetalHeartRateMin} đến ${T.fetalHeartRateMax}` });
  return alerts;
}

/** "tim thai 148 lần/phút, ngôi đầu, cử động bình thường"; chưa ghi gì thì rỗng. */
export function fetusSummary(f: AntenatalFetus): string {
  return [
    f.heartRate !== null && `tim thai ${f.heartRate} lần/phút`,
    f.presentation && (f.presentation === 'UNKNOWN' ? 'ngôi chưa xác định' : `ngôi ${FETAL_PRESENTATION_LABELS[f.presentation].toLocaleLowerCase('vi-VN')}`),
    f.movement && `cử động ${FETAL_MOVEMENT_LABELS[f.movement].toLocaleLowerCase('vi-VN')}`,
  ]
    .filter(Boolean)
    .join(', ');
}

/** Bản đang soạn: số để dạng chữ như người dùng gõ. */
export interface AntenatalDraft {
  edema: string;
  anemia: string;
  urineProtein: string;
  hemoglobin: string;
  pelvis: string;
  fundalHeight: string;
  abdominalGirth: string;
  fetuses: { name: string | null; heartRate: string; presentation: string; movement: string }[];
  counseling: AntenatalExamContent['counseling'];
  counselingNote: string;
  conclusion: string;
  birthPrognosis: string;
  nextVisitNote: string;
  prePregnancyWeight: string;
}

/** Chia rồi viết kiểu Việt: 568 với 10 thành "56,8". */
export const decimalText = (value: number | null | undefined, divisor: number): string => (value == null ? '' : String(value / divisor).replace('.', ','));
/** Đọc số thập phân (dấu phẩy hoặc chấm) rồi nhân ra đơn vị lưu; rỗng là `null`, sai là `NaN`. */
export function parseMeasure(raw: string, factor: number): number | null {
  const text = raw.trim().replace(',', '.');
  if (text === '') return null;
  return /^\d+(\.\d+)?$/.test(text) ? Math.round(Number(text) * factor) : Number.NaN;
}

/** Phiếu mới: số điều dưỡng ghi ở sinh hiệu được điền sẵn, bác sĩ không gõ lại. */
export function antenatalDraft({ item, vitals, pregnancy }: Pick<AntenatalExamResponse, 'item' | 'vitals' | 'pregnancy'>): AntenatalDraft {
  const count = pregnancy?.fetusCount ?? 1;
  return {
    edema: item?.edema ?? '',
    anemia: item?.anemia ?? '',
    urineProtein: item?.urineProtein ?? vitals?.urineProtein ?? '',
    hemoglobin: decimalText(item?.hemoglobinGPerL, 10),
    pelvis: item?.pelvis ?? '',
    fundalHeight: decimalText(item?.fundalHeightMm ?? vitals?.fundalHeightMm, 10),
    abdominalGirth: decimalText(item?.abdominalGirthMm ?? vitals?.abdominalGirthMm, 10),
    fetuses: Array.from({ length: count }, (_, i) => {
      const f = item?.fetuses[i];
      return { name: count > 1 ? (pregnancy?.fetusNames[i] ?? `Thai ${i + 1}`) : null, heartRate: f?.heartRate == null ? '' : String(f.heartRate), presentation: f?.presentation ?? '', movement: f?.movement ?? '' };
    }),
    counseling: item?.counseling ?? [],
    counselingNote: item?.counselingNote ?? '',
    conclusion: item?.conclusion ?? '',
    birthPrognosis: item?.birthPrognosis ?? '',
    nextVisitNote: item?.nextVisitNote ?? '',
    prePregnancyWeight: decimalText(pregnancy?.prePregnancyWeightGram, 1000),
  };
}

export function contentFromDraft(d: AntenatalDraft): AntenatalExamContent {
  const code = <T,>(v: string): T | null => (v === '' ? null : (v as T));
  return {
    edema: code(d.edema),
    anemia: code(d.anemia),
    urineProtein: code(d.urineProtein),
    hemoglobinGPerL: parseMeasure(d.hemoglobin, 10),
    pelvis: code(d.pelvis),
    fundalHeightMm: parseMeasure(d.fundalHeight, 10),
    abdominalGirthMm: parseMeasure(d.abdominalGirth, 10),
    fetuses: d.fetuses.map((f) => ({ name: f.name, heartRate: parseMeasure(f.heartRate, 1), presentation: code(f.presentation), movement: code(f.movement) })),
    counseling: d.counseling,
    counselingNote: d.counselingNote.trim(),
    conclusion: d.conclusion.trim(),
    birthPrognosis: code(d.birthPrognosis),
    nextVisitNote: d.nextVisitNote.trim(),
  };
}

const L = ANTENATAL_LIMITS;
const outside = (n: number | null, range: { min: number; max: number }): boolean => n !== null && (Number.isNaN(n) || n < range.min || n > range.max);
const rangeText = (range: { min: number; max: number }, divisor: number, unit: string): string => `Từ ${decimalText(range.min, divisor)} đến ${decimalText(range.max, divisor)} ${unit}.`;

export interface AntenatalFieldErrors {
  prePregnancyWeight?: string;
  hemoglobin?: string;
  fundalHeight?: string;
  abdominalGirth?: string;
  /** Theo thứ tự thai; ô đúng là `undefined`. */
  heartRates: (string | undefined)[];
}
export function validateAntenatal(d: AntenatalDraft): AntenatalFieldErrors {
  const check = (raw: string, factor: number, range: { min: number; max: number }, unit: string) => (outside(parseMeasure(raw, factor), range) ? rangeText(range, factor, unit) : undefined);
  return {
    prePregnancyWeight: check(d.prePregnancyWeight, 1000, L.prePregnancyWeightGram, 'kg'),
    hemoglobin: check(d.hemoglobin, 10, L.hemoglobinGPerL, 'g/dL'),
    fundalHeight: check(d.fundalHeight, 10, L.fundalHeightMm, 'cm'),
    abdominalGirth: check(d.abdominalGirth, 10, L.abdominalGirthMm, 'cm'),
    heartRates: d.fetuses.map((f) => check(f.heartRate, 1, L.fetalHeartRate, 'lần/phút')),
  };
}
export const hasAntenatalErrors = ({ heartRates, ...rest }: AntenatalFieldErrors): boolean => [...Object.values(rest), ...heartRates].some((e) => e !== undefined);

const valid = (n: number | null): number | null => (n === null || Number.isNaN(n) ? null : n);

interface MeasureContext {
  gestationalDays: number | null;
  fetusCount: number;
  prePregnancyWeightGram: number | null;
  heightMm: number | null;
}
/** Gộp phiếu với sinh hiệu: số ở phiếu thắng, thiếu thì lấy số điều dưỡng ghi. */
export function measuresOf(exam: AntenatalExamContent | null, vitals: AntenatalVitals | null, context: MeasureContext): AntenatalMeasures {
  return {
    ...context,
    weightGram: vitals?.weightGram ?? null,
    bpSystolic: vitals?.bpSystolic ?? null,
    bpDiastolic: vitals?.bpDiastolic ?? null,
    urineProtein: exam?.urineProtein ?? vitals?.urineProtein ?? null,
    fundalHeightMm: valid(exam?.fundalHeightMm ?? null) ?? vitals?.fundalHeightMm ?? null,
    fetalHeartRates: (exam?.fetuses ?? []).map((f) => valid(f.heartRate)),
  };
}

/** "Huyết áp 144/92, protein niệu 1+. Xem lại mức nguy cơ thai kỳ." */
export function alertSentence(alerts: readonly AntenatalAlert[]): string {
  const text = alerts.map((a) => a.text).join(', ');
  return `${text.charAt(0).toLocaleUpperCase('vi-VN')}${text.slice(1)}. Xem lại mức nguy cơ thai kỳ.`;
}

export const bloodPressureText = (v: Pick<AntenatalVitals, 'bpSystolic' | 'bpDiastolic'> | null): string => (v?.bpSystolic == null || v.bpDiastolic == null ? '' : `${v.bpSystolic}/${v.bpDiastolic}`);

/** "56,8 kg, tăng 2,8 kg". */
export function weightText(weightGram: number | null | undefined, prePregnancyWeightGram: number | null): string {
  if (weightGram == null) return '';
  const now = `${kg(weightGram)} kg`;
  if (prePregnancyWeightGram === null) return now;
  const gain = weightGram - prePregnancyWeightGram;
  return `${now}, ${gain < 0 ? 'giảm' : 'tăng'} ${kg(Math.abs(gain))} kg`;
}

/** Câu dưới ô cân nặng trước mang thai: "BMI trước mang thai 22,2. Cả thai kỳ nên tăng 11,5 đến 16 kg." Đa thai chỉ nói BMI. */
export function gainAdvice(prePregnancyWeightGram: number | null, heightMm: number | null, fetusCount: number): string | null {
  const bmi = bmiOf(prePregnancyWeightGram, heightMm);
  if (bmi === null) return null;
  const text = `BMI trước mang thai ${String(bmi).replace('.', ',')}.`;
  if (fetusCount !== 1) return text;
  const { min, max } = recommendedGainGram(bmi);
  return `${text} Cả thai kỳ nên tăng ${decimalText(min, 1000)} đến ${decimalText(max, 1000)} kg.`;
}

const joinFetuses = (exam: AntenatalExamContent, pick: (f: AntenatalFetus) => string): string =>
  exam.fetuses
    .flatMap((f) => {
      const text = pick(f);
      return text === '' ? [] : [f.name ? `${f.name} ${text}` : text];
    })
    .join(', ');
export const heartRateText = (exam: AntenatalExamContent | null): string => (exam ? joinFetuses(exam, (f) => (f.heartRate === null ? '' : String(f.heartRate))) : '');
export const presentationText = (exam: AntenatalExamContent | null): string => (exam ? joinFetuses(exam, (f) => (f.presentation === null ? '' : FETAL_PRESENTATION_LABELS[f.presentation])) : '');
const movementText = (exam: AntenatalExamContent): string => joinFetuses(exam, (f) => (f.movement === null ? '' : FETAL_MOVEMENT_LABELS[f.movement]));

export interface AntenatalRow {
  label: string;
  value: string;
  alert: boolean;
}
/** Các dòng đã ghi của một lần khám, ô trống thì bỏ; dòng bất thường có `alert`. */
export function antenatalRows(exam: AntenatalExamContent | null, vitals: AntenatalVitals | null, context: MeasureContext): AntenatalRow[] {
  const m = measuresOf(exam, vitals, context);
  const alerts = new Set(antenatalAlerts(m).map((a) => a.field));
  const bp = bloodPressureText(vitals);
  const girth = exam?.abdominalGirthMm ?? vitals?.abdominalGirthMm ?? null;
  const rate = heartRateText(exam);
  const rows: [string, string, boolean?][] = [
    ['Cân nặng', weightText(m.weightGram, context.prePregnancyWeightGram), alerts.has('weightGain')],
    ['Huyết áp', bp && `${bp} mmHg`, alerts.has('bloodPressure')],
    ['Phù', exam?.edema ? EDEMA_LABELS[exam.edema] : ''],
    ['Thiếu máu', exam?.anemia ? ANEMIA_LABELS[exam.anemia] : ''],
    ['Huyết sắc tố', exam?.hemoglobinGPerL == null ? '' : `${decimalText(exam.hemoglobinGPerL, 10)} g/dL`],
    ['Protein niệu', m.urineProtein ? URINE_PROTEIN_LABELS[m.urineProtein] : '', alerts.has('urineProtein')],
    ['Khung chậu', exam?.pelvis ? PELVIS_LABELS[exam.pelvis] : ''],
    ['Bề cao tử cung', m.fundalHeightMm === null ? '' : `${cm(m.fundalHeightMm)} cm`, alerts.has('fundalHeight')],
    ['Vòng bụng mẹ', girth === null ? '' : `${cm(girth)} cm`],
    ['Tim thai', rate && `${rate} lần/phút`, alerts.has('fetalHeartRate')],
    ['Ngôi thai', presentationText(exam)],
    ['Cử động thai', exam ? movementText(exam) : ''],
    ['Đã tư vấn', exam ? [...exam.counseling.map((c) => COUNSELING_LABELS[c]), exam.counselingNote].filter(Boolean).join(', ') : ''],
    ['Tiên lượng đẻ', exam?.birthPrognosis ? BIRTH_PROGNOSIS_LABELS[exam.birthPrognosis] : ''],
    ['Kết luận', exam?.conclusion ?? ''],
    ['Nội dung hẹn', exam?.nextVisitNote ?? ''],
  ];
  return rows.filter(([, value]) => value !== '').map(([label, value, alert = false]) => ({ label, value, alert }));
}

/** "16/11/2026, thai 10 tuần 5 ngày". */
export const visitTitle = (v: Pick<AntenatalVisit, 'visitOn' | 'gestationalDays'>): string => `${formatDay(v.visitOn)}${v.gestationalDays === null ? '' : `, thai ${formatGestationalAge(v.gestationalDays)}`}`;
