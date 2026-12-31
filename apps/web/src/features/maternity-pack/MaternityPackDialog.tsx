import { useState } from 'react';
import { Package, Printer } from '@phosphor-icons/react';
import type { MaternityPackDetail } from '@nexamed/shared';
import { ageInYears } from '../../shared/format/age';
import { formatVnd } from '../../shared/format/currency';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { InfoStrip } from '../../shared/ui/InfoStrip';
import { InfoRow } from '../../shared/ui/InfoDialog';
import { ReasonConfirmDialog } from '../../shared/ui/ReasonConfirmDialog';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import { formatDay } from '../care-episode/pregnancy-view';
import { GynDialog } from '../gyn-care/GynDialog';
import { usePatientAddressLine } from '../patient/usePatientAddressLine';
import { cancelMaternityPackChange } from './maternity-pack.api';
import { useMaternityPackAction, useMaternityPackQuery } from './maternity-pack.queries';
import { STAGE_VIEW, episodeSuffix, mergeServiceRows, moneyText, remainingOf, usableUntilText, type ServiceRow } from './maternity-pack-view';
import { ChangeServiceDialog, SwitchPackDialog } from './PackChangeDialogs';
import { PackFollowPrintView, type FollowSheet } from './PackPrintViews';
import { PackRefundDialog } from './PackRefundDialog';

export type PackDialogStart = 'view' | 'switch' | 'refund';
type Step = { type: PackDialogStart } | { type: 'change'; itemIds: string[] } | { type: 'cancel-change' };

/** Một gói đã thu: đã dùng, còn lại; đổi, hoàn ở chi nhánh bán. Chi nhánh khác xem được lượt, không thấy tiền. */
export function MaternityPackDialog({ packId, start = 'view', onClose }: { packId: string; start?: PackDialogStart; onClose: () => void }) {
  const query = useMaternityPackQuery(packId);
  const [step, setStep] = useState<Step>({ type: start });
  const pack = query.data;
  const back = () => setStep({ type: 'view' });

  if (!pack) {
    return (
      <GynDialog icon={Package} title="Gói thai sản" width="lg" onClose={onClose} footer={<CloseButton onClose={onClose} />}>
        {query.isError ? <RecordLoadError error={query.error} fallbackMessage="Không tải được gói thai sản." onRetry={() => void query.refetch()} fallbackTo="/maternity-packs?tab=ACTIVE" fallbackLabel="Về Gói thai sản" /> : <Skeleton className="h-64 w-full" />}
      </GynDialog>
    );
  }
  const subtitle = [pack.buyer.fullName, pack.buyer.patientCode, `${ageInYears(pack.buyer.dob) ?? 0} tuổi`, episodeSuffix(pack.episode)].join(' · ');
  const shared = { pack, subtitle, onDone: back, onClose: back };
  if (step.type === 'refund') return <PackRefundDialog {...shared} />;
  if (step.type === 'switch') return <SwitchPackDialog {...shared} />;
  if (step.type === 'change') return <ChangeServiceDialog {...shared} itemIds={step.itemIds} />;
  return (
    <>
      <PackView pack={pack} subtitle={subtitle} onStep={setStep} onClose={onClose} />
      {step.type === 'cancel-change' && pack.pendingChange && <CancelChangeDialog pack={pack} onClose={back} />}
    </>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <Button type="button" variant="secondary" onClick={onClose}>
      Đóng
    </Button>
  );
}

