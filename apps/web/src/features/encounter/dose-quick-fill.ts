/**
 * Dải "Nhập nhanh" của dòng thuốc (docs/DECISIONS.md #335, mockup phương án B đã duyệt): "Mỗi lần × Số lần/ngày × Số ngày" tự rải liều vào bốn buổi, hoặc nhập "Cách nhau N tiếng".
 * Logic thuần (không React) để test được; số liều là số thực đã nằm trên lưới của thuốc, nơi gọi quyết định hiển thị.
 */
export type DoseQuad = readonly [number, number, number, number];

/** Một ngày chỉ có bốn buổi Sáng/Trưa/Chiều/Tối nên số lần tối đa là 4. */
export const MAX_TIMES_PER_DAY = 4;

/** Buổi dùng theo số lần/ngày (chỉ số 0 = Sáng, 1 = Trưa, 2 = Chiều, 3 = Tối) — khớp các dãy liều gợi ý cũ: 2 lần = Sáng + Tối, 3 lần = Sáng + Trưa + Tối. */
const SLOTS_BY_TIMES: Record<number, readonly number[]> = {
  1: [0],
  2: [0, 3],
  3: [0, 1, 3],
  4: [0, 1, 2, 3],
};

/** Rải `perDose` vào các buổi của `times` lần/ngày. `null` nếu số lần không nằm trong 1–4 hoặc liều không dương. */
export function spreadDose(perDose: number, times: number): [number, number, number, number] | null {
  const slots = SLOTS_BY_TIMES[times];
  if (!slots || !(perDose > 0)) return null;
  const result: [number, number, number, number] = [0, 0, 0, 0];
  for (const slot of slots) result[slot] = perDose;
  return result;
}

/** Bốn liều đang nhập có đúng là "một liều đều nhau × N lần" không: có thì trả lại (liều mỗi lần, số lần) để dải nhập nhanh hiện lại, không thì `null` (liều lệch tay). */
export function inferQuickFill(doses: DoseQuad): { perDose: number; times: number } | null {
  const used = doses.map((d, i) => ({ d, i })).filter((x) => x.d > 0);
  if (used.length === 0) return null;
  const perDose = used[0]!.d;
  if (used.some((x) => x.d !== perDose)) return null;
  const slots = used.map((x) => x.i);
  const times = used.length;
  const expected = SLOTS_BY_TIMES[times];
  if (!expected || expected.length !== slots.length || expected.some((s, k) => s !== slots[k])) return null;
  return { perDose, times };
}

/** Số tiếng giữa hai lần dùng khi chia đều 24 tiếng: 4 lần → 6, 3 lần → 8, 2 lần → 12, 1 lần → 24. */
export function gapHoursFromTimes(times: number): number | null {
  return SLOTS_BY_TIMES[times] ? 24 / times : null;
}

export type GapOutcome =
  /** Chia đều 24 tiếng ra được `times` lần (1–4): tự điền số lần. */
  | { kind: 'ok'; times: number }
  /** Cách nhau quá dày, cần hơn 4 lần mỗi ngày: gợi ý kiểu "Khi cần" (tối đa `maxPerDay` lần, cách nhau tối thiểu `gap` tiếng). */
  | { kind: 'tooMany'; gap: number; maxPerDay: number }
  /** Không chia đều 24 tiếng (7, 9, 10... tiếng): gợi ý kiểu "Khi cần". */
  | { kind: 'uneven'; gap: number; maxPerDay: number };

/** Đổi "cách nhau `gap` tiếng" thành số lần/ngày. `null` nếu `gap` không phải số nguyên 1–24. */
export function timesFromGapHours(gap: number): GapOutcome | null {
  if (!Number.isInteger(gap) || gap < 1 || gap > 24) return null;
  const maxPerDay = Math.floor(24 / gap);
  if (24 / gap > MAX_TIMES_PER_DAY) return { kind: 'tooMany', gap, maxPerDay };
  if (24 % gap !== 0) return { kind: 'uneven', gap, maxPerDay };
  return { kind: 'ok', times: 24 / gap };
}

const GAP_SENTENCE_PATTERN = /Uống cách nhau \d+ tiếng/;

/**
 * Chèn/đổi câu "Uống cách nhau N tiếng" ở ĐẦU hướng dẫn dùng, giữ phần còn lại ("Uống cách nhau 12 tiếng, sau ăn"). Đã có câu cũ thì đổi số tiếng tại chỗ, không chèn thêm.
 */
export function withGapSentence(instruction: string, gap: number): string {
  const sentence = `Uống cách nhau ${gap} tiếng`;
  if (GAP_SENTENCE_PATTERN.test(instruction)) return instruction.replace(GAP_SENTENCE_PATTERN, sentence);
  const rest = instruction.trim().replace(/^uống\s+/i, '');
  return rest === '' ? sentence : `${sentence}, ${rest}`;
}

const SLOT_NAMES = ['Sáng', 'Trưa', 'Chiều', 'Tối'] as const;

/** Tên các buổi của `times` lần/ngày: 3 → "Sáng · Trưa · Tối". Rỗng nếu số lần ngoài 1–4. */
export function describeSlots(times: number): string {
  return (SLOTS_BY_TIMES[times] ?? []).map((i) => SLOT_NAMES[i]).join(' · ');
}
