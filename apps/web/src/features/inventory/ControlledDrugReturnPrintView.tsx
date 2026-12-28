import type { ControlledDrugReturnDetail } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';
import { padSmallQuantity } from '../../shared/format/pad-small-quantity';
import { formatPrintDate } from '../../shared/format/print-date';
import { toVnDateAndTime } from '../../shared/format/time';
import { PrintDocument } from '../../shared/print/PrintDocument';
import { useClinicPrintHeaderQuery } from '../../shared/print/clinic-print-header.queries';
import { placeOfAddress } from '../encounter/narcotic-prescription';
import { returnDrugDescription } from './controlled-drug-return-meta';

/** Mỗi bên giữ một bản. */
const COPIES = ['', ''];
const CELL = 'border border-slate-800 px-1.5 py-1';

function Blank({ value }: { value: string | null }) {
  return value ? <strong>{value}</strong> : <span className="inline-block h-[1em] min-w-[12rem] border-b border-dotted border-slate-700 align-baseline" aria-hidden="true" />;
}

/** Biên bản nhận lại thuốc gây nghiện, hướng thần, tiền chất (Phụ lục VI, Thông tư 26/2025), in 2 bản theo khổ giấy của mẫu Đơn thuốc. */
export function ControlledDrugReturnPrintView({ data }: { data: ControlledDrugReturnDetail }) {
  const clinic = useClinicPrintHeaderQuery().data;
  const place = placeOfAddress(clinic?.address);
  const date = formatPrintDate(data.receivedAt).replace('Ngày', 'ngày');
  const [hour, minute] = toVnDateAndTime(data.receivedAt).time.split(':');
  const byPatient = data.returnerType === 'PATIENT';
  return (
    <PrintDocument
      documentType="PRESCRIPTION"
      title="Biên bản"
      fixedTitle
      fixedFooter
      copyLabels={COPIES}
      renderHead={({ title }) => (
        <div className="text-center">
          <p className="font-semibold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
          <p className="font-semibold underline underline-offset-2">Độc lập - Tự do - Hạnh phúc</p>
          <h1 className="mt-5 text-xl font-semibold uppercase">{title}</h1>
          <p className="font-semibold">
            NHẬN LẠI THUỐC GÂY NGHIỆN, THUỐC HƯỚNG THẦN, THUỐC TIỀN CHẤT
            <br />
            DO NGƯỜI BỆNH/NGƯỜI ĐẠI DIỆN CỦA NGƯỜI BỆNH NỘP LẠI
          </p>
        </div>
      )}
      signatureDateText={place ? `${place}, ${date}` : formatPrintDate(data.receivedAt)}
      signatures={[
        { label: 'BÊN GIAO', hint: '(Ký và ghi rõ họ tên)', name: data.returnerName },
        { label: 'BÊN NHẬN', hint: '(Ký và ghi rõ họ tên)', name: data.receivedByName },
      ]}
    >
      <div className="mt-4 space-y-1 leading-relaxed">
        <p>
          1. Họ, tên người nộp lại thuốc: <Blank value={data.returnerName} />
        </p>
        <p>
          - Địa chỉ thường trú: <Blank value={data.returnerAddress} />
        </p>
        <p>
          - Số định danh cá nhân/số căn cước/số hộ chiếu: <Blank value={data.returnerIdNo} />
        </p>
        <p>
          - {byPatient ? '☒' : '☐'} Là người bệnh <span className="ml-4">{byPatient ? '☐' : '☒'} Là người đại diện của người bệnh</span> <strong>{data.patientName}</strong>
        </p>
        <p>nộp lại thuốc do người bệnh không dùng hết hoặc tử vong như sau:</p>
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr>
              {['TT', 'Tên thuốc, dạng bào chế, nồng độ/hàm lượng, quy cách đóng gói', 'Đơn vị tính', 'Số lượng', 'Hạn dùng', 'Tình trạng của thuốc', 'Ghi chú'].map((header) => (
                <th key={header} className={`${CELL} text-center font-semibold`}>
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.lines.map((line, index) => (
              <tr key={`${line.drugId}:${line.batchId}`} className="break-inside-avoid">
                <td className={`${CELL} text-center`}>{index + 1}</td>
                <td className={CELL}>{returnDrugDescription(line)}</td>
                <td className={`${CELL} text-center`}>{line.unitName}</td>
                <td className={`${CELL} text-center`}>{padSmallQuantity(line.quantity)}</td>
                <td className={`${CELL} whitespace-nowrap text-center`}>{line.expiryDate ? formatDobDisplay(line.expiryDate) : ''}</td>
                <td className={CELL}>{line.conditionNote}</td>
                <td className={CELL}>{line.batchNo ? `Lô ${line.batchNo}` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="pt-1">
          2. Tên cơ sở khám bệnh, chữa bệnh cấp thuốc: <Blank value={clinic ? [clinic.name, clinic.branchName].filter(Boolean).join(', ') : null} />
        </p>
        <p>
          3. Thời gian giao nhận: (Các) thuốc trên được giao, nhận vào{' '}
          <strong>
            {hour} giờ {minute} phút {date}
          </strong>
        </p>
        <p>
          4. Địa điểm giao nhận: <Blank value={data.receivedPlace} />
        </p>
        <p className="pt-1">Biên bản này được hai bên thống nhất và lập thành 02 bản, mỗi bên giữ 01 bản.</p>
      </div>
    </PrintDocument>
  );
}