function PackView({ pack, subtitle, onStep, onClose }: { pack: MaternityPackDetail; subtitle: string; onStep: (step: Step) => void; onClose: () => void }) {
  const canSell = useHasPermission('maternity_pack', 'sell');
  const canRefund = useHasPermission('invoice', 'refund');
  const staffName = useAuthStore((s) => s.user?.displayName ?? s.user?.fullName ?? '');
  const { line: address } = usePatientAddressLine(pack.buyer);
  const { job, print } = usePrintJob<FollowSheet>();
  const rows = mergeServiceRows(pack.items);
  const left = remainingOf(pack);
  const canChange = canSell && pack.atSellingBranch && pack.stage === 'ACTIVE' && pack.pendingChange === null;
  const refundable = canRefund && pack.atSellingBranch && pack.status === 'PAID' && (pack.stage !== 'EXPIRED' || left > 0);

  const columns: DataTableColumn<ServiceRow>[] = [
    { key: 'name', header: 'Dịch vụ', cell: (r) => <span className="font-semibold">{r.name}</span> },
    { key: 'weeks', header: 'Tuần thai', cell: (r) => r.weeks },
    { key: 'used', header: 'Đã dùng', align: 'center', nowrap: true, cell: (r) => `${r.used} trên ${r.quantity}` },
    { key: 'left', header: 'Còn', align: 'center', cell: (r) => <span className="font-semibold">{r.quantity - r.used}</span> },
    { key: 'last', header: 'Lần dùng gần nhất', nowrap: true, cell: (r) => (r.lastUsedOn ? formatDay(r.lastUsedOn) : '') },
    ...(canChange
      ? [
          {
            key: 'actions',
            header: <span className="sr-only">Thao tác</span>,
            align: 'right' as const,
            cell: (r: ServiceRow) =>
              r.quantity > r.used && (
                <Button type="button" variant="secondary" className="px-3 py-1 text-[13px]" aria-label={`Đổi ${r.name}`} onClick={() => onStep({ type: 'change', itemIds: r.itemIds })}>
                  Đổi
                </Button>
              ),
          },
        ]
      : []),
  ];

  return (
    <GynDialog
      icon={Package}
      title={pack.name}
      subtitle={subtitle}
      width="xl"
      onClose={onClose}
      footer={
        <>
          <CloseButton onClose={onClose} />
          <Button
            type="button"
            variant="secondary"
            onClick={() => print({ packNo: pack.packNo, packName: pack.name, rows, staffName, buyer: pack.buyer, address, usableUntil: usableUntilText(pack), on: getVietnamTodayDateString() })}
          >
            <Printer size={15} weight="bold" aria-hidden="true" />
            In phiếu theo dõi
          </Button>
          {canChange && (
            <Button type="button" variant="secondary" onClick={() => onStep({ type: 'switch' })}>
              Đổi gói
            </Button>
          )}
          {refundable && (
            <Button type="button" variant="dangerGhost" onClick={() => onStep({ type: 'refund' })}>
              {pack.stage === 'ACTIVE' ? 'Huỷ gói' : 'Hoàn phần chưa dùng'}
            </Button>
          )}
        </>
      }
    >
      {pack.stage === 'EXPIRED' && (
        <p role="status" className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800">
          Gói hết hạn{pack.usableUntil ? ` ngày ${formatDay(pack.usableUntil)}` : ''}, {left > 0 ? `còn ${left} lượt chưa dùng` : 'đã dùng hết lượt'}.
        </p>
      )}
      {pack.pendingChange && (
        <InfoStrip
          action={
            canSell &&
            pack.atSellingBranch && (
              <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => onStep({ type: 'cancel-change' })}>
                Huỷ lần đổi
              </Button>
            )
          }
        >
          {pack.pendingChange.summary}: đang chờ thu thêm{pack.pendingChange.chargeAmount === null ? '' : ` ${formatVnd(pack.pendingChange.chargeAmount)}`}. Tự huỷ {formatDay(pack.pendingChange.autoCancelOn)}.
        </InfoStrip>
      )}
      <div className="flex items-start gap-4">
        <dl className="grid min-w-0 flex-1 gap-x-8 sm:grid-cols-2">
          <InfoRow label="Số phiếu">{pack.packNo}</InfoRow>
          {pack.atSellingBranch ? <InfoRow label="Ngày thu tiền">{pack.paidOn ? formatDay(pack.paidOn) : 'Chưa thu'}</InfoRow> : <InfoRow label="Bán tại">{pack.branchName}</InfoRow>}
          <InfoRow label="Giá gói">{moneyText(pack.totalAmount)}</InfoRow>
          <InfoRow label="Dùng đến">{usableUntilText(pack)}</InfoRow>
          {pack.stage === 'REFUNDED' && (
            <>
              <InfoRow label="Đã hoàn">{moneyText(pack.refundAmount)}</InfoRow>
              <InfoRow label="Ngày hoàn">{pack.refundedOn ? formatDay(pack.refundedOn) : ''}</InfoRow>
            </>
          )}
          {pack.stage === 'CANCELLED' && <InfoRow label="Lý do huỷ">{pack.cancelReason ?? ''}</InfoRow>}
        </dl>
        <StatusBadge tone={STAGE_VIEW[pack.stage].tone}>{STAGE_VIEW[pack.stage].label}</StatusBadge>
      </div>
      <DataTable ariaLabel="Dịch vụ trong gói" columns={columns} rows={rows} getRowKey={(r) => r.key} minWidth={640} />
      {pack.stage === 'EXPIRED' && left > 0 && !refundable && <p className="text-[13px] text-slate-600">Người có quyền hoàn tiền vẫn hoàn được phần chưa dùng.</p>}
      {!pack.atSellingBranch && <p className="text-[13px] text-slate-600">Đổi, huỷ và hoàn tiền làm tại chi nhánh bán.</p>}
      {job && <PackFollowPrintView key={job.key} sheet={job.data} />}
    </GynDialog>
  );
}

function CancelChangeDialog({ pack, onClose }: { pack: MaternityPackDetail; onClose: () => void }) {
  const action = useMaternityPackAction();
  const change = pack.pendingChange!;
  return (
    <ReasonConfirmDialog
      title="Huỷ lần đổi"
      rows={[{ label: 'Lần đổi', value: change.summary }]}
      note="Phiếu thu thêm ở Thu ngân cũng huỷ, gói giữ như cũ."
      confirmLabel="Huỷ lần đổi"
      confirmVariant="danger"
      onConfirm={(reason) => action.mutateAsync(() => cancelMaternityPackChange(pack.id, { version: pack.version, reason: reason.trim() }))}
      onDone={onClose}
      onClose={onClose}
    />
  );
}
