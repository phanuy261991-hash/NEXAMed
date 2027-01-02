import { Fragment, useEffect, useMemo, useState } from 'react';
import { makeDraftId as makeKey } from '../../shared/make-draft-id';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Copy, MagnifyingGlass, PencilSimple, Plus, Warning } from '@phosphor-icons/react';
import type { CreateStockReceiptRequest, DiscountType, DrugSummary, ReturnableIssueLine, StockReceiptDetail, StockReceiptLine, StockReceiptType } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { FormDataErrorBanner } from '../../shared/ui/FormDataErrorBanner';
import { PrintButton } from '../../shared/print/PrintButton';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ENTRY_TABLE_HEAD_ROW_CLASS, TABLE_BODY_ROW_CLASS, entryCellClass } from '../../shared/ui/table-style';
import { DrugGroupRow, RemoveLineButton } from './line-cells';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { MoneyInput } from '../../shared/ui/MoneyInput';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge, type StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { TwoOptionToggle } from '../../shared/ui/TwoOptionToggle';
import { formatVnd } from '../../shared/format/currency';
import { formatDobDisplay } from '../../shared/format/date';
import { toVnDateAndTime } from '../../shared/format/time';
import { checkManufactureDate, MANUFACTURE_DATE_ISSUE_MESSAGES } from './manufacture-date';
import { RECEIPT_TYPE_OPTIONS, StockReceiptHeaderDialog, type StockReceiptHeaderValues } from './StockReceiptHeaderDialog';
import { useCollapsedGroups } from '../../shared/hooks/useCollapsedGroups';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useActorDepartmentId, useDataScope, useHasPermission } from '../auth/usePermission';
import { useCashAccountsQuery } from '../cash-book/cash-account.queries';
import { BaseQuantityHint } from '../drug/BaseQuantityHint';
import { useDrugsQuery } from '../drug/drug.queries';
import { DRUG_SEARCH_RESULT_LIMIT, DrugResultLimitHint } from '../drug/DrugResultLimitHint';
import { QuickAddItemDialog } from '../drug/QuickAddItemDialog';
import { QuickAddItemRow } from '../drug/QuickAddItemRow';
import { isNoItemMatch } from '../drug/quick-add-search';
import { useSuppliersQuery } from '../drug/supplier.queries';
import { useUnitNameByCode, unitLabel } from '../drug/useUnitNameByCode';
import { useWarehousesQuery } from '../drug/warehouse.queries';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { SupplierDebtAdjustmentBadge } from '../supplier-debt/SupplierDebtAdjustmentBadge';
import { useSupplierDebtSummaryQuery } from '../supplier-debt/supplier-debt.queries';
import {
  useApproveStockReceiptMutation,
  useCreateStockReceiptMutation,
  useStockReceiptQuery,
  useUpdateStockReceiptMutation,
} from './inventory.queries';
import { issueLineKey, sourceIssueText } from './source-issue-lines';
import { SourceIssueSearchDialog } from './SourceIssueSearchDialog';
import { StockReceiptPrintView } from './StockReceiptPrintView';
import { usePurchaseOrderQuery } from './purchase-order.queries';

interface DraftLine {
  key: string;
  drugId: string;
  drugCode: string;
  drugName: string;
  isBatchManaged: boolean;
  /** Đơn vị có thể chọn cho dòng này — đúng chuỗi quy đổi của thuốc (base + drug_unit), KHÔNG cần
   * tính hệ số ở web (apps/web bị chặn import @nexamed/core, #073) — quy đổi thật do backend làm
   * lúc Duyệt, đây chỉ cần đúng DANH SÁCH mã đơn vị hợp lệ để chọn. */
  unitOptions: string[];
  unitCode: string;
  quantity: string;
  unitCost: number | undefined;
  batchNo: string;
  /** Ngày sản xuất (#297 GĐ2), tuỳ chọn, cả Thuốc lẫn Vật tư. */
  manufactureDate: string;
  expiryDate: string;
  /** Chiết khấu "Từng dòng" (Kho Thuốc GĐ4, "Phiếu nhập kho mở rộng", docs/DECISIONS.md #170) — CHỈ
   * có ý nghĩa khi `receiptType='PURCHASE'` VÀ chế độ chiết khấu đang là "Từng dòng". */
  discountValue: string;
  /** Dòng của Đơn đặt hàng NCC mà dòng nhận này đáp ứng (#298 giai đoạn 2); rỗng với phiếu lập tay. */
  purchaseOrderLineId?: string | null;
  /** Dòng lấy từ phiếu xuất gốc. */
  fromSourceIssue?: boolean;
  /** Số còn trả được lúc chọn (đơn vị cơ sở); bản Nháp mở lại thì không có. */
  returnableQuantity?: number;
}

const STATUS_META: Record<string, { label: string; tone: StatusBadgeTone }> = {
  DRAFT: { label: 'Nháp', tone: 'neutral' },
  POSTED: { label: 'Đã duyệt', tone: 'success' },
  REJECTED: { label: 'Từ chối', tone: 'danger' },
};

const DISCOUNT_MODE_OPTIONS = [
  { value: 'PER_LINE', label: 'Từng dòng' },
  { value: 'TOTAL', label: 'Toàn phiếu' },
] as const;

const DISCOUNT_TYPE_OPTIONS = [
  { value: 'PERCENT', label: '%' },
  { value: 'AMOUNT', label: 'Số tiền' },
] as const;

/** Chiết khấu — hàm THUẦN nhỏ khai RIÊNG ở đây (không import `computeDiscountAmount` từ
 * `@nexamed/core`, apps/web bị chặn import gói này #073) — chỉ dùng để XEM TRƯỚC lúc còn đang sửa
 * Nháp, số thật luôn do backend tính lại (`computeInvoiceDiscount()`) lúc lưu. PERCENT: luôn 0-100
 * (ép ở input), AMOUNT: clamp về [0, base] tránh xem trước ra số âm. */
function previewDiscountAmount(base: number, type: 'PERCENT' | 'AMOUNT' | null, value: number): number {
  if (!type || !value) return 0;
  const raw = type === 'PERCENT' ? Math.round((base * value) / 100) : value;
  return Math.min(Math.max(raw, 0), base);
}

function unitOptionsFor(drug: DrugSummary): string[] {
  const options = [drug.baseUnitCode, ...drug.units.map((u) => u.unitCode)].filter((u): u is string => Boolean(u));
  return [...new Set(options)];
}

function todayVn(): string {
  const now = new Date(Date.now() + 7 * 60 * 60_000);
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
}

/** 1 cặp label/giá trị trên dải tóm tắt "Thông tin phiếu nhập kho" (thay ô nhập trước đây). */
function SummaryField({ label, value }: { label: string; value: string }) {
  return (
    <div className="max-w-[220px]">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
      <div className="truncate text-sm font-semibold text-slate-900" title={value}>
        {value}
      </div>
    </div>
  );
}

/**
 * "Tạo phiếu nhập kho" / "Sửa Nháp" / "Xem chi tiết" — Kho Thuốc GĐ2 (docs/DECISIONS.md #146,
 * mockup precious-humming-goblet.md). TRANG RIÊNG (không modal, theo phản hồi "khung nhỏ khó
 * nhìn" lúc duyệt mockup) — dùng CHUNG 1 component cho cả 3 chế độ theo trạng thái phiếu: không có
 * `:id` → Tạo mới; có `:id` + `status=DRAFT` → Sửa; có `:id` + trạng thái khác → chỉ xem.
 */
