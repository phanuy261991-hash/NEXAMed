/**
 * Mô hình thuần của siêu âm sản phụ khoa (gói Sản phụ khoa S4, docs/DECISIONS.md #363): ô số từng loại mẫu, đường chuẩn WHO, cân nặng ước tính, tuổi thai theo chiều dài đầu mông,
 * chữ chỉ giới tính thai, câu mẫu tự điền số. `apps/web` chỉ import KIỂU từ `@nexamed/shared` nên có một bản GIỐNG TỪNG CHỮ ở `apps/web/src/features/ultrasound/ultrasound-model.ts`;
 * `obgyn-drift.spec.ts` so hai tệp. Tệp này không import gì để chép được nguyên văn.
 */
export const ULTRASOUND_KINDS = ['EARLY_PREGNANCY', 'NUCHAL', 'MORPHOLOGY', 'FETAL_GROWTH', 'GYNECOLOGY', 'FOLLICLE'] as const;
export type UltrasoundKind = (typeof ULTRASOUND_KINDS)[number];
export const ULTRASOUND_KIND_LABELS: Record<UltrasoundKind, string> = {
  EARLY_PREGNANCY: 'Thai sớm',
  NUCHAL: 'Độ mờ da gáy',
  MORPHOLOGY: 'Hình thái',
  FETAL_GROWTH: 'Tăng trưởng thai',
  GYNECOLOGY: 'Phụ khoa',
  FOLLICLE: 'Nang noãn',
};
export const isObstetricKind = (kind: UltrasoundKind): boolean => kind !== 'GYNECOLOGY' && kind !== 'FOLLICLE';

export const PRESENTATION_LABELS = { UNKNOWN: 'Chưa xác định', CEPHALIC: 'Đầu', BREECH: 'Mông', TRANSVERSE: 'Ngang' } as const;
export const NASAL_BONE_LABELS = { SEEN: 'Thấy rõ', HYPOPLASTIC: 'Ngắn', ABSENT: 'Không thấy', NOT_ASSESSED: 'Chưa khảo sát rõ' } as const;
export const SAC_LOCATION_LABELS = { INTRAUTERINE: 'Trong buồng tử cung', LOW: 'Bám thấp', SCAR: 'Ở vết mổ cũ', ECTOPIC: 'Ngoài tử cung', NOT_SEEN: 'Chưa thấy túi thai' } as const;
export const PLACENTA_LABELS = {
  ANTERIOR: 'Mặt trước',
  POSTERIOR: 'Mặt sau',
  ANTERIOR_HIGH: 'Mặt trước, bám cao',
  POSTERIOR_HIGH: 'Mặt sau, bám cao',
  FUNDAL: 'Đáy tử cung',
  LATERAL: 'Mặt bên',
  LOW: 'Bám thấp',
  PREVIA: 'Nhau tiền đạo',
} as const;
export const AMNIOTIC_LABELS = { NORMAL: 'Bình thường', LOW: 'Ít', HIGH: 'Nhiều', NONE: 'Hết ối' } as const;
export const ADNEXA_LABELS = { NORMAL: 'Bình thường', RIGHT_CYST: 'Nang bên phải', LEFT_CYST: 'Nang bên trái', OTHER: 'Bất thường khác' } as const;
export const SURVEY_STATUS_LABELS = { NORMAL: 'Bình thường', ABNORMAL: 'Bất thường', NOT_SEEN: 'Chưa khảo sát rõ' } as const;
export const SURVEY_LABELS = {
  BRAIN: 'Đầu, não',
  FACE: 'Mặt, môi',
  SPINE: 'Cổ, cột sống',
  HEART: 'Tim bốn buồng',
  CHEST: 'Ngực, phổi',
  ABDOMEN: 'Dạ dày, thành bụng',
  KIDNEYS: 'Thận, bàng quang',
  LIMBS: 'Tay, chân',
} as const;
export const UTERUS_POSITION_LABELS = { ANTEVERTED: 'Ngả trước', RETROVERTED: 'Ngả sau', MIDLINE: 'Trung gian', REMOVED: 'Đã cắt' } as const;
export const FREE_FLUID_LABELS = { NONE: 'Không', MILD: 'Ít', MODERATE: 'Vừa', LARGE: 'Nhiều' } as const;
export const MASS_KIND_LABELS = { FIBROID: 'Nhân xơ', ADENOMYOSIS: 'Lạc nội mạc trong cơ', OVARIAN_CYST: 'Nang buồng trứng', ENDOMETRIOMA: 'Nang lạc nội mạc', POLYP: 'Polyp', OTHER: 'Khác' } as const;
export const ENDOMETRIUM_LABELS = { TRILAMINAR: 'Ba lá', INTERMEDIATE: 'Trung gian', HOMOGENEOUS: 'Đậm âm đều' } as const;

type Code<T> = keyof T | null;
export type SurveyPart = keyof typeof SURVEY_LABELS;
export const SURVEY_PARTS = Object.keys(SURVEY_LABELS) as SurveyPart[];

