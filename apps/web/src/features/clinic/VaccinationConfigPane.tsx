import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle } from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { describeSaveError } from '../../shared/api/save-error';
import { Button } from '../../shared/ui/Button';
import { EditIconButton } from '../../shared/ui/EditIconButton';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { ToggleSwitch } from '../../shared/ui/ToggleSwitch';
import { useClinicSettingsQuery, useUpdateClinicSettingsMutation } from './clinic.queries';
import { CONFIG_SECTION_BADGE, CONFIG_SECTION_BOX } from './config-pane-styles';

/** Khớp `vaccineSettingDaysSchema`, `vaccineStockHoldDaysSchema`, `vaccineObservationMinutesSchema`, `vaccinePostAdviceSchema` ở `@nexamed/shared` (web không import giá trị từ shared). */
const MIN_DAYS = 1;
const MAX_DAYS = 30;
const MAX_STOCK_HOLD_DAYS = 180;
const MIN_WATCH_MINUTES = 15;
const MAX_WATCH_MINUTES = 120;
const ADVICE_MAX = 2000;

const inRange = (value: string, min: number, max: number) => {
  const n = Number(value);
  return value.trim() !== '' && Number.isInteger(n) && n >= min && n <= max;
};
const validDays = (value: string) => inRange(value, MIN_DAYS, MAX_DAYS);
const validStockHold = (value: string) => inRange(value, MIN_DAYS, MAX_STOCK_HOLD_DAYS);
const validMinutes = (value: string) => inRange(value, MIN_WATCH_MINUTES, MAX_WATCH_MINUTES);

interface DaysRowProps {
  id: string;
  title: string;
  description: string;
  value: number;
  draft: string;
  editing: boolean;
  disabled: boolean;
  onDraftChange: (value: string) => void;
  onEdit: () => void;
  min?: number;
  max?: number;
  unit?: string;
}

function DaysRow({ id, title, description, value, draft, editing, disabled, onDraftChange, onEdit, min = MIN_DAYS, max = MAX_DAYS, unit = 'ngày' }: DaysRowProps) {
  return (
    <div className="flex items-center justify-between gap-5">
      <div>
        {editing ? (
          <label htmlFor={id} className="text-[14.5px] font-semibold text-slate-900">
            {title}
          </label>
        ) : (
          <p className="text-[14.5px] font-semibold text-slate-900">{title}</p>
        )}
        <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">{description}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {editing ? (
          <>
            <input
              id={id}
              type="number"
              min={min}
              max={max}
              value={draft}
              disabled={disabled}
              aria-invalid={!inRange(draft, min, max)}
              onChange={(e) => onDraftChange(e.target.value)}
              className="w-20 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
            <span className="text-sm text-slate-500">{unit}</span>
          </>
        ) : (
          <>
            <span className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-[15px] font-semibold text-blue-700">
              {value} {unit}
            </span>
            <EditIconButton onClick={onEdit} />
          </>
        )}
      </div>
    </div>
  );
}

/**
 * "Tiêm chủng" — mục con của pill "Cấu hình phòng khám" (docs/DECISIONS.md #341 mục 6), chỉ hiện khi công ty bật gói Tiêm chủng. Cấu hình CHUNG cả công ty:
 * số ngày giữ gói nháp / chờ thu và lần đổi sản phẩm chờ thu thêm trước khi tự huỷ, số ngày tính "Sắp đến". Bấm bút chì ở một dòng thì sửa cả hai ô, Enter để lưu.
 * Công tắc "Tự đặt lịch hẹn thật" (#341 lát lịch hẹn, mockup T6) lưu ngay khi bấm — bật thì máy chủ đặt bù lịch cho mũi từ hôm nay của gói đã thu.
 * "Theo dõi sau tiêm" (#341 lát 4c): số phút theo dõi (chụp vào mũi lúc tiêm) và lời dặn chung in trên phiếu xác nhận, trên lời dặn riêng của từng vắc-xin.
 */
