import type { AntenatalMilestone, AntenatalSchedule, AntenatalVisit, CareEpisode, CurrentMedicationsResponse, ObgynHistory, PatientDetail, PregnancyUltrasoundListResponse } from '@nexamed/shared';
import { PREGNANCY_RISK_LEVEL_LABELS, datingSourceText, formatDay, formatGestationalAge, gestationalDaysOn, riskReasonText } from '../care-episode/pregnancy-view';
import { RESTRICTED_INFO_NOTICE, formatPara } from '../obgyn-history/obgyn-history-view';
import { antenatalRows, bloodPressureText, decimalText, heartRateText, measuresOf, URINE_PROTEIN_LABELS } from './antenatal-view';
import { scanTable } from '../ultrasound/scan-summary';
import { milestoneOutcome } from './milestone-view';

/** Mô hình thuần của ba giấy đưa mẹ (gói Sản phụ khoa S3, docs/DECISIONS.md #362): phiếu khám thai, tóm tắt thai kỳ, phiếu đếm cử động thai. */
export type AntenatalPaper = 'visit' | 'summary' | 'kicks';
export const ANTENATAL_PAPER_LABELS: Record<AntenatalPaper, string> = { visit: 'Phiếu khám thai', summary: 'Tóm tắt thai kỳ', kicks: 'Phiếu đếm cử động thai' };

export interface AntenatalPrintData {
  patient: Pick<PatientDetail, 'fullName' | 'patientCode' | 'dob' | 'phone' | 'allergens'>;
  /** `null` khi người in không xem được hồ sơ thai kỳ (điều dưỡng). */
  episode: Pick<CareEpisode, 'dueDate' | 'datingMethod' | 'fetusCount' | 'riskLevel' | 'riskFactors' | 'riskOther'> | null;
  /** Mới nhất trước. */
  visits: AntenatalVisit[];
  fetusCount: number;
  prePregnancyWeightGram: number | null;
  heightMm: number | null;
  gestationalDays: number | null;
  milestones: AntenatalMilestone[];
  /** `null` khi người in không xem được kết quả siêu âm. */
  ultrasounds: PregnancyUltrasoundListResponse | null;
  history: Pick<ObgynHistory, 'para' | 'hasHidden'> | null;
  medications: CurrentMedicationsResponse | null;
  dangerSigns: AntenatalSchedule['dangerSigns'];
}
export type InfoRow = [label: string, value: string];
const filled = (rows: InfoRow[]): InfoRow[] => rows.filter(([, value]) => value !== '');

const paraText = (h: AntenatalPrintData['history']): string => (h?.para ? formatPara(h.para) : h?.hasHidden ? RESTRICTED_INFO_NOTICE : '');
const age = (days: number | null): string => (days === null ? '' : formatGestationalAge(days));

/** Dấu hiệu nguy hiểm của 3 tháng tương ứng; chưa rõ tuổi thai thì gộp cả ba, không lặp. */
export function dangerSignsFor(signs: AntenatalSchedule['dangerSigns'], gestationalDays: number | null): string[] {
  const chosen = gestationalDays === null ? signs : [signs[gestationalDays < 14 * 7 ? 0 : gestationalDays < 28 * 7 ? 1 : 2]];
  return [...new Set(chosen.flatMap((s) => s.split('\n')).map((s) => s.trim()).filter(Boolean))];
}

/** Dòng "Nhóm máu" lấy từ kết quả của các mốc: "ABO A, Rh Dương". */
export function bloodGroupText(milestones: readonly AntenatalMilestone[]): string {
  return milestones
    .flatMap((m) => m.resultText?.split(', ') ?? [])
    .filter((part) => /nhóm máu|\bABO\b|\bRh\b/i.test(part))
    .map((part) => part.replace(/nhóm máu\s*/i, '').trim())
    .join(', ');
}

