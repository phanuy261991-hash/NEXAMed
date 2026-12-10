import type { GetGrowthReferenceCurveQuery, GrowthBand, GrowthIndicator, GrowthIndicatorResult, GrowthMeasurement, GrowthSex, GrowthTone } from '@nexamed/shared';
import type { GrowthChartPoint, GrowthChartTick } from '../../shared/ui/GrowthChart';
import { addDaysToDate, formatAgeBetween, formatDayMonthYear, formatDecimal, formatPercentile, formatZ, formatZShort } from './growth-format';

/**
 * Mô hình xem cho biểu đồ tăng trưởng WHO (gói Nhi N2, docs/DECISIONS.md #333): từ kết quả máy chủ dựng thẻ chỉ số, kế hoạch vẽ biểu đồ và dòng bảng. Hàm thuần (có spec), không biết gì về React.
 * Web không import giá trị từ shared/core nên các hằng dưới đây khai lại — `growth-model.spec.ts` giữ chúng khớp ý nghĩa.
 */
export const GROWTH_DAYS_PER_MONTH = 30.4375;
/** Quá mốc này (ngày tuổi) dùng bảng 5–19 tuổi. */
export const BAND_0_5_MAX_DAYS = 1856;
/** Dưới mốc này (tuổi tra bảng) đo nằm, bảng cân nặng/chiều dài. */
export const LYING_BELOW_DAYS = 24 * GROWTH_DAYS_PER_MONTH;
/** Các mức SD của đường tham chiếu, đúng thứ tự `values` mà máy chủ trả. */
export const CURVE_Z_LEVELS = [-3, -2, 0, 2, 3] as const;
/** Bốn biểu đồ của bản in (cân nặng/tuổi, chiều dài/tuổi, cân nặng/chiều dài, vòng đầu/tuổi). */
export const GROWTH_PRINT_INDICATORS: readonly GrowthIndicator[] = ['WEIGHT_FOR_AGE', 'LENGTH_HEIGHT_FOR_AGE', 'WEIGHT_FOR_LENGTH_HEIGHT', 'HEAD_CIRCUMFERENCE_FOR_AGE'];

export const BAND_INDICATORS: Record<GrowthBand, readonly GrowthIndicator[]> = {
  '0-5': ['WEIGHT_FOR_AGE', 'LENGTH_HEIGHT_FOR_AGE', 'WEIGHT_FOR_LENGTH_HEIGHT', 'BMI_FOR_AGE', 'HEAD_CIRCUMFERENCE_FOR_AGE'],
  '5-19': ['LENGTH_HEIGHT_FOR_AGE', 'BMI_FOR_AGE', 'WEIGHT_FOR_AGE'],
};

export const BAND_LABELS: Record<GrowthBand, string> = { '0-5': '0–5 tuổi', '5-19': '5–19 tuổi' };

export function measurementBand(m: Pick<GrowthMeasurement, 'age'>): GrowthBand {
  const days = m.age.effectiveDays;
  return days !== null && days > BAND_0_5_MAX_DAYS ? '5-19' : '0-5';
}

export interface IndicatorNames {
  /** Tên đầy đủ: chip, thẻ, tiêu đề cột Z. */
  name: string;
  /** Tên ngắn ở đầu cột Z trong bảng. */
  short: string;
  /** Tiêu đề biểu đồ. */
  chart: string;
}

export function indicatorNames(indicator: GrowthIndicator, band: GrowthBand): IndicatorNames {
  switch (indicator) {
    case 'WEIGHT_FOR_AGE':
      return { name: 'Cân nặng / tuổi', short: 'CN / tuổi', chart: 'Cân nặng theo tuổi' };
    case 'LENGTH_HEIGHT_FOR_AGE':
      return band === '0-5' ? { name: 'Chiều dài / tuổi', short: 'CD / tuổi', chart: 'Chiều dài theo tuổi' } : { name: 'Chiều cao / tuổi', short: 'CC / tuổi', chart: 'Chiều cao theo tuổi' };
    case 'WEIGHT_FOR_LENGTH_HEIGHT':
      return { name: 'Cân nặng / chiều dài', short: 'CN / CD', chart: 'Cân nặng theo chiều dài' };
    case 'BMI_FOR_AGE':
      return { name: 'BMI / tuổi', short: 'BMI / tuổi', chart: 'BMI theo tuổi' };
    case 'HEAD_CIRCUMFERENCE_FOR_AGE':
      return { name: 'Vòng đầu / tuổi', short: 'VĐ / tuổi', chart: 'Vòng đầu theo tuổi' };
  }
}

export const SEX_LABEL: Record<GrowthSex, string> = { male: 'Bé trai', female: 'Bé gái' };

