import { useEffect, useState } from 'react';
import { CheckCircle } from '@phosphor-icons/react';
import { Button } from '../../shared/ui/Button';
import { EditIconButton } from '../../shared/ui/EditIconButton';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useClinicSettingsQuery, useUpdateClinicSettingsMutation } from './clinic.queries';

/**
 * Fallback trước khi `useClinicSettingsQuery()` tải xong — khớp `DEFAULT_OVERDUE_WAIT_WARNING_MINUTES`
 * ở `@nexamed/shared`, khai riêng ở đây thay vì import thẳng (hằng số giá trị thuần từ
 * `packages/shared` không export được qua `vite build` — cùng lỗi bundler đã gặp ở
 * `ReceptionDoctorQueuePage.tsx`/`docs/DECISIONS.md` #032).
 */
const DEFAULT_OVERDUE_WAIT_WARNING_MINUTES = 30;

const sectionBoxClassName = 'relative rounded-lg border border-slate-200 p-4 pt-6';
const sectionBadgeClassName =
  'absolute -top-3 left-4 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white';

/**
 * "Cấu hình khám" — pill mới ở `/admin/system-config` (2026-08-28, chủ dự án yêu cầu trực tiếp).
 * Chỉ 1 cấu hình ở v1: ngưỡng "chờ lâu" ở Hàng đợi khám (`ReceptionDoctorQueuePage.tsx`) — trước
 * đây hardcode `WAIT_WARNING_MINUTES=30`, nay đọc/ghi qua `GET/PATCH /clinic-settings` có sẵn từ
 * S2-07 (field `overdueWaitWarningMinutes` mới, không endpoint/permission mới). Cùng khuôn
 * `PaymentConfigPane.tsx` (pill phẳng, 1 cấu hình) nhưng dùng edit/Lưu/Huỷ tường minh thay vì
 * auto-save tức thời — tránh lưu giá trị dở dang lúc đang gõ số.
 */
