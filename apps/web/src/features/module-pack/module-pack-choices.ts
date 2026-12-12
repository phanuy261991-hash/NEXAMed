import type { ModulePackId } from '@nexamed/shared';

/**
 * Nhãn/mô tả "gói chức năng bổ sung" (docs/DECISIONS.md #341). Web chỉ import KIỂU từ `@nexamed/shared`, nên khai báo lại ở đây;
 * `Record<ModulePackId, …>` buộc thêm gói mới ở shared thì chỗ này báo lỗi biên dịch, và `module-pack-choices.spec.ts` chặn lệch chữ so với shared.
 */
export const MODULE_PACK_CHOICES: Record<ModulePackId, { label: string; description: string }> = {
  vaccination: {
    label: 'Tiêm chủng & vắc-xin',
    description: 'Sổ tiêm chủng, kho vắc-xin theo lô, bán gói tiêm, phòng tiêm và theo dõi sau tiêm.',
  },
};

/** Thứ tự hiển thị ở màn quản trị SaaS = thứ tự khai báo. */
export const MODULE_PACK_ORDER = Object.keys(MODULE_PACK_CHOICES) as ModulePackId[];
