import { z } from 'zod';
import { PREGNANCY_EPISODE_LIMITS } from './pregnancy-episode';

/**
 * Phiếu khám thai của MỘT lượt khám (gói Sản phụ khoa S3, docs/DECISIONS.md #362). Cân nặng, huyết áp, chiều cao lấy từ sinh hiệu của lượt, không nhập lại; protein niệu, bề cao
 * tử cung, vòng bụng mẹ điều dưỡng ghi trước ở sinh hiệu, bác sĩ sửa được ở phiếu. "Hoàn tất khám" ký phiếu, sửa sau đó là bản đính chính kèm lý do. `apps/web` chỉ import KIỂU
 * nên khai lại nhãn và phép tính ở `antenatal-view.ts`, `obgyn-drift.spec.ts` giữ hai bản khớp.
 */
export const URINE_PROTEINS = ['NEGATIVE', 'TRACE', 'PLUS_1', 'PLUS_2', 'PLUS_3', 'PLUS_4'] as const;
export type UrineProtein = (typeof URINE_PROTEINS)[number];
export const urineProteinSchema = z.enum(URINE_PROTEINS);
export const URINE_PROTEIN_LABELS: Record<UrineProtein, string> = { NEGATIVE: 'Âm tính', TRACE: 'Vết', PLUS_1: '1+', PLUS_2: '2+', PLUS_3: '3+', PLUS_4: '4+' };

export const EDEMA_LABELS = { NONE: 'Không', LEGS: 'Chi dưới', GENERAL: 'Toàn thân' } as const;
export const ANEMIA_LABELS = { NONE: 'Không', MILD: 'Nhẹ', MARKED: 'Rõ' } as const;
export const PELVIS_LABELS = { NOT_EXAMINED: 'Chưa khám', NORMAL: 'Bình thường', NARROW: 'Hẹp' } as const;
export const FETAL_PRESENTATION_LABELS = { UNKNOWN: 'Chưa xác định', CEPHALIC: 'Đầu', BREECH: 'Mông', TRANSVERSE: 'Ngang' } as const;
export const FETAL_MOVEMENT_LABELS = { NOT_YET: 'Chưa thấy', NORMAL: 'Bình thường', REDUCED: 'Giảm', ABSENT: 'Mất' } as const;
export const BIRTH_PROGNOSIS_LABELS = { NOT_ASSESSED: 'Chưa đánh giá', NORMAL: 'Đẻ thường', RISK: 'Đẻ có nguy cơ' } as const;
export const COUNSELING_LABELS = { DANGER_SIGNS: 'Dấu hiệu nguy hiểm', NUTRITION: 'Dinh dưỡng, sắt và folic', BIRTH_PLACE: 'Nơi sinh' } as const;

const codes = <T extends string>(labels: Record<T, string>) => z.enum(Object.keys(labels) as [T, ...T[]]);

/** Khoảng nhập hợp lệ (chặn gõ nhầm), không phải ngưỡng bình thường. */
export const ANTENATAL_LIMITS = {
  prePregnancyWeightGram: { min: 25_000, max: 200_000 },
  fundalHeightMm: { min: 10, max: 600 },
  abdominalGirthMm: { min: 300, max: 2_000 },
  fetalHeartRate: { min: 30, max: 260 },
  hemoglobinGPerL: { min: 20, max: 250 },
  text: 500,
} as const;
const L = ANTENATAL_LIMITS;
const measure = (range: { min: number; max: number }) => z.number().int().min(range.min).max(range.max);
export const fundalHeightSchema = measure(L.fundalHeightMm);
export const abdominalGirthSchema = measure(L.abdominalGirthMm);
export const prePregnancyWeightSchema = measure(L.prePregnancyWeightGram);

export const antenatalFetusSchema = z.object({
  /** Tên thai lúc khám ("Thai A"); một thai thì `null`. */
  name: z.string().trim().min(1).max(PREGNANCY_EPISODE_LIMITS.fetusName).nullable(),
  heartRate: measure(L.fetalHeartRate).nullable(),
  presentation: codes(FETAL_PRESENTATION_LABELS).nullable(),
  movement: codes(FETAL_MOVEMENT_LABELS).nullable(),
});
export type AntenatalFetus = z.infer<typeof antenatalFetusSchema>;

