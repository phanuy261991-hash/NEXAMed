import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Syringe } from '@phosphor-icons/react';
import type { GetVaccinationBookResponse, VaccinationBookRecord, VaccinationNextDose } from '@nexamed/shared';
import { describeSaveError } from '../../shared/api/save-error';
import { splitDateTimeVn } from '../../shared/format/time';
import { PrintButton } from '../../shared/print/PrintButton';
import { usePrintJob } from '../../shared/print/usePrintJob';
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
import { showBranchInfo } from '../branch/branch-visibility';
import { NEXT_DOSE_STATUS_BADGE } from '../vaccination-queue/vaccination-labels';
import { useProductNameLookup } from '../vaccine/useProductNameLookup';
import { productLabel } from '../vaccine/vaccine-pack-form';
import { ExternalVaccinationDialog } from './ExternalVaccinationDialog';
import { VaccinationBookPrintView } from './VaccinationBookPrintView';
import { VaccinationRecordDialog } from './VaccinationRecordDialog';
import { useVaccinationBookQuery } from './vaccination-record.queries';
import { bookPerformerText, bookPlaceText, nextDoseFromText } from './vaccination-record-format';

/** Mã loại lịch hẹn "Tiêm chủng" (danh mục loại lịch hẹn, #341 lát lịch hẹn). */
const VACCINATION_APPOINTMENT_TYPE = 'TIEM_CHUNG';

/**
 * "Sổ mũi tiêm" ở tab Tiêm chủng của hồ sơ (docs/DECISIONS.md #341 lát 4c, mockup 1). Sổ theo BỆNH NHÂN, chung cả công ty. "Mũi kế tiếp" chỉ gợi ý theo lịch của danh mục;
 * "Hẹn" mở Đặt lịch nhanh loại "Tiêm chủng" (quyền đặt lịch hiện có). Ghi mũi nơi khác / đính chính cần quyền "Ghi sổ tiêm".
 */
