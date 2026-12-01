import type { PatientVitalTrendItem, PatientVitalTrendResponse } from '@nexamed/shared';
import { computeBmi } from '../../shared/format/bmi';
import type { TrendPoint } from '../../shared/ui/TrendChart';
import { toVietnamDateString } from '../encounter/follow-up-date';

/**
 * Mô hình thuần cho tab "Sinh hiệu" của hộp "Diễn biến" (docs/DECISIONS.md #317): biến danh sách lần đo theo lượt khám thành chuỗi điểm cho từng đại lượng (mạch, huyết áp, nhiệt độ, SpO2, cân nặng, BMI),
 * kèm cờ Cao/Thấp theo dải bình thường do MÁY CHỦ trả (`ranges`, một nguồn với cảnh báo sinh hiệu ở core). Dải `null` (dưới 13 tuổi/chưa biết tuổi) → không đánh giá, chỉ vẽ đường giá trị.
 */
export type VitalMetricKey = 'pulse' | 'bp' | 'temperature' | 'spo2' | 'weight' | 'bmi';
export type VitalFlag = 'HIGH' | 'LOW' | 'NORMAL';

export interface VitalMetricDef {
  key: VitalMetricKey;
  label: string;
  unit: string;
  /** Số chữ số thập phân khi hiển thị. */
  decimals: number;
}

export const VITAL_METRICS: readonly VitalMetricDef[] = [
  { key: 'pulse', label: 'Mạch', unit: 'l/p', decimals: 0 },
  { key: 'bp', label: 'Huyết áp', unit: 'mmHg', decimals: 0 },
  { key: 'temperature', label: 'Nhiệt độ', unit: '°C', decimals: 1 },
  { key: 'spo2', label: 'SpO2', unit: '%', decimals: 0 },
  { key: 'weight', label: 'Cân nặng', unit: 'kg', decimals: 1 },
  { key: 'bmi', label: 'BMI', unit: 'kg/m²', decimals: 1 },
];

/** Một lần đo của một đại lượng: `value` là giá trị chính (huyết áp: tâm thu), `value2` chỉ có ở huyết áp (tâm trương). */
export interface VitalSample {
  id: string;
  encounterId: string;
  /** Ngày đo (giờ Việt Nam, `YYYY-MM-DD`). */
  date: string;
  value: number;
  value2: number | null;
  encounterNo: string | null;
  doctorName: string | null;
}

type Ranges = PatientVitalTrendResponse['ranges'];

/** Dải bình thường của đại lượng (huyết áp trả thêm dải tâm trương). `null` = không có dải (không đánh giá). BMI dùng thang người lớn châu Á đang tô ở dải sinh hiệu đầu màn khám (18,5 – 22,9). */
export function vitalBand(key: VitalMetricKey, ranges: Ranges): { low: number | null; high: number | null; low2: number | null; high2: number | null } | null {
  if (!ranges) return null;
  if (key === 'bp') return { low: ranges.bpSystolic.low, high: ranges.bpSystolic.high, low2: ranges.bpDiastolic.low, high2: ranges.bpDiastolic.high };
  if (key === 'pulse') return { ...ranges.pulse, low2: null, high2: null };
  if (key === 'temperature') return { ...ranges.temperatureC, low2: null, high2: null };
  if (key === 'spo2') return { ...ranges.spo2, low2: null, high2: null };
  if (key === 'bmi') return { low: 18.5, high: 22.9, low2: null, high2: null };
  return null; // cân nặng: không có dải bình thường
}

export function flagOf(value: number, low: number | null, high: number | null): VitalFlag | null {
  if (low === null && high === null) return null;
  if (low !== null && value < low) return 'LOW';
  if (high !== null && value > high) return 'HIGH';
  return 'NORMAL';
}

/** Cờ của một lần đo; huyết áp Cao/Thấp nếu MỘT trong hai số ngoài dải (Cao ưu tiên). Không có dải → `null`. */
export function sampleFlag(key: VitalMetricKey, sample: VitalSample, ranges: Ranges): VitalFlag | null {
  const band = vitalBand(key, ranges);
  if (!band) return null;
  const first = flagOf(sample.value, band.low, band.high);
  if (key !== 'bp' || sample.value2 === null) return first;
  const second = flagOf(sample.value2, band.low2, band.high2);
  if (first === 'HIGH' || second === 'HIGH') return 'HIGH';
  if (first === 'LOW' || second === 'LOW') return 'LOW';
  return first ?? second;
}

