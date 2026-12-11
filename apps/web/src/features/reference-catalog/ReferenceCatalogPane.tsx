import { useMemo, useRef, useState } from 'react';
import { ArrowCounterClockwise, ListBullets, MagnifyingGlass, PencilSimple, Plus, Trash, UploadSimple } from '@phosphor-icons/react';
import type { ReferenceCatalogCategory, ReferenceCatalogDirection, ReferenceCatalogItem, SpecimenCapColor } from '@nexamed/shared';
import { useHasPermission } from '../auth/usePermission';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { Combobox, withLegacyValueOption } from '../../shared/ui/Combobox';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { EmptyState } from '../../shared/ui/EmptyState';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { TagInput } from '../../shared/ui/TagInput';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { CAP_COLOR_META, CAP_COLOR_ORDER, CapColorDot } from '../../shared/ui/SpecimenCapColor';
import { SelectionToolbar } from '../../shared/ui/SelectionToolbar';
import { useRowSelection } from '../../shared/hooks/useRowSelection';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { ACTION_CONFLICT_MESSAGE, describeSaveError, isConflictError } from '../../shared/api/save-error';
import { fetchOneFromList } from '../../shared/api/fetch-one-from-list';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useEditedRecordGuard } from '../../shared/hooks/useStaleRecordWatch';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { listReferenceCatalog } from './reference-catalog.api';
import {
  useCreateReferenceCatalogItemMutation,
  useDeactivateReferenceCatalogItemMutation,
  useReactivateReferenceCatalogItemMutation,
  useReferenceCatalogQuery,
  useUpdateReferenceCatalogItemMutation,
} from './reference-catalog.queries';
import { ActiveIngredientImportDialog } from './ActiveIngredientImportDialog';
import { ExamTypeFormModal } from './ExamTypeFormModal';

/**
 * 4 danh mục nhân sự (mở rộng ADM-01, 2026-08-20) + "Đơn vị tính" (UNIT, 2026-08-26) + "Hình thức
 * thanh toán" (PAYMENT_METHOD, 2026-08-27) — không có nguồn dữ liệu chính thức để nhập mã tay nên
 * server tự sinh `code`, ẩn ô nhập "Mã" trong modal Thêm/Sửa. Cột "Mã" trong bảng danh sách vẫn
 * hiện (yêu cầu chủ dự án 2026-08-21) — chỉ đọc, không sửa được.
 */
const AUTO_CODE_CATEGORIES: ReferenceCatalogCategory[] = [
  'ACADEMIC_TITLE',
  'STAFF_POSITION',
  'EMPLOYMENT_STATUS',
  'EMPLOYMENT_TYPE',
  'UNIT',
  'PAYMENT_METHOD',
  'INCOME_EXPENSE_TYPE',
  // Kho Thuốc & Vật tư y tế GĐ1 (docs/DECISIONS.md #146) — cùng lý do UNIT/PAYMENT_METHOD ở trên,
  // không có nguồn dữ liệu chính thức.
  'ACTIVE_INGREDIENT',
  // Nhóm dị ứng chéo (#338) — nhóm seed có mã cố định nguồn, mục phòng khám thêm tự sinh mã; web không cho nhập mã tay.
  'CROSS_ALLERGY_GROUP',
  'DRUG_GROUP',
  'DRUG_ROUTE',
  // "Phân nhóm VTYT" (#297) — danh mục mở của vật tư y tế, mã tự sinh.
  'SUPPLY_GROUP',
  // Mở rộng #151 — Dạng bào chế/Điều kiện bảo quản/Hãng sản xuất/Nước sản xuất/Vị trí lưu kho,
  // cùng lý do không có nguồn dữ liệu chính thức. Có thêm "thêm nhanh" ngay tại ô chọn trong form
  // Thêm/Sửa thuốc (`Combobox allowCreate`) — không chỉ quản lý qua trang danh mục riêng.
  'DOSAGE_FORM',
  'STORAGE_CONDITION',
  'MANUFACTURER',
  'COUNTRY_OF_ORIGIN',
  'STORAGE_LOCATION',
  // "Thời điểm dùng thuốc" (docs/DECISIONS.md #155) — cùng lý do không có nguồn dữ liệu chính thức
  // cho mã tự sinh khi admin thêm mục tuỳ biến ngoài 9 mục đã seed.
  'DRUG_USAGE_TIMING',
  // Cận lâm sàng GĐ1 (docs/DECISIONS.md #212) — Nhóm dịch vụ kỹ thuật / Mẫu bệnh phẩm, không có nguồn dữ liệu
  // chính thức nên mã tự sinh.
  'TECH_SERVICE_CATEGORY',
  'SPECIMEN_TYPE',
  'LAB_RESULT_UNIT',
  // "Cách sinh" (Tiền sử sinh, gói Nhi N1, #331) — mục thêm mới tự sinh mã; 3 mục seed giữ mã cố định.
  'BIRTH_DELIVERY_METHOD',
  // "Loại lịch hẹn" (#339) — mục thêm mới tự sinh mã; 5 mục seed giữ mã cố định.
  'APPOINTMENT_TYPE',
];

/**
 * Category có Mô tả + Trạng thái (Đang sử dụng/Ngưng sử dụng) ngay trong form Thêm/Sửa, không chỉ
 * qua action Xoá/Khôi phục — ban đầu chỉ UNIT (2026-08-26, #078), mở rộng sang "Chức danh"/"Học
 * hàm học vị" rồi "Hình thức thanh toán" (2026-08-27, yêu cầu chủ dự án). `description`/`isActive`
 * đã là cột dùng chung toàn bảng `reference_catalog` (không migration riêng) — chỉ cần bật hiển
 * thị/gửi field ở đây.
 */
const DESCRIPTION_STATUS_CATEGORIES: ReferenceCatalogCategory[] = [
  'UNIT',
  'ACADEMIC_TITLE',
  'STAFF_POSITION',
  'PAYMENT_METHOD',
  'INCOME_EXPENSE_TYPE',
];

/**
 * Nhóm tác dụng dược lý/Đường dùng/Dạng bào chế/Điều kiện bảo quản/Thời điểm dùng thuốc (Kho Thuốc
 * GĐ1, docs/DECISIONS.md #152/#153/#155) — 5 category có nguồn dữ liệu chính thức Bộ Y tế/BHYT,
 * hiện thêm 2 cột "Mã BYT"/"Tên đầy đủ chuẩn" trong bảng danh sách. CHỈ ĐỌC — không có ô nhập ở
 * form Thêm/Sửa vì seed luôn đồng bộ lại theo file nguồn (`docs/data/nhom-tac-dung-duoc-ly.md`/
 * `duong-dung-thuoc.md`/`dang-bao-che.md`/`dieu-kien-bao-quan.md`/`thoi-diem-dung-thuoc.md`) mỗi
 * lần chạy, sửa tay qua form sẽ bị ghi đè lại mà không rõ vì sao.
 */
