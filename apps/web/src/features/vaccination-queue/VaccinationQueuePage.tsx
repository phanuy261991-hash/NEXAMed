import { useEffect, useState } from 'react';
import { Syringe } from '@phosphor-icons/react';
import type { VaccinationQueueDose, VaccinationQueueRow } from '@nexamed/shared';
import { VACCINATION_NOT_GIVEN_REASON_LABELS } from './vaccination-labels';
import { ApiError } from '../../shared/api/client';
import { describeSaveError } from '../../shared/api/save-error';
import { formatAgeLabel } from '../../shared/format/age';
import { formatClockTime } from '../../shared/format/time';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TabBar } from '../../shared/ui/TabBar';
import { TABLE_BODY_ROW_CLASS, TABLE_CELL_PADDING_CLASS, TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS } from '../../shared/ui/table-style';
import { ModulePackGate } from '../module-pack/ModulePackGate';
import { VaccinationKindBadge } from '../vaccination-order/VaccinationKindBadge';
import { useProductNameLookup, type ProductNameLookup } from '../vaccine/useProductNameLookup';
import { productLabel } from '../vaccine/vaccine-pack-form';
import { AdministerDialog } from './AdministerDialog';
import { StationPickerDialog } from './StationPickerDialog';
import { useClaimVaccinationMutation, useReleaseVaccinationMutation, useVaccinationQueueQuery, useVaccinationStationsQuery } from './vaccination-queue.queries';

type QueueTab = 'waiting' | 'inProgress' | 'done';

const TH = `${TABLE_CELL_PADDING_CLASS} whitespace-nowrap text-center`;
const TD = `${TABLE_CELL_PADDING_CLASS} text-center align-middle`;

/** Tuổi gọn cho cột bảng: "8 tháng" (bỏ phần ngày). */
const shortAge = (dob: string | null) => (dob ? formatAgeLabel(dob).replace(/ \d+ ngày$/, '') : '—');

/**
 * "Hàng đợi tiêm" (docs/DECISIONS.md #341 lát 4b, mockup C). Hàng đợi THEO CHI NHÁNH, chỉ mũi đã ký + đã thu. Chưa chọn bàn trực hôm nay thì hiện hộp chọn phòng (mockup B);
 * "Để sau" chỉ xem. "Gọi vào" nhận ca về bàn mình, "Tiêm" nhận ca rồi mở hộp Ghi mũi tiêm.
 */
export function VaccinationQueuePage() {
  return (
    <ModulePackGate packId="vaccination">
      <QueueScreen />
    </ModulePackGate>
  );
}

