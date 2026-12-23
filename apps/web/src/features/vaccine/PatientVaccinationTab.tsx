import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CaretDown, CaretRight, Syringe } from '@phosphor-icons/react';
import type { PatientGender, PatientVaccinePack, PatientVaccinePackItem } from '@nexamed/shared';
import { describeSaveError } from '../../shared/api/save-error';
import { formatVnd } from '../../shared/format/currency';
import { formatDobDisplay } from '../../shared/format/date';
import { splitDateTimeVn } from '../../shared/format/time';
import { formatWeightKg } from '../../shared/format/weight';
import { PrintButton } from '../../shared/print/PrintButton';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import { useBranchCapabilities } from '../branch/specialty-capabilities';
import { VaccinationBookPane } from '../vaccination-record/VaccinationBookPane';
import { useProductNameLookup, type ProductNameLookup } from './useProductNameLookup';
import { productLabel } from './vaccine-pack-form';
import { DOSE_STATE_BADGE, doseState, PACK_STATE_BADGE, patientPackState, splitPatientPacks, type PatientPackState } from './vaccine-pack-patient';
import { quoteFromDetail } from './vaccine-pack-quote';
import { usePatientVaccinePacksQuery } from './vaccine-pack-sale.queries';
import { VaccinePackCancelChangeDialog } from './VaccinePackCancelChangeDialog';
import { VaccinePackProductChangeDialog } from './VaccinePackProductChangeDialog';
import { VaccinePackQuotePrintView, type QuoteData } from './VaccinePackQuotePrintView';
import { VaccinePackRescheduleDialog } from './VaccinePackRescheduleDialog';

/** Người mua dựng sẵn khi bấm "Bán gói tiêm" từ hồ sơ — màn Bán gói tiêm đọc qua `location.state`. */
export interface VaccinePackSaleNavState {
  buyer?: { id: string; fullName: string; patientCode: string; dob: string; gender: PatientGender };
  openPackId?: string;
  /** Trang quay về khi gói mở từ hồ sơ không còn / không xem được (màn thông báo toàn trang). */
  returnTo?: { to: string; label: string };
}

const SUB = 'text-[13px] font-normal text-slate-500';
const dateOf = (iso: string) => splitDateTimeVn(iso).date;

type TabPatient = { id: string; fullName: string; patientCode: string; dob: string; gender: PatientGender; phone?: string | null };
type VaccinationPill = 'book' | 'packs';

const pillClass = (active: boolean) =>
  `rounded-full px-3.5 py-1.5 text-sm font-semibold ${active ? 'bg-blue-600 text-white' : 'bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50'}`;

/**
 * Tab "Tiêm chủng" của hồ sơ bệnh nhân (docs/DECISIONS.md #341 lát 4c, mockup 1): "Sổ mũi tiêm" (mặc định, ai mở được hồ sơ cũng xem) và "Gói tiêm đã mua" (lát 3b mục 5b, mockup I — cần `vaccine_pack.read`).
 */
export function PatientVaccinationTab({ patient }: { patient: TabPatient }) {
  const canReadPacks = useHasPermission('vaccine_pack', 'read');
  const packsQuery = usePatientVaccinePacksQuery(patient.id, canReadPacks);
  const today = getVietnamTodayDateString();
  const [pill, setPill] = useState<VaccinationPill>('book');
  const currentCount = packsQuery.data ? splitPatientPacks(packsQuery.data.items, today).current.length : null;
  const active: VaccinationPill = canReadPacks ? pill : 'book';

  return (
    <div className="flex flex-col gap-4">
      {canReadPacks && (
        <div className="flex items-center gap-2" role="group" aria-label="Nội dung tiêm chủng">
          <button type="button" aria-pressed={active === 'book'} className={pillClass(active === 'book')} onClick={() => setPill('book')}>
            Sổ mũi tiêm
          </button>
          <button type="button" aria-pressed={active === 'packs'} className={pillClass(active === 'packs')} onClick={() => setPill('packs')}>
            Gói tiêm đã mua{currentCount === null ? '' : ` (${currentCount})`}
          </button>
        </div>
      )}
      {active === 'book' ? <VaccinationBookPane patient={patient} /> : <PatientVaccinePacksPane patient={patient} />}
    </div>
  );
}

/**
 * "Gói tiêm đã mua" — gói đi theo người bệnh nên hiện gói của mọi chi nhánh; "Đổi ngày" / "Sửa gói" chỉ ở chi nhánh bán gói và cần quyền `vaccine_pack.sell`.
 */
