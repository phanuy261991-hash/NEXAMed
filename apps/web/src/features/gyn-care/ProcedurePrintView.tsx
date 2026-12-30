import type { ReactNode } from 'react';
import { formatDobDisplay } from '../../shared/format/date';
import { formatPrintDate } from '../../shared/format/print-date';
import { PrintDocument, type PrintRenderContext } from '../../shared/print/PrintDocument';
import { formatDay } from '../care-episode/pregnancy-view';
import { ExamDiagram } from '../gynecological-exam/ExamDiagram';
import { procedureRows, procedureTimeText, procedureTitle, type ProcedurePrintData, type ProcedurePrintPatient } from './procedure-print';

/** Dòng "Nhãn: giá trị"; chưa có giá trị thì để dòng chấm cho ghi tay. */
function Line({ label, value, wide }: { label: string; value: string | null; wide?: boolean }) {
  return (
    <p className={wide ? 'col-span-2' : ''}>
      {label && `${label}: `}
      {value ? label ? <strong className="font-semibold">{value}</strong> : value : <span className="inline-block h-[1em] min-w-[10rem] border-b border-dotted border-slate-700 align-baseline" aria-hidden="true" />}
    </p>
  );
}
const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 gap-x-6 gap-y-1">{children}</div>;
const Heading = ({ children }: { children: ReactNode }) => <p className="pt-2 font-semibold">{children}</p>;

function PatientLines({ label, patient: p }: { label: string; patient: ProcedurePrintPatient }) {
  return (
    <>
      <Line label={label} value={p.fullName} />
      <Grid>
        <Line label="Ngày sinh" value={formatDobDisplay(p.dob)} />
        <Line label="Số căn cước" value={p.nationalId} />
        <Line label="Điện thoại" value={p.phone} />
        <Line label="Địa chỉ" value={p.address} />
      </Grid>
    </>
  );
}

/** Hai tờ in của phiếu thủ thuật: giấy cam kết (một mẫu chung) và phiếu thủ thuật theo từng mẫu phiếu. */
export function ProcedurePrintView({ data, printedAt }: { data: ProcedurePrintData; printedAt: string }) {
  const { patient } = data;
  const common = { subtitle: <p>Mã bệnh nhân: {patient.patientCode}</p>, signatureDateText: formatPrintDate(printedAt) };
  const doctor = { name: data.doctorName, hintWithName: true };

  if (data.kind === 'CONSENT') {
    return (
      <PrintDocument documentType="PROCEDURE_CONSENT" title="Giấy cam kết đồng ý làm thủ thuật" {...common} noticeInBody signatures={[{ label: 'Bác sĩ', ...doctor }, { label: 'Người cam kết', name: patient.fullName, hintWithName: true }]}>
        {({ config }: PrintRenderContext) => (
          <div className="mt-4 space-y-1 leading-relaxed">
            <PatientLines label="Tôi tên là" patient={patient} />
            <Line label="Thủ thuật" value={data.serviceName} />
            <Line label="Bác sĩ thực hiện" value={data.doctorName} />
            <Heading>Nguy cơ có thể gặp</Heading>
            <p className="whitespace-pre-line">{data.riskText}</p>
            <Heading>{config.notice?.title.trim() || 'Tôi xin cam kết'}:</Heading>
            <ol className="list-decimal space-y-1 pl-6">
              {(config.notice?.text ?? '')
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean)
                .map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
            </ol>
          </div>
        )}
      </PrintDocument>
    );
  }

  const { form, data: v } = data;
  const rows = procedureRows(form, v, data.typeName).map((r) => <Line key={r.label || r.value} label={r.label} value={r.value} wide={r.wide} />);
  const marks = v.colposcopy?.marks.map((m) => ({ diagram: 'CERVIX' as const, kind: '' as const, note: '', ...m })) ?? [];
  return (
    <PrintDocument documentType="PROCEDURE_RECORD" title="Phiếu thủ thuật" {...common} signatures={[{ label: 'Người bệnh', name: patient.fullName, hintWithName: true }, { label: 'Bác sĩ thực hiện', ...doctor }]}>
      <div className="mt-4 space-y-1 leading-relaxed">
        <PatientLines label="Họ và tên" patient={patient} />
        <Line label="Chẩn đoán" value={data.diagnosis} />
        <Line label="Thủ thuật" value={procedureTitle(form, data.serviceName, v)} />
        <Line label="Thời gian" value={procedureTimeText(v)} />
        {v.colposcopy ? (
          <div className="flex break-inside-avoid items-start gap-5 pt-2">
            <ExamDiagram diagram="CERVIX" marks={marks} className="w-[160px] flex-none" />
            <div className="min-w-0 flex-1 space-y-1">{rows}</div>
          </div>
        ) : (
          <>
            <Heading>Kết quả thực hiện</Heading>
            <Grid>{rows}</Grid>
          </>
        )}
        <Heading>Dặn dò</Heading>
        <p className="whitespace-pre-line">{data.adviceText}</p>
        {v.followUpOn && <Line label="Hẹn khám lại" value={formatDay(v.followUpOn)} />}
      </div>
    </PrintDocument>
  );
}