/** Màu badge nhãn theo mức (StatusBadge). */
export const TONE_BADGE: Record<GrowthTone, 'success' | 'warning' | 'danger'> = { normal: 'success', warning: 'warning', danger: 'danger' };

/** Đơn vị hiển thị của giá trị chỉ số. */
export function indicatorUnit(indicator: GrowthIndicator): string {
  switch (indicator) {
    case 'WEIGHT_FOR_AGE':
    case 'WEIGHT_FOR_LENGTH_HEIGHT':
      return 'kg';
    case 'BMI_FOR_AGE':
      return 'kg/m²';
    default:
      return 'cm';
  }
}

export function formatIndicatorValue(indicator: GrowthIndicator, value: number, band: GrowthBand): string {
  const digits = indicator === 'WEIGHT_FOR_AGE' || indicator === 'WEIGHT_FOR_LENGTH_HEIGHT' ? (band === '0-5' ? 2 : 1) : 1;
  return formatDecimal(value, digits);
}

/** Số đo mới nhất (danh sách máy chủ trả mới nhất trước) trong dải đã chọn. */
export function itemsInBand(items: readonly GrowthMeasurement[], band: GrowthBand): GrowthMeasurement[] {
  return items.filter((m) => measurementBand(m) === band);
}

/** Dải mặc định khi mở tab: dải của lần đo mới nhất, chưa có số đo thì theo tuổi hiện tại. */
export function defaultBand(items: readonly GrowthMeasurement[], ageYears: number): GrowthBand {
  const first = items[0];
  if (first) return measurementBand(first);
  return ageYears >= 5 ? '5-19' : '0-5';
}

// ---------------------------------------------------------------------------------------------------------------------------------- thẻ chỉ số

export interface IndicatorCard {
  indicator: GrowthIndicator;
  names: IndicatorNames;
  result: GrowthIndicatorResult | null;
  /** Lý do không có kết quả ("Chưa có số đo", "Không áp dụng: ..."). Null khi đã có kết quả. */
  missingReason: string | null;
  /** Z theo tuổi thực khi đang xem theo tuổi hiệu chỉnh, để so sánh. */
  chronologicalZ: number | null;
}

function missingReason(indicator: GrowthIndicator, band: GrowthBand, m: GrowthMeasurement): { text: string; notApplicable: boolean } {
  const lying = (m.age.effectiveDays ?? 0) < LYING_BELOW_DAYS;
  if (m.age.effectiveDays === null) return { text: 'Chưa tính được theo tuổi hiệu chỉnh', notApplicable: true };
  const hasWeight = m.weightGram !== null;
  const hasHeight = m.heightMm !== null;
  switch (indicator) {
    case 'WEIGHT_FOR_AGE':
      if (!hasWeight) return { text: 'Chưa có số đo', notApplicable: false };
      return band === '5-19' ? { text: 'WHO chỉ có chuẩn đến 10 tuổi', notApplicable: true } : { text: 'Chưa có chuẩn WHO', notApplicable: true };
    case 'LENGTH_HEIGHT_FOR_AGE':
      return hasHeight ? { text: 'Chưa có chuẩn WHO', notApplicable: true } : { text: 'Chưa có số đo', notApplicable: false };
    case 'HEAD_CIRCUMFERENCE_FOR_AGE':
      return m.headCircumferenceMm !== null ? { text: 'Chưa có chuẩn WHO', notApplicable: true } : { text: 'Chưa có số đo', notApplicable: false };
    case 'BMI_FOR_AGE':
      return hasWeight && hasHeight ? { text: 'Chưa có chuẩn WHO', notApplicable: true } : { text: 'Cần cả cân nặng và chiều cao', notApplicable: false };
    case 'WEIGHT_FOR_LENGTH_HEIGHT':
      if (!hasWeight || !hasHeight) return { text: 'Cần cả cân nặng và chiều dài', notApplicable: false };
      return lying
        ? { text: `Chiều dài ${formatDecimal(m.heightMm! / 10, 0)} cm ngoài chuẩn WHO (45–110 cm)`, notApplicable: true }
        : { text: `Chiều cao ${formatDecimal(m.heightMm! / 10, 0)} cm ngoài chuẩn WHO (65–120 cm)`, notApplicable: true };
  }
}

/** Thẻ chỉ số của lần đo mới nhất trong dải; `chronologicalLatest` là cùng lần đo tính theo tuổi thực (chỉ khi đang xem tuổi hiệu chỉnh). */
export function buildCards(latest: GrowthMeasurement | null, band: GrowthBand, chronologicalLatest: GrowthMeasurement | null): Array<IndicatorCard & { notApplicable: boolean }> {
  return BAND_INDICATORS[band].map((indicator) => {
    const result = latest?.results[indicator] ?? null;
    const reason = !result && latest ? missingReason(indicator, band, latest) : null;
    const chronological = latest?.age.corrected ? (chronologicalLatest?.results[indicator]?.z ?? null) : null;
    return {
      indicator,
      names: indicatorNames(indicator, band),
      result,
      missingReason: result ? null : (reason?.text ?? 'Chưa có số đo'),
      chronologicalZ: chronological,
      notApplicable: reason?.notApplicable ?? false,
    };
  });
}

