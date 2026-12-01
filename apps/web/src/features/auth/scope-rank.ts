import type { DataScope } from '@nexamed/shared';

/** Thứ hạng phạm vi dữ liệu. Chỉ KIỂU được import từ `@nexamed/shared` ở web (bản chạy là CommonJS), nên thứ hạng viết lại ở đây — khớp `SCOPE_RANK` ở `packages/core/src/rbac/data-scope.ts` TRỪ `created` (#323, "chỉ lịch do tôi tạo"): ở web cùng bậc `personal` — đều là "có xem được dữ liệu của chính mình", nên không bị route/menu đòi `minScope=personal` chặn mất trang Lịch hẹn. */
const SCOPE_RANK: Record<DataScope, number> = { none: 0, created: 1, personal: 1, department: 2, global: 3 };

/** `scope` có ít nhất rộng bằng `min` không; `undefined` (không có quyền) coi như `none`. Logic thuần để test được. */
export function isScopeAtLeast(scope: DataScope | undefined, min: DataScope): boolean {
  return SCOPE_RANK[scope ?? 'none'] >= SCOPE_RANK[min];
}