export function VaccinationBookPane({ patient }: { patient: { id: string; fullName: string; phone?: string | null } }) {
  const navigate = useNavigate();
  const query = useVaccinationBookQuery(patient.id);
  const canRecord = useHasPermission('vaccination', 'record');
  const canBook = useHasPermission('appointment', 'create');
  const multiBranch = showBranchInfo(useAuthStore((s) => s.user));
  const productNames = useProductNameLookup();
  const [externalOpen, setExternalOpen] = useState(false);
  const [viewing, setViewing] = useState<VaccinationBookRecord | null>(null);
  const { job, print } = usePrintJob<GetVaccinationBookResponse>();
  const book = query.data;

  function makeAppointment(d: VaccinationNextDose) {
    const params = new URLSearchParams({ book: '1', name: patient.fullName, phone: patient.phone ?? '', reason: `${d.vaccineName} · mũi ${d.doseNo}`, type: VACCINATION_APPOINTMENT_TYPE });
    // Ngày gợi ý: ngày sớm nhất được tiêm, không lùi về quá khứ.
    const today = getVietnamTodayDateString();
    params.set('date', d.fromDate > today ? d.fromDate : today);
    navigate(`/appointments?${params.toString()}`);
  }

  const nextColumns: DataTableColumn<VaccinationNextDose>[] = [
    { key: 'vaccine', header: 'Vắc-xin', align: 'center', cell: (d) => <span className="block text-left font-semibold text-slate-900">{d.vaccineName}</span> },
    { key: 'dose', header: 'Mũi', align: 'center', widthClassName: 'w-20', cell: (d) => `${d.doseNo}/${d.doseCount}` },
    {
      key: 'from',
      header: 'Từ ngày (tối thiểu)',
      align: 'center',
      cell: (d) => {
        const t = nextDoseFromText(d);
        return <span className="block text-left">{t.sub ? `${t.main} (${t.sub})` : t.main}</span>;
      },
    },
    { key: 'status', header: 'Tình trạng', align: 'center', widthClassName: 'w-32', cell: (d) => <StatusBadge tone={NEXT_DOSE_STATUS_BADGE[d.status].tone}>{NEXT_DOSE_STATUS_BADGE[d.status].label}</StatusBadge> },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'center',
      widthClassName: 'w-40',
      cell: (d) =>
        canBook ? (
          <Button type="button" variant="secondary" onClick={() => makeAppointment(d)} aria-label={`Hẹn ${d.vaccineName} mũi ${d.doseNo}`}>
            Hẹn
          </Button>
        ) : null,
    },
  ];

  const recordColumns: DataTableColumn<VaccinationBookRecord>[] = [
    { key: 'date', header: 'Ngày tiêm', align: 'center', widthClassName: 'w-28', cell: (r) => <span className="tabular-nums">{splitDateTimeVn(r.administeredAt).date}</span> },
    { key: 'vaccine', header: 'Vắc-xin', align: 'center', cell: (r) => <span className="block text-left">{r.vaccineName}</span> },
    {
      key: 'product',
      header: 'Sản phẩm (hãng · nước SX)',
      align: 'center',
      widthClassName: 'w-[22%]',
      cell: (r) =>
        r.product ? (
          <span className="block text-left">
            <span className="block truncate font-semibold text-slate-900" title={productLabel(r.product, productNames)}>
              {productLabel(r.product, productNames)}
            </span>
            {r.source === 'CLINIC' && !r.observation && <StatusBadge tone="warning">Đang theo dõi</StatusBadge>}
          </span>
        ) : (
          '—'
        ),
    },
    { key: 'dose', header: 'Mũi', align: 'center', widthClassName: 'w-16', cell: (r) => `${r.doseNo}/${r.doseCount}` },
    { key: 'lot', header: 'Lô', align: 'center', widthClassName: 'w-28', cell: (r) => r.batchNo ?? '—' },
    { key: 'place', header: 'Nơi tiêm', align: 'center', cell: (r) => <span className="block text-left">{bookPlaceText(r, multiBranch)}</span> },
    { key: 'performer', header: 'Người thực hiện', align: 'center', widthClassName: 'w-36', cell: (r) => <span className="block text-left">{bookPerformerText(r)}</span> },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'center',
      widthClassName: 'w-20',
      cell: (r) => (
        <button type="button" onClick={() => setViewing(r)} className="text-sm font-semibold text-blue-600 hover:underline" aria-label={`Xem ${r.vaccineName} mũi ${r.doseNo}`}>
          Xem
        </button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-[15px] text-slate-600">Sổ tiêm theo bệnh nhân, chung cả công ty, gồm cả mũi tiêm ở nơi khác.</p>
        <div className="ml-auto flex gap-2">
          {canRecord && book && (
            <Button type="button" variant="secondary" onClick={() => setExternalOpen(true)}>
              Ghi mũi đã tiêm nơi khác
            </Button>
          )}
          {book && (
            <PrintButton documentType="REPORT" onPrint={() => print(book)}>
              In sổ tiêm chủng
            </PrintButton>
          )}
        </div>
      </div>

      {query.isPending && <Skeleton className="h-64 w-full rounded-lg" />}
      {query.isError && <ErrorBanner message={describeSaveError(query.error)} onRetry={() => void query.refetch()} />}
      {book && (
        <>
          <BoxedSection badge="Mũi kế tiếp (gợi ý theo ngày sinh)" className="bg-white">
            {book.nextDoses.length === 0 ? (
              <p className="text-sm text-slate-500">{book.patient.dob ? 'Chưa có mũi nào đến hạn hoặc sắp đến theo lịch của danh mục vắc-xin.' : 'Hồ sơ chưa có ngày sinh nên chưa gợi ý được.'}</p>
            ) : (
              <DataTable columns={nextColumns} rows={book.nextDoses} getRowKey={(d) => `${d.vaccineId}#${d.doseNo}`} ariaLabel="Mũi kế tiếp" />
            )}
            <p className="mt-2 text-[13px] text-slate-500">Chỉ gợi ý theo lịch của danh mục vắc-xin; bác sĩ quyết định tiêm.</p>
          </BoxedSection>

          <BoxedSection badge="Sổ mũi tiêm" className="bg-white">
            {book.records.length === 0 ? (
              <EmptyState icon={Syringe} title="Chưa có mũi tiêm nào" description={canRecord ? 'Mũi tiêm tại phòng khám tự vào sổ; mũi ở nơi khác bấm "Ghi mũi đã tiêm nơi khác".' : 'Mũi tiêm tại phòng khám tự vào sổ.'} />
            ) : (
              <DataTable columns={recordColumns} rows={book.records} getRowKey={(r) => r.id} ariaLabel="Sổ mũi tiêm" />
            )}
            <p className="mt-2 text-[13px] text-slate-500">Mũi đã ghi không xoá, chỉ đính chính có lý do; mũi tại phòng khám tính "đã tiêm" khi hoàn thành theo dõi sau tiêm.</p>
          </BoxedSection>
        </>
      )}

      {externalOpen && book && <ExternalVaccinationDialog patientId={patient.id} patientName={patient.fullName} dob={book.patient.dob} vaccines={book.vaccines} onClose={() => setExternalOpen(false)} />}
      {viewing && book && (
        <VaccinationRecordDialog
          patientId={patient.id}
          record={book.records.find((r) => r.id === viewing.id) ?? viewing}
          vaccines={book.vaccines}
          dob={book.patient.dob}
          canAmend={canRecord}
          multiBranch={multiBranch}
          onClose={() => setViewing(null)}
          onAmended={(next) => setViewing(next)}
        />
      )}
      {job && <VaccinationBookPrintView key={job.key} book={job.data} productNames={productNames} multiBranch={multiBranch} printedAt={job.at} />}
    </div>
  );
}
