import { useState, type ReactNode } from 'react';
import { ArrowUUpLeft, DownloadSimple, Plus } from '@phosphor-icons/react';
import type { ControlledDrugReturnDetail, ControlledDrugReturnStatus, ControlledDrugReturnSummary, ListControlledDrugReturnsQuery } from '@nexamed/shared';
import { describeSaveError } from '../../shared/api/save-error';
import { formatDobDisplay } from '../../shared/format/date';
import { toVnDateAndTime } from '../../shared/format/time';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { loadAllByCursor, PRINT_LOAD_PAGE_SIZE } from '../../shared/print/load-all-pages';
import { ReportPrintAction } from '../../shared/print/ReportPrintAction';
import { REPORT_PRINT_ROW_CAP, type ReportPrintSpec } from '../../shared/print/report-print-spec';
import { Button } from '../../shared/ui/Button';
import { CollapsibleSearch } from '../../shared/ui/CollapsibleSearch';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { dateRangeChip, DateRangeFilter, FilterChips, FilterField, FilterPopover } from '../../shared/ui/FilterPopover';
import { PrescriptionKindChip } from '../../shared/ui/PrescriptionKindChip';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useHasPermission } from '../auth/usePermission';
import { buildControlledDrugReturnListPrintSpec } from '../report/report-print-builders';
import { kindOfReturn, RETURN_STATUS_META, returnQuantityText } from './controlled-drug-return-meta';
import { getControlledDrugReturn, getControlledDrugReturns } from './controlled-drug-return.api';
import { useControlledDrugReturnsQuery, useExportControlledDrugReturnsMutation } from './controlled-drug-return.queries';
import { ControlledDrugReturnDialog } from './ControlledDrugReturnDialog';
import { ControlledDrugReturnPrintView } from './ControlledDrugReturnPrintView';
import { DestroyControlledReturnDialog } from './DestroyControlledReturnDialog';

const PAGE_LIMIT = 50;
type Line = ControlledDrugReturnSummary['lines'][number];

/** Mỗi thuốc của biên bản một dòng, cao bằng nhau ở mọi cột để thẳng hàng. */
function perLine(item: ControlledDrugReturnSummary, cell: (line: Line) => ReactNode, right = false) {
  return (
    <div className="flex flex-col gap-1">
      {item.lines.map((line) => (
        <div key={`${line.drugId}:${line.batchId}`} className={`flex h-6 items-center gap-1.5 ${right ? 'justify-end' : ''}`}>
          {cell(line)}
        </div>
      ))}
    </div>
  );
}