export function ExamConfigPane() {
  const query = useClinicSettingsQuery();
  const mutation = useUpdateClinicSettingsMutation();

  const [editing, setEditing] = useState(false);
  const [minutes, setMinutes] = useState(String(DEFAULT_OVERDUE_WAIT_WARNING_MINUTES));
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!query.data) return;
    setMinutes(String(query.data.overdueWaitWarningMinutes));
  }, [query.data]);

  function handleCancel() {
    setMinutes(String(query.data?.overdueWaitWarningMinutes ?? DEFAULT_OVERDUE_WAIT_WARNING_MINUTES));
    setEditing(false);
  }

  function handleSave() {
    const parsed = Number(minutes);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 240) return;
    mutation.mutate(
      { overdueWaitWarningMinutes: parsed },
      {
        onSuccess: () => {
          setEditing(false);
          setSavedNotice(true);
          setTimeout(() => setSavedNotice(false), 3000);
        },
      },
    );
  }

  if (query.isPending) {
    return <Skeleton className="h-28 w-full" />;
  }
  if (query.isError) {
    return (
      <ErrorBanner
        error={query.error}
        message="Không tải được cấu hình khám."
        onRetry={() => void query.refetch()}
      />
    );
  }

  const invalid = editing && (!Number.isInteger(Number(minutes)) || Number(minutes) < 1 || Number(minutes) > 240);

  return (
    <div>
      <div className="mb-3 flex items-start justify-end gap-3">
        {!editing && <EditIconButton onClick={() => setEditing(true)} />}
      </div>

      <div className={sectionBoxClassName}>
        <span className={sectionBadgeClassName}>Cảnh báo chờ lâu</span>

        <div className="flex items-center justify-between gap-5">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Ngưỡng thời gian tính &quot;chờ lâu&quot;</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Khách chờ khám vượt quá số phút quy định, tính từ thời điểm tiếp nhận, sẽ được đánh dấu &quot;Chờ
              lâu&quot; trong Hàng đợi khám để bác sĩ ưu tiên xử lý.
            </p>
          </div>
          <div className="flex flex-shrink-0 items-center gap-2">
            {editing ? (
              <>
                <input
                  id="overdue-wait-warning-minutes"
                  type="number"
                  min={1}
                  max={240}
                  value={minutes}
                  onChange={(e) => setMinutes(e.target.value)}
                  className="w-20 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
                <span className="text-sm text-slate-500">phút</span>
              </>
            ) : (
              <span className="rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-[15px] font-semibold text-blue-700">
                {query.data.overdueWaitWarningMinutes} phút
              </span>
            )}
          </div>
        </div>

        {editing && (
          <div className="mt-4 flex items-center justify-end gap-2">
            <Button type="button" variant="secondary" onClick={handleCancel} disabled={mutation.isPending}>
              Huỷ
            </Button>
            <Button type="button" loading={mutation.isPending} disabled={invalid} onClick={handleSave}>
              Lưu
            </Button>
          </div>
        )}

        {mutation.isError && <ErrorBanner message="Không lưu được cấu hình. Thử lại." />}
      </div>

      <div className={`mt-4 ${sectionBoxClassName}`}>
        <span className={sectionBadgeClassName}>Tạm nghỉ / Đóng ca</span>

        <div className="flex items-start justify-between gap-5">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Cho phép bác sĩ đóng ca khẩn cấp</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Bác sĩ tự bấm &quot;Đóng ca hôm nay&quot; bất kỳ lúc nào (đóng đột xuất, ngoài kế hoạch). Tắt thì bác sĩ
              chỉ còn &quot;Tạm nghỉ&quot; — vẫn được nhắc đóng ca tự động đúng giờ đóng cửa phòng khám như bình
              thường.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={query.data.allowEmergencyEndShift}
              disabled={mutation.isPending}
              onChange={(e) => mutation.mutate({ allowEmergencyEndShift: e.target.checked })}
              aria-label="Cho phép bác sĩ đóng ca khẩn cấp"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        <div className="mt-4 flex items-start justify-between gap-5 border-t border-slate-100 pt-4">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Cho phép lễ tân đóng ca hộ bác sĩ</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Lễ tân thấy nút thao tác hộ ở khu vực điều phối, cho tạm nghỉ/đóng ca hộ khi bác sĩ rời đi gấp không
              kịp thao tác. Tắt thì lễ tân chỉ xem được trạng thái, không thao tác được.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={query.data.allowReceptionistEndShift}
              disabled={mutation.isPending}
              onChange={(e) => mutation.mutate({ allowReceptionistEndShift: e.target.checked })}
              aria-label="Cho phép lễ tân đóng ca hộ bác sĩ"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        <div className="mt-4 flex items-start justify-between gap-5 border-t border-slate-100 pt-4">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Nhắc và bắt buộc đóng ca</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Bật: hết giờ làm việc hiện nhắc đóng ca, và bác sĩ còn ngày trước chưa đóng ca phải đóng (một lần xác nhận) mới nhận được bệnh nhân mới; lễ tân
              đóng hộ được. Tắt: không nhắc, không chặn, không hiện dải nhắc — phù hợp phòng khám không có thói quen đóng ca (ví dụ chỉ 1 bác sĩ).
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={query.data.requirePreviousShiftClosed}
              disabled={mutation.isPending}
              onChange={(e) => mutation.mutate({ requirePreviousShiftClosed: e.target.checked })}
              aria-label="Nhắc và bắt buộc đóng ca"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>
      </div>

      <div className={`mt-4 ${sectionBoxClassName}`}>
        <span className={sectionBadgeClassName}>Gợi ý mã ICD-10</span>

        <div className="flex items-start justify-between gap-5">
          <div>
            <p className="text-[14.5px] font-semibold text-slate-900">Gợi ý mã ICD-10 từ ô Chẩn đoán</p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Tắt (mặc định): màn khám giữ nguyên, bác sĩ tự tìm mã ở ô ICD-10.
              <br />
              Bật: hệ thống tách từng cụm bệnh bác sĩ gõ ở ô &quot;Chẩn đoán&quot; và gợi ý tối đa 3 mã ICD-10 cho
              mỗi cụm (từ danh mục Bộ Y tế, ưu tiên mã bác sĩ hay dùng, ẩn mã sai giới tính). Bác sĩ bấm từng mã mới
              thêm — hệ thống không tự gán mã.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={query.data.icd10SuggestionEnabled}
              disabled={mutation.isPending}
              onChange={(e) => mutation.mutate({ icd10SuggestionEnabled: e.target.checked })}
              aria-label="Gợi ý mã ICD-10 từ ô Chẩn đoán"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>

        <div className="mt-4 flex items-start justify-between gap-5 border-t border-slate-100 pt-4">
          <div>
            <p className={`text-[14.5px] font-semibold ${query.data.icd10SuggestionEnabled ? 'text-slate-900' : 'text-slate-400'}`}>
              Học từ lịch sử chọn mã
            </p>
            <p className="mt-1 max-w-2xl text-[13px] leading-snug text-slate-500">
              Tắt (mặc định): gợi ý chỉ dựa vào tên bệnh và số lần bác sĩ đã dùng mỗi mã, không ghi thêm dữ liệu.
              <br />
              Bật: khi &quot;Hoàn tất khám&quot;, hệ thống ghi nhớ bác sĩ đã chọn mã nào cho cụm chẩn đoán nào (từ
              các mã bấm ở khối gợi ý) để lần sau xếp mã đó lên đầu. Chỉ có ý nghĩa khi &quot;Gợi ý mã ICD-10&quot;
              đang bật.
            </p>
          </div>
          <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={query.data.icd10SuggestionLearningEnabled}
              disabled={mutation.isPending || !query.data.icd10SuggestionEnabled}
              onChange={(e) => mutation.mutate({ icd10SuggestionLearningEnabled: e.target.checked })}
              aria-label="Học từ lịch sử chọn mã"
            />
            <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-brand-teal peer-disabled:opacity-60" />
            <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
          </label>
        </div>
      </div>

      {savedNotice && (
        <div className="mt-4 flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
          <CheckCircle size={15} weight="fill" aria-hidden="true" />
          Đã lưu cấu hình khám.
        </div>
      )}
    </div>
  );
}