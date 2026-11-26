import { Check } from '@phosphor-icons/react';
import { PasswordInput } from '../../shared/ui/PasswordInput';
import { checkPasswordRequirementsPreview } from './password-policy-preview';

/**
 * Cặp ô "Mật khẩu mới" + "Nhập lại mật khẩu mới" kèm danh sách điều kiện hiện NGAY lúc gõ (docs/DECISIONS.md #305, mockup "Đặt mật khẩu mới khi đăng nhập"). Dùng chung
 * cho thẻ đăng nhập bước 2 (`LoginSetPasswordForm`) và trang `/change-password` (phiên khôi phục sau F5) để hai nơi không lệch nhau. Điều kiện "không chứa tên đăng nhập"/
 * "không quá phổ biến"/"khớp nhau" là vi phạm thật khi sai → đỏ; độ dài/chữ-số chỉ là chưa đủ → xám, tránh đỏ khi đang gõ dở.
 */
export function evaluateNewPassword(newPassword: string, confirm: string, username: string) {
  const requirements = checkPasswordRequirementsPreview(newPassword, username);
  const matches = newPassword !== '' && newPassword === confirm;
  return { requirements, matches, allOk: requirements.every((r) => r.ok) && matches };
}

export function NewPasswordFields({
  idPrefix,
  username,
  newPassword,
  onNewPasswordChange,
  confirm,
  onConfirmChange,
  disabled = false,
}: {
  idPrefix: string;
  username: string;
  newPassword: string;
  onNewPasswordChange: (value: string) => void;
  confirm: string;
  onConfirmChange: (value: string) => void;
  disabled?: boolean;
}) {
  const { requirements, matches } = evaluateNewPassword(newPassword, confirm, username);
  const items: Array<{ id: string; label: string; ok: boolean; violated: boolean }> = [
    ...requirements.map((r) => ({ id: r.id, label: r.label, ok: r.ok && newPassword !== '', violated: !r.ok && newPassword !== '' && (r.id === 'notUsername' || r.id === 'notCommon') })),
    { id: 'match', label: 'Hai mật khẩu khớp nhau', ok: matches, violated: confirm !== '' && !matches },
  ];

  return (
    <>
      <label className="mb-1 block text-sm font-semibold text-slate-800" htmlFor={`${idPrefix}-new`}>
        Mật khẩu mới <span className="text-rose-500">*</span>
      </label>
      <div className="mb-3.5">
        <PasswordInput id={`${idPrefix}-new`} value={newPassword} onChange={onNewPasswordChange} autoComplete="new-password" required disabled={disabled} />
      </div>

      <label className="mb-1 block text-sm font-semibold text-slate-800" htmlFor={`${idPrefix}-confirm`}>
        Nhập lại mật khẩu mới <span className="text-rose-500">*</span>
      </label>
      <div className="mb-3">
        <PasswordInput id={`${idPrefix}-confirm`} value={confirm} onChange={onConfirmChange} autoComplete="new-password" required disabled={disabled} />
      </div>

      <ul className="mb-4 grid gap-1 text-[13px]" aria-label="Điều kiện mật khẩu mới">
        {items.map((r) => (
          <li key={r.id} className={`flex items-center gap-2 ${r.ok ? 'text-emerald-700' : r.violated ? 'text-rose-700' : 'text-slate-500'}`}>
            <span
              className={`flex h-4 w-4 flex-none items-center justify-center rounded-full border ${r.ok ? 'border-emerald-600 bg-emerald-600 text-white' : r.violated ? 'border-rose-600' : 'border-slate-400'}`}
              aria-hidden="true"
            >
              {r.ok && <Check size={10} weight="bold" />}
            </span>
            {r.label}
          </li>
        ))}
      </ul>
    </>
  );
}