function QueueScreen() {
  useBreadcrumb([{ label: 'Tiêm chủng' }, { label: 'Hàng đợi tiêm' }]);
  const stations = useVaccinationStationsQuery();
  const queue = useVaccinationQueueQuery();
  const claim = useClaimVaccinationMutation();
  const release = useReleaseVaccinationMutation();
  const productNames = useProductNameLookup();
  const [tab, setTab] = useState<QueueTab>('waiting');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerShown, setPickerShown] = useState(false);
  const [administerItemId, setAdministerItemId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyEncounter, setBusyEncounter] = useState<string | null>(null);

  const session = stations.data?.session ?? null;
  // Vào màn lần đầu trong ngày (chưa có bàn trực) → mở hộp chọn phòng một lần.
  useEffect(() => {
    if (stations.data && !stations.data.session && !pickerShown) {
      setPickerOpen(true);
      setPickerShown(true);
    }
  }, [stations.data, pickerShown]);

  async function act(encounterId: string, action: () => Promise<unknown>): Promise<boolean> {
    setActionError(null);
    setBusyEncounter(encounterId);
    try {
      await action();
      return true;
    } catch (err) {
      setActionError(describeSaveError(err));
      void queue.refetch();
      return false;
    } finally {
      setBusyEncounter(null);
    }
  }

  const callIn = (row: VaccinationQueueRow) => void act(row.encounterId, () => claim.mutateAsync(row.encounterId));
  const inject = async (row: VaccinationQueueRow) => {
    const next = row.doses.find((d) => d.status === 'READY');
    if (!next) return;
    if (!row.claim?.mine && !(await act(row.encounterId, () => claim.mutateAsync(row.encounterId)))) return;
    setAdministerItemId(next.itemId);
  };
  const giveBack = (row: VaccinationQueueRow) => void act(row.encounterId, () => release.mutateAsync(row.encounterId));

  const data = queue.data;
  const tabs = [
    { id: 'waiting' as const, label: `Chờ tiêm (${data?.waiting.length ?? 0})` },
    { id: 'inProgress' as const, label: `Đang tiêm (${data?.inProgress.length ?? 0})` },
    { id: 'done' as const, label: `Hoàn thành hôm nay (${data?.done.length ?? 0})` },
  ];
  const tableProps = { productNames, hasSession: session !== null, busyEncounter, onCallIn: callIn, onInject: (r: VaccinationQueueRow) => void inject(r), onGiveBack: giveBack };

  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4 p-6">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-xl font-semibold text-slate-900">Hàng đợi tiêm</h1>
        <div className="ml-auto flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm">
          {stations.isPending ? (
            <Skeleton className="h-5 w-56" />
          ) : session ? (
            <>
              <span className="text-slate-600">Đang trực:</span>
              <span className="font-semibold text-slate-900">{`${session.roomName} · ${session.stationName}`}</span>
              <span className="text-slate-600">· {session.userName}</span>
            </>
          ) : (
            <span className="text-amber-700">Chưa chọn bàn tiêm hôm nay — chỉ xem được hàng đợi.</span>
          )}
          {stations.data && (
            <button type="button" onClick={() => setPickerOpen(true)} className="ml-2 font-semibold text-blue-700 hover:underline">
              {session ? 'Đổi phòng' : 'Chọn phòng'}
            </button>
          )}
        </div>
      </div>

      {stations.isError && <ErrorBanner message={stations.error instanceof ApiError ? stations.error.message : 'Không tải được danh sách phòng tiêm.'} onRetry={() => void stations.refetch()} />}
      {actionError && <ErrorBanner message={actionError} />}

      <TabBar tabs={tabs} active={tab} onChange={setTab} variant="underline" />

      {queue.isPending && <Skeleton className="h-64 w-full" />}
      {queue.isError && <ErrorBanner message={queue.error instanceof ApiError ? queue.error.message : 'Không tải được hàng đợi tiêm.'} onRetry={() => void queue.refetch()} />}
      {data && tab === 'waiting' && (
        <>
          <BoxedSection badge="Chờ tiêm · chỉ người đã thanh toán" className="bg-white">
            <QueueTable rows={data.waiting} mode="waiting" emptyText="Chưa có bệnh nhân chờ tiêm." {...tableProps} />
            {data.pendingPaymentCount > 0 && (
              <p className="mt-2 text-[13px] text-slate-500">
                Còn {data.pendingPaymentCount} bệnh nhân đã có chỉ định nhưng chưa thanh toán: chưa hiện ở đây, thu ngân thu xong sẽ tự vào hàng đợi.
              </p>
            )}
          </BoxedSection>
          {data.inProgress.length > 0 && (
            <BoxedSection badge="Đang tiêm tại phòng" className="bg-white">
              <QueueTable rows={data.inProgress} mode="inProgress" emptyText="" {...tableProps} />
            </BoxedSection>
          )}
        </>
      )}
      {data && tab === 'inProgress' && (
        <BoxedSection badge="Đang tiêm tại phòng" className="bg-white">
          <QueueTable rows={data.inProgress} mode="inProgress" emptyText="Chưa có bệnh nhân nào đang tiêm." {...tableProps} />
        </BoxedSection>
      )}
      {data && tab === 'done' && (
        <BoxedSection badge="Hoàn thành hôm nay" className="bg-white">
          <QueueTable rows={data.done} mode="done" emptyText="Hôm nay chưa có mũi tiêm nào hoàn thành." {...tableProps} />
        </BoxedSection>
      )}

      {pickerOpen && stations.data && <StationPickerDialog data={stations.data} onClose={() => setPickerOpen(false)} onDone={() => setPickerOpen(false)} />}
      {administerItemId && <AdministerDialog itemId={administerItemId} onClose={() => setAdministerItemId(null)} onDone={() => setAdministerItemId(null)} />}
    </div>
  );
}

function DoseLine({ dose, productNames }: { dose: VaccinationQueueDose; productNames: ProductNameLookup }) {
  return (
    <div className="grid grid-cols-[76px_1fr] items-start text-left">
      <div className="pt-px">
        <VaccinationKindBadge kind={dose.kind} />
      </div>
      <div className="min-w-0 leading-snug">
        <span className="font-semibold text-slate-900">{dose.vaccineName}</span> <span className="text-slate-600">· mũi {dose.doseNo}/{dose.doseCount}</span>
        {dose.status === 'WAITING_PAYMENT' && (
          <span className="ml-2">
            <StatusBadge tone="warning">Chờ thu</StatusBadge>
          </span>
        )}
        {dose.status === 'ADMINISTERED' && (
          <span className="ml-2">
            <StatusBadge tone="success">{dose.administeredAt ? `Đã tiêm ${formatClockTime(dose.administeredAt)}` : 'Đã tiêm'}</StatusBadge>
          </span>
        )}
        {dose.status === 'NOT_GIVEN' && (
          <span className="ml-2">
            <StatusBadge tone="neutral">{dose.notGivenReason ? `Không tiêm · ${VACCINATION_NOT_GIVEN_REASON_LABELS[dose.notGivenReason]}` : 'Không tiêm'}</StatusBadge>
          </span>
        )}
        <div className="truncate text-[13px] text-slate-500" title={productLabel(dose.product, productNames)}>
          {productLabel(dose.product, productNames)}
        </div>
      </div>
    </div>
  );
}

