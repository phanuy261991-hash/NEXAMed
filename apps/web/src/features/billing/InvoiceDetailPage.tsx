import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { MinusCircle, Printer, Receipt, Wallet, XCircle } from '@phosphor-icons/react';
import type { CombinedInvoicePrintResponse, Invoice, PaymentMethod } from '@nexamed/shared';
import { ApiError, isPermissionDeniedError } from '../../shared/api/client';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { PrintButton } from '../../shared/print/PrintButton';
import { ActionMenu, type ActionMenuItem } from '../../shared/ui/ActionMenu';
import { Button } from '../../shared/ui/Button';
import { CancelEncounterDialog } from '../../shared/ui/CancelEncounterDialog';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ReasonConfirmDialog } from '../../shared/ui/ReasonConfirmDialog';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TABLE_FOOT_ROW_CLASS, TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, bodyCellClass, headCellClass } from '../../shared/ui/table-style';
import { formatVnd } from '../../shared/format/currency';
import { formatShortDateTimeVn } from '../../shared/format/time';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import { OpenShiftDialog } from '../cashier-shift/OpenShiftDialog';
import { useCurrentCashierShiftQuery } from '../cashier-shift/cashier-shift.queries';
import { useCashierShiftRequiredEnabledQuery, useInsuranceEnabledQuery, useWalletMixedPaymentEnabledQuery } from '../clinic/clinic.queries';
import { useInvoiceInsuranceQuery } from '../insurance-card/insurance-card.queries';
import { useModulePackEnabled } from '../module-pack/module-pack.queries';
import { useWalletQuery } from '../patient-wallet/patient-wallet.queries';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { ClosedInvoicePanel } from './ClosedInvoicePanel';
import { CollectedPanel } from './CollectedPanel';
import { InvoiceCombinedPrintView } from './InvoiceCombinedPrintView';
import { InvoiceGroupRows } from './InvoiceGroupRows';
import { InvoicePaymentForm } from './InvoicePaymentForm';
import { InvoicePrintView } from './InvoicePrintView';
import { RefundDrugItemsDialog } from './RefundDrugItemsDialog';
import { RefundInvoiceDialog } from './RefundInvoiceDialog';
import { ServiceDeclineDialog } from './ServiceDeclineDialog';
import { VaccinationRefundDialog } from './VaccinationRefundDialog';
import { defaultSelectedIds, invoicePath, isPackInvoice, sortInvoicesForPayment, sumInvoices, walletOption, type CollectPlan } from './invoice-payment';
import {
  useBillingInvoiceQuery,
  useCollectPaymentMutation,
  usePrintCombinedInvoicesMutation,
  usePrintInvoiceMutation,
  useRevertInvoicePaymentMutation,
  useSaveInvoiceDraftsMutation,
  useSiblingInvoiceQueries,
  type CollectedPayment,
} from './invoice.queries';
import type { BillingScope } from './invoice.api';

/** Chứng từ đang nằm trong vùng in — CSS in chỉ chịu MỘT `.print-area` tại một thời điểm. */
type PrintJob = { invoice: Invoice } | { combined: CombinedInvoicePrintResponse };
type DialogKind = 'refund-drug' | 'refund-vaccination' | 'refund-all' | 'decline' | 'revert';

const errorText = (err: unknown) => (err instanceof ApiError ? err.message : 'Có lỗi xảy ra, vui lòng thử lại.');

/**
 * Màn thanh toán chi tiết hoá đơn (docs/DECISIONS.md #346, mockup phương án A đã duyệt). Bên trái: MỘT bảng gồm mọi phiếu của lượt khám (hoặc phiếu gói tiêm và các phiếu thu thêm),
 * mỗi phiếu một hàng nhóm có ô tích. Bên phải: thu các phiếu đang chọn, hoặc thông tin phiếu đã đóng, hoặc kết quả vừa thu. Thu gộp nhiều phiếu vẫn ghi khoản thu riêng cho từng phiếu.
 */