function round(value: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

/** Các lần đo của một đại lượng, CŨ → MỚI (lần không có giá trị chính bị bỏ). */
export function vitalSamples(key: VitalMetricKey, items: readonly PatientVitalTrendItem[]): VitalSample[] {
  const out: VitalSample[] = [];
  for (const item of [...items].reverse()) {
    let value: number | null = null;
    let value2: number | null = null;
    if (key === 'pulse') value = item.pulse;
    else if (key === 'bp') {
      value = item.bpSystolic;
      value2 = item.bpDiastolic;
    } else if (key === 'temperature') value = item.temperatureC;
    else if (key === 'spo2') value = item.spo2;
    else if (key === 'weight') value = item.weightGram !== null ? round(item.weightGram / 1000, 1) : null;
    else {
      const bmi = computeBmi(item.weightGram ?? undefined, item.heightMm ?? undefined);
      value = bmi === null ? null : round(bmi, 1);
    }
    if (value === null) continue;
    // Huyết áp thiếu một trong hai số thì bỏ cả lần đo (không vẽ nửa điểm).
    if (key === 'bp' && value2 === null) continue;
    out.push({ id: item.id, encounterId: item.encounterId, date: toVietnamDateString(item.measuredAt), value, value2, encounterNo: item.encounterNo, doctorName: item.doctorName });
  }
  return out;
}

/** Chữ giá trị của một lần đo, dấu phẩy thập phân kiểu Việt ("130/84", "36,7"). */
export function formatVitalValue(key: VitalMetricKey, sample: Pick<VitalSample, 'value' | 'value2'>): string {
  const def = VITAL_METRICS.find((m) => m.key === key)!;
  const main = round(sample.value, def.decimals).toFixed(def.decimals).replace('.', ',');
  if (key === 'bp') return `${main}/${sample.value2 ?? '—'}`;
  return main;
}

/** Tóm tắt một đại lượng cho danh sách bên trái: số lần đo (TOÀN BỘ lịch sử, không theo khoảng thời gian), lần gần nhất và cờ của lần đó. */
export function summarizeVitalMetric(key: VitalMetricKey, items: readonly PatientVitalTrendItem[], ranges: Ranges): { count: number; latest: VitalSample | null; flag: VitalFlag | null } {
  const samples = vitalSamples(key, items);
  const latest = samples[samples.length - 1] ?? null;
  return { count: samples.length, latest, flag: latest ? sampleFlag(key, latest, ranges) : null };
}

export interface VitalChartData {
  points: TrendPoint[];
  /** Đường thứ hai (huyết áp: tâm trương), cùng thứ tự điểm với `points`. */
  second?: { points: TrendPoint[]; low: number | null; high: number | null };
  low: number | null;
  high: number | null;
  /** Mới → cũ, cho bảng giá trị. */
  rows: Array<{ sample: VitalSample; /** Cờ tổng (huyết áp: gộp hai số). */ flag: VitalFlag | null; /** Cờ của số chính (huyết áp: tâm thu). */ flagMain: VitalFlag | null; /** Cờ tâm trương (chỉ huyết áp). */ flag2: VitalFlag | null }>;
}

const toneOf = (flag: VitalFlag | null): TrendPoint['tone'] => (flag === 'HIGH' ? 'high' : flag === 'LOW' ? 'low' : 'normal');
const FLAG_SUFFIX: Record<VitalFlag, string> = { HIGH: ' (cao)', LOW: ' (thấp)', NORMAL: '' };

/** Dữ liệu vẽ biểu đồ + bảng của một đại lượng sinh hiệu cho các lần đo đã lọc theo khoảng thời gian (`samples` cũ → mới). `marks` thêm ▲/▼ sau nhãn điểm (bản in đen trắng). */
export function buildVitalChart(key: VitalMetricKey, samples: readonly VitalSample[], ranges: Ranges, options: { marks?: boolean } = {}): VitalChartData {
  const band = vitalBand(key, ranges);
  const def = VITAL_METRICS.find((m) => m.key === key)!;
  const mark = (flag: VitalFlag | null) => (options.marks ? (flag === 'HIGH' ? ' ▲' : flag === 'LOW' ? ' ▼' : '') : '');
  const point = (s: VitalSample, value: number, flag: VitalFlag | null, label: string): TrendPoint => {
    const [y, m, d] = s.date.split('-');
    return {
      id: s.id,
      label: `${d}/${m}`,
      subLabel: y,
      value,
      valueLabel: `${label}${mark(flag)}`,
      tone: toneOf(flag),
      description: `${d}/${m}/${y}: ${label} ${def.unit}${FLAG_SUFFIX[flag ?? 'NORMAL']}`,
    };
  };
  const decimals = def.decimals;
  const fmt = (v: number) => v.toFixed(decimals).replace('.', ',');
  const flags = samples.map((s) => (band ? flagOf(s.value, band.low, band.high) : null));
  const flags2 = samples.map((s) => (band && key === 'bp' && s.value2 !== null ? flagOf(s.value2, band.low2, band.high2) : null));
  const points = samples.map((s, i) => point(s, s.value, flags[i] ?? null, fmt(s.value)));
  const second =
    key === 'bp'
      ? { points: samples.map((s, i) => point(s, s.value2 ?? 0, flags2[i] ?? null, String(s.value2 ?? '—'))), low: band?.low2 ?? null, high: band?.high2 ?? null }
      : undefined;
  const rows = samples
    .map((sample, i) => ({ sample, flag: key === 'bp' ? sampleFlag(key, sample, ranges) : (flags[i] ?? null), flagMain: flags[i] ?? null, flag2: flags2[i] ?? null }))
    .reverse();
  return { points, second, low: band?.low ?? null, high: band?.high ?? null, rows };
}
