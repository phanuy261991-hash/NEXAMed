import { RESTRICTED_INFO_NOTICE, RESTRICTED_LAB_USES, isRestrictedLabUse } from '@nexamed/shared';
import type { Prisma } from '@prisma/client';

/**
 * Che kết quả HIV, giang mai (gói Sản phụ khoa S3, docs/DECISIONS.md #362). Chỉ số nào hạn chế do danh mục Chỉ số xét nghiệm khai (`lab_indicator.antenatal_use`) và đọc theo
 * danh mục HIỆN TẠI, nên khai xong là kết quả cũ cũng được che. Mọi nơi đọc nội dung kết quả đi qua các hàm ở đây.
 */

/** Kèm vào `values` của kết quả. */
export const VALUE_USE_INCLUDE = { indicator: { select: { antenatalUse: true } } } satisfies Prisma.ParaclinicalResultValueInclude;

/** Kèm vào `technicalService` của dòng chỉ định: dịch vụ có chỉ số hạn chế không, kể cả khi kết quả chỉ là tệp hay lời kết luận. */
export const RESTRICTED_LINKS_SELECT = {
  indicators: { where: { deletedAt: null, indicator: { antenatalUse: { in: [...RESTRICTED_LAB_USES] } } }, select: { indicatorId: true }, take: 1 },
} satisfies Prisma.TechnicalServiceSelect;

export const isRestrictedValue = (v: { indicator: { antenatalUse: string | null } }): boolean => isRestrictedLabUse(v.indicator.antenatalUse);

/** Kết quả có phần hạn chế: người không có quyền không thấy kết luận, mô tả, ảnh và tệp của nó. */
export function isRestrictedResult(values: readonly { indicator: { antenatalUse: string | null } }[], service: { indicators: readonly unknown[] } | null): boolean {
  return values.some(isRestrictedValue) || (service?.indicators.length ?? 0) > 0;
}

/** Chữ thay cho nội dung bị che; ô vốn trống thì vẫn trống. */
export const maskText = (text: string | null | undefined): string | null => (text === null || text === undefined || text.trim() === '' ? null : RESTRICTED_INFO_NOTICE);
