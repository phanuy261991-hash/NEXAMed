import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, NotePencil, PaperPlaneTilt, Prohibit, Syringe, UploadSimple, WarningCircle } from '@phosphor-icons/react';
import type { VaccinationSubmissionRow, VaccinationSubmissionStatus } from '@nexamed/shared';
import { EMPTY_LIST } from '../../shared/empty-list';
import { describeSaveError } from '../../shared/api/save-error';
import { formatDateTimeVn } from '../../shared/format/time';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { DateInput } from '../../shared/ui/DateInput';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { DialogShell, InfoRow } from '../../shared/ui/InfoDialog';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useHasPermission } from '../auth/usePermission';
import { ImmunizationProfileDialog } from './ImmunizationProfileDialog';
import { VACCINATION_SUBMISSION_LABEL, VACCINATION_SUBMISSION_TONE, needsPatientInfo, submissionNote } from './vaccination-interop-view';
import { useSendVaccinationSubmissionMutation, useVaccinationInteropStatusQuery, useVaccinationSubmissionsQuery } from './vaccination-interop.queries';

const PAGE_SIZE = 30;
/** Khớp `VACCINATION_SUBMISSION_MAX_DAYS` ở packages/shared (web không import giá trị từ shared). */
const MAX_DAYS = 93;
const TITLE = 'Liên thông tiêm chủng';

const TILES: { key: 'ALL' | VaccinationSubmissionStatus; label: string; valueClass: string }[] = [
  { key: 'ALL', label: 'Tất cả', valueClass: 'text-slate-900' },
  { key: 'NEEDS_INFO', label: VACCINATION_SUBMISSION_LABEL.NEEDS_INFO, valueClass: 'text-amber-700' },
  { key: 'PENDING', label: VACCINATION_SUBMISSION_LABEL.PENDING, valueClass: 'text-blue-700' },
  { key: 'FAILED', label: VACCINATION_SUBMISSION_LABEL.FAILED, valueClass: 'text-rose-700' },
  { key: 'SENT', label: VACCINATION_SUBMISSION_LABEL.SENT, valueClass: 'text-emerald-700' },
  { key: 'AMENDED', label: VACCINATION_SUBMISSION_LABEL.AMENDED, valueClass: 'text-slate-700' },
];

function daysAgo(days: number): string {
  return new Date(Date.parse(getVietnamTodayDateString()) - days * 86_400_000).toISOString().slice(0, 10);
}

function rangeIssue(from: string, to: string): string | null {
  if (!from || !to) return 'Chọn đủ từ ngày và đến ngày.';
  if (from > to) return 'Từ ngày phải trước hoặc bằng đến ngày.';
  return (Date.parse(to) - Date.parse(from)) / 86_400_000 >= MAX_DAYS ? `Chọn khoảng tối đa ${MAX_DAYS} ngày.` : null;
}

const patientLine = (row: VaccinationSubmissionRow) => `${row.patient.fullName}, ${row.patient.patientCode}`;
const doseLine = (row: VaccinationSubmissionRow) => `${row.vaccineName}, mũi ${row.doseNo}`;
const attemptLine = (row: VaccinationSubmissionRow) => `${row.lastAttemptAt ? `${formatDateTimeVn(row.lastAttemptAt)}, ` : ''}thử ${row.attempts} lần`;

type Notice = { tone: 'success' | 'warning' | 'danger'; text: string };
const NOTICE_CLASS: Record<Notice['tone'], string> = {
  success: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  warning: 'border-amber-300 bg-amber-50 text-amber-800',
  danger: 'border-rose-300 bg-rose-50 text-rose-700',
};

