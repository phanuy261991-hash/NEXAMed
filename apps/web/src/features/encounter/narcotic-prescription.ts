import type { NarcoticCommitmentResponse, Prescription, PrescriptionItem } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';
import { padSmallQuantity } from '../../shared/format/pad-small-quantity';
import type { PrescriptionKindLetter } from '../../shared/ui/PrescriptionKindChip';

/** Phần hiển thị của đơn “N”, “H” (Thông tư 26/2025): đợt điều trị, số liên, bản cam kết. Đợt do máy chủ tính. */

export type NarcoticCourse = Prescription['narcoticCourses'][number];
export type SignerType = NonNullable<NarcoticCommitmentResponse>['signerType'];
/** Nội dung bản cam kết để in, lấy từ bản đã lưu hoặc từ hộp đang nhập. */
export type CommitmentPrintData = Pick<NonNullable<NarcoticCommitmentResponse>, 'signerType' | 'signerName' | 'signerIdNo' | 'signerAddress' | 'signerPhone' | 'signedDate'> & { drugNames: string };

/** Đơn “N”, “H” luôn lập 3 bản (Điều 7, Điều 9), không theo số liên của bản mẫu in. */
export const CONTROLLED_COPY_LABELS = ['Lưu tại phòng khám', 'Lưu hồ sơ bệnh án', 'Nơi cấp, bán thuốc'] as const;
/** Phòng khám giữ một bản, người bệnh giữ một bản. */
export const COMMITMENT_COPIES = 2;

export const isControlledKind = (kind: PrescriptionKindLetter): boolean => kind === 'N' || kind === 'H';

export function copiesOfKind(kind: PrescriptionKindLetter, templateCopies: number): number {
  return isControlledKind(kind) ? CONTROLLED_COPY_LABELS.length : templateCopies;
}

/** "26/12/2026" (đợt 1) hoặc "02/01 đến 04/01/2027". */
export function pickupText({ pickupFrom, pickupTo }: Pick<NarcoticCourse, 'pickupFrom' | 'pickupTo'>, separator = ' đến '): string {
  if (pickupFrom === pickupTo) return formatDobDisplay(pickupFrom);
  const from = formatDobDisplay(pickupFrom);
  return `${pickupFrom.slice(0, 4) === pickupTo.slice(0, 4) ? from.slice(0, 5) : from}${separator}${formatDobDisplay(pickupTo)}`;
}

/** Số lượng của một đợt: "20 viên"; đơn có nhiều thuốc “N” thì kèm tên từng thuốc. */
export function courseQuantityText(course: Pick<NarcoticCourse, 'lines'>, items: readonly Pick<PrescriptionItem, 'id' | 'printName' | 'unitCode'>[], unitOf: (code: string) => string, narcoticCount: number): string {
  return course.lines
    .flatMap((line) => {
      const item = items.find((i) => i.id === line.itemId);
      if (!item) return [];
      const quantity = `${padSmallQuantity(line.quantity)}${item.unitCode ? ` ${unitOf(item.unitCode).toLocaleLowerCase('vi-VN')}` : ''}`;
      return [narcoticCount > 1 ? `${item.printName} ${quantity}` : quantity];
    })
    .join(', ');
}

/** Số thuốc “N” khác nhau trong các đợt (một đợt sau có thể ít thuốc hơn đợt đầu). */
export function narcoticItemCount(courses: readonly Pick<NarcoticCourse, 'lines'>[]): number {
  return new Set(courses.flatMap((c) => c.lines.map((l) => l.itemId))).size;
}

/** Câu dặn ngày lĩnh in trên đơn “N” có từ 2 đợt. */
export function coursePickupAdvice(courseCount: number): string | null {
  if (courseCount < 2) return null;
  return `${courseCount === 2 ? 'Đợt 2' : 'Đợt 2 và đợt 3'} lĩnh thuốc trước ngày bắt đầu từ 1 đến 3 ngày.`;
}

const SPLIT_LABEL: Record<PrescriptionKindLetter, string> = { C: 'đơn thường', N: 'đơn “N”', H: 'đơn “H”', Y: 'đơn thuốc cổ truyền' };

export const DOCUMENT_LABEL: Record<PrescriptionKindLetter, string> = { C: 'Đơn thường', N: 'Thuốc gây nghiện', H: 'Thuốc hướng thần', Y: 'Thuốc cổ truyền' };

/**
 * Các tờ sẽ có khi ký. Chế độ mã chuẩn: tách đủ bốn loại. Mã nội bộ: chỉ tách khi có thuốc “N”, “H”; phần còn lại chung một tờ (máy chủ không trả loại cho các dòng đó).
 */
export function splitGroups(items: readonly Pick<PrescriptionItem, 'kind'>[]): { kind: PrescriptionKindLetter; count: number }[] {
  return (['C', 'N', 'H', 'Y'] as const).map((kind) => ({ kind, count: items.filter((i) => (i.kind ?? 'C') === kind).length })).filter((g) => g.count > 0);
}

/** "đơn thường (1 thuốc) và đơn “N” (1 thuốc)". */
export function splitText(groups: readonly { kind: PrescriptionKindLetter; count: number }[]): string {
  const parts = groups.map((g) => `${SPLIT_LABEL[g.kind]} (${g.count} thuốc)`);
  return parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} và ${parts.at(-1)}`;
}

/** Địa danh trước dòng ngày của bản cam kết: phần cuối của địa chỉ phòng khám; địa chỉ chỉ có một phần thì không đoán. */
export function placeOfAddress(address: string | null | undefined): string | null {
  const parts = (address ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts.at(-1)! : null;
}