export function VaccinationConfigPane() {
  const query = useClinicSettingsQuery();
  const mutation = useUpdateClinicSettingsMutation();
  const queryClient = useQueryClient();
  const { tenantId } = useAppConfig();
  const [editing, setEditing] = useState(false);
  const [holdDays, setHoldDays] = useState('');
  const [soonDays, setSoonDays] = useState('');
  const [stockHoldDays, setStockHoldDays] = useState('');
  const [watchMinutes, setWatchMinutes] = useState('');
  const [advice, setAdvice] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const autoMutation = useUpdateClinicSettingsMutation();

  const resetDrafts = () => {
    if (!query.data) return;
    setHoldDays(String(query.data.vaccinePackHoldDays));
    setSoonDays(String(query.data.vaccineDoseSoonDays));
    setStockHoldDays(String(query.data.vaccineStockHoldDays));
    setWatchMinutes(String(query.data.vaccineObservationMinutes));
    setAdvice(query.data.vaccinePostAdvice);
  };
  useEffect(resetDrafts, [query.data]);

  function handleCancel() {
    resetDrafts();
    mutation.reset();
    setEditing(false);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!validDays(holdDays) || !validDays(soonDays) || !validStockHold(stockHoldDays) || !validMinutes(watchMinutes) || advice.trim().length > ADVICE_MAX) return;
    mutation.mutate(
      {
        vaccinePackHoldDays: Number(holdDays),
        vaccineDoseSoonDays: Number(soonDays),
        vaccineStockHoldDays: Number(stockHoldDays),
        vaccineObservationMinutes: Number(watchMinutes),
        vaccinePostAdvice: advice.trim(),
      },
      {
        onSuccess: (saved) => {
          // Hiện ngay số vừa lưu (không chờ tải lại cấu hình). Ngày tự huỷ và "Sắp đến" tính lúc đọc — làm mới màn Bán gói tiêm và tab hồ sơ.
          queryClient.setQueryData(queryKey(tenantId, 'clinic', 'settings'), saved);
          void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine-pack') });
          void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine-pack-patient') });
          void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccination-watch') });
          void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine-plan') });
          setEditing(false);
          setSavedNotice(true);
          setTimeout(() => setSavedNotice(false), 3000);
        },
      },
    );
  }

  if (query.isPending) return <Skeleton className="h-40 w-full" />;
  if (query.isError) return <ErrorBanner error={query.error} message="Không tải được cấu hình tiêm chủng." onRetry={() => void query.refetch()} />;

  function handleAutoAppointment(next: boolean) {
    autoMutation.mutate(
      { vaccineAutoAppointment: next },
      {
        onSuccess: (saved) => {
          queryClient.setQueryData(queryKey(tenantId, 'clinic', 'settings'), saved);
          // Bật = đặt bù lịch cho gói đã thu → làm mới Lịch hẹn và tab Tiêm chủng ở hồ sơ ("Đã đặt lịch hẹn").
          void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'appointment') });
          void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine-pack-patient') });
        },
      },
    );
  }

  const daysInvalid = editing && (!validDays(holdDays) || !validDays(soonDays));
  const minutesInvalid = editing && !validMinutes(watchMinutes);
  const stockHoldInvalid = editing && !validStockHold(stockHoldDays);
  const invalid = daysInvalid || stockHoldInvalid || minutesInvalid;
  const startEdit = () => {
    setSavedNotice(false);
    setEditing(true);
  };

  return (
    <form className="space-y-6" onSubmit={handleSubmit} noValidate>
      <div className={CONFIG_SECTION_BOX}>
        <span className={CONFIG_SECTION_BADGE}>Tự huỷ gói chưa thu</span>
        <DaysRow
          id="vaccine-pack-hold-days"
          title="Số ngày giữ gói chờ thanh toán"
          description="Gói nháp và gói đã chốt chưa thu tiền quá số ngày này thì tự huỷ, hoá đơn ở Thu ngân huỷ theo. Lần đổi sản phẩm chờ thu thêm cũng vậy. Đổi số ngày áp cho cả gói đang chờ."
          value={query.data.vaccinePackHoldDays}
          draft={holdDays}
          editing={editing}
          disabled={mutation.isPending}
          onDraftChange={setHoldDays}
          onEdit={startEdit}
        />
      </div>

      <div className={CONFIG_SECTION_BOX}>
        <span className={CONFIG_SECTION_BADGE}>Tình trạng mũi tiêm</span>
        <DaysRow
          id="vaccine-dose-soon-days"
          title='Báo "Sắp đến" trước ngày dự kiến'
          description='Mũi còn trong số ngày này hiện "Sắp đến" ở hồ sơ bệnh nhân.'
          value={query.data.vaccineDoseSoonDays}
          draft={soonDays}
          editing={editing}
          disabled={mutation.isPending}
          onDraftChange={setSoonDays}
          onEdit={startEdit}
        />
      </div>

      <div className={CONFIG_SECTION_BOX}>
        <span className={CONFIG_SECTION_BADGE}>Tồn kho vắc-xin</span>
        <DaysRow
          id="vaccine-stock-hold-days"
          title="Giữ hàng cho gói đã bán"
          description="Mũi của gói đến hạn trong số ngày này được giữ hàng; bán gói hoặc chỉ định tiêm lẻ vượt phần còn lại thì báo thiếu."
          value={query.data.vaccineStockHoldDays}
          draft={stockHoldDays}
          editing={editing}
          disabled={mutation.isPending}
          onDraftChange={setStockHoldDays}
          onEdit={startEdit}
          max={MAX_STOCK_HOLD_DAYS}
        />
      </div>

      <div className={CONFIG_SECTION_BOX}>
        <span className={CONFIG_SECTION_BADGE}>Theo dõi sau tiêm</span>
        <div className="space-y-5">
          <DaysRow
            id="vaccine-observation-minutes"
            title="Thời gian theo dõi sau tiêm"
            description="Mũi tiêm từ nay theo dõi đủ số phút này mới hoàn thành; mũi đã tiêm giữ số phút cũ."
            value={query.data.vaccineObservationMinutes}
            draft={watchMinutes}
            editing={editing}
            disabled={mutation.isPending}
            onDraftChange={setWatchMinutes}
            onEdit={startEdit}
            min={MIN_WATCH_MINUTES}
            max={MAX_WATCH_MINUTES}
            unit="phút"
          />
          <div>
            {editing ? (
              <label htmlFor="vaccine-post-advice" className="text-[14.5px] font-semibold text-slate-900">
                Dặn dò chung sau tiêm
              </label>
            ) : (
              <p className="text-[14.5px] font-semibold text-slate-900">Dặn dò chung sau tiêm</p>
            )}
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">In trên phiếu xác nhận sau tiêm, phía trên dặn dò riêng của từng vắc-xin.</p>
            {editing ? (
              <textarea
                id="vaccine-post-advice"
                rows={4}
                maxLength={ADVICE_MAX}
                value={advice}
                disabled={mutation.isPending}
                onChange={(e) => setAdvice(e.target.value)}
                onKeyDown={(e) => {
                  // Enter để lưu (Shift+Enter xuống dòng), như các ô khác của form.
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                className="mt-2 w-full max-w-3xl rounded-md border border-slate-300 px-2.5 py-2 text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            ) : (
              <div className="mt-2 flex items-start gap-2">
                <p className="max-w-3xl whitespace-pre-line text-sm text-slate-700">{query.data.vaccinePostAdvice || 'Chưa có lời dặn chung.'}</p>
                <EditIconButton onClick={startEdit} />
              </div>
            )}
          </div>
        </div>
      </div>

      <div className={CONFIG_SECTION_BOX}>
        <span className={CONFIG_SECTION_BADGE}>Lịch hẹn tiêm chủng</span>
        <div className="flex items-center justify-between gap-5">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Tự đặt lịch hẹn thật</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Thu tiền gói xong thì đặt lịch hẹn cả ngày cho mỗi ngày tiêm theo ngày dự kiến. Bật lên thì đặt luôn cho các mũi từ hôm nay của gói đã thu; tắt thì giữ lịch đã đặt.
            </p>
          </div>
          <ToggleSwitch
            checked={query.data.vaccineAutoAppointment}
            disabled={autoMutation.isPending}
            onChange={handleAutoAppointment}
            label="Tự đặt lịch hẹn thật"
          />
        </div>
        {autoMutation.isError && (
          <div className="mt-3">
            <ErrorBanner message={describeSaveError(autoMutation.error)} />
          </div>
        )}
      </div>

      {daysInvalid && <p className="text-sm text-red-600">Nhập số ngày từ {MIN_DAYS} đến {MAX_DAYS}.</p>}
      {stockHoldInvalid && <p className="text-sm text-red-600">Nhập số ngày giữ hàng từ {MIN_DAYS} đến {MAX_STOCK_HOLD_DAYS}.</p>}
      {minutesInvalid && (
        <p className="text-sm text-red-600">
          Nhập số phút theo dõi từ {MIN_WATCH_MINUTES} đến {MAX_WATCH_MINUTES}.
        </p>
      )}
      {mutation.isError && <ErrorBanner message={describeSaveError(mutation.error)} />}

      {editing && (
        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="secondary" onClick={handleCancel} disabled={mutation.isPending}>
            Huỷ
          </Button>
          <Button type="submit" loading={mutation.isPending} disabled={invalid}>
            Lưu
          </Button>
        </div>
      )}

      {savedNotice && (
        <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
          <CheckCircle size={15} weight="fill" aria-hidden="true" />
          Đã lưu cấu hình tiêm chủng.
        </div>
      )}
    </form>
  );
}
