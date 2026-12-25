import { useMemo, useState } from 'react';
import { MagnifyingGlass, Plus, Prohibit, Syringe } from '@phosphor-icons/react';
import type { UpdateVaccineRequest, VaccineItem, VaccineProductItem } from '@nexamed/shared';
import { EMPTY_LIST } from '../../shared/empty-list';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { ToggleSwitch } from '../../shared/ui/ToggleSwitch';
import { describeSaveError } from '../../shared/api/save-error';
import { useHasPermission } from '../auth/usePermission';
import { useProductNameLookup } from './useProductNameLookup';
import { VaccineFormModal } from './VaccineFormModal';
import { useVaccinationInteropEnabled } from '../vaccination-interop/vaccination-interop.queries';
import { VaccineInteropFields, vaccineInteropToRequest } from './VaccineInteropFields';
import { VaccineProductDialog } from './VaccineProductDialog';
import { VaccineScheduleEditor } from './VaccineScheduleEditor';
import { VACCINE_ADVICE_MAX, VACCINE_DISEASE_MAX, VACCINE_NAME_MAX, formatDoseCount, vaccineInputClassName } from './vaccine-form';
import {
  useCreateVaccineMutation,
  useLinkVaccineProductMutation,
  useReplaceVaccineDosesMutation,
  useUnlinkVaccineProductMutation,
  useUpdateVaccineMutation,
  useVaccinesQuery,
} from './vaccine.queries';

/**
 * "Vắc-xin & lịch tiêm" (`/admin/catalog-clinical`, gói "Tiêm chủng" — docs/DECISIONS.md #341, mockup N4 màn "Danh mục vắc-xin"). Cột trái: danh sách vắc-xin phòng bệnh; bên phải ba khối:
 * Vắc-xin (tên, phòng bệnh, đang dùng) · Sản phẩm (mặt hàng kho loại Vắc-xin đã nối — hãng, nước sản xuất, tình trạng) · Lịch tiêm (bảng mũi). Dữ liệu CHUNG cả công ty.
 * Chỗ khác mockup: bỏ cột "Dịch vụ tính tiền" (tiền mũi tiêm thu theo chỉ định tiêm, không theo dịch vụ — #341); "Tên thương mại" là tên mặt hàng kho; "Dùng" là tình trạng của mặt hàng kho (đổi ở Danh mục Thuốc & Vật tư).
 */
