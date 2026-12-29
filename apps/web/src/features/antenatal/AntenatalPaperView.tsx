import type { ReactNode } from 'react';
import { PrintDocument } from '../../shared/print/PrintDocument';
import { useClinicPrintHeaderQuery } from '../../shared/print/clinic-print-header.queries';
import { formatPrintDate } from '../../shared/format/print-date';
import { isoToVietnamDateString } from '../appointment/schedule-grid.utils';
import { formatDay } from '../care-episode/pregnancy-view';
import { withDoctorTitle } from '../dashboard/reception-dashboard-model';
import { ANTENATAL_PAPER_LABELS, kickCountDays, summaryPaper, visitPaper, type AntenatalPaper, type AntenatalPrintData, type InfoRow } from './print-model';

export interface AntenatalPaperJob {
  paper: AntenatalPaper;
  data: AntenatalPrintData;
  encounterId: string;
  /** Ngày hẹn khám lần sau (`YYYY-MM-DD`), lấy ở "Hẹn tái khám" của lượt khám. */
  nextVisitOn: string | null;
  signerName: string;
}

/** Ba giấy đưa mẹ của gói Sản phụ khoa; khung và đầu trang mượn mẫu in "Báo cáo". */
export function AntenatalPaperView({ job, at }: { job: AntenatalPaperJob; at: string }) {
  const { paper, data, encounterId } = job;
  const today = isoToVietnamDateString(at);
  const common = { documentType: 'REPORT', title: ANTENATAL_PAPER_LABELS[paper], fixedTitle: true, fixedFooter: true } as const;

  if (paper === 'kicks') {
    const due = data.episode?.dueDate;
    return (
      <PrintDocument {...common} subtitle={[data.patient.fullName, data.patient.patientCode, due && `Dự sinh ${formatDay(due)}`].filter(Boolean).join(' · ')}>
        <p className="mt-4">Mỗi ngày chọn một lúc bé hay đạp, nằm nghiêng trái và đếm số lần bé cử động trong 1 giờ.</p>
        <Heading>Hai tuần từ {formatDay(today)}</Heading>
        <PaperTable head={['Ngày', 'Giờ bắt đầu', 'Số lần cử động trong 1 giờ', 'Ghi chú']} rows={kickCountDays(today).map((d) => [d, '', '', ''])} tall />
        <Heading>Đến khám ngay khi</Heading>
        <Bullets items={['Bé đạp ít hơn hẳn mọi ngày, hoặc không đạp', 'Đau bụng, ra máu hoặc ra nước âm đạo']} />
        <ClinicPhone />
      </PrintDocument>
    );
  }

  if (paper === 'summary') {
    const s = summaryPaper(data, today);
    return (
      <PrintDocument {...common} subtitle={`Ngày ${formatDay(today)}`} signatures={[{ label: 'Bác sĩ khám thai', name: withDoctorTitle(job.signerName) }]} signatureDateText={formatPrintDate(at)}>
        <Info rows={s.info} wide={['Nguy cơ', 'Dị ứng']} />
        {s.milestones.length > 0 && (
          <>
            <Heading>Sàng lọc và xét nghiệm</Heading>
            <PaperTable head={['Mốc', 'Ngày', 'Kết quả']} rows={s.milestones} />
          </>
        )}
        {s.scans.length > 0 && (
          <>
            <Heading>Các lần siêu âm</Heading>
            <PaperTable head={['Ngày', 'Tuổi thai', 'Lưỡng đỉnh', 'Chu vi đầu', 'Chu vi bụng', 'Xương đùi', 'Cân nặng']} rows={s.scans} />
          </>
        )}
        {s.visits.length > 0 && (
          <>
            <Heading>Các lần khám</Heading>
            <PaperTable head={['Ngày', 'Tuổi thai', 'Cân nặng', 'Huyết áp', 'Protein niệu', 'Bề cao TC', 'Tim thai']} rows={s.visits} />
          </>
        )}
        {s.medications && (
          <>
            <Heading>Thuốc đang dùng</Heading>
            <p>{s.medications}</p>
          </>
        )}
      </PrintDocument>
    );
  }

  const v = visitPaper(data, encounterId);
  if (!v) return null;
  const note = v.visit.exam?.nextVisitNote ?? '';
  return (
    <PrintDocument
      {...common}
      subtitle={`Lần khám thứ ${v.order}`}
      signatures={[{ label: 'Bác sĩ khám thai', name: withDoctorTitle(v.visit.doctorName ?? job.signerName) }]}
      signatureDateText={formatPrintDate(`${v.visit.visitOn}T05:00:00Z`)}
    >
      <Info rows={v.info} />
      <Heading>Kết quả khám</Heading>
      <Info rows={v.findings} wide={['Kết luận']} />
      {(job.nextVisitOn || note) && (
        <>
          <Heading>Hẹn khám lần sau{job.nextVisitOn ? `: ${formatDay(job.nextVisitOn)}` : ''}</Heading>
          {note && <p>{note}</p>}
        </>
      )}
      {v.dangerSigns.length > 0 && (
        <>
          <Heading>Đến khám ngay khi có một trong các dấu hiệu</Heading>
          <Bullets items={v.dangerSigns} />
        </>
      )}
      <ClinicPhone />
    </PrintDocument>
  );
}

const Heading = ({ children }: { children: ReactNode }) => <h2 className="mb-1 mt-4 text-sm font-semibold">{children}</h2>;

function Info({ rows, wide = [] }: { rows: InfoRow[]; wide?: string[] }) {
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1">
      {rows.map(([label, value]) => (
        <div key={label} className={`grid grid-cols-[112px_minmax(0,1fr)] gap-x-2 ${wide.includes(label) ? 'col-span-2' : ''}`}>
          <dt>{label}:</dt>
          <dd className="font-semibold [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="list-disc pl-5">
      {items.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}

function PaperTable({ head, rows, tall = false }: { head: string[]; rows: string[][]; tall?: boolean }) {
  return (
    <table className="w-full border-collapse text-[13px]">
      <thead className="table-header-group">
        <tr>
          {head.map((h) => (
            <th key={h} className="border border-slate-500 px-2 py-1 text-left font-semibold">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="break-inside-avoid">
            {r.map((cell, j) => (
              <td key={j} className={`border border-slate-500 px-2 align-top ${tall ? 'py-1.5' : 'py-1'}`}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ClinicPhone() {
  const phone = useClinicPrintHeaderQuery().data?.phone;
  return phone ? <p className="mt-3 font-semibold">Điện thoại phòng khám: {phone}</p> : null;
}
