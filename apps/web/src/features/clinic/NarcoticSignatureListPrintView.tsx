import type { NarcoticSettingsResponse } from '@nexamed/shared';
import { formatPrintDate } from '../../shared/format/print-date';
import { PrintDocument } from '../../shared/print/PrintDocument';

const CELL = 'border border-slate-800 px-2';

/** Danh sách chữ ký mẫu của người kê đơn thuốc gây nghiện, theo khổ giấy và đầu trang của mẫu Đơn thuốc. */
export function NarcoticSignatureListPrintView({ prescribers }: { prescribers: NarcoticSettingsResponse['prescribers'] }) {
  return (
    <PrintDocument
      documentType="PRESCRIPTION"
      title="Danh sách chữ ký mẫu"
      fixedTitle
      fixedFooter
      copyLabels={['']}
      subtitle={<p className="font-semibold">Người kê đơn thuốc gây nghiện</p>}
      signatureDateText={formatPrintDate(new Date().toISOString())}
      signatures={[{ label: 'Người đứng đầu cơ sở', hint: '(Ký, đóng dấu, ghi rõ họ tên)' }]}
    >
      <table className="mt-4 w-full border-collapse text-sm">
        <thead>
          <tr>
            {['STT', 'Họ và tên', 'Số giấy phép hành nghề', 'Chữ ký mẫu'].map((label, i) => (
              <th key={label} className={`${CELL} py-2 text-center font-semibold ${i === 0 ? 'w-12' : i === 3 ? 'w-[32%]' : ''}`}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {prescribers.map((p, i) => (
            <tr key={p.userId} className="h-20 break-inside-avoid">
              <td className={CELL}>{i + 1}</td>
              <td className={CELL}>{p.name}</td>
              <td className={CELL}>{p.licenseNo}</td>
              <td className={CELL} />
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4">Nơi nhận: Khoa Khám bệnh, quầy cấp phát thuốc.</p>
    </PrintDocument>
  );
}