export function VaccinePane() {
  const canManage = useHasPermission('vaccine_catalog', 'manage');
  const query = useVaccinesQuery();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const createMutation = useCreateVaccineMutation();

  const vaccines = query.data?.items ?? EMPTY_LIST;
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q === '' ? vaccines : vaccines.filter((v) => v.name.toLowerCase().includes(q) || (v.disease ?? '').toLowerCase().includes(q));
  }, [vaccines, search]);
  const selected = vaccines.find((v) => v.id === selectedId) ?? vaccines[0] ?? null;
  // Mỗi mặt hàng kho chỉ thuộc MỘT vắc-xin: danh sách chọn ở "Thêm sản phẩm" bỏ mặt hàng đã nối ở bất kỳ vắc-xin nào.
  const takenDrugIds = useMemo(() => new Set(vaccines.flatMap((v) => v.products.map((p) => p.drugId))), [vaccines]);
  const hasOfficialData = vaccines.some((v) => v.source === 'BYT');

  if (query.isError) return <ErrorBanner message={describeSaveError(query.error)} onRetry={() => void query.refetch()} />;

  return (
    <div className="flex h-full min-h-0 gap-4">
      <div className="flex min-h-0 w-72 flex-shrink-0 flex-col rounded-lg border border-slate-200 bg-white">
        <div className="relative border-b border-slate-100 px-2.5 py-2">
          <MagnifyingGlass size={14} weight="regular" className="pointer-events-none absolute left-4.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input type="text" aria-label="Tìm vắc-xin" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm vắc-xin…" className="w-full rounded-md border border-slate-200 py-1.5 pl-7 pr-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20" />
        </div>
        <ul className="scroll-hover min-h-0 flex-1 overflow-y-auto py-1" aria-label="Danh sách vắc-xin">
          {query.isPending && Array.from({ length: 6 }).map((_, i) => <li key={i} className="px-3 py-2"><Skeleton className="h-6 w-full" /></li>)}
          {!query.isPending && visible.length === 0 && <li className="px-3 py-3 text-sm text-slate-400">{vaccines.length === 0 ? 'Chưa có vắc-xin nào.' : 'Không tìm thấy vắc-xin.'}</li>}
          {visible.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => setSelectedId(v.id)}
                aria-current={selected?.id === v.id ? 'true' : undefined}
                className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm ${selected?.id === v.id ? 'bg-blue-50 font-semibold text-blue-700' : 'font-medium text-slate-700 hover:bg-slate-50'} ${v.isActive ? '' : 'opacity-60'}`}
              >
                <span className="min-w-0 truncate" title={v.name}>{v.name}</span>
                <span className="flex flex-none items-center gap-1">
                  {!v.isActive && <StatusBadge tone="neutral">Tạm tắt</StatusBadge>}
                  <StatusBadge tone={v.source === 'BYT' ? 'info' : 'neutral'}>{v.source === 'BYT' ? 'BYT' : 'Phòng khám'}</StatusBadge>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {canManage && (
          <div className="border-t border-slate-100 p-2.5">
            <Button type="button" onClick={() => setShowCreate(true)}>
              <Plus size={16} weight="bold" aria-hidden="true" />
              Thêm vắc-xin
            </Button>
          </div>
        )}
      </div>

      <div className="scroll-hover min-h-0 min-w-0 flex-1 space-y-8 overflow-y-auto pr-1 pt-3">
        {hasOfficialData && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
            Vắc-xin và lịch mũi nạp sẵn theo chương trình Tiêm chủng mở rộng của Bộ Y tế — <span className="font-semibold">bác sĩ đối chiếu với nguồn chính thức trước khi dùng</span>. Sản phẩm (hãng, nước sản xuất) do phòng khám tự khai.
          </p>
        )}
        {!query.isPending && selected === null && (
          <EmptyState
            icon={Syringe}
            title="Chưa có vắc-xin nào"
            description="Thêm vắc-xin phòng bệnh, rồi khai lịch mũi và gắn các sản phẩm của hãng."
            action={canManage ? <Button type="button" onClick={() => setShowCreate(true)}>Thêm vắc-xin</Button> : undefined}
          />
        )}
        {selected && <VaccineDetail vaccine={selected} canManage={canManage} takenDrugIds={takenDrugIds} onReload={() => void query.refetch()} />}
      </div>

      {showCreate && (
        <VaccineFormModal
          submitting={createMutation.isPending}
          onCancel={() => setShowCreate(false)}
          onSubmit={async (dto) => {
            const created = await createMutation.mutateAsync(dto);
            setSelectedId(created.id);
          }}
        />
      )}
    </div>
  );
}

function VaccineDetail({ vaccine, canManage, takenDrugIds, onReload }: { vaccine: VaccineItem; canManage: boolean; takenDrugIds: ReadonlySet<string>; onReload: () => void }) {
  const updateMutation = useUpdateVaccineMutation();
  const replaceMutation = useReplaceVaccineDosesMutation();
  // Khoá theo NỘI DUNG đã lưu: lưu khối "Vắc-xin" (version tăng) không làm bảng lịch đang nhập dở bị nạp lại, và ngược lại.
  const headerKey = `${vaccine.id}|${vaccine.name}|${vaccine.disease ?? ''}|${vaccine.postVaccinationAdvice ?? ''}|${vaccine.isActive}|${vaccine.interopName ?? ''}|${vaccine.interopAntigen ?? ''}`;
  const scheduleKey = `${vaccine.id}|${vaccine.doses.map((d) => d.id).join(',')}`;

  return (
    <>
      <VaccineIdentitySection key={headerKey} vaccine={vaccine} canManage={canManage} saving={updateMutation.isPending} onSave={(body) => updateMutation.mutateAsync({ id: vaccine.id, body })} onReload={onReload} />
      <VaccineProductsSection vaccine={vaccine} canManage={canManage} takenDrugIds={takenDrugIds} />
      <VaccineScheduleEditor key={scheduleKey} vaccine={vaccine} canManage={canManage} saving={replaceMutation.isPending} onSave={(body) => replaceMutation.mutateAsync({ id: vaccine.id, body })} onReload={onReload} />
    </>
  );
}

function VaccineIdentitySection({
  vaccine,
  canManage,
  saving,
  onSave,
  onReload,
}: {
  vaccine: VaccineItem;
  canManage: boolean;
  saving: boolean;
  onSave: (body: UpdateVaccineRequest) => Promise<unknown>;
  onReload: () => void;
}) {
  const [name, setName] = useState(vaccine.name);
  const [disease, setDisease] = useState(vaccine.disease ?? '');
  const [advice, setAdvice] = useState(vaccine.postVaccinationAdvice ?? '');
  const [isActive, setIsActive] = useState(vaccine.isActive);
  const interopEnabled = useVaccinationInteropEnabled();
  const [interop, setInterop] = useState({ name: vaccine.interopName ?? '', antigen: vaccine.interopAntigen ?? '' });
  const interopDirty = interopEnabled && (interop.name.trim() !== (vaccine.interopName ?? '') || interop.antigen.trim() !== (vaccine.interopAntigen ?? ''));
  const { saveError, run } = useSaveAttempt();
  const dirty = interopDirty || name.trim() !== vaccine.name || disease.trim() !== (vaccine.disease ?? '') || advice.trim() !== (vaccine.postVaccinationAdvice ?? '') || isActive !== vaccine.isActive;
  const invalid = name.trim() === '';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!dirty || invalid) return;
    await run(() => onSave({ version: vaccine.version, name: name.trim(), disease: disease.trim() === '' ? null : disease.trim(), postVaccinationAdvice: advice.trim() === '' ? null : advice.trim(), isActive, ...vaccineInteropToRequest(interopEnabled ? interop : null) }));
  }

  return (
    <BoxedSection badge="Vắc-xin (phòng bệnh)">
      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <label htmlFor="vaccine-detail-name" className="mb-1.5 block text-sm font-semibold text-slate-800">
              Tên vắc-xin <span className="text-rose-500">*</span>
            </label>
            <input id="vaccine-detail-name" required maxLength={VACCINE_NAME_MAX} disabled={!canManage} value={name} onChange={(e) => setName(e.target.value)} className={vaccineInputClassName} />
          </div>
          <div>
            <label htmlFor="vaccine-detail-disease" className="mb-1.5 block text-sm font-semibold text-slate-800">
              Phòng bệnh
            </label>
            <input id="vaccine-detail-disease" maxLength={VACCINE_DISEASE_MAX} disabled={!canManage} value={disease} onChange={(e) => setDisease(e.target.value)} className={vaccineInputClassName} />
          </div>
          <div>
            <span className="mb-1.5 block text-sm font-semibold text-slate-800">Số mũi</span>
            <p className="px-1 py-2 text-[15px] text-slate-900">{formatDoseCount(vaccine.primaryDoseCount, vaccine.boosterDoseCount)}</p>
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <label htmlFor="vaccine-detail-advice" className="mb-1.5 block text-sm font-semibold text-slate-800">
              Dặn dò sau tiêm
            </label>
            <textarea id="vaccine-detail-advice" rows={2} maxLength={VACCINE_ADVICE_MAX} disabled={!canManage} value={advice} onChange={(e) => setAdvice(e.target.value)} placeholder="In thêm dưới dặn dò chung trên phiếu xác nhận sau tiêm" className={vaccineInputClassName} />
          </div>
        </div>
        {interopEnabled && (
          <div className="mt-4">
            <VaccineInteropFields idPrefix="vaccine-detail" value={interop} onChange={setInterop} disabled={!canManage} wide />
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <ToggleSwitch checked={isActive} onChange={setIsActive} label="Đang dùng" disabled={!canManage} />
            Đang dùng
            <span className="font-normal text-slate-500">{isActive ? '' : '(tạm tắt: không chọn được khi chỉ định tiêm)'}</span>
          </label>
          {canManage && (
            <Button type="submit" loading={saving} disabled={!dirty || invalid}>
              Lưu
            </Button>
          )}
        </div>
        <RecordFormNotice saveError={saveError} onReload={onReload} />
      </form>
    </BoxedSection>
  );
}

function VaccineProductsSection({ vaccine, canManage, takenDrugIds }: { vaccine: VaccineItem; canManage: boolean; takenDrugIds: ReadonlySet<string> }) {
  const linkMutation = useLinkVaccineProductMutation();
  const unlinkMutation = useUnlinkVaccineProductMutation();
  const [showAdd, setShowAdd] = useState(false);
  const [unlinking, setUnlinking] = useState<VaccineProductItem | null>(null);
  const [unlinkError, setUnlinkError] = useState<string | null>(null);
  const { manufacturerName, countryName } = useProductNameLookup();

  const columns: DataTableColumn<VaccineProductItem>[] = [
    {
      key: 'name',
      header: 'Sản phẩm',
      widthClassName: 'w-[38%]',
      cell: (p) => <TwoLineCell truncate={false} main={p.name} sub={p.code} />,
    },
    { key: 'manufacturer', header: 'Hãng', cell: (p) => (p.manufacturerCode ? manufacturerName(p.manufacturerCode) : '—') },
    { key: 'country', header: 'Nước sản xuất', cell: (p) => (p.countryOfOrigin ? countryName(p.countryOfOrigin) : '—') },
    { key: 'active', header: 'Dùng', align: 'center', cell: (p) => <StatusBadge tone={p.isActive ? 'success' : 'neutral'}>{p.isActive ? 'Bật' : 'Tắt'}</StatusBadge> },
    ...(canManage
      ? [{ key: 'actions', header: 'Thao tác', align: 'right' as const, cell: (p: VaccineProductItem) => <RowActionButton icon={Prohibit} label="Gỡ khỏi vắc-xin" tone="danger" onClick={() => { setUnlinkError(null); setUnlinking(p); }} /> }]
      : []),
  ];

  async function confirmUnlink() {
    if (!unlinking) return;
    try {
      await unlinkMutation.mutateAsync({ id: vaccine.id, drugId: unlinking.drugId });
      setUnlinking(null);
    } catch (err) {
      setUnlinkError(describeSaveError(err));
    }
  }

  return (
    <BoxedSection badge="Sản phẩm (hãng · nước sản xuất)">
      <DataTable
        columns={columns}
        rows={vaccine.products}
        getRowKey={(p) => p.drugId}
        ariaLabel="Sản phẩm của vắc-xin"
        rowClassName={(p) => (p.isActive ? undefined : 'opacity-60')}
        empty={<p className="px-4 py-6 text-center text-sm text-slate-500">Chưa có sản phẩm nào.{canManage && ' Bấm "Thêm sản phẩm" để gắn mặt hàng vắc-xin trong kho.'}</p>}
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <span className="max-w-3xl text-[13px] text-slate-500">Một vắc-xin có thể có nhiều sản phẩm, giá khác nhau (giá nằm ở mặt hàng trong kho). Mỗi mặt hàng chỉ thuộc một vắc-xin.</span>
        {canManage && (
          <Button type="button" variant="secondary" onClick={() => setShowAdd(true)}>
            <Plus size={16} weight="bold" aria-hidden="true" />
            Thêm sản phẩm
          </Button>
        )}
      </div>

      {showAdd && (
        <VaccineProductDialog
          vaccineName={vaccine.name}
          takenDrugIds={takenDrugIds}
          submitting={linkMutation.isPending}
          onCancel={() => setShowAdd(false)}
          onSubmit={async (drugId) => {
            await linkMutation.mutateAsync({ id: vaccine.id, body: { drugId } });
          }}
        />
      )}
      {unlinking && (
        <ConfirmDialog
          icon={Prohibit}
          tone="danger"
          title="Gỡ sản phẩm khỏi vắc-xin"
          rows={[
            { label: 'Vắc-xin', value: vaccine.name },
            { label: 'Sản phẩm', value: unlinking.name, sub: unlinking.code },
          ]}
          note="Mặt hàng và tồn kho trong kho không đổi; gắn lại được bất cứ lúc nào."
          error={unlinkError}
          onClose={() => setUnlinking(null)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setUnlinking(null)}>
                Huỷ
              </Button>
              <Button type="button" variant="danger" loading={unlinkMutation.isPending} onClick={() => void confirmUnlink()}>
                Gỡ
              </Button>
            </>
          }
        />
      )}
    </BoxedSection>
  );
}
