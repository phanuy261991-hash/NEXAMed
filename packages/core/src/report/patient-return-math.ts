import { REPORT_AGE_BANDS, REPORT_AGE_GROUPS, type PatientReturnRateReport, type ReportAgeBand } from '@nexamed/shared';

/**
 * Phép tính thuần của báo cáo "Tỷ lệ quay lại" (gói Nhi N7, docs/DECISIONS.md #352). SQL đã đếm theo (tháng, nhóm tuổi, khối bệnh) của lượt khám đầu tiên trong kỳ, mỗi bệnh nhân đúng một dòng;
 * ở đây cộng lại theo từng chiều và đổi ra tỷ lệ. Mẫu số luôn là số người ĐÃ ĐỦ ngày theo dõi.
 */
export interface ReturnRaw {
  /** `YYYY-MM` của lượt khám đầu. */
  month: string;
  ageBand: ReportAgeBand;
  /** Khối ICD-10 của lượt khám đầu; `null` khi chưa ghi chẩn đoán. */
  diseaseCode: string | null;
  diseaseName: string;
  patients: number;
  matured: number;
  returned: number;
  scheduled: number;
}

type ReturnCounts = PatientReturnRateReport['summary'];

const round1 = (value: number): number => Math.round(value * 10) / 10;

function toCounts(rows: readonly ReturnRaw[]): ReturnCounts {
  const total = (key: 'patients' | 'matured' | 'returned' | 'scheduled') => rows.reduce((s, r) => s + r[key], 0);
  const [patients, matured, returned, scheduled] = [total('patients'), total('matured'), total('returned'), total('scheduled')];
  const returnedPercent = matured > 0 ? round1((returned / matured) * 100) : null;
  const scheduledPercent = matured > 0 ? round1((scheduled / matured) * 100) : null;
  return {
    patients,
    matured,
    returned,
    scheduled,
    self: returned - scheduled,
    returnedPercent,
    scheduledPercent,
    // Lấy hiệu của hai số đã làm tròn để "Tự quay lại" + "Theo hẹn" luôn đúng bằng "Quay lại" trên màn hình.
    selfPercent: returnedPercent === null || scheduledPercent === null ? null : round1(returnedPercent - scheduledPercent),
  };
}

export function summarizeReturnRate(rows: readonly ReturnRaw[], months: readonly string[], diseaseLimit: number | null): Pick<PatientReturnRateReport, 'summary' | 'byMonth' | 'byAge' | 'byDisease' | 'diseaseGroupCount'> {
  const diseases = new Map<string, ReturnRaw[]>();
  for (const r of rows) {
    if (r.diseaseCode === null) continue;
    const list = diseases.get(r.diseaseCode);
    if (list) list.push(r);
    else diseases.set(r.diseaseCode, [r]);
  }
  const byDisease = [...diseases.entries()]
    .map(([code, list]) => ({ code, name: list[0]!.diseaseName, ...toCounts(list) }))
    .sort((a, b) => b.matured - a.matured || b.patients - a.patients || a.code.localeCompare(b.code));
  return {
    summary: toCounts(rows),
    byMonth: months.map((month) => ({ month, ...toCounts(rows.filter((r) => r.month === month)) })),
    byAge: REPORT_AGE_BANDS.map((band) => ({ code: band, name: REPORT_AGE_GROUPS[band].label, ...toCounts(rows.filter((r) => r.ageBand === band)) })).filter((r) => r.patients > 0),
    byDisease: diseaseLimit === null ? byDisease : byDisease.slice(0, diseaseLimit),
    diseaseGroupCount: byDisease.length,
  };
}
