import { z } from 'zod';
import {
  ADNEXA_LABELS,
  AMNIOTIC_LABELS,
  ENDOMETRIUM_LABELS,
  FREE_FLUID_LABELS,
  MASS_KIND_LABELS,
  NASAL_BONE_LABELS,
  PLACENTA_LABELS,
  PRESENTATION_LABELS,
  SAC_LOCATION_LABELS,
  SURVEY_LABELS,
  SURVEY_STATUS_LABELS,
  ULTRASOUND_KINDS,
  ULTRASOUND_LIMITS,
  ULTRASOUND_LIST_LIMITS,
  UTERUS_POSITION_LABELS,
  type UltrasoundMeasurements,
} from './ultrasound-model';
import { DATING_METHODS } from './pregnancy-episode';

/** Contract siêu âm sản phụ khoa (gói Sản phụ khoa S4, docs/DECISIONS.md #363). Phép tính, nhãn và câu mẫu ở `ultrasound-model.ts`. */
export const ultrasoundKindSchema = z.enum(ULTRASOUND_KINDS);

const L = ULTRASOUND_LIMITS;
const codes = <T extends string>(labels: Record<T, string>) => z.enum(Object.keys(labels) as [T, ...T[]]);
const oneDecimal = (n: number): boolean => Math.abs(n * 10 - Math.round(n * 10)) < 1e-6;
const measure = (range: { min: number; max: number }) => z.number().min(range.min).max(range.max).refine(oneDecimal, 'Chỉ ghi một số lẻ.');
const whole = (range: { min: number; max: number }) => z.number().int().min(range.min).max(range.max);
const note = z.string().trim().max(ULTRASOUND_LIST_LIMITS.note);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const fetusScanSchema = z.object({
  name: z.string().trim().min(1).max(30).nullable(),
  crl: measure(L.crl).nullable(),
  nt: measure(L.nt).nullable(),
  bpd: measure(L.bpd).nullable(),
  hc: measure(L.hc).nullable(),
  ac: measure(L.ac).nullable(),
  fl: measure(L.fl).nullable(),
  efwGram: z.number().int().nullable(),
  heartRate: whole(L.heartRate).nullable(),
  presentation: codes(PRESENTATION_LABELS).nullable(),
  nasalBone: codes(NASAL_BONE_LABELS).nullable(),
  survey: z
    .array(z.object({ part: codes(SURVEY_LABELS), status: codes(SURVEY_STATUS_LABELS), note }))
    .max(Object.keys(SURVEY_LABELS).length)
    .refine((s) => new Set(s.map((x) => x.part)).size === s.length, 'Trùng phần khảo sát.'),
});
const ovarySchema = z.object({ length: measure(L.ovary), width: measure(L.ovary) });
const follicles = z.array(measure(L.follicle)).max(ULTRASOUND_LIST_LIMITS.follicles);

export const ultrasoundMeasurementsSchema: z.ZodType<UltrasoundMeasurements> = z.object({
  kind: ultrasoundKindSchema,
  gestationalDays: z.number().int().min(0).max(330).nullable(),
  dueDate: date.nullable(),
  fetuses: z.array(fetusScanSchema).max(5),
  sac: measure(L.sac).nullable(),
  sacLocation: codes(SAC_LOCATION_LABELS).nullable(),
  adnexa: codes(ADNEXA_LABELS).nullable(),
  placenta: codes(PLACENTA_LABELS).nullable(),
  amniotic: codes(AMNIOTIC_LABELS).nullable(),
  afiCm: measure(L.afiCm).nullable(),
  cervix: measure(L.cervix).nullable(),
  uterusPosition: codes(UTERUS_POSITION_LABELS).nullable(),
  uterusLength: measure(L.uterusLength).nullable(),
  uterusWidth: measure(L.uterusWidth).nullable(),
  uterusDepth: measure(L.uterusDepth).nullable(),
  endometrium: measure(L.endometrium).nullable(),
  rightOvary: ovarySchema.nullable(),
  leftOvary: ovarySchema.nullable(),
  freeFluid: codes(FREE_FLUID_LABELS).nullable(),
  masses: z.array(z.object({ location: note, kind: codes(MASS_KIND_LABELS), length: measure(L.mass), width: measure(L.mass).nullable(), note })).max(ULTRASOUND_LIST_LIMITS.masses),
  cycleStartOn: date.nullable(),
  endometriumPattern: codes(ENDOMETRIUM_LABELS).nullable(),
  rightFollicles: follicles,
  leftFollicles: follicles,
});

/** Một lần siêu âm đã duyệt trước đó. */
export const ultrasoundPreviousSchema = z.object({ itemId: z.string().uuid(), on: date, measurements: ultrasoundMeasurementsSchema });
export type UltrasoundPrevious = z.infer<typeof ultrasoundPreviousSchema>;

/** Thông tin màn nhập kết quả cần để tính tuổi thai, so lần trước, theo dõi nang noãn. */
export const ultrasoundContextSchema = z.object({
  /** Hồ sơ thai kỳ gắn với lượt khám; `null` khi chưa gắn. */
  pregnancy: z
    .object({
      careEpisodeId: z.string().uuid(),
      dueDate: date.nullable(),
      datingMethod: z.enum(DATING_METHODS),
      fetusCount: z.number().int(),
      fetusNames: z.array(z.string()),
      isClosed: z.boolean(),
    })
    .nullable(),
  /** Lần siêu âm thai đã duyệt gần nhất của thai kỳ, trước kết quả này. */
  previous: ultrasoundPreviousSchema.nullable(),
  /** Các lần theo dõi nang noãn đã duyệt của người bệnh, mới nhất trước. */
  follicleScans: z.array(ultrasoundPreviousSchema),
});
export type UltrasoundContext = z.infer<typeof ultrasoundContextSchema>;

export const PREGNANCY_ULTRASOUND_STATUSES = ['ORDERED', 'IN_PROGRESS', 'RESULTED', 'COMPLETED'] as const;
export const pregnancyUltrasoundSchema = z.object({
  itemId: z.string().uuid(),
  encounterId: z.string().uuid(),
  serviceName: z.string(),
  status: z.enum(PREGNANCY_ULTRASOUND_STATUSES),
  /** Ngày siêu âm; chưa làm thì ngày chỉ định. */
  on: date,
  /** Lúc có kết quả; `null` khi chưa duyệt. */
  resultedAt: z.string().nullable(),
  /** Tuổi thai ở ngày siêu âm theo ngày dự sinh ĐANG DÙNG. */
  gestationalDays: z.number().int().nullable(),
  /** Chỉ có khi đã duyệt. */
  measurements: ultrasoundMeasurementsSchema.nullable(),
});
export type PregnancyUltrasound = z.infer<typeof pregnancyUltrasoundSchema>;

/** `GET /paraclinical/imaging/patients/:patientId/care-episodes/:careEpisodeId/ultrasounds`: siêu âm thai của một thai kỳ, mới nhất trước. */
export const pregnancyUltrasoundListResponseSchema = z.object({ fetusCount: z.number().int(), fetusNames: z.array(z.string()), items: z.array(pregnancyUltrasoundSchema) });
export type PregnancyUltrasoundListResponse = z.infer<typeof pregnancyUltrasoundListResponseSchema>;