/** "Liên thông › Tiêm chủng" (docs/DECISIONS.md #353): mũi tiêm của chi nhánh đang làm việc gửi lên Hệ thống tiêm chủng quốc gia. */
export function VaccinationSubmissionListPage() {
  useBreadcrumb([{ label: 'Liên thông' }, { label: 'Tiêm chủng' }]);
  const navigate = useNavigate();
  const statusQuery = useVaccinationInteropStatusQuery();
  const enabled = statusQuery.data?.enabled === true;
  const canOpenCatalog = useHasPermission('vaccine_catalog', 'read');

  const [status, setStatus] = useState<'ALL' | VaccinationSubmissionStatus>('ALL');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState(() => daysAgo(6));
  const [dateTo, setDateTo] = useState(getVietnamTodayDateString);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [viewing, setViewing] = useState<VaccinationSubmissionRow | null>(null);
  const [errorRow, setErrorRow] = useState<VaccinationSubmissionRow | null>(null);
  const [profileRow, setProfileRow] = useState<VaccinationSubmissionRow | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const debouncedSearch = useDebouncedValue(search.trim());
  const issue = rangeIssue(dateFrom, dateTo);
  const listQuery = useVaccinationSubmissionsQuery({ status: status === 'ALL' ? undefined : status, search: debouncedSearch || undefined, dateFrom, dateTo, limit }, enabled && !issue);
  const sendMutation = useSendVaccinationSubmissionMutation();
  const data = issue ? undefined : listQuery.data;
  const items = data?.items ?? (EMPTY_LIST as VaccinationSubmissionRow[]);
  const sendEnabled = data?.sendEnabled === true;
  const filter = (apply: () => void) => {
    apply();
    setLimit(PAGE_SIZE);
  };

  function send(row: VaccinationSubmissionRow) {
    setNotice(null);
    sendMutation.mutate(row.id, {
      onSuccess: (r) => {
        setNotice({ tone: r.outcome === 'SENT' ? 'success' : r.outcome === 'REJECTED' ? 'danger' : 'warning', text: `${patientLine(row)}: ${r.message}` });
        setErrorRow(null);
      },
      onError: (err) => {
        setNotice({ tone: 'danger', text: describeSaveError(err) });
        setErrorRow(null);
      },
    });
  }

  /** Thiếu ở hồ sơ thì mở hộp nhập; chỉ thiếu thông tin vắc-xin thì chỉ ra nơi nhập là danh mục Vắc-xin. */
  const supplement = (row: VaccinationSubmissionRow) => (needsPatientInfo(row.missing) ? setProfileRow(row) : setViewing(row));

  if (statusQuery.isError) {
    return (
      <div className="p-3">
        <ErrorBanner error={statusQuery.error} message="Không tải được trạng thái liên thông tiêm chủng." onRetry={() => void statusQuery.refetch()} />
      </div>
    );
  }
  if (statusQuery.isSuccess && !enabled) {
    return (
      <div className="p-3">
        <h1 className="sr-only">{TITLE}</h1>
        <EmptyState icon={Prohibit} title="Liên thông tiêm chủng đang tắt" description='Bật "Có liên thông" ở Cấu hình hệ thống, mục "Liên thông tiêm chủng".' />
      </div>
    );
  }

  const actionButton = (label: string, Icon: typeof Eye, onClick: () => void, extra: { disabled?: boolean; title?: string; loading?: boolean } = {}) => (
    <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" onClick={onClick} {...extra}>
      <Icon size={14} weight="bold" aria-hidden="true" />
      {label}
    </Button>
  );
  const sendButton = (row: VaccinationSubmissionRow, label: string) =>
    actionButton(label, PaperPlaneTilt, () => send(row), {
      disabled: !sendEnabled || sendMutation.isPending,
      loading: sendMutation.isPending && sendMutation.variables === row.id,
      title: sendEnabled ? undefined : 'Chưa bật gửi lên hệ thống ở Cấu hình hệ thống',
    });

  const columns: DataTableColumn<VaccinationSubmissionRow>[] = [
    { key: 'time', header: 'Giờ tiêm', nowrap: true, cell: (r) => <span className="tabular-nums">{formatDateTimeVn(r.administeredAt)}</span> },
    { key: 'patient', header: 'Bệnh nhân', cell: (r) => <TwoLineCell truncate={false} main={r.patient.fullName} sub={r.patient.patientCode} /> },
    { key: 'vaccine', header: 'Vắc-xin', cell: (r) => <TwoLineCell truncate={false} main={doseLine(r)} sub={r.batchNo ? `Lô ${r.batchNo}` : null} /> },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      nowrap: true,
      cell: (r) => {
        const note = submissionNote(r, sendEnabled);
        return (
          <>
            <StatusBadge tone={VACCINATION_SUBMISSION_TONE[r.status]}>{VACCINATION_SUBMISSION_LABEL[r.status]}</StatusBadge>
            {note && <p className="mt-0.5 text-[13px] text-slate-600">{note}</p>}
          </>
        );
      },
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      nowrap: true,
      cell: (r) => (
        <span className="inline-flex items-center justify-end gap-1.5">
          {r.status === 'NEEDS_INFO' && actionButton('Bổ sung', NotePencil, () => supplement(r))}
          {(r.status === 'PENDING' || r.status === 'SENT' || r.status === 'AMENDED') && actionButton('Xem', Eye, () => setViewing(r))}
          {r.status === 'PENDING' && sendButton(r, 'Gửi ngay')}
          {r.status === 'FAILED' && actionButton('Xem lỗi', WarningCircle, () => setErrorRow(r))}
          {r.status === 'FAILED' && sendButton(r, 'Gửi lại')}
        </span>
      ),
    },
  ];

  const counts = data?.counts;
  return (
    <div className="flex h-full flex-col gap-2.5 p-3">
      <h1 className="sr-only">{TITLE}</h1>

      <div className="flex flex-shrink-0 flex-wrap gap-2.5" role="group" aria-label="Lọc theo trạng thái">
        {TILES.filter((t) => t.key !== 'AMENDED' || status === 'AMENDED' || (counts?.AMENDED ?? 0) > 0).map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={status === t.key}
            onClick={() => filter(() => setStatus(t.key))}
            className={`min-w-[140px] flex-1 rounded-lg border px-4 py-2.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${status === t.key ? 'border-blue-600 bg-blue-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
          >
            <span className="block text-sm font-semibold text-slate-800">{t.label}</span>
            <span className={`mt-0.5 block text-[22px] font-semibold tabular-nums leading-tight ${t.valueClass}`}>{counts ? counts[t.key] : '—'}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-shrink-0 flex-wrap items-center gap-2.5 px-1">
        <input
          type="search"
          aria-label="Tìm bệnh nhân"
          placeholder="Tìm tên, mã bệnh nhân"
          value={search}
          maxLength={100}
          onChange={(e) => filter(() => setSearch(e.target.value))}
          className="w-[280px] rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        />
        <div className="flex items-center gap-1.5">
          <DateInput id="vi-date-from" value={dateFrom} onChange={(v) => filter(() => setDateFrom(v))} dense />
          <span className="text-xs text-slate-500">đến</span>
          <DateInput id="vi-date-to" value={dateTo} onChange={(v) => filter(() => setDateTo(v))} dense />
        </div>
        {issue && <span className="text-[13px] font-semibold text-rose-700">{issue}</span>}
      </div>

      {data && !sendEnabled && (
        <p role="status" className="flex flex-shrink-0 items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          <WarningCircle size={16} weight="fill" className="mt-0.5 shrink-0" aria-hidden="true" />
          Chưa bật gửi lên hệ thống. Mũi tiêm ký xong nằm ở Chờ gửi, chưa mũi nào được gửi đi.
        </p>
      )}
      {notice && (
        <div role="status" className={`flex flex-shrink-0 items-start gap-2 rounded-lg border px-4 py-2.5 text-sm font-semibold ${NOTICE_CLASS[notice.tone]}`}>
          <span className="min-w-0 flex-1">{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} className="shrink-0 text-xs font-semibold underline">
            Đóng
          </button>
        </div>
      )}
      {listQuery.isError && !issue && <ErrorBanner error={listQuery.error} message="Không tải được danh sách mũi tiêm liên thông." onRetry={() => void listQuery.refetch()} />}
      {listQuery.isPending && !issue && (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}
      {data && items.length === 0 && <EmptyState icon={Syringe} title="Không có mũi tiêm nào" description="Mũi tiêm ký xong khi đang bật liên thông sẽ hiện ở đây." />}
      {data && items.length > 0 && (
        <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-slate-300 bg-white">
          <div className="scroll-hover h-full overflow-auto">
            <DataTable bare ariaLabel="Mũi tiêm liên thông" columns={columns} rows={items} getRowKey={(r) => r.id} minWidth={920} />
            <div className="flex items-center justify-center gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
              Đang xem {items.length} trên {data.total} mũi
              {data.total > items.length && (
                <Button type="button" variant="secondary" onClick={() => setLimit((v) => v + PAGE_SIZE)} loading={listQuery.isFetching}>
                  Xem thêm
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {viewing && (
        <DialogShell label="Mũi tiêm liên thông">
          <ModalHeader icon={UploadSimple} title="Mũi tiêm liên thông" subtitle={patientLine(viewing)} onClose={() => setViewing(null)} />
          <dl>
            <InfoRow label="Vắc-xin">{doseLine(viewing)}</InfoRow>
            <InfoRow label="Số lô">{viewing.batchNo ?? '—'}</InfoRow>
            <InfoRow label="Giờ tiêm">{formatDateTimeVn(viewing.administeredAt)}</InfoRow>
            <InfoRow label="Trạng thái">{VACCINATION_SUBMISSION_LABEL[viewing.status]}</InfoRow>
            {viewing.attempts > 0 && <InfoRow label="Lần thử cuối">{attemptLine(viewing)}</InfoRow>}
            {viewing.sentAt && <InfoRow label="Đã gửi lúc">{formatDateTimeVn(viewing.sentAt)}</InfoRow>}
          </dl>
          {viewing.status === 'AMENDED' && <p className="mt-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">Mũi tiêm được đính chính sau khi đã gửi. Phần mềm không tự gửi lại, cần sửa trên Hệ thống tiêm chủng quốc gia.</p>}
          {viewing.status === 'PENDING' && viewing.errors.length > 0 && <p className="mt-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">{viewing.errors.join(' ')}</p>}
          {viewing.missing.length > 0 && (
            <div className="mt-4">
              <p className="mb-1.5 text-sm font-semibold text-slate-800">Còn thiếu {viewing.missing.length} mục</p>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                {viewing.missing.map((m) => (
                  <li key={m.code}>{m.message}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-6 flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setViewing(null)}>
              Đóng
            </Button>
            {viewing.missing.length > 0 && canOpenCatalog && (
              <Button type="button" onClick={() => navigate('/admin/catalog-clinical', { state: { pillKey: 'vaccine' } })}>
                Mở danh mục Vắc-xin
              </Button>
            )}
          </div>
        </DialogShell>
      )}

      {errorRow && (
        <DialogShell label="Lỗi gửi mũi tiêm">
          <ModalHeader icon={WarningCircle} tone="danger" title="Lỗi gửi mũi tiêm" subtitle={patientLine(errorRow)} onClose={() => setErrorRow(null)} />
          <dl>
            <InfoRow label="Vắc-xin">{doseLine(errorRow)}</InfoRow>
            <InfoRow label="Giờ tiêm">{formatDateTimeVn(errorRow.administeredAt)}</InfoRow>
            <InfoRow label="Lần thử cuối">{attemptLine(errorRow)}</InfoRow>
          </dl>
          <p className="mb-1.5 mt-4 text-sm font-semibold text-slate-800">Hệ thống quốc gia trả về</p>
          <div className="space-y-1 break-words rounded-md border border-rose-300 bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
            {errorRow.errors.length === 0 ? <p>Không nêu nội dung lỗi.</p> : errorRow.errors.map((m, i) => <p key={i}>{m}</p>)}
          </div>
          <p className="mt-2 text-xs text-slate-500">Lỗi dữ liệu thì sửa hồ sơ rồi gửi lại. Lỗi mạng thì phần mềm tự gửi lại.</p>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setErrorRow(null)}>
              Đóng
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setProfileRow(errorRow);
                setErrorRow(null);
              }}
            >
              Mở thông tin tiêm chủng
            </Button>
            <Button type="button" onClick={() => send(errorRow)} loading={sendMutation.isPending} disabled={!sendEnabled}>
              Gửi lại
            </Button>
          </div>
        </DialogShell>
      )}

      {profileRow && <ImmunizationProfileDialog patientId={profileRow.patient.id} subtitle={patientLine(profileRow)} onClose={() => setProfileRow(null)} />}
    </div>
  );
}
