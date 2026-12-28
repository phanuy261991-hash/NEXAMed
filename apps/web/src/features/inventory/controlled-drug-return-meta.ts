import type { ControlledDrugReturnStatus, ControlledDrugReturnSummary, ReturnableControlType } from '@nexamed/shared';
import { padSmallQuantity } from '../../shared/format/pad-small-quantity';
import type { PrescriptionKindLetter } from '../../shared/ui/PrescriptionKindChip';
import type { StatusBadgeTone } from '../../shared/ui/StatusBadge';

export const RETURN_STATUS_META: Record<ControlledDrugReturnStatus, { label: string; tone: StatusBadgeTone }> = {
  PENDING_DESTRUCTION: { label: 'Chờ huỷ', tone: 'warning' },
  DESTROYED: { label: 'Đã huỷ', tone: 'dark' },
};

export const RETURN_REASON_OPTIONS = [
  { value: 'UNUSED', label: 'Không dùng hết' },
  { value: 'DECEASED', label: 'Tử vong' },
];

/** Thuốc tiền chất kê chung đơn “H” với thuốc hướng thần. */
export const kindOfReturn = (controlType: ReturnableControlType): PrescriptionKindLetter => (controlType === 'NARCOTIC' ? 'N' : 'H');

/** "06 viên". */
export function returnQuantityText(quantity: number, unitName: string | null): string {
  return [padSmallQuantity(quantity), unitName?.toLocaleLowerCase('vi-VN')].filter(Boolean).join(' ');
}

/** Cột thuốc của biên bản: "morphin sulfat 10mg, viên nén, hộp 3 vỉ x 10 viên". */
export function returnDrugDescription(line: Pick<ControlledDrugReturnSummary['lines'][number], 'drugName' | 'dosageForm' | 'packagingSpec'>): string {
  const lowerFirst = (text: string | null) => (text?.trim() ? text.trim().charAt(0).toLocaleLowerCase('vi-VN') + text.trim().slice(1) : null);
  return [line.drugName, lowerFirst(line.dosageForm), lowerFirst(line.packagingSpec)].filter(Boolean).join(', ');
}

export interface ReturnLineInput {
  quantity: string;
  conditionNote: string;
}

/** Lỗi của một dòng thuốc; dòng để trống số lượng là không nộp lại nên không xét. */
export function returnLineErrors(input: ReturnLineInput, returnable: number): { quantity?: string; conditionNote?: string } {
  if (input.quantity === '') return input.conditionNote.trim() === '' ? {} : { quantity: 'Nhập số lượng' };
  const quantity = Number(input.quantity);
  return {
    quantity: !Number.isInteger(quantity) || quantity <= 0 ? 'Phải lớn hơn 0' : quantity > returnable ? `Tối đa ${returnable}` : undefined,
    conditionNote: input.conditionNote.trim() === '' ? 'Ghi tình trạng thuốc' : undefined,
  };
}
