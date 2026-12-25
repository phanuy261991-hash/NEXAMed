import type { DataScope, RolePermissionEntry } from '@nexamed/shared';
import type { ComboboxOption } from '../../shared/ui/Combobox';

const SCOPE_LABELS: Record<DataScope, string> = {
  none: 'Không',
  created: 'Do tôi tạo',
  personal: 'Cá nhân',
  department: 'Khoa/phòng',
  global: 'Toàn bộ',
};

/**
 * Lựa chọn phạm vi của một ô: chỉ các mức máy chủ báo là có tác dụng với quyền đó (docs/DECISIONS.md #355).
 * "Do tôi tạo" (#323) còn phụ thuộc công tắc: TẮT thì ẩn, trừ khi đã chọn từ trước (nhãn nêu rõ đang tắt).
 */
export function scopeOptionsFor(entry: Pick<RolePermissionEntry, 'dataScope' | 'supportedScopes'>, creatorScopeEnabled: boolean): ComboboxOption[] {
  return entry.supportedScopes
    .filter((scope) => scope !== 'created' || creatorScopeEnabled || entry.dataScope === 'created')
    .map((scope) => ({ value: scope, label: scope === 'created' && !creatorScopeEnabled ? 'Do tôi tạo (đang tắt)' : SCOPE_LABELS[scope] }));
}
