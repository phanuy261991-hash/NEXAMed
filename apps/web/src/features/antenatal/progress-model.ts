import type { AntenatalVisit, AntenatalVisitListResponse } from '@nexamed/shared';
import { formatDay, formatGestationalAge } from '../care-episode/pregnancy-view';
import type { WeekSeries } from './WeekChart';
import { ANTENATAL_ALERT_THRESHOLDS, antenatalAlerts, bmiOf, fundalHeightBandMm, gainBandGram, measuresOf, recommendedGainGram } from './antenatal-view';

/** Dữ liệu vẽ ba biểu đồ Diễn biến thai kỳ (gói Sản phụ khoa S3, docs/DECISIONS.md #362). Lần khám chưa rõ tuổi thai không vẽ được, vẫn có ở bảng. */
interface ChartModel {
  series: WeekSeries[];
  min: number;
  max: number;
  step: number;
  band?: { week: number; low: number; high: number }[];
}
type Point = WeekSeries['points'][number];

const weekOf = (days: number): number => days / 7;
const oneDecimal = (n: number): number => Math.round(n * 10) / 10;
const number = (n: number): string => String(n).replace('.', ',');

/** Trục tròn bước, luôn chứa mọi giá trị và mốc `floor`, `ceil`. */
function axis(values: readonly number[], step: number, floor: number, ceil: number): { min: number; max: number; step: number } {
  return { min: Math.min(floor, Math.floor(Math.min(...values) / step) * step), max: Math.max(ceil, Math.ceil(Math.max(...values) / step) * step), step };
}

function pointsOf(items: readonly AntenatalVisit[], pick: (v: AntenatalVisit) => { value: number; alert: boolean; text: string } | null): Point[] {
  return [...items].reverse().flatMap((v) => {
    const p = v.gestationalDays === null ? null : pick(v);
    return p ? [{ week: weekOf(v.gestationalDays!), value: p.value, alert: p.alert, description: `${formatDay(v.visitOn)}, thai ${formatGestationalAge(v.gestationalDays!)}: ${p.text}` }] : [];
  });
}

const hasAlert = (data: AntenatalVisitListResponse, v: AntenatalVisit, field: string): boolean =>
  antenatalAlerts(measuresOf(v.exam, v.vitals, { gestationalDays: v.gestationalDays, fetusCount: data.fetusCount, prePregnancyWeightGram: data.prePregnancyWeightGram, heightMm: v.vitals?.heightMm ?? data.heightMm })).some(
    (a) => a.field === field,
  );

const GAIN_WEEKS = [4, 13, 40, 42];
/** `null` khi chưa có cân nặng trước mang thai hoặc chưa cân lần nào. */
export function weightGainChart(data: AntenatalVisitListResponse): ChartModel | null {
  const before = data.prePregnancyWeightGram;
  if (before === null) return null;
  const points = pointsOf(data.items, (v) => {
    if (v.vitals?.weightGram == null) return null;
    const value = oneDecimal((v.vitals.weightGram - before) / 1000);
    return { value, alert: hasAlert(data, v, 'weightGain'), text: `${number(value)} kg` };
  });
  if (points.length === 0) return null;
  const bmi = bmiOf(before, data.heightMm);
  const total = bmi === null || data.fetusCount !== 1 ? null : recommendedGainGram(bmi);
  const band = total
    ? GAIN_WEEKS.map((week) => {
        const b = gainBandGram(week * 7, total);
        return { week, low: b.min / 1000, high: b.max / 1000 };
      })
    : undefined;
  return { series: [{ name: 'Tăng cân', tone: 'blue', points }], ...axis([...points.map((p) => p.value), ...(band ?? []).map((b) => b.high)], 3, 0, 18), band };
}

export function bloodPressureSeries(items: readonly AntenatalVisit[]): ChartModel | null {
  const T = ANTENATAL_ALERT_THRESHOLDS;
  const line = (key: 'bpSystolic' | 'bpDiastolic') =>
    pointsOf(items, (v) => {
      const value = v.vitals?.[key];
      return value == null ? null : { value, alert: value >= T[key], text: `${v.vitals!.bpSystolic ?? '?'}/${v.vitals!.bpDiastolic ?? '?'} mmHg` };
    });
  const [systolic, diastolic] = [line('bpSystolic'), line('bpDiastolic')];
  if (systolic.length + diastolic.length === 0) return null;
  return {
    series: [
      { name: 'Tối đa', tone: 'blue', points: systolic },
      { name: 'Tối thiểu', tone: 'teal', points: diastolic },
    ],
    ...axis([...systolic, ...diastolic].map((p) => p.value), 20, 60, 160),
  };
}

export function fundalHeightChart(data: AntenatalVisitListResponse): ChartModel | null {
  const points = pointsOf(data.items, (v) => {
    const mm = v.exam?.fundalHeightMm ?? v.vitals?.fundalHeightMm ?? null;
    return mm === null ? null : { value: mm / 10, alert: hasAlert(data, v, 'fundalHeight'), text: `${number(mm / 10)} cm` };
  });
  if (points.length === 0) return null;
  const band =
    data.fetusCount === 1
      ? [20, 36].map((week) => {
          const b = fundalHeightBandMm(week * 7)!;
          return { week, low: b.min / 10, high: b.max / 10 };
        })
      : undefined;
  return { series: [{ name: 'Bề cao tử cung', tone: 'blue', points }], ...axis(points.map((p) => p.value), 5, 10, 40), band };
}
