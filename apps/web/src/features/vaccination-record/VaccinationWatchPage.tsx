import { useEffect, useState } from 'react';
import { Timer } from '@phosphor-icons/react';
import type { VaccinationConfirmation, VaccinationWatchRow } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { formatClockTime } from '../../shared/format/time';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TABLE_BODY_ROW_CLASS, TABLE_CELL_PADDING_CLASS, TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS } from '../../shared/ui/table-style';
import { ModulePackGate } from '../module-pack/ModulePackGate';
import { VaccinationKindBadge } from '../vaccination-order/VaccinationKindBadge';
import { useProductNameLookup } from '../vaccine/useProductNameLookup';
import { productLabel } from '../vaccine/vaccine-pack-form';
import { CompleteObservationDialog } from './CompleteObservationDialog';
import { VaccinationConfirmPrintView } from './VaccinationConfirmPrintView';
import { useVaccinationWatchQuery } from './vaccination-record.queries';
import { remainingMinutes } from './vaccination-record-format';

const TH = `${TABLE_CELL_PADDING_CLASS} whitespace-nowrap text-center`;
const TD = `${TABLE_CELL_PADDING_CLASS} text-center align-middle`;
const SELECT =
  'rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

/**
 * "Theo dõi sau tiêm" (docs/DECISIONS.md #341 lát 4c, mockup D). THEO CHI NHÁNH: mũi tiêm hôm nay chưa hoàn thành theo dõi, mặc định phòng đang trực (chưa trực thì tất cả).
 * "Còn lại" đếm theo giờ máy chủ. Đủ giờ → "Gọi & hoàn thành"; chưa đủ → "Về trước giờ" (bắt buộc lý do, chủ dự án chốt 18/12/2026).
 */
export function VaccinationWatchPage() {
  return (
    <ModulePackGate packId="vaccination">
      <WatchScreen />
    </ModulePackGate>
  );
}

function WatchScreen() {
  useBreadcrumb([{ label: 'Tiêm chủng' }, { label: 'Theo dõi sau tiêm' }]);
  const [roomId, setRoomId] = useState<string | undefined>(undefined);
  const query = useVaccinationWatchQuery(roomId);
  const productNames = useProductNameLookup();
  const data = query.data;
  const [offsetMs, setOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [dialogRow, setDialogRow] = useState<VaccinationWatchRow | null>(null);
  const { job, print } = usePrintJob<VaccinationConfirmation>();

  // Giờ máy trạm có thể lệch máy chủ — đếm "Còn lại" theo giờ máy chủ của lần tải gần nhất.
  useEffect(() => {
    if (data) setOffsetMs(new Date(data.serverNow).getTime() - Date.now());
  }, [data]);
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  const serverNow = nowMs + offsetMs;

  const roomValue = roomId ?? (data ? (data.roomId ?? 'ALL') : '');
  const roomName = data?.roomId ? (data.rooms.find((r) => r.id === data.roomId)?.name ?? '') : 'Tất cả phòng tiêm';

  function done(confirmation: VaccinationConfirmation, withPrint: boolean) {
    setDialogRow(null);
    if (withPrint) print(confirmation);
  }

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-xl font-semibold text-slate-900">Theo dõi sau tiêm{data ? ` (${data.observationMinutes} phút)` : ''}</h1>
        {data && (
          <div className="ml-auto flex items-center gap-2 text-sm text-slate-600">
            <label htmlFor="vx-watch-room" className="sr-only">
              Phòng tiêm
            </label>
            <select id="vx-watch-room" className={SELECT} value={roomValue} onChange={(e) => setRoomId(e.target.value)}>
              <option value="ALL">Tất cả phòng tiêm</option>
              {data.rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <span className="tabular-nums">· giờ hiện tại {formatClockTime(new Date(serverNow).toISOString())}</span>
          </div>
        )}
      </div>

      {query.isPending && <Skeleton className="h-64 w-full" />}
      {query.isError && <ErrorBanner message={query.error instanceof ApiError ? query.error.message : 'Không tải được danh sách theo dõi sau tiêm.'} onRetry={() => void query.refetch()} />}
      {data && (
        <BoxedSection badge={`Đang theo dõi (${data.rows.length})`} className="bg-white">
          {data.rows.length === 0 ? (
            <EmptyState icon={Timer} title={`${roomName}: không có mũi nào đang theo dõi.`} description="Danh sách tự cập nhật mỗi 15 giây." />
          ) : (
            <div className={`${TABLE_FRAME_CLASS} overflow-x-auto`}>
              <table className="w-full min-w-[900px] table-fixed border-collapse text-sm">
                <thead>
                  <tr className={TABLE_HEAD_ROW_CLASS}>
                    <th className={`${TH} w-[20%]`}>Bệnh nhân</th>
                    <th className={TH}>Vắc-xin vừa tiêm</th>
                    <th className={`${TH} w-24`}>Tiêm lúc</th>
                    <th className={`${TH} w-28`}>Còn lại</th>
                    <th className={`${TH} w-36`}>Trạng thái</th>
                    <th className={`${TH} w-48`}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => {
                    const left = remainingMinutes(row.administeredAt, row.observationMinutes, serverNow);
                    const product = productLabel(row.product, productNames);
                    return (
                      <tr key={row.recordId} className={TABLE_BODY_ROW_CLASS}>
                        <td className={TD}>
                          <div className="font-semibold text-slate-900">{row.patient.fullName}</div>
                          <div className="text-[13px] text-slate-500">{row.patient.patientCode}</div>
                        </td>
                        <td className={TD}>
                          <div>
                            {row.vaccineName} ({row.doseNo}/{row.doseCount})
                          </div>
                          <div className="truncate text-[12.5px] text-slate-500" title={product}>
                            {product}
                          </div>
                          <div className="mt-0.5">
                            <VaccinationKindBadge kind={row.kind} />
                          </div>
                        </td>
                        <td className={`${TD} tabular-nums`}>{formatClockTime(row.administeredAt)}</td>
                        <td className={`${TD} tabular-nums`}>{left} phút</td>
                        <td className={TD}>{left === 0 ? <StatusBadge tone="success">{`Đủ ${row.observationMinutes} phút`}</StatusBadge> : <StatusBadge tone="warning">Đang theo dõi</StatusBadge>}</td>
                        <td className={TD}>
                          {left === 0 ? (
                            <Button type="button" onClick={() => setDialogRow(row)}>
                              Gọi &amp; hoàn thành
                            </Button>
                          ) : (
                            <Button type="button" variant="secondary" onClick={() => setDialogRow(row)}>
                              Về trước giờ
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="mt-2 text-[13px] text-slate-500">Chưa bấm "Hoàn thành tiêm" thì sổ tiêm ghi mũi này là "Đang theo dõi"; về trước giờ phải ghi lý do.</p>
        </BoxedSection>
      )}

      {dialogRow && <CompleteObservationDialog row={dialogRow} nowMs={serverNow} roomId={roomId} onClose={() => setDialogRow(null)} onDone={done} />}
      {job && <VaccinationConfirmPrintView key={job.key} data={job.data} productNames={productNames} printedAt={job.at} />}
    </div>
  );
}
