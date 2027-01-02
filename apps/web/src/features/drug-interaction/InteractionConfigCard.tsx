import { ConfigSwitchRow } from '../../shared/ui/ConfigSwitchRow';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { describeSaveError } from '../../shared/api/save-error';
import { useClinicSettingsQuery, useUpdateClinicSettingsMutation } from '../clinic/clinic.queries';

/**
 * Khung "Cấu hình kiểm tra tương tác" ở đầu màn danh mục (#338, mockup đã duyệt). Lưu ngay khi bật/tắt (cùng cách các công tắc ở màn cấu hình khác), qua `clinic-settings` — chỉ người có
 * `clinic_config.update` mới thấy (nơi gọi quyết định). Công tắc "Kiểm cả thuốc bệnh nhân đang dùng" gộp thuốc trong đơn đã ký còn số ngày dùng + thuốc ngoài phòng khám vào lần kiểm.
 */
export function InteractionConfigCard() {
  const query = useClinicSettingsQuery();
  const mutation = useUpdateClinicSettingsMutation();

  if (query.isPending) return <Skeleton className="mb-4 h-28 w-full" />;
  if (query.isError) return <div className="mb-4"><ErrorBanner error={query.error} message="Không tải được cấu hình kiểm tra tương tác." onRetry={() => void query.refetch()} /></div>;

  const controlEnabled = query.data.prescriptionInteractionControlEnabled;
  return (
    <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4" aria-label="Cấu hình kiểm tra tương tác">
      <h2 className="mb-3 text-[15px] font-semibold text-slate-900">Cấu hình kiểm tra tương tác</h2>
      <div className="flex flex-col gap-3">
        <ConfigSwitchRow
          first
          title="Kiểm tra tương tác thuốc khi kê đơn"
          description="Tắt thì không hiện cảnh báo tương tác ở tab Kê đơn."
          checked={controlEnabled}
          disabled={mutation.isPending}
          onChange={(next) => mutation.mutate({ prescriptionInteractionControlEnabled: next })}
        />
        <ConfigSwitchRow
          title="Kiểm cả thuốc bệnh nhân đang dùng"
          description="Gồm thuốc trong các đơn đã ký còn trong số ngày dùng."
          checked={query.data.prescriptionInteractionCurrentMedsEnabled}
          disabled={mutation.isPending || !controlEnabled}
          onChange={(next) => mutation.mutate({ prescriptionInteractionCurrentMedsEnabled: next })}
        />
        <ConfigSwitchRow
          title="Chặn ký khi có tương tác chống chỉ định"
          description="Bác sĩ phải bỏ qua kèm lý do mới ký được. Mặc định tắt."
          checked={query.data.prescriptionInteractionBlockEnabled}
          disabled={mutation.isPending || !controlEnabled}
          onChange={(next) => mutation.mutate({ prescriptionInteractionBlockEnabled: next })}
        />
      </div>
      {mutation.isError && (
        <div className="mt-3">
          <ErrorBanner message={`Không lưu được cấu hình. ${describeSaveError(mutation.error)}`} />
        </div>
      )}
    </section>
  );
}
