import { useMemo, useRef, useState } from 'react';
import { Bank, PencilSimple, Plus, Vault } from '@phosphor-icons/react';
import type { CashAccount, CashAccountType } from '@nexamed/shared';
import { useHasPermission } from '../auth/usePermission';
import { useAuthStore } from '../auth/auth.store';
import { hasMultipleBranches } from '../branch/branch-visibility';
import { BranchChip } from '../branch/BranchChip';
import { Combobox } from '../../shared/ui/Combobox';
import { Button } from '../../shared/ui/Button';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { DateInput } from '../../shared/ui/DateInput';
import { MoneyInput } from '../../shared/ui/MoneyInput';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { EmptyState } from '../../shared/ui/EmptyState';
import { DataTable } from '../../shared/ui/DataTable';
import { selectionColumn } from '../../shared/ui/selection-column';
import { SelectionToolbar } from '../../shared/ui/SelectionToolbar';
import { useRowSelection } from '../../shared/hooks/useRowSelection';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useEditedRecordGuard } from '../../shared/hooks/useStaleRecordWatch';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { fetchOneFromList } from '../../shared/api/fetch-one-from-list';
import { formatVnd } from '../../shared/format/currency';
import { getCashAccounts } from './cash-account.api';
import { useCashAccountsQuery, useCreateCashAccountMutation, useUpdateCashAccountMutation } from './cash-account.queries';

const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

const TYPE_LABEL: Record<CashAccountType, string> = { CASH: 'Tiền mặt', BANK: 'Ngân hàng', DRAWER: 'Két thu ngân' };

function todayDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

interface FormValues {
  name: string;
  branchId: string;
  type: 'CASH' | 'BANK';
  bankName: string;
  bankAccountNo: string;
  openingBalance: number | undefined;
  openingBalanceAt: string;
  isDefault: boolean;
  isActive: boolean;
}

function toFormValues(item?: CashAccount, defaultBranchId?: string | null): FormValues {
  return {
    name: item?.name ?? '',
    branchId: item?.branchId ?? defaultBranchId ?? '',
    type: item?.type === 'BANK' ? 'BANK' : 'CASH',
    bankName: item?.bankName ?? '',
    bankAccountNo: item?.bankAccountNo ?? '',
    openingBalance: item?.openingBalance ?? 0,
    openingBalanceAt: item?.openingBalanceAt ? item.openingBalanceAt.slice(0, 10) : todayDateString(),
    isDefault: item?.isDefault ?? false,
    isActive: item?.isActive ?? true,
  };
}