const BYT_TAXONOMY_CATEGORIES: ReferenceCatalogCategory[] = [
  'DRUG_GROUP',
  'DRUG_ROUTE',
  'DOSAGE_FORM',
  'STORAGE_CONDITION',
  'DRUG_USAGE_TIMING',
];

/** Trong 5 category trên, các category này có cột "Mô tả/Ví dụ" ở file nguồn (nhom-tac-dung-
 * duoc-ly.md không có) — tách riêng khỏi DESCRIPTION_STATUS_CATEGORIES vì KHÔNG đi kèm cột/ô
 * "Trạng thái" trong form (các category này vẫn quản lý ẩn/hiện qua action Xoá/Khôi phục như cũ). */
const BYT_TAXONOMY_DESCRIPTION_CATEGORIES: ReferenceCatalogCategory[] = [
  'DRUG_ROUTE',
  'DOSAGE_FORM',
  'STORAGE_CONDITION',
  'DRUG_USAGE_TIMING',
];

/**
 * Category có "Mã BYT"/"Tên đầy đủ chuẩn"/"Mô tả" giống `BYT_TAXONOMY_CATEGORIES` NHƯNG không có
 * nguồn seed chính thức nào cần bảo vệ (không có file `docs/data/*.md` đồng bộ lại) — nên sửa
 * (Edit) TỰ DO được cả 3 trường này, khác `BYT_TAXONOMY_CATEGORIES` chỉ cho nhập lúc Tạo mới
 * (chốt 18/09/2026, chủ dự án yêu cầu trực tiếp qua AskUserQuestion, bắt đầu từ ACTIVE_INGREDIENT
 * — nếu sau này có category khác cùng cảnh thì thêm vào đây).
 */
const MANUAL_TAXONOMY_CATEGORIES: ReferenceCatalogCategory[] = ['ACTIVE_INGREDIENT'];

/**
 * `ICD10_ABBREVIATION` (docs/DECISIONS.md #206): `code` = từ viết tắt phải là ĐÚNG MỘT từ chữ/số. Bản
 * sao CHỦ ĐÍCH của `ICD10_ABBREVIATION_CODE_PATTERN` (`packages/shared`) — web chỉ `import type` từ
 * `@nexamed/shared` (hằng số giá trị thuần không bundle được qua `vite build`, xem #032); server vẫn là
 * nguồn kiểm tra chính thức (422 `REFERENCE_CATALOG_INVALID_ABBREVIATION`), ở đây chỉ để báo sớm.
 */
const ABBREVIATION_CODE_PATTERN = /^[\p{L}\p{N}]+$/u;

/** `TREATMENT_FORM` (#242 GĐ3): `code` = MÃ SỐ do Bộ Y tế ban hành (cổng đơn thuốc quốc gia chỉ nhận số). Bản sao chủ đích của quy tắc ở máy chủ, chỉ để báo sớm. */
const TREATMENT_FORM_CODE_PATTERN = /^\d{1,9}$/;

const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

interface ModalState {
  mode: 'create' | 'edit';
  item?: ReferenceCatalogItem;
}

/**
 * Bảng CRUD cho một category của `reference_catalog` — tách từ `ReferenceCatalogAdminPage.tsx`
 * cũ (bỏ tab bar/`useBreadcrumb`) để dùng làm nội dung cột phải trong trang "Danh mục"
 * (`.claude/docs/ui-guidelines.md` mục 10, `docs/DECISIONS.md` #039). Nhận `category` qua prop
 * thay vì tự quản lý state chuyển tab — mỗi category giờ là 1 mục riêng trong danh sách cấp 2.
 */
