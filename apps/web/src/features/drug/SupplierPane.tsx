import { useRef, useState } from 'react';
import { ArrowCounterClockwise, DownloadSimple, Eye, FileXls, Flask, MagnifyingGlass, PencilSimple, Plus, Prohibit, Truck, UploadSimple } from '@phosphor-icons/react';
import { useNavigate } from 'react-router-dom';
import type { SupplierSummary } from '@nexamed/shared';
import { ACTION_CONFLICT_MESSAGE, describeSaveError, isConflictError } from '../../shared/api/save-error';
import { useHasAnyPermission, useHasPermission } from '../auth/usePermission';
import { SUPPLIER_MANAGE_PERMISSIONS } from '../auth/admin-permissions';
import { ActionMenu } from '../../shared/ui/ActionMenu';
import { Button } from '../../shared/ui/Button';
import { LabPartnerPriceImportDialog } from '../lab-partner/LabPartnerPriceImportDialog';
import { useDownloadLabPartnerPriceTemplateMutation, useExportLabPartnerPricesMutation } from '../lab-partner/lab-partner.queries';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { EmptyState } from '../../shared/ui/EmptyState';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { SelectionToolbar } from '../../shared/ui/SelectionToolbar';
import { useRowSelection } from '../../shared/hooks/useRowSelection';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useEditedRecordGuard } from '../../shared/hooks/useStaleRecordWatch';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { formatVnd } from '../../shared/format/currency';
import { useSupplierDebtSummariesQuery } from '../supplier-debt/supplier-debt.queries';
import { useLabPartnerSummaryQuery } from '../paraclinical/paraclinical.queries';
import { useCreateSupplierMutation, useSuppliersQuery, useUpdateSupplierMutation } from './supplier.queries';
import { getSupplier } from './supplier.api';

const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

interface ModalState {
  mode: 'create' | 'edit';
  item?: SupplierSummary;
}

/** Nhà cung cấp (Kho Thuốc & Vật tư y tế GĐ1, docs/DECISIONS.md #146) — nay được dùng ở trang riêng
 * `SupplierManagementPage.tsx` (nhóm sidebar "Quản lý nhà cung cấp", tách khỏi "Danh mục Thuốc và
 * Vật Tư"). Mã tự sinh (tiền tố NCC) — không có ô nhập mã, đúng khuôn `WorkShiftPane`. */