/** Thẻ hiện cả giá trị lẫn phân vị: "8,45 kg · P38". */
export function cardSummary(card: IndicatorCard, band: GrowthBand): string {
  if (!card.result) return '';
  const { indicator, value, percentile } = card.result;
  return `${formatIndicatorValue(indicator, value, band)} ${indicatorUnit(indicator)} · ${formatPercentile(percentile)}`;
}

/** Dòng tóm tắt báo màu ở khung màn khám: số chỉ số lệch và nhãn của chúng. */
export function summarizeCards(results: readonly GrowthIndicatorResult[]): { flagged: GrowthIndicatorResult[]; tone: GrowthTone; implausible: boolean } {
  const flagged = results.filter((r) => r.tone !== 'normal');
  const tone: GrowthTone = flagged.some((r) => r.tone === 'danger') ? 'danger' : flagged.length > 0 ? 'warning' : 'normal';
  return { flagged, tone, implausible: results.some((r) => r.implausible) };
}

// ---------------------------------------------------------------------------------------------------------------------------------- biểu đồ

export type ChartTick = GrowthChartTick;
export type ChartPoint = GrowthChartPoint;

export interface ChartPlan {
  indicator: GrowthIndicator;
  title: string;
  subtitle: string;
  xLabel: string;
  xMin: number;
  xMax: number;
  ticks: ChartTick[];
  points: ChartPoint[];
  /** Truy vấn đường tham chiếu tương ứng. */
  referenceQuery: GetGrowthReferenceCurveQuery;
}

function ageTicks(fromMonths: number, toMonths: number): ChartTick[] {
  if (fromMonths >= 60) {
    const ticks: ChartTick[] = [];
    for (let m = fromMonths; m <= toMonths; m += 12) ticks.push({ value: m, label: String(m / 12) });
    return ticks;
  }
  const ticks: ChartTick[] = [];
  for (let m = fromMonths; m <= toMonths; m += 6) ticks.push({ value: m, label: String(m), ...(m > 0 && m % 12 === 0 ? { subLabel: `${m / 12} tuổi` } : {}) });
  return ticks;
}

function lengthTicks(fromCm: number, toCm: number): ChartTick[] {
  const ticks: ChartTick[] = [];
  for (let cm = Math.ceil(fromCm / 10) * 10; cm <= toCm; cm += 10) ticks.push({ value: cm, label: String(cm) });
  return ticks;
}

/**
 * Kế hoạch vẽ một biểu đồ. `items` là các lần đo trong dải (mới nhất trước). Cân nặng/chiều dài dùng trục chiều dài (nằm: 45–110 cm, đứng: 65–120 cm, theo lần đo mới nhất có điểm); các chỉ số
 * theo tuổi dùng trục tháng tuổi (0–60 tháng; 0–24 tháng khi mọi điểm đều ≤ 24 tháng và có hiệu chỉnh; 5–19 tuổi hiện theo năm). Null khi không có điểm nào và cũng không thể suy ra trục.
 */