const VISIT_ROWS = ['Cân nặng', 'Huyết áp', 'Phù', 'Protein niệu', 'Bề cao tử cung', 'Tim thai', 'Kết luận'];
export interface VisitPaper {
  /** Lần khám thứ mấy trong thai kỳ. */
  order: number;
  visit: AntenatalVisit;
  info: InfoRow[];
  findings: InfoRow[];
  dangerSigns: string[];
}
/** `null` khi lượt chưa có phiếu khám thai. */
export function visitPaper(data: AntenatalPrintData, encounterId: string): VisitPaper | null {
  const index = data.visits.findIndex((v) => v.encounterId === encounterId);
  const visit = data.visits[index];
  if (!visit) return null;
  const context = { gestationalDays: visit.gestationalDays, fetusCount: data.fetusCount, prePregnancyWeightGram: data.prePregnancyWeightGram, heightMm: visit.vitals?.heightMm ?? data.heightMm };
  return {
    order: data.visits.length - index,
    visit,
    info: filled([
      ['Họ và tên', data.patient.fullName],
      ['Mã bệnh nhân', data.patient.patientCode],
      ['Ngày sinh', formatDay(data.patient.dob)],
      ['PARA', paraText(data.history)],
      ['Tuổi thai', age(visit.gestationalDays)],
      ['Dự sinh', data.episode?.dueDate ? formatDay(data.episode.dueDate) : ''],
    ]),
    findings: antenatalRows(visit.exam, visit.vitals, context).flatMap((r): InfoRow[] => (VISIT_ROWS.includes(r.label) ? [[r.label, r.value]] : [])),
    dangerSigns: dangerSignsFor(data.dangerSigns, visit.gestationalDays),
  };
}

export interface SummaryPaper {
  info: InfoRow[];
  /** Mốc, ngày, kết quả; chỉ mốc đã có kết quả hoặc đã đánh dấu. */
  milestones: [string, string, string][];
  /** Ngày, tuổi thai, lưỡng đỉnh, chu vi đầu, chu vi bụng, xương đùi, cân nặng; cũ nhất trước. */
  scans: string[][];
  /** Ngày, tuổi thai, cân nặng, huyết áp, protein niệu, bề cao TC, tim thai; cũ nhất trước. */
  visits: string[][];
  medications: string;
}
export function summaryPaper(data: AntenatalPrintData, today: string): SummaryPaper {
  const { patient, episode } = data;
  const days = episode?.dueDate ? gestationalDaysOn(episode.dueDate, today) : data.gestationalDays;
  const source = episode ? datingSourceText(episode.datingMethod, null) : '';
  const risk = episode?.riskLevel ? [PREGNANCY_RISK_LEVEL_LABELS[episode.riskLevel], riskReasonText(episode)].filter(Boolean).join(': ') : '';
  const meds = data.medications ? [...data.medications.fromPrescriptions.map((m) => m.drugName), ...data.medications.external.map((m) => m.displayName)] : [];
  return {
    info: filled([
      ['Họ và tên', patient.fullName],
      ['Mã bệnh nhân', patient.patientCode],
      ['Ngày sinh', formatDay(patient.dob)],
      ['Điện thoại', patient.phone],
      ['Tuổi thai', age(days)],
      ['Dự sinh', episode?.dueDate ? [formatDay(episode.dueDate), source.toLocaleLowerCase('vi-VN')].filter(Boolean).join(', ') : ''],
      ['PARA', paraText(data.history)],
      ['Số thai', String(data.fetusCount)],
      ['Nhóm máu', bloodGroupText(data.milestones)],
      ['Dị ứng', patient.allergens.map((a) => a.name).join(', ')],
      ['Nguy cơ', risk],
    ]),
    milestones: data.milestones
      .filter((m) => m.status === 'DONE' || m.status === 'ELSEWHERE' || m.status === 'DECLINED')
      .map((m) => [m.name, m.doneOn ? formatDay(m.doneOn) : '', milestoneOutcome({ ...m, doneOn: null }, null) || (m.status === 'DECLINED' ? 'Người bệnh từ chối' : 'Đã làm')]),
    scans: scanTable(data.ultrasounds),
    visits: [...data.visits].reverse().map((v) => {
      const m = measuresOf(v.exam, v.vitals, { gestationalDays: v.gestationalDays, fetusCount: data.fetusCount, prePregnancyWeightGram: data.prePregnancyWeightGram, heightMm: null });
      return [
        formatDay(v.visitOn),
        age(v.gestationalDays),
        m.weightGram === null ? '' : `${decimalText(m.weightGram, 1000)} kg`,
        bloodPressureText(v.vitals),
        m.urineProtein ? URINE_PROTEIN_LABELS[m.urineProtein] : '',
        m.fundalHeightMm === null ? '' : `${decimalText(m.fundalHeightMm, 10)} cm`,
        heartRateText(v.exam),
      ];
    }),
    medications: [...new Set(meds)].join(', '),
  };
}

export const KICK_COUNT_DAYS = 14;
const DAY_MS = 86_400_000;
export const kickCountDays = (from: string): string[] => Array.from({ length: KICK_COUNT_DAYS }, (_, i) => formatDay(new Date(Date.parse(`${from}T00:00:00Z`) + i * DAY_MS).toISOString().slice(0, 10)));
