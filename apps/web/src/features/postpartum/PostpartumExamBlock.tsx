import { useState, type ReactNode } from 'react';
import { PencilSimple } from '@phosphor-icons/react';
import type { PostpartumExamResponse } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { ToneStrip } from '../abortion-record/step-parts';
import type { FollowUpBinding } from '../antenatal/AntenatalExamDialog';
import { isoToVietnamDateString } from '../appointment/schedule-grid.utils';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import { formatDay } from '../care-episode/pregnancy-view';
import { useGynCareQuery } from '../gyn-care/gyn-care.queries';
import { RestrictedInfoDialog, RestrictedNotice } from '../obgyn-history/RestrictedInfo';
import { usePatientQuery } from '../patient/patient.queries';
import { usePatientAddressLine } from '../patient/usePatientAddressLine';
import { PostpartumExamDialog, type ExamPatient } from './PostpartumExamDialog';
import { usePostpartumPaper } from './PostpartumPaper';
import { EPDS_LEVEL_LABELS } from './postpartum-model';
import { alertLine, closingRows, contraceptionText, examRows, joined, preparedText, visitName, type InfoRow } from './postpartum-draft';
import { usePostpartumExamQuery } from './postpartum.queries';
import { epdsPoints } from './screening-draft';

/** Lượt của hồ sơ đã sinh, còn trong 12 tuần thì hiện phần sau sinh, còn lại là phần khám thai. */
export function PostpartumSwitch({ encounterId, pregnancy, postpartum }: { encounterId: string; pregnancy: ReactNode; postpartum: ReactNode }) {
  const query = usePostpartumExamQuery(encounterId, true);
  if (query.isLoading) return null;
  return query.data?.applicable ? postpartum : pregnancy;
}

