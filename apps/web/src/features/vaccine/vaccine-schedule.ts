import type { DoseAgeBound, ReplaceVaccineDosesRequest, VaccineDoseItem, VaccineIntervalUnit } from '@nexamed/shared';

/**
 * Mô hình thuần của bảng "Lịch tiêm" (docs/DECISIONS.md #341): hàng nhập liệu ↔ yêu cầu gửi máy chủ, kiểm trước để báo đúng chỗ sai bằng tiếng Việt.
 * Máy chủ kiểm lại bằng `findVaccineScheduleProblem` — web không import hàm đó (apps/web chỉ import KIỂU từ `@nexamed/shared`), nên các quy tắc dưới đây khai song song và PHẢI giữ khớp.
 * Số mũi tự đánh theo thứ tự hàng (1, 2, 3…) nên "số mũi liên tục từ 1" luôn đúng; hàng nào là mũi nhắc lại do ô tích "Nhắc lại".
 */
export type AgeUnit = DoseAgeBound['unit'];

export const AGE_UNIT_OPTIONS: ReadonlyArray<{ value: AgeUnit; label: string }> = [
  { value: 'MONTH', label: 'tháng' },
  { value: 'DAY', label: 'ngày' },
  { value: 'YEAR', label: 'tuổi' },
];
export const INTERVAL_UNIT_OPTIONS: ReadonlyArray<{ value: VaccineIntervalUnit; label: string }> = [
  { value: 'WEEK', label: 'tuần' },
  { value: 'DAY', label: 'ngày' },
  { value: 'MONTH', label: 'tháng' },
];

/** Cùng hệ số quy đổi với `ageDays` của máy chủ (tháng 30,4375 ngày; năm 365,25 ngày) — chỉ để so sánh mốc tuổi. */
const DAYS_PER_UNIT: Record<AgeUnit, number> = { DAY: 1, MONTH: 30.4375, YEAR: 365.25 };
export const ageDays = (b: DoseAgeBound) => b.value * DAYS_PER_UNIT[b.unit];

const AGE_UNIT_WORD: Record<AgeUnit, string> = { DAY: 'ngày', MONTH: 'tháng', YEAR: 'tuổi' };
const INTERVAL_UNIT_WORD: Record<VaccineIntervalUnit, string> = { DAY: 'ngày', WEEK: 'tuần', MONTH: 'tháng' };

/** "2 tháng", "6 ngày", "5 tuổi"; không có mốc → "—". */
export function formatAge(age: DoseAgeBound | null): string {
  return age === null ? '—' : `${age.value} ${AGE_UNIT_WORD[age.unit]}`;
}
export function formatInterval(interval: { value: number; unit: VaccineIntervalUnit } | null): string {
  return interval === null ? '—' : `${interval.value} ${INTERVAL_UNIT_WORD[interval.unit]}`;
}

/** Một hàng của bảng; số ở dạng chuỗi để người dùng xoá trống/đang gõ dở không bị ép về 0. */
export interface DoseRow {
  /** Khoá React ổn định khi thêm/xoá hàng (không phải id máy chủ — lịch được thay nguyên cả bộ). */
  key: string;
  isBooster: boolean;
  minAgeValue: string;
  minAgeUnit: AgeUnit;
  recommendedAgeValue: string;
  recommendedAgeUnit: AgeUnit;
  intervalValue: string;
  intervalUnit: VaccineIntervalUnit;
  note: string;
}

let rowSeq = 0;
const nextKey = () => `dose-row-${++rowSeq}`;

export function emptyDoseRow(previous?: DoseRow): DoseRow {
  return {
    key: nextKey(),
    // Hàng mới nối tiếp: giữ đơn vị của hàng trước để người dùng không phải chọn lại.
    isBooster: previous?.isBooster ?? false,
    minAgeValue: '',
    minAgeUnit: previous?.minAgeUnit ?? 'MONTH',
    recommendedAgeValue: '',
    recommendedAgeUnit: previous?.minAgeUnit ?? 'MONTH',
    intervalValue: '',
    intervalUnit: previous?.intervalUnit ?? 'WEEK',
    note: '',
  };
}

export function rowsFromDoses(doses: readonly VaccineDoseItem[]): DoseRow[] {
  return [...doses]
    .sort((a, b) => a.doseNo - b.doseNo)
    .map((d) => ({
      key: nextKey(),
      isBooster: d.isBooster,
      minAgeValue: String(d.minAge.value),
      minAgeUnit: d.minAge.unit,
      recommendedAgeValue: d.recommendedAge ? String(d.recommendedAge.value) : '',
      recommendedAgeUnit: d.recommendedAge?.unit ?? d.minAge.unit,
      intervalValue: d.minInterval ? String(d.minInterval.value) : '',
      intervalUnit: d.minInterval?.unit ?? 'WEEK',
      note: d.note ?? '',
    }));
}

