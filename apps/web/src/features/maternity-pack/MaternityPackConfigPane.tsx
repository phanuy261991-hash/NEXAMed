import { useState, type FormEvent } from 'react';
import type { ClinicSettings } from '@nexamed/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { describeSaveError } from '../../shared/api/save-error';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useClinicSettingsQuery, useUpdateClinicSettingsMutation } from '../clinic/clinic.queries';
import { CONFIG_SECTION_BADGE, CONFIG_SECTION_BOX } from '../clinic/config-pane-styles';
import { InputField } from '../obgyn-history/fields';
import { parseCount } from './maternity-pack-sale-form';

const daysIssue = (text: string) => {
  const n = parseCount(text);
  return n === null || n < 1 || n > 30 ? 'Nhập từ 1 đến 30 ngày.' : undefined;
};

/** "Gói thai sản" trong Cấu hình phòng khám (docs/DECISIONS.md #369), dùng chung cả công ty. */
export function MaternityPackConfigPane() {
  const query = useClinicSettingsQuery();
  if (query.isPending) return <Skeleton className="h-40 w-full" />;
  if (!query.data) return <ErrorBanner error={query.error} message="Không tải được cấu hình gói thai sản." onRetry={() => void query.refetch()} />;
  return <ConfigForm settings={query.data} />;
}

function ConfigForm({ settings }: { settings: ClinicSettings }) {
  const mutation = useUpdateClinicSettingsMutation();
  const queryClient = useQueryClient();
  const { tenantId } = useAppConfig();
  const { flashVisible, triggerFlash } = useSaveFlash();
  const [holdDays, setHoldDays] = useState(String(settings.maternityPackHoldDays));
  const [remindDays, setRemindDays] = useState(String(settings.maternityPackRemindDays));
  const errors = { hold: daysIssue(holdDays), remind: daysIssue(remindDays) };

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (errors.hold || errors.remind || mutation.isPending) return;
    mutation.mutate(
      { maternityPackHoldDays: Number(holdDays), maternityPackRemindDays: Number(remindDays) },
      {
        onSuccess: (saved) => {
          queryClient.setQueryData(queryKey(tenantId, 'clinic', 'settings'), saved);
          void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'maternity-pack') });
          triggerFlash();
        },
      },
    );
  }
  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
      <SaveFlashBanner visible={flashVisible} message="Đã lưu cấu hình gói thai sản." />
      <div className={CONFIG_SECTION_BOX}>
        <span className={CONFIG_SECTION_BADGE}>Gói thai sản</span>
        <div className="grid gap-4 sm:grid-cols-2">
          <InputField id="maternity-hold-days" label="Tự huỷ gói chờ thanh toán sau" required numeric suffix="ngày" maxLength={2} value={holdDays} onChange={setHoldDays} error={errors.hold} />
          <InputField id="maternity-remind-days" label="Nhắc việc trong gói trước" required numeric suffix="ngày" maxLength={2} value={remindDays} onChange={setRemindDays} error={errors.remind} />
        </div>
      </div>
      {mutation.isError && <ErrorBanner message={describeSaveError(mutation.error)} />}
      <div className="flex justify-end">
        <Button type="submit" loading={mutation.isPending}>
          Lưu
        </Button>
      </div>
    </form>
  );
}