function CashAccountFormModal({
  mode,
  item,
  branchOptions,
  defaultBranchId,
  submitting,
  stale,
  onReload,
  onCancel,
  onSubmit,
}: {
  mode: 'create' | 'edit';
  item?: CashAccount;
  /** `null` = công ty 1 chi nhánh → không hiện ô chi nhánh. */
  branchOptions: { value: string; label: string }[] | null;
  defaultBranchId: string | null;
  submitting: boolean;
  /** Người khác vừa lưu bản mới của bản ghi này (phát hiện lúc form đang mở) — khoá nút Lưu tới khi tải lại. */
  stale: boolean;
  onReload: () => void | Promise<void>;
  onCancel: () => void;
  onSubmit: (dto: FormValues) => Promise<void>;
}) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [values, setValues] = useState<FormValues>(() => toFormValues(item, defaultBranchId));
  const { flashVisible, triggerFlash } = useSaveFlash();
  const { saveError, run } = useSaveAttempt();

  function set<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  const isValid = values.name.trim() !== '' && (values.type === 'CASH' || values.bankAccountNo.trim() !== '') && !stale;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValid) return;
    if (await run(() => onSubmit(values))) onCancel();
  }

  async function handleSaveAndContinue() {
    if (!isValid) return;
    if (!(await run(() => onSubmit(values)))) return;
    setValues(toFormValues(undefined, defaultBranchId));
    nameInputRef.current?.focus();
    triggerFlash();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <form className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader
          icon={Vault}
          title={mode === 'create' ? 'Thêm Quỹ' : 'Sửa Quỹ'}
          subtitle="Cấu hình thanh toán: Quỹ"
          onClose={onCancel}
          right={
            mode === 'edit' && item ? (
              <span className="rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600" title="Mã tự sinh, không sửa được">
                Mã: {item.code}
              </span>
            ) : undefined
          }
        />

        <SaveFlashBanner visible={flashVisible} />

        <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="ca-name" className="text-sm font-semibold text-slate-800">
              Tên quỹ <span className="text-rose-500">*</span>
            </label>
            <input
              ref={nameInputRef}
              id="ca-name"
              value={values.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="Ví dụ: Quỹ tiền mặt, Tài khoản Vietcombank"
              className={inputClassName}
            />
          </div>

          {branchOptions && (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label htmlFor="ca-branch" className="text-sm font-semibold text-slate-800">
                Chi nhánh <span className="text-rose-500">*</span>
              </label>
              {mode === 'create' ? (
                <Combobox id="ca-branch" value={values.branchId} onChange={(v) => set('branchId', v)} options={branchOptions} />
              ) : (
                <p id="ca-branch" className="break-words rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[15px] font-normal text-slate-700">{item?.branchName}</p>
              )}
              <p className="text-[11px] text-slate-400">Quỹ thuộc đúng một chi nhánh, không đổi được sau khi tạo. Chuyển quỹ chỉ giữa hai quỹ cùng chi nhánh.</p>
            </div>
          )}

          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label className="text-sm font-semibold text-slate-800">
              Loại quỹ <span className="text-rose-500">*</span>
            </label>
            <div className="flex overflow-hidden rounded-md border border-slate-300">
              <button
                type="button"
                disabled={mode === 'edit'}
                onClick={() => set('type', 'CASH')}
                className={`flex-1 px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${
                  values.type === 'CASH' ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                Tiền mặt
              </button>
              <button
                type="button"
                disabled={mode === 'edit'}
                onClick={() => set('type', 'BANK')}
                className={`flex-1 border-l border-slate-300 px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${
                  values.type === 'BANK' ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                Ngân hàng
              </button>
            </div>
            {mode === 'edit' && <p className="text-[11px] text-slate-400">Không đổi được loại quỹ sau khi tạo.</p>}
          </div>

          {values.type === 'BANK' && (
            <>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="ca-bank-name" className="text-sm font-semibold text-slate-800">
                  Tên ngân hàng
                </label>
                <input id="ca-bank-name" value={values.bankName} onChange={(e) => set('bankName', e.target.value)} className={inputClassName} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="ca-bank-no" className="text-sm font-semibold text-slate-800">
                  Số tài khoản <span className="text-rose-500">*</span>
                </label>
                <input id="ca-bank-no" value={values.bankAccountNo} onChange={(e) => set('bankAccountNo', e.target.value)} className={inputClassName} />
              </div>
            </>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="ca-opening-balance" className="text-sm font-semibold text-slate-800">
              Số dư đầu kỳ
            </label>
            <MoneyInput id="ca-opening-balance" value={values.openingBalance} onChange={(v) => set('openingBalance', v)} className={inputClassName} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="ca-opening-at" className="text-sm font-semibold text-slate-800">
              Mốc tính số dư
            </label>
            <DateInput id="ca-opening-at" value={values.openingBalanceAt} onChange={(v) => set('openingBalanceAt', v)} />
          </div>

          <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 sm:col-span-2">
            <input type="checkbox" checked={values.isDefault} onChange={(e) => set('isDefault', e.target.checked)} />
            Đặt làm quỹ mặc định cho loại &quot;{TYPE_LABEL[values.type]}&quot;
          </label>

          {mode === 'edit' && (
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-800 sm:col-span-2">
              <input type="checkbox" checked={values.isActive} onChange={(e) => set('isActive', e.target.checked)} />
              Đang hoạt động
            </label>
          )}
        </div>

        <div className="mt-4">
          <RecordFormNotice stale={stale} saveError={saveError} onReload={mode === 'edit' ? onReload : undefined} />
        </div>

        <div className="mt-6 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={submitting}>
            Huỷ
          </Button>
          {mode === 'create' && (
            <Button type="button" variant="secondary" loading={submitting} disabled={!isValid} onClick={handleSaveAndContinue}>
              Lưu và nhập tiếp
            </Button>
          )}
          <Button type="submit" loading={submitting} disabled={!isValid}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}

/**
 * "Quỹ" (tiền mặt/ngân hàng, Sổ quỹ & Thu chi GĐ1) — mục con trong pill "Cấu hình thanh toán"
 * (`/admin/system-config`). Đúng khuôn `DrugCatalogPane.tsx` (danh sách phẳng + modal Thêm/Sửa,
 * "Lưu và nhập tiếp" mục 4.7). Không có xoá — quỹ đã phát sinh giao dịch không xoá được, chỉ ẩn
 * qua `isActive` (đúng nguyên tắc CLAUDE.md "không xoá cứng dữ liệu nghiệp vụ").
 */
export function CashAccountPane() {
  const canManage = useHasPermission('cash_account', 'manage');
  // Đợt 2 chi nhánh (docs/DECISIONS.md #233, Q1): MỌI quỹ (kể cả ngân hàng) thuộc một chi nhánh. Cột/ô/bộ lọc chi nhánh chỉ hiện khi tài khoản làm việc ở từ 2 chi nhánh.
  const user = useAuthStore((s) => s.user);
  const multiBranch = hasMultipleBranches(user);
  const [allBranches, setAllBranches] = useState(false);
  const [modal, setModal] = useState<{ mode: 'create' | 'edit'; item?: CashAccount } | null>(null);

  const query = useCashAccountsQuery({ allBranches: multiBranch && allBranches });
  const createMutation = useCreateCashAccountMutation();
  const updateMutation = useUpdateCashAccountMutation();

  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const itemIds = useMemo(() => items.map((i) => i.id), [items]);
  const rowSelection = useRowSelection(itemIds);
  const guard = useEditedRecordGuard({
    editing: modal?.mode === 'edit' ? modal.item : undefined,
    watchKey: 'cash-account',
    fetchLatest: (id) => fetchOneFromList(getCashAccounts, id),
    onFresh: (fresh) => setModal(fresh ? { mode: 'edit', item: fresh } : null),
    onReloaded: () => void query.refetch(),
  });

  async function handleSubmit(dto: FormValues) {
    if (modal?.mode === 'edit' && modal.item) {
      await updateMutation.mutateAsync({
        id: modal.item.id,
        body: {
          name: dto.name,
          bankName: dto.type === 'BANK' ? dto.bankName || null : null,
          bankAccountNo: dto.type === 'BANK' ? dto.bankAccountNo || null : null,
          isDefault: dto.isDefault,
          isActive: dto.isActive,
          version: modal.item.version,
        },
      });
    } else {
      await createMutation.mutateAsync({
        name: dto.name,
        ...(multiBranch && dto.branchId ? { branchId: dto.branchId } : {}),
        type: dto.type,
        bankName: dto.type === 'BANK' ? dto.bankName || null : null,
        bankAccountNo: dto.type === 'BANK' ? dto.bankAccountNo || null : null,
        openingBalance: dto.openingBalance ?? 0,
        openingBalanceAt: dto.openingBalanceAt,
        isDefault: dto.isDefault,
      });
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-xs text-slate-500">
          Quỹ tiền mặt/ngân hàng dùng cho phiếu thu/chi ngoài dịch vụ khám. Quỹ tiền mặt mặc định đã có sẵn — thêm quỹ
          ngân hàng khi phòng khám nhận chuyển khoản.
        </p>
        {multiBranch && (
          <Combobox
            id="cash-account-branch-filter"
            value={allBranches ? 'all' : 'current'}
            onChange={(v) => setAllBranches(v === 'all')}
            options={[
              { value: 'current', label: 'Chi nhánh đang làm việc' },
              { value: 'all', label: 'Chi nhánh: Tất cả (được gán)' },
            ]}
          />
        )}
        {canManage && (
          <Button type="button" onClick={() => setModal({ mode: 'create' })}>
            <Plus size={16} weight="bold" aria-hidden="true" />
            Thêm quỹ
          </Button>
        )}
      </div>

      {query.isError && <ErrorBanner error={query.error} message="Không tải được danh sách Quỹ." onRetry={() => query.refetch()} />}

      {query.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </div>
      )}

      {query.isSuccess && items.length === 0 && (
        <EmptyState icon={Vault} title="Chưa có quỹ nào" description="Thêm quỹ tiền mặt hoặc ngân hàng để bắt đầu lập phiếu thu/chi." />
      )}

      {query.isSuccess && items.length > 0 && (
        <DataTable
          fill
          minWidth={multiBranch ? 740 : 700}
          ariaLabel="Danh sách quỹ"
          rows={items}
          getRowKey={(item) => item.id}
          rowClassName={(item) => [item.isActive ? '' : 'opacity-50', rowSelection.isSelected(item.id) ? 'bg-blue-50' : ''].join(' ').trim()}
          columns={[
            selectionColumn<(typeof items)[number]>(rowSelection, (item) => item.id, (item) => item.name),
            { key: 'name', header: 'Quỹ', widthClassName: 'w-[26%]', truncate: true, cell: (item) => <TwoLineCell main={item.name} sub={item.code} /> },
            ...(multiBranch ? [{ key: 'branch', header: 'Chi nhánh', cell: (item: (typeof items)[number]) => <BranchChip name={item.branchName} /> }] : []),
            {
              key: 'type',
              header: 'Loại · tài khoản',
              widthClassName: 'w-[24%]',
              truncate: true,
              cell: (item) => (
                <TwoLineCell
                  main={item.type === 'BANK' ? <><Bank size={14} weight="bold" className="mr-1 inline align-[-2px]" aria-hidden="true" />{TYPE_LABEL[item.type]}</> : TYPE_LABEL[item.type]}
                  sub={
                    item.type === 'BANK' ? `${item.bankName ?? ''} · ${item.bankAccountNo ?? '—'}` : item.type === 'DRAWER' && item.ownerUserName ? `Két riêng của ${item.ownerUserName}` : undefined
                  }
                />
              ),
            },
            { key: 'opening', header: 'Số dư đầu kỳ', align: 'right', nowrap: true, cell: (item) => formatVnd(item.openingBalance) },
            {
              key: 'status',
              header: 'Trạng thái',
              align: 'center',
              nowrap: true,
              cell: (item) => (
                <span className="inline-flex flex-col items-center gap-1">
                  <StatusBadge tone={item.isActive ? 'success' : 'neutral'}>{item.isActive ? 'Đang hoạt động' : 'Ngưng dùng'}</StatusBadge>
                  {item.isDefault && <StatusBadge tone="accent">Mặc định</StatusBadge>}
                </span>
              ),
            },
            ...(canManage
              ? [{ key: 'actions', header: 'Thao tác', align: 'right' as const, nowrap: true, cell: (item: (typeof items)[number]) => <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => setModal({ mode: 'edit', item })} /> }]
              : []),
          ]}
        />
      )}

      <SelectionToolbar count={rowSelection.selectedCount} onClear={rowSelection.clear} />

      {modal && (
        <CashAccountFormModal
          key={modal.item ? `${modal.item.id}:${modal.item.version}` : 'new'}
          stale={guard.stale}
          onReload={guard.reload}
          mode={modal.mode}
          item={modal.item}
          branchOptions={multiBranch ? (user?.branches ?? []).map((b) => ({ value: b.id, label: b.name })) : null}
          defaultBranchId={user?.currentBranchId ?? null}
          submitting={createMutation.isPending || updateMutation.isPending}
          onCancel={() => setModal(null)}
          onSubmit={handleSubmit}
        />
      )}
    </div>
  );
}
