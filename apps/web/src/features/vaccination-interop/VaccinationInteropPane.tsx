import { useEffect, useState } from 'react';
import type { InteropActionResult, UpdateVaccinationInteropSettingsRequest, VaccinationInteropAccount } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { describeSaveError } from '../../shared/api/save-error';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TwoOptionToggle } from '../../shared/ui/TwoOptionToggle';
import { useHasPermission } from '../auth/usePermission';
import { useShowBranchInfo } from '../branch/BranchChip';
import { isValidGatewayUrl } from '../prescription-interop/gateway-url';
import { InteropResultAlert } from '../prescription-interop/InteropResultAlert';
import { VaccinationInteropAccountDialog } from './VaccinationInteropAccountDialog';
import { shortTime } from './vaccination-interop-view';
import {
  useSaveVaccinationInteropAccountMutation,
  useTestVaccinationInteropAccountMutation,
  useUpdateVaccinationInteropSettingsMutation,
  useVaccinationInteropAccountsQuery,
  useVaccinationInteropSettingsQuery,
} from './vaccination-interop.queries';

type Mode = 'OFF' | 'ON';
const normalizeUrl = (v: string) => v.trim().replace(/\/+$/, '');

/** "Liên thông tiêm chủng" ở Cấu hình hệ thống (docs/DECISIONS.md #353): công tắc và địa chỉ máy chủ chung công ty, tài khoản theo chi nhánh. */
export function VaccinationInteropPane() {
  const canManage = useHasPermission('clinic_config', 'update');
  const showBranch = useShowBranchInfo();
  const settingsQuery = useVaccinationInteropSettingsQuery();
  const updateMutation = useUpdateVaccinationInteropSettingsMutation();
  const saveAccount = useSaveVaccinationInteropAccountMutation();
  const testAccount = useTestVaccinationInteropAccountMutation();
  const { saveError, run, clear } = useSaveAttempt();
  const [draft, setDraft] = useState<UpdateVaccinationInteropSettingsRequest | null>(null);
  const [saved, setSaved] = useState(false);
  const [editing, setEditing] = useState<VaccinationInteropAccount | null>(null);
  const [testResult, setTestResult] = useState<InteropActionResult | null>(null);

  const server = settingsQuery.data;
  const accountsQuery = useVaccinationInteropAccountsQuery(draft?.enabled === true);
  // Chỉ nạp lần đầu: lưu tài khoản hoặc kiểm tra kết nối làm mới cấu hình, không được mất phần đang sửa dở.
  useEffect(() => {
    if (server) setDraft((d) => d ?? { enabled: server.enabled, sendEnabled: server.sendEnabled, gatewayUrl: server.gatewayUrl });
  }, [server]);

  const urlValid = draft !== null && isValidGatewayUrl(draft.gatewayUrl);
  const urlDirty = Boolean(draft && server && normalizeUrl(draft.gatewayUrl) !== server.gatewayUrl);
  const dirty = Boolean(draft && server && (draft.enabled !== server.enabled || draft.sendEnabled !== server.sendEnabled || urlDirty));
  const canTurnOnSend = server !== undefined && !urlDirty && (server.canEnableSend || server.sendEnabled);

  function patch(next: Partial<UpdateVaccinationInteropSettingsRequest>) {
    setSaved(false);
    clear();
    setDraft((d) => (d ? { ...d, ...next } : d));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || !urlValid || !dirty || !canManage) return;
    const ok = await run(async () => {
      const next = await updateMutation.mutateAsync({ ...draft, gatewayUrl: draft.gatewayUrl.trim() });
      setDraft({ enabled: next.enabled, sendEnabled: next.sendEnabled, gatewayUrl: next.gatewayUrl });
    });
    if (ok) {
      setSaved(true);
      setTestResult(null);
    }
  }

  function handleCancel() {
    if (!server) return;
    clear();
    setDraft({ enabled: server.enabled, sendEnabled: server.sendEnabled, gatewayUrl: server.gatewayUrl });
  }

  async function handleTest(account: VaccinationInteropAccount) {
    setTestResult(null);
    try {
      setTestResult(await testAccount.mutateAsync(account.branchId));
    } catch (err) {
      setTestResult({ outcome: 'UNREACHABLE', message: describeSaveError(err), errors: [] });
    }
  }

  const missing = <span className="text-slate-500">Chưa nhập</span>;
  const columns: DataTableColumn<VaccinationInteropAccount>[] = [
    ...(showBranch ? [{ key: 'branch', header: 'Chi nhánh', cell: (a: VaccinationInteropAccount) => <span className="font-semibold">{a.branchName}</span> }] : []),
    { key: 'facility', header: 'Tên cơ sở tiêm chủng', cell: (a) => a.facilityName ?? missing },
    { key: 'username', header: 'Tài khoản', cell: (a) => a.username ?? missing },
    { key: 'password', header: 'Mật khẩu', align: 'center', nowrap: true, cell: (a) => <StatusBadge tone={a.hasPassword ? 'success' : 'neutral'}>{a.hasPassword ? 'Đã lưu' : 'Chưa có'}</StatusBadge> },
    {
      key: 'connection',
      header: 'Kết nối',
      align: 'center',
      nowrap: true,
      cell: (a) => (
        <>
          <StatusBadge tone={a.verifiedAt ? 'success' : 'neutral'}>{a.verifiedAt ? 'Đã kết nối' : 'Chưa kết nối'}</StatusBadge>
          {a.verifiedAt && <p className="mt-0.5 text-[13px] text-slate-600">{shortTime(a.verifiedAt)}</p>}
        </>
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      cell: (a) =>
        canManage && (
          <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
            <Button type="button" variant="secondary" className="px-3 py-1 text-xs" disabled={testAccount.isPending} onClick={() => setEditing(a)}>
              {a.hasPassword ? 'Sửa' : 'Nhập tài khoản'}
            </Button>
            {a.hasPassword && (
              <Button
                type="button"
                variant="secondary"
                className="px-3 py-1 text-xs"
                loading={testAccount.isPending && testAccount.variables === a.branchId}
                disabled={testAccount.isPending || urlDirty}
                title={urlDirty ? 'Lưu địa chỉ máy chủ trước khi kiểm tra kết nối' : undefined}
                onClick={() => void handleTest(a)}
              >
                Kiểm tra kết nối
              </Button>
            )}
          </div>
        ),
    },
  ];

  return (
    <div className="flex h-full flex-col">
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => void handleSubmit(e)}>
        <h2 className="sr-only">Liên thông tiêm chủng</h2>
        {settingsQuery.isError && <ErrorBanner error={settingsQuery.error} message="Không tải được cấu hình liên thông tiêm chủng." onRetry={() => void settingsQuery.refetch()} />}
        {settingsQuery.isPending && (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        )}
        {draft && (
          <>
            <div className="scroll-hover min-h-0 flex-1 space-y-8 overflow-y-auto pb-4 pt-3">
              <BoxedSection badge="Liên thông tiêm chủng quốc gia">
                <p className="mb-2 text-sm font-semibold text-slate-800">Gửi mũi tiêm lên Hệ thống tiêm chủng quốc gia</p>
                <TwoOptionToggle<Mode>
                  options={[
                    { value: 'OFF', label: 'Không liên thông' },
                    { value: 'ON', label: 'Có liên thông' },
                  ]}
                  value={draft.enabled ? 'ON' : 'OFF'}
                  onChange={(next) => next && patch(next === 'ON' ? { enabled: true } : { enabled: false, sendEnabled: false })}
                  disabled={!canManage}
                />
                <p className="mt-2 text-xs text-slate-500">Áp dụng cho mũi ký từ lúc bật. Mũi đã tiêm trước đó không gửi.</p>
              </BoxedSection>

              {draft.enabled && (
                <>
                  <BoxedSection badge="Kết nối máy chủ">
                    <div className="grid grid-cols-1 gap-x-6 gap-y-4 lg:grid-cols-2">
                      <div>
                        <label htmlFor="vi-url" className="mb-1.5 block text-sm font-semibold text-slate-800">
                          Địa chỉ máy chủ <span className="text-rose-500">*</span>
                        </label>
                        <input
                          id="vi-url"
                          className="w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-800"
                          value={draft.gatewayUrl}
                          onChange={(e) => patch({ gatewayUrl: e.target.value })}
                          disabled={!canManage}
                          inputMode="url"
                          maxLength={300}
                        />
                        {!urlValid ? (
                          <p className="mt-1 text-xs font-semibold text-rose-700">Địa chỉ phải bắt đầu bằng https://.</p>
                        ) : urlDirty ? (
                          <p className="mt-1 text-xs text-amber-800">Lưu địa chỉ mới thì phải kiểm tra kết nối lại rồi mới bật gửi được.</p>
                        ) : (
                          <p className="mt-1 text-xs text-slate-500">Đổi khi Sở Y tế cấp địa chỉ khác.</p>
                        )}
                      </div>
                      <div>
                        <p className="mb-1.5 text-sm font-semibold text-slate-800">Gửi lên hệ thống</p>
                        <TwoOptionToggle<Mode>
                          options={[
                            { value: 'OFF', label: 'Tắt, chỉ xếp hàng chờ' },
                            { value: 'ON', label: 'Bật, tự gửi sau khi ký' },
                          ]}
                          value={draft.sendEnabled ? 'ON' : 'OFF'}
                          onChange={(next) => next && patch({ sendEnabled: next === 'ON' })}
                          disabled={!canManage || (!draft.sendEnabled && !canTurnOnSend)}
                        />
                        <p className="mt-1.5 text-xs text-slate-500">Bật sau khi kiểm tra kết nối thành công.</p>
                      </div>
                    </div>
                  </BoxedSection>

                  <BoxedSection badge={showBranch ? 'Tài khoản theo chi nhánh' : 'Tài khoản'}>
                    {accountsQuery.isError && <ErrorBanner error={accountsQuery.error} message="Không tải được tài khoản liên thông." onRetry={() => void accountsQuery.refetch()} />}
                    {accountsQuery.isPending && <Skeleton className="h-16 w-full" />}
                    {accountsQuery.data && <DataTable ariaLabel="Tài khoản liên thông tiêm chủng" columns={columns} rows={accountsQuery.data.items} getRowKey={(a) => a.branchId} />}
                    {testResult && <InteropResultAlert result={testResult} />}
                    <p className="mt-2 text-xs text-slate-500">Sở Y tế cấp tài khoản và chỉ cho phép kết nối từ địa chỉ Internet đã đăng ký.</p>
                  </BoxedSection>
                </>
              )}
            </div>

            <div className="flex flex-shrink-0 items-center justify-end gap-3 border-t border-slate-200 pt-4">
              <div className="mr-auto min-h-5 text-sm" aria-live="polite">
                {saveError && <span className="font-semibold text-rose-700">{saveError.message}</span>}
                {saved && !dirty && !saveError && <span className="font-semibold text-emerald-700">Đã lưu.</span>}
              </div>
              {canManage && (
                <>
                  <Button type="button" variant="secondary" onClick={handleCancel} disabled={!dirty || updateMutation.isPending}>
                    Huỷ
                  </Button>
                  <Button type="submit" loading={updateMutation.isPending} disabled={!dirty || !urlValid}>
                    Lưu
                  </Button>
                </>
              )}
            </div>
          </>
        )}
      </form>

      {/* Hộp có <form> riêng nên nằm ngoài <form> của trang. */}
      {editing && (
        <VaccinationInteropAccountDialog
          account={editing}
          showBranch={showBranch}
          onSave={async (body) => {
            setTestResult(null);
            await saveAccount.mutateAsync({ branchId: editing.branchId, body });
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