export function InvoiceDetailPage() {
  // Hai đường vào: theo lượt khám (`/billing/:encounterId`, `?invoiceId=` chỉ đúng một phiếu) hoặc hoá đơn "Gói tiêm" (`/billing/pack/:packInvoiceId`, không có lượt khám).
  const { encounterId = '', packInvoiceId } = useParams<{ encounterId: string; packInvoiceId: string }>();
  return <InvoicePaymentScreen key={packInvoiceId ?? encounterId} encounterId={encounterId} packInvoiceId={packInvoiceId} />;
}

function InvoicePaymentScreen({ encounterId, packInvoiceId }: { encounterId: string; packInvoiceId: string | undefined }) {
  const isPack = packInvoiceId !== undefined;
  const scope: BillingScope = useMemo(() => (packInvoiceId !== undefined ? { packInvoiceId } : { encounterId }), [packInvoiceId, encounterId]);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const invoiceIdParam = searchParams.get('invoiceId') ?? undefined;
  useBreadcrumb([{ label: 'Thu ngân', to: '/billing' }, { label: 'Thanh toán' }]);

  const currentUser = useAuthStore((s) => s.user);
  const collectedByName = currentUser?.displayName ?? currentUser?.fullName ?? '';
  const canCollect = useHasPermission('invoice', 'update');
  const canPrint = useHasPermission('invoice', 'print');
  const canRefund = useHasPermission('invoice', 'refund');
  const canRefundDrug = useHasPermission('invoice', 'refund_drug');
  /** Quyền hẹp của quầy: bỏ dịch vụ khách không làm (#280) và hoàn mũi tiêm lẻ "Không tiêm" (#341 lát 4d). */
  const canDeclineService = useHasPermission('invoice', 'cancel_service');
  const canSeeMaternityPack = useHasPermission('maternity_pack', 'read');
  const canTopUpWallet = useHasPermission('patient_wallet', 'topup');
  const vaccinationEnabled = useModulePackEnabled('vaccination').enabled;

  // ── Phiếu ──
  const focusQuery = useBillingInvoiceQuery(scope, invoiceIdParam);
  const focus = focusQuery.data ?? null;
  const siblings = focus?.otherInvoices ?? [];
  const siblingQueries = useSiblingInvoiceQueries(encounterId, siblings);
  const siblingInvoices = siblingQueries.map((q) => q.data ?? null).filter((i): i is Invoice => i !== null);
  const failedSiblings = siblings.filter((_, i) => siblingQueries[i]?.isError);
  const ready = focus !== null && siblingQueries.every((q) => !q.isPending);
  const invoices = focus ? sortInvoicesForPayment([focus, ...siblingInvoices]) : [];
  // Phiếu gói tiêm thu từng phiếu một; phiếu của lượt khám thu gộp được.
  const payable = invoices.filter((i) => i.status === 'UNPAID' && (!isPack || i.id === focus?.id));
  const explicitFocus = isPack || invoiceIdParam !== undefined;

  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const defaults = defaultSelectedIds(payable);
  const selected = payable.filter((i) => overrides[i.id] ?? defaults.includes(i.id));

  const [collected, setCollected] = useState<(CollectedPayment & { amount: number; change: number | null }) | null>(null);
  const viewingClosed = !collected && focus !== null && focus.status !== 'UNPAID' && (explicitFocus || payable.length === 0);
  const activeIds = new Set(collected ? collected.invoices.map((i) => i.id) : viewingClosed ? [focus.id] : selected.map((i) => i.id));
  const activeSum = collected ? null : sumInvoices(viewingClosed ? [focus] : selected);

  // ── Danh mục và ví ──
  const paymentMethodQuery = useReferenceCatalogQuery('PAYMENT_METHOD');
  const paymentMethods = useMemo(() => paymentMethodQuery.data?.items.filter((i) => i.isActive) ?? [], [paymentMethodQuery.data]);
  const methodName = (code: PaymentMethod | null) => paymentMethodQuery.data?.items.find((i) => i.code === code)?.name ?? (code === 'WALLET' ? 'Ví tạm ứng' : (code ?? '—'));
  const walletQuery = useWalletQuery(focus?.patientId ?? '');
  const wallet = walletQuery.data ?? null;
  const walletBalance = wallet?.status === 'ACTIVE' ? wallet.balance : null;
  const mixedEnabled = useWalletMixedPaymentEnabledQuery().data?.enabled ?? false;
  // Thẻ BHYT đã chụp để IN trên phiếu thu (#243) — chỉ gọi khi công tắc "Áp dụng BHYT" bật; hoá đơn gói không có lượt khám.
  const insuranceEnabled = useInsuranceEnabledQuery().data?.enabled === true;
  const insurance = useInvoiceInsuranceQuery(encounterId, !isPack && insuranceEnabled).data ?? null;

  // ── Ca thu ngân: thao tác chạm tới tiền đòi có ca đang mở (công tắc theo phòng khám) ──
  const shiftRequired = useCashierShiftRequiredEnabledQuery().data?.enabled ?? true;
  const shiftQuery = useCurrentCashierShiftQuery();
  const [shiftDialogOpen, setShiftDialogOpen] = useState(false);
  const afterShiftOpened = useRef<(() => void) | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ kind: DialogKind; invoiceId: string } | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [topUpPlan, setTopUpPlan] = useState<Extract<CollectPlan, { kind: 'TOP_UP' }> | null>(null);
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);
  const { flashVisible: draftSaved, triggerFlash: flashDraftSaved } = useSaveFlash();

  const collectMutation = useCollectPaymentMutation(scope);
  const collecting = useRef(false);
  const draftMutation = useSaveInvoiceDraftsMutation(scope);
  const printMutation = usePrintInvoiceMutation(scope);
  const printCombinedMutation = usePrintCombinedInvoicesMutation(encounterId);
  const revertMutation = useRevertInvoicePaymentMutation(scope);

  // In xong (hoặc huỷ hộp thoại in) thì trả vùng in về chứng từ mặc định.
  useEffect(() => {
    if (!printJob) return;
    const clear = () => setPrintJob(null);
    window.addEventListener('afterprint', clear, { once: true });
    return () => window.removeEventListener('afterprint', clear);
  }, [printJob]);

  /** Chạy `action` khi đã có ca đang mở; chưa có thì mở hộp "Mở ca" trước, mở xong tự chạy tiếp (không bắt bấm lại). */
  async function requireShift(action: () => void) {
    setError(null);
    if (!shiftRequired) return action();
    let shift = shiftQuery.data;
    if (!shift) {
      const result = shiftQuery.isError && isPermissionDeniedError(shiftQuery.error) ? shiftQuery : await shiftQuery.refetch();
      if (isPermissionDeniedError(result.error)) return action();
      if (!result.data) return setError('Chưa kiểm tra được ca thu ngân. Vui lòng thử lại.');
      shift = result.data;
    }
    if (shift.openShift) return action();
    afterShiftOpened.current = action;
    setShiftDialogOpen(true);
  }

  function print(job: PrintJob) {
    setPrintJob(job);
    setTimeout(() => window.print(), 100);
  }

  async function collect(plan: CollectPlan) {
    // Bấm F9 hai lần liền nhau: lần sau tới trước khi nút kịp khoá.
    if (collecting.current) return;
    collecting.current = true;
    setError(null);
    const sum = sumInvoices(selected);
    try {
      const result = await collectMutation.mutateAsync({ invoices: selected, plan });
      setTopUpPlan(null);
      setOverrides({});
      setCollected({ ...result, amount: sum.due, change: plan.kind === 'METHOD' && plan.cashReceived !== null ? plan.cashReceived - sum.due : null });
      print(result.combined ? { combined: result.combined } : { invoice: result.invoices[0]! });
    } catch (err) {
      setError(errorText(err));
    } finally {
      collecting.current = false;
    }
  }

  function handleCollect(plan: CollectPlan) {
    // Nạp thêm vào ví đụng tiền hai lần nên hỏi lại một bước trước khi chạy.
    void requireShift(() => (plan.kind === 'TOP_UP' ? setTopUpPlan(plan) : void collect(plan)));
  }

  /** "Lưu tạm": phiếu đang chọn ghi nháp phương thức + tiền khách đưa; phiếu bỏ chọn xoá nháp để lần mở sau khôi phục đúng lựa chọn. */
  async function handleSaveDraft(method: PaymentMethod, cashReceived: number | null) {
    setError(null);
    const chosen = new Set(selected.map((i) => i.id));
    // Ghim lựa chọn hiện tại: các phiếu tải lại lệch nhịp, để mặc định thì có lúc chỉ phiếu về trước được chọn và ô tiền khách đưa bị xoá.
    setOverrides(Object.fromEntries(payable.map((i) => [i.id, chosen.has(i.id)])));
    const bodies = payable
      .filter((i) => chosen.has(i.id) || i.pendingPaymentMethod !== null)
      .map((i) => ({
        invoiceId: i.id,
        version: i.version,
        pendingPaymentMethod: chosen.has(i.id) ? method : null,
        pendingCashReceivedAmount: chosen.has(i.id) ? cashReceived : null,
      }));
    try {
      await draftMutation.mutateAsync(bodies);
      flashDraftSaved();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function handlePrintInvoice(invoice: Invoice) {
    setError(null);
    try {
      await printMutation.mutateAsync(invoice.id);
      print({ invoice });
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function handlePrintCombined() {
    setError(null);
    try {
      print({ combined: await printCombinedMutation.mutateAsync() });
    } catch (err) {
      setError(errorText(err));
    }
  }

  const openDialog = (kind: DialogKind, invoice: Invoice) => setDialog({ kind, invoiceId: invoice.id });

  function openInvoice(invoice: Invoice) {
    setCollected(null);
    setError(null);
    if (invoice.status === 'UNPAID' && !isPack) setSearchParams({});
    else navigate(invoicePath(encounterId, { invoiceId: invoice.id, invoiceType: invoice.invoiceType }));
  }

  function backToUnpaid() {
    setCollected(null);
    setError(null);
    setSearchParams({});
  }

  /** Thao tác của phiếu đã đóng theo quyền và trạng thái — hoàn tiền chi tiền khỏi két nên đi qua cổng ca thu ngân. */
  function closedActions(invoice: Invoice) {
    const isPaid = invoice.status === 'PAID';
    const open = (kind: DialogKind) => () => void requireShift(() => openDialog(kind, invoice));
    if (invoice.invoiceType === 'MATERNITY_PACK') {
      // Hoàn gói thai sản phải trừ phần đã dùng nên làm ở màn Gói thai sản, không hoàn trọn phiếu tại đây.
      return {
        onRefundAll: canRefund && canSeeMaternityPack && isPaid && !invoice.packTopUp && invoice.maternityPack ? () => navigate(`/maternity-packs?pack=${invoice.maternityPack!.id}`) : undefined,
        onRevert: canCollect && isPaid && invoice.refundedAmount === 0 ? () => openDialog('revert', invoice) : undefined,
      };
    }
    const packRefundable = invoice.invoiceType === 'VACCINE_PACK' && !invoice.packTopUp && isPaid;
    return {
      onRefundAll: canRefund && (invoice.needsRefund || packRefundable) ? open('refund-all') : undefined,
      onRefundDrug: isPaid && canRefundDrug && invoice.lines.some((l) => l.lineSource === 'DRUG' && l.quantity > l.refundedQuantity) ? open('refund-drug') : undefined,
      onRefundVaccination:
        isPaid && canDeclineService && vaccinationEnabled && invoice.encounterId !== null && invoice.lines.some((l) => l.lineSource === 'VACCINATION' && l.vaccinationItemStatus === 'NOT_GIVEN' && l.netAmount > l.refundedAmount)
          ? open('refund-vaccination')
          : undefined,
      // Đã hoàn một phần thì không "đánh dấu chưa thu" được (máy chủ cũng chặn).
      onRevert: canCollect && isPaid && !invoice.encounterCancelled && invoice.refundedAmount === 0 ? () => openDialog('revert', invoice) : undefined,
    };
  }

  // ── "Thao tác khác" (chỉ phiếu của lượt khám) ──
  const printableCount = invoices.filter((i) => i.status !== 'CANCELLED').length;
  const encounterOpen = !isPack && focus !== null && !focus.encounterCancelled;
  const declinable = canDeclineService && encounterOpen ? invoices.filter((i) => (i.status === 'UNPAID' || i.status === 'PAID') && i.lines.some((l) => l.lineSource === 'PARACLINICAL')) : [];
  const menuItems = (printCombined: () => void): ActionMenuItem[] => [
    ...(canPrint && !isPack && printableCount >= 2 ? [{ key: 'print', label: `In gộp ${printableCount} phiếu`, icon: <Printer size={16} aria-hidden="true" />, onClick: printCombined }] : []),
    ...declinable.map((i) => ({
      key: `decline-${i.id}`,
      label: `Khách không làm dịch vụ${declinable.length > 1 ? ` · ${i.invoiceNo}` : ''}`,
      icon: <MinusCircle size={16} className="flex-none" aria-hidden="true" />,
      // Phiếu đã thu thì bỏ dịch vụ là hoàn tiền, cần ca đang mở; phiếu chưa thu chỉ gỡ dòng.
      onClick: () => (i.status === 'PAID' ? void requireShift(() => openDialog('decline', i)) : openDialog('decline', i)),
    })),
    ...(encounterOpen ? [{ key: 'cancel', label: 'Hủy lượt khám', icon: <XCircle size={16} aria-hidden="true" />, danger: true, onClick: () => setCancelOpen(true) }] : []),
  ];

  const originalInvoiceNo = invoices.find((i) => isPackInvoice(i.invoiceType) && !i.packTopUp)?.invoiceNo ?? null;
  const job: PrintJob | null = printJob ?? (collected ? (collected.combined ? { combined: collected.combined } : { invoice: collected.invoices[0]! }) : focus ? { invoice: focus } : null);
  // Luôn lấy phiếu MỚI NHẤT theo id: bị báo xung đột thì phiếu tải lại, bấm lại trong hộp thoại là được.
  const dialogInvoice = invoices.find((i) => i.id === dialog?.invoiceId);
  const drafted = payable.find((i) => i.pendingPaymentMethod !== null);

  return (
    <div className="flex h-full flex-col gap-3.5 overflow-y-auto p-4">
      {focusQuery.isError && (
        <RecordLoadError error={focusQuery.error} fallbackMessage="Không tải được phiếu thu." onRetry={() => void focusQuery.refetch()} fallbackTo="/billing" fallbackLabel="Về danh sách phiếu thu" />
      )}
      {!focusQuery.isError && !ready && !(focusQuery.isSuccess && focus === null) && (
        <div className="space-y-3" aria-busy="true" aria-label="Đang tải phiếu thu">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      )}
      {focusQuery.isSuccess && focus === null && (
        <EmptyState icon={Receipt} title="Lượt khám này không có phiếu thu" description="Dịch vụ nằm trong gói thai sản, hoặc chưa cấu hình đơn giá." />
      )}

      {ready && !focusQuery.isError && (
        <>
          <header className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="min-w-0 flex-1 basis-80">
              <h1 className="text-xl font-semibold text-slate-900">{focus.fullName}</h1>
              <p className="mt-0.5 text-sm text-slate-600">
                {[
                  focus.patientCode,
                  ...(focus.vaccinePack
                    ? [`Gói tiêm ${focus.vaccinePack.packNo}`, focus.vaccinePack.name]
                    : focus.maternityPack
                    ? [`Gói thai sản ${focus.maternityPack.packNo}`]
                    : [focus.encounterNo, focus.departmentName, focus.checkedInAt && `Tiếp nhận ${formatShortDateTimeVn(focus.checkedInAt)}`, focus.encounterCancelled && 'Lượt khám đã huỷ']),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            {walletBalance !== null && (
              <span className="inline-flex items-center gap-2 text-sm text-slate-700">
                <Wallet size={18} aria-hidden="true" />
                Ví tạm ứng <span className="font-semibold tabular-nums text-slate-900">{formatVnd(walletBalance)}</span>
              </span>
            )}
            {menuItems(() => undefined).length > 0 && (
              <PrintButton
                documentType="INVOICE_COMBINED"
                onPrint={() => void handlePrintCombined()}
                renderTrigger={({ onClick }) => <ActionMenu label="Thao tác khác" wide={declinable.length > 1} items={menuItems(onClick)} />}
              />
            )}
          </header>

          {failedSiblings.length > 0 && (
            <ErrorBanner
              message={`Không tải được phiếu ${failedSiblings.map((s) => s.invoiceNo).join(', ')}. Các phiếu khác vẫn thu được.`}
              onRetry={() => siblingQueries.forEach((q) => q.isError && void q.refetch())}
            />
          )}

          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
            <div className={TABLE_FRAME_CLASS}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] table-fixed border-collapse text-sm">
                  <thead>
                    <tr className={TABLE_HEAD_ROW_CLASS}>
                      <th scope="col" className={headCellClass('left')}>Dịch vụ</th>
                      <th scope="col" className={headCellClass('right', 'w-24 whitespace-nowrap')}>Số lượng</th>
                      <th scope="col" className={headCellClass('right', 'w-28 lg:w-32')}>Đơn giá</th>
                      <th scope="col" className={headCellClass('right', 'w-32 lg:w-44')}>Thành tiền</th>
                    </tr>
                  </thead>
                  {invoices.map((invoice) => {
                    const isPayable = payable.some((p) => p.id === invoice.id);
                    const isViewed = (viewingClosed && invoice.id === focus.id) || (isPayable && !viewingClosed);
                    return (
                      <InvoiceGroupRows
                        key={invoice.id}
                        invoice={invoice}
                        tickable={canCollect && !collected && !viewingClosed && isPayable && payable.length > 1}
                        active={activeIds.has(invoice.id)}
                        canDiscount={canCollect && !isPack && invoice.status === 'UNPAID'}
                        originalInvoiceNo={invoice.packTopUp ? originalInvoiceNo : null}
                        onToggle={() => setOverrides((prev) => ({ ...prev, [invoice.id]: !activeIds.has(invoice.id) }))}
                        onOpen={isViewed && !collected ? undefined : () => openInvoice(invoice)}
                      />
                    );
                  })}
                  <tfoot>
                    <tr className={TABLE_FOOT_ROW_CLASS}>
                      <td colSpan={3} className={bodyCellClass('left')}>
                        {collected ? `Đã thu ${collected.invoices.length} phiếu` : viewingClosed ? `Cộng phiếu ${focus.invoiceNo}` : payable.length > 1 ? `Cộng ${selected.length} phiếu đang chọn` : 'Cộng'}
                      </td>
                      <td className={bodyCellClass('right', 'whitespace-nowrap')}>{formatVnd(collected ? collected.amount : (activeSum?.due ?? 0))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <section aria-label="Thanh toán" className="rounded-lg border border-slate-300 bg-white p-4 xl:sticky xl:top-0">
              {collected ? (
                <CollectedPanel
                  amount={collected.amount}
                  changeAmount={collected.change}
                  combined={collected.combined !== null}
                  onPrintAgain={canPrint ? () => print(collected.combined ? { combined: collected.combined } : { invoice: collected.invoices[0]! }) : undefined}
                  // Phiếu vừa thu có thể chưa kịp tải lại trạng thái mới.
                  remainingCount={payable.filter((i) => !activeIds.has(i.id)).length}
                  onContinue={backToUnpaid}
                  onBackToList={() => navigate('/billing')}
                />
              ) : viewingClosed ? (
                <ClosedInvoicePanel
                  invoice={focus}
                  methodName={methodName}
                  printing={printMutation.isPending}
                  onPrint={canPrint ? () => void handlePrintInvoice(focus) : undefined}
                  error={error}
                  unpaidCount={isPack ? 0 : payable.length}
                  onBackToUnpaid={backToUnpaid}
                  actions={closedActions(focus)}
                />
              ) : canCollect ? (
                <InvoicePaymentForm
                  sum={sumInvoices(selected)}
                  selectionKey={selected.map((i) => i.id).join(',')}
                  methods={paymentMethods.filter((m) => m.code !== 'WALLET')}
                  wallet={walletOption(walletQuery.data, { failed: walletQuery.isError, methodActive: paymentMethods.some((m) => m.code === 'WALLET'), canTopUp: canTopUpWallet })}
                  mixedEnabled={mixedEnabled}
                  canTopUp={canTopUpWallet}
                  initialMethod={drafted?.pendingPaymentMethod ?? null}
                  initialCash={drafted?.pendingCashReceivedAmount ?? null}
                  pending={collectMutation.isPending}
                  savingDraft={draftMutation.isPending}
                  draftSaved={draftSaved}
                  error={topUpPlan ? null : error}
                  onCollect={handleCollect}
                  onSaveDraft={(method, cash) => void handleSaveDraft(method, cash)}
                />
              ) : (
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-base font-semibold text-slate-900">Cần thu</span>
                  <span className="text-[34px] font-semibold leading-tight tabular-nums text-slate-900">{formatVnd(sumInvoices(selected).due)}</span>
                </div>
              )}
            </section>
          </div>
        </>
      )}

      {job &&
        ('combined' in job ? (
          <InvoiceCombinedPrintView collectedByName={collectedByName} paymentMethodName={methodName} data={job.combined} insurance={insurance} />
        ) : (
          <InvoicePrintView collectedByName={collectedByName} paymentMethodLabel={methodName(job.invoice.paymentMethod)} invoice={job.invoice} insurance={insurance} />
        ))}

      {topUpPlan && (
        <ConfirmDialog
          icon={Wallet}
          title="Nạp tiền & thu ngay"
          rows={[
            { label: 'Nạp vào ví', value: formatVnd(topUpPlan.amount), sub: methodName(topUpPlan.method) },
            { label: selected.length > 1 ? `Thu ${selected.length} phiếu` : 'Thu phiếu', value: formatVnd(sumInvoices(selected).due), sub: selected.map((i) => i.invoiceNo).join(', ') },
          ]}
          note="Tiền nạp trừ ngay vào ví rồi thu luôn, không sửa lại được."
          error={error}
          onClose={() => {
            if (!collectMutation.isPending) setTopUpPlan(null);
          }}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setTopUpPlan(null)} disabled={collectMutation.isPending}>
                Đóng
              </Button>
              <Button type="button" autoFocus loading={collectMutation.isPending} onClick={() => void collect(topUpPlan)}>
                Nạp và thu
              </Button>
            </>
          }
        />
      )}

      {cancelOpen && focus && focus.encounterId !== null && focus.encounterVersion !== null && (
        <CancelEncounterDialog encounterId={focus.encounterId} version={focus.encounterVersion} onCancelled={() => setCancelOpen(false)} onClose={() => setCancelOpen(false)} />
      )}

      {shiftDialogOpen && shiftQuery.data && !shiftQuery.data.openShift && (
        <OpenShiftDialog
          previousClosedShift={shiftQuery.data.previousClosedShift}
          onCancel={() => setShiftDialogOpen(false)}
          onSuccess={() => {
            setShiftDialogOpen(false);
            afterShiftOpened.current?.();
            afterShiftOpened.current = null;
          }}
        />
      )}

      {dialogInvoice && dialog?.kind === 'refund-drug' && <RefundDrugItemsDialog invoice={dialogInvoice} onClose={() => setDialog(null)} />}
      {dialogInvoice && dialog?.kind === 'refund-vaccination' && <VaccinationRefundDialog invoice={dialogInvoice} onClose={() => setDialog(null)} />}
      {dialogInvoice && dialog?.kind === 'refund-all' && <RefundInvoiceDialog invoice={dialogInvoice} scope={scope} onClose={() => setDialog(null)} />}
      {dialogInvoice && dialog?.kind === 'decline' && <ServiceDeclineDialog invoice={dialogInvoice} onClose={() => setDialog(null)} />}
      {dialogInvoice && dialog?.kind === 'revert' && (
        <ReasonConfirmDialog
          title="Đánh dấu chưa thu"
          rows={[{ label: 'Phiếu thu', value: dialogInvoice.invoiceNo, sub: formatVnd(dialogInvoice.dueAmount) }]}
          note="Phiếu quay lại Chờ thu."
          confirmLabel="Đánh dấu chưa thu"
          confirmVariant="danger"
          onConfirm={(reason) => revertMutation.mutateAsync({ invoiceId: dialogInvoice.id, reason: reason.trim(), version: dialogInvoice.version })}
          onDone={() => setDialog(null)}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
