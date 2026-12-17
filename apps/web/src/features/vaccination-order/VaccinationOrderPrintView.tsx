import type { PatientGender, VaccinationOrder } from '@nexamed/shared';
import { formatVnd } from '../../shared/format/currency';
import { formatDobDisplay } from '../../shared/format/date';
import { formatDateTimeVn } from '../../shared/format/time';
import { Code128Barcode } from '../../shared/print/Code128Barcode';
import { PrintDocument } from '../../shared/print/PrintDocument';
import { GENDER_LABEL } from '../patient/patient-form.utils';
import type { ProductNameLookup } from '../vaccine/useProductNameLookup';
import { orderBarcodeValue } from './vaccination-order-form';

const TH = 'border border-slate-500 px-1.5 py-1 text-left font-semibold';
const TD = 'border border-slate-500 px-1.5 py-1 align-top';


export interface VaccinationPrintPatient {
  fullName: string;
  patientCode: string;
  dob: string;
  gender: PatientGender;
  weightText: string | null;
}

/**
 * Bản in F "Phiếu chỉ định tiêm chủng" (docs/DECISIONS.md #341 lát 4a): sản phẩm + hãng + nước sản xuất từng mũi, nhãn "Trong gói"/"Tiêm lẻ", ghi chú của bác sĩ và cách
 * thanh toán. Chỉ in các mũi còn hiệu lực. Chứng từ dùng khổ "Báo cáo" (REPORT) với tiêu đề cố định — như bản in danh sách gói tiêm.
 */
export function VaccinationOrderPrintView({ order, patient, productNames, printedAt }: { order: VaccinationOrder; patient: VaccinationPrintPatient; productNames: ProductNameLookup; printedAt: string }) {
  const items = order.items.filter((i) => i.status === 'ORDERED');
  const barcode = orderBarcodeValue(order.orderNo);
  const notes = items.flatMap((item, i) => (item.note ? [`${item.note} (STT ${i + 1})`] : []));
  const packGroups = new Map<string, { name: string; status: string; lines: string[] }>();
  items.forEach((item, i) => {
    if (!item.pack) return;
    const group = packGroups.get(item.pack.packId) ?? { name: item.pack.name, status: item.pack.status, lines: [] };
    group.lines.push(`STT ${i + 1} (mũi ${item.pack.position}/${item.pack.itemCount})`);
    packGroups.set(item.pack.packId, group);
  });
  const singles = items.flatMap((item, i) => (item.kind === 'SINGLE' ? [`STT ${i + 1} tiêm lẻ ${item.unitPrice === null ? '' : formatVnd(item.unitPrice)}`.trim()] : []));

  return (
    <PrintDocument
      documentType="REPORT"
      title="PHIẾU CHỈ ĐỊNH TIÊM CHỦNG"
      fixedTitle
      signatures={[{ label: 'Bác sĩ chỉ định' }]}
      signatureDateText={`In ngày ${formatDateTimeVn(printedAt)}`}
    >
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 rounded border border-slate-500 px-3 py-2 text-[13px]">
        <p>
          Họ tên: <span className="font-semibold">{patient.fullName}</span>
        </p>
        <p>Mã BN: {patient.patientCode}</p>
        <p>
          Ngày sinh: {formatDobDisplay(patient.dob)} ({GENDER_LABEL[patient.gender] ?? patient.gender}){patient.weightText ? ` · ${patient.weightText}` : ''}
        </p>
        <p>Số phiếu: {order.orderNo}</p>
      </div>

      <table className="mt-3 w-full border-collapse text-[12.5px]">
        <thead>
          <tr className="bg-slate-100">
            <th className={`${TH} w-8 text-center`}>STT</th>
            <th className={TH}>Vắc-xin</th>
            <th className={TH}>Sản phẩm</th>
            <th className={TH}>Hãng</th>
            <th className={TH}>Nước SX</th>
            <th className={`${TH} text-center`}>Mũi</th>
            <th className={`${TH} text-center`}>Hình thức</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => (
            <tr key={item.id} className="break-inside-avoid">
              <td className={`${TD} text-center`}>{i + 1}</td>
              <td className={TD}>{item.vaccineName}</td>
              <td className={`${TD} font-semibold`}>{item.product.name}</td>
              <td className={TD}>{item.product.manufacturerCode ? productNames.manufacturerName(item.product.manufacturerCode) : '—'}</td>
              <td className={TD}>{item.product.countryOfOrigin ? productNames.countryName(item.product.countryOfOrigin) : '—'}</td>
              <td className={`${TD} text-center`}>{`${item.doseNo}/${item.doseCount}`}</td>
              <td className={`${TD} text-center font-semibold`}>{item.kind === 'PACK' ? 'Trong gói' : 'Tiêm lẻ'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-3 break-inside-avoid rounded border border-slate-500 px-3 py-2 text-[12.5px] leading-relaxed">
        {notes.length > 0 && <>Ghi chú của bác sĩ: {notes.join('; ')}. </>}
        Thanh toán:{' '}
        {[
          ...[...packGroups.values()].map((g) => `${g.lines.join(', ')} trong gói "${g.name}" (${g.status === 'PAID' ? 'đã thanh toán khi mua gói' : 'chờ thanh toán gói ở quầy Thu ngân'})`),
          ...(singles.length > 0 ? [`${singles.join(', ')} (thu ở quầy Thu ngân)`] : []),
        ].join('; ')}
        .
        <br />
        Điều dưỡng chỉ tiêm đúng sản phẩm, hãng và nước sản xuất ghi trên phiếu; đối chiếu lô trước khi tiêm.
      </p>
      {barcode && (
        <div className="mt-3 break-inside-avoid">
          <Code128Barcode value={barcode} className="h-10 w-56 text-black" title={`Mã vạch ${order.orderNo}`} />
          <p className="mt-0.5 text-[11.5px]">{order.orderNo}</p>
        </div>
      )}
    </PrintDocument>
  );
}