export function buildChartPlan(args: { indicator: GrowthIndicator; band: GrowthBand; sex: GrowthSex; items: readonly GrowthMeasurement[]; corrected: boolean; dob: string }): ChartPlan {
  const { indicator, band, sex, items, corrected } = args;
  const names = indicatorNames(indicator, band);
  const withResult = items.filter((m) => m.results[indicator] !== undefined);
  const sexName = SEX_LABEL[sex];

  if (indicator === 'WEIGHT_FOR_LENGTH_HEIGHT') {
    const lying = withResult[0]?.results[indicator]?.lying ?? (withResult.length === 0 ? true : false);
    const matching = withResult.filter((m) => (m.results[indicator]?.lying ?? true) === lying);
    const [xMin, xMax] = lying ? [45, 110] : [65, 120];
    const points: ChartPoint[] = matching
      .filter((m) => m.heightMm !== null)
      .map((m) => {
        const r = m.results[indicator]!;
        const x = m.heightMm! / 10;
        return {
          id: m.vitalSignId,
          x,
          y: r.value,
          tone: r.tone,
          label: formatDecimal(r.value, 2),
          description: `${formatDayMonthYear(m.measuredOn)}: ${formatDecimal(r.value, 2)} kg, ${formatDecimal(x, 1)} cm, ${formatZ(r.z)}, ${r.label}`,
        };
      });
    return {
      indicator,
      title: names.chart,
      subtitle: `${sexName} · chuẩn WHO 0–5 tuổi`,
      xLabel: lying ? 'Chiều dài nằm (cm)' : 'Chiều cao đứng (cm)',
      xMin,
      xMax,
      ticks: lengthTicks(xMin, xMax),
      points,
      referenceQuery: { indicator, sex, kind: 'length', fromCm: xMin, toCm: xMax, stepCm: 0.5, lying: lying ? 'true' : 'false' },
    };
  }

  const pointsRaw = withResult.map((m) => ({ m, r: m.results[indicator]!, months: (m.age.effectiveDays ?? 0) / GROWTH_DAYS_PER_MONTH }));
  const anyCorrected = withResult.some((m) => m.age.corrected);
  const short = band === '0-5' && anyCorrected && pointsRaw.every((p) => p.months <= 24) && corrected;
  const [fromMonths, toMonths, stepMonths] = band === '5-19' ? [60, 228, 1] : short ? [0, 24, 0.5] : [0, 60, 1];
  const points: ChartPoint[] = pointsRaw.map(({ m, r, months }) => ({
    id: m.vitalSignId,
    x: months,
    y: r.value,
    tone: r.tone,
    label: formatIndicatorValue(indicator, r.value, band),
    description: `${formatDayMonthYear(m.measuredOn)}: ${formatIndicatorValue(indicator, r.value, band)} ${indicatorUnit(indicator)}, ${formatZ(r.z)}, ${r.label}`,
  }));
  const usesCorrected = corrected && anyCorrected;
  return {
    indicator,
    title: usesCorrected ? `${names.chart} hiệu chỉnh` : names.chart,
    subtitle: `${sexName} · chuẩn WHO ${band === '5-19' ? '5–19 tuổi' : short ? '0–2 tuổi' : '0–5 tuổi'}`,
    xLabel: band === '5-19' ? 'Tuổi (năm)' : 'Tuổi (tháng)',
    xMin: fromMonths,
    xMax: toMonths,
    ticks: ageTicks(fromMonths, toMonths),
    points,
    referenceQuery: { indicator, sex, kind: 'age', fromMonths, toMonths, stepMonths },
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------- bảng

export interface TableZCell {
  indicator: GrowthIndicator;
  text: string;
  tone: GrowthTone | null;
}

export interface TableRowModel {
  id: string;
  date: string;
  age: string;
  /** Dòng phụ dưới tuổi: tuổi hiệu chỉnh hoặc lý do chưa có chuẩn. */
  ageNote: string | null;
  branchName: string;
  weight: string;
  length: string;
  head: string;
  bmi: string;
  zs: TableZCell[];
}

function formatMeasure(valueTimes: number | null, divisor: number, digits: number): string {
  return valueTimes === null ? '—' : formatDecimal(valueTimes / divisor, digits);
}

export function buildTableRows(items: readonly GrowthMeasurement[], band: GrowthBand, dob: string): TableRowModel[] {
  const indicators = BAND_INDICATORS[band];
  return items.map((m) => {
    let ageNote: string | null = null;
    if (m.age.corrected) {
      ageNote = m.age.effectiveDays === null ? 'trước 40 tuần hiệu chỉnh, WHO chưa có chuẩn' : `hiệu chỉnh ${formatAgeBetween(addDaysToDate(dob, m.age.correctionDays), m.measuredOn)}`;
    }
    return {
      id: m.vitalSignId,
      date: formatDayMonthYear(m.measuredOn),
      age: formatAgeBetween(dob, m.measuredOn),
      ageNote,
      branchName: m.branchName,
      weight: formatMeasure(m.weightGram, 1000, band === '0-5' ? 2 : 1),
      length: formatMeasure(m.heightMm, 10, 1),
      head: formatMeasure(m.headCircumferenceMm, 10, 1),
      bmi: m.bmi === null ? '—' : formatDecimal(m.bmi, 1),
      zs: indicators.map((indicator) => {
        const r = m.results[indicator];
        return { indicator, text: r ? formatZShort(r.z) : '—', tone: r ? r.tone : null };
      }),
    };
  });
}

/** Tab Tăng trưởng chỉ có nghĩa với bệnh nhân từ 19 tuổi trở xuống (chuẩn WHO đến 19 tuổi). */
export const GROWTH_MAX_AGE_YEARS = 19;

export const GROWTH_FOOTER_NOTE = 'Chuẩn tăng trưởng WHO 2006 (0–5 tuổi) và WHO 2007 (5–19 tuổi). Kết quả chỉ để tham khảo, bác sĩ quyết định đánh giá.';