/** Các dòng đã ghi của phiếu; màn khám và phiếu bệnh án dùng chung. */
export function PostpartumRows({ rows }: { rows: readonly InfoRow[] }) {
  return (
    <dl className="grid gap-y-1.5 text-[13.5px]">
      {rows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[132px_minmax(0,1fr)] gap-x-2.5">
          <dt className="text-slate-600">{label}</dt>
          <dd className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Khối "Khám sau sinh" ở tab Khám & Chẩn đoán: phiếu của lượt này và các lần khám sau sinh trước. */
export function PostpartumExamBlock({
  encounter,
  patient,
  mode,
  followUp,
  open,
  onOpenChange,
  onEditVitals,
}: {
  encounter: { id: string; encounterNo: string; doctorId: string | null; checkedInAt: string };
  patient: ExamPatient;
  mode: 'edit' | 'view' | 'amend';
  followUp: FollowUpBinding;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEditVitals: () => void;
}) {
  const canUpdate = useHasPermission('antenatal_exam', 'update');
  const query = usePostpartumExamQuery(encounter.id, true);
  const current = useGynCareQuery(patient.id, encounter.id).data?.contraception.current ?? null;
  const userName = useAuthStore((s) => s.user?.fullName ?? '');
  // Màn khám không có địa chỉ; chỉ cần khi in.
  const detail = usePatientQuery(patient.id, query.data?.applicable === true);
  const address = usePatientAddressLine(detail.data);
  const paper = usePostpartumPaper();
  const [unlocking, setUnlocking] = useState(false);

  if (query.isError && !query.data) return <ErrorBanner error={query.error} message="Không tải được phiếu khám sau sinh." onRetry={() => void query.refetch()} />;
  const data = query.data;
  if (!data?.applicable || !data.birth) return null;
  const { birth, item, screening } = data;
  const editable = canUpdate && mode !== 'view';
  const contraception = item ? contraceptionText(item, current?.typeName ?? null) : '';

  const print = (kind: 'exam' | 'transfer', saved: PostpartumExamResponse) => {
    if (!saved.item || !saved.birth) return;
    const common = {
      patient: { fullName: patient.fullName, patientCode: patient.patientCode, dob: patient.dob, phone: patient.phone, addressText: address.line },
      encounterNo: encounter.encounterNo,
      visitOn: isoToVietnamDateString(encounter.checkedInAt),
      birth: saved.birth,
      item: saved.item,
      vitals: saved.vitals,
      contraception: contraceptionText(saved.item, current?.typeName ?? null),
      doctorName: saved.item.signedByName ?? userName,
    };
    // Ý nghĩ tự hại là thông tin hạn chế: không ghi lên giấy.
    if (kind === 'transfer') paper.print({ ...common, kind, signs: joined(...saved.alerts.filter((a) => a.field !== 'selfHarm').map((a) => a.text)) });
    else paper.print({ ...common, kind, nextVisitOn: followUp.date });
  };

  const rows: InfoRow[] = item
    ? [
        ...examRows(item, data.vitals, birth),
        ...(screening.item?.epds ? ([['Tâm lý', `EPDS ${epdsPoints(screening.item.epds.total)}, ${EPDS_LEVEL_LABELS[screening.item.epds.level].toLocaleLowerCase('vi-VN')}`]] as InfoRow[]) : []),
        ...closingRows(item, contraception),
      ]
    : [];

  return (
    <section className="mt-4" aria-label="Khám sau sinh">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-800">
          Khám sau sinh
          {item?.amendmentReason && <span className="ml-1.5 text-xs font-medium text-slate-600">(đã đính chính)</span>}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {item?.action === 'TRANSFER' && (
            <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => print('transfer', data)}>
              In giấy chuyển tuyến
            </Button>
          )}
          {item && (
            <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => print('exam', data)}>
              In phiếu
            </Button>
          )}
          {editable && mode === 'edit' && (
            <Button type="button" variant="info" className="px-3 py-1.5 text-[13px]" onClick={() => onOpenChange(true)}>
              {item ? 'Sửa phiếu khám' : 'Ghi phiếu khám'}
            </Button>
          )}
          {editable && mode === 'amend' && (
            <button type="button" onClick={() => onOpenChange(true)} className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700">
              <PencilSimple size={13} weight="bold" aria-hidden="true" />
              Đính chính phiếu khám
            </button>
          )}
        </div>
      </div>
      {data.alerts.length > 0 && !(item?.action && mode !== 'edit') && (
        <div className="mb-2">
          <ToneStrip tone="danger">{alertLine(data.alerts)}</ToneStrip>
        </div>
      )}
      <div className="rounded-lg border border-slate-200 px-3.5">
        {item ? (
          <div className="border-b border-slate-100 py-3.5 last:border-b-0">
            <PostpartumRows rows={rows} />
          </div>
        ) : (
          <VisitRow main={visitName({ milestoneName: data.milestoneName, days: birth.days })} sub={preparedText(data)} signed={null} />
        )}
        {screening.state === 'HIDDEN' && (
          <div className="border-b border-slate-100 py-2.5 last:border-b-0">
            <RestrictedNotice onView={() => setUnlocking(true)} />
          </div>
        )}
        {data.previous.map((v) => (
          <VisitRow key={v.encounterId} main={`${visitName(v)}, ${formatDay(v.visitOn)}`} sub={v.conclusion ?? ''} signed={v.conclusion === null ? null : v.signed} />
        ))}
      </div>
      {item?.amendmentReason && item.signedAt && (
        <p className="mt-2 text-[13px] text-slate-600">
          Đính chính {new Date(item.signedAt).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' })}
          {item.signedByName && `, ${item.signedByName}`}: {item.amendmentReason}
        </p>
      )}
      {open && editable && (
        <PostpartumExamDialog encounterId={encounter.id} doctorId={encounter.doctorId} patient={patient} data={data} amend={mode === 'amend'} followUp={followUp} onEditVitals={onEditVitals} onPrintTransfer={(saved) => print('transfer', saved)} onClose={() => onOpenChange(false)} />
      )}
      {unlocking && <RestrictedInfoDialog patientId={patient.id} patientName={patient.fullName} onGranted={() => setUnlocking(false)} onClose={() => setUnlocking(false)} />}
      {paper.sheet}
    </section>
  );
}

function VisitRow({ main, sub, signed }: { main: string; sub: string; /** `null` = chưa ghi phiếu. */ signed: boolean | null }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-slate-100 py-2.5 last:border-b-0">
      <div className="min-w-[220px] flex-1">
        <p className="text-sm font-semibold text-slate-900">{main}</p>
        {sub && <p className="text-[13px] text-slate-600 [overflow-wrap:anywhere]">{sub}</p>}
      </div>
      <StatusBadge tone={signed ? 'success' : signed === null ? 'neutral' : 'info'}>{signed ? 'Đã ký' : signed === null ? 'Chưa ghi' : 'Đang ghi'}</StatusBadge>
    </div>
  );
}
