import type { ParaclinicalItemStatus } from '@nexamed/core';
import { specimenCapColorSchema, type SpecimenCapColor } from '@nexamed/shared';
import { isOrderItemPaid, type QueueItemRow } from '../clinical-order/clinical-order.repository';

/**
 * Hàm thuần dùng chung cho hàng đợi cận lâm sàng và lấy mẫu xét nghiệm (docs/DECISIONS.md #212/#220): biến dòng chỉ định thô thành dòng "đã làm giàu" (loại dịch vụ, trạng thái, đã thu tiền hay chưa).
 */
export type Gender = 'male' | 'female' | 'other';

export interface EnrichedItem {
  row: QueueItemRow;
  id: string;
  clinicalOrderId: string;
  serviceKind: 'LAB' | 'IMAGING' | 'FUNCTIONAL';
  status: ParaclinicalItemStatus;
  paid: boolean;
}

export function toGender(raw: string): Gender | null {
  return raw === 'male' || raw === 'female' || raw === 'other' ? raw : null;
}

export function enrich(rows: QueueItemRow[]): EnrichedItem[] {
  return rows.flatMap((row) => {
    const serviceKind = row.technicalService?.serviceKind;
    // Thủ thuật ghi ở phiếu thủ thuật (#368), không có kết quả để nhập.
    if (!serviceKind || serviceKind === 'PROCEDURE') return [];
    return [{ row, id: row.id, clinicalOrderId: row.clinicalOrderId, serviceKind, status: row.status as ParaclinicalItemStatus, paid: isOrderItemPaid(row) }];
  });
}

/** Mã màu nắp ống đọc từ DB (chuỗi tự do) → giá trị hợp lệ, không hợp lệ/trống thì `null`. */
export function asCapColor(raw: string | null | undefined): SpecimenCapColor | null {
  return specimenCapColorSchema.safeParse(raw).success ? (raw as SpecimenCapColor) : null;
}
