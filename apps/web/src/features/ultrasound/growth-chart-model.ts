import type { PregnancyUltrasoundListResponse } from '@nexamed/shared';
import { BIOMETRY_KEYS, WHO_FETAL_GROWTH, WHO_FIRST_WEEK, WHO_LAST_WEEK, biometryText, biometryValue, percentileOf, thousands, weeksText, type BiometryKey, type UltrasoundMeasurements } from './ultrasound-model';

/** Dữ liệu vẽ biểu đồ tăng trưởng thai trên đường chuẩn WHO (gói Sản phụ khoa S4, docs/DECISIONS.md #363). */
export interface GrowthScan {
  itemId: string;
  on: string;
  /** Tuổi thai theo ngày dự sinh đang dùng; `null` thì không vẽ được, vẫn có ở bảng. */
  gestationalDays: number | null;
  measurements: UltrasoundMeasurements;
}
export interface GrowthPoint {
  week: number;
  value: number;
  alert: boolean;
  description: string;
}
export interface GrowthSeries {
  name: string | null;
  tone: 'blue' | 'teal' | 'violet' | 'amber';
  points: GrowthPoint[];
}
export interface GrowthChart {
  key: BiometryKey;
  max: number;
  step: number;
  /** Đường 5, 10, 50, 90, 95 từ tuần 14 đến 40. */
  curves: { percentile: 5 | 10 | 50 | 90 | 95; values: number[] }[];
  series: GrowthSeries[];
  /** Số mới nhất của một thai: "1.960 g". */
  latest: { text: string; alert: boolean } | null;
}

export const GROWTH_CHART_KEYS: readonly BiometryKey[] = ['EFW', 'HC', 'AC', 'BPD', 'FL'];
/** Bốn biểu đồ của trang in kèm. */
export const PRINT_CHART_KEYS: readonly BiometryKey[] = ['EFW', 'AC', 'HC', 'FL'];
const AXIS: Record<BiometryKey, { max: number; step: number }> = { EFW: { max: 5000, step: 1000 }, HC: { max: 400, step: 100 }, AC: { max: 400, step: 100 }, BPD: { max: 120, step: 20 }, FL: { max: 80, step: 20 } };
const CURVES = [
  { percentile: 5, column: 1 },
  { percentile: 10, column: 2 },
  { percentile: 50, column: 4 },
  { percentile: 90, column: 6 },
  { percentile: 95, column: 7 },
] as const;
const TONES = ['blue', 'teal', 'violet', 'amber'] as const;
const ddmmyyyy = (date: string): string => date.split('-').reverse().join('/');

/** Các lần siêu âm có ít nhất một số đo tăng trưởng, cũ nhất trước. `current` là lần đang nhập, thay cho bản đã lưu của chính nó. */
export function growthScans(list: PregnancyUltrasoundListResponse | undefined, current?: GrowthScan): GrowthScan[] {
  const saved = (list?.items ?? []).flatMap((i): GrowthScan[] => (i.measurements && i.itemId !== current?.itemId ? [{ itemId: i.itemId, on: i.on, gestationalDays: i.gestationalDays, measurements: i.measurements }] : []));
  return [...saved, ...(current ? [current] : [])]
    .filter((s) => s.measurements.kind !== 'NUCHAL' && s.measurements.fetuses.some((f) => BIOMETRY_KEYS.some((key) => biometryValue(f, key) !== null)))
    .sort((a, b) => a.on.localeCompare(b.on));
}

export const fetusNames = (scans: readonly GrowthScan[]): (string | null)[] => [...new Set(scans.flatMap((s) => s.measurements.fetuses.map((f) => f.name)))];

export function growthChart(key: BiometryKey, scans: readonly GrowthScan[]): GrowthChart {
  const names = fetusNames(scans);
  const series = names.map((name, i): GrowthSeries => ({
    name,
    tone: TONES[i % TONES.length]!,
    points: scans.flatMap((s) => {
      const fetus = s.measurements.fetuses.find((f) => f.name === name);
      const value = fetus ? biometryValue(fetus, key) : null;
      const week = (s.gestationalDays ?? -1) / 7;
      if (value === null || week < WHO_FIRST_WEEK || week > WHO_LAST_WEEK) return [];
      const reading = percentileOf(key, s.gestationalDays, value);
      const description = [name, `${ddmmyyyy(s.on)}, ${weeksText(s.gestationalDays)}`, biometryText(key, value), reading && `bách phân vị ${reading.text}`].filter(Boolean).join(', ');
      return [{ week, value, alert: reading !== null && reading.side !== 'NORMAL', description }];
    }),
  }));
  const last = series.length === 1 ? series[0]!.points.at(-1) : undefined;
  return {
    key,
    ...AXIS[key],
    curves: CURVES.map(({ percentile, column }) => ({ percentile, values: WHO_FETAL_GROWTH[key].map((row) => row[column]!) })),
    series,
    latest: last ? { text: biometryText(key, last.value), alert: last.alert } : null,
  };
}
export const axisText = (n: number): string => thousands(n);

/** Đẩy nhãn cuối đường cách nhau ít nhất `gap`, giữ thứ tự. `ys` từ trên xuống. */
export function spreadLabels(ys: readonly number[], gap: number): number[] {
  const out = [...ys];
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i]!, out[i - 1]! + gap);
  const shift = (out.reduce((a, b) => a + b, 0) - ys.reduce((a, b) => a + b, 0)) / Math.max(out.length, 1);
  return out.map((y) => y - shift);
}
