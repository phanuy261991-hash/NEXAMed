import { useMemo, useState } from 'react';
import { ArrowCounterClockwise, Key, LockKeyOpen, MagnifyingGlass, PencilSimple, Plus, Prohibit } from '@phosphor-icons/react';
import type { UserAccountSummary, UserAccountWithTemporaryPassword } from '@nexamed/shared';
import { ACTION_CONFLICT_MESSAGE, describeSaveError, isConflictError } from '../../shared/api/save-error';
import { useEditedRecordGuard } from '../../shared/hooks/useStaleRecordWatch';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useInfiniteScrollSentinel } from '../../shared/hooks/useInfiniteScrollSentinel';
import { InfiniteScrollTail } from '../../shared/ui/InfiniteListFooter';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { EmptyState } from '../../shared/ui/EmptyState';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TemporaryPasswordDialog } from '../../shared/ui/TemporaryPasswordDialog';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { SelectionToolbar } from '../../shared/ui/SelectionToolbar';
import { useRowSelection } from '../../shared/hooks/useRowSelection';
import { useHasPermission } from '../auth/usePermission';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { useDepartmentsQuery } from '../department/department.queries';
import { useRolesQuery } from '../role/role.queries';
import { roleLabel } from '../role/role-labels';
import { UserAccountFormDialog, type UserAccountFormValues } from './UserAccountFormDialog';
import {
  useCreateUserAccountMutation,
  useResetUserPasswordMutation,
  useUnlockUserAccountMutation,
  useUpdateUserAccountMutation,
  useUserAccountsInfiniteQuery,
} from './user-account.queries';
import { getUserAccount } from './user-account.api';
import { getLockBadge } from './user-account-lock';

const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

function errorMessage(err: unknown): string {
  return isConflictError(err) ? ACTION_CONFLICT_MESSAGE : describeSaveError(err);
}

/** `undefined`/`''` → `null` (xoá trên server), chuỗi có nội dung → giữ nguyên — dùng cho mọi trường text tuỳ chọn lúc PATCH. */
function nullableText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * "Quản lý tài khoản" (mở rộng ADM-01) — bảng danh sách + modal Thêm/Sửa (`UserAccountFormDialog`)
 * + dialog "Đặt lại mật khẩu" riêng. Đặt trong pill cùng trang với "Vai trò & Phân quyền"
 * (`RolePermissionPage.tsx`). Danh sách tải THEO LÔ 50 dòng khi cuộn, tìm kiếm chạy ở máy chủ
 * (công ty có hơn 100 tài khoản vẫn tìm được mọi người) — cùng khuôn `InvoiceListPage`/`ReceptionListPage`.
 */
