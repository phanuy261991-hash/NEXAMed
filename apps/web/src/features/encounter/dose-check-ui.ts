import type { PrescriptionDoseCheck } from '@nexamed/shared';
import type { DoseLineState } from './DoseLineEditor';

/**
 * Kiểm soát liều ở màn kê đơn (docs/DECISIONS.md #334): hàm thuần nối kết quả `prescription.doseCheck` của máy chủ với các dòng đang soạn.
 * Mục đơn đổi id sau mỗi lần lưu nháp nên mọi thứ khớp theo `drugId` (bộ chọn thuốc không cho trùng thuốc trên đơn; dòng tự do không có kết quả).
 */
export type DoseFinding = PrescriptionDoseCheck['findings'][number];

/** `block` = đỏ, không bỏ qua được (phòng khám bật chặn ký + vi phạm loại chặn được); `ack` = đã bỏ qua; `warn` = vàng, có nút "Bỏ qua cảnh báo này". */
export function doseFindingState(finding: DoseFinding, blockEnabled: boolean): 'block' | 'ack' | 'warn' {
  if (blockEnabled && finding.severity === 'blockable') return 'block';
  return finding.acknowledged ? 'ack' : 'warn';
}

/** Tên các thuốc đang bị chặn ký (không trùng, theo thứ tự dòng); rỗng nếu không chặn hoặc chưa kiểm được liều. */
export function blockedDoseDrugNames(doseCheck: PrescriptionDoseCheck | null | undefined, lines: Pick<DoseLineState, 'drugId' | 'drugName'>[]): string[] {
  if (!doseCheck || doseCheck.unavailable || !doseCheck.blockEnabled) return [];
  const blocked = new Set(doseCheck.findings.filter((f) => f.severity === 'blockable').map((f) => f.drugId));
  const names: string[] = [];
  for (const l of lines) if (l.drugId && blocked.has(l.drugId) && !names.includes(l.drugName)) names.push(l.drugName);
  return names;
}

export function formatDoseValue(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

const positive = (text: string) => Number(text.replace(',', '.')) > 0;

/**
 * Nút "Áp dụng": "Khi cần" điền liều mỗi lần; "Theo buổi" điền các buổi ĐÃ có liều (giữ nhịp bác sĩ đã chọn), chưa buổi nào có liều thì Sáng – Trưa – Chiều.
 * Buổi không điền giữ nguyên giá trị hiện có.
 */
export function applySuggestionPatch(line: Pick<DoseLineState, 'doseMode' | 'doseMorning' | 'doseNoon' | 'doseAfternoon' | 'doseEvening'>, value: number): Partial<DoseLineState> {
  const v = formatDoseValue(value);
  if (line.doseMode === 'AS_NEEDED') return { singleDose: v };
  const slots = [
    ['doseMorning', line.doseMorning],
    ['doseNoon', line.doseNoon],
    ['doseAfternoon', line.doseAfternoon],
    ['doseEvening', line.doseEvening],
  ] as const;
  const filled = slots.filter(([, current]) => positive(current)).map(([field]) => field);
  const targets = filled.length > 0 ? filled : (['doseMorning', 'doseNoon', 'doseAfternoon'] as const);
  return Object.fromEntries(targets.map((field) => [field, v])) as Partial<DoseLineState>;
}
