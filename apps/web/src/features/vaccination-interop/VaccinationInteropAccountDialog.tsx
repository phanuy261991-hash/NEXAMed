import { useState } from 'react';
import { Key } from '@phosphor-icons/react';
import type { SaveVaccinationInteropAccountRequest, VaccinationInteropAccount } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { PasswordInput } from '../../shared/ui/PasswordInput';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';

const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';
const labelClassName = 'mb-1.5 block text-sm font-semibold text-slate-800';

/** Nhập/sửa tài khoản Hệ thống tiêm chủng quốc gia của một chi nhánh. Mật khẩu chỉ ghi đè được: lần đầu bắt buộc, sau đó để trống là giữ nguyên. */
export function VaccinationInteropAccountDialog({
  account,
  showBranch,
  onSave,
  onClose,
}: {
  account: VaccinationInteropAccount;
  showBranch: boolean;
  onSave: (body: SaveVaccinationInteropAccountRequest) => Promise<unknown>;
  onClose: () => void;
}) {
  const [facilityName, setFacilityName] = useState(account.facilityName ?? '');
  const [username, setUsername] = useState(account.username ?? '');
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const { saveError, run } = useSaveAttempt();
  const invalid = !facilityName.trim() || !username.trim() || (!account.hasPassword && !password);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (invalid || saving) return;
    setSaving(true);
    const ok = await run(() => onSave({ facilityName: facilityName.trim(), username: username.trim(), ...(password ? { password } : {}) }));
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Tài khoản liên thông">
      <form className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg bg-white p-6 shadow-xl" onSubmit={(e) => void handleSubmit(e)}>
        <ModalHeader icon={Key} title="Tài khoản liên thông" subtitle={showBranch ? `Chi nhánh ${account.branchName}` : undefined} onClose={onClose} />
        <div className="space-y-4">
          <div>
            <label htmlFor="vi-facility" className={labelClassName}>
              Tên cơ sở tiêm chủng <span className="text-rose-500">*</span>
            </label>
            <input id="vi-facility" className={inputClassName} value={facilityName} onChange={(e) => setFacilityName(e.target.value)} maxLength={255} autoFocus />
          </div>
          <div>
            <label htmlFor="vi-username" className={labelClassName}>
              Tài khoản <span className="text-rose-500">*</span>
            </label>
            <input id="vi-username" className={inputClassName} value={username} onChange={(e) => setUsername(e.target.value)} maxLength={100} placeholder="Do Sở Y tế cấp" autoComplete="off" />
          </div>
          <div>
            <label htmlFor="vi-password" className={labelClassName}>
              Mật khẩu {!account.hasPassword && <span className="text-rose-500">*</span>}
            </label>
            <PasswordInput id="vi-password" value={password} onChange={setPassword} autoComplete="new-password" placeholder={account.hasPassword ? 'Để trống để giữ mật khẩu đã lưu' : undefined} />
            <p className="mt-1 text-xs text-slate-500">Lưu mã hoá, không hiện lại.</p>
          </div>
          <RecordFormNotice saveError={saveError} />
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Huỷ
          </Button>
          <Button type="submit" loading={saving} disabled={invalid}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}
