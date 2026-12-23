import { Fragment, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowCounterClockwise, ArrowLeft, Bank, CheckCircle, CreditCard, MinusCircle, Money, Receipt, Wallet, Warning, XCircle } from '@phosphor-icons/react';
import type { CombinedInvoicePrintResponse, DiscountType, PaymentMethod } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { PrintButton } from '../../shared/print/PrintButton';
import { CancelEncounterDialog } from '../../shared/ui/CancelEncounterDialog';
import { CashTenderPills } from '../../shared/ui/CashTenderPills';
import { TwoOptionToggle } from '../../shared/ui/TwoOptionToggle';
import { EmptyState } from '../../shared/ui/EmptyState';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { MoneyInput } from '../../shared/ui/MoneyInput';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TABLE_FOOT_ROW_CLASS, TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, bodyCellClass, bodyRowClass, headCellClass } from '../../shared/ui/table-style';
import { formatVnd } from '../../shared/format/currency';
import { splitDateTimeVn } from '../../shared/format/time';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import { useWalletMixedPaymentEnabledQuery } from '../clinic/clinic.queries';
import { OpenShiftDialog } from '../cashier-shift/OpenShiftDialog';
import { useCurrentCashierShiftQuery } from '../cashier-shift/cashier-shift.queries';
import { useCashierShiftRequiredEnabledQuery } from '../clinic/clinic.queries';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { useWalletQuery } from '../patient-wallet/patient-wallet.queries';
import { InvoiceCombinedPrintView } from './InvoiceCombinedPrintView';
import { useInsuranceEnabledQuery } from '../clinic/clinic.queries';
import { useInvoiceInsuranceQuery } from '../insurance-card/insurance-card.queries';
import { InvoicePrintView } from './InvoicePrintView';
import { RefundDrugItemsDialog } from './RefundDrugItemsDialog';
import { ServiceDeclineDialog } from './ServiceDeclineDialog';
import { VaccinationRefundDialog } from './VaccinationRefundDialog';
import { useModulePackEnabled } from '../module-pack/module-pack.queries';
import {
  useApplyInvoiceDiscountMutation,
  useBillingInvoiceQuery,
  useMarkInvoicePaidMutation,
  usePayInvoiceWithWalletMutation,
  usePrintCombinedInvoicesMutation,
  usePrintInvoiceMutation,
  useRefundInvoiceMutation,
  useRevertInvoicePaymentMutation,
  useSaveInvoiceDraftMutation,
  useTopUpAndPayInvoiceWithWalletMutation,
} from './invoice.queries';
import type { BillingScope } from './invoice.api';