export function ReferenceCatalogPane({
  category,
  categoryLabel,
}: {
  category: ReferenceCatalogCategory;
  categoryLabel: string;
}) {
  const canManage = useHasPermission('reference_catalog', 'manage');
  const hideCode = AUTO_CODE_CATEGORIES.includes(category);
  // Cột "Mã BYT"/"Tên đầy đủ chuẩn" hiện cho cả 2 nhóm — chỉ khác nhau ở việc sửa được sau khi
  // tạo hay không (xem `MANUAL_TAXONOMY_CATEGORIES`), không khác gì ở việc HIỂN THỊ cột.
  // Hoạt chất (#338) theo mockup đã duyệt: bảng gọn Mã / Tên / ATC / Nhóm / Tên khác / Trạng thái — Mã BYT, Tên đầy đủ, Mô tả vẫn nhập được trong form Sửa.
  const compactIngredientTable = category === 'ACTIVE_INGREDIENT' || category === 'CROSS_ALLERGY_GROUP';
  const showBytColumns = !compactIngredientTable && (BYT_TAXONOMY_CATEGORIES.includes(category) || MANUAL_TAXONOMY_CATEGORIES.includes(category));
  const showDescriptionColumn =
    !compactIngredientTable &&
    (DESCRIPTION_STATUS_CATEGORIES.includes(category) ||
      BYT_TAXONOMY_DESCRIPTION_CATEGORIES.includes(category) ||
      MANUAL_TAXONOMY_CATEGORIES.includes(category));

  const [search, setSearch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<ReferenceCatalogItem | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const query = useReferenceCatalogQuery(category, includeInactive, { fresh: true });
  const createMutation = useCreateReferenceCatalogItemMutation(category);
  const updateMutation = useUpdateReferenceCatalogItemMutation(category);
  const deactivateMutation = useDeactivateReferenceCatalogItemMutation(category);
  const reactivateMutation = useReactivateReferenceCatalogItemMutation(category);

  const isAbbreviation = category === 'ICD10_ABBREVIATION';
  const isTreatmentForm = category === 'TREATMENT_FORM';
  // Hoạt chất (#338): thêm cột Mã ATC / Nhóm dị ứng chéo / Tên khác + lọc theo nhóm; Nhóm dị ứng chéo: chỉ Tên + Tên khác.
  const isIngredient = category === 'ACTIVE_INGREDIENT';
  const isCrossGroup = category === 'CROSS_ALLERGY_GROUP';
  const [groupFilter, setGroupFilter] = useState('');
  const groupsQuery = useReferenceCatalogQuery('CROSS_ALLERGY_GROUP', true, { enabled: isIngredient });
  const groupNameByCode = useMemo(() => new Map((groupsQuery.data?.items ?? []).map((g) => [g.code, g.name])), [groupsQuery.data]);
  const groupOptions = useMemo(() => (groupsQuery.data?.items ?? []).filter((g) => g.isActive).map((g) => ({ value: g.code, label: g.name })), [groupsQuery.data]);
  const [actionError, setActionError] = useState<string | null>(null);

  // Phát hiện người khác vừa sửa mục đang mở form Sửa (mẫu `useEditedRecordGuard`; lấy cả mục đã ẩn để tìm đúng bản ghi).
  const guard = useEditedRecordGuard({
    editing: modal?.mode === 'edit' ? modal.item : undefined,
    watchKey: `reference-catalog:${category}`,
    fetchLatest: (id) => fetchOneFromList(() => listReferenceCatalog(category, true), id),
    onFresh: (fresh) => setModal(fresh ? { mode: 'edit', item: fresh } : null),
    onReloaded: () => void query.refetch(),
  });

  /** Lỗi thao tác nhanh ở danh sách (Xoá/Khôi phục): xung đột phiên bản → báo rõ + tải lại danh sách; lỗi khác dùng câu thống nhất. */
  function handleActionError(err: unknown) {
    if (isConflictError(err)) {
      setActionError(ACTION_CONFLICT_MESSAGE);
      void query.refetch();
      return;
    }
    setActionError(describeSaveError(err));
  }

  const items = useMemo(() => {
    const all = query.data?.items ?? [];
    const q = search.trim().toLowerCase();
    const byGroup = isIngredient && groupFilter !== '' ? all.filter((i) => i.crossAllergyGroupCode === groupFilter) : all;
    if (q === '') return byGroup;
    return byGroup.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.code.toLowerCase().includes(q) ||
        (i.atcCode ?? '').toLowerCase().includes(q) ||
        i.altNames.some((n) => n.toLowerCase().includes(q)),
    );
  }, [query.data, search, groupFilter, isIngredient]);

  const itemIds = useMemo(() => items.map((i) => i.id), [items]);
  const rowSelection = useRowSelection(itemIds);

  return (
    <div className="flex h-full flex-col">
      {isTreatmentForm && (
        <p className="mb-3 text-sm text-slate-600">
          Danh mục dùng cho ô &quot;Hình thức điều trị&quot; của đơn thuốc loại C khi gửi liên thông lên cổng Đơn thuốc quốc gia. Mã là MÃ SỐ do Bộ Y tế ban hành (ví dụ 1, 2, 3); nhập đúng mã số theo danh mục chính thức,
          cổng sẽ từ chối đơn nếu mã không có trong danh mục của họ.
        </p>
      )}
      {category === 'PRICE_TYPE' && (
        <p className="mb-3 text-sm text-slate-600">
          Chỉ áp dụng cho <span className="font-semibold text-slate-800">Dịch vụ khám</span> (lễ tân chọn lúc Tiếp nhận). Dịch vụ kỹ thuật, thuốc và vật tư dùng một giá gốc; khuyến mại có thời hạn đặt ở Bảng giá. Loại giá
          đánh dấu &quot;Mặc định&quot; được Tiếp nhận chọn sẵn.
        </p>
      )}
      {isAbbreviation && (
        <p className="mb-3 text-sm text-slate-600">
          Từ điển dùng khi bác sĩ gõ ô &quot;Chẩn đoán&quot; ở màn khám để gợi ý mã ICD-10: mỗi từ viết tắt được đổi thành cách viết đầy đủ trước khi
          tra mã. Chỉ đổi chữ thành chữ — mã vẫn lấy từ danh mục Bộ Y tế và bác sĩ tự bấm chọn, hệ thống không tự gán mã.
        </p>
      )}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="relative w-64">
            <MagnifyingGlass size={15} weight="regular" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isAbbreviation ? 'Tìm theo từ viết tắt hoặc nội dung...' : isIngredient ? 'Tìm theo tên, tên khác, mã ATC…' : 'Tìm theo mã hoặc tên...'}
              className={`${inputClassName} pl-8`}
            />
          </div>
          {isIngredient && (
            <div className="w-64">
              <Combobox
                id="rc-group-filter"
                value={groupFilter}
                onChange={setGroupFilter}
                placeholder="Nhóm dị ứng chéo: Tất cả"
                options={[{ value: '', label: 'Nhóm dị ứng chéo: Tất cả' }, ...groupOptions]}
              />
            </div>
          )}
          {canManage && (
            <label className="flex items-center gap-1.5 text-sm text-slate-600">
              <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} />
              Hiện cả mục đã ẩn
            </label>
          )}
        </div>
        {canManage && (
          <div className="flex items-center gap-2.5">
            {isIngredient && (
              <Button type="button" variant="secondary" onClick={() => setImportOpen(true)}>
                <UploadSimple size={15} weight="bold" aria-hidden="true" />
                Nhập Excel
              </Button>
            )}
            <Button type="button" onClick={() => setModal({ mode: 'create' })}>
              <Plus size={16} weight="bold" aria-hidden="true" />
              {isIngredient ? 'Thêm hoạt chất' : isCrossGroup ? 'Thêm nhóm' : 'Thêm mới'}
            </Button>
          </div>
        )}
      </div>

      {actionError && <ErrorBanner message={actionError} />}
      {query.isError && <ErrorBanner message="Không tải được danh mục." onRetry={() => query.refetch()} />}

      {query.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {query.isSuccess && items.length === 0 && (
        <EmptyState icon={MagnifyingGlass} title="Không tìm thấy mục nào" description="Thử từ khoá khác hoặc bỏ bộ lọc tìm kiếm." />
      )}

      {/* Danh sách có thể dài (đơn vị/loại khám/hồ sơ nhân sự...) — bọc riêng vùng cuộn dọc
          (min-h-0 + overflow-y-auto) thay vì để bảng tự giãn theo nội dung rồi kéo cả trang cuộn
          theo (tiêu đề cột sẽ trôi mất). Tiêu đề cột dính (sticky) để vẫn thấy khi cuộn sâu — cùng
          mẫu đã dùng ở `AllergenPane.tsx` (.claude/docs/ui-guidelines.md mục 9g). */}
      {query.isSuccess && items.length > 0 && (
        <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="scroll-hover h-full overflow-y-auto">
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
                  {!isCrossGroup && <th className={`${isAbbreviation ? 'w-36' : 'w-24'} px-4 py-2.5 text-center`}>{isAbbreviation ? 'Từ viết tắt' : 'Mã'}</th>}
                  {showBytColumns && <th className="w-24 px-4 py-2.5 text-center">Mã BYT</th>}
                  <th className="px-4 py-2.5 text-left">{isAbbreviation ? 'Viết đầy đủ' : isIngredient ? 'Tên hoạt chất' : isCrossGroup ? 'Tên nhóm' : 'Tên hiển thị'}</th>
                  {isIngredient && <th className="w-28 px-4 py-2.5 text-center">Mã ATC</th>}
                  {isIngredient && <th className="px-4 py-2.5 text-left">Nhóm dị ứng chéo</th>}
                  {(isIngredient || isCrossGroup) && <th className="px-4 py-2.5 text-left">Tên khác</th>}
                  {compactIngredientTable && <th className="w-32 px-4 py-2.5 text-center">Trạng thái</th>}
                  {showBytColumns && <th className="px-4 py-2.5 text-left">Tên đầy đủ chuẩn</th>}
                  {category === 'EXAM_TYPE' && <th className="w-32 px-4 py-2.5 text-center">Đơn giá</th>}
                  {category === 'SPECIMEN_TYPE' && <th className="w-40 px-4 py-2.5 text-center">Màu nắp ống</th>}
                  {category === 'TECH_SERVICE_CATEGORY' && <th className="w-28 px-4 py-2.5 text-center">Viết tắt</th>}
                  {category === 'INCOME_EXPENSE_TYPE' && <th className="w-28 px-4 py-2.5 text-center">Loại</th>}
                  {category === 'PRICE_TYPE' && <th className="w-32 px-4 py-2.5 text-center">Mặc định</th>}
                  {showDescriptionColumn && <th className="px-4 py-2.5 text-left">Mô tả</th>}
                  {DESCRIPTION_STATUS_CATEGORIES.includes(category) && <th className="w-32 px-4 py-2.5 text-center">Trạng thái</th>}
                  {!compactIngredientTable && <th className="w-24 px-4 py-2.5 text-center">Thứ tự</th>}
                  {canManage && <th className="w-32 px-4 py-2.5 text-center">Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className={`border-b border-slate-200 last:border-0 ${item.isActive ? '' : 'opacity-50'}`}>
                    <td className="px-4 py-2 text-center">
                      <SelectionCheckbox checked={rowSelection.isSelected(item.id)} onChange={() => rowSelection.toggle(item.id)} ariaLabel={`Chọn ${item.name}`} />
                    </td>
                    {!isCrossGroup && <td className="px-4 py-2 text-center text-sm font-semibold text-slate-800">{item.code}</td>}
                    {showBytColumns && <td className="px-4 py-2 text-center font-medium text-slate-600">{item.bytCode ?? '—'}</td>}
                    <td className="px-4 py-2 text-left font-medium text-slate-900">
                      {item.name}
                      {/* Category có cột "Trạng thái" riêng (Đang sử dụng/Ngưng sử dụng) — badge "Đã ẩn" ở đây sẽ trùng lặp thông tin. */}
                      {!item.isActive && !DESCRIPTION_STATUS_CATEGORIES.includes(category) && !compactIngredientTable && (
                        <span className="ml-2">
                          <StatusBadge tone="neutral">Đã ẩn</StatusBadge>
                        </span>
                      )}
                    </td>
                    {isIngredient && <td className="px-4 py-2 text-center font-medium text-slate-700">{item.atcCode ?? '—'}</td>}
                    {isIngredient && (
                      <td className="px-4 py-2 text-left text-slate-700">
                        {item.crossAllergyGroupCode ? (groupNameByCode.get(item.crossAllergyGroupCode) ?? item.crossAllergyGroupCode) : <span className="text-slate-400">—</span>}
                      </td>
                    )}
                    {(isIngredient || isCrossGroup) && (
                      <td className="max-w-xs truncate px-4 py-2 text-left text-slate-600" title={item.altNames.join(', ') || undefined}>
                        {item.altNames.length > 0 ? item.altNames.join(', ') : <span className="text-slate-400">—</span>}
                      </td>
                    )}
                    {compactIngredientTable && (
                      <td className="px-4 py-2 text-center">
                        <StatusBadge tone={item.isActive ? 'success' : 'neutral'}>{item.isActive ? 'Đang dùng' : 'Đã ẩn'}</StatusBadge>
                      </td>
                    )}
                    {showBytColumns && (
                      <td className="max-w-xs truncate px-4 py-2 text-left text-slate-600" title={item.fullName ?? undefined}>
                        {item.fullName ?? '—'}
                      </td>
                    )}
                    {category === 'SPECIMEN_TYPE' && (
                      <td className="px-4 py-2 text-center">
                        {item.capColor ? (
                          <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-slate-700">
                            <CapColorDot color={item.capColor} size={14} />
                            {CAP_COLOR_META[item.capColor].label}
                          </span>
                        ) : (
                          <span className="text-slate-400">Chưa khai</span>
                        )}
                      </td>
                    )}
                    {category === 'TECH_SERVICE_CATEGORY' && <td className="px-4 py-2 text-center font-semibold text-slate-800">{item.abbreviation ?? <span className="font-medium text-slate-400">—</span>}</td>}
                    {category === 'EXAM_TYPE' && (
                      <td className="px-4 py-2 text-center font-medium text-slate-600">
                        {item.prices && item.prices.length > 0 ? (
                          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[12px] font-semibold text-blue-700">{item.prices.length} mức giá</span>
                        ) : (
                          <span className="text-slate-400">Chưa có giá</span>
                        )}
                      </td>
                    )}
                    {category === 'INCOME_EXPENSE_TYPE' && (
                      <td className="px-4 py-2 text-center">
                        {item.direction == null ? (
                          <StatusBadge tone="neutral">Hệ thống</StatusBadge>
                        ) : (
                          <StatusBadge tone={item.direction === 'INCOME' ? 'success' : 'warning'}>
                            {item.direction === 'INCOME' ? 'Thu tiền' : 'Chi tiền'}
                          </StatusBadge>
                        )}
                      </td>
                    )}
                    {category === 'PRICE_TYPE' && (
                      <td className="px-4 py-2 text-center">{item.isDefault ? <StatusBadge tone="info">Mặc định</StatusBadge> : <span className="text-slate-400">—</span>}</td>
                    )}
                    {showDescriptionColumn && (
                      <td className="max-w-xs truncate px-4 py-2 text-left font-medium text-slate-600" title={item.description ?? undefined}>
                        {item.description ?? '—'}
                      </td>
                    )}
                    {DESCRIPTION_STATUS_CATEGORIES.includes(category) && (
                      <td className="px-4 py-2 text-center">
                        <StatusBadge tone={item.isActive ? 'success' : 'neutral'}>{item.isActive ? 'Đang sử dụng' : 'Ngưng sử dụng'}</StatusBadge>
                      </td>
                    )}
                    {!compactIngredientTable && <td className="px-4 py-2 text-center text-slate-500">{item.sortOrder}</td>}
                    {canManage && (
                      <td className="px-4 py-2 text-center">
                        {item.isActive ? (
                          <div className="flex items-center justify-center gap-1.5">
                            <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => setModal({ mode: 'edit', item })} />
                            {/* Dòng hệ thống của Loại thu chi (không có chiều) không ẩn được — máy chủ cũng chặn. */}
                            {!(category === 'INCOME_EXPENSE_TYPE' && item.direction == null) && (
                              <RowActionButton icon={Trash} label="Xoá" tone="danger" onClick={() => setDeactivateTarget(item)} />
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center justify-center">
                            <RowActionButton icon={ArrowCounterClockwise} label="Khôi phục" tone="primary" onClick={() => {
                                setActionError(null);
                                reactivateMutation.mutate({ id: item.id, version: item.version }, { onError: handleActionError });
                              }}
                            />
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <SelectionToolbar count={rowSelection.selectedCount} onClear={rowSelection.clear} />

      {importOpen && isIngredient && <ActiveIngredientImportDialog onClose={() => setImportOpen(false)} />}

      {modal && category === 'EXAM_TYPE' && (
        <ExamTypeFormModal
          key={modal.item ? `${modal.item.id}:${modal.item.version}` : 'new'}
          stale={guard.stale}
          onReload={guard.reload}
          mode={modal.mode}
          item={modal.item}
          submitting={createMutation.isPending || updateMutation.isPending}
          onCancel={() => setModal(null)}
          onSubmit={async (dto) => {
            // "Lưu và nhập tiếp" (.claude/docs/ui-guidelines.md mục 4.7) — quyết định đóng modal
            // hay giữ nguyên để nhập tiếp thuộc về form con (nó await Promise này), nơi này CHỈ lo
            // gửi request, không tự đóng modal nữa.
            if (modal.mode === 'create') {
              await createMutation.mutateAsync({ category, ...dto });
            } else if (modal.item) {
              await updateMutation.mutateAsync({ id: modal.item.id, body: { ...dto, version: modal.item.version } });
            }
          }}
        />
      )}

      {modal && category !== 'EXAM_TYPE' && (
        <ItemFormModal
          key={modal.item ? `${modal.item.id}:${modal.item.version}` : 'new'}
          stale={guard.stale}
          onReload={guard.reload}
          category={category}
          categoryLabel={categoryLabel}
          hideCode={hideCode}
          groupOptions={groupOptions}
          otherDefaultName={(query.data?.items ?? []).find((i) => i.isDefault && i.id !== modal.item?.id)?.name}
          mode={modal.mode}
          item={modal.item}
          submitting={createMutation.isPending || updateMutation.isPending}
          onCancel={() => setModal(null)}
          onSubmit={async (dto) => {
            if (modal.mode === 'create') {
              await createMutation.mutateAsync({ category, ...dto, capColor: dto.capColor ?? undefined, abbreviation: dto.abbreviation ?? undefined, atcCode: dto.atcCode ?? undefined, crossAllergyGroupCode: dto.crossAllergyGroupCode ?? undefined });
            } else if (modal.item) {
              await updateMutation.mutateAsync({ id: modal.item.id, body: { ...dto, version: modal.item.version } });
            }
          }}
        />
      )}

      {deactivateTarget && (
        <ConfirmDialog
          icon={Trash}
          tone="danger"
          title="Xoá khỏi danh mục"
          rows={[{ label: 'Mục', value: deactivateTarget.name }]}
          note="Hồ sơ cũ không đổi"
          onClose={() => setDeactivateTarget(null)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setDeactivateTarget(null)}>
                Huỷ
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={deactivateMutation.isPending}
                onClick={() => {
                  setActionError(null);
                  deactivateMutation.mutate(
                    { id: deactivateTarget.id, version: deactivateTarget.version },
                    {
                      onSuccess: () => setDeactivateTarget(null),
                      onError: (err) => {
                        handleActionError(err);
                        setDeactivateTarget(null);
                      },
                    },
                  );
                }}
              >
                Xoá
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}

function ItemFormModal({
  category,
  categoryLabel,
  hideCode,
  groupOptions,
  otherDefaultName,
  mode,
  item,
  submitting,
  stale,
  onReload,
  onCancel,
  onSubmit,
}: {
  category: ReferenceCatalogCategory;
  categoryLabel: string;
  /** Ẩn hẳn ô "Mã" — server tự sinh (mở rộng ADM-01, 2026-08-20), xem `AUTO_CODE_CATEGORIES`. */
  hideCode: boolean;
  /** Nhóm dị ứng chéo đang dùng (chỉ category ACTIVE_INGREDIENT chọn) — #338. */
  groupOptions: { value: string; label: string }[];
  /** Tên Loại giá đang là mặc định của phòng khám (nếu có, không tính mục đang sửa) — để câu giải thích ô "Đặt làm mặc định" nêu đúng mục sẽ thôi làm mặc định. */
  otherDefaultName?: string;
  mode: 'create' | 'edit';
  item?: ReferenceCatalogItem;
  submitting: boolean;
  /** Người khác vừa lưu bản mới của mục này (phát hiện lúc form đang mở) — khoá nút Lưu tới khi tải lại. */
  stale: boolean;
  onReload: () => void | Promise<void>;
  onCancel: () => void;
  /** Trả `Promise` — `handleSubmit`/`handleSaveAndContinue` await để biết lưu xong mới đóng modal
   * hoặc làm trống form (`.claude/docs/ui-guidelines.md` mục 4.7). */
  onSubmit: (dto: {
    code?: string;
    name: string;
    sortOrder: number;
    deactivatesAccount?: boolean;
    countsAsCash?: boolean;
    description?: string;
    bytCode?: string;
    fullName?: string;
    /** Màu nắp ống (SPECIMEN_TYPE) / viết tắt in trên tem (TECH_SERVICE_CATEGORY) — `null` khi SỬA để xoá giá trị đã đặt (docs/DECISIONS.md #220). */
    capColor?: SpecimenCapColor | null;
    abbreviation?: string | null;
    direction?: ReferenceCatalogDirection;
    /** Chỉ Loại giá dịch vụ (PRICE_TYPE) — docs/DECISIONS.md #268. */
    isDefault?: boolean;
    /** #338 — `null` khi SỬA để xoá giá trị đã đặt. */
    atcCode?: string | null;
    crossAllergyGroupCode?: string | null;
    altNames?: string[];
    isActive?: boolean;
  }) => Promise<void>;
}) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState(item?.code ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const [sortOrder, setSortOrder] = useState(item?.sortOrder ?? 0);
  const [deactivatesAccount, setDeactivatesAccount] = useState(item?.deactivatesAccount ?? false);
  const [countsAsCash, setCountsAsCash] = useState(item?.countsAsCash ?? false);
  const [description, setDescription] = useState(item?.description ?? '');
  const [bytCode, setBytCode] = useState(item?.bytCode ?? '');
  const [fullName, setFullName] = useState(item?.fullName ?? '');
  const [capColor, setCapColor] = useState<SpecimenCapColor | ''>(item?.capColor ?? '');
  const [abbreviation, setAbbreviation] = useState(item?.abbreviation ?? '');
  const [direction, setDirection] = useState<ReferenceCatalogDirection>(item?.direction ?? 'EXPENSE');
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [isDefault, setIsDefault] = useState(item?.isDefault ?? false);
  const [atcCode, setAtcCode] = useState(item?.atcCode ?? '');
  const [groupCode, setGroupCode] = useState(item?.crossAllergyGroupCode ?? '');
  const [altNames, setAltNames] = useState<string[]>(item?.altNames ?? []);
  const { flashVisible, triggerFlash } = useSaveFlash();
  // Lỗi lưu hiện inline trong form (trùng mã, sai định dạng, xung đột phiên bản...) qua `RecordFormNotice`.
  const { saveError: rawSaveError, run } = useSaveAttempt();
  // Mở rộng ADM-01 — chỉ EMPLOYMENT_STATUS có ý nghĩa với deactivatesAccount.
  const isEmploymentStatus = category === 'EMPLOYMENT_STATUS';
  // "Chốt ca" (2026-09-03) — chỉ PAYMENT_METHOD có ý nghĩa với countsAsCash.
  const isPaymentMethod = category === 'PAYMENT_METHOD';
  // Loại giá dịch vụ mặc định (docs/DECISIONS.md #268) — chỉ PRICE_TYPE có ô "Đặt làm mặc định".
  const isPriceType = category === 'PRICE_TYPE';
  // "Đơn vị tính" (2026-08-26) — chỉ category này đổi nhãn trường Tên.
  const isUnit = category === 'UNIT';
  // "Loại thu chi" (2026-09-05) — chỉ category này có "Loại" (Chi tiền/Thu tiền).
  const isIncomeExpenseType = category === 'INCOME_EXPENSE_TYPE';
  // Dòng hệ thống (không có chiều thu/chi, vd. "Tạm ứng bệnh nhân"): mã do hệ thống tự gắn khi lập phiếu — KHÔNG gán chiều ở đây, nếu không dòng này lọt vào form lập phiếu tay.
  const isSystemIncomeExpense = isIncomeExpenseType && mode === 'edit' && item?.direction == null;
  // Lấy mẫu xét nghiệm có tem mã vạch (docs/DECISIONS.md #220): Mẫu bệnh phẩm có "Màu nắp ống", Nhóm dịch vụ có "Viết tắt" in trên tem.
  const isSpecimenType = category === 'SPECIMEN_TYPE';
  const isTechCategory = category === 'TECH_SERVICE_CATEGORY';
  // Mô tả + Trạng thái ngay trong form — UNIT (#078) + "Chức danh"/"Học hàm học vị" (2026-08-27).
  const hasDescriptionAndStatus = DESCRIPTION_STATUS_CATEGORIES.includes(category);
  // "Mã BYT"/"Tên đầy đủ chuẩn"/"Mô tả" CHỈ nhập được lúc TẠO MỚI cho 5 category "chuẩn BYT" (mục
  // do clinic_admin tự thêm ngoài file nguồn BYT, đảo ngược một phần #152/#153, chốt 17/09/2026) —
  // sửa (mode==='edit') vẫn giữ nguyên chỉ 2 trường Tên/Thứ tự như trước, không đổi.
  const isBytTaxonomyCreate = mode === 'create' && BYT_TAXONOMY_CATEGORIES.includes(category);
  // Category không có nguồn seed cần bảo vệ (MANUAL_TAXONOMY_CATEGORIES, chốt 18/09/2026) — cho
  // nhập/sửa 3 trường này TỰ DO cả lúc Tạo mới lẫn Sửa, không giới hạn theo `mode` như trên.
  const isManualTaxonomy = MANUAL_TAXONOMY_CATEGORIES.includes(category);
  const showBytFields = isBytTaxonomyCreate || isManualTaxonomy;
  // "Từ viết tắt chẩn đoán" (#206) — `code` là TỪ viết tắt, bắt buộc đúng MỘT từ chữ/số.
  const isAbbreviation = category === 'ICD10_ABBREVIATION';
  const isTreatmentForm = category === 'TREATMENT_FORM';
  // Hoạt chất / Nhóm dị ứng chéo (#338). Mã ATC KHÔNG bắt buộc — chỉ kiểm định dạng khi có nhập.
  const isIngredient = category === 'ACTIVE_INGREDIENT';
  const isCrossGroup = category === 'CROSS_ALLERGY_GROUP';
  const atcInvalid = isIngredient && atcCode.trim() !== '' && !/^[A-Za-z][0-9]{2}[A-Za-z]{2}[0-9]{2}$/.test(atcCode.trim());
  const treatmentFormCodeInvalid = isTreatmentForm && code.trim() !== '' && !TREATMENT_FORM_CODE_PATTERN.test(code.trim());
  const abbreviationFormatInvalid = isAbbreviation && code.trim() !== '' && !ABBREVIATION_CODE_PATTERN.test(code.trim());
  const isInvalid = (!hideCode && code.trim() === '') || name.trim() === '' || abbreviationFormatInvalid || treatmentFormCodeInvalid || atcInvalid || stale;
  // Từ viết tắt trùng mã có câu riêng (mục có thể đang bị ẩn) thay câu chung của server.
  const saveError =
    rawSaveError && isAbbreviation && rawSaveError.code === 'REFERENCE_CATALOG_DUPLICATE_CODE'
      ? { ...rawSaveError, message: 'Từ viết tắt này đã có (có thể đang bị ẩn — bật "Hiện cả mục đã ẩn" để khôi phục).' }
      : rawSaveError;

  function buildDto() {
    return {
      code: hideCode ? undefined : code.trim(),
      name: name.trim(),
      sortOrder,
      deactivatesAccount: isEmploymentStatus ? deactivatesAccount : undefined,
      countsAsCash: isPaymentMethod ? countsAsCash : undefined,
      description: (hasDescriptionAndStatus || showBytFields) && description.trim() !== '' ? description.trim() : undefined,
      bytCode: showBytFields && bytCode.trim() !== '' ? bytCode.trim() : undefined,
      fullName: showBytFields && fullName.trim() !== '' ? fullName.trim() : undefined,
      capColor: isSpecimenType ? (capColor !== '' ? capColor : mode === 'edit' ? null : undefined) : undefined,
      abbreviation: isTechCategory ? (abbreviation.trim() !== '' ? abbreviation.trim() : mode === 'edit' ? null : undefined) : undefined,
      direction: isIncomeExpenseType && !isSystemIncomeExpense ? direction : undefined,
      isDefault: isPriceType ? isDefault : undefined,
      atcCode: isIngredient ? (atcCode.trim() !== '' ? atcCode.trim().toUpperCase() : mode === 'edit' ? null : undefined) : undefined,
      crossAllergyGroupCode: isIngredient ? (groupCode !== '' ? groupCode : mode === 'edit' ? null : undefined) : undefined,
      altNames: isIngredient || isCrossGroup ? altNames : undefined,
      isActive: hasDescriptionAndStatus ? isActive : undefined,
    };
  }

  /** Làm trống lại về đúng trạng thái "Thêm mới" ban đầu — chỉ gọi sau khi lưu thành công, để nhập
   * tiếp mục khác không phải mở lại modal (`.claude/docs/ui-guidelines.md` mục 4.7). Giữ nguyên
   * `sortOrder` (thường tăng dần liên tiếp khi thêm hàng loạt, không cần gõ lại mỗi lần). */
  function resetForNextEntry() {
    setCode('');
    setName('');
    setDeactivatesAccount(false);
    setCountsAsCash(false);
    setDescription('');
    setBytCode('');
    setFullName('');
    setCapColor('');
    setAbbreviation('');
    setDirection('EXPENSE');
    setIsDefault(false);
    setAtcCode('');
    setGroupCode('');
    setAltNames([]);
    setIsActive(true);
    nameInputRef.current?.focus();
  }

  // Bọc `<form>` để Enter trong ô nhập tự submit (chuẩn HTML, không cần tự bắt phím) — mọi form
  // Thêm/Sửa trong app PHẢI theo mẫu này (`.claude/docs/ui-guidelines.md` mục 4.4, bắt buộc từ
  // 2026-08-21, phản hồi thật: trước đây chỉ bấm chuột được, không bấm Enter được).
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isInvalid) return;
    if (await run(() => onSubmit(buildDto()))) onCancel();
  }

  // "Lưu và nhập tiếp" (mục 4.7) — nút `type="button"` RIÊNG, không phải submit thứ hai của cùng
  // `<form>`, để KHÔNG đụng tới nút submit mặc định mà Enter kích hoạt (vẫn là "Lưu" ở trên, hành
  // vi Enter giữ nguyên như trước — chỉ chuột mới bấm được nút này).
  async function handleSaveAndContinue() {
    if (isInvalid) return;
    if (!(await run(() => onSubmit(buildDto())))) return;
    resetForNextEntry();
    triggerFlash();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <form className="w-full max-w-xl rounded-lg bg-white p-5 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader
          icon={ListBullets}
          title={isIngredient ? (mode === 'create' ? 'Thêm hoạt chất' : 'Sửa hoạt chất') : isCrossGroup ? (mode === 'create' ? 'Thêm nhóm dị ứng chéo' : 'Sửa nhóm dị ứng chéo') : mode === 'create' ? 'Thêm mục mới' : 'Sửa mục'}
          subtitle={`Danh mục: ${categoryLabel}`}
          onClose={onCancel}
        />

        <SaveFlashBanner visible={flashVisible} />

        {/* Bố cục lưới ngang bắt buộc cho mọi form (.claude/docs/ui-guidelines.md mục 4.1) — không
            xếp từng trường thành 1 cột dọc đơn điệu. */}
        <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {!hideCode && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="rc-code" className="text-sm font-semibold text-slate-800">
                {isAbbreviation ? 'Từ viết tắt' : isTreatmentForm ? 'Mã số (theo Bộ Y tế)' : 'Mã'} <span className="text-rose-500">*</span>
              </label>
              <input
                id="rc-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={isAbbreviation ? 'VD: THA' : isTreatmentForm ? 'VD: 1' : undefined}
                inputMode={isTreatmentForm ? 'numeric' : undefined}
                aria-invalid={abbreviationFormatInvalid || treatmentFormCodeInvalid}
                className={inputClassName}
              />
              {isTreatmentForm && (
                <p className={`text-xs ${treatmentFormCodeInvalid ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>Chỉ gồm chữ số (tối đa 9 chữ số), đúng mã trong danh mục của Bộ Y tế.</p>
              )}
              {isAbbreviation && (
                <p className={`text-xs ${abbreviationFormatInvalid ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>
                  Một từ, chỉ chữ hoặc số (không khoảng trắng, dấu chấm, gạch nối). Không phân biệt hoa/thường.
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="rc-name" className="text-sm font-semibold text-slate-800">
              {isUnit ? 'Tên đơn vị' : isAbbreviation ? 'Viết đầy đủ' : isIngredient ? 'Tên hoạt chất' : isCrossGroup ? 'Tên nhóm' : 'Tên hiển thị'} <span className="text-rose-500">*</span>
            </label>
            <input
              id="rc-name"
              ref={nameInputRef}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isAbbreviation ? 'VD: tăng huyết áp' : undefined}
              className={inputClassName}
            />
          </div>

          {isIngredient && (
            <>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="rc-atc" className="text-sm font-semibold text-slate-800">
                  Mã ATC
                </label>
                <input
                  id="rc-atc"
                  value={atcCode}
                  maxLength={7}
                  onChange={(e) => setAtcCode(e.target.value.toUpperCase())}
                  placeholder="VD: J01CA04"
                  aria-invalid={atcInvalid}
                  className={inputClassName}
                />
                <p className={`text-xs ${atcInvalid ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>Không bắt buộc. 7 ký tự, ví dụ J01CA04.</p>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="rc-group" className="text-sm font-semibold text-slate-800">
                  Nhóm dị ứng chéo
                </label>
                <Combobox
                  id="rc-group"
                  value={groupCode}
                  onChange={setGroupCode}
                  placeholder="Không có"
                  options={[{ value: '', label: 'Không có' }, ...withLegacyValueOption(groupOptions, groupCode)]}
                />
                <p className="text-xs text-slate-500">Dị ứng một chất trong nhóm sẽ báo cả nhóm.</p>
              </div>
            </>
          )}

          {(isIngredient || isCrossGroup) && (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label htmlFor="rc-alt-names" className="text-sm font-semibold text-slate-800">
                Tên khác
              </label>
              <TagInput id="rc-alt-names" values={altNames} onChange={setAltNames} />
              <p className="text-xs text-slate-500">{isIngredient ? 'Tên gọi khác của cùng hoạt chất, dùng để khớp dị nguyên.' : 'Tên gọi khác của nhóm (ví dụ tên tiếng Anh), dùng để khớp dị nguyên.'}</p>
            </div>
          )}

          {isSpecimenType && (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <span id="rc-cap-color-label" className="text-sm font-semibold text-slate-800">
                Màu nắp ống <span className="font-normal text-slate-500">(hiện ở màn lấy mẫu và trên tem khổ lớn)</span>
              </span>
              {/* Danh sách ngắn → thẻ chọn hiện sẵn, không dùng dropdown (ui-guidelines mục 12). */}
              <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="rc-cap-color-label">
                {CAP_COLOR_ORDER.map((color) => {
                  const selected = capColor === color;
                  return (
                    <button
                      key={color}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setCapColor(selected ? '' : color)}
                      className={`flex items-center gap-2.5 rounded-md border px-3 py-2 text-left text-sm font-semibold ${selected ? 'border-brand-teal bg-brand-teal text-white' : 'border-slate-300 bg-white text-slate-900 hover:border-blue-400 hover:bg-brand-teal-tint'}`}
                    >
                      <CapColorDot color={color} size={16} />
                      {CAP_COLOR_META[color].name}
                    </button>
                  );
                })}
              </div>
              <p className="text-[13px] text-slate-500">Xét nghiệm cùng phiếu và cùng mẫu bệnh phẩm được gộp vào 1 ống. Màu chỉ để nhận biết, không ảnh hưởng cách gộp. Bấm lại màu đang chọn để bỏ.</p>
            </div>
          )}

          {isTechCategory && (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label htmlFor="rc-abbreviation" className="text-sm font-semibold text-slate-800">
                Viết tắt (in trên tem ống mẫu)
              </label>
              <input
                id="rc-abbreviation"
                value={abbreviation}
                maxLength={4}
                onChange={(e) => setAbbreviation(e.target.value)}
                placeholder="VD: HH, SH"
                className={inputClassName}
              />
              <p className="text-[13px] text-slate-500">Tối đa 4 ký tự. Ống có xét nghiệm của nhiều nhóm in nối nhau, ví dụ &quot;HH/SH&quot;.</p>
            </div>
          )}

          {isIncomeExpenseType && !isSystemIncomeExpense && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="rc-direction" className="text-sm font-semibold text-slate-800">
                Loại <span className="text-rose-500">*</span>
              </label>
              <Combobox
                id="rc-direction"
                value={direction}
                onChange={(v) => setDirection(v as ReferenceCatalogDirection)}
                options={[
                  { value: 'EXPENSE', label: 'Chi tiền' },
                  { value: 'INCOME', label: 'Thu tiền' },
                ]}
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="rc-sort-order" className="text-sm font-semibold text-slate-800">
              Thứ tự hiển thị
            </label>
            <input
              id="rc-sort-order"
              type="number"
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value))}
              className={inputClassName}
            />
          </div>

          {hasDescriptionAndStatus && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="rc-is-active" className="text-sm font-semibold text-slate-800">
                Trạng thái
              </label>
              <Combobox
                id="rc-is-active"
                value={isActive ? '1' : '0'}
                onChange={(v) => setIsActive(v === '1')}
                options={[
                  { value: '1', label: 'Đang sử dụng' },
                  { value: '0', label: 'Ngưng sử dụng' },
                ]}
              />
            </div>
          )}

          {showBytFields && (
            <>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="rc-byt-code" className="text-sm font-semibold text-slate-800">
                  Mã BYT
                </label>
                <input id="rc-byt-code" value={bytCode} onChange={(e) => setBytCode(e.target.value)} className={inputClassName} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="rc-full-name" className="text-sm font-semibold text-slate-800">
                  Tên đầy đủ chuẩn
                </label>
                <input id="rc-full-name" value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClassName} />
              </div>
            </>
          )}

          {(hasDescriptionAndStatus || showBytFields) && (
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label htmlFor="rc-description" className="text-sm font-semibold text-slate-800">
                Mô tả
              </label>
              <textarea
                id="rc-description"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputClassName}
              />
            </div>
          )}

          {isEmploymentStatus && (
            <label className="flex items-start gap-2 text-sm font-semibold text-slate-800 sm:col-span-2">
              <input
                type="checkbox"
                checked={deactivatesAccount}
                onChange={(e) => setDeactivatesAccount(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                Tự động vô hiệu hoá tài khoản khi chọn trạng thái này
                <span className="mt-0.5 block text-xs font-normal text-slate-500">
                  Ví dụ &quot;Nghỉ việc&quot; — tài khoản gán trạng thái này sẽ tự chuyển sang &quot;Vô hiệu hoá&quot;, không đăng nhập được nữa.
                </span>
              </span>
            </label>
          )}

          {isPaymentMethod && (
            <label className="flex items-start gap-2 text-sm font-semibold text-slate-800 sm:col-span-2">
              <input type="checkbox" checked={countsAsCash} onChange={(e) => setCountsAsCash(e.target.checked)} className="mt-0.5" />
              <span>
                Tính là tiền mặt
                <span className="mt-0.5 block text-xs font-normal text-slate-500">
                  Gộp vào đối soát đếm két khi Chốt ca. Ví dụ &quot;Tiền mặt&quot; — bật; &quot;Chuyển khoản&quot;/&quot;Quẹt thẻ&quot; — tắt.
                </span>
              </span>
            </label>
          )}

          {isPriceType && (
            <label className="flex items-start gap-2 text-sm font-semibold text-slate-800 sm:col-span-2">
              <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="mt-0.5" />
              <span>
                Đặt làm mặc định
                <span className="mt-0.5 block text-xs font-normal text-slate-500">
                  Tiếp nhận tự chọn sẵn mức này. Chỉ một Loại giá được đặt mặc định
                  {isDefault && otherDefaultName ? (
                    <>
                      {' '}
                      — đặt mục này thì <span className="font-semibold text-slate-700">{otherDefaultName}</span> thôi làm mặc định.
                    </>
                  ) : (
                    '.'
                  )}
                </span>
              </span>
            </label>
          )}
        </div>

        <div className="mb-4">
          <RecordFormNotice stale={stale} saveError={saveError} onReload={mode === 'edit' ? onReload : undefined} />
        </div>

        <div className="flex justify-end gap-2">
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
