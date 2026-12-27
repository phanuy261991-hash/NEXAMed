import { planNarcoticCourses, type NarcoticCourse } from '@nexamed/core';

export interface SignedNarcoticSource {
  narcoticStartDate: Date | null;
  documents: readonly { id: string; kind: string }[];
  items: readonly { id: string; quantity: number; durationDays: number | null; documentId: string | null }[];
}

/** Các đợt của đơn ĐÃ KÝ: tính theo tờ “N” và ngày bắt đầu đã chốt lúc ký. Rỗng khi đơn không có thuốc “N”. */
export function signedNarcoticCourses({ narcoticStartDate, documents, items }: SignedNarcoticSource): NarcoticCourse[] {
  const documentId = documents.find((d) => d.kind === 'N')?.id;
  if (documentId === undefined || narcoticStartDate === null) return [];
  return planNarcoticCourses(
    narcoticStartDate.toISOString().slice(0, 10),
    items.filter((i) => i.documentId === documentId).map((i) => ({ itemId: i.id, quantity: i.quantity, durationDays: i.durationDays ?? 0 })),
  );
}
