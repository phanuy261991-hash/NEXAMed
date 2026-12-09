import type { GrowthBand, GrowthIndicator, GrowthSex, GrowthTone } from '@nexamed/shared';
import { GROWTH_CURVE_Z_LEVELS } from '@nexamed/shared';
import { computeGrowthAge, GROWTH_DAYS_PER_MONTH, type GrowthAge } from './growth-age';
import { assessGrowth, isImplausibleZ } from './growth-assessment';
import { computeZScore, lookupLms, percentileFromZ, valueAtZ } from './growth-z-score';
import { LYING_MEASUREMENT_BELOW_AGE_DAYS, selectAgeTable, selectLengthHeightTable } from './who-tables';

/** Chỉ số dùng công thức hiệu chỉnh đuôi |Z| > 3 của WHO (cân nặng/tuổi, BMI/tuổi, cân nặng/chiều dài–cao). */
const TAIL_CORRECTED: ReadonlySet<GrowthIndicator> = new Set<GrowthIndicator>(['WEIGHT_FOR_AGE', 'BMI_FOR_AGE', 'WEIGHT_FOR_LENGTH_HEIGHT']);

export interface GrowthMeasurementInput {
  sex: GrowthSex;
  /** Ngày sinh `YYYY-MM-DD`. */
  dob: string;
  /** Ngày đo `YYYY-MM-DD` (ngày lịch Việt Nam). */
  measuredOn: string;
  gestationalAgeWeeks?: number | null;
  /** Mặc định `true`: dùng tuổi hiệu chỉnh cho trẻ sinh non còn trong 24 tháng. */
  useCorrectedAge?: boolean;
  weightGram?: number | null;
  heightMm?: number | null;
  headCircumferenceMm?: number | null;
}

export interface GrowthIndicatorResult {
  indicator: GrowthIndicator;
  /** Giá trị đã quy đổi: kg, cm hoặc kg/m². */
  value: number;
  z: number;
  /** 0–100. */
  percentile: number;
  label: string;
  tone: GrowthTone;
  /** Số đo "không thể xảy ra" theo WHO — chỉ cảnh báo kiểm tra lại, không chặn lưu. */
  implausible: boolean;
  band: GrowthBand;
  /** Chỉ cân nặng/chiều dài–cao: true khi dùng bảng chiều dài (đo nằm, dưới 24 tháng). */
  lying?: boolean;
}

export interface GrowthMeasurementResult {
  age: GrowthAge;
  /** Cân nặng/chiều cao² (kg/m²) khi có đủ hai số đo. */
  bmi: number | null;
  results: Partial<Record<GrowthIndicator, GrowthIndicatorResult>>;
}

function buildResult(indicator: GrowthIndicator, value: number, z: number, band: GrowthBand, lying?: boolean): GrowthIndicatorResult {
  const { label, tone } = assessGrowth(indicator, band, z);
  return { indicator, value, z, percentile: percentileFromZ(z), label, tone, implausible: isImplausibleZ(indicator, z), band, ...(lying === undefined ? {} : { lying }) };
}

