import { useMemo, useState, type FormEvent } from 'react';
import { formatVndPlain } from '../../shared/format/currency';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { MoneyInput } from '../../shared/ui/MoneyInput';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { SectionCard } from '../../shared/ui/SectionCard';
import { Skeleton } from '../../shared/ui/Skeleton';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useSuppliersQuery } from '../drug/supplier.queries';
import { useWarehousesQuery } from '../drug/warehouse.queries';
import { usePurchaseOrderOptionsQuery } from '../inventory/purchase-order.queries';
import { formatCount } from '../report/operations/operations-model';
import { ReportGridTable } from '../report/ReportGridTable';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { PlanDialogShell } from './PlanDialogShell';
import { useCreateVaccinePlanOrdersMutation } from './vaccine-plan.queries';
import { groupOrders, lineAmount, orderAmount, orderDoses, sumBy, validateOrders, type OrderDraft, type OrderDraftLine, type OrderSourceLine } from './vaccine-plan-model';

const LABEL = 'mb-1 block text-sm font-semibold text-slate-800';
const NUMBER_INPUT = 'rounded-md border border-slate-300 px-2.5 py-1.5 text-right text-sm tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';
const FORM_ID = 'vaccine-plan-orders';

export interface CreatedOrders {
  orders: Array<{ id: string; orderNo: string }>;
  submitted: boolean;
}

interface Props {
  lines: readonly OrderSourceLine[];
  /** Tạo từ bảng dự toán: gửi duyệt xong bảng chuyển "Đã đặt hàng". */
  estimateId?: string;
  onClose: () => void;
  onCreated: (result: CreatedOrders) => void;
}

/** Hộp "Tạo đơn đặt hàng nhà cung cấp" (docs/DECISIONS.md #345): gom sẵn theo nhà cung cấp của lần mua gần nhất, mỗi nhà cung cấp một đơn. */
export function CreateOrdersDialog(props: Props) {
  const suppliers = useSuppliersQuery();
  const warehouses = useWarehousesQuery();
  const options = usePurchaseOrderOptionsQuery();
  const failed = [suppliers, warehouses, options].filter((q) => q.isError);
  const ready = suppliers.data && warehouses.data && options.data;
  const cannotOrder = options.data?.canOrderHere === false;

  if (ready && !cannotOrder) {
    return (
      <OrdersForm
        {...props}
        suppliers={suppliers.data.items.filter((s) => s.isActive).map((s) => ({ value: s.id, label: s.name }))}
        warehouses={warehouses.data.items.filter((w) => w.isActive).map((w) => ({ value: w.id, label: w.name }))}
      />
    );
  }
  return (
    <PlanDialogShell
      title="Tạo đơn đặt hàng nhà cung cấp"
      onClose={props.onClose}
      footer={
        <Button type="button" variant="secondary" onClick={props.onClose}>
          Đóng
        </Button>
      }
    >
      {cannotOrder ? (
        <ErrorBanner message="Chi nhánh này không được đặt hàng nhà cung cấp riêng. Hãy gửi yêu cầu cấp hàng lên chi nhánh chính." />
      ) : failed.length > 0 ? (
        <ErrorBanner message="Không tải được nhà cung cấp và kho nhận." onRetry={() => failed.forEach((q) => void q.refetch())} />
      ) : (
        <div aria-busy="true">
          <Skeleton className="h-40 w-full" />
        </div>
      )}
    </PlanDialogShell>
  );
}