export const antenatalExamContentSchema = z.object({
  edema: codes(EDEMA_LABELS).nullable(),
  anemia: codes(ANEMIA_LABELS).nullable(),
  urineProtein: urineProteinSchema.nullable(),
  hemoglobinGPerL: measure(L.hemoglobinGPerL).nullable(),
  pelvis: codes(PELVIS_LABELS).nullable(),
  fundalHeightMm: fundalHeightSchema.nullable(),
  abdominalGirthMm: abdominalGirthSchema.nullable(),
  fetuses: z.array(antenatalFetusSchema).min(1).max(PREGNANCY_EPISODE_LIMITS.fetusCount.max),
  counseling: z.array(codes(COUNSELING_LABELS)).max(3),
  counselingNote: z.string().trim().max(L.text),
  conclusion: z.string().trim().max(L.text),
  birthPrognosis: codes(BIRTH_PROGNOSIS_LABELS).nullable(),
  /** Nội dung hẹn; NGÀY hẹn nằm ở "Hẹn tái khám" của lượt khám, không lưu hai nơi. */
  nextVisitNote: z.string().trim().max(L.text),
});
export type AntenatalExamContent = z.infer<typeof antenatalExamContentSchema>;

const writeFields = {
  ...antenatalExamContentSchema.shape,
  /** Lưu ở hồ sơ thai kỳ, dùng cho mọi lần khám. Vắng = giữ nguyên. */
  prePregnancyWeightGram: prePregnancyWeightSchema.nullable().optional(),
  /** Vắng = chưa có phiếu. */
  version: z.number().int().optional(),
};
export const saveAntenatalExamRequestSchema = z.object(writeFields);
export type SaveAntenatalExamRequest = z.infer<typeof saveAntenatalExamRequestSchema>;
export const amendAntenatalExamRequestSchema = z.object({ ...writeFields, amendmentReason: z.string().trim().min(1, 'Nhập lý do đính chính.').max(500) });
export type AmendAntenatalExamRequest = z.infer<typeof amendAntenatalExamRequestSchema>;

/** Số đo của lượt khám lấy từ sinh hiệu, đọc cùng phiếu. */
export const antenatalVitalsSchema = z.object({
  weightGram: z.number().int().nullable(),
  heightMm: z.number().int().nullable(),
  bpSystolic: z.number().int().nullable(),
  bpDiastolic: z.number().int().nullable(),
  pulse: z.number().int().nullable(),
  urineProtein: urineProteinSchema.nullable(),
  fundalHeightMm: z.number().int().nullable(),
  abdominalGirthMm: z.number().int().nullable(),
  measuredAt: z.string(),
  byName: z.string().nullable(),
});
export type AntenatalVitals = z.infer<typeof antenatalVitalsSchema>;

/** Một lần khám thai, đủ cho bảng Diễn biến và biểu đồ. */
export const antenatalVisitSchema = z.object({
  encounterId: z.string().uuid(),
  visitOn: z.string(),
  gestationalDays: z.number().int().nullable(),
  doctorName: z.string().nullable(),
  vitals: antenatalVitalsSchema.nullable(),
  exam: antenatalExamContentSchema.nullable(),
});
export type AntenatalVisit = z.infer<typeof antenatalVisitSchema>;

