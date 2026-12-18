import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { EMPTY_LIST } from '../../shared/empty-list';
import { useSearchParams } from 'react-router-dom';
import { ArrowCounterClockwise, CaretDown, ClockCounterClockwise, DownloadSimple, Eye, EyeSlash, FirstAidKit, MagnifyingGlass, PencilSimple, Pill, Plus, Prohibit, Syringe, Trash, UploadSimple, WarningCircle, X } from '@phosphor-icons/react';
import type { DoseMode, DrugControlType, DrugDosePresetInput, DrugDoseRuleInput, DrugIngredientInput, DrugItemType, DrugSummary, DrugSupplyUsageNature, DrugUnitInput, StockLedgerEntry } from '@nexamed/shared';
import { ACTION_CONFLICT_MESSAGE, describeSaveError, isConflictError } from '../../shared/api/save-error';
import { useHasAnyPermission, useHasPermission } from '../auth/usePermission';
import { useDrugBatchBalancesQuery, useDrugLedgerQuery } from '../inventory/inventory.queries';
import { useModulePackEnabled } from '../module-pack/module-pack.queries';
import { DRUG_MANAGE_PERMISSIONS } from '../auth/admin-permissions';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { CheckTile } from '../../shared/ui/CheckTile';
import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox';
import { MoneyInput } from '../../shared/ui/MoneyInput';
import { TwoOptionToggle } from '../../shared/ui/TwoOptionToggle';
import { Textarea } from '../../shared/ui/Textarea';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { EmptyState } from '../../shared/ui/EmptyState';
import { TabBar } from '../../shared/ui/TabBar';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { SelectionToolbar } from '../../shared/ui/SelectionToolbar';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useRowSelection } from '../../shared/hooks/useRowSelection';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useEditedRecordGuard } from '../../shared/hooks/useStaleRecordWatch';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { useCreateReferenceCatalogItemMutation, useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { useCatalogCombobox, type CatalogCombobox } from '../reference-catalog/useCatalogCombobox';
import { appendSentence } from '../../shared/format/append-sentence';
import { DrugDoseConfigSection } from './DrugDoseConfigSection';
import { DoseRulesTable, DrugDoseControlSection } from './DrugDoseControlSection';
import { buildDoseRules, parsePositive, ruleRowsFromItems, validateDoseRules, type DoseRuleRow } from './dose-rule-form';
import { buildDosePresets, presetRowsFromItem, summarizePreset, validateDoseConfig, type DosePresetRow } from './drug-dose-config';
import { validateUnitChain } from './drug-unit-chain';
import { DrugImportDialog } from './DrugImportDialog';
import { exportDrugs } from './drug.api';
import { formatDobDisplay } from '../../shared/format/date';
import { useCreateDrugMutation, useDrugQuery, useDrugsPageQuery, useUpdateDrugMutation } from './drug.queries';
import { useInfiniteScrollSentinel } from '../../shared/hooks/useInfiniteScrollSentinel';
import { InfiniteListFooter, InfiniteScrollTail } from '../../shared/ui/InfiniteListFooter';
import { getDrug } from './drug.api';
import { DrugItemTypeBadge, ITEM_TYPE_LABEL } from './drug-item-type';
import { useUnitNameByCode } from './useUnitNameByCode';

const inputClassName =
  'w-full rounded-lg border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

/** Phân loại kiểm soát đặc biệt (Thông tư 20/2017/TT-BYT, docs/DECISIONS.md #151) — enum CỐ ĐỊNH,
 * KHÔNG dùng `reference_catalog` (tenant không tự thêm/sửa được). CHỈ có ý nghĩa với `itemType==='MEDICINE'`. */
const CONTROL_TYPE_OPTIONS: ComboboxOption[] = [
  { value: 'NORMAL', label: 'Thường' },
  { value: 'TOXIC', label: 'Độc' },
  { value: 'NARCOTIC', label: 'Gây nghiện' },
  { value: 'PSYCHOTROPIC', label: 'Hướng thần' },
  { value: 'PRECURSOR', label: 'Tiền chất' },
];
const CONTROL_TYPE_LABEL: Record<DrugControlType, string> = {
  NORMAL: 'Thường',
  TOXIC: 'Độc',
  NARCOTIC: 'Gây nghiện',
  PSYCHOTROPIC: 'Hướng thần',
  PRECURSOR: 'Tiền chất',
};
/** Badge tint theo mức độ nghiêm trọng (chốt qua AskUserQuestion): Gây nghiện/Hướng thần bị kiểm
 * soát chặt hơn Độc/Tiền chất theo Thông tư 20/2017/TT-BYT → rose. `NORMAL` → không hiện badge. */
const CONTROL_TYPE_BADGE_CLASS: Record<DrugControlType, string | null> = {
  NORMAL: null,
  TOXIC: 'bg-amber-100 text-amber-700',
  PRECURSOR: 'bg-amber-100 text-amber-700',
  NARCOTIC: 'bg-rose-100 text-rose-700',
  PSYCHOTROPIC: 'bg-rose-100 text-rose-700',
};

/** `shrink-0 whitespace-nowrap`: nhãn nằm cạnh tên thuốc trong ô flex — thiếu hai lớp này nhãn bị co và chữ bẻ thành hai dòng, méo thành hình bầu dục cao. */
function ControlTypeBadge({ controlType, className = 'ml-2' }: { controlType: DrugControlType; className?: string }) {
  const cls = CONTROL_TYPE_BADGE_CLASS[controlType];
  if (!cls) return null;
  return <span className={`${className} inline-block shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{CONTROL_TYPE_LABEL[controlType]}</span>;
}


/** Định dạng chuỗi quy đổi TUẦN TỰ — mỗi bậc so với ĐÚNG bậc liền kề nhỏ hơn (vd "1 Hộp = 5 Vỉ ·
 * 1 Vỉ = 20 Viên"), KHÔNG quy đổi thẳng về đơn vị nhỏ nhất như bản trước (chủ dự án phản hồi trực
 * tiếp — "1 Hộp = 100 Viên" gộp 2 bậc khó đọc hơn tách riêng). Bản local thuần, không import
 * `computeUnitConversion` (@nexamed/core) vì `apps/web` chưa từng phụ thuộc `packages/core`; chỉ 1
 * chỗ dùng nên không đáng mở phụ thuộc mới, xem CLAUDE.md "trùng lặp lần 2 mới trích xuất". */
function formatUnitChainSequential(
  baseUnitCode: string,
  links: { unitCode: string; factorToUnitBelow: number }[],
  label: (code: string) => string,
): string {
  return links
    .map((link, i) => `1 ${label(link.unitCode)} = ${link.factorToUnitBelow.toLocaleString('vi-VN')} ${label(i === 0 ? baseUnitCode : links[i - 1]!.unitCode)}`)
    .reverse()
    .join(' · ');
}

/**
 * Gợi ý "Quy cách đóng gói" ghép TỰ ĐỘNG từ Bảng quy đổi đơn vị (đảo ngược hoãn #151, chốt
 * 17/09/2026, qua AskUserQuestion): `[Đơn vị lớn nhất] [hệ số] [đơn vị kế] x [hệ số] [đơn vị kế]...`
 * — ví dụ "Hộp 10 vỉ x 10 viên". `links` cùng thứ tự với `formatUnitChainSequential` (index 0 = bậc
 * ngay trên đơn vị cơ sở), nên đảo ngược để đi từ LỚN NHẤT xuống. Trả `null` khi chưa đủ dữ liệu để
 * ghép (chưa chọn đơn vị cơ sở, hoặc chỉ có đúng 1 đơn vị — không có gì để quy đổi).
 */
function suggestPackagingSpec(baseUnitCode: string, links: { unitCode: string; factorToUnitBelow: number }[], label: (code: string) => string): string | null {
  if (!baseUnitCode || links.length === 0) return null;
  const descending = [...links].reverse();
  const chainNames = [...descending.map((l) => l.unitCode), baseUnitCode].map(label);
  const factors = descending.map((l) => l.factorToUnitBelow);

  let result = `${chainNames[0]} ${factors[0]!.toLocaleString('vi-VN')} ${chainNames[1]!.toLowerCase()}`;
  for (let i = 1; i < factors.length; i += 1) {
    result += ` x ${factors[i]!.toLocaleString('vi-VN')} ${chainNames[i + 1]!.toLowerCase()}`;
  }
  return result;
}

interface FormIngredientRow {
  activeIngredientCode: string;
  /** Giá trị THẬT người dùng gõ (ví dụ "500") — quy đổi ×1000 lúc gửi (`DrugIngredientInput.strengthValue`), đúng tiền lệ `vital_sign`. */
  strengthValueDisplay: string;
  strengthUnitCode: string;
}
interface FormUnitRow {
  unitCode: string;
  factorToUnitBelow: string;
  /** Giá bán RIÊNG của bậc này — CHỈ dùng khi bật "Giá theo từng đơn vị cụ thể" (mở rộng GĐ1). */
  sellPriceDisplay: string;
}

interface DrugRowHandlers {
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onEdit: (item: DrugSummary) => void;
  onDeactivate: (item: DrugSummary) => void;
  onReactivate: (item: DrugSummary) => void;
}

/** Một dòng của Danh mục Thuốc & Vật tư — `memo` để kho hàng nghìn mặt hàng không bị dựng lại cả bảng mỗi lần gõ ô tìm hay tải thêm lô (#325). Chỉ nhận giá trị nguyên thuỷ + `d` (đổi khi mặt hàng được tải lại). */
const DrugRow = memo(function DrugRow({
  d,
  isOpen,
  checked,
  canManage,
  groupName,
  unitName,
  handlers,
}: {
  d: DrugSummary;
  isOpen: boolean;
  checked: boolean;
  canManage: boolean;
  groupName: string | undefined;
  unitName: string | undefined;
  handlers: DrugRowHandlers;
}) {
  return (
      <tr
        tabIndex={0}
        onClick={() => handlers.onOpen(d.id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handlers.onOpen(d.id);
          }
        }}
        className={`cursor-pointer border-b border-slate-100 ${isOpen ? 'bg-blue-50/70' : 'hover:bg-slate-50'} ${d.isActive ? '' : 'opacity-50'}`}
      >
        <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
          <SelectionCheckbox checked={checked} onChange={() => handlers.onToggle(d.id)} ariaLabel={`Chọn ${d.name}`} />
        </td>
        <td className="px-1 py-2.5 text-center">
          <Eye size={15} weight="regular" className={isOpen ? 'text-blue-600' : 'text-slate-400'} aria-hidden="true" />
        </td>
        <td className="whitespace-nowrap px-3 py-2.5 text-center font-semibold tabular-nums text-slate-800">{d.code}</td>
        <td className="px-3 py-2.5 text-left">
          <div className="flex flex-wrap items-center gap-y-1 font-medium text-slate-900">
            {d.name}
            {d.itemType === 'MEDICINE' && <ControlTypeBadge controlType={d.controlType} />}
            {d.itemType === 'MEDICINE' && d.isTraditional && (
              <span className="ml-2 inline-block shrink-0 whitespace-nowrap rounded-full bg-brand-teal px-2 py-0.5 text-[11px] font-semibold text-white">Đông y</span>
            )}
          </div>
          {d.activeIngredient && <div className="truncate text-xs font-medium text-slate-500">{d.activeIngredient}</div>}
        </td>
        <td className="px-3 py-2.5 text-center">
          <DrugItemTypeBadge itemType={d.itemType} />
        </td>
        <td className="px-3 py-2.5 text-left font-medium text-slate-700">
          {d.drugGroupCode ? (groupName ?? d.drugGroupCode) : <span className="text-slate-400">{d.itemType === 'SUPPLY' ? 'Chưa phân nhóm' : '—'}</span>}
        </td>
        <td className="px-3 py-2.5 text-center">
          {d.itemType === 'SUPPLY' && d.supplyUsageNature ? (
            <StatusBadge tone={d.supplyUsageNature === 'SINGLE_USE' ? 'success' : 'warning'}>{SUPPLY_USAGE_NATURE_LABEL[d.supplyUsageNature]}</StatusBadge>
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </td>
        <td className="px-3 py-2.5 text-center font-medium text-slate-700">{d.baseUnitCode ? (unitName ?? d.baseUnitCode) : d.unit ?? '—'}</td>
        <td className="px-3 py-2.5 text-center font-medium tabular-nums text-slate-900">
          {d.internalUseOnly ? (
            <span className="inline-block whitespace-nowrap rounded-md bg-slate-300 px-2 py-0.5 text-xs font-semibold text-slate-600">Chỉ dùng nội bộ</span>
          ) : d.defaultSellPrice !== null ? (
            `${d.defaultSellPrice.toLocaleString('vi-VN')} đ`
          ) : (
            '—'
          )}
        </td>
        <td className="px-3 py-2.5 text-center">
          {d.isBatchManaged ? (
            <span className="inline-block whitespace-nowrap rounded-md bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white">Theo lô</span>
          ) : (
            <span className="inline-block rounded-md bg-slate-300 px-2 py-0.5 text-xs font-semibold text-slate-600">Không</span>
          )}
        </td>
        <td className="px-3 py-2.5 text-center">
          <StatusBadge tone={d.isActive ? 'success' : 'neutral'}>{d.isActive ? 'Đang dùng' : 'Đã ẩn'}</StatusBadge>
        </td>
        {canManage && (
          <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
            <div className="flex flex-nowrap items-center justify-center gap-1.5">
              <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => handlers.onEdit(d)} />
              {d.isActive ? (
                <RowActionButton icon={Prohibit} label="Ẩn" tone="danger" onClick={() => handlers.onDeactivate(d)} />
              ) : (
                <RowActionButton icon={ArrowCounterClockwise} label="Kích hoạt lại" tone="primary" onClick={() => handlers.onReactivate(d)} />
              )}
            </div>
          </td>
        )}
      </tr>
  );
});

/**
 * Danh mục Thuốc & Vật tư y tế (Sprint 4, S4-03; mở rộng Giai đoạn 1 của Kho Thuốc & Vật tư y tế —
 * docs/DECISIONS.md #146, mockup Artifact duyệt qua nhiều vòng). Pill "Thuốc & Vật tư" trong trang
 * "Danh mục Thuốc và Vật Tư" (`/admin/catalog-pharmacy`, nay ở nhóm sidebar "Quản lý kho") — pill
 * còn lại trong cùng trang: `WarehousePane` ("Kho"). `SupplierPane` đã tách sang trang/nhóm menu
 * riêng "Quản lý nhà cung cấp" (`/suppliers`).
 *
 * Panel chi tiết trượt phải (KHÔNG xổ ngay dưới dòng như bản KiotViet tham khảo — phản hồi trực
 * tiếp: xổ trong bảng đẩy vỡ danh sách). GĐ1 CHƯA có tồn kho (GĐ2-3, chưa xây) nên panel chỉ có
 * ĐÚNG 1 khối "Thông tin chi tiết", không dựng khung Tồn theo lô/Thẻ kho giả.
 */
export function DrugCatalogPane() {
  const canManage = useHasAnyPermission(DRUG_MANAGE_PERMISSIONS);

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [itemTypeFilter, setItemTypeFilter] = useState<DrugItemType | 'ALL'>('ALL');
  // Loại "Vắc-xin" chỉ hiện ở bộ lọc và menu Thêm khi công ty bật gói Tiêm chủng (#341); mặt hàng vắc-xin đã có vẫn hiện ở "Tất cả".
  const vaccinePackEnabled = useModulePackEnabled('vaccination').enabled;
  const itemTypeOptions: readonly DrugItemType[] = vaccinePackEnabled ? ['MEDICINE', 'SUPPLY', 'VACCINE'] : ['MEDICINE', 'SUPPLY'];
  const [includeInactive, setIncludeInactive] = useState(false);
  const [modal, setModal] = useState<{ mode: 'create' | 'edit'; itemType: DrugItemType; item?: DrugSummary } | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  // Nhập/Xuất Excel (#210): Nhập cần `drug.create`, Xuất chỉ cần xem được danh mục.
  const canImport = useHasPermission('drug', 'create');
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<DrugSummary | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // Kho Thuốc GĐ2 (docs/DECISIONS.md #146) — panel chi tiết đổi từ 1 khối cuộn dài sang tab thật.
  const [detailTab, setDetailTab] = useState<'info' | 'batches' | 'ledger' | 'history'>('info');
  const canSeeInventory = useHasPermission('stock_receipt', 'read');
  function openDetail(id: string) {
    setSelectedId(id);
    setDetailTab('info');
  }

  // Cuộn tải theo lô, tìm/lọc ở máy chủ (#325) — kho nghìn mặt hàng không tải cả danh sách một lần.
  const query = useDrugsPageQuery({ q: debouncedSearch.trim() || undefined, itemType: itemTypeFilter === 'ALL' ? undefined : itemTypeFilter, includeInactive });
  const createMutation = useCreateDrugMutation();
  const updateMutation = useUpdateDrugMutation();

  const drugGroupQuery = useReferenceCatalogQuery('DRUG_GROUP');
  const drugRouteQuery = useReferenceCatalogQuery('DRUG_ROUTE');
  const activeIngredientQuery = useReferenceCatalogQuery('ACTIVE_INGREDIENT');
  const unitQuery = useReferenceCatalogQuery('UNIT');
  // Mở rộng #151 — Dạng bào chế/Điều kiện bảo quản/Hãng sản xuất/Nước sản xuất/Vị trí lưu kho, có
  // "thêm nhanh" ngay tại ô chọn (Combobox `allowCreate`).
  const dosageFormCatalog = useCatalogCombobox('DOSAGE_FORM');
  const storageConditionCatalog = useCatalogCombobox('STORAGE_CONDITION');
  const manufacturerCatalog = useCatalogCombobox('MANUFACTURER');
  // Đơn vị liều (#267) lấy cùng danh mục "Đơn vị tính" với đơn vị nhỏ nhất, có "thêm nhanh" (vd ml).
  const doseUnitCatalog = useCatalogCombobox('UNIT');
  const countryOfOriginCatalog = useCatalogCombobox('COUNTRY_OF_ORIGIN');
  const storageLocationCatalog = useCatalogCombobox('STORAGE_LOCATION');
  // "Phân nhóm VTYT" (#297) — danh mục MỞ cho vật tư, thêm nhanh ngay tại ô chọn.
  const supplyGroupCatalog = useCatalogCombobox('SUPPLY_GROUP');
  // "Thời điểm dùng thuốc" (docs/DECISIONS.md #155) — CHỈ dùng làm gợi ý ghép câu cho ô "Cách
  // dùng" (`usageInstruction`), không phải trường lưu riêng nên không tái dùng nguyên
  // `useCatalogCombobox` (cần thêm `description` để ghép câu, `nameByCode` không đủ) — nhưng vẫn
  // giữ "thêm nhanh" (`allowCreate`) đúng chuẩn mọi ô danh mục khác trong form này (#151).
  const usageTimingQuery = useReferenceCatalogQuery('DRUG_USAGE_TIMING');
  const createUsageTimingMutation = useCreateReferenceCatalogItemMutation('DRUG_USAGE_TIMING');
  const usageTimingOptions: ComboboxOption[] = (usageTimingQuery.data?.items ?? []).map((i) => ({ value: i.code, label: i.name }));
  async function onCreateUsageTimingOption(name: string): Promise<ComboboxOption> {
    const created = await createUsageTimingMutation.mutateAsync({ category: 'DRUG_USAGE_TIMING', name, sortOrder: 0 });
    return { value: created.code, label: created.name };
  }
  const usageTimingSentenceByCode = new Map((usageTimingQuery.data?.items ?? []).map((i) => [i.code, i.description ?? i.fullName ?? i.name]));

  const drugGroupOptions: ComboboxOption[] = (drugGroupQuery.data?.items ?? []).map((i) => ({ value: i.code, label: i.name }));
  const drugRouteOptions: ComboboxOption[] = (drugRouteQuery.data?.items ?? []).map((i) => ({ value: i.code, label: i.name }));
  const activeIngredientOptions: ComboboxOption[] = (activeIngredientQuery.data?.items ?? []).map((i) => ({ value: i.code, label: i.name }));
  const unitOptions: ComboboxOption[] = (unitQuery.data?.items ?? []).map((i) => ({ value: i.code, label: i.name }));
  const unitNameByCode = useUnitNameByCode();
  const drugGroupNameByCode = useMemo(() => new Map((drugGroupQuery.data?.items ?? []).map((i) => [i.code, i.name])), [drugGroupQuery.data]);
  const drugRouteNameByCode = useMemo(() => new Map((drugRouteQuery.data?.items ?? []).map((i) => [i.code, i.name])), [drugRouteQuery.data]);
  const activeIngredientNameByCode = useMemo(() => new Map((activeIngredientQuery.data?.items ?? []).map((i) => [i.code, i.name])), [activeIngredientQuery.data]);

  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? EMPTY_LIST, [query.data]);
  const totalCount = query.data?.pages[0]?.totalCount ?? items.length;
  // Đọc cờ lỗi tải-thêm trước khi `query` bị thu hẹp kiểu theo nhánh hiển thị bên dưới.
  const nextPageFailed = query.isFetchNextPageError;
  const sentinelRef = useInfiniteScrollSentinel({
    enabled: (query.hasNextPage ?? false) && !query.isFetchingNextPage && !query.isError,
    onReach: () => void query.fetchNextPage(),
    watchKey: items.length,
  });
  const itemIds = items.map((d) => d.id);
  const rowSelection = useRowSelection(itemIds);
  const guard = useEditedRecordGuard({
    editing: modal?.mode === 'edit' ? modal.item : undefined,
    watchKey: 'drug',
    fetchLatest: getDrug,
    onFresh: (fresh) => setModal((prev) => (fresh && prev ? { ...prev, mode: 'edit', item: fresh } : null)),
    onReloaded: () => void query.refetch(),
  });
  // Danh sách chỉ giữ các lô đã tải: mặt hàng mở từ liên kết ngoài (`?drugId=`) có thể chưa nằm trong đó nên đọc riêng theo id.
  const selectedInList = items.find((d) => d.id === selectedId) ?? null;
  const selectedFallbackQuery = useDrugQuery(selectedId !== null && selectedInList === null ? selectedId : null);
  const selectedItem = selectedInList ?? selectedFallbackQuery.data ?? null;

  // Mở thẳng panel chi tiết + đúng tab khi điều hướng từ nơi khác (ví dụ "Tồn kho" bấm tên thuốc
  // sang thẳng tab "Tồn kho theo lô") — chỉ mở 1 lần khi danh sách vừa tải xong, không lặp lại mỗi
  // lần `items` đổi (tránh tự mở lại panel nếu người dùng đã bấm đóng).
  const [searchParams] = useSearchParams();
  const deepLinkHandledRef = useRef(false);
  useEffect(() => {
    if (deepLinkHandledRef.current || !query.isSuccess) return;
    const deepLinkDrugId = searchParams.get('drugId');
    if (!deepLinkDrugId) return;
    deepLinkHandledRef.current = true;
    setSelectedId(deepLinkDrugId);
    const tab = searchParams.get('tab');
    if (tab === 'batches' || tab === 'ledger' || tab === 'history') setDetailTab(tab);
  }, [query.isSuccess, searchParams]);

  /** Lỗi thao tác nhanh ở danh sách: xung đột phiên bản → báo rõ + tải lại danh sách; lỗi khác dùng câu thống nhất. */
  function handleActionError(err: unknown) {
    if (isConflictError(err)) {
      setActionError(ACTION_CONFLICT_MESSAGE);
      void query.refetch();
      return;
    }
    setActionError(describeSaveError(err));
  }

  /** Nút "Ẩn" nhanh ở danh sách (không cần mở form Sửa) — bắt xác nhận vì mặt hàng sẽ hết chọn
   * được ở phiếu nhập/xuất kho và kê đơn ngay lập tức. */
  function handleDeactivate(item: DrugSummary) {
    setActionError(null);
    updateMutation.mutate(
      { id: item.id, body: { isActive: false, version: item.version } },
      { onSuccess: () => setDeactivateTarget(null), onError: handleActionError },
    );
  }

  /** "Xuất Excel" — tải toàn bộ danh mục (cả mặt hàng đã ẩn), cùng định dạng file mẫu nên nhập lại được. */
  async function handleExport() {
    setActionError(null);
    setExporting(true);
    try {
      await exportDrugs();
    } catch (err) {
      setActionError(describeSaveError(err));
    } finally {
      setExporting(false);
    }
  }

  /** "Kích hoạt lại" — trực tiếp không cần xác nhận (cùng cách `ReferenceCatalogPane`/`UserAccountPane` xử lý). */
  function handleReactivate(item: DrugSummary) {
    setActionError(null);
    updateMutation.mutate({ id: item.id, body: { isActive: true, version: item.version } }, { onError: handleActionError });
  }

  // Dòng bảng là thành phần `memo` (#325): bộ xử lý phải ỔN ĐỊNH (đọc giá trị mới nhất qua ref) thì gõ ô tìm/chọn dòng/tải lô kế mới không dựng lại hàng nghìn dòng.
  const latestRowActions = useRef({ openDetail, toggle: rowSelection.toggle, handleReactivate });
  latestRowActions.current = { openDetail, toggle: rowSelection.toggle, handleReactivate };
  const rowHandlers = useMemo<DrugRowHandlers>(
    () => ({
      onOpen: (id) => latestRowActions.current.openDetail(id),
      onToggle: (id) => latestRowActions.current.toggle(id),
      onEdit: (item) => setModal({ mode: 'edit', itemType: item.itemType, item }),
      onDeactivate: (item) => setDeactivateTarget(item),
      onReactivate: (item) => latestRowActions.current.handleReactivate(item),
    }),
    [],
  );

  return (
    <div className="flex h-full flex-col">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
            {(['ALL', ...itemTypeOptions] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setItemTypeFilter(t)}
                className={`rounded-md px-3 py-1.5 text-sm font-semibold ${itemTypeFilter === t ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {t === 'ALL' ? 'Tất cả' : ITEM_TYPE_LABEL[t]}
              </button>
            ))}
          </div>
          <div className="relative w-72">
            <MagnifyingGlass size={15} weight="regular" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên, mã, hoạt chất hoặc mã vạch..."
              className={`${inputClassName} pl-8`}
            />
          </div>
          {canManage && (
            <label className="flex items-center gap-1.5 text-sm text-slate-600">
              <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} />
              Hiện cả mặt hàng đã ngưng
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" loading={exporting} onClick={() => void handleExport()}>
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            Xuất Excel
          </Button>
          {canImport && (
            <Button type="button" variant="secondary" onClick={() => setImportOpen(true)}>
              <UploadSimple size={16} weight="bold" aria-hidden="true" />
              Nhập Excel
            </Button>
          )}
          {canManage && (
            <div className="relative">
              <Button type="button" onClick={() => setAddMenuOpen((v) => !v)} aria-haspopup="menu" aria-expanded={addMenuOpen}>
                <Plus size={16} weight="bold" aria-hidden="true" />
                Thêm mặt hàng
                <CaretDown size={12} weight="bold" className={`transition-transform ${addMenuOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
              </Button>
              {addMenuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setAddMenuOpen(false)} aria-hidden="true" />
                  <div role="menu" className="absolute right-0 top-full z-20 mt-2 w-48 rounded-md border border-slate-200 bg-white py-1 shadow-md">
                    {itemTypeOptions.map((t) => (
                      <button
                        key={t}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAddMenuOpen(false);
                          setModal({ mode: 'create', itemType: t });
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        {t === 'MEDICINE' ? <Pill size={15} weight="regular" aria-hidden="true" /> : t === 'VACCINE' ? <Syringe size={15} weight="regular" aria-hidden="true" /> : <FirstAidKit size={15} weight="regular" aria-hidden="true" />}
                        Thêm {ITEM_TYPE_LABEL[t].toLowerCase()}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {actionError && <ErrorBanner message={actionError} />}
      {/* Lỗi tải LÔ KẾ không thay bảng bằng khung lỗi (các dòng đã có giữ nguyên, thanh dưới bảng báo lỗi + "Thử lại"). */}
      {query.isError && !nextPageFailed && <ErrorBanner message="Không tải được danh mục." onRetry={() => query.refetch()} />}

      {query.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {query.isSuccess && items.length === 0 && (
        <EmptyState icon={MagnifyingGlass} title="Chưa có mặt hàng nào" description="Thêm thuốc/vật tư mới hoặc thử từ khoá khác." />
      )}

      {query.data !== undefined && items.length > 0 && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="scroll-hover min-h-0 flex-1 overflow-auto">
            <table className="w-full min-w-[1208px] border-collapse text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="border-b-2 border-blue-600 bg-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-800">
                  <th className="w-10 px-3 py-3">
                    <SelectionCheckbox checked={rowSelection.allLoadedSelected} indeterminate={rowSelection.someLoadedSelected} onChange={rowSelection.toggleAll} ariaLabel="Chọn tất cả" />
                  </th>
                  <th className="w-8 px-1 py-3">
                    <span className="sr-only">Xem chi tiết</span>
                  </th>
                  <th className="w-32 whitespace-nowrap px-3 py-3 text-center">Mã hàng</th>
                  <th className="w-52 px-3 py-3 text-left">Tên hàng</th>
                  <th className="w-20 whitespace-nowrap px-3 py-3 text-center">Loại</th>
                  <th className="w-40 px-3 py-3 text-left">Phân nhóm</th>
                  <th className="w-24 whitespace-nowrap px-3 py-3 text-center">Tính chất</th>
                  <th className="w-16 whitespace-nowrap px-3 py-3 text-center">ĐVT</th>
                  <th className="w-28 whitespace-nowrap px-3 py-3 text-center">Giá bán</th>
                  <th className="w-24 whitespace-nowrap px-3 py-3 text-center">Quản lý lô</th>
                  <th className="w-28 whitespace-nowrap px-3 py-3 text-center">Trạng thái</th>
                  {canManage && <th className="w-20 whitespace-nowrap px-3 py-3 text-center">Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((d) => (
                  <DrugRow
                    key={d.id}
                    d={d}
                    isOpen={selectedId === d.id}
                    checked={rowSelection.isSelected(d.id)}
                    canManage={canManage}
                    groupName={d.drugGroupCode ? (d.itemType === 'SUPPLY' ? supplyGroupCatalog.nameByCode : drugGroupNameByCode).get(d.drugGroupCode) : undefined}
                    unitName={d.baseUnitCode ? unitNameByCode.get(d.baseUnitCode) : undefined}
                    handlers={rowHandlers}
                  />
                ))}
              </tbody>
            </table>
            <InfiniteScrollTail sentinelRef={sentinelRef} hasNextPage={query.hasNextPage ?? false} isFetchingNextPage={query.isFetchingNextPage} />
          </div>
          <InfiniteListFooter
            loaded={items.length}
            total={totalCount}
            hasNextPage={query.hasNextPage ?? false}
            isFetchingNextPage={query.isFetchingNextPage}
            isLoadMoreError={nextPageFailed}
            onRetry={() => void query.fetchNextPage()}
          />
        </div>
      )}

      <SelectionToolbar count={rowSelection.selectedCount} onClear={rowSelection.clear} />

      {importOpen && <DrugImportDialog onClose={() => setImportOpen(false)} />}

      {/* Panel chi tiết — trượt phải, khuôn AppointmentDetailPanel.tsx. */}
      <div
        className={`fixed inset-0 z-40 bg-slate-900/35 transition-opacity ${selectedItem ? 'opacity-100' : 'pointer-events-none opacity-0'}`}
        onClick={() => setSelectedId(null)}
        aria-hidden="true"
      />
      <div className={`fixed inset-y-0 right-0 z-50 flex w-[520px] max-w-full flex-col bg-white shadow-2xl transition-transform ${selectedItem ? 'translate-x-0' : 'translate-x-full'}`}>
        {selectedItem && (
          <>
            <div className="flex flex-shrink-0 items-center gap-3 border-b border-slate-200 px-5 py-3.5">
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
                <Pill size={18} weight="regular" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[15px] font-semibold text-slate-900">{selectedItem.name}</h2>
                <p className="truncate text-xs font-medium text-slate-500">
                  {selectedItem.code} · {ITEM_TYPE_LABEL[selectedItem.itemType]}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedId(null)} aria-label="Đóng" className="flex-shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                <X size={18} weight="bold" aria-hidden="true" />
              </button>
            </div>

            {/* Kho Thuốc GĐ2 (docs/DECISIONS.md #146) — tab thật thay cho 1 khối cuộn dài duy nhất
                trước đây. "Tồn kho theo lô"/"Thẻ kho"/"Lịch sử giao dịch" chỉ hiện khi actor có
                stock_receipt.read (điều dưỡng/lễ tân không có quyền này thì panel giữ nguyên như
                cũ, chỉ 1 tab "Thông tin"). */}
            {canSeeInventory && (
              <TabBar
                tabs={[
                  { id: 'info', label: 'Thông tin' },
                  { id: 'batches', label: 'Tồn kho theo lô' },
                  { id: 'ledger', label: 'Thẻ kho' },
                  { id: 'history', label: 'Lịch sử giao dịch' },
                ]}
                active={detailTab}
                onChange={setDetailTab}
                className="flex-shrink-0 border-b border-slate-200 px-5 pt-2"
              />
            )}

            {detailTab === 'info' && (
            <div className="scroll-hover min-h-0 flex-1 overflow-y-auto px-5 py-4">
              <DetailField label="Đơn vị cơ bản" value={selectedItem.baseUnitCode ? (unitNameByCode.get(selectedItem.baseUnitCode) ?? selectedItem.baseUnitCode) : selectedItem.unit} />
              <DetailField label="Quy đổi" value={formatUnitChain(selectedItem, unitNameByCode)} />
              <DetailField label="Quy cách đóng gói" value={selectedItem.packagingSpec} />
              {selectedItem.unitPricingEnabled ? (
                <DetailField label="Giá bán theo đơn vị" value={formatUnitPrices(selectedItem, unitNameByCode)} />
              ) : (
                <DetailField label="Giá bán" value={selectedItem.defaultSellPrice !== null ? `${selectedItem.defaultSellPrice.toLocaleString('vi-VN')} đ` : null} />
              )}
              <DetailField label="Bán hay dùng nội bộ" value={selectedItem.internalUseOnly ? 'Chỉ dùng nội bộ, không bán' : 'Vừa bán vừa dùng'} />
              <DetailField
                label="Định mức tồn"
                value={selectedItem.minStockAlert !== null || selectedItem.maxStockAlert !== null ? `${selectedItem.minStockAlert ?? '—'} - ${selectedItem.maxStockAlert ?? '—'}` : null}
              />
              {selectedItem.itemType === 'MEDICINE' && (
                <DetailField label="Nhóm thuốc" value={selectedItem.drugGroupCode ? (drugGroupNameByCode.get(selectedItem.drugGroupCode) ?? selectedItem.drugGroupCode) : null} />
              )}
              {selectedItem.itemType === 'SUPPLY' && (
                <DetailField label="Phân nhóm VTYT" value={selectedItem.drugGroupCode ? (supplyGroupCatalog.nameByCode.get(selectedItem.drugGroupCode) ?? selectedItem.drugGroupCode) : null} />
              )}
              {selectedItem.itemType === 'SUPPLY' && (
                <DetailField label="Tính chất sử dụng" value={selectedItem.supplyUsageNature ? SUPPLY_USAGE_NATURE_LABEL[selectedItem.supplyUsageNature] : null} />
              )}
              {selectedItem.itemType === 'MEDICINE' && (
                <DetailField label="Đường dùng" value={selectedItem.routeCode ? (drugRouteNameByCode.get(selectedItem.routeCode) ?? selectedItem.routeCode) : null} />
              )}
              {selectedItem.itemType === 'MEDICINE' && (
                <div className="border-b border-slate-100 py-2.5">
                  <dt className="text-sm font-medium text-slate-500">Phân loại kiểm soát</dt>
                  <dd className="mt-1 text-[15px] font-semibold text-slate-900">
                    {CONTROL_TYPE_BADGE_CLASS[selectedItem.controlType] ? <ControlTypeBadge controlType={selectedItem.controlType} className="" /> : CONTROL_TYPE_LABEL[selectedItem.controlType]}
                  </dd>
                </div>
              )}
              {selectedItem.itemType === 'MEDICINE' && <DetailField label="Yêu cầu kê đơn (Rx)" value={selectedItem.isPrescriptionOnly ? 'Có' : 'Không'} />}
              {selectedItem.itemType === 'MEDICINE' && <DetailField label="Cho phép chia nhỏ" value={selectedItem.isSplittable ? 'Có' : 'Không (không kê liều lẻ)'} />}
              {selectedItem.itemType === 'MEDICINE' && <DetailField label="Thuốc y học cổ truyền (Đông y)" value={selectedItem.isTraditional ? 'Có (đơn loại Y)' : 'Không'} />}
              <DetailField
                label="Hãng sản xuất"
                value={selectedItem.manufacturerCode ? (manufacturerCatalog.nameByCode.get(selectedItem.manufacturerCode) ?? selectedItem.manufacturerCode) : selectedItem.manufacturer}
              />
              {selectedItem.itemType !== 'VACCINE' && <DetailField label={selectedItem.itemType === 'MEDICINE' ? 'Mã thuốc QĐ 130' : 'Mã VTYT Bộ Y tế'} value={selectedItem.nationalCode} />}
              <DetailField label={selectedItem.itemType === 'SUPPLY' ? 'Số đăng ký / GPNK' : 'Số đăng ký lưu hành'} value={selectedItem.registrationNumber} />
              {selectedItem.itemType === 'MEDICINE' && (
                <DetailField label="Dạng bào chế" value={selectedItem.dosageForm ? (dosageFormCatalog.nameByCode.get(selectedItem.dosageForm) ?? selectedItem.dosageForm) : null} />
              )}
              <DetailField
                label="Nước sản xuất"
                value={selectedItem.countryOfOrigin ? (countryOfOriginCatalog.nameByCode.get(selectedItem.countryOfOrigin) ?? selectedItem.countryOfOrigin) : null}
              />
              {selectedItem.itemType === 'MEDICINE' && (
                <div className="border-b border-slate-100 py-2.5">
                  <dt className="text-sm font-medium text-slate-500">Hoạt chất &amp; hàm lượng</dt>
                  <dd className="mt-1 text-[15px] font-semibold text-slate-900">
                    {selectedItem.ingredients.length === 0
                      ? 'Chưa có'
                      : selectedItem.ingredients
                          .map(
                            (ing) =>
                              `${activeIngredientNameByCode.get(ing.activeIngredientCode) ?? ing.activeIngredientCode} ${(ing.strengthValue / 1000).toLocaleString('vi-VN')} ${
                                unitNameByCode.get(ing.strengthUnitCode) ?? ing.strengthUnitCode
                              }`,
                          )
                          .join(' · ')}
                  </dd>
                </div>
              )}
              {selectedItem.itemType === 'MEDICINE' && <DetailField label="Liều dùng mặc định" value={selectedItem.defaultDosage} />}
              {selectedItem.itemType === 'MEDICINE' && <DetailField label="Cách dùng" value={selectedItem.usageInstruction} />}
              {/* "Cách kê liều" (#267) — kiểu kê mặc định, đơn vị liều và các liều mẫu đã cấu hình. */}
              {selectedItem.itemType === 'MEDICINE' && (
                <DetailField
                  label="Cách kê liều"
                  value={[
                    selectedItem.doseMode === 'AS_NEEDED' ? 'Khi cần' : 'Theo buổi',
                    selectedItem.doseUnitCode && selectedItem.dosePerBaseUnit !== null
                      ? `liều tính theo ${unitNameByCode.get(selectedItem.doseUnitCode) ?? selectedItem.doseUnitCode}, mỗi ${selectedItem.baseUnitCode ? (unitNameByCode.get(selectedItem.baseUnitCode) ?? selectedItem.baseUnitCode) : 'đơn vị bán'} chứa ${String(selectedItem.dosePerBaseUnit).replace('.', ',')}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                />
              )}
              {selectedItem.itemType === 'MEDICINE' && selectedItem.dosePresets.length > 0 && (
                <DetailField
                  label="Liều mẫu"
                  value={selectedItem.dosePresets
                    .map((p) => `${p.name}: ${summarizePreset(p, selectedItem.doseUnitCode ? (unitNameByCode.get(selectedItem.doseUnitCode) ?? '') : '')}`)
                    .join(' · ')}
                />
              )}
              {/* "Kiểm soát liều" (#334) — hàm lượng, bước liều và bảng quy tắc (chỉ đọc; sửa ở form Sửa thuốc). */}
              {selectedItem.itemType === 'MEDICINE' && (selectedItem.doseRules.length > 0 || selectedItem.doseStrengthMg !== null) && (
                <div className="border-b border-slate-100 py-2.5">
                  <dt className="text-sm font-medium text-slate-500">Kiểm soát liều</dt>
                  <dd className="mt-1 text-[15px] font-semibold text-slate-900">
                    {selectedItem.doseStrengthMg !== null && selectedItem.doseStrengthPer !== null
                      ? `Hàm lượng ${selectedItem.doseStrengthMg.toLocaleString('vi-VN')} mg mỗi ${selectedItem.doseStrengthPer.toLocaleString('vi-VN')} ${
                          selectedItem.doseUnitCode ? (unitNameByCode.get(selectedItem.doseUnitCode) ?? '') : selectedItem.baseUnitCode ? (unitNameByCode.get(selectedItem.baseUnitCode) ?? '') : 'đơn vị liều'
                        } · Bước liều ${selectedItem.doseStep === 0.25 ? '¼' : selectedItem.doseStep === 0.5 ? '½' : selectedItem.doseStep.toLocaleString('vi-VN')}`
                      : 'Chưa khai hàm lượng'}
                  </dd>
                  {selectedItem.doseRules.length > 0 && (
                    <div className="mt-2 font-normal">
                      <DoseRulesTable items={selectedItem.doseRules} />
                    </div>
                  )}
                </div>
              )}
              {selectedItem.itemType === 'MEDICINE' && <DetailField label="Chống chỉ định / Cảnh báo" value={selectedItem.contraindications} />}
              <DetailField
                label="Điều kiện bảo quản"
                value={selectedItem.storageConditions ? (storageConditionCatalog.nameByCode.get(selectedItem.storageConditions) ?? selectedItem.storageConditions) : null}
              />
              <DetailField
                label="Vị trí lưu kho"
                value={selectedItem.storageLocation ? (storageLocationCatalog.nameByCode.get(selectedItem.storageLocation) ?? selectedItem.storageLocation) : null}
              />
              <DetailField label="Mã vạch" value={selectedItem.barcode} />
              <DetailField label="Quản lý theo lô" value={selectedItem.isBatchManaged ? 'Có' : 'Không'} />
            </div>
            )}
            {detailTab === 'batches' && <DrugBatchBalanceTab drugId={selectedItem.id} />}
            {detailTab === 'ledger' && <DrugLedgerTab drugId={selectedItem.id} mode="ledger" />}
            {detailTab === 'history' && <DrugLedgerTab drugId={selectedItem.id} mode="history" />}
          </>
        )}
      </div>

      {modal && (
        <DrugFormModal
          key={modal.item ? `${modal.item.id}:${modal.item.version}` : 'new'}
          stale={guard.stale}
          onReload={guard.reload}
          mode={modal.mode}
          itemType={modal.itemType}
          item={modal.item}
          drugGroupOptions={drugGroupOptions}
          drugRouteOptions={drugRouteOptions}
          activeIngredientOptions={activeIngredientOptions}
          unitOptions={unitOptions}
          doseUnitCatalog={doseUnitCatalog}
          dosageFormCatalog={dosageFormCatalog}
          storageConditionCatalog={storageConditionCatalog}
          manufacturerCatalog={manufacturerCatalog}
          countryOfOriginCatalog={countryOfOriginCatalog}
          storageLocationCatalog={storageLocationCatalog}
          supplyGroupCatalog={supplyGroupCatalog}
          usageTimingOptions={usageTimingOptions}
          usageTimingSentenceByCode={usageTimingSentenceByCode}
          onCreateUsageTimingOption={onCreateUsageTimingOption}
          submitting={createMutation.isPending || updateMutation.isPending}
          onCancel={() => setModal(null)}
          onSubmit={async (dto) => {
            if (modal.mode === 'create') {
              await createMutation.mutateAsync(dto);
            } else if (modal.item) {
              await updateMutation.mutateAsync({ id: modal.item.id, body: { ...dto, isActive: modal.item.isActive, version: modal.item.version } });
            }
          }}
        />
      )}

      {deactivateTarget && (
        <ConfirmDialog
          icon={EyeSlash}
          tone="danger"
          title="Ẩn mặt hàng"
          rows={[{ label: 'Mặt hàng', value: deactivateTarget.name }]}
          note="Tồn kho cũ giữ nguyên"
          onClose={() => setDeactivateTarget(null)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setDeactivateTarget(null)}>
                Huỷ
              </Button>
              <Button type="button" variant="danger" loading={updateMutation.isPending} onClick={() => handleDeactivate(deactivateTarget)}>
                Ẩn
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}

const LEDGER_REASON_LABEL: Record<string, string> = {
  RECEIPT_PURCHASE: 'Nhập nhà cung cấp',
  RECEIPT_OPENING_BALANCE: 'Nhập khởi tạo (Đầu kỳ)',
  RECEIPT_TRANSFER_IN: 'Nhập chuyển kho',
  RECEIPT_TRANSFER_RETURN: 'Nhập hoàn trả về kho gửi',
  RECEIPT_RETURN_FROM_USE: 'Nhập hoàn trả',
  RECEIPT_COUNT_SURPLUS: 'Nhập cân bằng kiểm kê',
  RECEIPT_VOID: 'Đảo phiếu nhập (huỷ)',
  ISSUE_RETAIL_SALE: 'Xuất bán lẻ',
  ISSUE_SERVICE_CONSUMPTION: 'Xuất tiêu hao dịch vụ',
  ISSUE_VACCINATION: 'Xuất tiêm chủng',
  ISSUE_INTERNAL_ALLOCATION: 'Xuất cấp phát nội bộ',
  ISSUE_TRANSFER_OUT: 'Xuất chuyển kho',
  ISSUE_RETURN_TO_SUPPLIER: 'Xuất trả nhà cung cấp',
  ISSUE_WRITE_OFF: 'Xuất huỷ',
  ISSUE_COUNT_SHORTAGE: 'Xuất cân bằng kiểm kê',
  ISSUE_VOID: 'Đảo phiếu xuất (huỷ)',
};

/** "Tồn kho theo lô" (panel chi tiết thuốc, Kho Thuốc GĐ2) — mọi lô còn tồn của thuốc này, mọi kho. */
function DrugBatchBalanceTab({ drugId }: { drugId: string }) {
  const query = useDrugBatchBalancesQuery(drugId);
  if (query.isPending) {
    return (
      <div className="scroll-hover min-h-0 flex-1 space-y-1.5 overflow-y-auto px-5 py-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="px-5 py-4">
        <ErrorBanner message="Không tải được tồn kho theo lô." onRetry={() => void query.refetch()} />
      </div>
    );
  }
  const items = query.data?.items ?? [];
  if (items.length === 0) {
    return (
      <div className="px-5 py-4">
        <EmptyState icon={FirstAidKit} title="Chưa có tồn kho" description="Duyệt phiếu nhập kho để bắt đầu ghi nhận tồn cho mặt hàng này." />
      </div>
    );
  }
  return (
    <div className="scroll-hover min-h-0 flex-1 overflow-y-auto px-5 py-4">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-700">Tồn kho theo lô</p>
      <div className="overflow-hidden rounded-lg border border-slate-200">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b-2 border-blue-600 bg-slate-100 text-[11px] font-semibold uppercase text-slate-800">
              <th className="px-3 py-2 text-left">Số lô</th>
              <th className="px-3 py-2 text-center">Kho</th>
              <th className="px-3 py-2 text-center">NSX</th>
              <th className="px-3 py-2 text-center">Hạn dùng</th>
              <th className="px-3 py-2 text-center">Tồn</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((b) => (
              <tr key={b.batchId}>
                <td className="px-3 py-2 font-semibold text-slate-800">{b.batchNo}</td>
                <td className="px-3 py-2 text-center font-medium text-slate-600">{b.warehouseName}</td>
                <td className="px-3 py-2 text-center font-medium text-slate-600">{b.manufactureDate ? formatDobDisplay(b.manufactureDate) : '—'}</td>
                <td className={`px-3 py-2 text-center font-semibold ${b.expiryStatus === 'EXPIRED' ? 'text-rose-600' : b.expiryStatus === 'EXPIRING_SOON' ? 'text-amber-600' : 'font-medium text-slate-600'}`}>
                  {b.expiryDate ? formatDobDisplay(b.expiryDate) : '—'}
                  {b.expiryStatus === 'EXPIRED' && ` · đã quá ${Math.abs(b.daysUntilExpiry!)} ngày`}
                  {b.expiryStatus === 'EXPIRING_SOON' && ` · còn ${b.daysUntilExpiry} ngày`}
                </td>
                <td className="px-3 py-2 text-center font-semibold tabular-nums text-slate-900">{b.quantityOnHand.toLocaleString('vi-VN')}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 bg-slate-50">
              <td className="px-3 py-2 font-semibold text-slate-800" colSpan={4}>
                Tổng tồn
              </td>
              <td className="px-3 py-2 text-center text-[15px] font-semibold text-slate-900">{query.data!.totalQuantityOnHand.toLocaleString('vi-VN')}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

/** Ngưỡng hiển thị trong panel nhỏ (520px) trước khi phải bấm "Xem tất cả" — quá ngưỡng này thì
 * cuộn trong khung nhỏ bất tiện (chốt qua phản hồi trực tiếp, đối chiếu quyết định #159 "hiện hết
 * trong panel" đã lỗi thời khi dữ liệu tăng lên). */
const LEDGER_PREVIEW_LIMIT = 10;

/** "Thẻ kho"/"Lịch sử giao dịch" (panel chi tiết thuốc, Kho Thuốc GĐ2) — CÙNG dữ liệu GĐ2 (chỉ có
 * nguồn phiếu nhập kho), khác cách trình bày cột: `ledger` = Ngày/SL/Tồn sau, `history` = Ngày/Loại
 * chứng từ+Số phiếu/Người tạo. Sẽ tách API thật khi GĐ3 có thêm phiếu xuất kho (chứng từ khác). */
function DrugLedgerTab({ drugId, mode }: { drugId: string; mode: 'ledger' | 'history' }) {
  const [fullViewOpen, setFullViewOpen] = useState(false);
  const query = useDrugLedgerQuery(drugId, { limit: LEDGER_PREVIEW_LIMIT });
  if (query.isPending) {
    return (
      <div className="scroll-hover min-h-0 flex-1 space-y-1.5 overflow-y-auto px-5 py-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-8 w-full" />
        ))}
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="px-5 py-4">
        <ErrorBanner message="Không tải được thẻ kho." onRetry={() => void query.refetch()} />
      </div>
    );
  }
  const items = query.data?.items ?? [];
  const totalCount = query.data?.totalCount ?? 0;
  const hasMore = totalCount > items.length;
  if (items.length === 0) {
    return (
      <div className="px-5 py-4">
        <EmptyState icon={FirstAidKit} title="Chưa có giao dịch nào" description="Duyệt phiếu nhập kho để bắt đầu ghi thẻ kho cho mặt hàng này." />
      </div>
    );
  }
  return (
    <div className="scroll-hover min-h-0 flex-1 overflow-y-auto px-5 py-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
          {mode === 'ledger' ? `Thẻ kho · ${totalCount} giao dịch` : `Lịch sử giao dịch (theo chứng từ) · ${totalCount}`}
        </p>
        {hasMore && (
          <button type="button" onClick={() => setFullViewOpen(true)} className="text-xs font-semibold text-blue-600 hover:underline">
            Xem tất cả {totalCount} giao dịch
          </button>
        )}
      </div>
      <LedgerTable items={items} mode={mode} />
      {hasMore && (
        <button
          type="button"
          onClick={() => setFullViewOpen(true)}
          className="mt-2 w-full rounded-md border border-dashed border-slate-300 py-2 text-xs font-semibold text-blue-600 hover:border-blue-400 hover:bg-brand-teal-tint"
        >
          Xem tất cả {totalCount} giao dịch
        </button>
      )}
      {fullViewOpen && <DrugLedgerFullDialog drugId={drugId} mode={mode} onClose={() => setFullViewOpen(false)} />}
    </div>
  );
}

/** Bảng thẻ kho/lịch sử giao dịch DÙNG CHUNG cho panel preview (`DrugLedgerTab`) VÀ dialog "Xem tất
 * cả" (`DrugLedgerFullDialog`) — tách ra khi có 2 nơi cần render cùng cấu trúc (đúng quy tắc "trùng
 * lặp lần 2 mới trích xuất", CLAUDE.md). */
function LedgerTable({ items, mode }: { items: StockLedgerEntry[]; mode: 'ledger' | 'history' }) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b-2 border-blue-600 bg-slate-100 text-[11px] font-semibold uppercase text-slate-800">
            <th className="px-2.5 py-2 text-center">Ngày</th>
            {mode === 'ledger' ? (
              <>
                <th className="px-2.5 py-2 text-center">SL</th>
                <th className="px-2.5 py-2 text-center">Tồn sau</th>
              </>
            ) : (
              <>
                <th className="px-2.5 py-2 text-left">Chứng từ</th>
                <th className="px-2.5 py-2 text-left">Người tạo</th>
              </>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.map((entry) => (
            <tr key={entry.id}>
              <td className="px-2.5 py-2 text-center">
                <div className="font-medium text-slate-700">{entry.occurredAt.slice(0, 10)}</div>
                {mode === 'ledger' && <div className="text-[11px] font-medium text-slate-400">{entry.sourceReceiptNo ?? entry.sourceIssueNo ?? LEDGER_REASON_LABEL[entry.reason]}</div>}
              </td>
              {mode === 'ledger' ? (
                <>
                  <td className={`whitespace-nowrap px-2.5 py-2 text-center font-semibold tabular-nums ${entry.quantityChange >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {entry.quantityChange >= 0 ? '+' : ''}
                    {entry.quantityChange}
                  </td>
                  <td className="px-2.5 py-2 text-center font-semibold tabular-nums text-slate-900">{entry.runningBalance}</td>
                </>
              ) : (
                <>
                  <td className="px-2.5 py-2 text-left">
                    <div className="font-medium text-slate-700">{LEDGER_REASON_LABEL[entry.reason] ?? entry.reason}</div>
                    {(entry.sourceReceiptNo ?? entry.sourceIssueNo) && (
                      <div className="text-[11px] font-medium text-slate-400">{entry.sourceReceiptNo ?? entry.sourceIssueNo}</div>
                    )}
                  </td>
                  <td className="px-2.5 py-2 text-left font-medium text-slate-600">{entry.createdByName}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Dialog "Xem tất cả" — mở khi panel preview (`LEDGER_PREVIEW_LIMIT` dòng) không đủ. Gọi lại
 * đúng endpoint KHÔNG truyền `limit` (backend trả toàn bộ, xem `stock-ledger.service.ts`). */
function DrugLedgerFullDialog({ drugId, mode, onClose }: { drugId: string; mode: 'ledger' | 'history'; onClose: () => void }) {
  const query = useDrugLedgerQuery(drugId);
  const items = query.data?.items ?? [];
  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/45 p-4">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-lg bg-white p-5 shadow-xl">
        <ModalHeader
          icon={ClockCounterClockwise}
          title={mode === 'ledger' ? 'Thẻ kho — Xem tất cả' : 'Lịch sử giao dịch — Xem tất cả'}
          subtitle={query.data ? `${query.data.totalCount} giao dịch` : undefined}
          onClose={onClose}
        />
        <div className="scroll-hover min-h-0 flex-1 overflow-y-auto">
          {query.isPending && (
            <div className="space-y-1.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-8 w-full" />
              ))}
            </div>
          )}
          {query.isError && <ErrorBanner message="Không tải được đầy đủ dữ liệu." onRetry={() => void query.refetch()} />}
          {query.isSuccess && <LedgerTable items={items} mode={mode} />}
        </div>
      </div>
    </div>
  );
}

function DetailField({ label, value }: { label: string; value: string | null | undefined }) {
  const empty = value === null || value === undefined || value === '';
  return (
    <div className="border-b border-slate-100 py-2.5">
      <dt className="text-sm font-medium text-slate-500">{label}</dt>
      <dd className={`mt-1 text-base ${empty ? 'font-normal text-slate-400' : 'font-semibold text-slate-900'}`}>{empty ? 'Chưa có' : value}</dd>
    </div>
  );
}

/** `unitNameByCode` — bug thật phát hiện lúc chủ dự án dùng thử: bỏ tham số này thì chuỗi hiện
 * MÃ đơn vị (vd `DV00015`) thay vì tên đã chọn (vd `Hộp`) vì `unitCode` lưu trên `drug_unit` chính
 * là mã tham chiếu `reference_catalog`, không phải tên hiển thị. */
function formatUnitChain(item: DrugSummary, unitNameByCode: Map<string, string>): string | null {
  const baseUnitCode = item.baseUnitCode;
  if (!baseUnitCode || item.units.length === 0) return null;
  const label = (code: string) => unitNameByCode.get(code) ?? code;
  const sorted = [...item.units].sort((a, b) => a.sortOrder - b.sortOrder);
  return formatUnitChainSequential(
    baseUnitCode,
    sorted.map((u) => ({ unitCode: u.unitCode, factorToUnitBelow: u.factorToUnitBelow })),
    label,
  );
}

/** Giá bán RIÊNG từng đơn vị (chỉ có ý nghĩa khi `unitPricingEnabled=true`, mở rộng GĐ1 — chủ dự án
 * yêu cầu trực tiếp: viên/vỉ/hộp có giá lệch tỷ lệ, không suy ra từ giá đơn vị nhỏ nhất). */
function formatUnitPrices(item: DrugSummary, unitNameByCode: Map<string, string>): string | null {
  const baseUnitCode = item.baseUnitCode;
  if (!baseUnitCode || item.defaultSellPrice === null) return null;
  const label = (code: string) => unitNameByCode.get(code) ?? code;
  const sorted = [...item.units].sort((a, b) => a.sortOrder - b.sortOrder);
  const parts = [`${label(baseUnitCode)}: ${item.defaultSellPrice.toLocaleString('vi-VN')} đ`];
  for (const u of sorted) {
    if (u.sellPrice !== null && u.sellPrice !== undefined) parts.push(`${label(u.unitCode)}: ${u.sellPrice.toLocaleString('vi-VN')} đ`);
  }
  return parts.join(' · ');
}

/** "Tính chất sử dụng" của vật tư (#297) — chỉ là nhãn. */
const SUPPLY_USAGE_NATURE_LABEL: Record<DrugSupplyUsageNature, string> = { SINGLE_USE: 'Dùng 1 lần', REUSABLE: 'Tái sử dụng' };

function DrugFormModal({
  mode,
  itemType,
  item,
  drugGroupOptions,
  drugRouteOptions,
  activeIngredientOptions,
  unitOptions,
  doseUnitCatalog,
  dosageFormCatalog,
  storageConditionCatalog,
  manufacturerCatalog,
  countryOfOriginCatalog,
  storageLocationCatalog,
  supplyGroupCatalog,
  usageTimingOptions,
  usageTimingSentenceByCode,
  onCreateUsageTimingOption,
  submitting,
  stale,
  onReload,
  onCancel,
  onSubmit,
}: {
  mode: 'create' | 'edit';
  itemType: DrugItemType;
  item?: DrugSummary;
  drugGroupOptions: ComboboxOption[];
  drugRouteOptions: ComboboxOption[];
  activeIngredientOptions: ComboboxOption[];
  unitOptions: ComboboxOption[];
  doseUnitCatalog: CatalogCombobox;
  dosageFormCatalog: CatalogCombobox;
  storageConditionCatalog: CatalogCombobox;
  manufacturerCatalog: CatalogCombobox;
  countryOfOriginCatalog: CatalogCombobox;
  storageLocationCatalog: CatalogCombobox;
  supplyGroupCatalog: CatalogCombobox;
  usageTimingOptions: ComboboxOption[];
  usageTimingSentenceByCode: Map<string, string>;
  onCreateUsageTimingOption: (name: string) => Promise<ComboboxOption>;
  submitting: boolean;
  /** Người khác vừa lưu bản mới của mặt hàng này (phát hiện lúc form đang mở) — khoá nút Lưu tới khi tải lại. */
  stale: boolean;
  onReload: () => void | Promise<void>;
  onCancel: () => void;
  onSubmit: (dto: {
    code: string;
    name: string;
    itemType: DrugItemType;
    isBatchManaged: boolean;
    baseUnitCode: string;
    defaultSellPrice?: number;
    unitPricingEnabled: boolean;
    internalUseOnly: boolean;
    supplyUsageNature: DrugSupplyUsageNature | null;
    drugGroupCode?: string;
    routeCode?: string;
    nationalCode?: string;
    manufacturerCode: string;
    minStockAlert?: number;
    maxStockAlert?: number;
    controlType: DrugControlType;
    isPrescriptionOnly: boolean;
    isSplittable: boolean;
    isTraditional: boolean;
    // "Cách kê liều" (#267) — null khi xoá đơn vị liều ở form Sửa (undefined nghĩa là không đổi).
    doseMode: DoseMode;
    doseUnitCode: string | null;
    dosePerBaseUnit: number | null;
    dosePresets: DrugDosePresetInput[];
    // "Kiểm soát liều" (#334): hàm lượng (mg trong mỗi doseStrengthPer đơn vị liều), bước liều, quy tắc liều (thay cả bộ).
    doseStrengthMg: number | null;
    doseStrengthPer: number | null;
    doseStep: 0.25 | 0.5 | 0.1;
    doseRules: DrugDoseRuleInput[];
    registrationNumber?: string;
    dosageForm?: string;
    countryOfOrigin?: string;
    defaultDosage?: string;
    usageInstruction?: string;
    contraindications?: string;
    storageConditions?: string;
    storageLocation?: string;
    barcode?: string;
    packagingSpec?: string;
    shortcutCode?: string;
    ingredients: DrugIngredientInput[];
    units: DrugUnitInput[];
  }) => Promise<void>;
}) {
  const codeInputRef = useRef<HTMLInputElement>(null);
  const isMedicine = itemType === 'MEDICINE';
  const isSupply = itemType === 'SUPPLY';
  const isVaccine = itemType === 'VACCINE';

  const [code, setCode] = useState(item?.code ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const [isBatchManaged, setIsBatchManaged] = useState(item?.isBatchManaged ?? true);
  const [baseUnitCode, setBaseUnitCode] = useState(item?.baseUnitCode ?? '');
  const [defaultSellPrice, setDefaultSellPrice] = useState<number | undefined>(item?.defaultSellPrice ?? undefined);
  // "Giá theo từng đơn vị cụ thể" (mở rộng GĐ1, chủ dự án yêu cầu trực tiếp) — mặc định TẮT, giá
  // mỗi bậc quy đổi suy ra từ defaultSellPrice theo tỷ lệ; bật thì mỗi bậc có giá riêng, bắt buộc.
  const [unitPricingEnabled, setUnitPricingEnabled] = useState(item?.unitPricingEnabled ?? false);
  // "Chỉ dùng nội bộ, không bán" (#297, cả Thuốc lẫn Vật tư): bật thì không bắt nhập giá bán, ẩn khỏi bán/phát/kê đơn.
  const [internalUseOnly, setInternalUseOnly] = useState(item?.internalUseOnly ?? false);
  // "Tính chất sử dụng" của vật tư (#297) — chỉ là nhãn; null = chưa chọn.
  const [supplyUsageNature, setSupplyUsageNature] = useState<DrugSupplyUsageNature | null>(item ? (item.supplyUsageNature ?? null) : 'SINGLE_USE');
  const [drugGroupCode, setDrugGroupCode] = useState(item?.drugGroupCode ?? '');
  const [routeCode, setRouteCode] = useState(item?.routeCode ?? '');
  const [nationalCode, setNationalCode] = useState(item?.nationalCode ?? '');
  const [manufacturerCode, setManufacturerCode] = useState(item?.manufacturerCode ?? '');
  const [controlType, setControlType] = useState<DrugControlType>(item?.controlType ?? 'NORMAL');
  const [isPrescriptionOnly, setIsPrescriptionOnly] = useState(item?.isPrescriptionOnly ?? true);
  // "Cho phép chia nhỏ" (#241) — tắt cho viên nang/bao tan trong ruột/giải phóng kéo dài (kê liều lẻ sẽ cảnh báo hoặc bị chặn).
  const [isSplittable, setIsSplittable] = useState(item?.isSplittable ?? true);
  // "Thuốc y học cổ truyền (Đông y)" (#242) — đơn có thuốc này được cấp mã loại Y.
  const [isTraditional, setIsTraditional] = useState(item?.isTraditional ?? false);
  // "Cách kê liều" (#267): kiểu kê mặc định, đơn vị liều + dung tích (chuỗi để gõ dở không mất), liều mẫu.
  const [doseMode, setDoseMode] = useState<DoseMode>(item?.doseMode ?? 'SCHEDULED');
  const [doseUnitCode, setDoseUnitCode] = useState(item?.doseUnitCode ?? '');
  const [dosePerBaseUnit, setDosePerBaseUnit] = useState(item?.dosePerBaseUnit != null ? String(item.dosePerBaseUnit).replace('.', ',') : '');
  const [dosePresetRows, setDosePresetRows] = useState<DosePresetRow[]>(presetRowsFromItem(item));
  // "Kiểm soát liều" (#334): hàm lượng + bước liều + quy tắc liều theo tuổi/cân nặng (chuỗi để gõ dở không mất).
  const [doseStrengthMg, setDoseStrengthMg] = useState(item?.doseStrengthMg != null ? String(item.doseStrengthMg).replace('.', ',') : '');
  const [doseStrengthPer, setDoseStrengthPer] = useState(item?.doseStrengthPer != null ? String(item.doseStrengthPer).replace('.', ',') : '');
  const [doseStep, setDoseStep] = useState(String(item?.doseStep ?? 0.25));
  const [doseRuleRows, setDoseRuleRows] = useState<DoseRuleRow[]>(ruleRowsFromItems(item?.doseRules));
  // Mở rộng #151 — 3 bắt buộc (Số ĐK/Dạng bào chế/Nước SX) + 5 tùy chọn, CHỈ có ý nghĩa với Thuốc.
  const [registrationNumber, setRegistrationNumber] = useState(item?.registrationNumber ?? '');
  const [dosageForm, setDosageForm] = useState(item?.dosageForm ?? '');
  const [countryOfOrigin, setCountryOfOrigin] = useState(item?.countryOfOrigin ?? '');
  const [defaultDosage, setDefaultDosage] = useState(item?.defaultDosage ?? '');
  const [usageInstruction, setUsageInstruction] = useState(item?.usageInstruction ?? '');
  const [contraindications, setContraindications] = useState(item?.contraindications ?? '');
  const [storageConditions, setStorageConditions] = useState(item?.storageConditions ?? '');
  const [storageLocation, setStorageLocation] = useState(item?.storageLocation ?? '');
  const [barcode, setBarcode] = useState(item?.barcode ?? '');
  const [packagingSpec, setPackagingSpec] = useState(item?.packagingSpec ?? '');
  const [shortcutCode, setShortcutCode] = useState(item?.shortcutCode ?? '');
  const [minStockAlert, setMinStockAlert] = useState(item?.minStockAlert !== null && item?.minStockAlert !== undefined ? String(item.minStockAlert) : '');
  const [maxStockAlert, setMaxStockAlert] = useState(item?.maxStockAlert !== null && item?.maxStockAlert !== undefined ? String(item.maxStockAlert) : '');
  const [ingredients, setIngredients] = useState<FormIngredientRow[]>(
    (item?.ingredients ?? []).map((i) => ({ activeIngredientCode: i.activeIngredientCode, strengthValueDisplay: String(i.strengthValue / 1000), strengthUnitCode: i.strengthUnitCode })),
  );
  const [units, setUnits] = useState<FormUnitRow[]>(
    (item?.units ?? []).map((u) => ({
      unitCode: u.unitCode,
      factorToUnitBelow: String(u.factorToUnitBelow),
      sellPriceDisplay: u.sellPrice !== null && u.sellPrice !== undefined ? String(u.sellPrice) : '',
    })),
  );

  const { flashVisible, triggerFlash } = useSaveFlash();
  const validUnitRows = units.filter((r) => r.unitCode && r.factorToUnitBelow.trim() !== '');
  const validIngredientRows = ingredients.filter((r) => r.activeIngredientCode && r.strengthValueDisplay.trim() !== '');
  const missingUnitPricing =
    !internalUseOnly && unitPricingEnabled && (defaultSellPrice === undefined || validUnitRows.some((r) => r.sellPriceDisplay.trim() === ''));
  // Rà soát #151 đối chiếu tài liệu quy chuẩn kho thuốc/VTYT: Giá bán/Hãng sản xuất bắt buộc cho CẢ
  // 2 loại; Nhóm thuốc/Đường dùng/Hoạt chất/Số ĐK/Dạng bào chế/Nước SX bắt buộc CHỈ khi là Thuốc.
  const missingCommonRequiredFields = (!internalUseOnly && defaultSellPrice === undefined) || manufacturerCode.trim() === '';
  // Vật tư TẠO MỚI bắt buộc Phân nhóm VTYT + Số đăng ký (#297); vật tư cũ thiếu vẫn sửa được nên không chặn lúc Sửa.
  const missingSupplyRequiredFields = isSupply && mode === 'create' && (drugGroupCode.trim() === '' || registrationNumber.trim() === '');
  // Vắc-xin TẠO MỚI bắt buộc Số đăng ký lưu hành + Nước sản xuất (máy chủ cũng kiểm); luôn quản lý theo lô để chọn đúng lô lúc tiêm (#341).
  const missingVaccineRequiredFields = isVaccine && mode === 'create' && (registrationNumber.trim() === '' || countryOfOrigin.trim() === '');
  const missingMedicineRequiredFields =
    isMedicine &&
    (drugGroupCode.trim() === '' ||
      routeCode.trim() === '' ||
      validIngredientRows.length === 0 ||
      registrationNumber.trim() === '' ||
      dosageForm.trim() === '' ||
      countryOfOrigin.trim() === '');
  const doseIssues = isMedicine ? validateDoseConfig({ doseUnitCode, dosePerBaseUnit, rows: dosePresetRows, doseStep: Number(doseStep) }) : [];
  const doseRuleIssues = isMedicine ? validateDoseRules(doseRuleRows, doseStrengthMg, doseStrengthPer) : [];
  // Máy chủ cũng chặn chuỗi đơn vị sai (#275) nhưng chỉ trả câu chung — form báo trước đúng lý do.
  const unitChainIssues = validateUnitChain({ baseUnitCode, rows: units });
  const { saveError, run } = useSaveAttempt();
  const isInvalid =
    stale ||
    doseIssues.length > 0 ||
    doseRuleIssues.length > 0 ||
    unitChainIssues.length > 0 ||
    code.trim() === '' ||
    name.trim() === '' ||
    baseUnitCode.trim() === '' ||
    missingUnitPricing ||
    missingCommonRequiredFields ||
    missingMedicineRequiredFields ||
    missingSupplyRequiredFields ||
    missingVaccineRequiredFields;

  function buildDto() {
    return {
      code: code.trim(),
      name: name.trim(),
      itemType,
      isBatchManaged: isVaccine ? true : isBatchManaged,
      baseUnitCode: baseUnitCode.trim(),
      // `isInvalid` đã chặn submit khi thiếu giá bán, TRỪ khi bật "Chỉ dùng nội bộ" (không bán nên không gửi giá).
      defaultSellPrice: internalUseOnly ? undefined : defaultSellPrice,
      unitPricingEnabled: internalUseOnly ? false : unitPricingEnabled,
      internalUseOnly,
      supplyUsageNature: isSupply ? supplyUsageNature : null,
      // Nhóm thuốc (Thuốc) hoặc Phân nhóm VTYT (Vật tư) — cùng một cột, danh mục khác nhau theo loại hàng.
      drugGroupCode: drugGroupCode.trim() || undefined,
      routeCode: isMedicine ? routeCode.trim() || undefined : undefined,
      nationalCode: nationalCode.trim() || undefined,
      // Bắt buộc cho CẢ 2 loại (rà soát #151) — `isInvalid` đã chặn submit khi rỗng.
      manufacturerCode: manufacturerCode.trim(),
      minStockAlert: minStockAlert.trim() === '' ? undefined : Number(minStockAlert),
      maxStockAlert: maxStockAlert.trim() === '' ? undefined : Number(maxStockAlert),
      // CHỈ có ý nghĩa với Thuốc — Vật tư y tế gửi giá trị trung tính, khớp default DB.
      controlType: isMedicine ? controlType : 'NORMAL',
      isPrescriptionOnly: isMedicine ? isPrescriptionOnly : true,
      isSplittable: isMedicine ? isSplittable : true,
      isTraditional: isMedicine ? isTraditional : false,
      // "Cách kê liều" (#267) — CHỈ Thuốc; `isInvalid` đã chặn submit khi cấu hình liều còn lỗi.
      doseMode: isMedicine ? doseMode : ('SCHEDULED' as const),
      doseUnitCode: isMedicine && doseUnitCode !== '' ? doseUnitCode : null,
      dosePerBaseUnit: isMedicine && doseUnitCode !== '' ? (Number(dosePerBaseUnit.trim().replace(',', '.')) || null) : null,
      dosePresets: isMedicine ? buildDosePresets(dosePresetRows, Number(doseStep)) : [],
      // "Kiểm soát liều" (#334) — CHỈ Thuốc; `isInvalid` đã chặn submit khi quy tắc còn lỗi.
      doseStrengthMg: isMedicine ? parsePositive(doseStrengthMg) : null,
      doseStrengthPer: isMedicine ? parsePositive(doseStrengthPer) : null,
      doseStep: (doseStep === '0.5' ? 0.5 : doseStep === '0.1' ? 0.1 : 0.25) as 0.25 | 0.5 | 0.1,
      doseRules: isMedicine ? buildDoseRules(doseRuleRows) : [],
      // Mở rộng #151 — CHỈ có ý nghĩa với Thuốc, `isInvalid` đã chặn submit khi 3 trường bắt buộc
      // (registrationNumber/dosageForm/countryOfOrigin) còn trống.
      registrationNumber: registrationNumber.trim() || undefined,
      dosageForm: isMedicine ? dosageForm.trim() || undefined : undefined,
      countryOfOrigin: countryOfOrigin.trim() || undefined,
      defaultDosage: isMedicine ? defaultDosage.trim() || undefined : undefined,
      usageInstruction: isMedicine ? usageInstruction.trim() || undefined : undefined,
      contraindications: isMedicine ? contraindications.trim() || undefined : undefined,
      storageConditions: storageConditions.trim() || undefined,
      storageLocation: storageLocation.trim() || undefined,
      barcode: barcode.trim() || undefined,
      // "Quy cách đóng gói" — KHÔNG giới hạn Thuốc như nhóm trường #151 phía trên (đảo ngược hoãn,
      // 17/09/2026), Vật tư y tế cũng đóng gói theo hộp/gói như thuốc.
      packagingSpec: packagingSpec.trim() || undefined,
      // "Gõ tắt tìm thuốc" (docs/DECISIONS.md #190) — không giới hạn riêng Thuốc như nhóm trường #151
      // phía trên, Vật tư y tế cũng tìm được qua ô tìm dùng chung ở Kê đơn/Phiếu nhập-xuất kho.
      shortcutCode: shortcutCode.trim() || undefined,
      ingredients: isMedicine
        ? validIngredientRows.map((r) => ({
            activeIngredientCode: r.activeIngredientCode,
            strengthValue: Math.round(Number(r.strengthValueDisplay) * 1000),
            strengthUnitCode: r.strengthUnitCode,
          }))
        : [],
      units: validUnitRows.map((r, i) => ({
        unitCode: r.unitCode,
        sortOrder: i,
        factorToUnitBelow: Number(r.factorToUnitBelow),
        sellPrice: !internalUseOnly && unitPricingEnabled && r.sellPriceDisplay.trim() !== '' ? Number(r.sellPriceDisplay) : undefined,
      })),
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
    setCode('');
    setName('');
    setIngredients([]);
    setUnits([]);
    setDoseUnitCode('');
    setDosePerBaseUnit('');
    setDosePresetRows([]);
    setDoseStrengthMg('');
    setDoseStrengthPer('');
    setDoseStep('0.25');
    setDoseRuleRows([]);
    setPackagingSpec('');
    userEditedPackagingSpecRef.current = false;
    codeInputRef.current?.focus();
    triggerFlash();
  }

  // Bug thật phát hiện lúc chủ dự án dùng thử: `unitCode` là MÃ tham chiếu reference_catalog (vd
  // `DV00015`), không phải tên hiển thị — phải tra qua `unitOptions`.
  const unitLabel = (code: string) => unitOptions.find((o) => o.value === code)?.label ?? code;
  const validUnitLinks = units.filter((r) => r.unitCode && r.factorToUnitBelow.trim() !== '').map((r) => ({ unitCode: r.unitCode, factorToUnitBelow: Number(r.factorToUnitBelow) || 0 }));
  const unitChainSummary = baseUnitCode && units.length > 0 ? formatUnitChainSequential(baseUnitCode, validUnitLinks, unitLabel) : null;

  // "Quy cách đóng gói" — tự điền gợi ý ghép từ Bảng quy đổi, tự CẬP NHẬT THEO MỖI BẬC MỚI THÊM
  // (chốt qua AskUserQuestion, 17/09/2026, sau khi phát hiện thật lúc verify: nếu chỉ điền lần đầu
  // rồi dừng hẳn thì xây bảng quy đổi DẦN — thêm Vỉ=10 Viên rồi thêm tiếp Hộp=10 Vỉ — sẽ bị kẹt lại
  // ở "Vỉ 10 viên" thay vì ra đúng "Hộp 10 vỉ x 10 viên"). CHỈ ngừng khi NGƯỜI DÙNG THẬT SỰ gõ tay
  // vào ô này (đánh dấu qua `userEditedPackagingSpecRef`, set trong `onChange` của input, KHÔNG set
  // khi chính effect này tự gán giá trị) — phân biệt rõ "hệ thống tự điền" với "người dùng tự sửa",
  // tránh mất phần chỉnh tay cho đóng gói phức tạp (vd "...viên nén bao phim"). Hồ sơ đã có sẵn
  // `packagingSpec` từ trước (mở form Sửa) coi như đã "người dùng tự sửa" ngay từ đầu — không đụng.
  const userEditedPackagingSpecRef = useRef(Boolean(item?.packagingSpec));
  useEffect(() => {
    if (userEditedPackagingSpecRef.current) return;
    const suggestion = suggestPackagingSpec(baseUnitCode, validUnitLinks, unitLabel);
    if (suggestion) setPackagingSpec(suggestion);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseUnitCode, JSON.stringify(validUnitLinks)]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <form className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-xl" onSubmit={handleSubmit}>
        {/* Header CỐ ĐỊNH cần tự có padding riêng — KHÔNG được nằm trong vùng cuộn (đúng khuôn
            `CashVoucherFormDialog.tsx`/`ExamTypeFormModal.tsx`, bug thật phát hiện lúc chủ dự án
            dùng thử: thiếu `px-5 pt-5` khiến icon/tiêu đề/nút đóng dính sát mép modal). */}
        <div className="flex-shrink-0 px-5 pt-5">
          <ModalHeader icon={isMedicine ? Pill : isVaccine ? Syringe : FirstAidKit} title={mode === 'create' ? `Thêm ${ITEM_TYPE_LABEL[itemType].toLowerCase()}` : `Sửa ${ITEM_TYPE_LABEL[itemType].toLowerCase()}`} onClose={onCancel} />
        </div>

        <div className="scroll-hover min-h-0 flex-1 space-y-6 overflow-y-auto px-5 pb-6 pt-4">
          <SaveFlashBanner visible={flashVisible} />

          {/* KHỐI 1 — Thông tin chung */}
          <section className="relative rounded-lg border border-slate-200 p-6 pt-8">
            <span className="absolute -top-3 left-4 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white">Thông tin chung</span>
            <div className="mb-4 flex flex-wrap items-end gap-6">
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <input type="checkbox" checked={isVaccine ? true : isBatchManaged} disabled={isVaccine} onChange={(e) => setIsBatchManaged(e.target.checked)} />
                Quản lý theo lô &amp; hạn dùng{isVaccine && <span className="font-normal text-slate-500"> (bắt buộc với vắc-xin)</span>}
              </label>
            </div>
            <div className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label htmlFor="drug-name" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Tên {isMedicine ? 'thương mại' : 'mặt hàng'}
                </label>
                <input id="drug-name" value={name} onChange={(e) => setName(e.target.value)} className={inputClassName} />
              </div>
              <div>
                <label htmlFor="drug-code" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Mã hàng
                </label>
                <input id="drug-code" ref={codeInputRef} value={code} onChange={(e) => setCode(e.target.value)} className={inputClassName} />
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label htmlFor="drug-packaging-spec" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Quy cách đóng gói
                </label>
                <input
                  id="drug-packaging-spec"
                  value={packagingSpec}
                  onChange={(e) => {
                    userEditedPackagingSpecRef.current = true;
                    setPackagingSpec(e.target.value);
                  }}
                  placeholder="Tự ghép từ Bảng quy đổi bên dưới, sửa tự do nếu cần (vd: Hộp 1 lọ bột pha tiêm + 1 ống nước cất 5ml)"
                  className={inputClassName}
                />
              </div>
              <div>
                <label htmlFor="drug-shortcut-code" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Mã gõ tắt
                </label>
                <input
                  id="drug-shortcut-code"
                  value={shortcutCode}
                  onChange={(e) => setShortcutCode(e.target.value)}
                  placeholder="Vd: ptm — tìm nhanh lúc kê đơn/lập phiếu kho"
                  maxLength={20}
                  className={inputClassName}
                />
              </div>
              {isMedicine && (
                <div>
                  <label htmlFor="drug-group" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Nhóm thuốc <span className="text-rose-500">*</span>
                  </label>
                  <Combobox id="drug-group" required value={drugGroupCode} onChange={setDrugGroupCode} options={drugGroupOptions} />
                </div>
              )}
              {isSupply && (
                <div>
                  <label htmlFor="drug-supply-group" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Phân nhóm VTYT {mode === 'create' && <span className="text-rose-500">*</span>}
                  </label>
                  <Combobox
                    id="drug-supply-group"
                    required={mode === 'create'}
                    value={drugGroupCode}
                    onChange={setDrugGroupCode}
                    options={supplyGroupCatalog.options}
                    allowCreate
                    onCreateOption={supplyGroupCatalog.onCreateOption}
                  />
                </div>
              )}
              {isSupply && (
                <div>
                  <span id="drug-nature-label" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Tính chất sử dụng
                  </span>
                  <TwoOptionToggle
                    options={[
                      { value: 'SINGLE_USE', label: 'Dùng 1 lần' },
                      { value: 'REUSABLE', label: 'Tái sử dụng' },
                    ] as const}
                    value={supplyUsageNature}
                    onChange={setSupplyUsageNature}
                  />
                </div>
              )}
              {isMedicine && (
                <div>
                  <label htmlFor="drug-route" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Đường dùng <span className="text-rose-500">*</span>
                  </label>
                  <Combobox id="drug-route" required value={routeCode} onChange={setRouteCode} options={drugRouteOptions} />
                </div>
              )}
              <div>
                <label htmlFor="drug-manufacturer" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Hãng sản xuất <span className="text-rose-500">*</span>
                </label>
                <Combobox
                  id="drug-manufacturer"
                  required
                  value={manufacturerCode}
                  onChange={setManufacturerCode}
                  options={manufacturerCatalog.options}
                  allowCreate
                  onCreateOption={manufacturerCatalog.onCreateOption}
                />
              </div>
              {!isVaccine && (
                <div>
                  <label htmlFor="drug-national" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    {isMedicine ? 'Mã thuốc QĐ 130' : 'Mã VTYT Bộ Y tế'}
                  </label>
                  <input id="drug-national" value={nationalCode} onChange={(e) => setNationalCode(e.target.value)} className={inputClassName} />
                </div>
              )}
              <div>
                <label htmlFor="drug-registration-number" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  {isSupply ? 'Số đăng ký / GPNK' : 'Số đăng ký lưu hành'} {(isMedicine || mode === 'create') && <span className="text-rose-500">*</span>}
                </label>
                <input
                  id="drug-registration-number"
                  required={isMedicine || mode === 'create'}
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                  placeholder={isMedicine ? 'Vd: VD-25432-16' : 'Vd: 2300456ĐKLH/BYT-HTTB'}
                  className={inputClassName}
                />
              </div>
              {isMedicine && (
                <div>
                  <label htmlFor="drug-dosage-form" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Dạng bào chế <span className="text-rose-500">*</span>
                  </label>
                  <Combobox
                    id="drug-dosage-form"
                    required
                    value={dosageForm}
                    onChange={setDosageForm}
                    options={dosageFormCatalog.options}
                    allowCreate
                    onCreateOption={dosageFormCatalog.onCreateOption}
                  />
                </div>
              )}
              <div>
                <label htmlFor="drug-country-of-origin" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Nước sản xuất {(isMedicine || isVaccine) && <span className="text-rose-500">*</span>}
                </label>
                <Combobox
                  id="drug-country-of-origin"
                  required={isMedicine || isVaccine}
                  value={countryOfOrigin}
                  onChange={setCountryOfOrigin}
                  options={countryOfOriginCatalog.options}
                  allowCreate
                  onCreateOption={countryOfOriginCatalog.onCreateOption}
                />
              </div>
              {isMedicine && (
                <div>
                  <label htmlFor="drug-control-type" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Phân loại kiểm soát
                  </label>
                  <Combobox id="drug-control-type" value={controlType} onChange={(v) => setControlType(v as DrugControlType)} options={CONTROL_TYPE_OPTIONS} />
                </div>
              )}
              {isMedicine && (
                <div className="flex items-end pb-1.5">
                  <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <input type="checkbox" checked={isPrescriptionOnly} onChange={(e) => setIsPrescriptionOnly(e.target.checked)} />
                    Yêu cầu kê đơn (Rx)
                  </label>
                </div>
              )}
              {isMedicine && (
                <div className="flex items-end pb-1.5">
                  <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                    <input type="checkbox" checked={isSplittable} onChange={(e) => setIsSplittable(e.target.checked)} />
                    Cho phép chia nhỏ
                  </label>
                </div>
              )}
              {isMedicine && (
                <div className="sm:col-span-2 lg:col-span-4">
                  <CheckTile
                    id="drug-is-traditional"
                    label="Thuốc y học cổ truyền (Đông y)"
                    hint="Đơn có thuốc này được cấp mã loại Y. Thang thuốc, cao, hoàn, tán đánh dấu ở đây."
                    checked={isTraditional}
                    onChange={setIsTraditional}
                  />
                </div>
              )}
            </div>
          </section>

          {/* KHỐI 2 — Hoạt chất & hàm lượng (CHỈ Thuốc — vật tư y tế không có hoạt chất). */}
          {isMedicine && (
            <section className="relative rounded-lg border border-slate-200 p-6 pt-8">
              <span className="absolute -top-3 left-4 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white">Hoạt chất &amp; hàm lượng</span>
              {validIngredientRows.length === 0 && <p className="mb-2 text-xs font-semibold text-rose-500">Bắt buộc ít nhất 1 hoạt chất.</p>}
              <div className="space-y-2">
                {ingredients.map((row, i) => (
                  <div key={i} className="grid grid-cols-12 items-end gap-2">
                    <div className="col-span-6">
                      {i === 0 && <label className="mb-1.5 block text-sm font-semibold text-slate-800">Hoạt chất</label>}
                      <Combobox
                        id={`ingredient-code-${i}`}
                        value={row.activeIngredientCode}
                        onChange={(v) => setIngredients((rows) => rows.map((r, idx) => (idx === i ? { ...r, activeIngredientCode: v } : r)))}
                        options={activeIngredientOptions}
                      />
                    </div>
                    <div className="col-span-3">
                      {i === 0 && <label className="mb-1.5 block text-sm font-semibold text-slate-800">Hàm lượng</label>}
                      <input
                        value={row.strengthValueDisplay}
                        onChange={(e) => setIngredients((rows) => rows.map((r, idx) => (idx === i ? { ...r, strengthValueDisplay: e.target.value } : r)))}
                        inputMode="decimal"
                        className={inputClassName}
                      />
                    </div>
                    <div className="col-span-2">
                      {i === 0 && <label className="mb-1.5 block text-sm font-semibold text-slate-800">Đơn vị</label>}
                      <Combobox
                        id={`ingredient-unit-${i}`}
                        value={row.strengthUnitCode}
                        onChange={(v) => setIngredients((rows) => rows.map((r, idx) => (idx === i ? { ...r, strengthUnitCode: v } : r)))}
                        options={unitOptions}
                      />
                    </div>
                    <div className="col-span-1">
                      <button
                        type="button"
                        aria-label="Xoá hoạt chất"
                        onClick={() => setIngredients((rows) => rows.filter((_, idx) => idx !== i))}
                        className="mb-0.5 rounded-md p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash size={16} weight="regular" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setIngredients((rows) => [...rows, { activeIngredientCode: '', strengthValueDisplay: '', strengthUnitCode: '' }])}
                className="mt-3 flex items-center gap-1.5 rounded-lg border border-dashed border-blue-400 px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50"
              >
                <Plus size={15} weight="bold" aria-hidden="true" />
                Thêm hoạt chất
              </button>
            </section>
          )}

          {/* KHỐI 3 — Đơn vị tính & giá */}
          <section className="relative rounded-lg border border-slate-200 p-6 pt-8">
            <span className="absolute -top-3 left-4 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white">Đơn vị tính &amp; giá</span>
            {/* "Chỉ dùng nội bộ, không bán" (#297, cả Thuốc lẫn Vật tư) — cùng kiểu công tắc với "Giá theo từng đơn vị cụ thể" bên dưới. */}
            <div className="mb-4 flex items-center justify-between gap-4 rounded-lg bg-slate-50 px-4 py-3">
              <div>
                <p id="drug-internal-label" className="text-sm font-semibold text-slate-800">Chỉ dùng nội bộ, không bán</p>
                <p className="mt-0.5 text-xs text-slate-500">Chỉ dùng trong phòng khám: không nhập giá bán, không hiện ở danh sách bán, phát, kê đơn.</p>
              </div>
              <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
                <input type="checkbox" role="switch" aria-labelledby="drug-internal-label" className="peer sr-only" checked={internalUseOnly} onChange={(e) => setInternalUseOnly(e.target.checked)} />
                <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-blue-600" />
                <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
              </label>
            </div>

            <div className="mb-4 max-w-xs">
              <label htmlFor="drug-base-unit" className="mb-1.5 block text-sm font-semibold text-slate-800">
                Đơn vị nhỏ nhất
              </label>
              <Combobox id="drug-base-unit" value={baseUnitCode} onChange={setBaseUnitCode} options={unitOptions} />
              <p className="mt-1 text-xs text-slate-500">Đơn vị mà tồn kho sẽ được tính khi có module Kho.</p>
            </div>

            {/* "Giá theo từng đơn vị cụ thể" (mở rộng GĐ1, chủ dự án yêu cầu trực tiếp) — mặc định
                TẮT: giá suy ra theo tỷ lệ quy đổi (hành vi gốc). Bật: mỗi bậc có giá riêng, bắt
                buộc nhập đủ (xem `missingUnitPricing`). Chưa có `shared/ui/Toggle.tsx` dùng chung
                — pattern hand-roll này đã lặp 4 lần ở `features/clinic/*ConfigPane.tsx`, đây là
                lần thứ 5, cân nhắc trích xuất ở lượt sau (không chặn tính năng này). */}
            {!internalUseOnly && (
            <div className="mb-4 flex items-center justify-between gap-4 rounded-lg bg-slate-50 px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-800">Giá theo từng đơn vị cụ thể</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Tắt: giá mỗi đơn vị tự suy ra theo tỷ lệ quy đổi từ giá đơn vị nhỏ nhất. Bật: nhập giá riêng cho từng đơn vị (vd giá 1 Viên khác giá quy đổi từ 1 Vỉ/1 Hộp).
                </p>
              </div>
              <label className="relative mt-0.5 inline-flex h-6 w-11 flex-shrink-0 cursor-pointer items-center">
                <input type="checkbox" className="peer sr-only" checked={unitPricingEnabled} onChange={(e) => setUnitPricingEnabled(e.target.checked)} />
                <span className="absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-blue-600" />
                <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
              </label>
            </div>
            )}

            <span className="mb-1.5 block text-sm font-semibold text-slate-800">Quy đổi lên đơn vị lớn hơn</span>
            <div className="space-y-2">
              {units.map((row, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-6 text-center text-sm font-semibold text-slate-500">1</span>
                  <div className="w-32">
                    <Combobox
                      id={`unit-code-${i}`}
                      value={row.unitCode}
                      onChange={(v) => setUnits((rows) => rows.map((r, idx) => (idx === i ? { ...r, unitCode: v } : r)))}
                      options={unitOptions}
                    />
                  </div>
                  <span className="text-sm font-semibold text-slate-500">=</span>
                  <input
                    value={row.factorToUnitBelow}
                    onChange={(e) => setUnits((rows) => rows.map((r, idx) => (idx === i ? { ...r, factorToUnitBelow: e.target.value } : r)))}
                    inputMode="numeric"
                    className="w-20 rounded-lg border border-slate-300 px-2.5 py-2 text-[15px] font-normal tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <span className="text-sm font-semibold text-slate-700">{i === 0 ? unitLabel(baseUnitCode) : unitLabel(units[i - 1]?.unitCode ?? '')}</span>
                  {!internalUseOnly && unitPricingEnabled && (
                    <div className="relative ml-2 w-28">
                      <MoneyInput
                        id={`unit-price-${i}`}
                        value={row.sellPriceDisplay === '' ? undefined : Number(row.sellPriceDisplay)}
                        onChange={(v) => setUnits((rows) => rows.map((r, idx) => (idx === i ? { ...r, sellPriceDisplay: v === undefined ? '' : String(v) } : r)))}
                        placeholder="Giá bán"
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-2 pr-6 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">đ</span>
                    </div>
                  )}
                  <button
                    type="button"
                    aria-label="Xoá bậc quy đổi"
                    onClick={() => setUnits((rows) => rows.filter((_, idx) => idx !== i))}
                    className="ml-1 rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash size={15} weight="regular" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setUnits((rows) => [...rows, { unitCode: '', factorToUnitBelow: '', sellPriceDisplay: '' }])}
              className="mt-3 flex items-center gap-1.5 rounded-lg border border-dashed border-blue-400 px-3 py-2 text-sm font-semibold text-blue-600 hover:bg-blue-50"
            >
              <Plus size={15} weight="bold" aria-hidden="true" />
              Thêm bậc quy đổi
            </button>
            {unitChainSummary && <p className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">{unitChainSummary}</p>}
            {[...new Set(unitChainIssues.map((issue) => issue.message))].map((message) => (
              <p key={message} role="alert" className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold text-rose-700">
                <WarningCircle size={15} weight="fill" aria-hidden="true" />
                {message}
              </p>
            ))}

            <div className="mt-6 grid grid-cols-1 gap-x-3 gap-y-3 sm:grid-cols-3">
              <div>
                <label htmlFor="drug-price" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  {/* Đổi nhãn theo trạng thái công tắc — "mặc định" gây hiểu lầm khi bật (chủ dự án
                      phản hồi trực tiếp): lúc đó đây KHÔNG còn là giá gốc để suy ra giá khác, mà là
                      giá RIÊNG của đúng 1 đơn vị (đơn vị nhỏ nhất), ngang hàng Vỉ/Hộp. */}
                  {unitPricingEnabled && !internalUseOnly ? `Giá bán (${baseUnitCode ? unitLabel(baseUnitCode) : 'đơn vị nhỏ nhất'})` : 'Giá bán mặc định'} {!internalUseOnly && <span className="text-rose-500">*</span>}
                </label>
                {internalUseOnly ? (
                  <input id="drug-price" value="Không bán" disabled className={`${inputClassName} bg-slate-50 text-slate-800`} />
                ) : (
                  <div className="relative">
                    <MoneyInput id="drug-price" required value={defaultSellPrice} onChange={setDefaultSellPrice} className={`${inputClassName} pr-9`} />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-500">đ</span>
                  </div>
                )}
                {!internalUseOnly && (
                  <p className="mt-1 text-xs text-slate-500">
                    {unitPricingEnabled ? 'Giá riêng của đúng đơn vị này, không suy ra từ đâu khác — bắt buộc.' : 'Theo đơn vị nhỏ nhất.'}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="drug-min-stock" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Tồn tối thiểu
                </label>
                <input id="drug-min-stock" value={minStockAlert} onChange={(e) => setMinStockAlert(e.target.value)} inputMode="numeric" className={inputClassName} />
              </div>
              <div>
                <label htmlFor="drug-max-stock" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Tồn tối đa
                </label>
                <input id="drug-max-stock" value={maxStockAlert} onChange={(e) => setMaxStockAlert(e.target.value)} inputMode="numeric" className={inputClassName} />
              </div>
            </div>
          </section>

          {/* KHỐI 4b — Bảo quản & nhận diện (#297, CHỈ Vật tư; Thuốc có khối tương đương "Hướng dẫn sử dụng & Bảo quản" bên dưới). */}
          {!isMedicine && (
            <section className="relative rounded-lg border border-slate-200 p-6 pt-8">
              <span className="absolute -top-3 left-4 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white">Bảo quản &amp; nhận diện</span>
              <div className="grid grid-cols-1 gap-x-3 gap-y-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label htmlFor="drug-storage-condition" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Điều kiện bảo quản
                  </label>
                  <Combobox
                    id="drug-storage-condition"
                    value={storageConditions}
                    onChange={setStorageConditions}
                    options={storageConditionCatalog.options}
                    allowCreate
                    onCreateOption={storageConditionCatalog.onCreateOption}
                  />
                </div>
                <div>
                  <label htmlFor="drug-storage-location" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Vị trí lưu kho
                  </label>
                  <Combobox
                    id="drug-storage-location"
                    value={storageLocation}
                    onChange={setStorageLocation}
                    options={storageLocationCatalog.options}
                    allowCreate
                    onCreateOption={storageLocationCatalog.onCreateOption}
                  />
                </div>
                <div>
                  <label htmlFor="drug-barcode" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Mã vạch
                  </label>
                  <input id="drug-barcode" value={barcode} onChange={(e) => setBarcode(e.target.value)} className={inputClassName} />
                </div>
              </div>
            </section>
          )}

          {/* KHỐI 4 — Hướng dẫn sử dụng & Bảo quản (mở rộng #151, CHỈ Thuốc). */}
          {isMedicine && (
            <section className="relative rounded-lg border border-slate-200 p-6 pt-8">
              <span className="absolute -top-3 left-4 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white">
                Hướng dẫn sử dụng &amp; Bảo quản
              </span>
              <div className="grid grid-cols-1 gap-x-3 gap-y-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="drug-default-dosage" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Liều dùng mặc định
                  </label>
                  <input
                    id="drug-default-dosage"
                    value={defaultDosage}
                    onChange={(e) => setDefaultDosage(e.target.value)}
                    placeholder="Vd: Uống 1 viên/lần x 2 lần/ngày"
                    className={inputClassName}
                  />
                </div>
                <div>
                  <label htmlFor="drug-usage-instruction" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Cách dùng
                  </label>
                  <input
                    id="drug-usage-instruction"
                    value={usageInstruction}
                    onChange={(e) => setUsageInstruction(e.target.value)}
                    placeholder="Vd: Uống sau khi ăn no"
                    className={inputClassName}
                  />
                </div>
                <div>
                  {/* "Thời điểm dùng thuốc" (docs/DECISIONS.md #155) — CHỈ giúp soạn nhanh câu ở ô
                      "Cách dùng" bên cạnh, không lưu thành trường riêng nào trên `drug`. Chọn xong
                      tự reset về rỗng (không phải giá trị "đang chọn" cố định) vì đây là hành động
                      chèn câu, không phải field ràng buộc 1-giá-trị. */}
                  <label htmlFor="drug-usage-timing-suggest" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Gợi ý thời điểm dùng
                  </label>
                  <Combobox
                    id="drug-usage-timing-suggest"
                    value=""
                    onChange={(code) => {
                      const sentence = usageTimingSentenceByCode.get(code);
                      if (sentence) setUsageInstruction((prev) => appendSentence(prev, sentence));
                    }}
                    options={usageTimingOptions}
                    allowCreate
                    onCreateOption={onCreateUsageTimingOption}
                    placeholder="Chọn để chèn câu gợi ý..."
                  />
                </div>
                <div>
                  <label htmlFor="drug-storage-condition" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Điều kiện bảo quản
                  </label>
                  <Combobox
                    id="drug-storage-condition"
                    value={storageConditions}
                    onChange={setStorageConditions}
                    options={storageConditionCatalog.options}
                    allowCreate
                    onCreateOption={storageConditionCatalog.onCreateOption}
                  />
                </div>
                <div>
                  <label htmlFor="drug-storage-location" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Vị trí lưu kho
                  </label>
                  <Combobox
                    id="drug-storage-location"
                    value={storageLocation}
                    onChange={setStorageLocation}
                    options={storageLocationCatalog.options}
                    allowCreate
                    onCreateOption={storageLocationCatalog.onCreateOption}
                  />
                </div>
                <div>
                  <label htmlFor="drug-barcode" className="mb-1.5 block text-sm font-semibold text-slate-800">
                    Mã vạch
                  </label>
                  <input id="drug-barcode" value={barcode} onChange={(e) => setBarcode(e.target.value)} className={inputClassName} />
                </div>
                <div className="sm:col-span-3">
                  <Textarea
                    id="drug-contraindications"
                    label="Chống chỉ định / Cảnh báo"
                    value={contraindications}
                    onChange={(e) => setContraindications(e.target.value)}
                    rows={2}
                  />
                </div>
              </div>
            </section>
          )}

          {/* KHỐI 5 — Cách kê liều (#267, CHỈ Thuốc): kiểu kê mặc định, đơn vị liều (vd ml), liều mẫu để bác sĩ bấm chọn. */}
          {isMedicine && (
            <DrugDoseConfigSection
              doseMode={doseMode}
              onDoseModeChange={setDoseMode}
              doseUnitCode={doseUnitCode}
              onDoseUnitCodeChange={(code) => {
                setDoseUnitCode(code);
                if (code === '') setDosePerBaseUnit('');
              }}
              dosePerBaseUnit={dosePerBaseUnit}
              onDosePerBaseUnitChange={setDosePerBaseUnit}
              rows={dosePresetRows}
              onRowsChange={setDosePresetRows}
              doseUnitOptions={doseUnitCatalog.options}
              onCreateDoseUnit={doseUnitCatalog.onCreateOption}
              baseUnitLabel={baseUnitCode ? unitLabel(baseUnitCode) : ''}
              doseUnitLabel={doseUnitCode ? (doseUnitCatalog.nameByCode.get(doseUnitCode) ?? unitLabel(doseUnitCode)) : ''}
              issues={doseIssues}
            />
          )}

          {/* KHỐI 6 — Kiểm soát liều (#334, CHỈ Thuốc): hàm lượng, bước liều, quy tắc liều theo tuổi/cân nặng. */}
          {isMedicine && (
            <DrugDoseControlSection
              drugName={name.trim()}
              ingredientText={validIngredientRows.map((r) => activeIngredientOptions.find((o) => o.value === r.activeIngredientCode)?.label ?? r.activeIngredientCode).join(' + ')}
              strengthMg={doseStrengthMg}
              onStrengthMgChange={setDoseStrengthMg}
              strengthPer={doseStrengthPer}
              onStrengthPerChange={setDoseStrengthPer}
              perUnitLabel={doseUnitCode ? (doseUnitCatalog.nameByCode.get(doseUnitCode) ?? unitLabel(doseUnitCode)) : baseUnitCode ? unitLabel(baseUnitCode) : ''}
              doseStep={doseStep}
              onDoseStepChange={setDoseStep}
              rules={doseRuleRows}
              onRulesChange={setDoseRuleRows}
              issues={doseRuleIssues}
            />
          )}
        </div>

        {(stale || saveError) && (
          <div className="flex-shrink-0 border-t border-slate-200 bg-white px-5 pt-3">
            <RecordFormNotice stale={stale} saveError={saveError} onReload={mode === 'edit' ? onReload : undefined} />
          </div>
        )}
        <div className="flex flex-shrink-0 items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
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
