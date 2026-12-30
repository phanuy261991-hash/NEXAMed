import type { ReactNode } from 'react';
import { formatDobDisplay } from '../../shared/format/date';
import { formatPrintDate } from '../../shared/format/print-date';
import { PrintDocument, type PrintRenderContext, type PrintSignature } from '../../shared/print/PrintDocument';
import { METHOD_PRINT_LABELS, type AbortionPrintData, type ConsentPrintData, type GuardianConsentPrintData, type HomeGuidePrintData } from './abortion-print';

/** Dòng "Nhãn: giá trị"; chưa có giá trị thì để dòng chấm cho người ký tự điền. */
function Line({ label, value, wide }: { label: string; value: string | null; wide?: boolean }) {
  return (
    <p className={wide ? 'col-span-2' : ''}>
      {label}: {value ? <strong className="font-semibold">{value}</strong> : <span className="inline-block h-[1em] min-w-[10rem] border-b border-dotted border-slate-700 align-baseline" aria-hidden="true" />}
    </p>
  );
}

const Grid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 gap-x-6 gap-y-1">{children}</div>;

/** Câu chữ phòng khám sửa ở Quản lý mẫu in: mỗi dòng một điều. */
const linesOf = (config: PrintRenderContext['config']): string[] => (config.notice?.text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);

function Terms({ config }: { config: PrintRenderContext['config'] }) {
  return (
    <>
      <p className="pt-2 font-semibold">{config.notice?.title.trim() || 'Tôi xin cam kết'}:</p>
      <ol className="list-decimal space-y-1 pl-6">
        {linesOf(config).map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ol>
    </>
  );
}

function ConsentBody({ data }: { data: ConsentPrintData }) {
  const { patient: p } = data;
  return (
    <>
      <Line label="Tôi tên là" value={p.fullName} />
      <Grid>
        <Line label="Ngày sinh" value={formatDobDisplay(p.dob)} />
        <Line label="Số căn cước" value={p.nationalId} />
        <Line label="Điện thoại" value={p.phone} />
        <Line label="Tuổi thai" value={data.gestation} />
        <Line wide label="Địa chỉ" value={p.address} />
        <Line wide label="Phương pháp" value={METHOD_PRINT_LABELS[data.method]} />
      </Grid>
    </>
  );
}

function GuardianBody({ data }: { data: GuardianConsentPrintData }) {
  const { patient: p, guardian: g } = data;
  return (
    <>
      <Line label="Tôi tên là" value={g.fullName} />
      <Grid>
        <Line label="Số căn cước" value={g.idNumber} />
        <Line label="Điện thoại" value={g.phone} />
        <Line wide label="Quan hệ với người bệnh" value={g.relationship} />
        <Line wide label="Địa chỉ" value={g.address} />
        <Line label="Người bệnh" value={p.fullName} />
        <Line label="Ngày sinh" value={formatDobDisplay(p.dob)} />
        <Line label="Tuổi thai" value={data.gestation} />
        <Line label="Phương pháp" value={METHOD_PRINT_LABELS[data.method]} />
      </Grid>
    </>
  );
}

function Bullets({ title, lines }: { title: string; lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return (
    <div className="break-inside-avoid pt-2">
      <p className="font-semibold">{title}</p>
      <ul className="list-disc space-y-0.5 pl-6">
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

function HomeGuideBody({ data, config }: { data: HomeGuidePrintData; config: PrintRenderContext['config'] }) {
  return (
    <>
      <Line label="Họ và tên" value={data.patient.fullName} />
      {data.dose && (
        <div className="pt-2">
          <p className="font-semibold">Thuốc dùng tại nhà</p>
          <p>
            {data.dose.name}: {data.dose.usage}
          </p>
        </div>
      )}
      <Bullets title="Có thể gặp" lines={['Đau quặn bụng, ra máu nhiều hơn hành kinh.', 'Sốt nhẹ, buồn nôn, tiêu chảy.']} />
      <Bullets title={config.notice?.title.trim() || 'Quay lại phòng khám ngay khi'} lines={linesOf(config)} />
      <div className="pt-2">
        <p className="font-semibold">Tránh thai</p>
        <p>
          Có thể có thai lại sau 8 đến 10 ngày.
          {data.contraception && ` Biện pháp đã chọn: ${data.contraception.toLocaleLowerCase('vi-VN')}.`}
        </p>
      </div>
      <div className="pt-2">
        <Line label="Hẹn khám lại" value={data.followUpOn ? formatDobDisplay(data.followUpOn) : null} />
        <Line label="Số điện thoại khi khẩn cấp" value={data.emergencyPhone} />
      </div>
    </>
  );
}

const TITLES = { CONSENT: 'Giấy cam kết tự nguyện phá thai', GUARDIAN: 'Đơn cam kết của cha, mẹ hoặc người giám hộ', HOME_GUIDE: 'Hướng dẫn tự theo dõi tại nhà' } as const;

function signaturesOf(data: AbortionPrintData): PrintSignature[] {
  const doctor: PrintSignature = { label: 'Bác sĩ', name: data.doctorName, hintWithName: true };
  if (data.kind === 'HOME_GUIDE') return [doctor];
  return [doctor, data.kind === 'CONSENT' ? { label: 'Người cam kết', name: data.patient.fullName, hintWithName: true } : { label: 'Người giám hộ', name: data.guardian.fullName || null, hintWithName: true }];
}

/** Ba tờ in của hồ sơ phá thai, theo bản mẫu riêng của từng tờ ở Quản lý mẫu in. */
export function AbortionPrintView({ data, printedAt }: { data: AbortionPrintData; printedAt: string }) {
  const common = { title: TITLES[data.kind], subtitle: <p>Mã bệnh nhân: {data.patient.patientCode}</p>, signatures: signaturesOf(data), signatureDateText: formatPrintDate(printedAt), noticeInBody: true };
  const body = ({ config }: PrintRenderContext) => (
    <div className="mt-4 space-y-1 leading-relaxed">
      {data.kind === 'HOME_GUIDE' ? (
        <HomeGuideBody data={data} config={config} />
      ) : (
        <>
          {data.kind === 'CONSENT' ? <ConsentBody data={data} /> : <GuardianBody data={data} />}
          <Terms config={config} />
        </>
      )}
    </div>
  );
  if (data.kind === 'CONSENT') return <PrintDocument documentType="ABORTION_CONSENT" {...common}>{body}</PrintDocument>;
  if (data.kind === 'GUARDIAN') return <PrintDocument documentType="ABORTION_GUARDIAN_CONSENT" {...common}>{body}</PrintDocument>;
  return <PrintDocument documentType="ABORTION_HOME_GUIDE" {...common}>{body}</PrintDocument>;
}