export const antenatalExamResponseSchema = z.object({
  item: antenatalExamContentSchema
    .extend({ id: z.string().uuid(), signedAt: z.string().nullable(), amendmentReason: z.string().nullable(), version: z.number().int() })
    .nullable(),
  /** Lượt loại Sản phụ khoa, đang gắn hồ sơ thai kỳ. */
  applicable: z.boolean(),
  /** `null` khi lượt chưa gắn hồ sơ thai kỳ. */
  pregnancy: z
    .object({
      careEpisodeId: z.string().uuid(),
      gestationalDays: z.number().int().nullable(),
      fetusCount: z.number().int(),
      fetusNames: z.array(z.string()),
      prePregnancyWeightGram: z.number().int().nullable(),
    })
    .nullable(),
  vitals: antenatalVitalsSchema.nullable(),
  /** Chiều cao đo gần nhất của người bệnh, dùng tính BMI khi lượt này không đo. */
  heightMm: z.number().int().nullable(),
  /** Lần khám thai liền trước trong cùng thai kỳ. */
  previous: antenatalVisitSchema.nullable(),
});
export type AntenatalExamResponse = z.infer<typeof antenatalExamResponseSchema>;

/** `GET /patients/:patientId/care-episodes/:id/antenatal-visits`: mới nhất trước. */
export const antenatalVisitListResponseSchema = z.object({
  items: z.array(antenatalVisitSchema),
  fetusCount: z.number().int(),
  prePregnancyWeightGram: z.number().int().nullable(),
  heightMm: z.number().int().nullable(),
});
export type AntenatalVisitListResponse = z.infer<typeof antenatalVisitListResponseSchema>;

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

export interface AntenatalMeasures {
  gestationalDays: number | null;
  fetusCount: number;
  prePregnancyWeightGram: number | null;
  heightMm: number | null;
  weightGram: number | null;
  bpSystolic: number | null;
  bpDiastolic: number | null;
  urineProtein: UrineProtein | null;
  fundalHeightMm: number | null;
  fetalHeartRates: readonly (number | null)[];
}
export type AntenatalAlertField = 'bloodPressure' | 'urineProtein' | 'weightGain' | 'fundalHeight' | 'fetalHeartRate';
export interface AntenatalAlert {
  field: AntenatalAlertField;
  /** Ghép thành câu ở dải đỏ: "huyết áp 144/92". */
  text: string;
  /** Lý do, hiện ngay dưới ô: "Từ 140/90". */
  hint: string;
}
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

/** Đoạn chữ đổ vào mục "Các bộ phận" của bệnh án in. */
export function formatAntenatalExamText(c: AntenatalExamContent, vitals: Pick<AntenatalVitals, 'urineProtein' | 'fundalHeightMm' | 'abdominalGirthMm'> | null): string {
  const protein = c.urineProtein ?? vitals?.urineProtein ?? null;
  const fundal = c.fundalHeightMm ?? vitals?.fundalHeightMm ?? null;
  const girth = c.abdominalGirthMm ?? vitals?.abdominalGirthMm ?? null;
  const parts = [
    c.edema && `Phù: ${EDEMA_LABELS[c.edema].toLocaleLowerCase('vi-VN')}`,
    c.anemia && `Thiếu máu: ${ANEMIA_LABELS[c.anemia].toLocaleLowerCase('vi-VN')}`,
    c.hemoglobinGPerL !== null && `Huyết sắc tố: ${String(c.hemoglobinGPerL / 10).replace('.', ',')} g/dL`,
    protein && `Protein niệu: ${URINE_PROTEIN_LABELS[protein].toLocaleLowerCase('vi-VN')}`,
    fundal !== null && `Bề cao tử cung: ${cm(fundal)} cm`,
    girth !== null && `Vòng bụng: ${cm(girth)} cm`,
    c.pelvis && `Khung chậu: ${PELVIS_LABELS[c.pelvis].toLocaleLowerCase('vi-VN')}`,
    ...c.fetuses.flatMap((f) => {
      const text = fetusSummary(f);
      return text ? [`${f.name ?? 'Thai'}: ${text}`] : [];
    }),
    c.birthPrognosis && c.birthPrognosis !== 'NOT_ASSESSED' && `Tiên lượng đẻ: ${BIRTH_PROGNOSIS_LABELS[c.birthPrognosis].toLocaleLowerCase('vi-VN')}`,
    c.conclusion && `Kết luận: ${c.conclusion}`,
  ].filter(Boolean);
  return parts.length === 0 ? '' : `Khám thai: ${parts.join('; ')}.`;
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
