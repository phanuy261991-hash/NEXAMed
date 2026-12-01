import type { RolePermissionEntry } from '@nexamed/shared';
import type { ComboboxOption } from '../../shared/ui/Combobox';

export const SCOPE_OPTIONS: ComboboxOption[] = [
  { value: 'none', label: 'Không' },
  { value: 'personal', label: 'Cá nhân' },
  { value: 'department', label: 'Khoa/phòng' },
  { value: 'global', label: 'Toàn bộ' },
];

/** Quyền được chọn phạm vi "Do tôi tạo" (#323) — khớp `CREATED_SCOPE_PERMISSION_KEYS` ở shared (web chỉ import kiểu từ shared nên viết lại ở đây). */
const CREATED_SCOPE_PERMISSION_KEYS = new Set(['appointment.read', 'appointment.update', 'appointment.cancel']);

/** Lựa chọn phạm vi của một ô: "Do tôi tạo" chỉ hiện ở quyền lịch hẹn khi công tắc BẬT; đã chọn từ trước mà công tắc TẮT thì vẫn hiện (nhãn nêu rõ không còn hiệu lực). */
export function scopeOptionsFor(entry: Pick<RolePermissionEntry, 'module' | 'action' | 'dataScope'>, creatorScopeEnabled: boolean): ComboboxOption[] {
  if (!CREATED_SCOPE_PERMISSION_KEYS.has(`${entry.module}.${entry.action}`)) return SCOPE_OPTIONS;
  if (!creatorScopeEnabled && entry.dataScope !== 'created') return SCOPE_OPTIONS;
  const created = { value: 'created', label: creatorScopeEnabled ? 'Do tôi tạo' : 'Do tôi tạo (đang tắt)' };
  return [SCOPE_OPTIONS[0]!, created, ...SCOPE_OPTIONS.slice(1)];
}
