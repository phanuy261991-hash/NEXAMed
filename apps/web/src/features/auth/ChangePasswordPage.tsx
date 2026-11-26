import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { describeSaveError } from '../../shared/api/save-error';
import { Button } from '../../shared/ui/Button';
import { PasswordInput } from '../../shared/ui/PasswordInput';
import { changePassword } from './auth.api';
import { useAuthStore } from './auth.store';
import { evaluateNewPassword, NewPasswordFields } from './NewPasswordFields';

/**
 * Bắt buộc đổi mật khẩu (mở rộng ADM-01) — `RequireAuth.tsx` chặn điều hướng tới mọi trang khác khi `user.mustChangePassword===true`. Cố ý đứng NGOÀI `AppShell`
 * (không sidebar) — người dùng chưa nên thấy menu khi còn nợ đổi mật khẩu.
 *
 * Từ #305, đường chính là bước 2 NGAY TRÊN thẻ đăng nhập (`LoginSetPasswordForm`, không hỏi lại mật khẩu hiện tại). Trang này còn lại cho phiên được KHÔI PHỤC sau F5/mở lại
 * (không còn mật khẩu tạm trong bộ nhớ) nên vẫn hỏi "Mật khẩu hiện tại". Máy chủ chặn mọi API khác cho tới khi đổi xong, và phản hồi trả PHIÊN MỚI (access token không còn cờ
 * phải đổi) — phải đặt lại vào kho phiên, nếu không các lệnh gọi sau đó vẫn dùng token cũ và bị chặn.
 */
export function ChangePasswordPage() {
  const user = useAuthStore((s) => s.user);
  const setSession = useAuthStore((s) => s.setSession);
  const updateUser = useAuthStore((s) => s.updateUser);
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { allOk } = evaluateNewPassword(newPassword, confirm, user?.username ?? '');
  const canSubmit = currentPassword !== '' && allOk && newPassword !== currentPassword;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await changePassword({ currentPassword, newPassword });
      if (result.accessToken && user) setSession(result.accessToken, { ...user, mustChangePassword: false });
      else updateUser({ mustChangePassword: false });
      navigate('/', { replace: true });
    } catch (err) {
      setError(describeSaveError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-50 px-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm rounded-lg bg-white p-8 shadow-md" noValidate>
        <h1 className="mb-1 text-xl font-semibold text-slate-900">Đổi mật khẩu</h1>
        <p className="mb-6 text-sm text-slate-500">
          {user?.mustChangePassword
            ? 'Tài khoản của bạn yêu cầu đổi mật khẩu trước khi tiếp tục sử dụng hệ thống.'
            : 'Đổi mật khẩu đăng nhập.'}
        </p>

        <label className="mb-1 block text-sm font-semibold text-slate-800" htmlFor="current-password">
          Mật khẩu hiện tại <span className="text-rose-500">*</span>
        </label>
        <div className="mb-1">
          <PasswordInput id="current-password" value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" required />
        </div>
        {user?.mustChangePassword ? <p className="mb-4 text-xs text-slate-500">Nhập mật khẩu tạm bạn đã nhận.</p> : <div className="mb-4" />}

        <NewPasswordFields
          idPrefix="change"
          username={user?.username ?? ''}
          newPassword={newPassword}
          onNewPasswordChange={setNewPassword}
          confirm={confirm}
          onConfirmChange={setConfirm}
          disabled={submitting}
        />

        {error && (
          <p role="alert" className="mb-4 text-sm text-rose-600">
            {error}
          </p>
        )}

        <Button type="submit" loading={submitting} disabled={!canSubmit} className="w-full">
          Đổi mật khẩu
        </Button>
      </form>
    </div>
  );
}
