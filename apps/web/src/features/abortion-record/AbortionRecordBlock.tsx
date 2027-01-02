import { useState } from 'react';
import type { PrescriptionItem } from '@nexamed/shared';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import { RestrictedTag } from '../obgyn-history/RestrictedInfo';
import { usePatientQuery } from '../patient/patient.queries';
import { usePatientAddressLine } from '../patient/usePatientAddressLine';
import type { AbortionPrintData } from './abortion-print';
import { AbortionPrintView } from './AbortionPrintView';
import { AbortionRecordDialog } from './AbortionRecordDialog';
import { useAbortionRecordQuery } from './abortion-record.queries';
import { currentStep, recordRows } from './abortion-view';
import { StepStrip } from './step-parts';

interface BlockProps {
  encounterId: string;
  patient: { id: string; fullName: string; patientCode: string };
  prescriptionItems: readonly PrescriptionItem[];
  onOpenPrescription: () => void;
}

/** Thẻ "Hồ sơ phá thai" ở tab Khám & Chẩn đoán (gói Sản phụ khoa S6). Người không được xem thì máy chủ trả `visible: false` và thẻ không hiện gì. */
export function AbortionRecordBlock({ encounterId, patient, prescriptionItems, onOpenPrescription }: BlockProps) {
  const query = useAbortionRecordQuery(encounterId, true);
  const canRead = useHasPermission('patient_obgyn_history', 'read');
  const [open, setOpen] = useState(false);

  if (!canRead) return null;
  if (query.isError) return <div className="mt-4"><ErrorBanner error={query.error} message="Không tải được phần hồ sơ hạn chế xem của lượt khám." onRetry={() => void query.refetch()} /></div>;
  const data = query.data;
  if (!data?.visible || (data.record === null && !data.canStart)) return null;
  const { record } = data;

  return (
    <section className="mt-4">
      <div className="mb-2 flex items-center gap-3">
        <h3 className="text-sm font-semibold text-slate-800">
          Hồ sơ phá thai
          {record?.access === 'FULL' && record.amendmentReason && <span className="ml-1.5 text-xs font-medium text-slate-600">(đã đính chính)</span>}
        </h3>
        <RestrictedTag />
        <span className="flex-1" />
        <Button type="button" variant="info" className="px-3 py-1.5 text-[13px]" onClick={() => setOpen(true)}>
          {record ? 'Mở hồ sơ' : 'Lập hồ sơ'}
        </Button>
      </div>
      <div className="rounded-lg border border-slate-200 p-3.5">
        {record ? (
          <>
            <StepStrip steps={record.steps} active={currentStep(record)} />
            <dl className="mt-3 grid gap-y-1.5 text-[13.5px]">
              {recordRows(record).map(([label, value]) => (
                <div key={label} className="grid grid-cols-[112px_minmax(0,1fr)] gap-x-2.5">
                  <dt className="text-slate-600">{label}</dt>
                  <dd className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{value}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p className="text-[13px] text-slate-400">Chưa ghi nhận.</p>
        )}
      </div>
      {open && (
        <DialogHost
          encounterId={encounterId}
          patient={patient}
          prescriptionItems={prescriptionItems}
          data={data}
          onRefetch={async () => (await query.refetch()).data}
          onOpenPrescription={() => {
            setOpen(false);
            onOpenPrescription();
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </section>
  );
}

/** Chỉ tải hồ sơ hành chính khi mở hộp, để điền giấy in. */
function DialogHost(props: BlockProps & Pick<Parameters<typeof AbortionRecordDialog>[0], 'data' | 'onRefetch' | 'onClose'>) {
  const detail = usePatientQuery(props.patient.id).data;
  const address = usePatientAddressLine(detail);
  const doctorName = useAuthStore((s) => s.user?.fullName ?? null);
  const { job, print } = usePrintJob<AbortionPrintData>();
  return (
    <>
      <AbortionRecordDialog {...props} detail={address.isLoading ? undefined : detail} addressLine={address.line} doctorName={props.data.canEdit ? doctorName : null} onPrint={print} />
      {job && <AbortionPrintView key={job.key} data={job.data} printedAt={job.at} />}
    </>
  );
}
