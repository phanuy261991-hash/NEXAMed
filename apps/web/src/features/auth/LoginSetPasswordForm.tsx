import { useState, type FormEvent } from 'react';
import { Warning } from '@phosphor-icons/react';
import { describeSaveError } from '../../shared/api/save-error';
import { Button } from '../../shared/ui/Button';
import type { CurrentUser } from '@nexamed/shared';
import { changePassword } from './auth.api';
import { useAuthStore } from './auth.store';
import { evaluateNewPassword, NewPasswordFields } from './NewPasswordFields';

/**
 * Bước 2 của thẻ đăng nhập (docs/DECISIONS.md #305, mockup "Đặt mật khẩu mới khi đăng nhập"): đăng nhập bằng mật khẩu tạm đúng thì thẻ đổi luôn sang đặt mật khẩu mới,
 * không chuyển sang trang khác. Mật khẩu tạm vừa gõ ở bước 1 giữ trong bộ nhớ của màn này (KHÔNG lưu đâu cả) nên không hỏi lại "Mật khẩu hiện tại". Lỗi hiện ngay trên thẻ
 * bằng tiếng Việt, giữ nguyên chữ đã nhập.
 */
export function LoginSetPasswordForm({
  user,
  accessToken,
  currentPassword,
  companyName,
  onDone,
  onSwitchAccount,
}: {
  user: CurrentUser;
  accessToken: string;
  currentPassword: string;
  companyName: string | null;
  onDone: () => void;
  onSwitchAccount: () => void;
}) {
  const setSession = useAuthStore((s) => s.setSession);
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { allOk } = evaluateNewPassword(newPassword, confirm, user.username);
  const canSubmit = allOk && newPassword !== currentPassword;
  const initials = (user.displayName ?? user.fullName).trim().split(/\s+/).slice(-2).map((w) => w.charAt(0).toUpperCase()).join('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await changePassword({ currentPassword, newPassword });
      // Đổi xong máy chủ cấp phiên MỚI (token cũ còn cờ phải đổi bị chặn) — đặt lại vào kho phiên rồi vào ứng dụng.
      setSession(result.accessToken ?? accessToken, { ...user, mustChangePassword: false });
      onDone();
    } catch (err) {
      setError(describeSaveError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mb-auto mt-6 w-full max-w-[420px] pb-3 desktop:my-auto">
      {companyName && (
        <div className="mb-4 border-b border-slate-300 pb-3.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Phòng khám</p>
          <p className="text-lg font-semibold text-slate-900">{companyName}</p>
        </div>
      )}

      <h1 className="text-center text-2xl font-semibold tracking-tight text-slate-900 desktop:text-[26px]">Đặt mật khẩu mới</h1>
      <p className="mb-4 mt-1.5 text-center text-sm text-slate-600">Mật khẩu tạm đã đúng. Chọn mật khẩu của riêng bạn để vào hệ thống.</p>
      <div className="mb-5 flex justify-center">
        <span className="inline-flex items-center gap-2 rounded-full border border-slate-300 py-0.5 pl-1 pr-3 text-[13px] font-semibold text-slate-800">
          <span className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-brand-teal-tint text-[11px] text-brand-teal-active" aria-hidden="true">
            {initials}
          </span>
          {user.username}
        </span>
      </div>

      {error && (
        <div role="alert" className="mb-4 flex items-start gap-2.5 rounded-md border border-rose-300 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
          <Warning size={18} weight="bold" className="mt-0.5 flex-shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Chưa đổi được mật khẩu</p>
            <p className="font-normal text-slate-700">{error}</p>
          </div>
        </div>
      )}

      <NewPasswordFields
        idPrefix="login-set"
        username={user.username}
        newPassword={newPassword}
        onNewPasswordChange={setNewPassword}
        confirm={confirm}
        onConfirmChange={setConfirm}
        disabled={submitting}
      />

      <Button type="submit" loading={submitting} disabled={!canSubmit} className="h-12 w-full desktop:h-[46px]">
        Đặt mật khẩu và vào hệ thống
      </Button>

      <button type="button" onClick={onSwitchAccount} disabled={submitting} className="mt-3.5 block w-full text-center text-[13px] font-semibold text-blue-600 hover:text-blue-700 disabled:opacity-60">
        Đăng nhập bằng tài khoản khác
      </button>
    </form>
  );
}
