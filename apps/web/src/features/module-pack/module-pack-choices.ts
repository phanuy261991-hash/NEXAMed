import type { ModulePackId, TechnicalServiceKind } from '@nexamed/shared';

/**
 * Nhãn/mô tả "gói chức năng bổ sung" (docs/DECISIONS.md #341). Web chỉ import KIỂU từ `@nexamed/shared`, nên khai báo lại ở đây;
 * `Record<ModulePackId, …>` buộc thêm gói mới ở shared thì chỗ này báo lỗi biên dịch, và `module-pack-choices.spec.ts` chặn lệch chữ so với shared.
 */
export const MODULE_PACK_CHOICES: Record<ModulePackId, { label: string; description: string }> = {
  lab: {
    label: 'Xét nghiệm',
    description: 'Lấy mẫu, nhập và duyệt kết quả, gửi mẫu đối tác.',
  },
  imaging: {
    label: 'Hình ảnh & Thăm dò',
    description: 'Siêu âm, X-quang, điện tim, tệp DICOM.',
  },
  vaccination: {
    label: 'Tiêm chủng & vắc-xin',
    description: 'Sổ tiêm chủng, kho vắc-xin theo lô, bán gói tiêm, phòng tiêm và theo dõi sau tiêm.',
  },
};

/** Gói cần có để làm một loại dịch vụ tại phòng khám (#378); `null` = không cần gói. Khớp `SERVICE_KIND_MODULE_PACK` ở shared (spec chặn lệch). */
export const SERVICE_KIND_PACK: Record<TechnicalServiceKind, ModulePackId | null> = { LAB: 'lab', IMAGING: 'imaging', FUNCTIONAL: 'imaging', PROCEDURE: null };

/** Thứ tự hiển thị ở màn quản trị SaaS = thứ tự khai báo. */
export const MODULE_PACK_ORDER = Object.keys(MODULE_PACK_CHOICES) as ModulePackId[];