export interface SurveyFinding {
  part: SurveyPart;
  status: keyof typeof SURVEY_STATUS_LABELS;
  note: string;
}
/** Chiều dài tính bằng mi-li-mét, một số lẻ; cân nặng bằng gram. */
export interface FetusScan {
  /** "Thai A"; một thai thì `null`. */
  name: string | null;
  crl: number | null;
  nt: number | null;
  bpd: number | null;
  hc: number | null;
  ac: number | null;
  fl: number | null;
  /** Máy chủ tính từ chu vi đầu, chu vi bụng, xương đùi rồi lưu cùng bản ký. */
  efwGram: number | null;
  heartRate: number | null;
  presentation: Code<typeof PRESENTATION_LABELS>;
  nasalBone: Code<typeof NASAL_BONE_LABELS>;
  survey: SurveyFinding[];
}
export interface MassFinding {
  location: string;
  kind: keyof typeof MASS_KIND_LABELS;
  length: number;
  width: number | null;
  note: string;
}
export interface OvarySize {
  length: number;
  width: number;
}
export interface UltrasoundMeasurements {
  kind: UltrasoundKind;
  /** Tuổi thai và ngày dự sinh lúc duyệt, giữ nguyên trên phiếu dù hồ sơ đổi ngày dự sinh sau đó. */
  gestationalDays: number | null;
  dueDate: string | null;
  fetuses: FetusScan[];
  sac: number | null;
  sacLocation: Code<typeof SAC_LOCATION_LABELS>;
  adnexa: Code<typeof ADNEXA_LABELS>;
  placenta: Code<typeof PLACENTA_LABELS>;
  amniotic: Code<typeof AMNIOTIC_LABELS>;
  /** Xăng-ti-mét. */
  afiCm: number | null;
  cervix: number | null;
  uterusPosition: Code<typeof UTERUS_POSITION_LABELS>;
  uterusLength: number | null;
  uterusWidth: number | null;
  uterusDepth: number | null;
  endometrium: number | null;
  rightOvary: OvarySize | null;
  leftOvary: OvarySize | null;
  freeFluid: Code<typeof FREE_FLUID_LABELS>;
  masses: MassFinding[];
  cycleStartOn: string | null;
  endometriumPattern: Code<typeof ENDOMETRIUM_LABELS>;
  rightFollicles: number[];
  leftFollicles: number[];
}

export const emptyFetus = (name: string | null = null): FetusScan => ({ name, crl: null, nt: null, bpd: null, hc: null, ac: null, fl: null, efwGram: null, heartRate: null, presentation: null, nasalBone: null, survey: [] });
export const emptyMeasurements = (kind: UltrasoundKind, fetuses: FetusScan[] = [emptyFetus()]): UltrasoundMeasurements => ({
  kind,
  gestationalDays: null,
  dueDate: null,
  fetuses: isObstetricKind(kind) ? fetuses : [],
  sac: null,
  sacLocation: null,
  adnexa: null,
  placenta: null,
  amniotic: null,
  afiCm: null,
  cervix: null,
  uterusPosition: null,
  uterusLength: null,
  uterusWidth: null,
  uterusDepth: null,
  endometrium: null,
  rightOvary: null,
  leftOvary: null,
  freeFluid: null,
  masses: [],
  cycleStartOn: null,
  endometriumPattern: null,
  rightFollicles: [],
  leftFollicles: [],
});

/** Khoảng nhập hợp lệ để chặn gõ nhầm, không phải ngưỡng bình thường. */
export const ULTRASOUND_LIMITS = {
  crl: { min: 1, max: 100 },
  nt: { min: 0.3, max: 20 },
  bpd: { min: 5, max: 120 },
  hc: { min: 20, max: 450 },
  ac: { min: 20, max: 500 },
  fl: { min: 2, max: 100 },
  heartRate: { min: 0, max: 260 },
  sac: { min: 1, max: 120 },
  afiCm: { min: 0, max: 60 },
  cervix: { min: 1, max: 80 },
  uterusLength: { min: 10, max: 400 },
  uterusWidth: { min: 10, max: 400 },
  uterusDepth: { min: 10, max: 400 },
  endometrium: { min: 0.5, max: 80 },
  ovary: { min: 3, max: 300 },
  mass: { min: 1, max: 500 },
  follicle: { min: 1, max: 80 },
} as const;
export const ULTRASOUND_LIST_LIMITS = { masses: 20, follicles: 30, note: 200 } as const;

type FetusField = 'crl' | 'nt' | 'bpd' | 'hc' | 'ac' | 'fl' | 'heartRate' | 'presentation' | 'nasalBone' | 'survey';
type SharedField = Exclude<keyof UltrasoundMeasurements, 'kind' | 'gestationalDays' | 'dueDate' | 'fetuses'>;
/** Ô nào có ở loại mẫu nào. Máy chủ bỏ mọi ô ngoài danh sách. */
export const ULTRASOUND_FIELDS: Record<UltrasoundKind, { fetus: readonly FetusField[]; shared: readonly SharedField[]; description: boolean }> = {
  EARLY_PREGNANCY: { fetus: ['crl', 'heartRate'], shared: ['sac', 'sacLocation', 'adnexa'], description: true },
  NUCHAL: { fetus: ['crl', 'nt', 'bpd', 'heartRate', 'nasalBone'], shared: ['sacLocation', 'placenta', 'adnexa'], description: true },
  MORPHOLOGY: { fetus: ['survey', 'bpd', 'hc', 'ac', 'fl', 'heartRate'], shared: ['placenta', 'amniotic', 'cervix'], description: false },
  FETAL_GROWTH: { fetus: ['bpd', 'hc', 'ac', 'fl', 'heartRate', 'presentation'], shared: ['placenta', 'amniotic', 'afiCm'], description: true },
  GYNECOLOGY: { fetus: [], shared: ['uterusPosition', 'endometrium', 'uterusLength', 'uterusWidth', 'uterusDepth', 'rightOvary', 'leftOvary', 'freeFluid', 'masses'], description: true },
  FOLLICLE: { fetus: [], shared: ['cycleStartOn', 'endometrium', 'endometriumPattern', 'rightFollicles', 'leftFollicles'], description: false },
};

const isFilled = (v: unknown): boolean => (Array.isArray(v) ? v.length > 0 : v !== null && v !== '');
/** Bỏ ô không thuộc loại mẫu và tính lại cân nặng ước tính. */
export function cleanMeasurements(m: UltrasoundMeasurements): UltrasoundMeasurements {
  const { fetus, shared } = ULTRASOUND_FIELDS[m.kind];
  const pick = <T extends object>(base: T, from: T, keys: readonly (keyof T)[]): T => keys.reduce((out, key) => ({ ...out, [key]: from[key] }), base);
  return {
    ...pick(emptyMeasurements(m.kind, []), m, shared),
    gestationalDays: isObstetricKind(m.kind) ? m.gestationalDays : null,
    dueDate: isObstetricKind(m.kind) ? m.dueDate : null,
    fetuses: isObstetricKind(m.kind)
      ? m.fetuses.map((f) => {
          const kept = pick(emptyFetus(f.name), f, fetus);
          return { ...kept, efwGram: estimatedWeightGram(kept) };
        })
      : [],
  };
}
/** Đã có ít nhất một ô số hay lựa chọn. */
export function hasMeasurements(m: UltrasoundMeasurements): boolean {
  const { fetus, shared } = ULTRASOUND_FIELDS[m.kind];
  return shared.some((key) => key !== 'cycleStartOn' && isFilled(m[key])) || m.fetuses.some((f) => fetus.some((key) => isFilled(f[key])));
}

