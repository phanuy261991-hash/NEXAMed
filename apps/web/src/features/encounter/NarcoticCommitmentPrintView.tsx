import { formatPrintDate } from '../../shared/format/print-date';
import { PrintDocument } from '../../shared/print/PrintDocument';
import { useClinicPrintHeaderQuery } from '../../shared/print/clinic-print-header.queries';
import { COMMITMENT_COPIES, placeOfAddress, type CommitmentPrintData } from './narcotic-prescription';

const COPIES = Array.from({ length: COMMITMENT_COPIES }, () => '');

/** Năm điều cam kết, nguyên văn Phụ lục IV Thông tư 26/2025/TT-BYT. */
const TERMS = [
  'Chỉ sử dụng thuốc theo hướng dẫn.',
  'Chỉ nhận đơn thuốc vào các buổi hẹn khám, hoặc khám lại vì lý do đau nặng hơn tại bệnh viện. Không nhận thêm đơn có kê thuốc giảm đau gây nghiện và không tìm thuốc từ bất kỳ nguồn nào khác.',
  'Nộp lại thuốc thừa cho cơ sở đã cấp/bán thuốc khi không dùng hết.',
  'Không bán, cho, tặng hoặc sử dụng vào mục đích khác thuốc đã được kê đơn.',
  'Tôi xin hoàn toàn chịu trách nhiệm trước pháp luật nếu vi phạm quy định về sử dụng thuốc gây nghiện.',
];

function Line({ label, value }: { label: string; value: string | null }) {
  return (
    <p>
      {label}: {value ? <strong>{value}</strong> : <span className="inline-block h-[1em] min-w-[12rem] border-b border-dotted border-slate-700 align-baseline" aria-hidden="true" />}
    </p>
  );
}

/** Bản cam kết sử dụng thuốc gây nghiện (Phụ lục IV), in 2 bản theo khổ giấy và đầu trang của mẫu Đơn thuốc. */
export function NarcoticCommitmentPrintView({ data, patientCode, patientName }: { data: CommitmentPrintData; patientCode: string | null; patientName: string }) {
  const clinic = useClinicPrintHeaderQuery().data;
  const place = placeOfAddress(clinic?.address);
  const date = formatPrintDate(data.signedDate);
  return (
    <PrintDocument
      documentType="PRESCRIPTION"
      title="Cam kết"
      fixedTitle
      fixedFooter
      copyLabels={COPIES}
      subtitle={<p className="font-semibold">Về việc sử dụng thuốc gây nghiện của người bệnh/người đại diện của người bệnh</p>}
      headerAside={
        patientCode && (
          <>
            <p>Mã bệnh nhân</p>
            <p className="font-semibold">{patientCode}</p>
          </>
        )
      }
      signatureDateText={place ? `${place}, ${date.charAt(0).toLocaleLowerCase('vi-VN')}${date.slice(1)}` : date}
      signatures={[{ label: 'Người cam kết' }]}
    >
      <div className="mt-4 space-y-1 leading-relaxed">
        <Line label="Tôi tên là" value={data.signerName} />
        <Line label="Số định danh cá nhân/số căn cước/số hộ chiếu" value={data.signerIdNo} />
        <Line label="Địa chỉ thường trú" value={data.signerAddress} />
        <Line label="Điện thoại" value={data.signerPhone} />
        <Line label="Là người bệnh/người đại diện của người bệnh" value={data.signerType === 'PATIENT' ? 'Người bệnh' : `Người đại diện của người bệnh ${patientName}`} />
        <Line label="Đang được điều trị ngoại trú tại" value={clinic ? [clinic.name, clinic.branchName].filter(Boolean).join(', ') : null} />
        <p className="pt-2">
          Tôi xin cam kết về sử dụng thuốc giảm đau gây nghiện <strong>{data.drugNames}</strong>:
        </p>
        <ol className="list-decimal space-y-1 pl-6">
          {TERMS.map((term) => (
            <li key={term}>{term}</li>
          ))}
        </ol>
      </div>
    </PrintDocument>
  );
}