/** Sổ thuốc gây nghiện, hướng thần, tiền chất người bệnh nộp lại (Thông tư 26/2025). Không lọc ngày sẵn để thuốc chờ huỷ của tháng trước không bị khuất. */
export function ControlledDrugReturnListPage() {
  useBreadcrumb([{ label: 'Quản lý kho' }, { label: 'Thuốc nhận lại' }]);
  const canCreate = useHasPermission('controlled_drug_return', 'create');
  const canDestroy = useHasPermission('controlled_drug_return', 'destroy');

  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q.trim(), 300);
  const [status, setStatus] = useState<ControlledDrugReturnStatus | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [receiving, setReceiving] = useState(false);
  const [destroyTarget, setDestroyTarget] = useState<ControlledDrugReturnSummary | null>(null);
  const [printing, setPrinting] = useState<ControlledDrugReturnDetail | null>(null);
  const [printError, setPrintError] = useState<{ message: string; item: ControlledDrugReturnSummary } | null>(null);

  const filter = { q: debouncedQ || undefined, status: status || undefined, from: from || undefined, to: to || undefined };
  const baseQuery: ListControlledDrugReturnsQuery = { ...filter, limit: PAGE_LIMIT };
  const listQuery = useControlledDrugReturnsQuery({ ...baseQuery, cursor: cursorStack.at(-1) });
  const exportMutation = useExportControlledDrugReturnsMutation();
  const items = listQuery.data?.items ?? [];
  const filtered = Object.values(filter).some(Boolean);

  /** Đổi bộ lọc thì về trang đầu. */
  function change<T>(setter: (value: T) => void) {
    return (value: T) => {
      setter(value);
      setCursorStack([]);
    };
  }
  const changeFrom = change(setFrom);
  const changeTo = change(setTo);
  const changeStatus = change(setStatus);
  const clearRange = () => {
    changeFrom('');
    changeTo('');
  };
  const rangeChips = dateRangeChip(from, to, clearRange, 'Ngày nhận');
  const chips = [...rangeChips, ...(status ? [{ key: 'status', label: 'Trạng thái', value: RETURN_STATUS_META[status].label, onRemove: () => changeStatus('') }] : [])];

  async function loadPrintSpec(): Promise<ReportPrintSpec> {
    const { pages, capped } = await loadAllByCursor((cursor) => getControlledDrugReturns({ ...baseQuery, limit: PRINT_LOAD_PAGE_SIZE, cursor }), REPORT_PRINT_ROW_CAP);
    const spec = buildControlledDrugReturnListPrintSpec(
      pages.flatMap((p) => p.items).slice(0, REPORT_PRINT_ROW_CAP),
      chips.map((c) => `${c.label}: ${c.value}`),
    );
    return capped ? { ...spec, note: `Chỉ in ${REPORT_PRINT_ROW_CAP.toLocaleString('vi-VN')} biên bản đầu theo bộ lọc hiện tại.` } : spec;
  }

  function print(detail: ControlledDrugReturnDetail) {
    setPrinting(detail);
    // Chờ React vẽ xong bản in ẩn rồi mới mở hộp in.
    setTimeout(() => {
      window.print();
      setPrinting(null);
    }, 150);
  }

  async function printRow(item: ControlledDrugReturnSummary) {
    setPrintError(null);
    try {
      print(await getControlledDrugReturn(item.id));
    } catch (err) {
      setPrintError({ message: `Không in được biên bản ${item.returnNo}. ${describeSaveError(err)}`, item });
    }
  }

  return (
    <div className="flex h-full flex-col gap-2.5 p-3">
      <h1 className="sr-only">Thuốc nhận lại</h1>
      <div className="flex flex-shrink-0 flex-wrap items-end justify-between gap-2.5 px-1">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <CollapsibleSearch value={q} onChange={change(setQ)} placeholder="Tên bệnh nhân, mã đơn, số biên bản" ariaLabel="Tìm theo tên bệnh nhân, mã đơn, số biên bản" width={300} />
            <FilterPopover
              activeCount={chips.length}
              onReset={() => {
                clearRange();
                changeStatus('');
              }}
            >
              <DateRangeFilter idPrefix="return" label="Ngày nhận" from={from} to={to} onFromChange={changeFrom} onToChange={changeTo} />
              <FilterField label="Trạng thái" htmlFor="return-status">
                <Combobox
                  id="return-status"
                  value={status}
                  onChange={(v) => changeStatus(v as ControlledDrugReturnStatus | '')}
                  options={[{ value: '', label: 'Tất cả' }, ...Object.entries(RETURN_STATUS_META).map(([value, meta]) => ({ value, label: meta.label }))]}
                />
              </FilterField>
            </FilterPopover>
          </div>
          <FilterChips chips={chips} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" loading={exportMutation.isPending} onClick={() => exportMutation.mutate(filter)}>
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            Xuất Excel
          </Button>
          <ReportPrintAction loadSpec={loadPrintSpec} />
          {canCreate && (
            <Button type="button" onClick={() => setReceiving(true)}>
              <Plus size={16} weight="bold" aria-hidden="true" />
              Nhận lại thuốc
            </Button>
          )}
        </div>
      </div>

      {printError && <ErrorBanner message={printError.message} onRetry={() => void printRow(printError.item)} />}
      {listQuery.isError && <ErrorBanner error={listQuery.error} message="Không tải được sổ thuốc nhận lại." onRetry={() => void listQuery.refetch()} />}
      {listQuery.isPending && (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}
      {listQuery.isSuccess && items.length === 0 && (
        <EmptyState icon={ArrowUUpLeft} title={filtered ? 'Không có biên bản nào khớp' : 'Chưa nhận lại thuốc nào'} description={filtered ? 'Thử bỏ bớt điều kiện tìm hoặc lọc.' : 'Thuốc gây nghiện, hướng thần, tiền chất người bệnh nộp lại sẽ hiện ở đây.'} />
      )}
      {listQuery.isSuccess && items.length > 0 && (
        <DataTable
          fill
          minWidth={1010}
          ariaLabel="Sổ thuốc nhận lại"
          rows={items}
          getRowKey={(item) => item.id}
          columns={[
            { key: 'no', header: 'Số biên bản', nowrap: true, cell: (item) => <span className="font-semibold text-slate-900">{item.returnNo}</span> },
            { key: 'date', header: 'Ngày nhận', align: 'center', nowrap: true, cell: (item) => formatDobDisplay(toVnDateAndTime(item.receivedAt).date) },
            { key: 'patient', header: 'Người bệnh', widthClassName: 'min-w-[120px]', cell: (item) => item.patientName },
            {
              key: 'drug',
              header: 'Thuốc',
              widthClassName: 'min-w-[150px]',
              cell: (item) =>
                perLine(item, (line) => (
                  <>
                    <PrescriptionKindChip kind={kindOfReturn(line.controlType)} />
                    <span className="line-clamp-1 break-all" title={line.drugName}>
                      {line.drugName}
                    </span>
                  </>
                )),
            },
            { key: 'batch', header: 'Lô', nowrap: true, cell: (item) => perLine(item, (line) => line.batchNo) },
            { key: 'quantity', header: 'Số lượng', align: 'right', nowrap: true, cell: (item) => perLine(item, (line) => returnQuantityText(line.quantity, line.unitName), true) },
            { key: 'status', header: 'Trạng thái', align: 'center', nowrap: true, cell: (item) => <StatusBadge tone={RETURN_STATUS_META[item.status].tone}>{RETURN_STATUS_META[item.status].label}</StatusBadge> },
            {
              key: 'actions',
              header: <span className="sr-only">Thao tác</span>,
              align: 'right',
              nowrap: true,
              cell: (item) => (
                <div className="flex items-center justify-end gap-1">
                  <Button type="button" variant="secondary" className="px-2 py-1 text-xs" onClick={() => void printRow(item)}>
                    In biên bản
                  </Button>
                  {canDestroy && item.status === 'PENDING_DESTRUCTION' && (
                    <Button type="button" variant="info" className="px-2 py-1 text-xs" onClick={() => setDestroyTarget(item)}>
                      Ghi đã huỷ
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}
      {listQuery.isSuccess && (cursorStack.length > 0 || listQuery.data.nextCursor) && (
        <div className="flex flex-shrink-0 items-center justify-center gap-2 py-1">
          <Button type="button" variant="secondary" disabled={cursorStack.length === 0} onClick={() => setCursorStack((s) => s.slice(0, -1))}>
            ← Trang trước
          </Button>
          <Button type="button" variant="secondary" disabled={!listQuery.data.nextCursor} onClick={() => setCursorStack((s) => [...s, listQuery.data!.nextCursor!])}>
            Trang sau →
          </Button>
        </div>
      )}

      {receiving && (
        <ControlledDrugReturnDialog
          onClose={() => setReceiving(false)}
          onSaved={(detail) => {
            setReceiving(false);
            print(detail);
          }}
        />
      )}
      {destroyTarget && <DestroyControlledReturnDialog target={destroyTarget} onClose={() => setDestroyTarget(null)} />}
      {printing && <ControlledDrugReturnPrintView data={printing} />}
    </div>
  );
}