export function StockReceiptFormPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const isEdit = Boolean(id);
  const canCreate = useHasPermission('stock_receipt', 'create');
  const canApprove = useHasPermission('stock_receipt', 'approve');

  const receiptQuery = useStockReceiptQuery(id ?? '', isEdit);
  // Nhận hàng theo Đơn đặt hàng NCC (#298 giai đoạn 2): `?fromOrder=<id>` mồi sẵn NCC, kho, mặt hàng và số còn thiếu từ đơn.
  const fromOrderId = new URLSearchParams(location.search).get('fromOrder') ?? '';
  const fromOrderQuery = usePurchaseOrderQuery(fromOrderId, !isEdit && fromOrderId !== '');
  const [purchaseOrderId, setPurchaseOrderId] = useState('');
  // Đơn đang liên kết: cho cột "Còn thiếu theo đơn" và số đợt nhận (mockup màn 9b); dùng chung bộ nhớ đệm với `fromOrderQuery`.
  const linkedOrderQuery = usePurchaseOrderQuery(purchaseOrderId, purchaseOrderId !== '');
  const showOrderCol = purchaseOrderId !== '';
  const orderRemainingOf = (lineId: string | null | undefined): number | null => (lineId ? (linkedOrderQuery.data?.lines.find((ol) => ol.id === lineId)?.remainingQty ?? null) : null);
  const receiptRound = (linkedOrderQuery.data?.receipts.filter((r) => !r.voided && r.status === 'POSTED').length ?? 0) + 1;
  const [purchaseOrderNo, setPurchaseOrderNo] = useState('');
  const [orderSeeded, setOrderSeeded] = useState(false);
  const warehousesQuery = useWarehousesQuery();
  // Phân quyền theo Khoa/Phòng (retrofit #173/#177) — đúng khuôn `StockCountFormPage.tsx`. Backend
  // LUÔN enforce lại (404 nếu chọn sai kho) — lọc ở đây thuần UX, tránh hiện lựa chọn chắc chắn bị chặn.
  const createDataScope = useDataScope('stock_receipt', 'create');
  const actorDepartmentId = useActorDepartmentId();
  const isDepartmentScoped = createDataScope === 'department';
  const suppliersQuery = useSuppliersQuery();
  const paymentMethodQuery = useReferenceCatalogQuery('PAYMENT_METHOD');
  const cashAccountsQuery = useCashAccountsQuery();
  const unitNameByCode = useUnitNameByCode();
  const createMutation = useCreateStockReceiptMutation();
  const updateMutation = useUpdateStockReceiptMutation();
  const approveMutation = useApproveStockReceiptMutation();

  const readOnly = isEdit && receiptQuery.data !== undefined && receiptQuery.data.status !== 'DRAFT';

  const [printing, setPrinting] = useState(false);
  function handlePrint() {
    setPrinting(true);
    setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 100);
  }

  const [warehouseId, setWarehouseId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [receiptType, setReceiptType] = useState<StockReceiptType>('PURCHASE');
  const [occurredAt, setOccurredAt] = useState(todayVn());
  const [note, setNote] = useState('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  // Phiếu xuất gốc của "Nhập hoàn trả từ bệnh nhân/khoa phòng" (docs/DECISIONS.md #195, #358): máy chủ bắt buộc với thuốc phải kiểm soát.
  const [sourceIssueId, setSourceIssueId] = useState('');
  const [sourceIssueLabel, setSourceIssueLabel] = useState('');
  const [sourceSearchOpen, setSourceSearchOpen] = useState(false);
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [drugQuery, setDrugQuery] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  // Chiết khấu (Kho Thuốc GĐ4, "Phiếu nhập kho mở rộng", docs/DECISIONS.md #170) — CHỈ có ý nghĩa
  // khi `receiptType='PURCHASE'`. `null` = CHƯA chọn cách nào (đúng mục 4.1c ui-guidelines — không
  // tô sẵn lựa chọn mặc định), đúng khuôn `discountEditMode` ở `InvoiceDetailPage.tsx` (#137).
  const [discountMode, setDiscountMode] = useState<'PER_LINE' | 'TOTAL' | null>(null);
  const [totalDiscountType, setTotalDiscountType] = useState<DiscountType>('PERCENT');
  const [totalDiscountValue, setTotalDiscountValue] = useState<number | undefined>(undefined);
  // "Lý do" KHÔNG nạp sẵn giá trị cũ khi mở lại phiếu (đúng #137) — luôn gõ mới mỗi lần sửa.
  const [totalDiscountReason, setTotalDiscountReason] = useState('');
  // "Trả ngay" cho NCC (Công nợ nhà cung cấp, docs/DECISIONS.md #180/#182) — CHỈ có ý nghĩa khi
  // `receiptType='PURCHASE'`. Mặc định 0 = ghi nợ hết (giá trị số thật, không phải chip tô sẵn —
  // đúng mockup màn 5, `https://claude.ai/artifact/WvZtCgwbdEKAb9LcCzyCfh`).
  const [prepaidAmount, setPrepaidAmount] = useState<number | undefined>(0);
  const [prepaidPaymentMethodCode, setPrepaidPaymentMethodCode] = useState('');
  const [prepaidCashAccountId, setPrepaidCashAccountId] = useState('');
  // Popup "Thông tin phiếu nhập kho" (phản hồi trực tiếp — tách khỏi trang chính để nhường không gian
  // cho khu vực thao tác nhập kho, xem `StockReceiptHeaderDialog.tsx`). Mở NGAY khi tạo phiếu mới
  // (`!isEdit`, chưa có gì để hiển thị tóm tắt); khi sửa/xem phiếu đã có, chỉ mở lại qua nút "Sửa".
  const [headerDialogOpen, setHeaderDialogOpen] = useState(!isEdit && fromOrderId === '');

  useBreadcrumb([
    { label: 'Quản lý kho' },
    { label: 'Phiếu nhập kho', to: '/inventory/receipts' },
    { label: readOnly ? 'Chi tiết' : isEdit ? 'Sửa Nháp' : 'Tạo phiếu' },
  ]);

  // Nạp dữ liệu phiếu đã có (Sửa/Xem) vào state form — chỉ chạy 1 lần khi dữ liệu về.
  useEffect(() => {
    if (!receiptQuery.data) return;
    const r = receiptQuery.data;
    setWarehouseId(r.warehouseId);
    setSupplierId(r.supplierId ?? '');
    setReceiptType(r.receiptType);
    setOccurredAt(r.occurredAt.slice(0, 10));
    setNote(r.note ?? '');
    setSupplierInvoiceNo(r.supplierInvoiceNo ?? '');
    setSourceIssueId(r.sourceIssueId ?? '');
    setSourceIssueLabel(r.sourceIssueNo ?? '');
    setPurchaseOrderId(r.purchaseOrderId ?? '');
    setPurchaseOrderNo(r.purchaseOrderNo ?? '');
    setLines(
      r.lines.map((l: StockReceiptLine) => ({
        key: l.id,
        drugId: l.drugId,
        drugCode: l.drugCode,
        drugName: l.drugName,
        isBatchManaged: Boolean(l.batchNo),
        unitOptions: [l.unitCode],
        unitCode: l.unitCode,
        quantity: String(l.quantity),
        unitCost: l.unitCost,
        batchNo: l.batchNo ?? '',
        manufactureDate: l.manufactureDate ?? '',
        expiryDate: l.expiryDate ?? '',
        discountValue: l.discountValue != null ? String(l.discountValue) : '',
        purchaseOrderLineId: l.purchaseOrderLineId,
        fromSourceIssue: Boolean(r.sourceIssueId),
      })),
    );
    setDiscountMode(r.discountMode === 'TOTAL' ? 'TOTAL' : 'PER_LINE');
    setTotalDiscountType(r.discountType ?? 'PERCENT');
    setTotalDiscountValue(r.discountValue ?? undefined);
    setTotalDiscountReason(r.discountReason ?? '');
    setPrepaidAmount(r.prepaidAmount);
    setPrepaidPaymentMethodCode(r.prepaidPaymentMethodCode ?? '');
    setPrepaidCashAccountId(r.prepaidCashAccountId ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receiptQuery.data?.id]);

  // "Sao chép thành phiếu mới" (Phần D, docs/DECISIONS.md #180/#182/#187) — chỉ mồi lúc TẠO MỚI
  // (không có `:id`), CHỈ 1 lần lúc mount (mảng phụ thuộc rỗng — trang New luôn rỗng lúc vào, không
  // cần kiểm "đã gõ gì chưa"). Để trống `batchNo` (bắt nhập lại lô mới, tránh trùng lô ảo).
  useEffect(() => {
    if (isEdit) return;
    const copyFrom = (location.state as { copyFromReceipt?: StockReceiptDetail } | null)?.copyFromReceipt;
    if (!copyFrom) return;
    setWarehouseId(copyFrom.warehouseId);
    setSupplierId(copyFrom.supplierId ?? '');
    setReceiptType(copyFrom.receiptType);
    setSupplierInvoiceNo(copyFrom.supplierInvoiceNo ?? '');
    setLines(
      copyFrom.lines.map((l) => ({
        key: makeKey(),
        drugId: l.drugId,
        drugCode: l.drugCode,
        drugName: l.drugName,
        isBatchManaged: Boolean(l.batchNo),
        unitOptions: [l.unitCode],
        unitCode: l.unitCode,
        quantity: String(l.quantity),
        unitCost: l.unitCost,
        batchNo: '',
        manufactureDate: '',
        expiryDate: '',
        discountValue: '',
      })),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Mồi từ đơn đặt hàng: chỉ các dòng còn thiếu, đơn vị khoá theo đơn (máy chủ bắt buộc cùng đơn vị), số nhận mặc định = số còn thiếu.
  useEffect(() => {
    const o = fromOrderQuery.data;
    if (isEdit || !o || orderSeeded) return;
    setReceiptType('PURCHASE');
    setWarehouseId(o.warehouseId);
    setSupplierId(o.supplierId);
    setPurchaseOrderId(o.id);
    setPurchaseOrderNo(o.orderNo);
    // Số nhận do người dùng nhập ở cột "Nhận đợt này" của chi nhánh (nếu có), ngược lại mặc định số còn thiếu; dòng nhận 0 bị bỏ.
    const chosen = (location.state as { receiveQty?: Record<string, number> } | null)?.receiveQty;
    setLines(
      o.lines
        .filter((l) => (chosen ? (chosen[l.id] ?? 0) > 0 : l.remainingQty > 0))
        .map((l) => ({
          key: makeKey(),
          drugId: l.drugId,
          drugCode: l.drugCode,
          drugName: l.drugName,
          isBatchManaged: false,
          unitOptions: [l.unitCode],
          unitCode: l.unitCode,
          quantity: String(chosen?.[l.id] ?? l.remainingQty),
          unitCost: l.expectedUnitCost ?? undefined,
          batchNo: '',
          manufactureDate: '',
          expiryDate: '',
          discountValue: '',
          purchaseOrderLineId: l.id,
        })),
    );
    setOrderSeeded(true);
  }, [fromOrderQuery.data, isEdit, orderSeeded, location.state]);

  const debouncedDrugQuery = useDebouncedValue(drugQuery, 300);
  // Gate hiện/ẩn dropdown theo `drugQuery` (tức thời), KHÔNG theo `debouncedDrugQuery` — bug thật
  // phát hiện lúc chủ dự án dùng thử: `addLine()` xoá `drugQuery` ngay nhưng `debouncedDrugQuery`
  // còn giữ giá trị cũ tới 300ms sau, khiến dropdown kết quả cũ còn hiện thêm 1 khoảng ngắn sau khi
  // đã thêm dòng — bấm thêm lần nữa trong khoảng đó tạo ra 2 dòng trùng cùng 1 thuốc.
  const isSearchingDrug = drugQuery.trim() !== '';
  const drugSearchQuery = useDrugsQuery({ q: debouncedDrugQuery.trim() || undefined, limit: DRUG_SEARCH_RESULT_LIMIT }, { enabled: isSearchingDrug });
  const searchResults = isSearchingDrug ? (drugSearchQuery.data?.items ?? []) : [];
  // Chỉ coi là "không có mặt hàng nào" khi kết quả của ĐÚNG chuỗi đang gõ đã về và rỗng; phiếu nhận theo đơn đặt hàng không thêm được mặt hàng ngoài đơn nên không mở hộp thêm nhanh.
  const noItemMatches = isNoItemMatch({ query: drugQuery, debouncedQuery: debouncedDrugQuery, isSuccess: drugSearchQuery.isSuccess, isFetching: drugSearchQuery.isFetching, rawResultCount: searchResults.length });
  const canCreateDrug = useHasPermission('drug', 'create');
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const totalAmount = useMemo(() => lines.reduce((sum, l) => sum + (Number(l.quantity) || 0) * (l.unitCost ?? 0), 0), [lines]);

  // Chiết khấu — xem trước CLIENT-SIDE (số thật do backend tính lại lúc lưu, `computeInvoiceDiscount()`).
  const hasLineDiscount = receiptType === 'PURCHASE' && discountMode === 'PER_LINE' && lines.some((l) => Number(l.discountValue) > 0);
  const discountAmount = useMemo(() => {
    if (receiptType !== 'PURCHASE') return 0;
    if (discountMode === 'PER_LINE') {
      return lines.reduce((sum, l) => {
        const lineAmount = (Number(l.quantity) || 0) * (l.unitCost ?? 0);
        return sum + previewDiscountAmount(lineAmount, Number(l.discountValue) > 0 ? 'PERCENT' : null, Number(l.discountValue) || 0);
      }, 0);
    }
    return previewDiscountAmount(totalAmount, totalDiscountType, totalDiscountValue ?? 0);
  }, [receiptType, discountMode, lines, totalAmount, totalDiscountType, totalDiscountValue]);
  const netAmount = totalAmount - discountAmount;

  // "Thanh toán" (mới, #180/#182) — chỉ có ý nghĩa khi Loại phiếu = Nhập nhà cung cấp + đã chọn NCC.
  const showPaymentSection = receiptType === 'PURCHASE' && Boolean(supplierId);
  const paymentMethods = useMemo(() => paymentMethodQuery.data?.items.filter((i) => i.isActive) ?? [], [paymentMethodQuery.data]);
  const cashAccounts = useMemo(() => cashAccountsQuery.data?.items.filter((a) => a.isActive) ?? [], [cashAccountsQuery.data]);
  // Số dư công nợ chỉ lấy khi người dùng có quyền xem công nợ NCC (không có thì máy chủ trả 403).
  const canReadSupplierDebt = useHasPermission('supplier_debt', 'read');
  const supplierDebtSummaryQuery = useSupplierDebtSummaryQuery(supplierId, showPaymentSection && canReadSupplierDebt);
  const currentDebtBalance = supplierDebtSummaryQuery.data?.balance ?? 0;
  const remainingToDebt = netAmount - (prepaidAmount ?? 0);
  const prepaidExceedsPayable = (prepaidAmount ?? 0) > netAmount;

  // Nhóm theo `drugId` để hiện 1 dòng tiêu đề sản phẩm + N dòng lô bên dưới (thay vì liệt kê phẳng
  // từng lô lặp lại tên sản phẩm) — `Map` giữ đúng thứ tự thêm vào lần đầu, đúng chốt thiết kế trực
  // tiếp với chủ dự án: hàng quản lý theo lô thật sự cần nhiều lô/phiếu (khác Số lô/Hạn dùng), gộp
  // cứng theo mã sẽ chặn nhầm tình huống đó.
  const { isCollapsed, toggle: toggleGroup } = useCollapsedGroups();

  const lineGroups = useMemo(() => {
    const map = new Map<string, DraftLine[]>();
    for (const l of lines) {
      const arr = map.get(l.drugId);
      if (arr) arr.push(l);
      else map.set(l.drugId, [l]);
    }
    return [...map.values()];
  }, [lines]);

  function addLine(drug: DrugSummary) {
    if (purchaseOrderId) {
      setFormError('Phiếu nhận theo đơn đặt hàng chỉ gồm các mặt hàng của đơn. Muốn nhập thêm hàng khác, hãy lập Phiếu nhập kho riêng.');
      setDrugQuery('');
      return;
    }
    const alreadyAdded = lines.some((l) => l.drugId === drug.id);
    if (alreadyAdded && !drug.isBatchManaged) {
      // Hàng KHÔNG quản lý theo lô — không có gì phân biệt 2 dòng cùng mã, bỏ qua thay vì tạo dòng
      // thừa (bug thật: dropdown kết quả tìm kiếm không ẩn kịp, bấm trùng lần nữa tạo 2 dòng giống
      // hệt nhau). Hàng CÓ quản lý theo lô vẫn cho thêm — xem `addBatchLine`.
      setDrugQuery('');
      return;
    }
    setLines((prev) => [
      ...prev,
      {
        key: makeKey(),
        drugId: drug.id,
        drugCode: drug.code,
        drugName: drug.name,
        isBatchManaged: drug.isBatchManaged,
        unitOptions: unitOptionsFor(drug),
        unitCode: drug.baseUnitCode ?? unitOptionsFor(drug)[0] ?? '',
        quantity: '',
        unitCost: undefined,
        batchNo: '',
        manufactureDate: '',
        expiryDate: '',
        discountValue: '',
      },
    ]);
    setDrugQuery('');
  }

  /** Nút "+" trên dòng tiêu đề sản phẩm (chỉ hiện khi `isBatchManaged`) — thêm 1 dòng lô mới cho
   * ĐÚNG sản phẩm đã có trong bảng, không cần gõ tìm lại. */
  function addBatchLine(groupDrugId: string) {
    setLines((prev) => {
      const template = prev.find((l) => l.drugId === groupDrugId);
      if (!template) return prev;
      return [
        ...prev,
        {
          key: makeKey(),
          drugId: template.drugId,
          drugCode: template.drugCode,
          drugName: template.drugName,
          isBatchManaged: template.isBatchManaged,
          unitOptions: template.unitOptions,
          unitCode: template.unitCode,
          quantity: '',
          unitCost: undefined,
          batchNo: '',
          manufactureDate: '',
          expiryDate: '',
          discountValue: '',
          purchaseOrderLineId: template.purchaseOrderLineId,
        },
      ];
    });
  }

  /** Lỗi Ngày sản xuất của một dòng (không sau hôm nay, trước hạn dùng) — cùng luật với máy chủ (#297 GĐ2). */
  function manufactureIssueOf(l: DraftLine) {
    return checkManufactureDate(l.manufactureDate, l.expiryDate, toVnDateAndTime().date);
  }

  function updateLine(key: string, patch: Partial<DraftLine>) {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  function removeLine(key: string) {
    setLines((prev) => prev.filter((l) => l.key !== key));
  }

  /** Bỏ gắn phiếu xuất gốc, giữ các dòng hàng. */
  function clearSourceIssue() {
    setSourceIssueId('');
    setSourceIssueLabel('');
    setLines((prev) => prev.map((l) => ({ ...l, fromSourceIssue: false, returnableQuantity: undefined })));
  }

  /** Đưa các lô đã chọn của một phiếu xuất vào phiếu, chỉ còn phải gõ số lượng; lô đã gõ tay thì điền nốt, giữ số lượng. Đổi sang phiếu xuất khác thì thay các dòng lấy từ phiếu cũ. */
  function handlePickSourceLines(picked: ReturnableIssueLine[]) {
    const issue = picked[0]!;
    const keyOf = (l: DraftLine) => issueLineKey({ issueId: issue.issueId, drugId: l.drugId, batchNo: l.batchNo || null });
    setLines((prev) => {
      const kept = issue.issueId === sourceIssueId ? prev : prev.filter((l) => !l.fromSourceIssue);
      const typed = new Map(kept.map((l) => [keyOf(l), l]));
      // Dòng điền sẵn theo đơn vị cơ sở: số lượng gõ theo đơn vị khác thì phải gõ lại.
      const typedQuantity = (p: ReturnableIssueLine) => {
        const line = typed.get(issueLineKey(p));
        return line && line.unitCode === p.baseUnitCode ? line.quantity : '';
      };
      const filled = new Map(
        picked.map((p): [string, DraftLine] => [issueLineKey(p), {
          key: typed.get(issueLineKey(p))?.key ?? makeKey(),
          drugId: p.drugId,
          drugCode: p.drugCode,
          drugName: p.drugName,
          isBatchManaged: p.isBatchManaged,
          unitOptions: p.baseUnitCode ? [p.baseUnitCode] : [],
          unitCode: p.baseUnitCode ?? '',
          quantity: typedQuantity(p),
          unitCost: p.unitCost,
          batchNo: p.batchNo ?? '',
          manufactureDate: p.manufactureDate ?? '',
          expiryDate: p.expiryDate ?? '',
          discountValue: '',
          fromSourceIssue: true,
          returnableQuantity: p.returnableQuantity,
        }]),
      );
      return [...kept.map((l) => filled.get(keyOf(l)) ?? l), ...[...filled].filter(([k]) => !typed.has(k)).map(([, l]) => l)];
    });
    setSourceIssueId(issue.issueId);
    setSourceIssueLabel(sourceIssueText(issue));
    setSourceSearchOpen(false);
    setFormError(null);
  }

  /** "Lưu" trên popup `StockReceiptHeaderDialog` — commit toàn bộ field header vào state trang cha. */
  function handleHeaderSave(values: StockReceiptHeaderValues) {
    // Phiếu xuất gốc thuộc kho cũ; hàng đã đưa vào phiếu vẫn giữ.
    if (values.warehouseId !== warehouseId || values.receiptType !== receiptType) clearSourceIssue();
    setReceiptType(values.receiptType);
    setWarehouseId(values.warehouseId);
    setSupplierId(values.supplierId);
    setSupplierInvoiceNo(values.supplierInvoiceNo);
    setOccurredAt(values.occurredAt);
    setNote(values.note);
    setHeaderDialogOpen(false);
  }

  /** "Huỷ"/đóng popup — lần mở ĐẦU TIÊN lúc tạo phiếu mới (chưa từng chọn Kho) thì không có gì để
   * quay lại xem phía sau, điều hướng thẳng về danh sách; các lần mở lại sau (bấm "Sửa") chỉ đóng
   * popup, giữ nguyên dữ liệu đã có trên trang. */
  function handleHeaderCancel() {
    if (!isEdit && !warehouseId) navigate('/inventory/receipts');
    else setHeaderDialogOpen(false);
  }

  function buildPayload(): CreateStockReceiptRequest | null {
    if (!warehouseId) {
      setFormError('Phải chọn Kho.');
      return null;
    }
    if (receiptType === 'PURCHASE' && !supplierId) {
      setFormError('Phiếu nhập nhà cung cấp phải chọn Nhà cung cấp.');
      return null;
    }
    if (lines.length === 0) {
      setFormError('Phải có ít nhất 1 dòng hàng.');
      return null;
    }
    for (const l of lines) {
      if (!l.quantity || Number(l.quantity) <= 0) {
        setFormError(`Dòng "${l.drugName}" thiếu số lượng hợp lệ.`);
        return null;
      }
      if (l.returnableQuantity !== undefined && Number(l.quantity) > l.returnableQuantity) {
        setFormError(`"${l.drugName}"${l.batchNo ? ` lô ${l.batchNo}` : ''} chỉ còn trả được ${l.returnableQuantity} theo phiếu xuất gốc.`);
        return null;
      }
      if (l.unitCost === undefined) {
        setFormError(`Dòng "${l.drugName}" thiếu giá vốn.`);
        return null;
      }
      if (l.isBatchManaged && !l.batchNo.trim()) {
        setFormError(`Dòng "${l.drugName}" quản lý theo lô — phải nhập Số lô.`);
        return null;
      }
      const manufactureIssue = manufactureIssueOf(l);
      if (manufactureIssue) {
        setFormError(`Dòng "${l.drugName}": Ngày sản xuất ${MANUFACTURE_DATE_ISSUE_MESSAGES[manufactureIssue].toLowerCase()}.`);
        return null;
      }
    }
    const useTotalDiscount = receiptType === 'PURCHASE' && discountMode === 'TOTAL' && !hasLineDiscount;
    if (useTotalDiscount && totalDiscountValue) {
      if (!totalDiscountReason.trim()) {
        setFormError('Phải nhập lý do chiết khấu.');
        return null;
      }
      if (totalDiscountType === 'PERCENT' && totalDiscountValue > 100) {
        setFormError('Chiết khấu theo % không vượt quá 100.');
        return null;
      }
    }
    const usePrepaid = receiptType === 'PURCHASE' && (prepaidAmount ?? 0) > 0;
    if (usePrepaid) {
      if ((prepaidAmount ?? 0) > netAmount) {
        setFormError('Số tiền "Trả ngay" không được vượt quá tiền phải trả NCC.');
        return null;
      }
      if (!prepaidPaymentMethodCode) {
        setFormError('Phải chọn Phương thức thanh toán khi có "Trả ngay".');
        return null;
      }
      if (!prepaidCashAccountId) {
        setFormError('Phải chọn Quỹ chi khi có "Trả ngay".');
        return null;
      }
    }
    setFormError(null);
    return {
      warehouseId,
      supplierId: receiptType === 'PURCHASE' ? supplierId : undefined,
      receiptType,
      occurredAt: `${occurredAt}T00:00:00+07:00`,
      note: note || undefined,
      supplierInvoiceNo: supplierInvoiceNo || undefined,
      discountType: useTotalDiscount && totalDiscountValue ? totalDiscountType : undefined,
      discountValue: useTotalDiscount && totalDiscountValue ? totalDiscountValue : undefined,
      discountReason: useTotalDiscount && totalDiscountValue ? totalDiscountReason.trim() : undefined,
      sourceIssueId: receiptType === 'RETURN_FROM_USE' && sourceIssueId ? sourceIssueId : undefined,
      purchaseOrderId: purchaseOrderId || undefined,
      prepaidAmount: usePrepaid ? prepaidAmount : undefined,
      prepaidPaymentMethodCode: usePrepaid ? prepaidPaymentMethodCode : undefined,
      prepaidCashAccountId: usePrepaid ? prepaidCashAccountId : undefined,
      lines: lines.map((l) => ({
        drugId: l.drugId,
        unitCode: l.unitCode,
        quantity: Number(l.quantity),
        unitCost: l.unitCost!,
        batchNo: l.batchNo || undefined,
        expiryDate: l.expiryDate || undefined,
        manufactureDate: l.manufactureDate || undefined,
        purchaseOrderLineId: purchaseOrderId ? l.purchaseOrderLineId : undefined,
        discountType: receiptType === 'PURCHASE' && discountMode === 'PER_LINE' && Number(l.discountValue) > 0 ? ('PERCENT' as const) : undefined,
        discountValue: receiptType === 'PURCHASE' && discountMode === 'PER_LINE' && Number(l.discountValue) > 0 ? Number(l.discountValue) : undefined,
      })),
    };
  }

  async function handleSave(andApprove: boolean) {
    const payload = buildPayload();
    if (!payload) return;
    try {
      let savedId = id;
      let savedVersion: number;
      if (isEdit && id) {
        const updated = await updateMutation.mutateAsync({ id, body: { ...payload, version: receiptQuery.data!.version } });
        savedVersion = updated.version;
      } else {
        const created = await createMutation.mutateAsync(payload);
        savedId = created.id;
        savedVersion = created.version;
      }
      if (andApprove && savedId) {
        await approveMutation.mutateAsync({ id: savedId, body: { version: savedVersion } });
      }
      navigate('/inventory/receipts');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Lưu phiếu thất bại, vui lòng thử lại.');
    }
  }

  if (isEdit && receiptQuery.isPending) {
    return (
      <div className="space-y-2 p-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    );
  }
  if (isEdit && receiptQuery.isError) {
    return <RecordLoadError error={receiptQuery.error} fallbackMessage="Không tải được phiếu." onRetry={() => void receiptQuery.refetch()} fallbackTo="/inventory/receipts" fallbackLabel="Về danh sách phiếu nhập" />;
  }

  const saving = createMutation.isPending || updateMutation.isPending || approveMutation.isPending;
  const warehouseOptions = (warehousesQuery.data?.items ?? [])
    .filter((w) => !isDepartmentScoped || w.departmentId === actorDepartmentId)
    .map((w) => ({ value: w.id, label: w.name }));
  const supplierOptions = (suppliersQuery.data?.items ?? []).map((s) => ({ value: s.id, label: s.name }));
  // Cột "Chiết khấu" trong bảng dòng hàng — CHỈ hiện khi chế độ "Từng dòng" đang chọn, đúng khuôn
  // cột "Chiết khấu" của `InvoiceDetailPage.tsx` (chỉ hiện khi `discountEditMode==='PER_LINE'`).
  const showLineDiscountCol = receiptType === 'PURCHASE' && discountMode === 'PER_LINE';
  // Khung hẹp hơn tổng cột thì bảng cuộn ngang bên trong, cả tiêu đề lẫn thân.
  const lineMinWidth = 1060 + (showOrderCol ? 96 : 0) + (showLineDiscountCol ? 96 : 0);
  const dataSources = [{ label: 'kho', query: warehousesQuery, required: true }, { label: 'nhà cung cấp', query: suppliersQuery, required: true }, { label: 'hình thức thanh toán', query: paymentMethodQuery }, { label: 'tài khoản quỹ', query: cashAccountsQuery }];

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <h1 className="sr-only">{readOnly ? 'Chi tiết phiếu nhập kho' : isEdit ? 'Sửa phiếu nhập kho' : 'Tạo phiếu nhập kho'}</h1>
      <FormDataErrorBanner sources={dataSources} />

      <div className="flex flex-shrink-0 items-center justify-between">
        <div className="flex items-center gap-2.5">
          <h2 className="text-lg font-semibold text-slate-900">{readOnly ? receiptQuery.data!.receiptNo : isEdit ? 'Sửa phiếu Nháp' : 'Tạo phiếu nhập kho'}</h2>
          {isEdit && receiptQuery.data && <StatusBadge tone={STATUS_META[receiptQuery.data.status]!.tone}>{STATUS_META[receiptQuery.data.status]!.label}</StatusBadge>}
          {isEdit && receiptQuery.data && receiptQuery.data.voided && <StatusBadge tone="neutral">Đã huỷ</StatusBadge>}
          {isEdit && receiptQuery.data && Boolean(receiptQuery.data.supplierId) && (
            <SupplierDebtAdjustmentBadge targetReceiptId={receiptQuery.data.id} />
          )}
        </div>
        <div className="flex gap-2">
          {isEdit && receiptQuery.data?.voided && canCreate && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => navigate('/inventory/receipts/new', { state: { copyFromReceipt: receiptQuery.data } })}
            >
              <Copy size={15} weight="bold" aria-hidden="true" />
              Sao chép thành phiếu mới
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={() => navigate('/inventory/receipts')}>
            ← Quay lại danh sách
          </Button>
        </div>
      </div>

      {/* Dải tóm tắt "Thông tin phiếu nhập kho" — thay cho khối ô nhập cố định trước đây (phản hồi
          trực tiếp: chiếm quá nhiều chiều cao, đẩy hẹp khu vực thao tác nhập kho chính). Nhập/sửa
          qua popup `StockReceiptHeaderDialog` (mở lúc tạo mới, hoặc bấm "Sửa"). */}
      <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
          <SummaryField label="Loại phiếu" value={RECEIPT_TYPE_OPTIONS.find((o) => o.value === receiptType)?.label ?? '—'} />
          <SummaryField label="Kho" value={warehousesQuery.data?.items.find((w) => w.id === warehouseId)?.name ?? '—'} />
          {receiptType === 'PURCHASE' && (
            <SummaryField label="Nhà cung cấp" value={suppliersQuery.data?.items.find((s) => s.id === supplierId)?.name ?? '—'} />
          )}
          {receiptType === 'PURCHASE' && supplierInvoiceNo && <SummaryField label="Mã hoá đơn NCC" value={supplierInvoiceNo} />}
          {purchaseOrderId && <SummaryField label="Từ đơn đặt hàng" value={`${purchaseOrderNo || purchaseOrderId}${linkedOrderQuery.data ? ` (đợt nhận ${receiptRound})` : ''}`} />}
          {receiptType === 'RETURN_FROM_USE' && sourceIssueId && (
            <SummaryField label="Phiếu xuất gốc" value={sourceIssueLabel} />
          )}
          <SummaryField label="Ngày nhập" value={occurredAt ? formatDobDisplay(occurredAt) : '—'} />
          {note && <SummaryField label="Ghi chú" value={note} />}
        </div>
        {!readOnly && (
          <Button type="button" variant="secondary" onClick={() => setHeaderDialogOpen(true)}>
            <PencilSimple size={15} weight="bold" aria-hidden="true" />
            Sửa
          </Button>
        )}
      </div>

      {/* ============ Thân trang 2 cột cố định (phản hồi trực tiếp — luôn thấy đồng thời danh sách
          sản phẩm VÀ Chiết khấu/Thanh toán, không cần bấm mở): cột TRÁI (co giãn) = ô tìm thêm sản
          phẩm (đặt lên ĐẦU, đúng vị trí ưu tiên cao nhất — phản hồi trực tiếp "vị trí không ưu
          tiên") + bảng dòng hàng; cột PHẢI (320px cố định) = Chiết khấu (Kho Thuốc GĐ4, #170) +
          Thanh toán (Công nợ NCC, #180/#182) xếp DỌC, CHỈ hiện với "Nhập nhà cung cấp". ============ */}
      {/* `minmax(0,1fr)` (KHÔNG phải `1fr` thuần) — CSS Grid mặc định không cho track co dưới kích
          thước nội dung tối thiểu (`min-width: auto` ngầm định). Bảng bên trong có nội dung tối
          thiểu `lineMinWidth`; nếu khung trái hẹp hơn, thiếu
          `minmax(0,...)` sẽ khiến CẢ LƯỚI 2 CỘT tràn ra ngoài (cuộn ở cấp trang, kéo lệch luôn cột
          phải) thay vì chỉ cuộn NỘI BỘ trong bảng (`overflow-x-auto` đã có sẵn) — đúng lỗi "lệch
          khung thanh toán" phản hồi trực tiếp. */}
      <div className={`grid min-h-0 flex-1 gap-3 ${receiptType === 'PURCHASE' ? 'lg:grid-cols-[minmax(0,1fr)_380px]' : 'grid-cols-1'}`}>
        <div className="flex min-h-0 flex-col gap-3">
          {!readOnly && (
            <div className="flex-shrink-0 rounded-lg border-2 border-blue-200 bg-blue-50 p-3 shadow-sm">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="receipt-drug-search" className="text-sm font-semibold text-slate-800">
                  Thêm thuốc / vật tư vào phiếu
                </label>
                {receiptType === 'RETURN_FROM_USE' && warehouseId && (
                  <div className="flex gap-2">
                    {sourceIssueId && (
                      <Button type="button" variant="secondary" onClick={clearSourceIssue}>
                        Bỏ phiếu xuất gốc
                      </Button>
                    )}
                    <Button type="button" onClick={() => setSourceSearchOpen(true)}>
                      <MagnifyingGlass size={15} weight="bold" aria-hidden="true" />
                      Tìm phiếu xuất gốc
                    </Button>
                  </div>
                )}
              </div>
              <div className="relative">
                <MagnifyingGlass size={16} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-blue-500" aria-hidden="true" />
                <input
                  id="receipt-drug-search"
                  type="search"
                  value={drugQuery}
                  onChange={(e) => setDrugQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    if (noItemMatches && canCreateDrug && !purchaseOrderId) setQuickAddOpen(true);
                  }}
                  placeholder="Gõ tên/mã/mã vạch thuốc, vật tư để thêm dòng hàng..."
                  className="w-full rounded-md border border-blue-300 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              </div>
              {isSearchingDrug && (
                <div className="mt-2 flex max-h-40 flex-col gap-1 overflow-y-auto scroll-hover">
                  {searchResults.length === 0 && noItemMatches && !purchaseOrderId && (
                    <div className="overflow-hidden rounded-md border border-slate-200">
                      <QuickAddItemRow query={drugQuery} canCreate={canCreateDrug} onOpen={() => setQuickAddOpen(true)} />
                    </div>
                  )}
                  {searchResults.length === 0 && (!noItemMatches || purchaseOrderId) && (
                    <p className="px-1 py-2 text-xs text-slate-400">{drugSearchQuery.isError ? 'Không tìm được mặt hàng, vui lòng thử lại.' : !noItemMatches && (drugSearchQuery.isFetching || debouncedDrugQuery.trim() !== drugQuery.trim()) ? 'Đang tìm...' : 'Không tìm thấy thuốc/vật tư nào khớp.'}</p>
                  )}
                  {searchResults.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => addLine(d)}
                      className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-3 py-2 text-left text-sm hover:border-blue-400 hover:bg-brand-teal-tint"
                    >
                      <span>
                        <span className="font-medium text-slate-900">{d.name}</span>
                        <span className="ml-1.5 text-slate-500">({d.code})</span>
                      </span>
                      <Plus size={15} weight="bold" className="text-blue-600" aria-hidden="true" />
                    </button>
                  ))}
                  <DrugResultLimitHint shown={drugSearchQuery.data?.items.length ?? 0} total={drugSearchQuery.data?.totalCount} className="px-1 py-1 text-xs text-slate-400" />
                </div>
              )}
            </div>
          )}

          {purchaseOrderId && (
            <div role="status" className="flex-shrink-0 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Số nhận lớn hơn số còn thiếu theo đơn sẽ bị chặn khi lưu. Đơn sẽ chuyển <b>Nhận một phần</b> hoặc <b>Đã nhận đủ</b> sau khi phiếu này được <b>duyệt</b>.
            </div>
          )}

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-400 bg-white">
            {lines.length === 0 ? (
              <EmptyState icon={Warning} title="Chưa có dòng hàng nào" description={readOnly ? 'Phiếu này không có dòng hàng.' : 'Gõ tên thuốc/vật tư ở ô trên để thêm dòng hàng.'} />
            ) : (
          <div className="scroll-hover min-h-0 flex-1 overflow-auto">
            <table className="w-full border-collapse text-sm" aria-label="Dòng hàng" style={{ minWidth: lineMinWidth }}>
              <thead className="sticky top-0 z-10">
                <tr className={ENTRY_TABLE_HEAD_ROW_CLASS}>
                  <th scope="col" className={entryCellClass('center', 'w-[12%]')}>Đơn vị</th>
                  {showOrderCol && <th scope="col" className={entryCellClass('right', 'w-[9%]')}>Còn thiếu theo đơn</th>}
                  <th scope="col" className={entryCellClass('right', 'w-[9%]')}>{purchaseOrderId ? 'Số nhận' : 'Số lượng'}</th>
                  <th scope="col" className={entryCellClass('right', 'w-[13%]')}>{purchaseOrderId ? 'Đơn giá nhập' : 'Giá vốn'}</th>
                  <th scope="col" className={entryCellClass('left', 'w-[12%]')}>Số lô</th>
                  <th scope="col" className={entryCellClass('center', 'w-[15%]')}>Ngày SX</th>
                  <th scope="col" className={entryCellClass('center', 'w-[15%]')}>Hạn dùng</th>
                  {showLineDiscountCol && <th scope="col" className={entryCellClass('right', 'w-[9%]')}>Chiết khấu (%)</th>}
                  <th scope="col" className={entryCellClass('right', 'whitespace-nowrap')}>Thành tiền</th>
                  {!readOnly && <th scope="col" className={entryCellClass('center', 'w-12')}><span className="sr-only">Thao tác</span></th>}
                </tr>
              </thead>
              <tbody>
                {lineGroups.map((group) => {
                  const head = group[0]!;
                  const collapsed = group.length > 1 && isCollapsed(head.drugId);
                  return (
                    <Fragment key={head.drugId}>
                      <DrugGroupRow
                        name={head.drugName}
                        code={head.drugCode}
                        batchCount={group.length}
                        collapsed={collapsed}
                        onToggle={() => toggleGroup(head.drugId)}
                        colSpan={7 + (showOrderCol ? 1 : 0) + (showLineDiscountCol ? 1 : 0)}
                        editable={!readOnly}
                        onAddBatch={head.isBatchManaged ? () => addBatchLine(head.drugId) : undefined}
                        addLabel="Thêm lô"
                      />
                      {!collapsed &&
                        group.map((l) => {
                          const manufactureIssue = manufactureIssueOf(l);
                          const lineAmount = (Number(l.quantity) || 0) * (l.unitCost ?? 0);
                          const lineDiscount = showLineDiscountCol ? previewDiscountAmount(lineAmount, Number(l.discountValue) > 0 ? 'PERCENT' : null, Number(l.discountValue) || 0) : 0;
                          return (
                            <tr key={l.key} className={`${TABLE_BODY_ROW_CLASS} text-slate-900`}>
                              <td className={entryCellClass('center')}>
                                {readOnly ? unitLabel(unitNameByCode, l.unitCode) : <Combobox id={`unit-${l.key}`} value={l.unitCode} onChange={(v) => updateLine(l.key, { unitCode: v })} options={l.unitOptions.map((u) => ({ value: u, label: unitLabel(unitNameByCode, u) }))} />}
                              </td>
                              {showOrderCol && <td className={entryCellClass('right', 'text-slate-700')}>{orderRemainingOf(l.purchaseOrderLineId) ?? '—'}</td>}
                              <td className={entryCellClass('right')}>
                                {readOnly ? l.quantity : <input type="number" min={1} value={l.quantity} aria-label={`Số lượng ${l.drugName}`} onChange={(e) => updateLine(l.key, { quantity: e.target.value })} className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-right text-sm font-semibold tabular-nums text-slate-900" />}
                                {!readOnly && l.returnableQuantity !== undefined && (
                                  <div className={`mt-0.5 text-right text-xs font-medium tabular-nums ${Number(l.quantity) > l.returnableQuantity ? 'text-rose-600' : 'text-slate-500'}`}>Còn trả được {l.returnableQuantity}</div>
                                )}
                                <BaseQuantityHint drugId={l.drugId} unitCode={l.unitCode} quantity={l.quantity} className="mt-0.5 text-right text-xs font-medium tabular-nums text-slate-500" />
                              </td>
                              <td className={entryCellClass('right')}>
                                {readOnly ? formatVnd(l.unitCost ?? 0) : <MoneyInput id={`unit-cost-${l.key}`} value={l.unitCost} onChange={(v) => updateLine(l.key, { unitCost: v })} className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-right text-sm font-semibold tabular-nums text-slate-900" />}
                              </td>
                              <td className={entryCellClass('left')}>
                                {readOnly ? l.batchNo || '—' : <input type="text" value={l.batchNo} aria-label={`Số lô ${l.drugName}`} onChange={(e) => updateLine(l.key, { batchNo: e.target.value })} className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm font-semibold text-slate-900" />}
                              </td>
                              <td className={entryCellClass('center')}>
                                {readOnly ? (
                                  l.manufactureDate ? formatDobDisplay(l.manufactureDate) : '—'
                                ) : (
                                  <>
                                    <DateInput id={`manufacture-${l.key}`} value={l.manufactureDate} onChange={(v) => updateLine(l.key, { manufactureDate: v })} dense />
                                    {manufactureIssue && <div className="mt-0.5 text-xs font-semibold text-rose-600">{MANUFACTURE_DATE_ISSUE_MESSAGES[manufactureIssue]}</div>}
                                  </>
                                )}
                              </td>
                              <td className={entryCellClass('center')}>
                                {readOnly ? l.expiryDate ? formatDobDisplay(l.expiryDate) : '—' : <DateInput id={`expiry-${l.key}`} value={l.expiryDate} onChange={(v) => updateLine(l.key, { expiryDate: v })} dense />}
                              </td>
                              {showLineDiscountCol && (
                                <td className={entryCellClass('right')}>
                                  {readOnly ? (
                                    l.discountValue ? `${l.discountValue}%` : '—'
                                  ) : (
                                    <input type="number" min={0} max={100} value={l.discountValue} aria-label={`Chiết khấu ${l.drugName}`} onChange={(e) => updateLine(l.key, { discountValue: e.target.value })} placeholder="0" className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-right text-sm font-semibold tabular-nums text-slate-900" />
                                  )}
                                </td>
                              )}
                              <td className={entryCellClass('right', 'whitespace-nowrap font-semibold')}>{formatVnd(lineAmount - lineDiscount)}</td>
                              {!readOnly && (
                                <td className={entryCellClass('center')}>
                                  <RemoveLineButton name={l.drugName} onClick={() => removeLine(l.key)} />
                                </td>
                              )}
                            </tr>
                          );
                        })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
        </div>

        {/* Cột PHẢI cố định 320px — Chiết khấu + Thanh toán xếp DỌC, LUÔN hiện (không cần bấm mở). */}
        {receiptType === 'PURCHASE' && (
          <div className="flex min-h-0 flex-col gap-5 overflow-y-auto overflow-x-hidden scroll-hover">
            <div className="flex-shrink-0 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-2 flex items-center gap-3">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Chiết khấu</span>
                {!readOnly && <TwoOptionToggle options={DISCOUNT_MODE_OPTIONS} value={discountMode} onChange={setDiscountMode} />}
                {readOnly && discountMode && <span className="text-xs font-semibold text-slate-600">{DISCOUNT_MODE_OPTIONS.find((o) => o.value === discountMode)?.label}</span>}
              </div>
              {discountMode === 'TOTAL' ? (
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-800">Cách tính</label>
                    <TwoOptionToggle options={DISCOUNT_TYPE_OPTIONS} value={totalDiscountType} disabled={readOnly} onChange={(v) => v && setTotalDiscountType(v)} />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-800">Giá trị</label>
                    {totalDiscountType === 'PERCENT' ? (
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={readOnly}
                        value={totalDiscountValue ?? ''}
                        onChange={(e) => setTotalDiscountValue(e.target.value ? Number(e.target.value) : undefined)}
                        className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-semibold text-slate-900 disabled:bg-slate-50"
                      />
                    ) : (
                      <MoneyInput
                        id="receipt-total-discount-value"
                        value={totalDiscountValue}
                        onChange={setTotalDiscountValue}
                        disabled={readOnly}
                        className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-semibold text-slate-900 disabled:bg-slate-50"
                      />
                    )}
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-800">
                      Lý do <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={totalDiscountReason}
                      disabled={readOnly}
                      onChange={(e) => setTotalDiscountReason(e.target.value)}
                      placeholder="Vd: chiết khấu đơn hàng lớn"
                      className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-semibold text-slate-900 disabled:bg-slate-50"
                    />
                  </div>
                </div>
              ) : discountMode === 'PER_LINE' ? (
                <p className="text-xs text-slate-500">Nhập trực tiếp % chiết khấu ở cột "Chiết khấu" trong bảng mặt hàng bên dưới.</p>
              ) : null}
            </div>

            {showPaymentSection && (
              <BoxedSection badge="Thanh toán" className="flex-shrink-0">
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-800">Trả ngay cho NCC</label>
                    <MoneyInput
                      id="receipt-prepaid-amount"
                      value={prepaidAmount}
                      onChange={setPrepaidAmount}
                      disabled={readOnly}
                      className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-semibold text-slate-900 disabled:bg-slate-50"
                    />
                    {!readOnly && (
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPrepaidAmount(0)}
                          className="rounded-full border-2 border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-400 hover:bg-brand-teal-tint"
                        >
                          Không trả (ghi nợ hết)
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrepaidAmount(netAmount)}
                          className="rounded-full border-2 border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-400 hover:bg-brand-teal-tint"
                        >
                          Trả hết {formatVnd(netAmount)}
                        </button>
                      </div>
                    )}
                    {prepaidExceedsPayable && <p className="mt-1.5 text-xs font-semibold text-rose-600">Số tiền trả ngay không được vượt quá tiền phải trả NCC.</p>}
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-800">
                      Phương thức {(prepaidAmount ?? 0) > 0 && <span className="text-rose-500">*</span>}
                    </label>
                    <Combobox
                      id="receipt-prepaid-payment-method"
                      value={prepaidPaymentMethodCode}
                      onChange={setPrepaidPaymentMethodCode}
                      disabled={readOnly}
                      placeholder="— Chọn —"
                      options={paymentMethods.map((m) => ({ value: m.code, label: m.name }))}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-slate-800">
                      Quỹ chi {(prepaidAmount ?? 0) > 0 && <span className="text-rose-500">*</span>}
                    </label>
                    <Combobox
                      id="receipt-prepaid-cash-account"
                      value={prepaidCashAccountId}
                      onChange={setPrepaidCashAccountId}
                      disabled={readOnly}
                      placeholder="— Chọn —"
                      options={cashAccounts.map((a) => ({ value: a.id, label: a.name }))}
                    />
                  </div>
                </div>
                <div className="mt-4 rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
                  <div className="flex items-baseline justify-between gap-3 font-semibold text-blue-900">
                    <span>Ghi vào công nợ NCC</span>
                    <span className="whitespace-nowrap text-lg font-semibold">{formatVnd(Math.max(remainingToDebt, 0))}</span>
                  </div>
                  {/* 2 dòng riêng, mỗi dòng 1 cặp nhãn/giá trị ngắn (phản hồi trực tiếp) — thay câu
                      dài "Công nợ hiện tại... → sau khi Duyệt phiếu" từng chạy chữ khi khung hẹp
                      (380px) và số tiền lớn. */}
                  <div className="mt-1.5 space-y-1 border-t border-blue-200 pt-1.5 text-xs font-medium text-blue-800">
                    <div className="flex items-baseline justify-between gap-2">
                      <span>Công nợ hiện tại</span>
                      <span className="whitespace-nowrap font-semibold">{formatVnd(currentDebtBalance)}</span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <span>Công nợ sau khi duyệt</span>
                      <span className="whitespace-nowrap font-semibold">{formatVnd(currentDebtBalance + Math.max(remainingToDebt, 0))}</span>
                    </div>
                  </div>
                </div>
              </BoxedSection>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-shrink-0 items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-4 py-3 shadow-sm">
        {discountAmount > 0 ? (
          <div className="text-sm">
            <div className="flex justify-between gap-6 text-slate-600">
              <span>Tổng tiền hàng</span>
              <span className="font-semibold text-slate-900">{formatVnd(totalAmount)}</span>
            </div>
            <div className="flex justify-between gap-6 text-slate-600">
              <span>Chiết khấu</span>
              <span className="font-semibold text-rose-600">-{formatVnd(discountAmount)}</span>
            </div>
            <div className="mt-0.5 flex justify-between gap-6 border-t border-slate-200 pt-0.5">
              <span className="font-semibold text-slate-900">Thành tiền</span>
              <span className="text-lg font-semibold text-slate-900">{formatVnd(netAmount)}</span>
            </div>
          </div>
        ) : (
          <div className="flex-none whitespace-nowrap text-sm font-semibold text-slate-600">
            Tổng cộng: <span className="ml-1 text-lg font-semibold text-slate-900">{formatVnd(totalAmount)}</span>
          </div>
        )}
        {formError && <p className="text-sm font-medium text-rose-600">{formError}</p>}
        {!readOnly && (
          <div className="flex flex-none gap-2">
            {/* Nhân viên nhập kho không có quyền `stock_receipt.approve` (Trưởng kho mới duyệt) —
                CHỈ nút này, đổi nhãn cho rõ đây là bước nộp phiếu chờ duyệt (nút KHÔNG đụng tồn
                kho, cùng hành vi "Lưu nháp" cũ, chỉ khác cách gọi tên — cùng đợt sửa `stock_count`
                22/09/2026, chủ dự án phát hiện). */}
            <Button type="button" variant={canApprove ? 'secondary' : 'primary'} loading={saving} onClick={() => void handleSave(false)}>
              {canApprove ? 'Lưu nháp' : 'Lưu & chuyển duyệt'}
            </Button>
            {canApprove && (
              <Button type="button" loading={saving} onClick={() => void handleSave(true)}>
                Lưu &amp; Duyệt ngay
              </Button>
            )}
          </div>
        )}
        {/* In phiếu — CHỈ phiếu ĐÃ DUYỆT chưa huỷ, bổ sung 22/09/2026 theo yêu cầu chủ dự án
            (`docs/DECISIONS.md` #171). */}
        {readOnly && receiptQuery.data?.status === 'POSTED' && !receiptQuery.data.voided && (
          <PrintButton documentType="STOCK_RECEIPT" onPrint={handlePrint}>In phiếu</PrintButton>
        )}
      </div>

      {printing && receiptQuery.data && (
        <StockReceiptPrintView receipt={receiptQuery.data} unitNameByCode={unitNameByCode} />
      )}

      {headerDialogOpen && (
        <StockReceiptHeaderDialog
          dataSources={dataSources}
          initial={{ receiptType, warehouseId, supplierId, supplierInvoiceNo, occurredAt, note }}
          warehouseOptions={warehouseOptions}
          supplierOptions={supplierOptions}
          hasLines={lines.length > 0}
          lockedByOrder={purchaseOrderId !== ''}
          allowSimpleClose={isEdit || Boolean(warehouseId)}
          onCancel={handleHeaderCancel}
          onSave={handleHeaderSave}
        />
      )}

      {sourceSearchOpen && (
        <SourceIssueSearchDialog
          warehouseId={warehouseId}
          warehouseName={warehousesQuery.data?.items.find((w) => w.id === warehouseId)?.name ?? 'kho này'}
          excludeReceiptId={id}
          currentIssueId={sourceIssueId}
          onPick={handlePickSourceLines}
          onClose={() => setSourceSearchOpen(false)}
        />
      )}

      {quickAddOpen && (
        <QuickAddItemDialog
          initialName={drugQuery.trim()}
          submitLabel="Thêm vào phiếu"
          onClose={() => setQuickAddOpen(false)}
          onCreated={(drug) => {
            addLine(drug);
            setQuickAddOpen(false);
          }}
        />
      )}
    </div>
  );
}
