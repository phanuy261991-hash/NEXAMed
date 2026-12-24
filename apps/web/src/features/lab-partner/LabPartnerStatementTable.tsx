import type { LabPartnerStatementRow, LabPartnerStatementSummary } from '@nexamed/shared';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { formatVnd } from '../../shared/format/currency';
import { formatDateTimeVn } from '../../shared/format/time';
import { formatTurnaround, statementStateView } from './lab-partner-statement-model';

/**
 * Bảng kê mẫu gửi đối tác (docs/DECISIONS.md #291 GĐ4): mỗi dòng một dịch vụ, dòng Cộng chỉ gồm mẫu đã có kết quả. Chỉ vẽ bảng — nhận dòng + tổng qua props nên dùng lại được ở tab "Mẫu đã gửi"
 * và phụ lục của biên bản đối chiếu. `showBranch` do nơi gọi quyết định (chỉ khi công ty có từ 2 chi nhánh).
 */
export function LabPartnerStatementTable({
  items,
  summary,
  showBranch,
}: {
  items: readonly LabPartnerStatementRow[];
  summary: Pick<LabPartnerStatementSummary, 'doneCount' | 'doneAmount' | 'waitingCount' | 'rejectedCount'>;
  showBranch: boolean;
}) {
  const columns: DataTableColumn<(typeof items)[number]>[] = [
    { key: 'tube', header: 'Mã ống', align: 'center', nowrap: true, cell: (r) => <span className="font-semibold">{r.tubeSid ?? '—'}</span> },
    { key: 'patient', header: 'Bệnh nhân', cell: (r) => <TwoLineCell truncate={false} main={r.patientName} sub={r.patientCode} /> },
    { key: 'service', header: showBranch ? 'Dịch vụ · Chi nhánh' : 'Dịch vụ', cell: (r) => <TwoLineCell truncate={false} strong={false} main={r.serviceName} sub={showBranch ? (r.branchName ?? '—') : undefined} /> },
    { key: 'sentAt', header: 'Gửi lúc', align: 'center', nowrap: true, cell: (r) => formatDateTimeVn(r.sentAt) },
    {
      key: 'receivedAt',
      header: 'Nhận kết quả',
      align: 'center',
      nowrap: true,
      cell: (r) => {
        const late = r.late && r.state === 'DONE';
        return (
          <>
            {r.receivedAt ? formatDateTimeVn(r.receivedAt) : '—'}
            {r.receivedAt && <div className={`text-[13px] ${late ? 'font-semibold text-rose-700' : 'text-slate-600'}`}>{`Sau ${formatTurnaround(r.turnaroundMinutes)}${late ? ' · Quá hạn' : ''}`}</div>}
          </>
        );
      },
    },
    {
      key: 'amount',
      header: 'Giá trả (đ)',
      align: 'right',
      nowrap: true,
      cell: (r) => (
        <>
          <span className={`font-semibold ${r.state === 'DONE' ? '' : 'text-slate-500'}`}>{formatVnd(r.amount)}</span>
          {r.state === 'WAITING' && <div className="text-[13px] text-slate-600">dự kiến</div>}
        </>
      ),
    },
    {
      key: 'state',
      header: 'Trạng thái',
      align: 'center',
      nowrap: true,
      cell: (r) => {
        const view = statementStateView(r);
        return (
          <span title={r.rejectReason ?? undefined}>
            <StatusBadge tone={view.tone}>{view.label}</StatusBadge>
          </span>
        );
      },
    },
  ];

  return (
    <DataTable
      ariaLabel="Bảng đối chiếu mẫu gửi đối tác"
      columns={columns}
      rows={items}
      getRowKey={(r) => r.itemId}
      rowClassName={(r) => (r.state === 'REJECTED' ? 'bg-slate-50 opacity-70' : undefined)}
      footer={{
        tube: 'Cộng',
        patient: `Đã có kết quả: ${summary.doneCount} mẫu`,
        service: `Chờ kết quả: ${summary.waitingCount} mẫu · không nhận: ${summary.rejectedCount} mẫu`,
        amount: formatVnd(summary.doneAmount),
      }}
    />
  );
}
