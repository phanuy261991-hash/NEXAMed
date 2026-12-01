import type { PatientIndicatorTrendResponse, PatientVitalTrendResponse } from '@nexamed/shared';
import type { TrendPoint } from '../../shared/ui/TrendChart';
import { classifyBmi } from '../encounter/clinical-display';
import { formatDateStringVi, toVietnamDateString } from '../encounter/follow-up-date';
import type { ProgressPrintChart } from './ProgressPrintView';
import { inProgressRange, type ProgressRange } from './progress-range';
import { buildVitalChart, formatVitalValue, vitalSamples, VITAL_METRICS, type VitalFlag, type VitalMetricKey } from './vital-trend-model';

/** Dựng dữ liệu bản in "Diễn biến" (docs/DECISIONS.md #317) từ dữ liệu đã tải; hàm thuần để kiểm bằng test. */

const FLAG_TEXT: Record<VitalFlag, string> = { HIGH: 'Cao', LOW: 'Thấp', NORMAL: 'Bình thường' };
const comma = (text: string) => text.replace('.', ',');

/** Các biểu đồ xét nghiệm để in: mỗi chỉ số đã tích một biểu đồ (điểm trong khoảng thời gian đang chọn); chỉ số không còn lần đo nào trong khoảng thì bỏ. */
export function labPrintCharts(trends: ReadonlyArray<PatientIndicatorTrendResponse | undefined>, range: ProgressRange, today: string): ProgressPrintChart[] {
  const charts: ProgressPrintChart[] = [];
  for (const trend of trends) {
    if (!trend) continue;
    const points = trend.points.filter((p) => inProgressRange(toVietnamDateString(p.signedAt), range, today));
    if (points.length === 0) continue;
    const latest = points[points.length - 1]!;
    const chartPoints: TrendPoint[] = points.map((p) => {
      const date = formatDateStringVi(toVietnamDateString(p.signedAt));
      const mark = p.flag === 'HIGH' ? ' ▲' : p.flag === 'LOW' ? ' ▼' : '';
      return {
        id: p.itemId,
        label: date.slice(0, 5),
        subLabel: date.slice(6),
        value: p.value,
        valueLabel: `${comma(p.valueText)}${mark}`,
        tone: p.flag === 'HIGH' ? 'high' : p.flag === 'LOW' ? 'low' : 'normal',
        description: `${date}: ${comma(p.valueText)}`,
      };
    });
    charts.push({
      key: `${trend.code}\u0000${trend.unit ?? ''}`,
      title: trend.name,
      unit: trend.unit,
      note: latest.referenceText ? `Khoảng tham chiếu ${latest.referenceText}` : null,
      points: chartPoints,
      low: latest.low,
      high: latest.high,
      heads: ['Ngày', 'Kết quả', 'Đánh giá', 'Nguồn'],
      rows: [...points].reverse().map((p) => [
        formatDateStringVi(toVietnamDateString(p.signedAt)),
        comma(p.valueText),
        p.flag === 'HIGH' ? 'Cao' : p.flag === 'LOW' ? 'Thấp' : p.flag === 'NORMAL' ? 'Bình thường' : '—',
        p.partnerName ? `Đối tác ${p.partnerName}` : 'Phòng khám',
      ]),
    });
  }
  return charts;
}

/** Các biểu đồ sinh hiệu để in: cả sáu đại lượng (đại lượng không có lần đo nào trong khoảng thì bỏ). */
export function vitalPrintCharts(data: Pick<PatientVitalTrendResponse, 'items' | 'ranges'>, range: ProgressRange, today: string): ProgressPrintChart[] {
  const charts: ProgressPrintChart[] = [];
  for (const def of VITAL_METRICS) {
    const samples = vitalSamples(def.key, data.items).filter((s) => inProgressRange(s.date, range, today));
    if (samples.length === 0) continue;
    const chart = buildVitalChart(def.key, samples, data.ranges, { marks: true });
    const isBp = def.key === 'bp';
    const evaluation = (key: VitalMetricKey, flag: VitalFlag | null, value: number) => (flag === null ? '—' : key === 'bmi' ? classifyBmi(value).label : FLAG_TEXT[flag]);
    charts.push({
      key: def.key,
      title: def.label,
      unit: def.unit,
      note: data.ranges === null ? 'Chưa đánh giá Cao/Thấp cho bệnh nhân dưới 13 tuổi' : null,
      points: chart.points,
      second: chart.second,
      low: chart.low,
      high: chart.high,
      heads: isBp ? ['Ngày', 'Tâm thu', 'Tâm trương', 'Đánh giá'] : ['Ngày', 'Giá trị', 'Đánh giá'],
      rows: chart.rows.map(({ sample, flag }) =>
        isBp
          ? [formatDateStringVi(sample.date), String(sample.value), String(sample.value2), evaluation(def.key, flag, sample.value)]
          : [formatDateStringVi(sample.date), formatVitalValue(def.key, sample), evaluation(def.key, flag, sample.value)],
      ),
    });
  }
  return charts;
}

const GENDER_TEXT: Record<string, string> = { male: 'Nam', female: 'Nữ', other: 'Khác' };

/** Dòng người bệnh ở đầu bản in "Diễn biến": "Tên · Giới · N tuổi · Mã BN: …" (bỏ phần nào chưa biết). */
export function progressPatientLine(p: { name: string; gender: string | null; ageYears: number | null; code: string }): string {
  const parts = [p.name, p.gender ? (GENDER_TEXT[p.gender] ?? '') : '', p.ageYears !== null ? `${p.ageYears} tuổi` : '', `Mã BN: ${p.code}`].filter((x) => x !== '');
  return parts.join(' · ');
}
