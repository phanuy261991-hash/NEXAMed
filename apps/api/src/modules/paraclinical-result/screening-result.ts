import type { Prisma } from '@prisma/client';
import { SCREENING_KIND_LABELS, screeningResultSchema, type ScreeningKind, type ScreeningResult } from '@nexamed/shared';
import type { EnrichedItem } from './paraclinical-item.helpers';

type StoredResult = { screening: Prisma.JsonValue } | null | undefined;

/** Phân loại tầm soát cổ tử cung đã lưu ở kết quả (#368). */
export function screeningOf(result: StoredResult): ScreeningResult | null {
  return result?.screening ? screeningResultSchema.parse(result.screening) : null;
}

/** Phân loại dịch vụ đang khai; dịch vụ đã bỏ khai thì kết quả cũ vẫn giữ phân loại của nó. */
export function screeningKindOf(item: EnrichedItem, result: StoredResult): ScreeningKind | null {
  return (item.row.technicalService?.screeningKind ?? screeningOf(result)?.method ?? null) as ScreeningKind | null;
}

/** `strict` = gửi duyệt hoặc duyệt: dịch vụ có khai phân loại thì bắt buộc chọn. */
export function screeningProblem(item: EnrichedItem, kind: ScreeningKind | null, screening: ScreeningResult | null, strict: boolean): string | null {
  if (kind === null) return screening ? `"${item.row.name}" không phải dịch vụ tầm soát cổ tử cung nên không có phân loại.` : null;
  if (screening && screening.method !== kind) return `"${item.row.name}": phân loại tầm soát phải thuộc ${SCREENING_KIND_LABELS[kind]}.`;
  return strict && !screening ? `"${item.row.name}": chọn phân loại tầm soát.` : null;
}