/** Số nguyên không âm từ chuỗi nhập; rỗng/không hợp lệ → `null`. */
function parseWhole(text: string): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  return Number(t);
}

export interface ScheduleIssue {
  /** Số thứ tự hàng (từ 1) bị sai; `null` = lỗi chung của cả lịch. */
  doseNo: number | null;
  message: string;
}

/**
 * Kiểm lịch ở trình duyệt. Trả mọi vấn đề (rỗng = hợp lệ). Hàng để TRỐNG HOÀN TOÀN (không tuổi, không ghi chú...) vẫn bị báo vì thiếu "Từ tuổi" — xoá hàng thừa bằng nút Xoá.
 */
export function validateDoseRows(rows: readonly DoseRow[]): ScheduleIssue[] {
  const issues: ScheduleIssue[] = [];
  if (rows.length > 20) issues.push({ doseNo: null, message: 'Tối đa 20 mũi cho một vắc-xin.' });
  rows.forEach((row, index) => {
    const doseNo = index + 1;
    const add = (message: string) => issues.push({ doseNo, message });
    const min = parseWhole(row.minAgeValue);
    if (min === null) add('Nhập "Từ tuổi" (số nguyên từ 0).');
    else if (min > 1200) add('"Từ tuổi" quá lớn.');
    if (row.recommendedAgeValue.trim() !== '') {
      const rec = parseWhole(row.recommendedAgeValue);
      if (rec === null || rec > 1200) add('"Tuổi khuyến nghị" phải là số nguyên từ 0.');
      else if (min !== null && ageDays({ value: rec, unit: row.recommendedAgeUnit }) < ageDays({ value: min, unit: row.minAgeUnit })) {
        add('Tuổi khuyến nghị không được nhỏ hơn tuổi tối thiểu.');
      }
    }
    if (row.intervalValue.trim() !== '') {
      const interval = parseWhole(row.intervalValue);
      if (doseNo === 1) add('Mũi 1 không có khoảng cách so với mũi trước.');
      else if (interval === null || interval < 1 || interval > 1200) add('"Cách mũi trước" phải là số nguyên từ 1.');
    }
    if (row.note.length > 200) add('Ghi chú tối đa 200 ký tự.');
    const prev = rows[index - 1];
    if (prev) {
      if (prev.isBooster && !row.isBooster) add('Mũi cơ bản phải đứng trước các mũi nhắc lại.');
      const prevMin = parseWhole(prev.minAgeValue);
      if (min !== null && prevMin !== null && ageDays({ value: min, unit: row.minAgeUnit }) < ageDays({ value: prevMin, unit: prev.minAgeUnit })) {
        add(`Tuổi tối thiểu không được nhỏ hơn mũi ${doseNo - 1}.`);
      }
    }
  });
  return issues;
}

/** Yêu cầu "thay cả lịch" — chỉ gọi khi `validateDoseRows` rỗng. */
export function buildDosesRequest(rows: readonly DoseRow[], version: number): ReplaceVaccineDosesRequest {
  return {
    version,
    doses: rows.map((row, index) => {
      const doseNo = index + 1;
      const rec = parseWhole(row.recommendedAgeValue);
      const interval = parseWhole(row.intervalValue);
      return {
        doseNo,
        isBooster: row.isBooster,
        minAge: { value: parseWhole(row.minAgeValue) ?? 0, unit: row.minAgeUnit },
        recommendedAge: row.recommendedAgeValue.trim() !== '' && rec !== null ? { value: rec, unit: row.recommendedAgeUnit } : null,
        minInterval: doseNo > 1 && row.intervalValue.trim() !== '' && interval !== null ? { value: interval, unit: row.intervalUnit } : null,
        note: row.note.trim() === '' ? null : row.note.trim(),
      };
    }),
  };
}

/** Bảng đã sửa so với lịch đang lưu chưa (để bật nút Lưu / cảnh báo). */
export function isScheduleDirty(rows: readonly DoseRow[], saved: readonly VaccineDoseItem[]): boolean {
  const base = rowsFromDoses(saved);
  if (base.length !== rows.length) return true;
  return rows.some((row, i) => {
    const b = base[i]!;
    return (
      row.isBooster !== b.isBooster ||
      row.minAgeValue.trim() !== b.minAgeValue ||
      row.minAgeUnit !== b.minAgeUnit ||
      row.recommendedAgeValue.trim() !== b.recommendedAgeValue ||
      (b.recommendedAgeValue !== '' && row.recommendedAgeUnit !== b.recommendedAgeUnit) ||
      row.intervalValue.trim() !== b.intervalValue ||
      (b.intervalValue !== '' && row.intervalUnit !== b.intervalUnit) ||
      row.note.trim() !== b.note
    );
  });
}
