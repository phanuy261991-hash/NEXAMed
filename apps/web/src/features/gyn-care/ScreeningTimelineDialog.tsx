import { useState } from 'react';
import { ClockCounterClockwise } from '@phosphor-icons/react';
import type { GynCareResponse, ScreeningEntry } from '@nexamed/shared';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { PrintButton } from '../../shared/print/PrintButton';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useHasPermission } from '../auth/usePermission';
import { formatDay } from '../care-episode/pregnancy-view';
import { ParaclinicalResultViewDialog } from '../paraclinical-result/ParaclinicalResultViewDialog';
import { ExternalScreeningDialog } from './ExternalScreeningDialog';
import { GynDialog, patientLine, type GynPatient } from './GynDialog';
import { ListPrintView } from './ListPrintView';
import { NextStepDialog } from './NextStepDialog';
import { ProcedureDialog } from './ProcedureDialog';
import { isAbnormalEntry, lowerFirst, needsConfirmation, nextStepText, screeningName, screeningSubLine, upperFirst } from './gyn-care-view';
import { SCREENING_METHOD_LABELS, screeningResultText } from './screening-model';

type Open = { type: 'external'; entry: ScreeningEntry | null } | { type: 'next'; entry: ScreeningEntry } | { type: 'result' | 'procedure'; itemId: string };
const HEAD = ['Ngày', 'Phương pháp', 'Kết quả', 'Việc tiếp theo', 'Nguồn'];
const stepCell = (e: ScreeningEntry): string => nextStepText(e) || (e.awaitingHistology || e.suggestion ? upperFirst(screeningSubLine(e).replace('Việc tiếp theo: ', '')) : '');

/** Hộp chi tiết của một lần; `null` = không có gì xem hoặc không có quyền. */
function detailOf(e: ScreeningEntry, canViewResult: boolean): Open | null {
  if (e.source === 'EXTERNAL') return { type: 'external', entry: e };
  if (e.orderItemId === null) return null;
  if (e.source === 'PROCEDURE') return { type: 'procedure', itemId: e.orderItemId };
  return canViewResult ? { type: 'result', itemId: e.orderItemId } : null;
}

/** Hộp dòng thời gian tầm soát cổ tử cung: mọi lần của người bệnh ở phòng khám và nơi khác, mới nhất ở trên. */
export function ScreeningTimelineDialog({ patient, care, encounterId, initialEntry = null, onReload, onClose }: { patient: GynPatient; care: GynCareResponse; /** Có khi lượt khám còn chỉ định được. */ encounterId: string | null; /** Mở luôn chi tiết của lần này. */ initialEntry?: ScreeningEntry | null; onReload: () => Promise<GynCareResponse | undefined>; onClose: () => void }) {
  const canViewResult = useHasPermission('lab_result', 'read');
  const [open, setOpen] = useState<Open | null>(() => (initialEntry ? detailOf(initialEntry, canViewResult) : null));
  const { job, print } = usePrintJob<GynCareResponse>();
  const { screenings } = care;
  const latest = screenings[0];
  const close = () => setOpen(null);

  const columns: DataTableColumn<ScreeningEntry>[] = [
    { key: 'on', header: 'Ngày', nowrap: true, cell: (e) => <span className="tabular-nums">{formatDay(e.performedOn)}</span> },
    { key: 'method', header: 'Phương pháp', cell: (e) => <span className="font-semibold">{screeningName(e)}</span> },
    { key: 'result', header: 'Kết quả', cell: (e) => <span className={isAbnormalEntry(e) ? 'font-semibold text-rose-700' : ''}>{screeningResultText(e)}</span> },
    { key: 'next', header: 'Việc tiếp theo', cell: stepCell },
    { key: 'source', header: 'Nguồn', cell: (e) => e.sourceText },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      nowrap: true,
      cell: (e) => {
        const detail = detailOf(e, canViewResult);
        return (
          <div className="flex justify-end gap-2">
            {care.canUpdate && e === latest && e.next && (
              <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => setOpen({ type: 'next', entry: e })}>
                Sửa việc tiếp theo
              </Button>
            )}
            {detail && (
              <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => setOpen(detail)}>
                Xem
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <>
      <GynDialog
        icon={ClockCounterClockwise}
        title="Tầm soát cổ tử cung"
        subtitle={patientLine(patient)}
        width="xl"
        onClose={onClose}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Đóng
            </Button>
            <PrintButton documentType="REPORT" onPrint={() => print(care)} disabled={screenings.length === 0}>
              In
            </PrintButton>
            {care.canUpdate && (
              <Button type="button" onClick={() => setOpen({ type: 'external', entry: null })}>
                Ghi kết quả nơi khác
              </Button>
            )}
          </>
        }
      >
        {needsConfirmation(latest) && (
          <div role="alert" className={`flex flex-wrap items-center gap-3 rounded-md border px-3 py-2 text-sm font-semibold ${isAbnormalEntry(latest) ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
            <span className="min-w-0 flex-1">
              {SCREENING_METHOD_LABELS[latest.method]} {lowerFirst(screeningResultText(latest))}, chưa xác nhận việc tiếp theo.
            </span>
            {care.canUpdate && (
              <Button type="button" variant="info" className="px-3 py-1 text-[13px]" onClick={() => setOpen({ type: 'next', entry: latest })}>
                Xác nhận
              </Button>
            )}
          </div>
        )}
        {screenings.length > 0 ? <DataTable ariaLabel="Các lần tầm soát" columns={columns} rows={screenings} getRowKey={(e) => e.id} minWidth={820} /> : <p className="text-sm text-slate-600">Chưa có lần tầm soát nào.</p>}
      </GynDialog>
      {open?.type === 'external' && (
        <ExternalScreeningDialog patient={patient} entry={open.entry} canUpdate={care.canUpdate} refetchEntry={async () => (await onReload())?.screenings.find((e) => e.id === open.entry?.id)} onClose={close} />
      )}
      {open?.type === 'next' && <NextStepDialog patient={patient} entry={open.entry} encounterId={encounterId} onReload={onReload} onClose={close} />}
      {open?.type === 'result' && <ParaclinicalResultViewDialog group="lab" itemId={open.itemId} patientId={patient.id} onClose={close} />}
      {open?.type === 'procedure' && <ProcedureDialog itemId={open.itemId} nested onClose={close} />}
      {job && (
        <ListPrintView key={job.key} title="Tầm soát cổ tử cung" subtitle={`${patientLine(patient)} · In ngày ${formatDay(getVietnamTodayDateString())}`} head={HEAD} rows={job.data.screenings.map((e) => [formatDay(e.performedOn), screeningName(e), screeningResultText(e), stepCell(e), e.sourceText])} />
      )}
    </>
  );
}
