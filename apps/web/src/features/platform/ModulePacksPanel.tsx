import { useState } from 'react';
import type { ModulePackId, PlatformTenantDetail } from '@nexamed/shared';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ToggleSwitch } from '../../shared/ui/ToggleSwitch';
import { MODULE_PACK_CHOICES, MODULE_PACK_ORDER } from '../module-pack/module-pack-choices';
import { PlatformApiError } from './platform.api';
import { useUpdateTenantModulesMutation } from './platform.queries';

/**
 * "Gói chức năng bổ sung" của MỘT công ty (docs/DECISIONS.md #341, mockup N4 màn 7): nhà vận hành bật/tắt theo hợp đồng, ghi nhật ký (công ty + vận hành).
 * Cùng danh sách gói với trình cài đặt on-prem; gói mới chỉ cần thêm một dòng ở `module-pack-choices.ts`. Tắt gói chỉ ẩn chức năng, dữ liệu đã ghi vẫn giữ.
 */
export function ModulePacksPanel({ tenant }: { tenant: PlatformTenantDetail }) {
  const mutation = useUpdateTenantModulesMutation(tenant.id);
  const [draft, setDraft] = useState<ModulePackId[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // Chưa chạm vào công tắc nào thì theo dữ liệu máy chủ.
  const current = draft ?? tenant.enabledModules;
  const dirty = draft !== null && (draft.length !== tenant.enabledModules.length || draft.some((id) => !tenant.enabledModules.includes(id)));

  function toggle(id: ModulePackId, on: boolean) {
    setSaved(false);
    setDraft(on ? [...current.filter((x) => x !== id), id] : current.filter((x) => x !== id));
  }

  async function save() {
    if (!dirty || mutation.isPending) return;
    setError(null);
    try {
      await mutation.mutateAsync(MODULE_PACK_ORDER.filter((id) => current.includes(id)));
      // Giữ `draft` tới khi dữ liệu máy chủ tải lại khớp (dirty tự về false) để công tắc không nháy về giá trị cũ.
      setSaved(true);
    } catch (err) {
      // Giữ nguyên các công tắc đang chọn để người vận hành bấm Lưu lại.
      setError(err instanceof PlatformApiError ? err.message : 'Không lưu được gói chức năng. Thử lại.');
    }
  }

  return (
    <BoxedSection badge="Gói chức năng bổ sung (nhà vận hành bật theo hợp đồng)">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <p className="text-sm font-medium text-slate-600">Cùng danh sách gói với trình cài đặt. Tắt gói không xoá dữ liệu đã ghi, chỉ ẩn chức năng.</p>
        <ul className="mt-2 divide-y divide-slate-100">
          {MODULE_PACK_ORDER.map((id) => (
            <li key={id} className="flex items-center justify-between gap-4 py-3">
              <div className="min-w-0">
                <div className="text-[15px] font-semibold text-slate-900">{MODULE_PACK_CHOICES[id].label}</div>
                <div className="max-w-xl text-sm font-medium text-slate-500">{MODULE_PACK_CHOICES[id].description}</div>
              </div>
              <ToggleSwitch checked={current.includes(id)} onChange={(on) => toggle(id, on)} label={`Bật gói ${MODULE_PACK_CHOICES[id].label}`} disabled={mutation.isPending} />
            </li>
          ))}
        </ul>
        {error && (
          <div className="mt-3">
            <ErrorBanner message={error} />
          </div>
        )}
        <div className="mt-3 flex items-center justify-end gap-3">
          {saved && (
            <span role="status" className="text-sm font-semibold text-emerald-700">
              Đã lưu.
            </span>
          )}
          <Button type="submit" loading={mutation.isPending} disabled={!dirty}>
            Lưu
          </Button>
        </div>
        <p className="mt-2 text-xs font-medium text-slate-500">Ghi nhật ký quản trị (ai bật/tắt, lúc nào). Nhân viên thấy thay đổi sau khi tải lại trang.</p>
      </form>
    </BoxedSection>
  );
}