function OrdersForm({ lines, estimateId, onClose, onCreated, suppliers, warehouses }: Props & { suppliers: Array<{ value: string; label: string }>; warehouses: Array<{ value: string; label: string }> }) {
  const today = getVietnamTodayDateString();
  const initial = useMemo(
    () => groupOrders(lines, new Set(suppliers.map((s) => s.value)), warehouses.length === 1 ? warehouses[0]!.value : ''),
    // Chỉ gom một lần lúc mở hộp: danh mục tải lại nền không được xoá số đang nhập.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [orders, setOrders] = useState<OrderDraft[]>(initial);
  const [issue, setIssue] = useState<string | null>(null);
  const mutation = useCreateVaccinePlanOrdersMutation();
  const { saveError, run } = useSaveAttempt();

  const setOrder = (key: string, patch: Partial<OrderDraft>) => setOrders((all) => all.map((o) => (o.key === key ? { ...o, ...patch } : o)));
  const setLine = (key: string, drugId: string, patch: Partial<OrderDraftLine>) => setOrders((all) => all.map((o) => (o.key === key ? { ...o, lines: o.lines.map((l) => (l.drugId === drugId ? { ...l, ...patch } : l)) } : o)));

  async function save(submit: boolean) {
    const found = validateOrders(orders, today);
    setIssue(found);
    if (found) return;
    let created: CreatedOrders | null = null;
    const ok = await run(async () => {
      created = await mutation.mutateAsync({
        ...(estimateId ? { estimateId } : {}),
        submit,
        orders: orders.map((o) => ({
          supplierId: o.supplierId,
          warehouseId: o.warehouseId,
          expectedDate: o.expectedDate || null,
          lines: o.lines.map((l) => ({ drugId: l.drugId, quantity: Number(l.quantity), unitCost: l.unitCost ?? null })),
        })),
      });
    });
    if (ok && created) onCreated(created);
  }

  return (
    <PlanDialogShell
      title="Tạo đơn đặt hàng nhà cung cấp"
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={onClose}>
            Huỷ
          </Button>
          <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={() => void save(false)}>
            Lưu nháp
          </Button>
          <Button type="submit" form={FORM_ID} loading={mutation.isPending}>
            Gửi duyệt {orders.length} đơn
          </Button>
        </>
      }
    >
      <form
        id={FORM_ID}
        noValidate
        className="space-y-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void save(true);
        }}
      >
        {orders.map((o, i) => (
          <SectionCard key={o.key} title={`Đơn ${i + 1}`} hint={`${formatCount(o.lines.length)} vắc-xin, ${formatCount(orderDoses(o))} liều`}>
            <div className="grid grid-cols-1 gap-3 border-b border-slate-100 px-4 py-3 sm:grid-cols-[1.3fr_1fr_1fr]">
              <div>
                <label htmlFor={`plan-supplier-${i}`} className={LABEL}>
                  Nhà cung cấp <span className="text-rose-500">*</span>
                </label>
                <Combobox id={`plan-supplier-${i}`} value={o.supplierId} options={suppliers} placeholder="Chọn nhà cung cấp" floating onChange={(supplierId) => setOrder(o.key, { supplierId })} />
              </div>
              <div>
                <label htmlFor={`plan-warehouse-${i}`} className={LABEL}>
                  Kho nhận <span className="text-rose-500">*</span>
                </label>
                <Combobox id={`plan-warehouse-${i}`} value={o.warehouseId} options={warehouses} placeholder="Chọn kho" floating onChange={(warehouseId) => setOrder(o.key, { warehouseId })} />
              </div>
              <div>
                <label htmlFor={`plan-expected-${i}`} className={LABEL}>
                  Ngày giao dự kiến
                </label>
                <DateInput id={`plan-expected-${i}`} value={o.expectedDate} onChange={(expectedDate) => setOrder(o.key, { expectedDate })} />
              </div>
            </div>
            <ReportGridTable
              ariaLabel={`Vắc-xin của đơn ${i + 1}`}
              minWidth={680}
              columns={[{ header: 'Vắc-xin', width: 'minmax(180px, 2fr)' }, { header: 'Số cần', align: 'right', width: '80px' }, { header: 'Số đặt', align: 'right', width: '120px' }, { header: 'Đơn giá dự kiến', align: 'right', width: '160px' }, { header: 'Thành tiền', align: 'right', width: '150px' }]}
              rows={o.lines.map((l) => [
                <TwoLineCell truncate={false} key="v" main={l.vaccineName} sub={l.drugName} />,
                formatCount(l.need),
                <input
                  key="q"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label={`Số đặt ${l.vaccineName}`}
                  value={l.quantity}
                  onChange={(e) => setLine(o.key, l.drugId, { quantity: e.target.value.replace(/\D/g, '').slice(0, 7) })}
                  className={`w-20 ${NUMBER_INPUT}`}
                />,
                <span key="c" className="inline-block w-32">
                  <label htmlFor={`plan-cost-${l.drugId}`} className="sr-only">
                    Đơn giá dự kiến {l.vaccineName}
                  </label>
                  <MoneyInput id={`plan-cost-${l.drugId}`} value={l.unitCost} onChange={(unitCost) => setLine(o.key, l.drugId, { unitCost })} className={`w-full ${NUMBER_INPUT}`} />
                </span>,
                formatVndPlain(lineAmount(l)),
              ])}
              footer={['Tổng cộng', '', '', '', formatVndPlain(orderAmount(o))]}
            />
          </SectionCard>
        ))}
        <p className="text-right text-[15px] font-semibold text-slate-900">
          Tổng {orders.length} đơn: {formatVndPlain(sumBy(orders, orderAmount))}
        </p>
        {issue && <p role="alert" className="text-sm font-semibold text-rose-600">{issue}</p>}
        <RecordFormNotice saveError={saveError} />
      </form>
    </PlanDialogShell>
  );
}