export function SupplierPane({ variant = 'supplier' }: { variant?: 'supplier' | 'labPartner' } = {}) {
  // "Gửi mẫu đối tác" (#291): cùng bảng nhà cung cấp, biến thể `labPartner` chỉ liệt kê đối tác xét nghiệm (danh mục Cận lâm sàng); biến thể mặc định hiện cả hai, đối tác có chip "Đối tác XN".
  const isPartnerView = variant === 'labPartner';
  const canManage = useHasAnyPermission(SUPPLIER_MANAGE_PERMISSIONS);
  // "Công nợ nhà cung cấp" Phần A (docs/DECISIONS.md #180/#182) — cột "Tổng mua"/"Còn nợ" + nút
  // "Xem" CHỈ hiện cho ai có supplier_debt.read (mặc định chỉ clinic_admin lúc ra mắt).
  const canReadDebt = useHasPermission('supplier_debt', 'read');
  // "Giá trả (Excel)" (#291 GĐ4): cùng quyền với việc sửa giá trả ở form dịch vụ kỹ thuật.
  const canEditPartnerPrices = useHasPermission('technical_service', 'update') && isPartnerView;
  const [priceImportOpen, setPriceImportOpen] = useState(false);
  const priceTemplateMutation = useDownloadLabPartnerPriceTemplateMutation();
  const priceExportMutation = useExportLabPartnerPricesMutation();
  const navigate = useNavigate();
  const [includeInactive, setIncludeInactive] = useState(false);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<ModalState | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<SupplierSummary | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const query = useSuppliersQuery(includeInactive);
  // Chỉ gọi công nợ khi có quyền xem — người chỉ có `supplier.read` (#291) không bị 403 thừa.
  const debtSummariesQuery = useSupplierDebtSummariesQuery(includeInactive, canReadDebt);
  const debtBySupplierId = new Map((debtSummariesQuery.data?.items ?? []).map((s) => [s.supplierId, s]));
  const partnerSummaryQuery = useLabPartnerSummaryQuery(isPartnerView);
  const serviceCountBySupplierId = new Map((partnerSummaryQuery.data?.items ?? []).map((i) => [i.supplierId, i.serviceCount]));
  const createMutation = useCreateSupplierMutation();
  const updateMutation = useUpdateSupplierMutation();

  // Tìm theo mã/tên/SĐT/MST — quy mô nhỏ (tải hết, không phân trang, đúng khuôn danh mục dùng chung), lọc thuần ở client.
  const q = search.trim().toLowerCase();
  const items = (query.data?.items ?? []).filter((s) => !isPartnerView || s.isLabPartner).filter(
    (s) => !q || s.code.toLowerCase().includes(q) || s.name.toLowerCase().includes(q) || (s.phone ?? '').includes(q) || (s.taxCode ?? '').toLowerCase().includes(q),
  );
  const itemIds = items.map((s) => s.id);
  const rowSelection = useRowSelection(itemIds);
  const guard = useEditedRecordGuard({
    editing: modal?.mode === 'edit' ? modal.item : undefined,
    watchKey: 'supplier',
    fetchLatest: getSupplier,
    onFresh: (fresh) => setModal(fresh ? { mode: 'edit', item: fresh } : null),
    onReloaded: () => void query.refetch(),
  });

  /** Lỗi thao tác nhanh ở danh sách: xung đột phiên bản → báo rõ + tải lại danh sách; lỗi khác dùng câu thống nhất. */
  function handleActionError(err: unknown) {
    if (isConflictError(err)) {
      setActionError(ACTION_CONFLICT_MESSAGE);
      void query.refetch();
      return;
    }
    setActionError(describeSaveError(err));
  }

  /** Nút "Ngưng sử dụng" nhanh ở danh sách — bắt xác nhận vì NCC sẽ hết chọn được khi lập Phiếu nhập kho mới. */
  function handleDeactivate(item: SupplierSummary) {
    setActionError(null);
    updateMutation.mutate(
      { id: item.id, body: { isActive: false, version: item.version } },
      { onSuccess: () => setDeactivateTarget(null), onError: handleActionError },
    );
  }

  /** "Kích hoạt lại" — trực tiếp không cần xác nhận (cùng cách `ReferenceCatalogPane`/`UserAccountPane` xử lý). */
  function handleReactivate(item: SupplierSummary) {
    setActionError(null);
    updateMutation.mutate({ id: item.id, body: { isActive: true, version: item.version } }, { onError: handleActionError });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-72">
            <MagnifyingGlass size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo mã, tên, SĐT hoặc mã số thuế..."
              className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} />
            {isPartnerView ? 'Hiện cả đối tác đã ngưng' : 'Hiện cả nhà cung cấp đã ngưng'}
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEditPartnerPrices && (
            <ActionMenu
              label="Giá trả (Excel)"
              items={[
                { key: 'template', label: 'Tải file mẫu', icon: <FileXls size={16} aria-hidden="true" />, onClick: () => priceTemplateMutation.mutate() },
                { key: 'export', label: 'Xuất giá trả hiện có', icon: <DownloadSimple size={16} aria-hidden="true" />, onClick: () => priceExportMutation.mutate() },
                { key: 'import', label: 'Nhập giá trả từ Excel…', icon: <UploadSimple size={16} aria-hidden="true" />, onClick: () => setPriceImportOpen(true) },
              ]}
            />
          )}
          {canManage && (
            <Button type="button" onClick={() => setModal({ mode: 'create' })}>
              <Plus size={16} weight="bold" aria-hidden="true" />
              {isPartnerView ? 'Thêm đối tác' : 'Thêm nhà cung cấp'}
            </Button>
          )}
        </div>
      </div>
      {(priceTemplateMutation.isError || priceExportMutation.isError) && <ErrorBanner message="Không tải được file Excel. Thử lại sau." />}
      {priceImportOpen && <LabPartnerPriceImportDialog onClose={() => setPriceImportOpen(false)} />}

      {actionError && <ErrorBanner message={actionError} />}
      {query.isError && <ErrorBanner message="Không tải được danh sách nhà cung cấp." onRetry={() => query.refetch()} />}

      {query.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {query.isSuccess && items.length === 0 && (
        <EmptyState
          icon={isPartnerView ? Flask : Truck}
          title={isPartnerView ? 'Chưa có đối tác xét nghiệm nào' : 'Chưa có nhà cung cấp nào'}
          description={isPartnerView ? 'Thêm đối tác để gửi mẫu xét nghiệm và theo dõi công nợ với họ.' : 'Thêm nhà cung cấp để dùng khi lập Phiếu nhập kho.'}
        />
      )}

      {query.isSuccess && items.length > 0 && (
        <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="scroll-hover h-full overflow-y-auto">
            <table className="w-full min-w-[1216px] border-collapse text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="border-b-2 border-blue-600 bg-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-800">
                  <th className="w-10 px-3 py-2.5 text-center">
                    <SelectionCheckbox
                      checked={rowSelection.allLoadedSelected}
                      indeterminate={rowSelection.someLoadedSelected}
                      onChange={rowSelection.toggleAll}
                      ariaLabel="Chọn tất cả"
                    />
                  </th>
                  <th className="w-24 px-3 py-2.5 text-center">Mã</th>
                  <th className="min-w-[200px] px-3 py-2.5 text-left">{isPartnerView ? 'Tên đối tác' : 'Tên nhà cung cấp'}</th>
                  {!isPartnerView && <th className="w-28 px-3 py-2.5 text-center">Mã số thuế</th>}
                  <th className="w-36 px-3 py-2.5 text-center">Điện thoại</th>
                  <th className="w-40 px-3 py-2.5 text-left">Người liên hệ</th>
                  {isPartnerView && <th className="w-24 px-3 py-2.5 text-center">Dịch vụ</th>}
                  {canReadDebt && !isPartnerView && <th className="w-32 px-3 py-2.5 text-center">Tổng mua</th>}
                  {canReadDebt && <th className="w-32 px-3 py-2.5 text-center">Còn nợ</th>}
                  <th className="w-28 px-3 py-2.5 text-center">Trạng thái</th>
                  {(canManage || canReadDebt) && <th className="w-24 px-3 py-2.5 text-center">Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((supplier) => {
                  const debt = debtBySupplierId.get(supplier.id);
                  return (
                  <tr key={supplier.id} className={`border-b border-slate-200 last:border-0 ${supplier.isActive ? '' : 'opacity-50'}`}>
                    <td className="px-3 py-2 text-center">
                      <SelectionCheckbox checked={rowSelection.isSelected(supplier.id)} onChange={() => rowSelection.toggle(supplier.id)} ariaLabel={`Chọn ${supplier.name}`} />
                    </td>
                    <td className="px-3 py-2 text-center font-semibold text-slate-800">{supplier.code}</td>
                    <td className="px-3 py-2 text-left font-medium text-slate-900">
                      {supplier.name}
                      {!isPartnerView && supplier.isLabPartner && <span className="ml-2 rounded bg-brand-teal-tint px-1.5 py-0.5 align-middle text-[11px] font-semibold text-brand-teal">Đối tác XN</span>}
                    </td>
                    {!isPartnerView && <td className="whitespace-nowrap px-3 py-2 text-center text-slate-600">{supplier.taxCode ?? '—'}</td>}
                    <td className="whitespace-nowrap px-3 py-2 text-center text-slate-600">{supplier.phone ?? '—'}</td>
                    <td className="px-3 py-2 text-left text-slate-600">{supplier.contactName ?? '—'}</td>
                    {isPartnerView && <td className="px-3 py-2 text-center text-slate-900">{partnerSummaryQuery.isSuccess ? (serviceCountBySupplierId.get(supplier.id) ?? 0) : '—'}</td>}
                    {canReadDebt && !isPartnerView && <td className="whitespace-nowrap px-3 py-2 text-center font-medium text-slate-900">{debt && debt.totalPurchase > 0 ? formatVnd(debt.totalPurchase) : '—'}</td>}
                    {canReadDebt && (
                      <td className="whitespace-nowrap px-3 py-2 text-center">
                        {!debt || debt.balance === 0 ? (
                          <span className="font-semibold text-emerald-600">{debt ? 'Đã tất toán' : '—'}</span>
                        ) : debt.balance < 0 ? (
                          <span className="font-semibold text-blue-700">
                            {formatVnd(Math.abs(debt.balance))} <span className="block text-[11px] font-semibold">NCC nợ lại</span>
                          </span>
                        ) : (
                          <span className="font-semibold text-slate-900">{formatVnd(debt.balance)}</span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-2 text-center">
                      <StatusBadge tone={supplier.isActive ? 'success' : 'neutral'}>{supplier.isActive ? 'Đang dùng' : 'Ngưng'}</StatusBadge>
                    </td>
                    {(canManage || canReadDebt) && (
                      <td className="px-3 py-2 text-center">
                        <div className="flex flex-nowrap items-center justify-center gap-1.5">
                          {canReadDebt && <RowActionButton icon={Eye} label="Xem" tone="neutral" onClick={() => navigate(`/suppliers/${supplier.id}`)} />}
                          {canManage && <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => setModal({ mode: 'edit', item: supplier })} />}
                          {canManage &&
                            (supplier.isActive ? (
                              <RowActionButton icon={Prohibit} label="Ngưng sử dụng" tone="danger" onClick={() => setDeactivateTarget(supplier)} />
                            ) : (
                              <RowActionButton icon={ArrowCounterClockwise} label="Kích hoạt lại" tone="primary" onClick={() => handleReactivate(supplier)} />
                            ))}
                        </div>
                      </td>
                    )}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <SelectionToolbar count={rowSelection.selectedCount} onClear={rowSelection.clear} />

      {modal && (
        <SupplierFormModal
          key={modal.item ? `${modal.item.id}:${modal.item.version}` : 'new'}
          stale={guard.stale}
          onReload={guard.reload}
          mode={modal.mode}
          item={modal.item}
          isPartnerView={isPartnerView}
          submitting={createMutation.isPending || updateMutation.isPending}
          onCancel={() => setModal(null)}
          onSubmit={async (dto) => {
            if (modal.mode === 'create') {
              await createMutation.mutateAsync(isPartnerView ? { ...dto, isLabPartner: true } : dto);
            } else if (modal.item) {
              await updateMutation.mutateAsync({ id: modal.item.id, body: { ...dto, isActive: modal.item.isActive, version: modal.item.version } });
            }
          }}
        />
      )}

      {deactivateTarget && (
        <ConfirmDialog
          icon={Prohibit}
          tone="danger"
          title={isPartnerView ? 'Ngưng sử dụng đối tác' : 'Ngưng sử dụng nhà cung cấp'}
          rows={[{ label: isPartnerView ? 'Đối tác' : 'Nhà cung cấp', value: deactivateTarget.name }]}
          note="Có thể kích hoạt lại sau"
          onClose={() => setDeactivateTarget(null)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setDeactivateTarget(null)}>
                Huỷ
              </Button>
              <Button type="button" variant="danger" loading={updateMutation.isPending} onClick={() => handleDeactivate(deactivateTarget)}>
                Ngưng sử dụng
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}

function SupplierFormModal({
  mode,
  item,
  isPartnerView,
  submitting,
  stale,
  onReload,
  onCancel,
  onSubmit,
}: {
  mode: 'create' | 'edit';
  item?: SupplierSummary;
  /** Thêm/Sửa từ danh mục "Đối tác xét nghiệm" (#291) — đổi chữ tiêu đề và nhãn. */
  isPartnerView: boolean;
  submitting: boolean;
  /** Người khác vừa lưu bản mới của nhà cung cấp này (phát hiện lúc form đang mở) — khoá nút Lưu tới khi tải lại. */
  stale: boolean;
  onReload: () => void | Promise<void>;
  onCancel: () => void;
  onSubmit: (dto: { name: string; taxCode?: string; phone?: string; address?: string; contactName?: string }) => Promise<void>;
}) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(item?.name ?? '');
  const [taxCode, setTaxCode] = useState(item?.taxCode ?? '');
  const [phone, setPhone] = useState(item?.phone ?? '');
  const [address, setAddress] = useState(item?.address ?? '');
  const [contactName, setContactName] = useState(item?.contactName ?? '');
  const { flashVisible, triggerFlash } = useSaveFlash();
  const { saveError, run } = useSaveAttempt();
  const isInvalid = name.trim() === '' || stale;

  function buildDto() {
    return {
      name: name.trim(),
      taxCode: taxCode.trim() || undefined,
      phone: phone.trim() || undefined,
      address: address.trim() || undefined,
      contactName: contactName.trim() || undefined,
    };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isInvalid) return;
    if (await run(() => onSubmit(buildDto()))) onCancel();
  }

  async function handleSaveAndContinue() {
    if (isInvalid) return;
    if (!(await run(() => onSubmit(buildDto())))) return;
    setName('');
    setTaxCode('');
    setPhone('');
    setAddress('');
    setContactName('');
    nameInputRef.current?.focus();
    triggerFlash();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <form className="w-full max-w-lg rounded-lg bg-white p-5 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={isPartnerView ? Flask : Truck} title={mode === 'create' ? (isPartnerView ? 'Thêm đối tác xét nghiệm' : 'Thêm nhà cung cấp') : isPartnerView ? 'Sửa đối tác xét nghiệm' : 'Sửa nhà cung cấp'} onClose={onCancel} />

        <SaveFlashBanner visible={flashVisible} />

        <div className="mb-4 mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="supplier-name" className="text-sm font-semibold text-slate-800">
              {isPartnerView ? 'Tên đối tác' : 'Tên nhà cung cấp'}
            </label>
            <input id="supplier-name" ref={nameInputRef} value={name} onChange={(e) => setName(e.target.value)} className={inputClassName} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="supplier-tax" className="text-sm font-semibold text-slate-800">
              Mã số thuế
            </label>
            <input id="supplier-tax" value={taxCode} onChange={(e) => setTaxCode(e.target.value)} className={inputClassName} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="supplier-phone" className="text-sm font-semibold text-slate-800">
              Điện thoại
            </label>
            <input id="supplier-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClassName} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="supplier-contact" className="text-sm font-semibold text-slate-800">
              Người liên hệ
            </label>
            <input id="supplier-contact" value={contactName} onChange={(e) => setContactName(e.target.value)} className={inputClassName} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="supplier-address" className="text-sm font-semibold text-slate-800">
              Địa chỉ
            </label>
            <input id="supplier-address" value={address} onChange={(e) => setAddress(e.target.value)} className={inputClassName} />
          </div>
        </div>

        <RecordFormNotice stale={stale} saveError={saveError} onReload={mode === 'edit' ? onReload : undefined} />

        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Huỷ
          </Button>
          {mode === 'create' && (
            <Button type="button" variant="secondary" loading={submitting} disabled={isInvalid} onClick={handleSaveAndContinue}>
              Lưu và nhập tiếp
            </Button>
          )}
          <Button type="submit" loading={submitting} disabled={isInvalid}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}