/* ---------- Số học ---------- */

export type BiometryKey = 'EFW' | 'HC' | 'AC' | 'BPD' | 'FL';
export const BIOMETRY_LABELS: Record<BiometryKey, string> = { EFW: 'Cân nặng ước tính', HC: 'Chu vi đầu', AC: 'Chu vi bụng thai', BPD: 'Đường kính lưỡng đỉnh', FL: 'Chiều dài xương đùi' };
/** Thứ tự dòng ở bảng số đo. */
export const BIOMETRY_KEYS: readonly BiometryKey[] = ['BPD', 'HC', 'AC', 'FL', 'EFW'];
export const biometryValue = (f: FetusScan, key: BiometryKey): number | null => (key === 'EFW' ? f.efwGram : key === 'HC' ? f.hc : key === 'AC' ? f.ac : key === 'BPD' ? f.bpd : f.fl);

/** Cân nặng ước tính (gram) theo Hadlock 1985 từ chu vi đầu, chu vi bụng, xương đùi, là công thức WHO dùng cho đường chuẩn cân nặng. Thiếu một số thì `null`. */
export function estimatedWeightGram(f: Pick<FetusScan, 'hc' | 'ac' | 'fl'>): number | null {
  if (!f.hc || !f.ac || !f.fl) return null;
  const [hc, ac, fl] = [f.hc / 10, f.ac / 10, f.fl / 10];
  return Math.round(10 ** (1.326 - 0.00326 * ac * fl + 0.0107 * hc + 0.0438 * ac + 0.158 * fl));
}

/** Tuổi thai (ngày) theo chiều dài đầu mông, công thức Robinson; chỉ dùng từ 10 đến 84 mm. */
export function gestationalDaysFromCrl(crl: number | null): number | null {
  if (crl === null || crl < 10 || crl > 84) return null;
  return Math.round(8.052 * Math.sqrt(crl * 1.037) + 23.73);
}

/** Phần trăm chênh cân nặng ước tính giữa thai nặng nhất và nhẹ nhất. */
export function weightDiscordancePercent(fetuses: readonly Pick<FetusScan, 'efwGram'>[]): number | null {
  const weights = fetuses.map((f) => f.efwGram).filter((w): w is number => w !== null);
  if (weights.length < 2) return null;
  const max = Math.max(...weights);
  return Math.round(((max - Math.min(...weights)) / max) * 100);
}