/** Icon riêng cho 3 mã mặc định (seed sẵn — CASH/BANK_TRANSFER ở migration `20260827121000_seed_payment_method_catalog`, WALLET ở `20260909100000_patient_wallet`) — mã tuỳ biến khác dùng icon chung. */
const PAYMENT_METHOD_ICON: Record<string, typeof Money> = {
  CASH: Money,
  BANK_TRANSFER: Bank,
  WALLET: Wallet,
};

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60_000);
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const hh = String(vn.getUTCHours()).padStart(2, '0');
  const min = String(vn.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${min} · ${dd}/${mm}/${vn.getUTCFullYear()}`;
}

const methodChipBase = 'flex items-center justify-center gap-1.5 rounded-md border-2 px-3 py-2 text-[14px] font-semibold transition-colors';
const methodChipUnselected = 'border-slate-300 bg-white text-slate-700 hover:border-blue-400 hover:bg-brand-teal-tint';
const methodChipSelected = 'border-brand-teal bg-brand-teal text-white';

// Chiết khấu — nhập inline (không popup, chốt qua AskUserQuestion): 2 lựa chọn %/Tiền dùng
// `TwoOptionToggle` (shared/ui) cho cả khối "Chiết khấu tổng" lẫn từng dòng dịch vụ trong bảng.
const DISCOUNT_TYPE_OPTIONS = [
  { value: 'PERCENT', label: '%' },
  { value: 'AMOUNT', label: 'VNĐ' },
] as const;

// Mặc định chỉ hiện 2 lựa chọn cách chiết khấu — chọn 1 trong 2 mới hiện ô nhập tương ứng (chốt
// theo yêu cầu trực tiếp), chưa chọn gì = giữ nguyên UNPAID không chiết khấu.
const DISCOUNT_MODE_OPTIONS = [
  { value: 'PER_LINE', label: 'Từng dịch vụ' },
  { value: 'TOTAL', label: 'Toàn hoá đơn' },
] as const;

/**
 * "Chi tiết thanh toán" (Sprint 5/6, BIL-01→04) — trang riêng (không phải slide-over), đúng mockup
 * đã duyệt qua Artifact trước khi code (tham khảo bố cục MedPOS). Chưa thu: chọn phương thức +
 * (nếu tiền mặt) máy tính tiền khách đưa/tiền trả lại, "Lưu tạm" (F8, không đổi status) + "Thu tiền
 * & In phiếu" (F9). Đã thu: "In lại phiếu" + "Đánh dấu chưa thu" (yêu cầu lý do).
 */
export function InvoiceDetailPage() {
  // Hai đường vào: theo lượt khám (`/billing/:encounterId`) hoặc hoá đơn "Gói tiêm" (`/billing/pack/:packInvoiceId`, #341 lát 3b — không có lượt khám).
  const { encounterId = '', packInvoiceId } = useParams<{ encounterId: string; packInvoiceId: string }>();
  const isPackRoute = packInvoiceId !== undefined;
  const scope: BillingScope = useMemo(() => (packInvoiceId !== undefined ? { packInvoiceId } : { encounterId }), [packInvoiceId, encounterId]);
  const navigate = useNavigate();
  // Kho Thuốc GĐ3 (#165) — `?invoiceId=` tuỳ chọn mở đúng hoá đơn cụ thể (hoá đơn thuốc riêng),
  // khác hoá đơn SERVICE mặc định khi bấm từ "Danh sách Thu ngân"/nút "Xem hoá đơn" sau khi phát thuốc.
  const [searchParams] = useSearchParams();
  const invoiceIdParam = searchParams.get('invoiceId') ?? undefined;
  const currentUser = useAuthStore((s) => s.user);
  const collectedByName = currentUser?.displayName ?? currentUser?.fullName ?? '';
  const canRefund = useHasPermission('invoice', 'refund');
  // #203 — quyền RIÊNG hoàn tiền từng dòng thuốc (mặc định lễ tân + quản trị), khác `invoice.refund` ở trên.
  const canRefundDrug = useHasPermission('invoice', 'refund_drug');
  // #280 — quyền HẸP của quầy (lễ tân + quản lý): bỏ dịch vụ kỹ thuật khách không làm. KHÁC `clinical_order.create` (thêm chỉ định — việc lâm sàng của bác sĩ).
  const canDeclineService = useHasPermission('invoice', 'cancel_service');
  // #341 lát 4d — hoàn tiền mũi tiêm lẻ "Không tiêm": dùng chung quyền hẹp ở trên (chủ dự án chốt 19/12/2026), chỉ khi công ty bật gói Tiêm chủng.
  const vaccinationEnabled = useModulePackEnabled('vaccination').enabled;
  const canPrint = useHasPermission('invoice', 'print');
  // Phiếu thu tổng hợp — dữ liệu bản in gộp; có giá trị thì `InvoiceCombinedPrintView` được render
  // THAY `InvoicePrintView` (CSS in chỉ chịu 1 `.print-area` tại 1 thời điểm), in xong tự xoá.
  const [combinedPrint, setCombinedPrint] = useState<CombinedInvoicePrintResponse | null>(null);

  const invoiceQuery = useBillingInvoiceQuery(scope, invoiceIdParam);
  // Thẻ BHYT đã chụp để IN trên phiếu thu (S2-04, #243) — chỉ gọi khi công tắc "Áp dụng BHYT" bật; ô tích của bản mẫu quyết định có in hay không. Hoá đơn gói không có lượt khám để chụp thẻ.
  const insuranceEnabledQuery = useInsuranceEnabledQuery();
  const invoiceInsuranceQuery = useInvoiceInsuranceQuery(encounterId, !isPackRoute && insuranceEnabledQuery.data?.enabled === true);
  const paymentMethodQuery = useReferenceCatalogQuery('PAYMENT_METHOD');
  // "Thu tiền" đòi có ca thu ngân đang mở (đối soát tiền mặt, #chốt-ca) — không chặn cả trang, chỉ
  // chặn đúng thao tác chạm tới tiền (chốt qua AskUserQuestion, đảo hướng 2026-09-03). Công tắc
  // "Yêu cầu mở ca trước khi thu tiền" (2026-09-04) cho phòng khám nhỏ tắt hẳn gate này — mặc định
  // `true` trong lúc đang tải để giữ đúng hành vi an toàn cũ (chỉ suy đoán "không cần gate" sau khi
  // biết chắc tenant đã chủ động tắt).
  const shiftRequiredQuery = useCashierShiftRequiredEnabledQuery();
  const shiftRequired = shiftRequiredQuery.data?.enabled ?? true;
  const currentShiftQuery = useCurrentCashierShiftQuery();
  const openShift = currentShiftQuery.data?.openShift ?? null;
  const shiftFeatureUnavailable = currentShiftQuery.isError && currentShiftQuery.error instanceof ApiError && currentShiftQuery.error.code === 'PERMISSION_DENIED';
  const [openShiftDialogVisible, setOpenShiftDialogVisible] = useState(false);
  // Hành động đang chờ mở ca xong: thu tiền (mặc định), thu bằng ví (giữ số nạp thêm nếu có), mở dialog hoàn tiền thuốc (#203) hoặc bỏ dịch vụ (#280).
  const [afterOpenShift, setAfterOpenShift] = useState<{ kind: 'pay' } | { kind: 'pay-wallet'; topUpAmount?: number } | { kind: 'refund-drug' } | { kind: 'decline' } | { kind: 'refund-vaccination' }>({ kind: 'pay' });
  const [refundDrugOpen, setRefundDrugOpen] = useState(false);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [refundVaccinationOpen, setRefundVaccinationOpen] = useState(false);
  const invoice = invoiceQuery.data ?? null;
  const paymentMethods = useMemo(() => paymentMethodQuery.data?.items.filter((i) => i.isActive) ?? [], [paymentMethodQuery.data]);
  const paymentMethodName = (code: PaymentMethod | null) => paymentMethods.find((i) => i.code === code)?.name ?? code ?? '—';
  // Ví tạm ứng — chip riêng tách khỏi lưới phương thức thường (mockup đã chốt), nhóm còn lại
  // KHÔNG hiện 'WALLET' lần thứ 2 trong lưới.
  const nonWalletMethods = useMemo(() => paymentMethods.filter((i) => i.code !== 'WALLET'), [paymentMethods]);

  const walletQuery = useWalletQuery(invoice?.patientId ?? '');
  const wallet = walletQuery.data ?? null;
  const walletActive = wallet?.status === 'ACTIVE';
  // Dùng chiếu tự-phục vụ (KHÔNG `useClinicSettingsQuery` — lễ tân/thu ngân không có `clinic_config.read`, docs/DECISIONS.md #208).
  const walletMixedQuery = useWalletMixedPaymentEnabledQuery();
  const mixedPaymentEnabled = walletMixedQuery.data?.enabled ?? false;

  useBreadcrumb([{ label: 'Thu ngân', to: '/billing' }, { label: invoice?.invoiceNo ?? 'Chi tiết thanh toán' }]);

  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [cashReceived, setCashReceived] = useState<number | undefined>(undefined);
  const [useHybrid, setUseHybrid] = useState(false);
  const [hybridRemainderMethod, setHybridRemainderMethod] = useState('');
  const [revertReason, setRevertReason] = useState('');
  const [revertOpen, setRevertOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // #085 — "Khách bỏ về/Huỷ lượt khám" ngay tại đây (dùng chung CancelEncounterDialog) + "Hoàn
  // tiền" riêng cho phiếu đã thu của lượt khám đã huỷ, bắt buộc lý do.
  const [cancelOpen, setCancelOpen] = useState(false);
  const [refundReason, setRefundReason] = useState('');
  const [refundOpen, setRefundOpen] = useState(false);
  // "Nạp phần thiếu"/"Nạp mức chuẩn" — bấm là nạp tiền + trừ ví + đóng phiếu ngay (1 thao tác, theo
  // PRD), nhưng KHÔNG được chạy thẳng không hỏi lại — giữ số tiền dự định nạp ở đây để mở dialog
  // xác nhận trước, tránh bấm nhầm làm mất tiền (chủ dự án phản hồi trực tiếp, đúng khuôn xác nhận
  // của RefundDialog/CancelEncounterDialog — mọi thao tác đụng tiền trong app đều qua 1 bước xác nhận).
  const [quickTopUpAmount, setQuickTopUpAmount] = useState<number | null>(null);
  // "Nhập số khác" — cho gõ tay 1 mức nạp tuỳ ý ngay tại khối gợi ý (khác 2 mức có sẵn), dùng
  // chung dialog xác nhận với `quickTopUpAmount` ở trên.
  const [customTopUpOpen, setCustomTopUpOpen] = useState(false);
  const [customTopUpAmount, setCustomTopUpAmount] = useState<number | undefined>(undefined);
  // Chiết khấu — nhập inline (không popup): mặc định chỉ hiện 2 lựa chọn "Từng dịch vụ"/"Toàn hoá
  // đơn" (chốt theo yêu cầu trực tiếp), chọn 1 trong 2 mới hiện ô nhập tương ứng — `null` = chưa
  // chọn gì (đúng trạng thái phiếu chưa có chiết khấu). `discountReason` dùng CHUNG cho cả 2 cách.
  const [discountReason, setDiscountReason] = useState('');
  const [discountError, setDiscountError] = useState<string | null>(null);
  const [discountEditMode, setDiscountEditMode] = useState<'TOTAL' | 'PER_LINE' | null>(null);
  const [totalDiscountType, setTotalDiscountType] = useState<DiscountType>('PERCENT');
  const [totalDiscountValue, setTotalDiscountValue] = useState<number | undefined>(undefined);
  // Mỗi dòng LUÔN có sẵn `type` (mặc định PERCENT, giống khung tổng — chốt theo yêu cầu trực tiếp)
  // — "không chiết khấu dòng này" chỉ được biểu diễn bằng `value` rỗng, không phải `type` rỗng, để
  // tránh trạng thái dở dang "đã chọn kiểu nhưng chưa gõ số" gửi lên nửa vời.
  const [lineDiscounts, setLineDiscounts] = useState<Record<string, { type: DiscountType; value: number | undefined }>>({});

  // Ví tạm ứng — số tiền còn thiếu nếu chọn WALLET (0 nếu đủ hoặc chưa chọn WALLET). Dùng
  // `dueAmount` (sau chiết khấu), KHÔNG phải `totalAmount` (gross).
  const walletShortfall = method === 'WALLET' && invoice ? Math.max(0, invoice.dueAmount - (wallet?.balance ?? 0)) : 0;
  const walletCovered = method === 'WALLET' && invoice ? Math.min(wallet?.balance ?? 0, invoice.dueAmount) : 0;

  // Khôi phục "Lưu tạm" (F8) nếu có — nạp đúng 1 lần khi dữ liệu về, không ghi đè lúc người dùng đang gõ dở.
  useEffect(() => {
    if (invoice && invoice.status === 'UNPAID') {
      if (invoice.pendingPaymentMethod) setMethod(invoice.pendingPaymentMethod);
      if (invoice.pendingCashReceivedAmount !== null) setCashReceived(invoice.pendingCashReceivedAmount);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice?.id]);

  // Chiết khấu — nạp lại đúng trạng thái đã lưu mỗi khi `discountMode` đổi (kể cả do CHÍNH lượt
  // lưu vừa rồi của trang này) — không nạp lại theo mọi refetch khác (đổi phương thức thanh
  // toán...) để không ghi đè lúc người dùng đang gõ dở ở phần chiết khấu. RIÊNG "Lý do" KHÔNG nạp
  // sẵn từ `invoice.discountReason` (chốt theo yêu cầu trực tiếp) — mỗi lần sửa chiết khấu phải tự
  // gõ lý do MỚI, tránh vô tình giữ nguyên lý do cũ không còn đúng cho lần sửa này.
  useEffect(() => {
    if (invoice) {
      setDiscountEditMode(invoice.discountMode === 'NONE' ? null : invoice.discountMode);
      setTotalDiscountType(invoice.discountType ?? 'PERCENT');
      setTotalDiscountValue(invoice.discountValue ?? undefined);
      setLineDiscounts(Object.fromEntries(invoice.lines.map((l) => [l.id, { type: l.discountType ?? 'PERCENT', value: l.discountValue ?? undefined }])));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice?.id, invoice?.discountMode]);

  const payMutation = useMarkInvoicePaidMutation(scope);
  const payWithWalletMutation = usePayInvoiceWithWalletMutation(scope);
  const topUpAndPayMutation = useTopUpAndPayInvoiceWithWalletMutation(scope);
  const revertMutation = useRevertInvoicePaymentMutation(scope);
  const draftMutation = useSaveInvoiceDraftMutation(scope);
  const printMutation = usePrintInvoiceMutation(scope, invoice?.id);
  // In gộp + chiết khấu chỉ có ở hoá đơn theo lượt khám (hoá đơn gói ẩn hai khối này — giá gói chốt lúc bán).
  const printCombinedMutation = usePrintCombinedInvoicesMutation(encounterId);
  const refundMutation = useRefundInvoiceMutation(scope);
  const discountMutation = useApplyInvoiceDiscountMutation(encounterId);
  const isPackInvoice = invoice?.invoiceType === 'VACCINE_PACK';
  // Đổi sản phẩm trong gói (#341 mục 5c): phiếu thu thêm đã thu hoàn cùng lúc khi hoàn cả gói; phiếu thu thêm chỉ về phiếu gốc.
  const paidTopUps = isPackInvoice && invoice && !invoice.packTopUp ? invoice.otherInvoices.filter((o) => o.packTopUp && o.status === 'PAID') : [];
  const packOriginalInvoiceNo = invoice?.packTopUp ? (invoice.otherInvoices.find((o) => o.invoiceType === 'VACCINE_PACK' && !o.packTopUp)?.invoiceNo ?? null) : null;

  /** Chiết khấu — tự lưu khi rời ô nhập (chốt qua AskUserQuestion), lý do dùng CHUNG bắt buộc. */
  function requireDiscountReason(): string | null {
    const trimmed = discountReason.trim();
    if (!trimmed) {
      setDiscountError('Nhập lý do trước khi lưu chiết khấu.');
      return null;
    }
    setDiscountError(null);
    return trimmed;
  }

  async function saveTotalDiscount() {
    if (!invoice) return;
    const hasValue = !!totalDiscountValue && totalDiscountValue > 0;
    // Không có gì thay đổi thật (ô đang trống, phiếu vốn cũng chưa có chiết khấu) — bỏ qua êm,
    // KHÔNG đòi lý do (tránh báo lỗi phiền khi người dùng chỉ lỡ bấm vào rồi rời ô ngay).
    if (!hasValue && invoice.discountMode === 'NONE') return;
    const reason = requireDiscountReason();
    if (reason === null) return;
    try {
      if (!hasValue) {
        await discountMutation.mutateAsync({ mode: 'NONE', invoiceId: invoice.id, reason, version: invoice.version });
      } else {
        await discountMutation.mutateAsync({ mode: 'TOTAL', invoiceId: invoice.id, discountType: totalDiscountType, discountValue: totalDiscountValue!, reason, version: invoice.version });
      }
    } catch (err) {
      setDiscountError(err instanceof ApiError ? err.message : 'Có lỗi xảy ra, vui lòng thử lại.');
    }
  }

  async function saveLineDiscounts() {
    if (!invoice) return;
    const lines = invoice.lines.map((l) => {
      const draft = lineDiscounts[l.id];
      const hasValue = !!draft?.value && draft.value > 0;
      return { lineId: l.id, discountType: hasValue ? draft!.type : null, discountValue: hasValue ? draft!.value! : null };
    });
    const hasAny = lines.some((l) => l.discountType !== null);
    if (!hasAny && invoice.discountMode === 'NONE') return;
    const reason = requireDiscountReason();
    if (reason === null) return;
    try {
      if (!hasAny) {
        await discountMutation.mutateAsync({ mode: 'NONE', invoiceId: invoice.id, reason, version: invoice.version });
      } else {
        await discountMutation.mutateAsync({ mode: 'PER_LINE', invoiceId: invoice.id, lines, reason, version: invoice.version });
      }
    } catch (err) {
      setDiscountError(err instanceof ApiError ? err.message : 'Có lỗi xảy ra, vui lòng thử lại.');
    }
  }

  function updateLineDiscount(lineId: string, patch: Partial<{ type: DiscountType; value: number | undefined }>) {
    setLineDiscounts((prev) => ({ ...prev, [lineId]: { type: prev[lineId]?.type ?? 'PERCENT', value: prev[lineId]?.value, ...patch } }));
  }

  const changeAmount = method === 'CASH' && cashReceived !== undefined ? cashReceived - (invoice?.dueAmount ?? 0) : null;

  async function handlePay(shiftJustOpened = false) {
    if (!invoice) return;
    // Chưa có ca thu ngân nào đang mở — bật popup "Mở ca" trước, mở xong tự chạy lại đúng thao tác
    // thu tiền này (không bắt bấm "Thu tiền" lại lần 2). Bỏ hẳn khi tenant đã tắt "Yêu cầu mở ca
    // trước khi thu tiền" (phòng khám nhỏ 1 người kiêm tiếp nhận/thu ngân/khám).
    // `shiftJustOpened`: gọi từ `onSuccess` của hộp Mở ca — closure lúc đó còn `openShift = null` (truy vấn ca chưa kịp tải lại),
    // không bỏ qua cổng thì lại bật hộp Mở ca (đã ẩn) rồi thoát, phiếu không được thu.
    if (!shiftJustOpened && shiftRequired && !shiftFeatureUnavailable && !openShift) {
      setAfterOpenShift({ kind: 'pay' });
      setOpenShiftDialogVisible(true);
      return;
    }
    setError(null);
    try {
      await payMutation.mutateAsync({ invoiceId: invoice.id, method, version: invoice.version });
      setTimeout(() => window.print(), 100);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Có lỗi xảy ra, vui lòng thử lại.');
    }
  }

  /** Ví tạm ứng — trừ ví hiện có (`topUpAmount` bỏ trống) hoặc nạp thêm rồi trừ ngay (2 nút gợi ý khi thiếu).
   * Trả `true`/`false` để nơi gọi (dialog xác nhận "Nạp phần thiếu"/"Nạp mức chuẩn") biết đóng dialog
   * đúng lúc thành công — KHÔNG đóng khi lỗi, để lỗi vẫn hiện + giữ dialog cho thử lại. */
  async function handlePayWithWallet(topUpAmount?: number, shiftJustOpened = false): Promise<boolean> {
    if (!invoice) return false;
    if (!shiftJustOpened && shiftRequired && !shiftFeatureUnavailable && !openShift) {
      setAfterOpenShift({ kind: 'pay-wallet', topUpAmount });
      // Đóng hộp "Nạp tiền & thu ngay" (nếu đang mở) — nó nằm đè lên hộp Mở ca, bấm "Xác nhận mở ca" không được. Số nạp đã giữ ở trên, mở ca xong tự chạy tiếp.
      setQuickTopUpAmount(null);
      setOpenShiftDialogVisible(true);
      return false;
    }
    setError(null);
    try {
      const remainderPaymentMethodCode = useHybrid && hybridRemainderMethod ? hybridRemainderMethod : undefined;
      if (topUpAmount) {
        await topUpAndPayMutation.mutateAsync({
          invoiceId: invoice.id,
          version: invoice.version,
          topUpAmount,
          topUpPaymentMethodCode: 'CASH',
          remainderPaymentMethodCode,
        });
      } else {
        await payWithWalletMutation.mutateAsync({ invoiceId: invoice.id, version: invoice.version, remainderPaymentMethodCode });
      }
      setTimeout(() => window.print(), 100);
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Có lỗi xảy ra, vui lòng thử lại.');
      return false;
    }
  }

  function closeTopUpDialogs() {
    setQuickTopUpAmount(null);
    setCustomTopUpOpen(false);
    setCustomTopUpAmount(undefined);
  }

  /** #203 — hoàn tiền thuốc có thể chi tiền mặt ra khỏi két, nên cùng cổng "phải có ca đang mở" như thu tiền. */
  function handleOpenRefundDrug() {
    if (shiftRequired && !shiftFeatureUnavailable && !openShift) {
      setAfterOpenShift({ kind: 'refund-drug' });
      setOpenShiftDialogVisible(true);
      return;
    }
    setRefundDrugOpen(true);
  }

  /**
   * #280 — phiếu ĐÃ THU thì bỏ dịch vụ = hoàn tiền (có thể chi tiền mặt ra khỏi két) nên cùng cổng "phải có ca đang mở" như hoàn tiền thuốc; phiếu CHƯA THU chỉ gỡ dòng,
   * không có tiền nào di chuyển nên mở thẳng.
   */
  function handleOpenDecline() {
    if (invoice?.status === 'PAID' && shiftRequired && !shiftFeatureUnavailable && !openShift) {
      setAfterOpenShift({ kind: 'decline' });
      setOpenShiftDialogVisible(true);
      return;
    }
    setDeclineOpen(true);
  }

  /** #341 lát 4d — hoàn tiền tiêm lẻ chi tiền ra khỏi két nên cùng cổng "phải có ca đang mở" như hoàn tiền thuốc. */
  function handleOpenRefundVaccination() {
    if (shiftRequired && !shiftFeatureUnavailable && !openShift) {
      setAfterOpenShift({ kind: 'refund-vaccination' });
      setOpenShiftDialogVisible(true);
      return;
    }
    setRefundVaccinationOpen(true);
  }

  async function handleSaveDraft() {
    if (!invoice) return;
    setError(null);
    try {
      await draftMutation.mutateAsync({ invoiceId: invoice.id, pendingPaymentMethod: method, pendingCashReceivedAmount: cashReceived ?? null, version: invoice.version });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Có lỗi xảy ra, vui lòng thử lại.');
    }
  }

  async function handlePrintAgain() {
    if (!invoice) return;
    await printMutation.mutateAsync();
    setTimeout(() => window.print(), 100);
  }

  // Phiếu thu tổng hợp — số phiếu THỰC SỰ có trong bản in (phiếu huỷ bị loại). Chỉ hiện nút khi ≥2.
  const combinedInvoiceCount = invoice ? [invoice.status, ...invoice.otherInvoices.map((o) => o.status)].filter((s) => s !== 'CANCELLED').length : 0;
  const showCombinedPrint = canPrint && combinedInvoiceCount >= 2;

  async function handlePrintCombined() {
    setError(null);
    try {
      setCombinedPrint(await printCombinedMutation.mutateAsync());
      setTimeout(() => window.print(), 100);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Có lỗi xảy ra, vui lòng thử lại.');
    }
  }

  // In xong (hoặc huỷ hộp thoại in) trình duyệt bắn `afterprint` — trả về bản in lẻ mặc định.
  useEffect(() => {
    if (!combinedPrint) return;
    const handleAfterPrint = () => setCombinedPrint(null);
    window.addEventListener('afterprint', handleAfterPrint, { once: true });
    return () => window.removeEventListener('afterprint', handleAfterPrint);
  }, [combinedPrint]);

  async function handleRevert() {
    if (!invoice || revertReason.trim() === '') return;
    setError(null);
    try {
      await revertMutation.mutateAsync({ invoiceId: invoice.id, reason: revertReason.trim(), version: invoice.version });
      setRevertOpen(false);
      setRevertReason('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Có lỗi xảy ra, vui lòng thử lại.');
    }
  }

  async function handleRefund(e: React.FormEvent) {
    e.preventDefault();
    if (!invoice || refundReason.trim() === '') return;
    setError(null);
    try {
      await refundMutation.mutateAsync({ invoiceId: invoice.id, reason: refundReason.trim(), version: invoice.version });
      setRefundOpen(false);
      setRefundReason('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Có lỗi xảy ra, vui lòng thử lại.');
    }
  }

  // Kho Thuốc GĐ3 (#163 điểm 10, sửa lại đủ ở #165) — nhóm dòng theo nguồn: 1 nhóm "Dịch vụ khám"
  // (mọi dòng `lineSource==='SERVICE'`) + 1 nhóm/`stockIssueNo` cho dòng `lineSource==='DRUG'`.
  const lineGroups = useMemo(() => {
    const groups: { key: string; label: string; dotClassName: string; subtotal: number; lines: NonNullable<typeof invoice>['lines'] }[] = [];
    for (const line of invoice?.lines ?? []) {
      // Cận lâm sàng GĐ3 (#212) — nhóm thứ 3 "Cận lâm sàng — Phiếu CLS...": dòng chỉ định lẻ + dòng gói cùng 1 phiếu chỉ định.
      // Hoá đơn "Gói tiêm" (#341 lát 3b) — cả gói là một dòng, nhóm "Gói tiêm". Mũi tiêm lẻ (#341 lát 4a) — nhóm "Tiêm chủng — Phiếu chỉ định tiêm CĐT...".
      const key =
        line.lineSource === 'SERVICE' || line.lineSource === 'VACCINE_PACK'
          ? line.lineSource
          : line.lineSource === 'PARACLINICAL'
            ? `CLS:${line.clinicalOrderNo ?? ''}`
            : line.lineSource === 'VACCINATION'
              ? `VAC:${line.vaccinationOrderNo ?? ''}`
              : `DRUG:${line.stockIssueNo ?? ''}`;
      let group = groups.find((g) => g.key === key);
      if (!group) {
        group = {
          key,
          label:
            line.lineSource === 'SERVICE'
              ? 'Dịch vụ khám'
              : line.lineSource === 'VACCINE_PACK'
                ? 'Gói tiêm'
                : line.lineSource === 'PARACLINICAL'
                  ? `Cận lâm sàng — Phiếu chỉ định ${line.clinicalOrderNo ?? ''}`
                  : line.lineSource === 'VACCINATION'
                    ? `Tiêm chủng — Phiếu chỉ định tiêm ${line.vaccinationOrderNo ?? ''}`
                    : `Tiền thuốc — Phiếu xuất ${line.stockIssueNo}`,
          dotClassName:
            line.lineSource === 'SERVICE'
              ? 'bg-slate-400'
              : line.lineSource === 'VACCINE_PACK' || line.lineSource === 'VACCINATION'
                ? 'bg-sky-500'
                : line.lineSource === 'PARACLINICAL'
                  ? 'bg-teal-500'
                  : 'bg-violet-500',
          subtotal: 0,
          lines: [],
        };
        groups.push(group);
      }
      group.subtotal += line.lineTotal;
      group.lines.push(line);
    }
    return groups;
  }, [invoice]);

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <h1 className="sr-only">Chi tiết thanh toán</h1>

      <button
        type="button"
        onClick={() => navigate('/billing')}
        className="flex w-fit items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft size={15} weight="bold" aria-hidden="true" />
        Danh sách Thu ngân
      </button>

      {invoiceQuery.isPending && (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      )}

      {invoiceQuery.isError && (
        <RecordLoadError error={invoiceQuery.error} fallbackMessage="Không tải được phiếu thu." onRetry={() => void invoiceQuery.refetch()} fallbackTo="/billing" fallbackLabel="Về danh sách phiếu thu" />
      )}

      {invoiceQuery.isSuccess && invoice === null && (
        <EmptyState icon={Receipt} title="Lượt khám này không có phiếu thu" description="Chưa có dịch vụ nào đã cấu hình đơn giá được chỉ định lúc tiếp nhận." />
      )}

      {invoice && (
        <>
          {/* Kho Thuốc GĐ3 (#165) — khối tham chiếu chéo: chỉ có khi 1 lượt khám phát sinh >1 hoá
              đơn (hoá đơn khám đã đóng + hoá đơn thuốc riêng) — trường hợp hiếm, mặc định rỗng. */}
          {invoice.otherInvoices.length > 0 && (
            <div className="flex flex-col gap-2">
              {invoice.otherInvoices.map((sibling) => (
                <button
                  key={sibling.invoiceId}
                  type="button"
                  onClick={() => navigate(sibling.invoiceType === 'VACCINE_PACK' ? `/billing/pack/${sibling.invoiceId}` : `/billing/${encounterId}?invoiceId=${sibling.invoiceId}`)}
                  className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left opacity-70 transition-opacity hover:opacity-100"
                >
                  <span className="text-sm font-semibold text-slate-700">
                    {sibling.invoiceType === 'DRUG'
                      ? 'Hoá đơn thuốc'
                      : sibling.invoiceType === 'PARACLINICAL'
                        ? 'Hoá đơn cận lâm sàng'
                        : sibling.invoiceType === 'VACCINATION'
                          ? 'Hoá đơn tiêm chủng'
                          : sibling.invoiceType === 'VACCINE_PACK'
                          ? sibling.packTopUp
                            ? 'Phiếu thu thêm'
                            : 'Phiếu thu gói'
                          : 'Hoá đơn khám'}{' '}
                    <span className="text-blue-600">{sibling.invoiceNo}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    {sibling.status === 'PAID' && <StatusBadge tone="success">Đã thu</StatusBadge>}
                    {sibling.status === 'UNPAID' && <StatusBadge tone="warning">Chờ thu</StatusBadge>}
                    {sibling.status === 'CANCELLED' && <StatusBadge tone="neutral">Đã huỷ</StatusBadge>}
                    {sibling.status === 'REFUNDED' && <StatusBadge tone="accent">Đã hoàn tiền</StatusBadge>}
                    <span className="text-sm font-semibold text-slate-900">{formatVnd(sibling.dueAmount)}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-[15px] font-semibold text-slate-900">
              {invoice.invoiceType === 'DRUG'
                ? 'Phiếu thu tiền thuốc'
                : invoice.invoiceType === 'PARACLINICAL'
                  ? 'Phiếu thu cận lâm sàng'
                  : invoice.invoiceType === 'VACCINATION'
                    ? 'Phiếu thu tiêm chủng'
                    : invoice.invoiceType === 'VACCINE_PACK'
                    ? 'Phiếu thu gói tiêm'
                    : 'Phiếu thu'}{' '}
              <span className="text-blue-600">{invoice.invoiceNo}</span>
            </h2>
            {invoice.invoiceType === 'DRUG' && <StatusBadge tone="accent">Hoá đơn thuốc riêng</StatusBadge>}
            {invoice.invoiceType === 'PARACLINICAL' && <StatusBadge tone="accent">Hoá đơn cận lâm sàng riêng</StatusBadge>}
            {invoice.invoiceType === 'VACCINATION' && <StatusBadge tone="accent">Hoá đơn tiêm chủng riêng</StatusBadge>}
            {isPackInvoice && <StatusBadge tone="accent">Gói tiêm</StatusBadge>}
            {invoice.packTopUp && <StatusBadge tone="info">Thu thêm</StatusBadge>}
            {invoice.status === 'PAID' && (
              <StatusBadge tone="success">
                <CheckCircle size={12} weight="bold" aria-hidden="true" /> Đã thu
              </StatusBadge>
            )}
            {invoice.status === 'UNPAID' && <StatusBadge tone="warning">Chờ thu</StatusBadge>}
            {/* #085 — CANCELLED (huỷ khi chưa thu)/REFUNDED (đã hoàn tiền xong) là 2 trạng thái đóng sổ mới. */}
            {invoice.status === 'CANCELLED' && (
              <StatusBadge tone="neutral">
                <XCircle size={12} weight="bold" aria-hidden="true" /> Đã huỷ (chưa thu)
              </StatusBadge>
            )}
            {invoice.status === 'REFUNDED' && (
              <StatusBadge tone="accent">
                <ArrowLeft size={12} weight="bold" aria-hidden="true" /> Đã hoàn tiền
              </StatusBadge>
            )}
            {invoice.needsRefund && (
              <StatusBadge tone="danger">
                <Warning size={12} weight="fill" aria-hidden="true" /> Cần hoàn tiền
              </StatusBadge>
            )}
            {/* #085 — "Hủy lượt khám" ngay tại đây, dùng chung dialog. Ẩn khi lượt khám đã huỷ rồi
                (encounterCancelled) — không huỷ lại lần 2. */}
            {/* Hoá đơn gói không có lượt khám: không huỷ lượt khám, không bỏ dịch vụ, không in gộp. */}
            {!isPackInvoice && (showCombinedPrint || !invoice.encounterCancelled) && (
              <div className="ml-auto flex items-center gap-2">
                {showCombinedPrint && (
                  <PrintButton documentType="INVOICE_COMBINED" variant="primary" onPrint={() => void handlePrintCombined()} loading={printCombinedMutation.isPending}>
                    In gộp {combinedInvoiceCount} phiếu
                  </PrintButton>
                )}
                {/* #280 — chỉ khi phiếu còn mở (chưa thu / đã thu), có dòng dịch vụ cận lâm sàng bác sĩ chỉ định, và vai trò có quyền hẹp `invoice.cancel_service`. */}
                {canDeclineService && !invoice.encounterCancelled && (invoice.status === 'UNPAID' || invoice.status === 'PAID') && invoice.lines.some((l) => l.lineSource === 'PARACLINICAL') && (
                  <Button type="button" variant="dangerGhost" className="px-2.5 py-1 text-xs" onClick={handleOpenDecline}>
                    <MinusCircle size={13} weight="bold" aria-hidden="true" />
                    Khách không làm dịch vụ
                  </Button>
                )}
                {!invoice.encounterCancelled && (
                  <Button type="button" variant="danger" className="px-2.5 py-1 text-xs" onClick={() => setCancelOpen(true)}>
                    <XCircle size={13} weight="bold" aria-hidden="true" />
                    Hủy lượt khám
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4">
            <div>
              <p className="text-[17px] font-semibold text-slate-900">{invoice.fullName}</p>
              <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate-600">
                <span>Mã BN: {invoice.patientCode}</span>
                {invoice.vaccinePack ? (
                  <>
                    <span>
                      Gói tiêm: {invoice.vaccinePack.packNo} · {invoice.vaccinePack.name}
                    </span>
                    {invoice.packTopUp && (
                      <span>
                        Đổi sản phẩm ngày {splitDateTimeVn(invoice.createdAt).date}
                        {packOriginalInvoiceNo ? ` · phiếu gốc ${packOriginalInvoiceNo}` : ''}
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span>Lượt khám: {invoice.encounterNo}</span>
                    {invoice.checkedInAt && <span>Tiếp nhận: {formatDateTime(invoice.checkedInAt)}</span>}
                    <span>Khoa: {invoice.departmentName}</span>
                  </>
                )}
              </p>
            </div>
            {/* Ví tạm ứng — chip số dư NGAY trong dải thông tin khách hàng (mockup đã chốt), chỉ hiện
                khi bệnh nhân có ví ACTIVE. Xanh lá khi đủ chi trả phiếu đang xem, hổ phách khi thiếu. */}
            {walletActive && wallet && (
              <div
                className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 ${
                  wallet.balance >= invoice.dueAmount ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'
                }`}
              >
                <Wallet size={16} weight="fill" className={wallet.balance >= invoice.dueAmount ? 'text-emerald-700' : 'text-amber-700'} aria-hidden="true" />
                <div>
                  <div className={`text-[10px] font-semibold uppercase tracking-wide ${wallet.balance >= invoice.dueAmount ? 'text-emerald-700' : 'text-amber-700'}`}>
                    Số dư ví
                  </div>
                  <div className={`text-[15px] font-semibold leading-tight ${wallet.balance >= invoice.dueAmount ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {formatVnd(wallet.balance)}
                  </div>
                </div>
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="text-sm font-semibold text-rose-600">
              {error}
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
            <div className={`self-start ${TABLE_FRAME_CLASS}`}>
              <div className="border-b border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800">
                {lineGroups.length > 1 ? 'Chi tiết hoá đơn' : invoice.packTopUp ? 'Đổi sản phẩm trong gói' : isPackInvoice ? 'Gói tiêm đã chốt' : invoice.invoiceType === 'VACCINATION' ? 'Mũi tiêm lẻ bác sĩ chỉ định' : 'Dịch vụ đã chỉ định (Tiếp nhận)'}
              </div>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className={TABLE_HEAD_ROW_CLASS}>
                    <th scope="col" className={headCellClass('left')}>Dịch vụ</th>
                    <th scope="col" className={headCellClass('right')}>Số lượng</th>
                    <th scope="col" className={headCellClass('right')}>Đơn giá</th>
                    <th scope="col" className={headCellClass('right')}>Thành tiền</th>
                    {/* Cột "Chiết khấu" chỉ hiện khi đã chọn cách "Từng dịch vụ" ở khung bên phải. */}
                    {discountEditMode === 'PER_LINE' && <th scope="col" className={headCellClass('right')}>Chiết khấu</th>}
                  </tr>
                </thead>
                <tbody>
                  {/* Kho Thuốc GĐ3 (#163 điểm 10, sửa lại đủ ở #165) — nhóm "Dịch vụ khám"/"Tiền
                      thuốc — Phiếu xuất ..." kèm subtotal riêng CHỈ KHI hoá đơn thật sự có >1 nhóm
                      (mixed) — hoá đơn thuần dịch vụ khám (đa số) giữ nguyên bảng phẳng như cũ. */}
                  {lineGroups.map((group) => (
                    <Fragment key={group.key}>
                      {lineGroups.length > 1 && (
                        <tr key={`group-${group.key}`} className="border-b border-slate-200 bg-slate-50">
                          <td colSpan={discountEditMode === 'PER_LINE' ? 5 : 4} className="px-4 py-2">
                            <div className="flex items-center justify-between">
                              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-700">
                                <span className={`h-2 w-2 rounded-full ${group.dotClassName}`} aria-hidden="true" />
                                {group.label}
                              </span>
                              <span className="text-[13px] font-semibold tabular-nums text-slate-700">{formatVnd(group.subtotal)}</span>
                            </div>
                          </td>
                        </tr>
                      )}
                      {group.lines.map((line) => {
                        const draft = lineDiscounts[line.id];
                        return (
                          <tr key={line.id} className={bodyRowClass({})}>
                            <td className={bodyCellClass('left')}>
                              <div className="font-semibold text-slate-900">{line.examTypeName}</div>
                              {/* #341 lát 4d — mũi tiêm lẻ điều dưỡng ghi "Không tiêm được": chờ hoàn tiền, hoặc đã hoàn hết phần tiền của dòng. */}
                              {line.lineSource === 'VACCINATION' && line.vaccinationItemStatus === 'NOT_GIVEN' && (
                                <div className="mt-1">
                                  {line.netAmount > 0 && line.refundedAmount >= line.netAmount ? (
                                    <StatusBadge tone="accent">Không tiêm · đã hoàn</StatusBadge>
                                  ) : line.netAmount > 0 ? (
                                    <StatusBadge tone="warning">Không tiêm · chờ hoàn tiền</StatusBadge>
                                  ) : (
                                    <StatusBadge tone="dark">Không tiêm</StatusBadge>
                                  )}
                                </div>
                              )}
                              <div className="text-[13px] text-slate-600">
                                {line.vaccinePackChange
                                  ? `Giá lúc bán ${formatVnd(line.vaccinePackChange.fromUnitPrice)} · giá hiện tại ${formatVnd(line.vaccinePackChange.toUnitPrice)}`
                                  : line.examTypeCode}
                              </div>
                            </td>
                            <td className={bodyCellClass('right', 'font-medium text-slate-900')}>{line.quantity}</td>
                            <td className={bodyCellClass('right', 'whitespace-nowrap font-medium text-slate-900')}>{formatVnd(line.unitPrice)}</td>
                            <td className={bodyCellClass('right', 'whitespace-nowrap font-semibold text-slate-900')}>{formatVnd(line.lineTotal)}</td>
                            {discountEditMode === 'PER_LINE' && (
                              <td className={bodyCellClass('right')}>
                                <div className="flex items-center justify-end gap-1.5">
                                  <input
                                    type="number"
                                    min={1}
                                    max={draft?.type === 'PERCENT' ? 100 : undefined}
                                    disabled={discountMutation.isPending}
                                    value={draft?.value ?? ''}
                                    onChange={(e) => updateLineDiscount(line.id, { value: e.target.value === '' ? undefined : Number(e.target.value) })}
                                    onBlur={() => void saveLineDiscounts()}
                                    placeholder="0"
                                    className="w-20 rounded-md border-2 border-slate-300 px-2 py-1.5 text-right text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-300"
                                  />
                                  {/* Mặc định %, giống khung tổng — "không chiết khấu dòng này" chỉ cần
                                      để trống ô số, không cần bỏ chọn kiểu (chốt theo yêu cầu trực tiếp). */}
                                  <TwoOptionToggle
                                    options={DISCOUNT_TYPE_OPTIONS}
                                    value={draft?.type ?? 'PERCENT'}
                                    disabled={discountMutation.isPending}
                                    onChange={(next) => {
                                      if (next !== null) updateLineDiscount(line.id, { type: next });
                                    }}
                                  />
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))}
                </tbody>
                <tfoot>
                  <tr className={TABLE_FOOT_ROW_CLASS}>
                    <td colSpan={3} className={bodyCellClass('left')}>Cộng</td>
                    <td className={bodyCellClass('right', 'whitespace-nowrap')}>{formatVnd(lineGroups.reduce((sum, group) => sum + group.lines.reduce((s, line) => s + line.lineTotal, 0), 0))}</td>
                    {discountEditMode === 'PER_LINE' && <td />}
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="flex flex-col gap-3.5 rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex flex-col gap-1.5 border-b border-dashed border-slate-200 pb-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tạm tính</span>
                  <span className="text-sm font-semibold tabular-nums text-slate-700">{formatVnd(invoice.totalAmount)}</span>
                </div>

                {/* Chiết khấu — mặc định chỉ hiện 2 lựa chọn cách làm, chọn 1 trong 2 mới hiện ô
                    nhập tương ứng (chốt theo yêu cầu trực tiếp). "Từng dịch vụ" nhập ở bảng bên
                    trái; "Toàn hoá đơn" nhập ngay tại đây, tự lưu khi rời ô. */}
                {/* Hoá đơn gói tiêm không chiết khấu ở đây — giá gói (kể cả phần hạ thêm) chốt lúc bán, máy chủ cũng chặn. */}
                {invoice.status === 'UNPAID' && !isPackInvoice && (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Chiết khấu</span>
                      <TwoOptionToggle options={DISCOUNT_MODE_OPTIONS} value={discountEditMode} disabled={discountMutation.isPending} onChange={setDiscountEditMode} />
                    </div>
                    {discountEditMode === 'TOTAL' && (
                      <div className="flex items-center justify-end gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={totalDiscountType === 'PERCENT' ? 100 : undefined}
                          disabled={discountMutation.isPending}
                          value={totalDiscountValue ?? ''}
                          onChange={(e) => setTotalDiscountValue(e.target.value === '' ? undefined : Number(e.target.value))}
                          onBlur={() => void saveTotalDiscount()}
                          placeholder="0"
                          className="w-20 rounded-md border-2 border-slate-300 px-2 py-1.5 text-right text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-300"
                        />
                        {/* Luôn có 1 kiểu đang chọn (bỏ chiết khấu = xoá Ô GIÁ TRỊ, không phải bỏ
                            chọn kiểu) — bấm lại đúng kiểu đang chọn không làm gì. */}
                        <TwoOptionToggle
                          options={DISCOUNT_TYPE_OPTIONS}
                          value={totalDiscountType}
                          disabled={discountMutation.isPending}
                          onChange={(next) => {
                            if (next !== null) setTotalDiscountType(next);
                          }}
                        />
                      </div>
                    )}
                    {discountEditMode === 'PER_LINE' && <p className="text-[11px] text-slate-500">Nhập trực tiếp ở cột "Chiết khấu" trong bảng dịch vụ bên trái.</p>}
                  </div>
                )}

                {/* Dòng số tiền chiết khấu — chỉ hiện khi thật sự có áp dụng (discountAmount > 0). */}
                {invoice.discountAmount > 0 && (
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                      Đã chiết khấu{invoice.discountMode === 'TOTAL' && invoice.discountType === 'PERCENT' ? ` (${invoice.discountValue}%)` : ''}
                    </span>
                    <span className="text-sm font-semibold tabular-nums text-emerald-700">-{formatVnd(invoice.discountAmount)}</span>
                  </div>
                )}

                {invoice.status === 'UNPAID' && !isPackInvoice && (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="discount-reason" className="text-sm font-semibold text-slate-800">
                      Lý do chiết khấu
                    </label>
                    <input
                      id="discount-reason"
                      type="text"
                      value={discountReason}
                      onChange={(e) => setDiscountReason(e.target.value)}
                      placeholder="Bắt buộc trước khi lưu chiết khấu"
                      className="rounded-md border border-slate-300 px-3 py-2 text-[14px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    {discountError && <p className="text-xs font-semibold text-rose-600">{discountError}</p>}
                  </div>
                )}

                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cần thu</span>
                  <span className="text-2xl font-semibold tabular-nums text-slate-900">{formatVnd(invoice.dueAmount)}</span>
                </div>
              </div>

              {invoice.status === 'UNPAID' ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-sm font-semibold text-slate-700">Phương thức thanh toán</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {walletActive && (
                        <button
                          type="button"
                          onClick={() => setMethod('WALLET')}
                          className={`col-span-2 ${methodChipBase} ${method === 'WALLET' ? methodChipSelected : methodChipUnselected}`}
                        >
                          <Wallet size={15} weight="regular" aria-hidden="true" />
                          Trừ ví tạm ứng
                          {method !== 'WALLET' && wallet && <span className="ml-1 text-[11px] font-medium opacity-80">· còn lại {formatVnd(wallet.balance)}</span>}
                        </button>
                      )}
                      {nonWalletMethods.map((item) => {
                        const IconComponent = PAYMENT_METHOD_ICON[item.code] ?? CreditCard;
                        return (
                          <button
                            key={item.code}
                            type="button"
                            onClick={() => setMethod(item.code)}
                            className={`${methodChipBase} ${method === item.code ? methodChipSelected : methodChipUnselected}`}
                          >
                            <IconComponent size={15} weight="regular" aria-hidden="true" />
                            {item.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {method === 'CASH' && (
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="invoice-cash-received" className="text-sm font-semibold text-slate-700">
                        Tiền khách đưa
                      </label>
                      <MoneyInput
                        id="invoice-cash-received"
                        value={cashReceived}
                        onChange={setCashReceived}
                        className="rounded-md border-2 border-slate-300 px-3 py-2 text-right text-base font-normal text-slate-900 focus:border-blue-500 focus:outline-none"
                      />
                      {/* Pill mệnh giá — bấm cộng dồn vào ô trên (chốt qua AskUserQuestion), cộng nút "Vừa đủ" tự điền đúng dueAmount. */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <CashTenderPills value={cashReceived ?? 0} onChange={setCashReceived} />
                        <button
                          type="button"
                          onClick={() => setCashReceived(invoice.dueAmount)}
                          className="rounded-full border-2 border-brand-teal bg-brand-teal-tint px-2.5 py-1 text-xs font-semibold text-brand-teal hover:bg-brand-teal hover:text-white"
                        >
                          Vừa đủ
                        </button>
                      </div>
                      {changeAmount !== null && changeAmount >= 0 && (
                        <div className="flex items-baseline justify-between rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2">
                          <span className="text-xs font-semibold text-emerald-700">Tiền trả lại</span>
                          <span className="text-lg font-semibold tabular-nums text-emerald-700">{formatVnd(changeAmount)}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Ví tạm ứng — số dư không đủ: khối "Cần thu tối thiểu" + 2 nút gợi ý nạp nhanh
                      (Luồng 2 PRD), cộng tuỳ chọn trả hỗn hợp khi tenant đã bật công tắc. */}
                  {method === 'WALLET' && walletShortfall > 0 && (
                    <div className="flex flex-col gap-2.5 rounded-md border border-amber-200 bg-amber-50 p-3">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                        <Warning size={14} weight="fill" aria-hidden="true" />
                        Số dư ví không đủ
                      </div>
                      <div className="flex flex-col gap-1 text-xs">
                        <div className="flex justify-between text-slate-700">
                          <span>Cần thu</span>
                          <span className="tabular-nums">{formatVnd(invoice.dueAmount)}</span>
                        </div>
                        <div className="flex justify-between text-slate-700">
                          <span>Số dư ví</span>
                          <span className="tabular-nums">{formatVnd(wallet?.balance ?? 0)}</span>
                        </div>
                        <div className="flex justify-between border-t border-amber-200 pt-1 text-sm font-semibold text-amber-800">
                          <span>Cần thu tối thiểu</span>
                          <span className="tabular-nums">{formatVnd(walletShortfall)}</span>
                        </div>
                      </div>
                      {!useHybrid && (
                        <div className="flex flex-col gap-1.5">
                          <button
                            type="button"
                            onClick={() => setQuickTopUpAmount(walletShortfall)}
                            disabled={topUpAndPayMutation.isPending}
                            className="flex items-center justify-between gap-2 rounded-md border-2 border-amber-400 bg-amber-100 px-3 py-2.5 text-[13px] font-semibold text-amber-900 shadow-sm hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <span className="flex items-center gap-1.5">
                              <Wallet size={15} weight="fill" aria-hidden="true" />
                              Nạp phần thiếu
                            </span>
                            <span className="text-[15px] font-semibold tabular-nums">{formatVnd(walletShortfall)}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setQuickTopUpAmount(Math.ceil((walletShortfall + 1) / 1_000_000) * 1_000_000)}
                            disabled={topUpAndPayMutation.isPending}
                            className="flex items-center justify-between gap-2 rounded-md border-2 border-amber-400 bg-amber-100 px-3 py-2.5 text-[13px] font-semibold text-amber-900 shadow-sm hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <span className="flex items-center gap-1.5">
                              <Wallet size={15} weight="fill" aria-hidden="true" />
                              Nạp mức chuẩn
                            </span>
                            <span className="text-[15px] font-semibold tabular-nums">{formatVnd(Math.ceil((walletShortfall + 1) / 1_000_000) * 1_000_000)}</span>
                          </button>
                          {/* "Nhập số khác" — gõ tay 1 mức tuỳ ý (khác 2 gợi ý cố định ở trên), chủ dự án yêu cầu trực tiếp. */}
                          {customTopUpOpen ? (
                            <div className="flex items-center gap-1.5">
                              <MoneyInput
                                id="invoice-custom-topup"
                                value={customTopUpAmount}
                                onChange={setCustomTopUpAmount}
                                className="min-w-0 flex-1 rounded-md border-2 border-amber-300 bg-white px-2.5 py-2 text-right text-sm font-semibold text-amber-900 focus:border-amber-500 focus:outline-none"
                              />
                              <Button
                                type="button"
                                variant="secondary"
                                className="shrink-0 px-2.5 py-2 text-xs"
                                disabled={!customTopUpAmount || customTopUpAmount <= 0}
                                onClick={() => setQuickTopUpAmount(customTopUpAmount!)}
                              >
                                Nạp
                              </Button>
                            </div>
                          ) : (
                            <button type="button" onClick={() => setCustomTopUpOpen(true)} className="self-start text-xs font-semibold text-amber-800 underline hover:text-amber-900">
                              Nhập số khác
                            </button>
                          )}
                        </div>
                      )}

                      {mixedPaymentEnabled && (
                        <div className="flex flex-col gap-1.5 border-t border-amber-200 pt-2.5">
                          <button
                            type="button"
                            onClick={() => setUseHybrid((v) => !v)}
                            className={`rounded-md border-2 px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                              useHybrid ? 'border-brand-teal bg-brand-teal text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-blue-400'
                            }`}
                          >
                            Trừ hết ví ({formatVnd(walletCovered)}) + thu phần còn lại ({formatVnd(walletShortfall)})
                          </button>
                          {useHybrid && (
                            <div className="grid grid-cols-2 gap-1.5">
                              {nonWalletMethods.map((item) => (
                                <button
                                  key={item.code}
                                  type="button"
                                  onClick={() => setHybridRemainderMethod(item.code)}
                                  className={`${methodChipBase} ${hybridRemainderMethod === item.code ? methodChipSelected : methodChipUnselected}`}
                                >
                                  {item.name}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-col gap-2">
                    <Button type="button" variant="secondary" onClick={() => void handleSaveDraft()} loading={draftMutation.isPending}>
                      Lưu tạm
                    </Button>
                    {method === 'WALLET' ? (
                      (walletShortfall === 0 || (useHybrid && hybridRemainderMethod !== '')) && (
                        <Button type="button" onClick={() => void handlePayWithWallet()} loading={payWithWalletMutation.isPending}>
                          <Receipt size={16} weight="bold" aria-hidden="true" />
                          Thu tiền &amp; In phiếu
                        </Button>
                      )
                    ) : (
                      <Button
                        type="button"
                        onClick={() => void handlePay()}
                        loading={payMutation.isPending}
                        disabled={method === 'CASH' && changeAmount !== null && changeAmount < 0}
                      >
                        <Receipt size={16} weight="bold" aria-hidden="true" />
                        Thu tiền &amp; In phiếu
                      </Button>
                    )}
                  </div>
                </>
              ) : invoice.status === 'CANCELLED' ? (
                // #085 — huỷ khi CHƯA thu tiền: không có gì để thu/hoàn, không có phương thức/ngày thu.
                <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-[13px] text-slate-600">
                  Lượt khám này đã bị huỷ trước khi thu tiền — phiếu thu đóng lại, không tính vào tổng kết cuối ngày.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  <p className="text-[13px] text-slate-600">
                    Phương thức: <strong className="text-slate-900">{paymentMethodName(invoice.paymentMethod)}</strong>
                    {invoice.paidAt && <> · {formatDateTime(invoice.paidAt)}</>}
                  </p>
                  {/* #085 — REFUNDED: hiện thêm vết hoàn tiền, KHÔNG còn "Đánh dấu chưa thu" (đã đóng sổ). */}
                  {/* #203 — hoàn MỘT PHẦN theo dòng thuốc: liệt kê từng lần hoàn (phiếu vẫn PAID). */}
                  {invoice.status === 'PAID' && invoice.refunds.length > 0 && (
                    <div className="flex flex-col gap-1.5 rounded-md border border-violet-200 bg-violet-50 px-3 py-2.5 text-[13px] text-violet-800">
                      <div className="flex items-baseline justify-between font-semibold">
                        <span>Đã hoàn một phần</span>
                        <span className="tabular-nums">-{formatVnd(invoice.refundedAmount)}</span>
                      </div>
                      {invoice.refunds.map((r) => (
                        <div key={r.id} className="border-t border-violet-200 pt-1.5">
                          <div className="flex items-baseline justify-between gap-2 text-xs font-semibold">
                            <span>
                              {r.refundNo} · {formatDateTime(r.refundedAt)}
                            </span>
                            <span className="tabular-nums">-{formatVnd(r.totalAmount)}</span>
                          </div>
                          {r.lines.map((l) => (
                            <p key={l.invoiceLineId} className="text-xs text-violet-700">
                              {l.itemName} × {l.quantity}
                              {l.restocked ? ' · đã nhập lại kho' : ''}
                            </p>
                          ))}
                          <p className="text-xs text-violet-700">Lý do: {r.reason}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  {invoice.status === 'REFUNDED' && (
                    <p className="rounded-md border border-violet-200 bg-violet-50 px-3 py-2.5 text-[13px] text-violet-800">
                      Đã hoàn {formatVnd(invoice.dueAmount)}
                      {invoice.refundedAt && <> · {formatDateTime(invoice.refundedAt)}</>}
                      {invoice.refundReason && (
                        <>
                          <br />
                          Lý do: {invoice.refundReason}
                        </>
                      )}
                    </p>
                  )}
                  <PrintButton documentType="INVOICE" variant="primary" onPrint={() => void handlePrintAgain()} loading={printMutation.isPending}>
                    In lại phiếu thu
                  </PrintButton>
                  {/* #085 — "Hoàn tiền" chỉ hiện khi ĐỦ điều kiện (PAID + lượt khám đã huỷ) VÀ vai
                      trò có quyền `invoice.refund` (mặc định chỉ clinic_admin). */}
                  {/* Hoá đơn gói tiêm (#341): hoàn được cả gói khi đã thu, cùng quyền `invoice.refund`. */}
                  {(invoice.needsRefund || (isPackInvoice && !invoice.packTopUp && invoice.status === 'PAID')) && canRefund && (
                    <Button type="button" variant="danger" onClick={() => setRefundOpen(true)}>
                      {isPackInvoice ? 'Hoàn tiền gói' : 'Hoàn tiền'}
                    </Button>
                  )}
                  {/* #203 — "Hoàn tiền thuốc": khách trả thuốc, lượt khám vẫn bình thường. Chỉ khi PAID,
                      còn dòng thuốc hoàn được, và vai trò có `invoice.refund_drug`. */}
                  {invoice.status === 'PAID' && canRefundDrug && invoice.lines.some((l) => l.lineSource === 'DRUG' && l.quantity - l.refundedQuantity > 0) && (
                    <Button type="button" variant="dangerGhost" onClick={handleOpenRefundDrug}>
                      <ArrowCounterClockwise size={16} weight="bold" aria-hidden="true" />
                      Hoàn tiền thuốc
                    </Button>
                  )}
                  {/* #341 lát 4d — "Hoàn tiền tiêm chủng": mũi tiêm lẻ đã thu mà điều dưỡng ghi "Không tiêm được" còn tiền chưa hoàn. */}
                  {invoice.status === 'PAID' && canDeclineService && vaccinationEnabled && invoice.encounterId !== null && invoice.lines.some((l) => l.lineSource === 'VACCINATION' && l.vaccinationItemStatus === 'NOT_GIVEN' && l.netAmount - l.refundedAmount > 0) && (
                    <Button type="button" variant="dangerGhost" onClick={handleOpenRefundVaccination}>
                      <ArrowCounterClockwise size={16} weight="bold" aria-hidden="true" />
                      Hoàn tiền tiêm chủng
                    </Button>
                  )}
                  {/* Đã hoàn một phần thì KHÔNG "đánh dấu chưa thu" được (server cũng chặn — INVOICE_HAS_REFUNDS). */}
                  {invoice.status === 'PAID' && !invoice.encounterCancelled && invoice.refundedAmount === 0 && (
                    <button type="button" onClick={() => setRevertOpen(true)} className="text-xs font-semibold text-slate-500 underline hover:text-rose-600">
                      Đánh dấu chưa thu
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {combinedPrint ? (
            <InvoiceCombinedPrintView
              collectedByName={collectedByName}
              paymentMethodName={paymentMethodName}
              data={combinedPrint}
              insurance={invoiceInsuranceQuery.data ?? null}
            />
          ) : (
            <InvoicePrintView
              collectedByName={collectedByName}
              paymentMethodLabel={paymentMethodName(invoice.paymentMethod)}
              invoice={invoice}
              insurance={invoiceInsuranceQuery.data ?? null}
            />
          )}
        </>
      )}

      {revertOpen && invoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
          <div className="w-full max-w-sm rounded-lg bg-white p-6 shadow-2xl">
            <h3 className="text-[15px] font-semibold text-slate-900">Đánh dấu chưa thu?</h3>
            <p className="mt-1.5 text-sm text-slate-600">Phiếu thu quay lại trạng thái &quot;Chờ thu&quot;. Bắt buộc nhập lý do.</p>
            <label htmlFor="revert-reason" className="mt-3 block text-sm font-semibold text-slate-800">
              Lý do
            </label>
            <textarea
              id="revert-reason"
              rows={3}
              value={revertReason}
              onChange={(e) => setRevertReason(e.target.value)}
              className="mt-1.5 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              placeholder="Ví dụ: đánh dấu nhầm phiếu"
            />
            <div className="mt-4 flex justify-end gap-2.5">
              <Button type="button" variant="secondary" onClick={() => setRevertOpen(false)}>
                Huỷ
              </Button>
              <Button type="button" variant="danger" onClick={() => void handleRevert()} disabled={revertReason.trim() === ''} loading={revertMutation.isPending}>
                Xác nhận
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Hoàn tiền toàn phần khi huỷ lượt khám — `ConfirmDialog` dùng chung (ui-guidelines mục 15b), <form> để Enter xác nhận (mục 4.4). */}
      {refundOpen && invoice && (
        <form onSubmit={(e) => void handleRefund(e)}>
          <ConfirmDialog
            icon={ArrowCounterClockwise}
            tone="danger"
            title="Hoàn tiền"
            rows={[
              { label: isPackInvoice && paidTopUps.length > 0 ? 'Phiếu thu gói' : 'Trả lại khách', value: formatVnd(invoice.dueAmount), sub: isPackInvoice && paidTopUps.length > 0 ? invoice.invoiceNo : undefined },
              ...paidTopUps.map((t) => ({ label: 'Phiếu thu thêm', value: formatVnd(t.dueAmount), sub: t.invoiceNo })),
              ...(paidTopUps.length > 0 ? [{ label: 'Trả lại khách', value: formatVnd(invoice.dueAmount + paidTopUps.reduce((sum, t) => sum + t.dueAmount, 0)) }] : []),
            ]}
            note={isPackInvoice ? `Hoàn toàn bộ tiền gói${paidTopUps.length > 0 ? ' và phiếu thu thêm' : ''}, gói chuyển "Đã hoàn tiền". Không sửa lại được.` : 'Lượt khám đã huỷ. Chỉ hoàn toàn phần, không sửa lại được.'}
            onClose={() => setRefundOpen(false)}
            actions={
              <>
                <Button type="button" variant="secondary" onClick={() => setRefundOpen(false)}>
                  Đóng
                </Button>
                <Button type="submit" variant="danger" disabled={refundReason.trim() === ''} loading={refundMutation.isPending}>
                  Xác nhận hoàn tiền
                </Button>
              </>
            }
          >
            <label htmlFor="refund-reason" className="mb-1 block text-sm font-semibold text-slate-800">
              Lý do <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="refund-reason"
              rows={3}
              required
              autoFocus
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-[14px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              placeholder={isPackInvoice ? 'Ví dụ: khách đổi ý, chưa tiêm mũi nào' : 'Ví dụ: khách bỏ về, chưa dùng dịch vụ nào'}
            />
          </ConfirmDialog>
        </form>
      )}

      {quickTopUpAmount !== null && invoice && (
        <ConfirmDialog
          icon={Wallet}
          title="Nạp tiền & thu ngay"
          rows={[
            { label: 'Nạp vào ví', value: formatVnd(quickTopUpAmount) },
            { label: 'Thu phiếu', value: formatVnd(invoice.dueAmount), sub: invoice.invoiceNo },
          ]}
          note="Tiền nạp trừ ngay vào ví rồi thu luôn phiếu này, không sửa lại được."
          onClose={() => {
            if (!topUpAndPayMutation.isPending) setQuickTopUpAmount(null);
          }}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setQuickTopUpAmount(null)} disabled={topUpAndPayMutation.isPending}>
                Huỷ
              </Button>
              <Button
                type="button"
                variant="success"
                loading={topUpAndPayMutation.isPending}
                onClick={async () => {
                  if (await handlePayWithWallet(quickTopUpAmount)) closeTopUpDialogs();
                }}
              >
                Xác nhận nạp & thu
              </Button>
            </>
          }
        />
      )}

      {cancelOpen && invoice && invoice.encounterId !== null && invoice.encounterVersion !== null && (
        <CancelEncounterDialog
          encounterId={invoice.encounterId}
          version={invoice.encounterVersion}
          onCancelled={() => setCancelOpen(false)}
          onClose={() => setCancelOpen(false)}
        />
      )}

      {openShiftDialogVisible && currentShiftQuery.isSuccess && !openShift && (
        <OpenShiftDialog
          previousClosedShift={currentShiftQuery.data.previousClosedShift}
          onCancel={() => setOpenShiftDialogVisible(false)}
          onSuccess={() => {
            setOpenShiftDialogVisible(false);
            if (afterOpenShift.kind === 'refund-drug') {
              setRefundDrugOpen(true);
            } else if (afterOpenShift.kind === 'decline') {
              setDeclineOpen(true);
            } else if (afterOpenShift.kind === 'refund-vaccination') {
              setRefundVaccinationOpen(true);
            } else if (afterOpenShift.kind === 'pay-wallet') {
              void handlePayWithWallet(afterOpenShift.topUpAmount, true).then((ok) => {
                if (ok) closeTopUpDialogs();
              });
            } else {
              void handlePay(true);
            }
          }}
        />
      )}

      {refundDrugOpen && invoice && <RefundDrugItemsDialog invoice={invoice} onClose={() => setRefundDrugOpen(false)} />}
      {declineOpen && invoice && <ServiceDeclineDialog invoice={invoice} onClose={() => setDeclineOpen(false)} />}
      {refundVaccinationOpen && invoice && <VaccinationRefundDialog invoice={invoice} onClose={() => setRefundVaccinationOpen(false)} />}
    </div>
  );
}
