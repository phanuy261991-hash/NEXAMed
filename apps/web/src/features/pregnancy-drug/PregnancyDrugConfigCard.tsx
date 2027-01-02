import { describeSaveError } from '../../shared/api/save-error';
import { ConfigSwitchRow } from '../../shared/ui/ConfigSwitchRow';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useClinicSettingsQuery, useUpdateClinicSettingsMutation } from '../clinic/clinic.queries';

const TITLE = 'Cấu hình cảnh báo cho thai phụ và người cho con bú';

/** Ba công tắc kiểm thuốc cho thai phụ, lưu ngay khi bật tắt. Nơi gọi chỉ hiện cho người có `clinic_config.update`. */
export function PregnancyDrugConfigCard() {
  const query = useClinicSettingsQuery();
  const mutation = useUpdateClinicSettingsMutation();

  if (query.isPending) return <Skeleton className="mb-4 h-28 w-full" />;
  if (query.isError) {
    return (
      <div className="mb-4">
        <ErrorBanner error={query.error} message="Không tải được cấu hình cảnh báo cho thai phụ." onRetry={() => void query.refetch()} />
      </div>
    );
  }
  const enabled = query.data.prescriptionPregnancyControlEnabled;
  return (
    <section className="mb-4 rounded-lg border border-slate-200 bg-white p-4" aria-label={TITLE}>
      <h2 className="mb-3 text-[15px] font-semibold text-slate-900">{TITLE}</h2>
      <div className="flex flex-col gap-3">
        <ConfigSwitchRow
          first
          title="Kiểm thuốc cho thai phụ và người cho con bú khi kê đơn"
          description="Tắt thì không hỏi và không cảnh báo ở tab Kê đơn."
          checked={enabled}
          disabled={mutation.isPending}
          onChange={(next) => mutation.mutate({ prescriptionPregnancyControlEnabled: next })}
        />
        <ConfigSwitchRow
          title="Kiểm cả thuốc người bệnh đang dùng"
          description="Gồm thuốc trong các đơn đã ký còn trong số ngày dùng."
          checked={query.data.prescriptionPregnancyCurrentMedsEnabled}
          disabled={mutation.isPending || !enabled}
          onChange={(next) => mutation.mutate({ prescriptionPregnancyCurrentMedsEnabled: next })}
        />
        <ConfigSwitchRow
          title="Chặn ký khi có thuốc chống chỉ định"
          description="Bác sĩ phải bỏ qua kèm lý do mới ký được. Mặc định tắt."
          checked={query.data.prescriptionPregnancyBlockEnabled}
          disabled={mutation.isPending || !enabled}
          onChange={(next) => mutation.mutate({ prescriptionPregnancyBlockEnabled: next })}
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