/** Bách phân vị của các cột trong bảng WHO. */
export const WHO_PERCENTILES = [2.5, 5, 10, 25, 50, 75, 90, 95, 97.5] as const;
export const WHO_FIRST_WEEK = 14;
export const WHO_LAST_WEEK = 40;
export const WHO_SOURCE = 'Đường chuẩn: Tổ chức Y tế Thế giới (Kiserud và cộng sự, PLoS Med 2017), CC BY 4.0.';
/** Bảng của Kiserud T và cộng sự, PLoS Med 2017;14(1):e1002220, CC BY 4.0. Mỗi dòng một tuần từ 14 đến 40, cột theo `WHO_PERCENTILES`; mi-li-mét và gram, không tách giới tính. */
export const WHO_FETAL_GROWTH: Record<BiometryKey, readonly (readonly number[])[]> = {
  // prettier-ignore
  EFW: [
    [70, 73, 78, 83, 90, 98, 104, 109, 113],
    [89, 93, 99, 106, 114, 124, 132, 138, 144],
    [113, 117, 124, 133, 144, 155, 166, 174, 181],
    [141, 146, 155, 166, 179, 193, 207, 217, 225],
    [174, 181, 192, 206, 222, 239, 255, 268, 278],
    [214, 223, 235, 252, 272, 292, 313, 328, 340],
    [260, 271, 286, 307, 330, 355, 380, 399, 413],
    [314, 327, 345, 370, 398, 428, 458, 481, 497],
    [375, 392, 412, 443, 476, 512, 548, 575, 595],
    [445, 465, 489, 525, 565, 608, 650, 682, 705],
    [523, 548, 576, 618, 665, 715, 765, 803, 830],
    [611, 641, 673, 723, 778, 836, 894, 938, 970],
    [707, 743, 780, 838, 902, 971, 1038, 1087, 1125],
    [813, 855, 898, 964, 1039, 1118, 1196, 1251, 1295],
    [929, 977, 1026, 1102, 1189, 1279, 1368, 1429, 1481],
    [1053, 1108, 1165, 1251, 1350, 1453, 1554, 1622, 1682],
    [1185, 1247, 1313, 1410, 1523, 1640, 1753, 1828, 1897],
    [1326, 1394, 1470, 1579, 1707, 1838, 1964, 2046, 2126],
    [1473, 1548, 1635, 1757, 1901, 2047, 2187, 2276, 2367],
    [1626, 1708, 1807, 1942, 2103, 2266, 2419, 2516, 2619],
    [1785, 1872, 1985, 2134, 2312, 2492, 2659, 2764, 2880],
    [1948, 2038, 2167, 2330, 2527, 2723, 2904, 3018, 3148],
    [2113, 2205, 2352, 2531, 2745, 2959, 3153, 3277, 3422],
    [2280, 2372, 2537, 2733, 2966, 3195, 3403, 3538, 3697],
    [2446, 2536, 2723, 2935, 3186, 3432, 3652, 3799, 3973],
    [2612, 2696, 2905, 3135, 3403, 3664, 3897, 4058, 4247],
    [2775, 2849, 3084, 3333, 3617, 3892, 4135, 4312, 4515],
  ],
  // prettier-ignore
  HC: [
    [86, 88, 91, 95, 100, 104, 107, 110, 112],
    [97, 99, 102, 106, 111, 115, 119, 122, 124],
    [108, 111, 114, 118, 123, 128, 132, 134, 137],
    [120, 123, 126, 130, 135, 140, 144, 147, 149],
    [132, 135, 138, 143, 148, 153, 157, 160, 162],
    [145, 147, 150, 155, 161, 166, 170, 173, 175],
    [157, 159, 163, 168, 173, 179, 183, 186, 188],
    [169, 172, 175, 180, 186, 191, 196, 199, 201],
    [181, 184, 187, 193, 198, 204, 209, 212, 214],
    [193, 196, 199, 205, 210, 216, 221, 224, 227],
    [204, 207, 211, 216, 222, 228, 233, 236, 239],
    [215, 218, 222, 227, 233, 239, 245, 248, 251],
    [225, 228, 232, 238, 244, 250, 256, 259, 262],
    [234, 238, 242, 248, 254, 261, 267, 270, 273],
    [243, 247, 251, 257, 264, 270, 277, 280, 283],
    [251, 256, 260, 266, 273, 280, 286, 290, 293],
    [259, 264, 268, 274, 281, 288, 295, 299, 302],
    [266, 271, 275, 282, 289, 296, 303, 307, 311],
    [273, 278, 282, 289, 296, 304, 311, 315, 318],
    [279, 284, 289, 295, 303, 311, 318, 322, 326],
    [285, 290, 295, 302, 309, 317, 324, 328, 332],
    [291, 296, 300, 307, 315, 323, 330, 335, 338],
    [296, 301, 306, 313, 321, 329, 336, 340, 344],
    [302, 306, 311, 318, 326, 334, 341, 345, 349],
    [307, 311, 315, 324, 332, 339, 347, 350, 354],
    [313, 316, 320, 329, 337, 344, 352, 355, 359],
    [319, 321, 325, 334, 342, 350, 357, 360, 363],
  ],
  // prettier-ignore
  AC: [
    [69, 71, 73, 77, 81, 86, 89, 92, 95],
    [79, 81, 83, 87, 92, 96, 100, 103, 106],
    [89, 91, 93, 98, 103, 108, 112, 115, 118],
    [99, 102, 104, 109, 114, 119, 124, 127, 130],
    [110, 113, 116, 121, 126, 131, 136, 139, 142],
    [121, 124, 127, 132, 138, 143, 148, 152, 155],
    [132, 136, 139, 144, 150, 155, 161, 164, 167],
    [143, 147, 150, 156, 162, 168, 173, 177, 180],
    [154, 159, 162, 167, 173, 180, 186, 189, 193],
    [165, 170, 173, 179, 185, 192, 198, 202, 205],
    [176, 181, 184, 190, 197, 203, 210, 214, 217],
    [186, 191, 195, 201, 208, 215, 222, 226, 229],
    [196, 201, 205, 212, 219, 226, 233, 238, 241],
    [206, 211, 215, 222, 230, 237, 245, 249, 253],
    [215, 220, 225, 232, 240, 248, 256, 260, 264],
    [224, 229, 234, 242, 250, 258, 266, 271, 276],
    [233, 238, 243, 251, 260, 269, 277, 282, 287],
    [241, 246, 252, 260, 269, 279, 287, 292, 298],
    [249, 254, 260, 269, 279, 288, 298, 303, 308],
    [257, 262, 269, 278, 288, 298, 308, 313, 319],
    [265, 270, 277, 287, 298, 308, 318, 324, 330],
    [273, 279, 286, 297, 307, 318, 329, 335, 342],
    [282, 287, 294, 306, 317, 329, 340, 346, 353],
    [290, 296, 304, 316, 328, 340, 352, 358, 365],
    [299, 306, 313, 326, 338, 351, 364, 371, 378],
    [309, 316, 324, 337, 350, 363, 377, 384, 392],
    [319, 327, 335, 349, 363, 377, 391, 399, 406],
  ],
  // prettier-ignore
  BPD: [
    [23, 24, 24, 26, 27, 28, 29, 30, 31],
    [26, 27, 27, 29, 30, 31, 32, 33, 34],
    [29, 30, 30, 32, 33, 35, 36, 37, 38],
    [32, 33, 33, 35, 36, 38, 39, 40, 41],
    [35, 36, 37, 38, 40, 41, 43, 44, 45],
    [38, 39, 40, 42, 43, 45, 46, 47, 48],
    [41, 42, 43, 45, 47, 48, 50, 51, 52],
    [44, 45, 46, 48, 50, 52, 53, 54, 55],
    [47, 48, 50, 51, 53, 55, 57, 58, 59],
    [50, 52, 53, 55, 57, 59, 60, 61, 62],
    [53, 55, 56, 58, 60, 62, 64, 65, 66],
    [56, 58, 59, 61, 63, 65, 67, 68, 69],
    [59, 60, 62, 64, 66, 68, 70, 71, 72],
    [62, 63, 65, 67, 69, 71, 73, 74, 75],
    [64, 66, 67, 69, 72, 74, 76, 77, 78],
    [67, 68, 70, 72, 74, 76, 78, 80, 81],
    [69, 71, 72, 74, 77, 79, 81, 82, 83],
    [71, 73, 74, 76, 79, 81, 83, 85, 86],
    [73, 75, 76, 79, 81, 83, 86, 87, 88],
    [75, 77, 78, 81, 83, 86, 88, 89, 90],
    [77, 79, 80, 83, 85, 88, 90, 91, 92],
    [79, 80, 82, 84, 87, 89, 92, 93, 94],
    [80, 82, 84, 86, 89, 91, 93, 95, 96],
    [82, 84, 85, 88, 90, 93, 95, 96, 97],
    [84, 85, 87, 90, 92, 95, 97, 98, 99],
    [85, 87, 89, 92, 94, 96, 99, 100, 101],
    [87, 88, 90, 93, 96, 98, 100, 101, 102],
  ],
  // prettier-ignore
  FL: [
    [10, 10, 11, 12, 13, 14, 15, 16, 17],
    [12, 13, 14, 15, 16, 17, 18, 19, 20],
    [15, 16, 17, 18, 19, 20, 22, 22, 23],
    [19, 19, 20, 21, 22, 24, 25, 26, 26],
    [22, 22, 23, 24, 26, 27, 28, 29, 30],
    [25, 26, 26, 28, 29, 30, 31, 32, 33],
    [28, 29, 30, 31, 32, 33, 35, 35, 36],
    [31, 32, 33, 34, 35, 36, 38, 38, 39],
    [34, 35, 35, 37, 38, 39, 40, 41, 42],
    [36, 37, 38, 39, 41, 42, 43, 44, 45],
    [39, 40, 41, 42, 43, 45, 46, 47, 47],
    [41, 42, 43, 44, 46, 47, 48, 49, 50],
    [43, 44, 45, 46, 48, 49, 51, 51, 52],
    [46, 46, 47, 49, 50, 52, 53, 54, 55],
    [48, 48, 49, 51, 52, 54, 55, 56, 57],
    [50, 50, 51, 53, 54, 56, 57, 58, 59],
    [51, 52, 53, 55, 56, 58, 60, 60, 61],
    [53, 54, 55, 57, 59, 60, 62, 63, 64],
    [55, 56, 57, 59, 61, 62, 64, 65, 66],
    [57, 58, 60, 61, 63, 65, 66, 67, 68],
    [59, 60, 61, 63, 65, 67, 68, 69, 70],
    [61, 62, 63, 65, 67, 69, 70, 71, 73],
    [63, 64, 65, 67, 69, 70, 72, 73, 75],
    [65, 66, 67, 68, 70, 72, 74, 75, 76],
    [66, 67, 68, 70, 72, 74, 75, 77, 78],
    [67, 68, 69, 70, 73, 75, 76, 78, 79],
    [68, 68, 69, 70, 73, 75, 77, 78, 79],
  ],
};

