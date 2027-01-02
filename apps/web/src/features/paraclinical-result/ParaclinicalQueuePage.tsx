import { useMemo, useState } from 'react';
import { ArrowCounterClockwise, Barcode, Eye, Flask, Printer, Scan, Warning } from '@phosphor-icons/react';
import { useNavigate } from 'react-router-dom';
import type { ListParaclinicalQueueQuery, ParaclinicalQueueBucket, ParaclinicalQueueRow } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { formatClockTime } from '../../shared/format/time';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { CollapsibleSearch } from '../../shared/ui/CollapsibleSearch';
import { DateInput } from '../../shared/ui/DateInput';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { FilterChips, FilterField, FilterPopover } from '../../shared/ui/FilterPopover';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { RowActionMenu } from '../../shared/ui/RowActionMenu';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useActorDepartmentId, useDataScope, useHasPermission } from '../auth/usePermission';
import { formatWaitDuration, genderShort, isLongWait, QUEUE_BUCKET_ORDER, SERVICE_KIND_LABELS } from './paraclinical-result-labels';
import { PARACLINICAL_GROUP_META, type ParaclinicalGroup } from './paraclinical-group';
import { ParaclinicalOrderQuickViewDialog } from './ParaclinicalOrderQuickViewDialog';
import { useParaclinicalQueueQuery, useStartParaclinicalMutation } from './paraclinical-result.queries';
import { CapColorDot } from '../../shared/ui/SpecimenCapColor';
import { normalizeScan } from './specimen-scan';
import { useSpecimenCollection } from './specimen-tube.queries';
import { SpecimenCollectionDialog } from './SpecimenCollectionDialog';
import { SpecimenUncollectDialog } from './SpecimenUncollectDialog';

/**
 * Bộ cột theo nhóm menu và tab (mockup 12a/12b, 13a/13d). Xét nghiệm: tab "Chờ lấy mẫu" có cột "Ống cần lấy", tab "Đã lấy mẫu" có "Ống mẫu (SID)" kèm giờ/người lấy + "Kết quả"
 * (docs/DECISIONS.md #220); các tab còn lại giữ cột "Mẫu bệnh phẩm". CĐHA & thăm dò có loại dịch vụ (dòng phụ dưới tên) + "Phòng thực hiện".
 */
type ColumnKind = 'lab-waiting' | 'lab-collected' | 'lab-default' | 'imaging';
function columnKindOf(group: ParaclinicalGroup, bucket: ParaclinicalQueueBucket): ColumnKind {
  if (group === 'imaging') return 'imaging';
  if (bucket === 'WAITING') return 'lab-waiting';
  if (bucket === 'IN_PROGRESS') return 'lab-collected';
  return 'lab-default';
}

/** Hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD (định dạng `sv-SE` chính là ISO). */
function todayVn(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
}

const distinct = (values: string[]): string[] => [...new Set(values)].sort((a, b) => a.localeCompare(b, 'vi'));

/**
 * Hàng đợi cận lâm sàng — 2 menu riêng (`/paraclinical/lab`, `/paraclinical/imaging`; Cận lâm sàng GĐ4, docs/DECISIONS.md #212, tách menu #215; mockup 12a/12b). Cùng một trang, khác
 * nhóm dịch vụ + quyền + vài cột/bộ lọc: Xét nghiệm có bước LẤY MẪU và lọc theo nhóm xét nghiệm / mẫu bệnh phẩm; CĐHA & Thăm dò chức năng có bước GỌI VÀO PHÒNG và lọc theo loại / phòng.
 * 5 tab: Chờ thu tiền → Chờ lấy mẫu (gọi vào phòng) → Đang thực hiện → Chờ duyệt kết quả → Đã trả kết quả. Xét nghiệm cùng phiếu + cùng trạng thái gộp 1 dòng (một lần lấy mẫu,
 * một màn nhập kết quả); chẩn đoán hình ảnh / thăm dò chức năng mỗi dịch vụ 1 dòng. Tự làm mới mỗi 30 giây. Các bộ lọc lọc ngay trên dữ liệu đã tải (số trên tab không đổi theo bộ lọc).
 */