function QueueTable({
  rows,
  mode,
  emptyText,
  productNames,
  hasSession,
  busyEncounter,
  onCallIn,
  onInject,
  onGiveBack,
}: {
  rows: VaccinationQueueRow[];
  mode: QueueTab;
  emptyText: string;
  productNames: ProductNameLookup;
  hasSession: boolean;
  busyEncounter: string | null;
  onCallIn: (row: VaccinationQueueRow) => void;
  onInject: (row: VaccinationQueueRow) => void;
  onGiveBack: (row: VaccinationQueueRow) => void;
}) {
  if (rows.length === 0) return <EmptyState icon={Syringe} title={emptyText} description="Danh sách tự cập nhật mỗi 15 giây." />
  const noSessionHint = hasSession ? undefined : 'Chọn phòng và bàn tiêm trước';
  return (
    <div className={`${TABLE_FRAME_CLASS} overflow-x-auto`}>
      <table className="w-full min-w-[880px] table-fixed border-collapse text-sm">
        <thead>
          <tr className={TABLE_HEAD_ROW_CLASS}>
            <th className={`${TH} w-14`}>STT</th>
            <th className={`${TH} w-[13%]`}>Bệnh nhân</th>
            <th className={`${TH} w-24`}>Tuổi</th>
            <th className={`${TABLE_CELL_PADDING_CLASS} text-left`}>Vắc-xin chỉ định</th>
            <th className={`${TH} w-40`}>{mode === 'waiting' ? 'Thanh toán' : 'Bàn tiêm'}</th>
            <th className={`${TH} w-20`}>Chờ từ</th>
            <th className={`${TH} w-48`}>Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const busy = busyEncounter === row.encounterId;
            const hasReady = row.doses.some((d) => d.status === 'READY');
            const unpaid = row.doses.some((d) => d.status === 'WAITING_PAYMENT');
            return (
              <tr key={row.encounterId} className={TABLE_BODY_ROW_CLASS}>
                <td className={`${TD} tabular-nums`}>{row.ticketNo}</td>
                <td className={TD}>
                  <div className="font-semibold text-slate-900">{row.patient.fullName}</div>
                  <div className="text-[13px] text-slate-500">{row.patient.patientCode}</div>
                </td>
                <td className={`${TD} whitespace-nowrap`}>{shortAge(row.patient.dob)}</td>
                <td className={`${TABLE_CELL_PADDING_CLASS} align-middle`}>
                  <div className="flex flex-col gap-2">
                    {row.doses.map((d) => (
                      <DoseLine key={d.itemId} dose={d} productNames={productNames} />
                    ))}
                  </div>
                </td>
                <td className={TD}>
                  {mode === 'waiting' ? (
                    <StatusBadge tone={unpaid ? 'warning' : 'success'}>{unpaid ? 'Còn mũi chờ thu' : 'Đã thanh toán'}</StatusBadge>
                  ) : row.claim ? (
                    <StatusBadge tone="info">{`${row.claim.stationName} · ${row.claim.nurseName}`}</StatusBadge>
                  ) : (
                    '—'
                  )}
                </td>
                <td className={`${TD} tabular-nums`}>{formatClockTime(row.waitingSince)}</td>
                <td className={TD}>
                  {mode === 'waiting' && (
                    <div className="flex justify-center gap-2 whitespace-nowrap">
                      <Button type="button" disabled={!hasSession || busy} title={noSessionHint} onClick={() => onCallIn(row)}>
                        Gọi vào
                      </Button>
                      <Button type="button" variant="secondary" disabled={!hasSession || busy} title={noSessionHint} onClick={() => onInject(row)}>
                        Tiêm
                      </Button>
                    </div>
                  )}
                  {mode === 'inProgress' &&
                    (row.claim?.mine ? (
                      <div className="flex justify-center gap-2 whitespace-nowrap">
                        <Button type="button" disabled={!hasReady || busy} onClick={() => onInject(row)}>
                          Tiêm
                        </Button>
                        <Button type="button" variant="secondary" loading={busy} onClick={() => onGiveBack(row)}>
                          Trả lại hàng đợi
                        </Button>
                      </div>
                    ) : (
                      <span className="text-[13px] text-slate-500">Điều dưỡng khác đang tiêm</span>
                    ))}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