function PatientVaccinePacksPane({ patient }: { patient: TabPatient }) {
  const navigate = useNavigate();
  const query = usePatientVaccinePacksQuery(patient.id);
  const canSell = useHasPermission('vaccine_pack', 'sell');
  const currentBranchId = useAuthStore((s) => s.user?.currentBranchId ?? null);
  const productNames = useProductNameLookup();
  const caps = useBranchCapabilities();
  const today = getVietnamTodayDateString();
  const [showEnded, setShowEnded] = useState(false);
  const [dialog, setDialog] = useState<{ kind: 'reschedule' | 'change' | 'cancel-change'; pack: PatientVaccinePack; item: PatientVaccinePackItem } | null>(null);
  const [printJob, setPrintJob] = useState<{ data: QuoteData; at: string; key: number } | null>(null);

  // Dựng xong tờ in (ẩn trên màn hình) rồi mới mở hộp in; chờ ngắn để đầu trang phòng khám kịp tải (cùng cách màn Bán gói tiêm).
  useEffect(() => {
    if (!printJob) return;
    const timer = setTimeout(() => window.print(), 300);
    return () => clearTimeout(timer);
  }, [printJob]);

  const packs = query.data?.items ?? [];
  const { current, ended } = splitPatientPacks(packs, today);
  const multiBranch = query.data?.multiBranch ?? false;
  const soonDays = query.data?.doseSoonDays ?? 7;

  function print(pack: PatientVaccinePack) {
    const weight = pack.buyer.latestWeightGram;
    const data = quoteFromDetail(pack, productNames, weight === null ? null : `${formatWeightKg(weight, caps.weightStepGram)} kg`, pack.amountHidden);
    setPrintJob((job) => ({ data, at: new Date().toISOString(), key: (job?.key ?? 0) + 1 }));
  }

  const closeDialog = () => setDialog(null);
  const reloadAfterStale = () => {
    setDialog(null);
    void query.refetch();
  };

  const buyer = { id: patient.id, fullName: patient.fullName, patientCode: patient.patientCode, dob: patient.dob, gender: patient.gender };
  const sell = () => navigate('/vaccination/packs', { state: { buyer } satisfies VaccinePackSaleNavState });
  const editable = (pack: PatientVaccinePack) => canSell && pack.branchId === currentBranchId;

  const card = (pack: PatientVaccinePack) => (
    <PackCard
      key={pack.id}
      pack={pack}
      state={patientPackState(pack, today)}
      today={today}
      soonDays={soonDays}
      multiBranch={multiBranch}
      canEdit={editable(pack)}
      productNames={productNames}
      onEdit={() =>
        navigate('/vaccination/packs', {
          state: { openPackId: pack.id, returnTo: { to: `/patients/${patient.id}?tab=vaccination`, label: 'Về hồ sơ bệnh nhân' } } satisfies VaccinePackSaleNavState,
        })
      }
      onPrint={() => print(pack)}
      onDoseAction={(kind, item) => setDialog({ kind, pack, item })}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      {canSell && (
        <div className="flex items-center justify-end">
          <Button type="button" onClick={sell}>
            Bán gói tiêm
          </Button>
        </div>
      )}

      {query.isPending && <Skeleton className="h-64 w-full rounded-lg" />}
      {query.isError && <ErrorBanner message={describeSaveError(query.error)} onRetry={() => void query.refetch()} />}
      {query.isSuccess && packs.length === 0 && (
        <EmptyState icon={Syringe} title="Chưa mua gói tiêm nào" description={canSell ? 'Bấm "Bán gói tiêm" để tư vấn gói cho bệnh nhân này.' : 'Gói tiêm bán ở quầy sẽ hiện tại đây.'} />
      )}
      {query.isSuccess && packs.length > 0 && (
        <>
          <BoxedSection badge="Gói tiêm" className="bg-white">
            {current.length === 0 ? <p className="text-sm text-slate-500">Không có gói đang dùng hay chờ thu.</p> : <div className="flex flex-col gap-6">{current.map(card)}</div>}
          </BoxedSection>

          {ended.length > 0 && (
            <div className="flex flex-col gap-4">
              <button
                type="button"
                aria-expanded={showEnded}
                onClick={() => setShowEnded((v) => !v)}
                className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-slate-700 hover:text-blue-700"
              >
                {showEnded ? <CaretDown size={16} aria-hidden="true" /> : <CaretRight size={16} aria-hidden="true" />}
                Gói đã kết thúc ({ended.length})
              </button>
              {showEnded && <div className="flex flex-col gap-6 rounded-lg border border-slate-200 bg-white p-5">{ended.map(card)}</div>}
            </div>
          )}
        </>
      )}

      {dialog?.kind === 'reschedule' && <VaccinePackRescheduleDialog pack={dialog.pack} item={dialog.item} onClose={closeDialog} onReload={reloadAfterStale} />}
      {dialog?.kind === 'change' && <VaccinePackProductChangeDialog pack={dialog.pack} item={dialog.item} productNames={productNames} onClose={closeDialog} onReload={reloadAfterStale} />}
      {dialog?.kind === 'cancel-change' && <VaccinePackCancelChangeDialog pack={dialog.pack} item={dialog.item} onClose={closeDialog} onReload={reloadAfterStale} />}
      {printJob && <VaccinePackQuotePrintView key={printJob.key} data={printJob.data} printedAt={printJob.at} />}
    </div>
  );
}