/** Dòng số chuẩn ở một tuổi thai, nội suy theo ngày; ngoài 14 đến 40 tuần thì `null`. */
export function whoRowAt(key: BiometryKey, gestationalDays: number): number[] | null {
  const week = gestationalDays / 7;
  if (week < WHO_FIRST_WEEK || week > WHO_LAST_WEEK) return null;
  const index = Math.min(Math.floor(week), WHO_LAST_WEEK - 1) - WHO_FIRST_WEEK;
  const [low, high] = [WHO_FETAL_GROWTH[key][index]!, WHO_FETAL_GROWTH[key][index + 1]!];
  const part = week - WHO_FIRST_WEEK - index;
  return low.map((v, i) => v + (high[i]! - v) * part);
}

export interface PercentileReading {
  /** "33", "dưới 2,5", "trên 97,5". */
  text: string;
  side: 'LOW' | 'NORMAL' | 'HIGH';
}
/** Bách phân vị nội suy giữa các cột; dưới 10 hoặc trên 90 là ngoài khoảng. */
export function percentileOf(key: BiometryKey, gestationalDays: number | null, value: number | null): PercentileReading | null {
  const row = gestationalDays === null || value === null ? null : whoRowAt(key, gestationalDays);
  if (!row || value === null) return null;
  const last = row.length - 1;
  if (value < row[0]!) return { text: 'dưới 2,5', side: 'LOW' };
  if (value > row[last]!) return { text: 'trên 97,5', side: 'HIGH' };
  const at = Math.max(1, row.findIndex((v) => v >= value));
  const [low, high] = [row[at - 1]!, row[at]!];
  const exact = WHO_PERCENTILES[at - 1]! + ((WHO_PERCENTILES[at]! - WHO_PERCENTILES[at - 1]!) * (value - low)) / (high - low || 1);
  // So với đường 10 và 90 bằng số đo, không bằng số đã làm tròn, để chữ đỏ khớp vị trí chấm trên biểu đồ.
  const side = value < row[2]! ? 'LOW' : value > row[6]! ? 'HIGH' : 'NORMAL';
  const rounded = Math.round(exact);
  return { text: String(side === 'LOW' ? Math.min(rounded, 9) : side === 'HIGH' ? Math.max(rounded, 91) : Math.min(Math.max(rounded, 10), 90)), side };
}

/** Tuổi thai (ngày) có đường 50 bằng số đo; ngoài bảng thì `null`. */
export function equivalentDays(key: BiometryKey, value: number | null): number | null {
  if (value === null || value < WHO_FETAL_GROWTH[key][0]![4]!) return null;
  for (let days = WHO_FIRST_WEEK * 7; days <= WHO_LAST_WEEK * 7; days++) if (whoRowAt(key, days)![4]! >= value) return days;
  return null;
}

export interface OutOfRange {
  fetusName: string | null;
  key: BiometryKey;
  side: 'LOW' | 'HIGH';
}
export const outOfRange = (fetuses: readonly FetusScan[], gestationalDays: number | null): OutOfRange[] =>
  fetuses.flatMap((f) =>
    BIOMETRY_KEYS.flatMap((key) => {
      const reading = percentileOf(key, gestationalDays, biometryValue(f, key));
      return reading && reading.side !== 'NORMAL' ? [{ fetusName: f.name, key, side: reading.side }] : [];
    }),
  );
