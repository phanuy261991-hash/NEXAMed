import { useState } from 'react';
import { Lock } from '@phosphor-icons/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAppConfig } from '../../app/AppConfigProvider';
import { requestBreakGlass } from '../../shared/api/break-glass.api';
import { queryKey } from '../../shared/api/query-keys';
import { Button } from '../../shared/ui/Button';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { PasswordInput } from '../../shared/ui/PasswordInput';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Textarea } from '../../shared/ui/Textarea';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { RESTRICTED_INFO_ENTITY, RESTRICTED_INFO_NOTICE } from './obgyn-history-view';

export function RestrictedTag() {
  return (
    <span className="inline-flex flex-none items-center gap-1 whitespace-nowrap text-xs font-semibold text-amber-800">
      <Lock size={13} weight="bold" aria-hidden="true" />
      Hạn chế xem
    </span>
  );
}

/** Câu báo đứng thay cho tên bệnh bị che trong bảng, danh sách. */
export function RestrictedText() {
  return (
    <span className="inline-flex max-w-full items-center gap-1 whitespace-nowrap font-semibold text-amber-800">
      <Lock size={13} weight="bold" className="flex-none" aria-hidden="true" />
      {RESTRICTED_INFO_NOTICE}
    </span>
  );
}

/** Dải báo có phần bị che; `onView` mở hộp mở khẩn. */
export function RestrictedNotice({ onView }: { onView?: () => void }) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2">
      <Lock size={15} weight="bold" className="flex-none text-amber-800" aria-hidden="true" />
      <span className="min-w-0 flex-1 text-sm font-semibold text-amber-900">{RESTRICTED_INFO_NOTICE}</span>
      {onView && (
        <Button type="button" variant="secondary" className="flex-none px-2.5 py-1 text-xs" onClick={onView}>
          Xem
        </Button>
      )}
    </div>
  );
}

/** Mở khẩn phần hạn chế của một người bệnh: bắt buộc lý do và mật khẩu của chính mình, cùng cơ chế phá kính (`POST /break-glass`). */
export function RestrictedInfoDialog({ patientId, patientName, onGranted, onClose }: { patientId: string; patientName: string; onGranted: () => void; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  // Mở một lần là mở mọi phần hạn chế của người bệnh này: tiền sử, bệnh nền, chẩn đoán, hồ sơ phá thai, sàng lọc sau sinh.
  const mutation = useMutation({
    mutationFn: requestBreakGlass,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'patient') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'abortion-record') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'encounter') });
    },
  });
  const { saveError, run } = useSaveAttempt();
  const incomplete = reason.trim() === '' || password === '';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    if (incomplete || mutation.isPending) return;
    if (await run(() => mutation.mutateAsync({ entityType: RESTRICTED_INFO_ENTITY, entityId: patientId, reason: reason.trim(), password }))) onGranted();
  }

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Xem thông tin hạn chế">
      <form noValidate className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={Lock} title="Xem thông tin hạn chế" subtitle={patientName} onClose={onClose} />
        {saveError && <SaveErrorBanner message={saveError.message} />}
        {showErrors && incomplete && !saveError && <SaveErrorBanner message="Nhập lý do và mật khẩu đăng nhập." />}
        <p className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">Lần xem này được ghi vào nhật ký.</p>
        <div className="flex flex-col gap-4">
          <Textarea id="restricted-reason" label="Lý do" required autoFocus rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <div>
            <label htmlFor="restricted-password" className="mb-1 block text-sm font-semibold text-slate-800">
              Mật khẩu đăng nhập <span className="text-rose-500">*</span>
            </label>
            <PasswordInput id="restricted-password" value={password} onChange={setPassword} autoComplete="current-password" />
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2.5">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Xem
          </Button>
        </div>
      </form>
    </div>
  );
}
