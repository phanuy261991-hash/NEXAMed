import type { PregnancyUltrasound, PregnancyUltrasoundListResponse } from '@nexamed/shared';
import type { AntenatalDraft } from '../antenatal/antenatal-view';
import { growthScans } from './growth-chart-model';
import { AMNIOTIC_LABELS, BIOMETRY_LABELS, biometryText, biometryValue, decimal, outOfRange, percentileOf, weeksText, type BiometryKey, type FetusScan, type UltrasoundMeasurements } from './ultrasound-model';

const lowerFirst = (s: string): string => s.charAt(0).toLocaleLowerCase('vi-VN') + s.slice(1);
const perFetus = (m: UltrasoundMeasurements, pick: (f: FetusScan) => string): string =>
  m.fetuses
    .flatMap((f) => {
      const text = pick(f);
      return text === '' ? [] : [f.name ? `${lowerFirst(f.name)} ${text}` : text];
    })
    .join(', ');

/** Dòng phụ của một lần siêu âm: "28 tuần. Cân nặng ước tính 1.145 g". */
export function scanSummary({ status, gestationalDays, measurements: m }: Pick<PregnancyUltrasound, 'status' | 'gestationalDays' | 'measurements'>): string {
  if (status === 'ORDERED') return 'Chưa gọi vào phòng';
  if (status === 'IN_PROGRESS') return 'Đã gọi vào phòng, chưa có kết quả';
  if (status === 'RESULTED') return 'Đã nhập kết quả, chờ duyệt';
  const weight = m ? perFetus(m, (f) => biometryText('EFW', f.efwGram)) : '';
  const crl = m ? perFetus(m, (f) => (f.crl === null ? '' : `${decimal(f.crl)} mm`)) : '';
  return [weeksText(gestationalDays), weight ? `Cân nặng ước tính ${weight}` : crl && `Chiều dài đầu mông ${crl}`].filter(Boolean).join('. ');
}

export interface ScanFinding {
  label: string;
  /** Từng thai; `alert` = ngoài khoảng 10 đến 90. */
  parts: { name: string | null; value: string; alert: boolean; note: string }[];
}
const FINDING_KEYS: readonly BiometryKey[] = ['EFW', 'AC', 'HC', 'FL'];
/** Các dòng số đo hiện ở phiếu khám thai. */
export function scanFindings(m: UltrasoundMeasurements, gestationalDays: number | null): ScanFinding[] {
  const biometry = FINDING_KEYS.map((key): ScanFinding => ({
    label: key === 'FL' ? 'Xương đùi' : BIOMETRY_LABELS[key],
    parts: m.fetuses.flatMap((f) => {
      const value = biometryValue(f, key);
      if (value === null) return [];
      const reading = percentileOf(key, gestationalDays, value);
      const alert = reading !== null && reading.side !== 'NORMAL';
      return [{ name: f.name, value: biometryText(key, value), alert, note: alert ? `bách phân vị ${reading.text}` : '' }];
    }),
  }));
  const amniotic = [m.amniotic && AMNIOTIC_LABELS[m.amniotic], m.afiCm !== null && `AFI ${decimal(m.afiCm)} cm`].filter(Boolean).join(', ');
  return [...biometry, { label: 'Nước ối', parts: amniotic ? [{ name: null, value: amniotic, alert: false, note: '' }] : [] }].filter((r) => r.parts.length > 0);
}
export const hasOutOfRange = (m: UltrasoundMeasurements, gestationalDays: number | null): boolean => outOfRange(m.fetuses, gestationalDays).length > 0;

/** Siêu âm đã duyệt của chính lượt khám này, có số đo. */
export const scanOfEncounter = (list: PregnancyUltrasoundListResponse | undefined, encounterId: string): PregnancyUltrasound | null =>
  list?.items.find((i) => i.encounterId === encounterId && i.measurements !== null && i.measurements.fetuses.some((f) => f.heartRate !== null || f.presentation !== null || biometryValue(f, 'EFW') !== null || f.ac !== null)) ?? null;

type FetusDrafts = AntenatalDraft['fetuses'];
const fetusAt = (m: UltrasoundMeasurements, fetuses: FetusDrafts, index: number): FetusScan | undefined => (fetuses.length === 1 ? m.fetuses[0] : m.fetuses.find((f) => f.name === fetuses[index]!.name));
/** Điền tim thai, ngôi thai còn trống ở phiếu khám thai; số bác sĩ đã gõ thì giữ. */
export const fillFromScan = (fetuses: FetusDrafts, m: UltrasoundMeasurements): FetusDrafts =>
  fetuses.map((f, i) => {
    const scan = fetusAt(m, fetuses, i);
    return scan ? { ...f, heartRate: f.heartRate || (scan.heartRate === null ? '' : String(scan.heartRate)), presentation: f.presentation || (scan.presentation ?? '') } : f;
  });
/** Phiếu đang có ít nhất một ô mang đúng số của siêu âm. */
export const usesScan = (fetuses: FetusDrafts, m: UltrasoundMeasurements): boolean =>
  fetuses.some((f, i) => {
    const scan = fetusAt(m, fetuses, i);
    return scan !== undefined && ((scan.heartRate !== null && f.heartRate === String(scan.heartRate)) || (scan.presentation !== null && f.presentation === scan.presentation));
  });

/** Bảng "Các lần siêu âm" của Tóm tắt thai kỳ, cũ nhất trước. */
export const scanTable = (list: PregnancyUltrasoundListResponse | null): string[][] =>
  growthScans(list ?? undefined).flatMap((s) =>
    s.measurements.fetuses.map((f) => [
      [s.on.split('-').reverse().join('/'), f.name && lowerFirst(f.name)].filter(Boolean).join(', '),
      weeksText(s.gestationalDays),
      ...(['BPD', 'HC', 'AC', 'FL', 'EFW'] as const).map((key) => biometryText(key, biometryValue(f, key))),
    ]),
  );
