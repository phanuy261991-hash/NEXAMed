import type { PrescriptionItem } from '@nexamed/shared';
import type { DoseLineState } from './DoseLineEditor';
import { singleDoseText } from './prescription-dose-preview';

/**
 * Một dòng thuốc đang soạn. Liều theo buổi Sáng/Trưa/Chiều/Tối (docs/DECISIONS.md #196) hoặc kiểu "Khi cần" (#267: liều mỗi lần + số lượng nhập thẳng); số lượng của "Theo buổi" luôn TÍNH RA
 * (không nhập tay), theo đơn vị NHỎ NHẤT của thuốc (`unitCode` — CHỈ hiển thị, không có ô chọn đơn vị nào).
 */
export type DraftLine = DoseLineState & {
  /** Số ngày đã sửa RIÊNG (#241) — không đổi theo "số ngày chung" (số ngày của thuốc "Theo buổi" đầu tiên) nữa. Luôn `false` ở dòng đầu. */
  daysOwn: boolean;
};

export const DEFAULT_DURATION_DAYS = '5';

/** Thuốc độc lên đầu đơn, còn lại giữ thứ tự đang có (khớp `toxicFirst` ở packages/core; máy chủ sắp lại cùng quy tắc khi lưu). */
export function toxicLinesFirst<T extends { isToxic: boolean }>(lines: readonly T[]): T[] {
  return [...lines.filter((l) => l.isToxic), ...lines.filter((l) => !l.isToxic)];
}

/** Chuyển dòng `key` tới vị trí của dòng `targetKey`. Không đổi gì thì trả lại đúng mảng cũ. */
export function moveLine<T extends { key: string; isToxic: boolean }>(lines: T[], key: string, targetKey: string): T[] {
  const from = lines.findIndex((l) => l.key === key);
  const to = lines.findIndex((l) => l.key === targetKey);
  if (from < 0 || to < 0 || from === to) return lines;
  const rest = lines.filter((l) => l.key !== key);
  rest.splice(to, 0, lines[from]!);
  const next = toxicLinesFirst(rest);
  return next.every((l, i) => l === lines[i]) ? lines : next;
}

/** Dòng giữ "số ngày chung" của đơn = thuốc "Theo buổi" ĐẦU TIÊN (dòng "Khi cần" không có số ngày nên không làm chuẩn). */
export function masterLineOf(lines: DraftLine[]): DraftLine | undefined {
  return lines.find((l) => l.doseMode === 'SCHEDULED');
}

/** Số ngày chung của đơn = số ngày của thuốc "Theo buổi" đầu tiên (chốt qua mockup #241); chưa có thì mặc định 5. */
export function masterDaysOf(lines: DraftLine[]): string {
  return masterLineOf(lines)?.durationDays ?? DEFAULT_DURATION_DAYS;
}

/** Đánh dấu "chỉnh riêng" cho dòng có số ngày khác số ngày chung — dùng khi nạp cả cụm dòng (đơn đã lưu, đơn mẫu, đơn lần trước). */
export function markDaysOwn(lines: DraftLine[]): DraftLine[] {
  const master = masterLineOf(lines);
  const masterDays = masterDaysOf(lines);
  return lines.map((l) => ({ ...l, daysOwn: l.doseMode === 'SCHEDULED' && l !== master && l.durationDays !== masterDays }));
}

/** Đổi số ngày của một dòng: dòng giữ "số ngày chung" thì mọi dòng đang theo chung đổi theo; dòng khác thì thành "chỉnh riêng" (#241). */
export function withLineDays(lines: DraftLine[], key: string, value: string): DraftLine[] {
  const masterKey = masterLineOf(lines)?.key;
  return lines.map((l) => {
    if (l.key === key) return { ...l, durationDays: value, daysOwn: l.doseMode === 'SCHEDULED' && key !== masterKey };
    if (masterKey === key && l.doseMode === 'SCHEDULED' && !l.daysOwn) return { ...l, durationDays: value };
    return l;
  });
}

/** Dòng đã lưu → dòng đang soạn; mang theo kiểu kê (#267): "Khi cần" giữ liều mỗi lần + số lượng, không có số ngày (lấy số ngày mặc định để đổi sang "Theo buổi" được). */
export function itemToDraft(item: PrescriptionItem): DraftLine {
  return {
    key: item.id,
    drugId: item.drugId,
    drugName: item.drugName,
    unitCode: item.unitCode,
    doseMode: item.doseMode,
    doseMorning: String(item.doseMorning),
    doseNoon: String(item.doseNoon),
    doseAfternoon: String(item.doseAfternoon),
    doseEvening: String(item.doseEvening),
    // Dòng "Khi cần" chưa có số ngày tối đa thì để TRỐNG cho bác sĩ nhập, không tự điền.
    durationDays: item.durationDays === null ? (item.doseMode === 'AS_NEEDED' ? '' : DEFAULT_DURATION_DAYS) : String(item.durationDays),
    singleDose: singleDoseText(item.singleDose),
    quantity: item.doseMode === 'AS_NEEDED' ? String(item.quantity) : '',
    instruction: item.instruction ?? '',
    routeCode: item.routeCode ?? '',
    usageTiming: item.usageTiming,
    isSplittable: item.isSplittable,
    isToxic: item.isToxic,
    daysOwn: false,
  };
}

/** Tên thuốc tự do để so trùng: bỏ khoảng trắng thừa, không phân biệt hoa/thường. */
function normalizeFreeTextName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Khoá so trùng của một dòng thuốc: thuốc trong danh mục so theo `drugId`; thuốc tự do (`drugId = null`, chỉ có tên) so theo TÊN —
 * không được gom mọi thuốc tự do về một khoá chung, nếu không một dòng tự do đang có sẽ làm mất mọi dòng tự do khác của đơn cũ.
 */
function duplicateKeyOf(drugId: string | null, drugName: string): string {
  return drugId !== null ? `drug:${drugId}` : `free:${normalizeFreeTextName(drugName)}`;
}

/**
 * "Sao chép đơn thuốc lần khám trước" (docs/DECISIONS.md #196): thêm CẢ CỤM dòng của đơn đã ký gần nhất vào cuối đơn đang soạn,
 * bỏ qua thuốc đã có sẵn trong đơn (tránh kê trùng; thuốc danh mục so theo `drugId`, thuốc tự do so theo tên). Dòng sao chép nhận khoá mới
 * (`makeKey`) để không đụng id dòng cũ, giữ nguyên kiểu kê và số ngày của từng dòng (khác số ngày chung thì thành "chỉnh riêng").
 */
export function appendPreviousPrescriptionItems(draftLines: DraftLine[], previousItems: PrescriptionItem[], makeKey: () => string): DraftLine[] {
  const existing = new Set(draftLines.map((l) => duplicateKeyOf(l.drugId, l.drugName)));
  const additions = previousItems.filter((item) => !existing.has(duplicateKeyOf(item.drugId, item.drugName))).map((item) => ({ ...itemToDraft(item), key: makeKey() }));
  return markDaysOwn(toxicLinesFirst([...draftLines, ...additions]));
}