export function ParaclinicalQueuePage({ group }: { group: ParaclinicalGroup }) {
  const meta = PARACLINICAL_GROUP_META[group];
  useBreadcrumb([{ label: 'Cận lâm sàng' }, { label: meta.label }]);
  const navigate = useNavigate();
  const canEnter = useHasPermission(meta.permissionModule, 'enter');
  const canApprove = useHasPermission(meta.permissionModule, 'approve');
  // Quyền giới hạn theo Khoa/Phòng mà tài khoản chưa được gán phòng thì không khớp phòng nào → hàng đợi luôn trống; báo rõ thay vì để trống im lặng.
  const scopedToDepartment = useDataScope(meta.permissionModule, 'read') === 'department';
  const actorDepartmentId = useActorDepartmentId();
  const missingDepartment = scopedToDepartment && actorDepartmentId === null;
  const [bucket, setBucket] = useState<ParaclinicalQueueBucket>('WAITING');
  const [date, setDate] = useState(todayVn);
  const [filterA, setFilterA] = useState(''); // xét nghiệm: nhóm xét nghiệm · CĐHA: loại dịch vụ
  const [filterB, setFilterB] = useState(''); // xét nghiệm: mẫu bệnh phẩm · CĐHA: phòng thực hiện
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search.trim(), 250);
  const [actionError, setActionError] = useState<string | null>(null);
  const [quickViewRow, setQuickViewRow] = useState<ParaclinicalQueueRow | null>(null);
  // Lấy mẫu xét nghiệm có ống mẫu/tem mã vạch (docs/DECISIONS.md #220): hộp thoại lấy mẫu của một phiếu, hộp thoại huỷ xác nhận, ô quét mã ống.
  const [collection, setCollection] = useState<{ orderId: string; initialSid: string | null } | null>(null);
  const [uncollectRow, setUncollectRow] = useState<ParaclinicalQueueRow | null>(null);
  const [scanText, setScanText] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const specimen = useSpecimenCollection();
  const columnKind = columnKindOf(group, bucket);

  const params: ListParaclinicalQueueQuery = useMemo(() => ({ date, ...(debouncedSearch ? { q: debouncedSearch } : {}) }), [date, debouncedSearch]);
  const query = useParaclinicalQueueQuery(group, params);
  const startMutation = useStartParaclinicalMutation();

  const allRows = useMemo(() => query.data?.items ?? [], [query.data]);
  const counts = query.data?.counts;

  const rows = allRows.filter((r) => {
    if (r.bucket !== bucket) return false;
    if (group === 'lab') return (filterA === '' || r.categoryNames.includes(filterA)) && (filterB === '' || r.specimenNames.includes(filterB));
    return (filterA === '' || r.serviceKind === filterA) && (filterB === '' || r.departmentId === filterB);
  });

  // Tuỳ chọn bộ lọc lấy từ chính dữ liệu đang có trong hàng đợi (không gọi thêm API danh mục — kỹ thuật viên không nhất thiết có quyền đọc danh mục).
  const filterOptions = useMemo(() => {
    if (group === 'lab') {
      return {
        a: [{ value: '', label: 'Tất cả nhóm xét nghiệm' }, ...distinct(allRows.flatMap((r) => r.categoryNames)).map((n) => ({ value: n, label: n }))],
        b: [{ value: '', label: 'Tất cả mẫu bệnh phẩm' }, ...distinct(allRows.flatMap((r) => r.specimenNames)).map((n) => ({ value: n, label: n }))],
      };
    }
    const rooms = new Map<string, string>();
    for (const r of allRows) if (r.departmentId && r.departmentName) rooms.set(r.departmentId, r.departmentName);
    return {
      a: [
        { value: '', label: 'Tất cả loại dịch vụ' },
        { value: 'IMAGING', label: SERVICE_KIND_LABELS.IMAGING },
        { value: 'FUNCTIONAL', label: SERVICE_KIND_LABELS.FUNCTIONAL },
      ],
      b: [{ value: '', label: 'Tất cả phòng thực hiện' }, ...[...rooms.entries()].map(([value, label]) => ({ value, label }))],
    };
  }, [group, allRows]);

  /** "Gọi vào phòng" — chỉ CĐHA & Thăm dò chức năng. Xét nghiệm mở hộp thoại lấy mẫu (`setCollection`). */
  async function handleStart(row: ParaclinicalQueueRow) {
    setActionError(null);
    try {
      const res = await startMutation.mutateAsync({ itemIds: row.itemIds });
      navigate(`${meta.basePath}/items/${res.itemId}`);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : 'Không thực hiện được. Thử lại sau.');
    }
  }

  /** Ô "Quét mã ống" (súng quét USB gõ mã + Enter): ống chưa lấy → mở hộp thoại với ống đó đã tích; ống đã lấy → mở thẳng màn nhập kết quả; ống huỷ/lạ → báo lỗi tại chỗ. */
  async function handleScan() {
    const sid = normalizeScan(scanText);
    setScanText('');
    if (sid === '') return;
    setScanError(null);
    setActionError(null);
    try {
      const found = await specimen.lookup.mutateAsync(sid);
      if (found.encounterCancelled) setScanError(`Ống ${sid} thuộc lượt khám đã huỷ — không còn dùng được.`);
      else if (found.status === 'CANCELLED') setScanError(`Ống ${sid} đã huỷ${found.replacedBySid ? ` — dùng ống thay thế ${found.replacedBySid}` : ''}.`);
      else if (found.status === 'PENDING') {
        if (canEnter) setCollection({ orderId: found.orderId, initialSid: sid });
        else setScanError('Tài khoản không có quyền lấy mẫu xét nghiệm.');
      } else if (found.itemId) navigate(`${meta.basePath}/items/${found.itemId}`);
    } catch (err) {
      setScanError(err instanceof ApiError && err.code === 'NOT_FOUND' ? `Không tìm thấy ống mang mã ${sid}.` : err instanceof ApiError ? err.message : 'Không tra được mã ống. Thử lại sau.');
    }
  }

  function actionOf(row: ParaclinicalQueueRow): { label: string; run: () => void; loading?: boolean } | null {
    const open = () => navigate(`${meta.basePath}/items/${row.key}`);
    switch (row.bucket) {
      case 'WAITING':
        if (!canEnter) return null;
        return group === 'lab' ? { label: meta.startLabel, run: () => setCollection({ orderId: row.orderId, initialSid: null }) } : { label: meta.startLabel, run: () => void handleStart(row), loading: startMutation.isPending };
      case 'IN_PROGRESS':
        return { label: canEnter ? 'Nhập kết quả' : 'Xem', run: open };
      case 'PENDING_APPROVAL':
        return { label: canApprove ? 'Duyệt kết quả' : 'Xem', run: open };
      case 'COMPLETED':
        return { label: 'Xem kết quả', run: open };
      default:
        return null;
    }
  }

  const EmptyIcon = group === 'lab' ? Flask : Scan;

  const serviceColumn = (header: string, sub?: (row: ParaclinicalQueueRow) => string): DataTableColumn<ParaclinicalQueueRow> => ({
    key: 'services',
    header,
    cell: (row) => (
      <div title={row.serviceNames.join(', ')}>
        <span className="line-clamp-2">{row.serviceNames.join(', ')}</span>
        {sub && <span className="block text-[13px] text-slate-600">{sub(row)}</span>}
      </div>
    ),
  });
  const waitColumn: DataTableColumn<ParaclinicalQueueRow> = {
    key: 'wait',
    header: 'Chờ · Thanh toán',
    align: 'center',
    nowrap: true,
    cell: (row) => {
      const done = row.bucket === 'COMPLETED';
      const long = (row.bucket === 'WAITING' || row.bucket === 'IN_PROGRESS') && isLongWait(row.waitingSince);
      return (
        <div className="flex flex-col items-center gap-1">
          {long ? <StatusBadge tone="danger">{formatWaitDuration(row.waitingSince)}</StatusBadge> : done ? formatClockTime(row.waitingSince) : formatWaitDuration(row.waitingSince)}
          {row.paid ? <StatusBadge tone="success">Đã thu</StatusBadge> : <StatusBadge tone="warning">{row.bucket === 'AWAITING_PAYMENT' ? 'Chưa thu' : 'Nợ phí'}</StatusBadge>}
        </div>
      );
    },
  };
  const kindColumns: Record<ColumnKind, DataTableColumn<ParaclinicalQueueRow>[]> = {
    'lab-waiting': [
      serviceColumn('Xét nghiệm chỉ định'),
      {
        key: 'tubes',
        header: 'Ống cần lấy',
        cell: (row) =>
          row.tubes.length === 0 ? (
            <span className="text-slate-400">—</span>
          ) : (
            <div className="flex flex-col gap-1">
              {row.tubes.map((tube, index) => (
                <div key={tube.id ?? `${index}-${tube.specimenName ?? ''}`} className="flex items-center gap-1.5 text-[13px] font-medium">
                  <CapColorDot color={tube.capColor} />
                  <span>
                    {tube.capLabel ?? 'Ống'}
                    {!tube.sid && tube.specimenName ? ` · ${tube.specimenName}` : ''}
                  </span>
                  {tube.sid && <span className="flex-none font-semibold tabular-nums">{tube.sid}</span>}
                </div>
              ))}
            </div>
          ),
      },
      waitColumn,
    ],
    'lab-collected': [
      serviceColumn('Xét nghiệm'),
      {
        key: 'tubes',
        header: 'Ống mẫu (SID) · Lấy mẫu',
        cell: (row) =>
          row.tubes.length === 0 ? (
            <span className="text-slate-400">—</span>
          ) : (
            <div className="flex flex-col gap-1">
              {row.tubes.map((tube, index) => (
                <div key={tube.id ?? index} className="flex items-center gap-1.5 text-[13px] font-semibold tabular-nums">
                  <CapColorDot color={tube.capColor} size={12} />
                  {tube.sid}
                </div>
              ))}
              {row.collectedAt && <div className="text-[13px] text-slate-600">{[formatClockTime(row.collectedAt), row.collectedByName].filter(Boolean).join(' · ')}</div>}
            </div>
          ),
      },
      { key: 'result', header: 'Kết quả', align: 'center', nowrap: true, cell: (row) => (row.hasDraft ? <StatusBadge tone="warning">Đang nhập</StatusBadge> : <StatusBadge tone="neutral">Chưa nhập</StatusBadge>) },
    ],
    'lab-default': [serviceColumn('Xét nghiệm chỉ định'), { key: 'specimen', header: 'Mẫu bệnh phẩm', cell: (row) => (row.specimenNames.length > 0 ? row.specimenNames.join(', ') : '—') }, waitColumn],
    imaging: [
      serviceColumn('Dịch vụ chỉ định', (row) => (row.serviceKind === 'FUNCTIONAL' ? 'Thăm dò chức năng' : 'Chẩn đoán hình ảnh')),
      { key: 'department', header: 'Phòng thực hiện', cell: (row) => row.departmentName ?? '—' },
      waitColumn,
    ],
  };
  const columns: DataTableColumn<ParaclinicalQueueRow>[] = [
    {
      key: 'orderNo',
      header: 'Mã phiếu',
      align: 'center',
      nowrap: true,
      cell: (row) => (
        <>
          <span className="font-semibold">{row.orderNo}</span>
          {row.isAmendment && (
            <div className="mt-0.5">
              <StatusBadge tone="accent">Đính chính</StatusBadge>
            </div>
          )}
        </>
      ),
    },
    { key: 'patient', header: 'Bệnh nhân', widthClassName: 'w-[18%]', truncate: true, cell: (row) => <TwoLineCell main={row.patientName} sub={`${row.patientCode} · ${row.ageLabel || '—'} · ${genderShort(row.gender)}`} /> },
    ...kindColumns[columnKind],
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      nowrap: true,
      cell: (row) => {
        const action = actionOf(row);
        return (
          <div className="flex items-center justify-end gap-1.5">
            {/* Dòng chưa thu tiền không có nút chính — trạng thái đã hiện ở cột "Thanh toán" nên không lặp lại chữ ở đây. */}
            {action && (
              <Button type="button" className="whitespace-nowrap px-3" onClick={action.run} loading={action.loading}>
                {action.label}
              </Button>
            )}
            <Button type="button" variant="secondary" className="flex-shrink-0 px-2.5" aria-label={`Xem chi tiết phiếu ${row.orderNo}`} title="Xem chi tiết phiếu" onClick={() => setQuickViewRow(row)}>
              <Eye size={16} weight="regular" aria-hidden="true" />
            </Button>
            {columnKind === 'lab-collected' && canEnter && (
              <RowActionMenu
                label={`Thao tác khác của phiếu ${row.orderNo}`}
                items={[
                  {
                    key: 'reprint',
                    label: 'In lại tem ống mẫu',
                    description: 'Mở hộp thoại ống mẫu để in lại tem (giữ nguyên mã ống)',
                    icon: <Printer size={15} weight="bold" aria-hidden="true" />,
                    onClick: () => setCollection({ orderId: row.orderId, initialSid: null }),
                  },
                  {
                    key: 'uncollect',
                    label: 'Huỷ xác nhận đã lấy mẫu',
                    description: row.hasDraft
                      ? 'Đã có bản nháp kết quả — không huỷ được'
                      : row.tubes.some((t) => t.id !== null)
                        ? 'Trả phiếu về “Chờ lấy mẫu”, bắt buộc nhập lý do'
                        : 'Phiếu lấy mẫu trước khi có ống mẫu — không huỷ được',
                    icon: <ArrowCounterClockwise size={15} weight="bold" aria-hidden="true" />,
                    danger: true,
                    disabled: row.hasDraft || !row.tubes.some((t) => t.id !== null),
                    onClick: () => setUncollectRow(row),
                  },
                ]}
              />
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-6 pb-5 pt-4">
      <h1 className="sr-only">{meta.queueTitle}</h1>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc theo trạng thái">
          {QUEUE_BUCKET_ORDER.map((key) => {
            const active = bucket === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setBucket(key)}
                aria-pressed={active}
                // pt-1/pb-2 (không phải py-1.5): chữ Segoe UI có khoảng trống dưới đường cơ sở lớn hơn trên nên nhìn bị lệch xuống; dồn thêm đệm xuống đáy để chữ nằm giữa pill.
                className={`rounded-full border px-3.5 pb-2 pt-1 text-[13px] font-semibold ${active ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}
              >
                {meta.bucketLabels[key]} {counts?.[key] ?? ''}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {group === 'lab' && canEnter && (
            <div className="relative">
              <label htmlFor="pq-scan" className="sr-only">
                Quét mã ống
              </label>
              <Barcode size={16} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-blue-600" aria-hidden="true" />
              <input
                id="pq-scan"
                value={scanText}
                onChange={(e) => setScanText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleScan();
                  }
                }}
                autoComplete="off"
                placeholder="Quét mã ống…"
                className="w-52 rounded-md border-2 border-blue-500 py-1.5 pl-8 pr-2.5 text-[13px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/25"
              />
            </div>
          )}
          <CollapsibleSearch value={search} onChange={setSearch} placeholder="Tìm tên, mã BN, mã phiếu…" ariaLabel="Tìm bệnh nhân" width={280} />
          <FilterPopover
            align="right"
            activeCount={(filterA ? 1 : 0) + (filterB ? 1 : 0) + (date !== todayVn() ? 1 : 0)}
            onReset={() => {
              setFilterA('');
              setFilterB('');
              setDate(todayVn());
            }}
          >
            <FilterField label={group === 'lab' ? 'Nhóm xét nghiệm' : 'Loại dịch vụ'} htmlFor="pq-filter-a">
              <Combobox id="pq-filter-a" value={filterA} onChange={setFilterA} options={filterOptions.a} dense floating />
            </FilterField>
            <FilterField label={group === 'lab' ? 'Mẫu bệnh phẩm' : 'Phòng thực hiện'} htmlFor="pq-filter-b">
              <Combobox id="pq-filter-b" value={filterB} onChange={setFilterB} options={filterOptions.b} dense floating />
            </FilterField>
            <FilterField label="Ngày" htmlFor="pq-date">
              <div className="w-40">
                <DateInput id="pq-date" value={date} onChange={(v) => v && setDate(v)} dense />
              </div>
            </FilterField>
          </FilterPopover>
        </div>
      </div>
      <FilterChips
        chips={[
          { key: 'date', label: 'Ngày', value: date.split('-').reverse().join('/') },
          ...(filterA ? [{ key: 'a', label: group === 'lab' ? 'Nhóm xét nghiệm' : 'Loại dịch vụ', value: filterOptions.a.find((o) => o.value === filterA)?.label ?? filterA, onRemove: () => setFilterA('') }] : []),
          ...(filterB ? [{ key: 'b', label: group === 'lab' ? 'Mẫu bệnh phẩm' : 'Phòng thực hiện', value: filterOptions.b.find((o) => o.value === filterB)?.label ?? filterB, onRemove: () => setFilterB('') }] : []),
        ]}
      />

      {missingDepartment && (
        <div role="alert" className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] font-semibold text-amber-800">
          <Warning size={16} weight="fill" className="mt-0.5 flex-none" aria-hidden="true" />
          Tài khoản của bạn chỉ được xem việc của Khoa/Phòng mình nhưng chưa được gán Khoa/Phòng nên hàng đợi sẽ luôn trống. Nhờ quản trị viên gán Khoa/Phòng ở "Quản lý tài khoản".
        </div>
      )}
      {query.isError && <ErrorBanner error={query.error} message={`Không tải được ${meta.queueTitle.toLowerCase()}.`} onRetry={() => query.refetch()} />}
      {actionError && <ErrorBanner message={actionError} />}
      {scanError && (
        <div role="alert" className="flex items-center gap-2 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-[13px] font-semibold text-rose-700">
          <Warning size={16} weight="fill" className="flex-none" aria-hidden="true" />
          {scanError}
        </div>
      )}

      <DataTable
        ariaLabel={meta.queueTitle}
        fill
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.key}
        tail={
          <>
            {query.isLoading && (
              <div className="space-y-2 p-3">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            )}
            {!query.isLoading && rows.length === 0 && !query.isError && (
              <div className="p-6">
              <EmptyState
                icon={EmptyIcon}
                title="Không có phiếu nào ở trạng thái này"
                description={bucket === 'COMPLETED' ? 'Chưa có kết quả nào được trả trong ngày đang xem.' : 'Phiếu mới sẽ tự xuất hiện khi bác sĩ chỉ định và thu ngân thu tiền.'}
              />
              </div>
            )}
          </>
        }
        bottomBar={
          <div className="flex-shrink-0 border-t border-slate-200 px-4 py-2 text-center text-xs text-slate-600">
            {rows.length > 0 ? `${rows.length} phiếu ở "${meta.bucketLabels[bucket]}"` : ''}
            {query.data && !query.data.allowBeforePayment && bucket === 'WAITING' ? ` · Chỉ phiếu đã thu tiền mới ${group === 'lab' ? 'lấy mẫu' : 'gọi vào phòng'} được` : ''}
          </div>
        }
      />
      {quickViewRow && <ParaclinicalOrderQuickViewDialog row={quickViewRow} group={group} onClose={() => setQuickViewRow(null)} />}
      {collection && <SpecimenCollectionDialog orderId={collection.orderId} initialSid={collection.initialSid} onClose={() => setCollection(null)} />}
      {uncollectRow && (
        <SpecimenUncollectDialog
          orderNo={uncollectRow.orderNo}
          tubeIds={uncollectRow.tubes.flatMap((t) => (t.id ? [t.id] : []))}
          onClose={() => setUncollectRow(null)}
          onDone={() => setUncollectRow(null)}
        />
      )}
    </div>
  );
}