function PackCard({
  pack,
  state,
  today,
  soonDays,
  multiBranch,
  canEdit,
  productNames,
  onEdit,
  onPrint,
  onDoseAction,
}: {
  pack: PatientVaccinePack;
  state: PatientPackState;
  today: string;
  soonDays: number;
  multiBranch: boolean;
  canEdit: boolean;
  productNames: ProductNameLookup;
  onEdit: () => void;
  onPrint: () => void;
  onDoseAction: (kind: 'reschedule' | 'change' | 'cancel-change', item: PatientVaccinePackItem) => void;
}) {
  const badge = PACK_STATE_BADGE[state];
  const paid = state === 'ACTIVE' || state === 'EXPIRED';
  const canReschedule = canEdit && state === 'ACTIVE';
  // Lát này chưa ghi mũi tiêm — mọi mũi còn chờ tiêm.
  const givenCount = 0;
  const sub = [
    pack.isCustomized ? 'Tạo từ gói mẫu' : 'Theo gói mẫu',
    pack.paidAt ? `bán ${dateOf(pack.paidAt)}` : pack.confirmedAt ? `chốt ${dateOf(pack.confirmedAt)}` : null,
    multiBranch ? `chi nhánh ${pack.branchName}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const progressSub =
    state === 'PENDING'
      ? pack.autoCancelOn
        ? `Tự huỷ ${formatDobDisplay(pack.autoCancelOn)}`
        : null
      : pack.expiresOn
        ? `Hạn dùng đến ${formatDobDisplay(pack.expiresOn)}`
        : null;

  const columns: DataTableColumn<PatientVaccinePackItem>[] = [
    { key: 'vaccine', header: 'Vắc-xin', align: 'center', widthClassName: 'w-[18%]', truncate: true, cell: (i) => <span title={i.vaccineName}>{i.vaccineName}</span> },
    {
      key: 'product',
      header: 'Sản phẩm (hãng · nước SX)',
      align: 'center',
      widthClassName: 'w-[28%]',
      truncate: true,
      cell: (i) => {
        const label = i.product ? productLabel(i.product, productNames) : '—';
        const pending = i.pendingChange;
        return (
          <>
            <span title={label}>{label}</span>
            {pending && (
              <span className="block truncate text-[12.5px] text-amber-700">
                → {productLabel(pending.toProduct, productNames)}
                {pending.diffAmount === null ? ', chờ thu thêm' : `, khi thu thêm ${formatVnd(pending.diffAmount)}`}
              </span>
            )}
            {!pending && i.lastChange && (
              <span className="block truncate text-[12.5px] text-slate-500">
                đổi từ {i.lastChange.fromProductName} ngày {dateOf(i.lastChange.changedAt)}
              </span>
            )}
          </>
        );
      },
    },
    { key: 'dose', header: 'Mũi', align: 'center', widthClassName: 'w-16', cell: (i) => `${i.doseNo}/${i.doseCount}` },
    {
      key: 'date',
      header: 'Lịch',
      align: 'center',
      widthClassName: 'w-32',
      // Mũi đang có lịch hẹn cả ngày tự đặt (#341 lát lịch hẹn, mockup T7).
      cell: (i) =>
        i.plannedDate ? (
          <span className="leading-tight">
            {formatDobDisplay(i.plannedDate)}
            {i.appointmentScheduled && <span className="block text-xs text-teal-700">Đã đặt lịch hẹn</span>}
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'state',
      header: 'Tình trạng',
      align: 'center',
      widthClassName: 'w-36',
      cell: (i) => {
        if (state === 'EXPIRED' || state === 'REFUNDED') return <StatusBadge tone="neutral">{badge.label}</StatusBadge>;
        if (!i.plannedDate) return '—';
        // Gói chờ thu: lịch tính lại lúc thu tiền nên chưa có "Sắp đến"/"Quá hẹn".
        if (state === 'PENDING') return <StatusBadge tone={DOSE_STATE_BADGE.PLANNED.tone}>{DOSE_STATE_BADGE.PLANNED.label}</StatusBadge>;
        if (i.pendingChange) {
          return (
            <span className="inline-flex flex-col items-center gap-0.5">
              <StatusBadge tone="warning">Chờ thu thêm</StatusBadge>
              <span className="whitespace-nowrap text-[12.5px] text-slate-500">Tự huỷ {formatDobDisplay(i.pendingChange.autoCancelOn)}</span>
            </span>
          );
        }
        const s = DOSE_STATE_BADGE[doseState(i.plannedDate, today, soonDays)];
        return <StatusBadge tone={s.tone}>{s.label}</StatusBadge>;
      },
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'center',
      widthClassName: 'w-52',
      cell: (i) =>
        canReschedule ? (
          <span className="inline-flex items-center gap-1.5">
            <DoseActionLink label="Đổi ngày" target={i} onClick={() => onDoseAction('reschedule', i)} />
            <span aria-hidden="true" className="text-slate-400">·</span>
            {i.pendingChange ? (
              <DoseActionLink label="Huỷ đổi" target={i} onClick={() => onDoseAction('cancel-change', i)} />
            ) : (
              <DoseActionLink label="Đổi sản phẩm" target={i} onClick={() => onDoseAction('change', i)} />
            )}
          </span>
        ) : null,
    },
  ];

  return (
    <section aria-label={`Gói ${pack.name}`}>
      <div className="grid grid-cols-[minmax(0,1.6fr)_150px_130px_170px_minmax(0,1.2fr)] items-center gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900" title={pack.name}>
            {pack.name}
            {pack.isCustomized ? ' (riêng)' : ''}
          </p>
          <p className={`${SUB} truncate`}>{sub}</p>
        </div>
        <div className="text-center">
          <p className={SUB}>Giá gói</p>
          <p className="tabular-nums" title={pack.amountHidden ? 'Gói của chi nhánh bạn không được gán' : undefined}>
            {pack.amountHidden ? '—' : formatVnd(pack.totalAmount)}
          </p>
          {pack.topUpPendingAmount > 0 && <p className="text-[12.5px] tabular-nums text-amber-700">+{formatVnd(pack.topUpPendingAmount)} chờ thu</p>}
        </div>
        <div className="text-center">
          <p className={SUB}>{paid ? 'Đã thanh toán' : 'Thanh toán'}</p>
          <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
        </div>
        <div className="text-center">
          <p className={SUB}>Tiến độ</p>
          <p className="tabular-nums">
            {givenCount} / {pack.items.length} mũi
          </p>
          {progressSub && <p className="text-[12.5px] text-slate-500">{progressSub}</p>}
        </div>
        <div className="flex justify-end gap-2">
          {canEdit && state === 'PENDING' && (
            <Button type="button" variant="secondary" onClick={onEdit}>
              Sửa gói
            </Button>
          )}
          <PrintButton documentType="REPORT" onPrint={onPrint}>
            In
          </PrintButton>
        </div>
      </div>
      <div className="my-3 h-2 rounded-full bg-slate-200" role="progressbar" aria-label="Tiến độ tiêm" aria-valuemin={0} aria-valuemax={pack.items.length} aria-valuenow={givenCount}>
        <div className="h-2 rounded-full bg-blue-600" style={{ width: `${pack.items.length === 0 ? 0 : (givenCount / pack.items.length) * 100}%` }} />
      </div>
      <DataTable columns={columns} rows={pack.items} getRowKey={(i) => i.id} rowClassName={(i) => (i.pendingChange ? 'bg-amber-50' : undefined)} ariaLabel={`Các mũi của gói ${pack.name}`} />
    </section>
  );
}

function DoseActionLink({ label, target, onClick }: { label: string; target: PatientVaccinePackItem; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="text-sm font-semibold text-blue-600 hover:underline" aria-label={`${label} ${target.vaccineName} mũi ${target.doseNo}`}>
      {label}
    </button>
  );
}