function positive(n: number | null | undefined): number | null {
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Tính Z-score, phân vị và nhãn WHO cho MỘT lần đo (gói Nhi N2). Chỉ trả những chỉ số có đủ số đo và có bảng ở tuổi đó.
 * Tư thế đo suy theo tuổi tra bảng (dưới 24 tháng nằm, từ 24 tháng đứng), không có ô nhập tư thế.
 */
export function evaluateGrowthMeasurement(input: GrowthMeasurementInput): GrowthMeasurementResult {
  const age = computeGrowthAge(input.dob, input.measuredOn, input.gestationalAgeWeeks, input.useCorrectedAge ?? true);
  const weightKg = positive(input.weightGram) !== null ? (input.weightGram as number) / 1000 : null;
  const heightCm = positive(input.heightMm) !== null ? (input.heightMm as number) / 10 : null;
  const headCm = positive(input.headCircumferenceMm) !== null ? (input.headCircumferenceMm as number) / 10 : null;
  const bmi = weightKg !== null && heightCm !== null ? weightKg / (heightCm / 100) ** 2 : null;
  const results: GrowthMeasurementResult['results'] = {};
  if (age.effectiveDays === null) return { age, bmi, results };

  const byAge = (indicator: GrowthIndicator, value: number | null) => {
    if (value === null) return;
    const choice = selectAgeTable(indicator, input.sex, age.effectiveDays as number);
    const lms = choice ? lookupLms(choice.table, choice.key) : null;
    const z = choice && lms ? computeZScore(lms, value, TAIL_CORRECTED.has(indicator)) : null;
    if (choice && z !== null) results[indicator] = buildResult(indicator, value, z, choice.band);
  };
  byAge('WEIGHT_FOR_AGE', weightKg);
  byAge('LENGTH_HEIGHT_FOR_AGE', heightCm);
  byAge('HEAD_CIRCUMFERENCE_FOR_AGE', headCm);
  byAge('BMI_FOR_AGE', bmi);

  if (weightKg !== null && heightCm !== null) {
    const choice = selectLengthHeightTable(input.sex, age.effectiveDays);
    // Khoá bảng theo bước 0,1 cm; số đo lưu theo mm nên luôn rơi đúng dòng.
    const lms = choice ? lookupLms(choice.table, Math.round(heightCm * 10) / 10) : null;
    const z = choice && lms ? computeZScore(lms, weightKg, true) : null;
    if (choice && z !== null) results.WEIGHT_FOR_LENGTH_HEIGHT = buildResult('WEIGHT_FOR_LENGTH_HEIGHT', weightKg, z, '0-5', choice.lying);
  }
  return { age, bmi, results };
}

/** Một điểm trên các đường tham chiếu: `values` theo thứ tự `GROWTH_CURVE_Z_LEVELS` (−3, −2, 0, +2, +3 SD). */
export interface ReferenceCurvePoint {
  x: number;
  values: number[];
}

export type ReferenceCurveDomain =
  | { kind: 'age'; fromMonths: number; toMonths: number; stepMonths: number }
  | { kind: 'length'; fromCm: number; toCm: number; stepCm: number; lying: boolean };

/** Đường −3, −2, 0, +2, +3 SD của WHO cho biểu đồ (cân nặng/chiều dài–cao dùng trục chiều dài–cao, còn lại trục tháng tuổi). Điểm ngoài bảng được bỏ qua. */
export function buildReferenceCurve(indicator: GrowthIndicator, sex: GrowthSex, domain: ReferenceCurveDomain): ReferenceCurvePoint[] {
  const points: ReferenceCurvePoint[] = [];
  const push = (x: number, lms: ReturnType<typeof lookupLms>) => {
    if (lms) points.push({ x: Math.round(x * 1000) / 1000, values: GROWTH_CURVE_Z_LEVELS.map((z) => Math.round(valueAtZ(lms, z) * 1000) / 1000) });
  };
  if (domain.kind === 'age') {
    if (!(domain.stepMonths > 0)) return points;
    for (let i = 0; domain.fromMonths + i * domain.stepMonths <= domain.toMonths + 1e-9; i++) {
      const months = domain.fromMonths + i * domain.stepMonths;
      const choice = selectAgeTable(indicator, sex, months * GROWTH_DAYS_PER_MONTH);
      if (choice) push(months, lookupLms(choice.table, choice.key));
    }
    return points;
  }
  if (!(domain.stepCm > 0)) return points;
  const choice = selectLengthHeightTable(sex, domain.lying ? 0 : LYING_MEASUREMENT_BELOW_AGE_DAYS);
  if (!choice) return points;
  for (let i = 0; domain.fromCm + i * domain.stepCm <= domain.toCm + 1e-9; i++) {
    const cm = Math.round((domain.fromCm + i * domain.stepCm) * 10) / 10;
    push(cm, lookupLms(choice.table, cm));
  }
  return points;
}