/** "Chu vi bụng thai và cân nặng ước tính dưới bách phân vị 10." */
export function outOfRangeText(items: readonly OutOfRange[]): string | null {
  const names = [...new Set(items.map((i) => i.fetusName))];
  const parts = names.flatMap((name) =>
    (['LOW', 'HIGH'] as const).flatMap((side) => {
      const keys = items.filter((i) => i.fetusName === name && i.side === side).map((i) => lowerFirst(BIOMETRY_LABELS[i.key]));
      return keys.length === 0 ? [] : [upperFirst(`${name ? `${name}: ` : ''}${joinWords(keys)} ${side === 'LOW' ? 'dưới bách phân vị 10' : 'trên bách phân vị 90'}.`)];
    }),
  );
  return parts.length === 0 ? null : parts.join(' ');
}

/* ---------- Chữ ---------- */

const upperFirst = (s: string): string => s.charAt(0).toLocaleUpperCase('vi-VN') + s.slice(1);
const lowerFirst = (s: string): string => s.charAt(0).toLocaleLowerCase('vi-VN') + s.slice(1);
const joinWords = (words: readonly string[]): string => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} và ${words.at(-1)}`);
export const decimal = (n: number): string => String(n).replace('.', ',');
export const thousands = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
export const biometryText = (key: BiometryKey, value: number | null): string => (value === null ? '' : key === 'EFW' ? `${thousands(value)} g` : `${decimal(value)} mm`);
/** "34 tuần 2 ngày". */
export const weeksText = (days: number | null): string => (days === null ? '' : `${Math.floor(days / 7)} tuần${days % 7 === 0 ? '' : ` ${days % 7} ngày`}`);
const sizeText = (o: { length: number; width: number | null }): string => `${decimal(o.length)}${o.width === null ? '' : ` x ${decimal(o.width)}`} mm`;
/** "19, 12 mm". */
export const folliclesText = (sizes: readonly number[]): string => (sizes.length === 0 ? '' : `${sizes.map(decimal).join(', ')} mm`);
export const massText = (m: MassFinding): string => [MASS_KIND_LABELS[m.kind], sizeText(m), m.location && lowerFirst(m.location), m.note].filter(Boolean).join(', ');
/** Ngày thứ mấy của chu kỳ ở một ngày lịch; ngày đầu kinh là ngày 1. */
export function cycleDay(cycleStartOn: string | null, on: string): number | null {
  if (!cycleStartOn) return null;
  const day = Math.round((Date.parse(`${on}T00:00:00Z`) - Date.parse(`${cycleStartOn}T00:00:00Z`)) / 86_400_000) + 1;
  return Number.isNaN(day) || day < 1 ? null : day;
}

export interface UltrasoundRow {
  label: string;
  value: string;
}
/** Các ô ngoài bảng số đo thai, theo thứ tự in; ô trống thì bỏ. `on` là ngày siêu âm, để tính ngày chu kỳ. */
export function ultrasoundRows(m: UltrasoundMeasurements, on: string): UltrasoundRow[] {
  const perFetus = (pick: (f: FetusScan) => string): string =>
    m.fetuses
      .flatMap((f) => {
        const text = pick(f);
        return text === '' ? [] : [f.name ? `${f.name} ${lowerFirst(text)}` : text];
      })
      .join(', ');
  const mm = (n: number | null): string => (n === null ? '' : `${decimal(n)} mm`);
  const label = <T extends Record<string, string>>(labels: T, code: keyof T | null): string => (code === null ? '' : labels[code]!);
  const day = cycleDay(m.cycleStartOn, on);
  const uterus = [m.uterusLength, m.uterusWidth, m.uterusDepth];
  const rows: [string, string][] = [
    ['Chiều dài đầu mông (CRL)', perFetus((f) => mm(f.crl))],
    ['Độ mờ da gáy (NT)', perFetus((f) => mm(f.nt))],
    ['Đường kính lưỡng đỉnh', m.kind === 'NUCHAL' ? perFetus((f) => mm(f.bpd)) : ''],
    ['Đường kính túi thai', mm(m.sac)],
    ['Ngôi thai', perFetus((f) => label(PRESENTATION_LABELS, f.presentation))],
    ['Tim thai', perFetus((f) => (f.heartRate === null ? '' : `${f.heartRate} lần/phút`))],
    ['Xương mũi', perFetus((f) => label(NASAL_BONE_LABELS, f.nasalBone))],
    ['Vị trí túi thai', label(SAC_LOCATION_LABELS, m.sacLocation)],
    ['Bánh nhau', label(PLACENTA_LABELS, m.placenta)],
    ['Nước ối', [label(AMNIOTIC_LABELS, m.amniotic), m.afiCm !== null && `AFI ${decimal(m.afiCm)} cm`].filter(Boolean).join(', ')],
    ['Dài cổ tử cung', mm(m.cervix)],
    ['Phần phụ', label(ADNEXA_LABELS, m.adnexa)],
    ['Ngày của chu kỳ', day === null ? '' : String(day)],
    ['Tư thế tử cung', label(UTERUS_POSITION_LABELS, m.uterusPosition)],
    ['Kích thước tử cung', uterus.some((n) => n !== null) ? `${uterus.map((n) => (n === null ? '?' : decimal(n))).join(' x ')} mm` : ''],
    ['Nội mạc', [mm(m.endometrium), m.endometriumPattern && lowerFirst(ENDOMETRIUM_LABELS[m.endometriumPattern])].filter(Boolean).join(', ')],
    ['Buồng trứng phải', m.rightOvary ? sizeText(m.rightOvary) : ''],
    ['Buồng trứng trái', m.leftOvary ? sizeText(m.leftOvary) : ''],
    ['Nang bên phải', folliclesText(m.rightFollicles)],
    ['Nang bên trái', folliclesText(m.leftFollicles)],
    ['Dịch cùng đồ', label(FREE_FLUID_LABELS, m.freeFluid)],
  ];
  return rows.filter(([, value]) => value !== '').map(([l, value]) => ({ label: l, value }));
}

/** Một đoạn chữ gọn cho bệnh án: tuổi thai, số đo kèm bách phân vị, khảo sát, khối bất thường. */
export function ultrasoundText(m: UltrasoundMeasurements, on: string): string {
  const biometry = m.fetuses.flatMap((f) => {
    const text = m.kind === 'NUCHAL' ? '' : BIOMETRY_KEYS.flatMap((key) => {
      const value = biometryValue(f, key);
      const reading = percentileOf(key, m.gestationalDays, value);
      return value === null ? [] : [`${lowerFirst(BIOMETRY_LABELS[key])} ${biometryText(key, value)}${reading ? ` (bách phân vị ${reading.text})` : ''}`];
    }).join(', ');
    return text === '' ? [] : [f.name ? `${f.name}: ${text}` : upperFirst(text)];
  });
  const survey = m.fetuses.flatMap((f) => {
    const text = f.survey.map((s) => `${lowerFirst(SURVEY_LABELS[s.part])}: ${lowerFirst(SURVEY_STATUS_LABELS[s.status])}${s.note ? ` (${s.note})` : ''}`).join('; ');
    return text === '' ? [] : [upperFirst(f.name ? `${f.name}, ${text}` : text)];
  });
  const parts = [
    m.gestationalDays !== null && `Tuổi thai ${weeksText(m.gestationalDays)}`,
    ...biometry,
    ultrasoundRows(m, on).map((r) => `${r.label}: ${lowerFirst(r.value)}`).join('; '),
    ...survey,
    m.masses.length > 0 && `Khối bất thường: ${m.masses.map(massText).join('; ')}`,
  ].filter(Boolean);
  return parts.length === 0 ? '' : `${parts.join('. ')}.`;
}

/* ---------- Chữ chỉ giới tính thai ---------- */

export const FETAL_SEX_NOTICE = 'Không được ghi giới tính thai (Luật Dân số).';
const EDGE_BEFORE = '(?<![\\p{L}\\p{N}])';
const EDGE_AFTER = '(?![\\p{L}\\p{N}])';
const SUBJECT = '(?:thai nhi|thai|em bé|bé|cháu|con|hài nhi|be|chau)';
const FETAL_SEX_PATTERN = new RegExp(
  `${EDGE_BEFORE}(?:${[
    `giới tính(?:\\s+${SUBJECT})?\\s*[:=\\-]?\\s*(?:là\\s+)?(?:nam|nữ|trai|gái)`,
    'gioi tinh(?:\\s+(?:thai nhi|thai|em be|be))?\\s*[:=\\-]?\\s*(?:la\\s+)?(?:nam|nu|trai|gai)',
    `(?:${SUBJECT}\\s+)+(?:là\\s+)?(?:nam|nữ|trai|gái|gai)`,
    // Gõ không dấu thì "ben trai" là bên trái.
    '(?<!(?:ben|phia|trung|than|tay|chan|mat)\\s)trai',
    'gái',
    '46\\s*,?\\s*x[xy]',
    'x[xy]',
    'dương vật',
    'bìu',
    'tinh hoàn',
    'âm vật',
    'môi lớn',
    'boy',
    'girl',
    'male',
    'female',
  ].join('|')})${EDGE_AFTER}`,
  'giu',
);

export interface TextRange {
  start: number;
  end: number;
}
/** Các đoạn chữ chỉ giới tính thai, vị trí tính trên `text.normalize('NFC')`. Chỉ gọi với kết quả về thai. */
export function findFetalSexWords(text: string | null | undefined): TextRange[] {
  return [...(text ?? '').normalize('NFC').matchAll(FETAL_SEX_PATTERN)].map((m) => ({ start: m.index, end: m.index + m[0].length }));
}

/** Mọi chữ tự gõ trong phần số đo. */
export const freeTextsOf = (m: UltrasoundMeasurements | null): string[] => (m ? [...m.fetuses.flatMap((f) => f.survey.map((s) => s.note)), ...m.masses.flatMap((x) => [x.location, x.note])].filter((t) => t !== '') : []);

/* ---------- Câu mẫu ---------- */

export const ULTRASOUND_TOKENS = {
  GESTATION: 'tuổi thai',
  CRL_GESTATION: 'tuổi thai theo CRL',
  CRL: 'chiều dài đầu mông',
  NT: 'độ mờ da gáy',
  NASAL_BONE: 'xương mũi',
  PRESENTATION: 'ngôi thai',
  HEART_RATE: 'tim thai',
  PLACENTA: 'bánh nhau',
  AMNIOTIC: 'nước ối',
  WEIGHT: 'cân nặng ước tính',
  ENDOMETRIUM: 'nội mạc',
  LEADING_FOLLICLE: 'nang vượt trội',
} as const;
export type UltrasoundToken = keyof typeof ULTRASOUND_TOKENS;
/** Nút "Chèn ô tự điền" của từng loại mẫu. */
export const ULTRASOUND_KIND_TOKENS: Record<UltrasoundKind, readonly UltrasoundToken[]> = {
  EARLY_PREGNANCY: ['GESTATION', 'CRL_GESTATION', 'CRL', 'HEART_RATE'],
  NUCHAL: ['GESTATION', 'CRL_GESTATION', 'CRL', 'NT', 'NASAL_BONE', 'HEART_RATE', 'PLACENTA'],
  MORPHOLOGY: ['GESTATION', 'HEART_RATE', 'PLACENTA', 'AMNIOTIC', 'WEIGHT'],
  FETAL_GROWTH: ['GESTATION', 'PRESENTATION', 'HEART_RATE', 'PLACENTA', 'AMNIOTIC', 'WEIGHT'],
  GYNECOLOGY: ['ENDOMETRIUM'],
  FOLLICLE: ['ENDOMETRIUM', 'LEADING_FOLLICLE'],
};
const TOKEN_PATTERN = new RegExp(`\\[(${Object.values(ULTRASOUND_TOKENS).join('|')})\\]`, 'gi');
export const hasTokens = (text: string | null | undefined): boolean => (text ?? '').search(TOKEN_PATTERN) >= 0;
export const tokensIn = (text: string | null | undefined): string[] => [...new Set([...(text ?? '').matchAll(TOKEN_PATTERN)].map((m) => m[0]))];

function tokenValue(token: string, m: UltrasoundMeasurements): string {
  const perFetus = (pick: (f: FetusScan) => string): string => {
    const texts = m.fetuses.map(pick);
    if (texts.some((t) => t === '')) return '';
    return m.fetuses.length === 1 ? (texts[0] ?? '') : joinWords(texts.map((t, i) => `${t} (${lowerFirst(m.fetuses[i]!.name ?? `thai ${i + 1}`)})`));
  };
  const mm = (n: number | null): string => (n === null ? '' : `${decimal(n)} mm`);
  const biggestCrl = Math.max(0, ...m.fetuses.map((f) => f.crl ?? 0));
  const sides = [
    { side: 'phải', size: Math.max(0, ...m.rightFollicles) },
    { side: 'trái', size: Math.max(0, ...m.leftFollicles) },
  ].sort((a, b) => b.size - a.size);
  switch (token) {
    case ULTRASOUND_TOKENS.GESTATION:
      return weeksText(m.gestationalDays);
    case ULTRASOUND_TOKENS.CRL_GESTATION:
      return weeksText(gestationalDaysFromCrl(biggestCrl || null));
    case ULTRASOUND_TOKENS.CRL:
      return perFetus((f) => mm(f.crl));
    case ULTRASOUND_TOKENS.NT:
      return perFetus((f) => mm(f.nt));
    case ULTRASOUND_TOKENS.NASAL_BONE:
      return perFetus((f) => (f.nasalBone ? lowerFirst(NASAL_BONE_LABELS[f.nasalBone]) : ''));
    case ULTRASOUND_TOKENS.PRESENTATION:
      return perFetus((f) => (f.presentation ? lowerFirst(PRESENTATION_LABELS[f.presentation]) : ''));
    case ULTRASOUND_TOKENS.HEART_RATE:
      return perFetus((f) => (f.heartRate === null ? '' : `${f.heartRate} lần/phút`));
    case ULTRASOUND_TOKENS.PLACENTA:
      return m.placenta ? lowerFirst(PLACENTA_LABELS[m.placenta]) : '';
    case ULTRASOUND_TOKENS.AMNIOTIC:
      return m.amniotic ? lowerFirst(AMNIOTIC_LABELS[m.amniotic]) : '';
    case ULTRASOUND_TOKENS.WEIGHT:
      return perFetus((f) => biometryText('EFW', f.efwGram));
    case ULTRASOUND_TOKENS.ENDOMETRIUM:
      return mm(m.endometrium);
    case ULTRASOUND_TOKENS.LEADING_FOLLICLE:
      return sides[0]!.size > 0 ? `bên ${sides[0]!.side} ${mm(sides[0]!.size)}` : '';
    default:
      return '';
  }
}
/** Thay ô tự điền bằng số đang nhập; ô chưa có số thì giữ nguyên dấu ngoặc để người đọc thấy còn thiếu. */
export const fillTemplate = (text: string, m: UltrasoundMeasurements): string => text.replace(TOKEN_PATTERN, (raw, token: string) => tokenValue(Object.values(ULTRASOUND_TOKENS).find((t) => t.toLowerCase() === token.toLowerCase()) ?? '', m) || raw);

/* ---------- Mẫu nạp sẵn ---------- */

export interface UltrasoundTemplateSeed {
  kind: UltrasoundKind;
  name: string;
  descriptionText: string | null;
  conclusionText: string;
}
export const DEFAULT_ULTRASOUND_TEMPLATES: readonly UltrasoundTemplateSeed[] = [
  {
    kind: 'EARLY_PREGNANCY',
    name: 'Thai sớm, dưới 11 tuần',
    descriptionText: 'Một túi thai trong buồng tử cung, có phôi, chiều dài đầu mông [chiều dài đầu mông]. Tim thai [tim thai]. Hai phần phụ chưa thấy bất thường. Không có dịch cùng đồ.',
    conclusionText: 'Một thai sống trong tử cung, [tuổi thai theo CRL] theo chiều dài đầu mông.',
  },
  {
    kind: 'NUCHAL',
    name: 'Độ mờ da gáy, 11 đến 13 tuần',
    descriptionText: 'Một túi thai trong buồng tử cung, có phôi, tim thai [tim thai]. Độ mờ da gáy [độ mờ da gáy]. Xương mũi [xương mũi]. Hai phần phụ chưa thấy bất thường.',
    conclusionText: 'Một thai sống trong tử cung, [tuổi thai theo CRL] theo chiều dài đầu mông. Độ mờ da gáy [độ mờ da gáy].',
  },
  { kind: 'MORPHOLOGY', name: 'Hình thái, 18 đến 22 tuần', descriptionText: null, conclusionText: 'Một thai sống, [tuổi thai]. Hiện chưa thấy bất thường hình thái ở các phần khảo sát được.' },
  {
    kind: 'FETAL_GROWTH',
    name: 'Tăng trưởng thai, từ 22 tuần',
    descriptionText: 'Một thai sống trong tử cung, ngôi [ngôi thai], cử động tốt. Bánh nhau [bánh nhau]. Nước ối [nước ối].',
    conclusionText: 'Một thai sống, [tuổi thai], ngôi [ngôi thai]. Cân nặng ước tính [cân nặng ước tính].',
  },
  {
    kind: 'GYNECOLOGY',
    name: 'Phụ khoa',
    descriptionText: 'Tử cung kích thước bình thường, cơ tử cung đều. Nội mạc đều, dày [nội mạc]. Hai buồng trứng kích thước bình thường. Không có dịch cùng đồ.',
    conclusionText: 'Hiện chưa thấy bất thường ở tử cung và hai phần phụ.',
  },
  { kind: 'FOLLICLE', name: 'Theo dõi nang noãn', descriptionText: null, conclusionText: 'Nang vượt trội [nang vượt trội], nội mạc [nội mạc].' },
];
