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

/** Câu cạnh nút ký khi có liều đang bị chặn; rỗng là không chặn. */
export function doseSignBlock(doseCheck: PrescriptionDoseCheck | null | undefined): string {
  if (!doseCheck || doseCheck.unavailable || !doseCheck.blockEnabled) return '';
  const blocked = doseCheck.findings.filter((f) => f.severity === 'blockable');
  if (blocked.length === 0) return '';
  return blocked.some((f) => f.code === 'CONTRAINDICATED_AGE') ? 'Có thuốc không dùng cho tuổi này. Đổi thuốc trước khi ký.' : 'Có liều vượt mức tối đa. Sửa liều trước khi ký.';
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
