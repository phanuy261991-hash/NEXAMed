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
import { epdsThresholdErrors } from './screening-draft';

/** "Khám sau sinh" trong Cấu hình phòng khám (docs/DECISIONS.md #370): hai mốc điểm EPDS, dùng chung cả công ty. */
export function PostpartumConfigPane() {
  const query = useClinicSettingsQuery();
  if (query.isPending) return <Skeleton className="h-40 w-full" />;
  if (!query.data) return <ErrorBanner error={query.error} message="Không tải được cấu hình khám sau sinh." onRetry={() => void query.refetch()} />;
  return <ConfigForm settings={query.data} />;
}

function ConfigForm({ settings }: { settings: ClinicSettings }) {
  const mutation = useUpdateClinicSettingsMutation();
  const queryClient = useQueryClient();
  const { tenantId } = useAppConfig();
  const { flashVisible, triggerFlash } = useSaveFlash();
  const [watch, setWatch] = useState(String(settings.epdsWatchFrom));
  const [high, setHigh] = useState(String(settings.epdsHighFrom));
  const errors = epdsThresholdErrors(watch, high);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (errors.watch || errors.high || mutation.isPending) return;
    mutation.mutate(
      { epdsWatchFrom: Number(watch), epdsHighFrom: Number(high) },
      {
        onSuccess: (saved) => {
          queryClient.setQueryData(queryKey(tenantId, 'clinic', 'settings'), saved);
          void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'encounter', 'postpartum-exam') });
          triggerFlash();
        },
      },
    );
  }
  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
      <SaveFlashBanner visible={flashVisible} message="Đã lưu cấu hình khám sau sinh." />
      <div className={CONFIG_SECTION_BOX}>
        <span className={CONFIG_SECTION_BADGE}>Khám sau sinh</span>
        <div className="grid gap-4 sm:grid-cols-2">
          <InputField id="epds-watch" label="EPDS cần lưu ý từ" required numeric suffix="điểm" maxLength={2} value={watch} onChange={setWatch} error={errors.watch} />
          <InputField id="epds-high" label="EPDS nguy cơ cao từ" required numeric suffix="điểm" maxLength={2} value={high} onChange={setHigh} error={errors.high} />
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
