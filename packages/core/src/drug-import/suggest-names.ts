import { normalizeImportName } from './parse-cells';

/** Số ký tự khác tối đa cho phép so với độ dài tên (gõ sai 1–2 ký tự là gợi ý được; tên quá ngắn thì chặt hơn để khỏi gợi ý bừa). */
function maxDistanceFor(length: number): number {
  if (length <= 4) return 1;
  if (length <= 8) return 2;
  return Math.min(4, Math.floor(length * 0.25));
}

/** Khoảng cách chỉnh sửa Levenshtein, dừng sớm khi vượt `limit` (trả `limit + 1`). */
function boundedDistance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + cost);
      current.push(value);
      if (value < rowMin) rowMin = value;
    }
    if (rowMin > limit) return limit + 1;
    previous = current;
  }
  return previous[b.length]!;
}

/**
 * Gợi ý các tên trong `candidates` GẦN GIỐNG chữ người dùng gõ (không phân biệt hoa thường/dấu, `normalizeImportName`). Dùng cho thông báo lỗi khi nhập Excel: chỉ GỢI Ý để người dùng tự sửa file,
 * không bao giờ tự thay tên (tên y khoa gần giống nhau có thể là hai chất khác nhau). Xếp theo số ký tự khác ít nhất; hoà thì tên chứa/bắt đầu bằng chữ gõ (hoặc ngược lại) đứng trước.
 */
export function suggestClosestNames(input: string, candidates: readonly string[], limit = 3): string[] {
  const query = normalizeImportName(input);
  if (query.length < 3) return [];
  const maxDistance = maxDistanceFor(query.length);
  const scored: { text: string; rank: number }[] = [];
  const seen = new Set<string>();
  for (const text of candidates) {
    const key = normalizeImportName(text);
    if (key === query || seen.has(key)) continue;
    seen.add(key);
    const related = key.length >= 3 && (key.startsWith(query) || query.startsWith(key) || key.includes(query) || query.includes(key));
    const distance = boundedDistance(query, key, maxDistance);
    if (related) scored.push({ text, rank: Math.min(distance, maxDistance + 1) * 2 - 1 });
    else if (distance <= maxDistance) scored.push({ text, rank: distance * 2 });
  }
  return scored.sort((x, y) => x.rank - y.rank || x.text.length - y.text.length || x.text.localeCompare(y.text, 'vi')).slice(0, limit).map((s) => s.text);
}
