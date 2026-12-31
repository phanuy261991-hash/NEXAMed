import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { PostpartumBirth, PostpartumExamResponse } from '@nexamed/shared';
import { formatPrintDate } from '../../shared/format/print-date';
import { useClinicPrintHeaderQuery } from '../../shared/print/clinic-print-header.queries';
import { PrintDocument } from '../../shared/print/PrintDocument';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { isoToVietnamDateString } from '../appointment/schedule-grid.utils';
import { formatDay } from '../care-episode/pregnancy-view';
import { withDoctorTitle } from '../dashboard/reception-dashboard-model';
import { EPDS_CITATION, EPDS_PROMPT, EPDS_QUESTIONS, POSTPARTUM_DANGER_SIGNS } from './postpartum-model';
import { actionText, birthText, infantRows, motherRows, postpartumAgeText, type InfoRow } from './postpartum-draft';

export interface PaperPatient {
  fullName: string;
  patientCode: string;
  dob: string;
  phone: string;
  addressText: string;
}
interface ExamPaper {
  patient: PaperPatient;
  encounterNo: string;
  visitOn: string;
  birth: PostpartumBirth;
  item: NonNullable<PostpartumExamResponse['item']>;
  vitals: PostpartumExamResponse['vitals'];
  contraception: string;
  doctorName: string;
}
export type PostpartumPaperJob = (ExamPaper & { kind: 'exam'; nextVisitOn: string | null }) | (ExamPaper & { kind: 'transfer'; signs: string }) | { kind: 'epds'; patient: { fullName: string; patientCode: string } };

/** In phiếu khám sau sinh, giấy chuyển tuyến hoặc tờ EPDS trống. Tờ in gắn thẳng vào `body` vì nơi gọi là hộp thoại. */
export function usePostpartumPaper(): { print: (job: PostpartumPaperJob) => void; sheet: ReactNode } {
  const { job, print } = usePrintJob<PostpartumPaperJob>();
  return { print, sheet: job && createPortal(<Paper key={job.key} job={job.data} at={job.at} />, document.body) };
}

const COMMON = { documentType: 'REPORT', fixedTitle: true, fixedFooter: true } as const;

/** Không tờ nào in điểm hay câu trả lời sàng lọc trầm cảm. */
function Paper({ job, at }: { job: PostpartumPaperJob; at: string }) {
  if (job.kind === 'epds') return <EpdsSheet patient={job.patient} at={at} />;
  const { patient, birth, item, vitals } = job;
  const people: InfoRow[] = [
    ['Họ và tên', patient.fullName],
    ['Mã bệnh nhân', patient.patientCode],
    ['Ngày sinh', formatDay(patient.dob)],
    ['Điện thoại', patient.phone],
    ['Địa chỉ', patient.addressText],
    ['Lần sinh', birthText(birth)],
    ['Ngày khám', `${formatDay(job.visitOn)}, ${postpartumAgeText(birth.days)}`],
  ];
  const infants = infantRows(item, birth);
  const doctor = { label: 'Bác sĩ khám', name: withDoctorTitle(job.doctorName) };
  const findings = (
    <>
      <Heading>Mẹ</Heading>
      <Lines rows={motherRows(item, vitals, birth.cesarean)} />
      {infants.length > 0 && (
        <>
          <Heading>Bé</Heading>
          <Lines rows={infants} />
        </>
      )}
    </>
  );

  if (job.kind === 'transfer')
    return (
      <PrintDocument {...COMMON} title="Giấy chuyển tuyến" subtitle={`Số: ${job.encounterNo}`} signatures={[doctor]} signatureDateText={formatPrintDate(at)}>
        <Lines rows={people} />
        {findings}
        {job.signs && (
          <>
            <Heading>Dấu hiệu cần xử trí</Heading>
            <p>{job.signs}</p>
          </>
        )}
        <Heading>Kết luận</Heading>
        <p>{item.conclusion}</p>
        <Heading>Nội dung chuyển</Heading>
        <p className="whitespace-pre-line">{item.actionNote}</p>
        <Lines rows={[['Nơi chuyển đến', ''], ['Giờ chuyển', '']]} />
        <ClinicPhone />
      </PrintDocument>
    );

  const closing: InfoRow[] = [
    ['Kết luận', item.conclusion],
    ['Hướng xử trí', actionText(item)],
    ['Tránh thai', job.contraception],
    ['Hẹn khám lại', job.nextVisitOn ? formatDay(job.nextVisitOn) : ''],
  ];
  return (
    <PrintDocument {...COMMON} title="Phiếu khám sau sinh" subtitle={`Số: ${job.encounterNo}`} signatures={[{ label: 'Người bệnh', name: patient.fullName, hintWithName: true }, doctor]} signatureDateText={formatPrintDate(`${job.visitOn}T05:00:00Z`)}>
      <Lines rows={people} />
      {findings}
      <Heading>Kết luận</Heading>
      <Lines rows={closing.filter(([, v]) => v !== '')} />
      <Heading>Đến khám ngay khi</Heading>
      <ol className="list-decimal space-y-0.5 pl-5">
        {POSTPARTUM_DANGER_SIGNS.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ol>
      <ClinicPhone />
    </PrintDocument>
  );
}

function EpdsSheet({ patient, at }: { patient: { fullName: string; patientCode: string }; at: string }) {
  return (
    <PrintDocument {...COMMON} title="Thang EPDS" subtitle={`${patient.fullName} · ${patient.patientCode} · ${formatDay(isoToVietnamDateString(at))}`}>
      <p className="mt-3 font-semibold">{EPDS_PROMPT}</p>
      <ol className="mt-2 space-y-2">
        {EPDS_QUESTIONS.map((q, i) => (
          <li key={q.text} className="break-inside-avoid">
            <p className="font-semibold">{`${i + 1}. ${q.text}`}</p>
            <div className="mt-0.5 grid grid-cols-2 gap-x-6 gap-y-0.5">
              {q.options.map((o) => (
                <p key={o} className="flex items-start gap-2">
                  <span className="mt-[3px] inline-block size-3 flex-none border border-slate-700" aria-hidden="true" />
                  {o}
                </p>
              ))}
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[11px]">{EPDS_CITATION}</p>
    </PrintDocument>
  );
}

const Heading = ({ children }: { children: ReactNode }) => <h2 className="mb-1 mt-3 text-sm font-semibold">{children}</h2>;

/** Chưa có giá trị thì để dòng chấm cho ghi tay. */
function Lines({ rows }: { rows: InfoRow[] }) {
  return (
    <dl className="mt-2 grid gap-y-1">
      {rows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-[150px_minmax(0,1fr)] gap-x-2">
          <dt>{label}:</dt>
          <dd className="font-semibold [overflow-wrap:anywhere]">{value || <span className="block h-[1.2em] border-b border-dotted border-slate-700" aria-hidden="true" />}</dd>
        </div>
      ))}
    </dl>
  );
}

function ClinicPhone() {
  const phone = useClinicPrintHeaderQuery().data?.phone;
  return phone ? <p className="mt-3 font-semibold">Điện thoại phòng khám: {phone}</p> : null;
}
