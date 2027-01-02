import { createPortal } from 'react-dom';
import { useMutation, type UseQueryResult } from '@tanstack/react-query';
import { ListBullets } from '@phosphor-icons/react';
import type { ObgynPregnancyRow, ObgynScreeningOverdueRow } from '@nexamed/shared';
import { Link } from 'react-router-dom';
import { ReportTablePrintView } from '../../../shared/print/ReportTablePrintView';
import type { ReportPrintSpec } from '../../../shared/print/report-print-spec';
import { usePrintJob } from '../../../shared/print/usePrintJob';
import { Button } from '../../../shared/ui/Button';
import { ErrorBanner } from '../../../shared/ui/ErrorBanner';
import { Skeleton } from '../../../shared/ui/Skeleton';
import { TwoLineCell } from '../../../shared/ui/TwoLineCell';
import { useHasPermission } from '../../auth/usePermission';
import { HighRiskBadge } from '../../care-episode/PregnancyTagLine';
import { formatDay } from '../../care-episode/pregnancy-view';
import { GynDialog } from '../../gyn-care/GynDialog';
import { SCREENING_METHOD_LABELS } from '../../gyn-care/screening-model';
import type { OperationsPeriodParams } from '../operations/operations.api';
import { scopeText } from '../operations/PeriodReportTab';
import { ReportGridTable } from '../ReportGridTable';
import { buildObgynListPrintSpec } from './obgyn-print-builders';
import { PREGNANCY_LIST_COLUMNS, listTitle, overdueListColumns, withBranchColumn, type PregnancyListTarget } from './obgyn-report-model';
import { exportObgynPregnancyList, exportObgynScreeningOverdue } from './obgyn-report.api';
import { useObgynPregnancyListQuery, useObgynScreeningOverdueQuery } from './obgyn-report.queries';

type Row = { patientId: string; patientName: string; patientCode: string; branchName: string };
type Columns<T> = readonly { header: string; text: (row: T) => string; right?: boolean }[];

export function PregnancyListDialog({ target, params, onClose }: { target: PregnancyListTarget; params: OperationsPeriodParams; onClose: () => void }) {
  const listParams = { ...params, ...target };
  return (
    <ListDialog<ObgynPregnancyRow>
      title={listTitle(target)}
      noun="thai phụ"
      params={params}
      query={useObgynPregnancyListQuery(listParams)}
      columns={PREGNANCY_LIST_COLUMNS}
      cell={(header, row) => (header === 'Nguy cơ' && row.highRisk ? <HighRiskBadge /> : undefined)}
      exportFile={() => exportObgynPregnancyList(listParams)}
      onClose={onClose}
    />
  );
}

const OVERDUE_COLUMNS = overdueListColumns(SCREENING_METHOD_LABELS);
export function ScreeningOverdueDialog({ params, onClose }: { params: OperationsPeriodParams; onClose: () => void }) {
  return <ListDialog<ObgynScreeningOverdueRow> title="Quá hạn tầm soát lại" noun="người" params={params} query={useObgynScreeningOverdueQuery(params)} columns={OVERDUE_COLUMNS} exportFile={() => exportObgynScreeningOverdue(params)} onClose={onClose} />;
}

/** Danh sách mở ra từ một con số; xuất Excel và in riêng được. */
function ListDialog<T extends Row>({ title, noun, params, query, columns, cell, exportFile, onClose }: { title: string; noun: string; params: OperationsPeriodParams; query: UseQueryResult<{ items: T[]; total: number; to: string; branchCount: number }>; columns: Columns<T>; /** Ô vẽ riêng; `undefined` = dùng chữ. */ cell?: (header: string, row: T) => React.ReactNode; exportFile: () => Promise<void>; onClose: () => void }) {
  const exporting = useMutation({ mutationFn: exportFile });
  const { job, print } = usePrintJob<ReportPrintSpec>();
  const canOpenPatient = useHasPermission('patient', 'read');
  const data = query.data;
  const cols = withBranchColumn(columns, data?.branchCount ?? 1);
  return (
    <GynDialog
      width="xl"
      icon={ListBullets}
      title={title}
      subtitle={data ? `${data.total.toLocaleString('vi-VN')} ${noun}, tính đến ${formatDay(data.to)}` : undefined}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="button" variant="secondary" disabled={!data} onClick={() => data && print(buildObgynListPrintSpec(title, data, cols, scopeText(params, data.branchCount)))}>
            In
          </Button>
          <Button type="button" variant="secondary" disabled={!data} loading={exporting.isPending} onClick={() => exporting.mutate()}>
            Xuất Excel
          </Button>
        </>
      }
    >
      {query.isPending && <Skeleton className="h-64 w-full" />}
      {query.isError && !data && <ErrorBanner error={query.error} message="Không tải được danh sách." onRetry={() => void query.refetch()} />}
      {data && (
        <div className="rounded-lg border border-slate-200">
          <ReportGridTable
            ariaLabel={title}
            minWidth={820}
            columns={cols.map((c, i) => ({ header: c.header, align: c.right ? ('right' as const) : undefined, width: i === 0 ? 'minmax(170px, 1.6fr)' : 'minmax(90px, 1fr)' }))}
            rows={data.items.map((row) =>
              cols.map((c, i) =>
                i === 0 ? (
                  <TwoLineCell
                    main={
                      canOpenPatient ? (
                        <Link to={`/patients/${row.patientId}`} className="hover:text-blue-700 hover:underline">
                          {row.patientName}
                        </Link>
                      ) : (
                        row.patientName
                      )
                    }
                    sub={row.patientCode}
                  />
                ) : (
                  (cell?.(c.header, row) ?? c.text(row))
                ),
              ),
            )}
            emptyText="Không có ai."
          />
        </div>
      )}
      {data && data.items.length < data.total && <p className="text-[13px] text-slate-600">Đang hiện {data.items.length} người đầu. Xuất Excel để xem đủ.</p>}
      {job && createPortal(<ReportTablePrintView key={job.key} spec={job.data} />, document.body)}
    </GynDialog>
  );
}