export function UserAccountPane() {
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<{ mode: 'create' | 'edit'; item?: UserAccountSummary } | null>(null);
  const [resetPasswordTarget, setResetPasswordTarget] = useState<UserAccountSummary | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<UserAccountSummary | null>(null);
  const [unlockTarget, setUnlockTarget] = useState<UserAccountSummary | null>(null);
  // Mật khẩu tạm vừa được máy chủ sinh (tạo tài khoản / cấp lại, #305) — hiện MỘT lần trong `TemporaryPasswordDialog` rồi bỏ.
  const [issued, setIssued] = useState<{ kind: 'create' | 'reset'; account: UserAccountSummary; password: string } | null>(null);
  // Nút "Mở khoá" chỉ hiện với người được phân quyền (docs/DECISIONS.md #239); phạm vi chi nhánh do máy chủ kiểm.
  const canUnlock = useHasPermission('user_account', 'unlock');
  const [actionError, setActionError] = useState<string | null>(null);

  // Tìm ở máy chủ trên TOÀN BỘ tài khoản (không chỉ lô đã tải), tải từng lô khi cuộn.
  const debouncedSearch = useDebouncedValue(search, 400);
  const accountsQuery = useUserAccountsInfiniteQuery(debouncedSearch.trim());
  const departmentsQuery = useDepartmentsQuery();
  // Tra cứu phụ chỉ gọi khi có quyền đọc — vai trò `system_admin` mặc định quản lý tài khoản/mở khoá nhưng không đọc được danh mục dùng chung và danh sách vai trò (máy chủ trả 403).
  const canReadReferenceCatalog = useHasPermission('reference_catalog', 'read');
  const canReadRoles = useHasPermission('role_permission', 'read');
  const employmentStatusQuery = useReferenceCatalogQuery('EMPLOYMENT_STATUS', undefined, { enabled: canReadReferenceCatalog });
  const rolesQuery = useRolesQuery({ enabled: canReadRoles });
  const createMutation = useCreateUserAccountMutation();
  const updateMutation = useUpdateUserAccountMutation();

  const departmentNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of departmentsQuery.data?.items ?? []) map.set(d.id, d.name);
    return map;
  }, [departmentsQuery.data]);

  const employmentStatusNameByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const i of employmentStatusQuery.data?.items ?? []) map.set(i.code, i.name);
    return map;
  }, [employmentStatusQuery.data]);

  const employmentStatusDeactivatesByCode = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const i of employmentStatusQuery.data?.items ?? []) map.set(i.code, i.deactivatesAccount);
    return map;
  }, [employmentStatusQuery.data]);

  const roleIdByName = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rolesQuery.data?.items ?? []) map.set(r.name, r.id);
    return map;
  }, [rolesQuery.data]);

  const items = useMemo(() => accountsQuery.data?.pages.flatMap((p) => p.items) ?? [], [accountsQuery.data]);
  // Có dữ liệu thì luôn giữ bảng: lô tải thêm lỗi chỉ hiện dải báo cuối bảng, không làm mất các dòng đã có.
  const hasData = accountsQuery.data !== undefined;
  const hasNextPage = accountsQuery.hasNextPage;
  const isLoadMoreError = accountsQuery.isFetchNextPageError;
  const sentinelRef = useInfiniteScrollSentinel({
    enabled: hasNextPage && !accountsQuery.isFetchingNextPage && !isLoadMoreError,
    onReach: () => void accountsQuery.fetchNextPage(),
    watchKey: items.length,
  });

  const itemIds = useMemo(() => items.map((u) => u.id), [items]);
  const rowSelection = useRowSelection(itemIds);
  const guard = useEditedRecordGuard({
    editing: modal?.mode === 'edit' ? modal.item : undefined,
    watchKey: 'user',
    fetchLatest: getUserAccount,
    onFresh: (fresh) => setModal(fresh ? { mode: 'edit', item: fresh } : null),
    onReloaded: () => void accountsQuery.refetch(),
  });

  function currentRoleIdsFor(item: UserAccountSummary): string[] {
    return item.roleNames.map((name) => roleIdByName.get(name)).filter((id): id is string => id !== undefined);
  }

  // "Lưu và nhập tiếp" (.claude/docs/ui-guidelines.md mục 4.7) — đóng modal hay giữ để nhập tiếp
  // thuộc về form con (nó await Promise này), nơi này chỉ lo gửi request + set lỗi hiển thị.
  async function handleSubmit(values: UserAccountFormValues): Promise<void> {
    setActionError(null);
    try {
      if (modal?.mode === 'create') {
        const created: UserAccountWithTemporaryPassword = await createMutation.mutateAsync({
          username: values.username.trim(),
          fullName: values.fullName.trim(),
          displayName: values.displayName.trim(),
          phone: values.phone.trim() || undefined,
          email: values.email.trim() || undefined,
          dob: values.dob || undefined,
          gender: values.gender || undefined,
          licenseNo: values.licenseNo.trim() || undefined,
          licenseIssuedAt: values.licenseIssuedAt || undefined,
          licenseIssuedPlace: values.licenseIssuedPlace.trim() || undefined,
          academicTitleCode: values.academicTitleCode || undefined,
          positionCode: values.positionCode || undefined,
          employmentStatusCode: values.employmentStatusCode || undefined,
          employmentTypeCode: values.employmentTypeCode || undefined,
          canSignMedicalRecord: values.canSignMedicalRecord,
          // Kiểu chung bắt có trường này; máy chủ vốn luôn buộc đổi khi tự sinh mật khẩu tạm (#305).
          mustChangePassword: true,
          departmentId: values.departmentId || undefined,
          defaultRoomId: values.defaultRoomId || undefined,
          roleIds: values.roleIds,
          branchIds: values.branchIds.length > 0 ? values.branchIds : undefined,
        });
        if (created.temporaryPassword) setIssued({ kind: 'create', account: created, password: created.temporaryPassword });
      } else if (modal?.item) {
        // Trạng thái làm việc tự-vô-hiệu-hoá (toggle "Đang hoạt động" đã bị khoá/disabled trong
        // form, xem UserAccountFormDialog) — KHÔNG gửi `isActive` trong trường hợp này. Form React
        // luôn giữ `values.isActive` là boolean cụ thể (không có khái niệm "chưa đụng tới" như
        // field text rỗng), gửi thẳng `true` sẽ bị backend hiểu là client cố ép kích hoạt lại →
        // 409 ACCOUNT_CANNOT_REACTIVATE_WHILE_RESIGNED dù người dùng không hề đụng vào toggle đó
        // (bug thật phát hiện lúc kiểm bằng Playwright, không phải suy đoán) — để trống cho backend
        // tự lặng lẽ ép `false` (`resolveAccountActiveState`, `user-account.service.ts`).
        const statusDeactivates = values.employmentStatusCode
          ? (employmentStatusDeactivatesByCode.get(values.employmentStatusCode) ?? false)
          : false;
        await updateMutation.mutateAsync({
          id: modal.item.id,
          body: {
            fullName: values.fullName.trim(),
            displayName: values.displayName.trim(),
            phone: nullableText(values.phone),
            email: nullableText(values.email),
            dob: values.dob || null,
            gender: values.gender || null,
            licenseNo: nullableText(values.licenseNo),
            licenseIssuedAt: values.licenseIssuedAt || null,
            licenseIssuedPlace: nullableText(values.licenseIssuedPlace),
            academicTitleCode: nullableText(values.academicTitleCode),
            positionCode: nullableText(values.positionCode),
            employmentStatusCode: nullableText(values.employmentStatusCode),
            employmentTypeCode: nullableText(values.employmentTypeCode),
            canSignMedicalRecord: values.canSignMedicalRecord,
            departmentId: nullableText(values.departmentId),
            defaultRoomId: nullableText(values.defaultRoomId),
            isActive: statusDeactivates ? undefined : values.isActive,
            roleIds: values.roleIds,
            branchIds: values.branchIds.length > 0 ? values.branchIds : undefined,
            version: modal.item.version,
          },
        });
      }
    } catch (err) {
      // Lỗi lưu từ form Thêm/Sửa hiện NGAY TRONG form (`UserAccountFormDialog` bắt lại bằng `useSaveAttempt`) — không đẩy ra banner trang phía sau lớp phủ.
      if (isConflictError(err)) void accountsQuery.refetch();
      throw err;
    }
  }

  /** Nhãn khoá đăng nhập của một dòng (null = không khoá hoặc khoá tạm đã hết hạn) — tính theo giờ lúc vẽ. */
  function lockBadge(item: UserAccountSummary) {
    return getLockBadge(item, new Date());
  }

  /** Nút "Vô hiệu hoá" nhanh ở danh sách (không cần mở form Sửa) — bắt xác nhận vì thu hồi phiên đang mở ngay lập tức. */
  function handleDeactivate(item: UserAccountSummary) {
    setActionError(null);
    updateMutation.mutate(
      { id: item.id, body: { isActive: false, version: item.version } },
      { onSuccess: () => setDeactivateTarget(null), onError: (err) => setActionError(errorMessage(err)) },
    );
  }

  /** "Kích hoạt lại" — trực tiếp không cần xác nhận (cùng cách `ReferenceCatalogPane` xử lý "Khôi phục"). Có thể 409 nếu Trạng thái làm việc vẫn tự-vô-hiệu-hoá. */
  function handleReactivate(item: UserAccountSummary) {
    setActionError(null);
    updateMutation.mutate({ id: item.id, body: { isActive: true, version: item.version } }, { onError: (err) => setActionError(errorMessage(err)) });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-72">
          <MagnifyingGlass
            size={15}
            weight="regular"
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo mã NV, họ tên hoặc tên đăng nhập..."
            className={`${inputClassName} pl-8`}
          />
        </div>
        <Button type="button" onClick={() => setModal({ mode: 'create' })}>
          <Plus size={16} weight="bold" aria-hidden="true" />
          Thêm tài khoản
        </Button>
      </div>

      {actionError && <ErrorBanner message={actionError} />}
      {accountsQuery.isError && !hasData && <ErrorBanner message="Không tải được danh sách tài khoản." onRetry={() => accountsQuery.refetch()} />}

      {accountsQuery.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      )}

      {hasData && items.length === 0 && (
        <EmptyState icon={MagnifyingGlass} title="Không tìm thấy tài khoản nào" description="Thử từ khoá khác hoặc thêm tài khoản mới." />
      )}

      {hasData && items.length > 0 && (
        <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-200 bg-white scroll-hover">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 z-10">
              <tr className="border-b-2 border-blue-600 bg-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-800">
                <th className="w-10 px-4 py-2.5 text-center">
                  <SelectionCheckbox
                    checked={rowSelection.allLoadedSelected}
                    indeterminate={rowSelection.someLoadedSelected}
                    onChange={rowSelection.toggleAll}
                    ariaLabel="Chọn tất cả"
                  />
                </th>
                <th className="w-32 px-4 py-2.5 text-center">Mã NV</th>
                <th className="px-4 py-2.5 text-left">Họ tên</th>
                <th className="px-4 py-2.5 text-center">Tên đăng nhập</th>
                <th className="px-4 py-2.5 text-left">Vai trò</th>
                <th className="px-4 py-2.5 text-center">Khoa/Phòng</th>
                <th className="px-4 py-2.5 text-center">Trạng thái làm việc</th>
                <th className="px-4 py-2.5 text-center">Trạng thái tài khoản</th>
                <th className="w-24 px-4 py-2.5 text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-b border-slate-200 last:border-0">
                  <td className="px-4 py-2 text-center">
                    <SelectionCheckbox checked={rowSelection.isSelected(item.id)} onChange={() => rowSelection.toggle(item.id)} ariaLabel={`Chọn ${item.fullName}`} />
                  </td>
                  <td
                    className="cursor-pointer px-4 py-2 text-center font-medium text-blue-600 hover:text-blue-700"
                    onDoubleClick={() => setModal({ mode: 'edit', item })}
                  >
                    {item.employeeCode ?? '—'}
                  </td>
                  <td className="px-4 py-2 text-left font-medium text-slate-900">{item.fullName}</td>
                  <td className="px-4 py-2 text-center font-medium text-slate-600">{item.username}</td>
                  <td className="px-4 py-2 text-left font-medium text-slate-600">
                    {item.roleNames.length > 0 ? item.roleNames.map((name) => roleLabel(name)).join(', ') : '—'}
                  </td>
                  <td className="px-4 py-2 text-center font-medium text-slate-600">
                    {item.departmentId ? (departmentNameById.get(item.departmentId) ?? '—') : '—'}
                  </td>
                  <td className="px-4 py-2 text-center font-medium text-slate-600">
                    {item.employmentStatusCode ? (employmentStatusNameByCode.get(item.employmentStatusCode) ?? '—') : '—'}
                  </td>
                  <td className="px-4 py-2 text-center">
                    <div className="flex flex-wrap items-center justify-center gap-1">
                      <StatusBadge tone={item.isActive ? 'success' : 'neutral'}>{item.isActive ? 'Đang hoạt động' : 'Vô hiệu hoá'}</StatusBadge>
                      {lockBadge(item) && <StatusBadge tone={lockBadge(item)!.tone}>{lockBadge(item)!.text}</StatusBadge>}
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    {/* ≤3 nút thao tác → xếp ngang 1 hàng (không cho wrap xuống dòng, tránh chồng
                        lên nhau khi cột hẹp); >3 nút thì gộp vào 1 nút "..." mở menu thay vì thêm
                        icon rời — chưa tới ngưỡng đó ở đây (2 nút). */}
                    <div className="flex flex-nowrap items-center justify-center gap-1.5">
                      <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => setModal({ mode: 'edit', item })} />
                      {canUnlock && lockBadge(item) && <RowActionButton icon={LockKeyOpen} label="Mở khoá" tone="amber" onClick={() => setUnlockTarget(item)} />}
                      {item.isActive ? (
                        <RowActionButton icon={Prohibit} label="Vô hiệu hoá" tone="danger" onClick={() => setDeactivateTarget(item)} />
                      ) : (
                        <RowActionButton icon={ArrowCounterClockwise} label="Kích hoạt lại" tone="primary" onClick={() => handleReactivate(item)} />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <InfiniteScrollTail sentinelRef={sentinelRef} hasNextPage={hasNextPage} isFetchingNextPage={accountsQuery.isFetchingNextPage} />
        </div>
      )}
      {/* Ngoài vùng cuộn của bảng (ui-guidelines mục 9: chân bảng không đặt trong vùng cuộn) nên luôn thấy ngay khi lô kế tiếp lỗi. */}
      {hasData && isLoadMoreError && (
        <ErrorBanner message="Không tải thêm được. Các tài khoản đã có vẫn giữ nguyên." onRetry={() => void accountsQuery.fetchNextPage()} />
      )}

      <SelectionToolbar count={rowSelection.selectedCount} onClear={rowSelection.clear} />

      {modal && (
        <UserAccountFormDialog
          key={modal.item ? `${modal.item.id}:${modal.item.version}` : 'new'}
          stale={guard.stale}
          onReload={guard.reload}
          mode={modal.mode}
          item={modal.item}
          currentRoleIds={modal.item ? currentRoleIdsFor(modal.item) : []}
          submitting={createMutation.isPending || updateMutation.isPending}
          onCancel={() => setModal(null)}
          onSubmit={handleSubmit}
          onResetPassword={modal.item ? () => setResetPasswordTarget(modal.item!) : undefined}
        />
      )}

      {resetPasswordTarget && (
        <ResetPasswordDialog
          item={resetPasswordTarget}
          onCancel={() => setResetPasswordTarget(null)}
          onDone={(result) => {
            setResetPasswordTarget(null);
            setModal(null);
            if (result.temporaryPassword) setIssued({ kind: 'reset', account: result, password: result.temporaryPassword });
          }}
        />
      )}

      {issued && (
        <TemporaryPasswordDialog
          title={issued.kind === 'create' ? 'Đã tạo tài khoản' : 'Đã cấp lại mật khẩu'}
          rows={[
            { label: 'Nhân viên', value: issued.account.fullName, sub: issued.account.roleNames.map((name) => roleLabel(name)).join(', ') || undefined },
            { label: 'Tên đăng nhập', value: issued.account.username },
          ]}
          secret={issued.password}
          oneTimeNote={
            issued.kind === 'create'
              ? 'Đóng hộp này là không xem lại được. Mất mật khẩu thì cấp lại từ danh sách tài khoản.'
              : 'Mọi phiên đang mở của tài khoản này đã bị đăng xuất.'
          }
          footnote={issued.kind === 'create' ? 'Nhân viên đổi mật khẩu khi đăng nhập lần đầu.' : undefined}
          // "Thêm tài khoản khác" chỉ khi hộp Thêm tài khoản đã đóng (nút "Lưu"); "Lưu và nhập tiếp" thì form vẫn mở sẵn phía sau.
          secondaryAction={
            issued.kind === 'create' && modal === null
              ? {
                  label: 'Thêm tài khoản khác',
                  onClick: () => {
                    setIssued(null);
                    setModal({ mode: 'create' });
                  },
                }
              : undefined
          }
          closeWarningTarget={issued.account.username}
          onClose={() => setIssued(null)}
        />
      )}

      {unlockTarget && <UnlockDialog item={unlockTarget} onCancel={() => setUnlockTarget(null)} onDone={() => setUnlockTarget(null)} />}

      {deactivateTarget && (
        <ConfirmDialog
          icon={Prohibit}
          tone="danger"
          title="Vô hiệu hoá tài khoản"
          rows={[{ label: 'Tài khoản', value: deactivateTarget.fullName, sub: deactivateTarget.username }]}
          note="Đăng xuất mọi phiên ngay"
          onClose={() => setDeactivateTarget(null)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setDeactivateTarget(null)}>
                Huỷ
              </Button>
              <Button type="button" variant="danger" loading={updateMutation.isPending} onClick={() => handleDeactivate(deactivateTarget)}>
                Vô hiệu hoá
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}

/**
 * "Cấp lại mật khẩu" (#305) — máy chủ tự sinh mật khẩu tạm, KHÔNG có ô nhập: kết quả đi tiếp sang `TemporaryPasswordDialog` (hiện một lần). Luôn buộc đổi ở lần đăng nhập kế tiếp,
 * thu hồi mọi phiên đang mở và xoá khoá đăng nhập sai.
 */
function ResetPasswordDialog({
  item,
  onCancel,
  onDone,
}: {
  item: UserAccountSummary;
  onCancel: () => void;
  onDone: (result: UserAccountWithTemporaryPassword) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const resetMutation = useResetUserPasswordMutation();

  function submit() {
    setError(null);
    resetMutation.mutate({ id: item.id, body: { version: item.version } }, { onSuccess: onDone, onError: (err) => setError(errorMessage(err)) });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <ConfirmDialog
        icon={Key}
        title="Cấp lại mật khẩu"
        rows={[{ label: 'Tài khoản', value: item.fullName, sub: item.username }]}
        note="Đăng xuất mọi phiên đang mở. Nhân viên phải đổi mật khẩu khi đăng nhập lại."
        error={error}
        onClose={onCancel}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={onCancel}>
              Huỷ
            </Button>
            <Button type="submit" loading={resetMutation.isPending}>
              Cấp mật khẩu tạm
            </Button>
          </>
        }
      />
    </form>
  );
}

/**
 * Xác nhận "Mở khoá" (docs/DECISIONS.md #239) — dùng `ConfirmDialog` dùng chung (gọn, ít chữ). Lỗi 404 = tài khoản ngoài phạm vi chi nhánh của người mở, 409 = có người vừa sửa tài khoản này.
 */
function UnlockDialog({ item, onCancel, onDone }: { item: UserAccountSummary; onCancel: () => void; onDone: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const unlockMutation = useUnlockUserAccountMutation();
  const lock = getLockBadge(item, new Date());

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        unlockMutation.mutate({ id: item.id, body: { version: item.version } }, { onSuccess: onDone, onError: (err) => setError(errorMessage(err)) });
      }}
    >
      <ConfirmDialog
        icon={LockKeyOpen}
        title="Mở khoá tài khoản"
        rows={[
          { label: 'Tài khoản', value: item.fullName, sub: item.username },
          { label: 'Tình trạng', value: lock ? <StatusBadge tone={lock.tone}>{lock.text}</StatusBadge> : 'Đã hết khoá' },
        ]}
        note="Mật khẩu giữ nguyên"
        error={error}
        onClose={onCancel}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={onCancel}>
              Huỷ
            </Button>
            <Button type="submit" loading={unlockMutation.isPending}>
              Mở khoá
            </Button>
          </>
        }
      />
    </form>
  );
}
