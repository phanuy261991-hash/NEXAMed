import type { GetVaccinationBookResponse } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';
import { formatDateTimeVn, splitDateTimeVn } from '../../shared/format/time';
import { PrintDocument } from '../../shared/print/PrintDocument';
import { GENDER_LABEL } from '../patient/patient-form.utils';
import type { ProductNameLookup } from '../vaccine/useProductNameLookup';
import { bookPlaceText } from './vaccination-record-format';

const TH = 'border border-slate-500 px-1.5 py-1 text-left font-semibold';
const TD = 'border border-slate-500 px-1.5 py-1 align-top';

/**
 * Bản in 5 "Sổ tiêm chủng cá nhân" (docs/DECISIONS.md #341 lát 4c): mọi mũi đã ghi (cũ trước), sản phẩm + hãng + nước SX, lô, nơi tiêm; dòng "Mũi kế tiếp gợi ý". Khổ
 * "Báo cáo" (REPORT), tiêu đề cố định.
 */
export function VaccinationBookPrintView({ book, productNames, multiBranch, printedAt }: { book: GetVaccinationBookResponse; productNames: ProductNameLookup; multiBranch: boolean; printedAt: string }) {
  const p = book.patient;
  const records = [...book.records].reverse();
  const next = book.nextDoses.filter((d) => d.status !== 'LATER');
  return (
    <PrintDocument
      documentType="REPORT"
      title="SỔ TIÊM CHỦNG CÁ NHÂN"
      fixedTitle
      signatures={[{ label: 'Bác sĩ / người thực hiện' }]}
      signatureDateText={`In ngày ${formatDateTimeVn(printedAt)}`}
    >
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 rounded border border-slate-500 px-3 py-2 text-[13px]">
        <p>
          Họ tên: <span className="font-semibold">{p.fullName}</span>
        </p>
        <p>Mã BN: {p.patientCode}</p>
        <p>
          Ngày sinh: {p.dob ? formatDobDisplay(p.dob) : '—'}
          {p.gender ? ` (${GENDER_LABEL[p.gender] ?? p.gender})` : ''}
        </p>
        <p>Người giám hộ: {p.guardianName ?? '—'}</p>
      </div>

      <table className="mt-3 w-full border-collapse text-[12.5px]">
        <thead>
          <tr className="bg-slate-100">
            <th className={`${TH} w-24`}>Ngày</th>
            <th className={TH}>Vắc-xin · sản phẩm (hãng, nước SX)</th>
            <th className={`${TH} w-14 text-center`}>Mũi</th>
            <th className={`${TH} w-28`}>Lô</th>
            <th className={TH}>Nơi tiêm</th>
          </tr>
        </thead>
        <tbody>
          {records.length === 0 && (
            <tr>
              <td className={`${TD} text-center`} colSpan={5}>
                Chưa có mũi tiêm nào.
              </td>
            </tr>
          )}
          {records.map((r) => {
            const product = r.product
              ? [r.product.name, [r.product.manufacturerCode ? productNames.manufacturerName(r.product.manufacturerCode) : null, r.product.countryOfOrigin ? productNames.countryName(r.product.countryOfOrigin) : null].filter(Boolean).join(', ')]
                  .filter(Boolean)
                  .join(' · ')
              : null;
            return (
              <tr key={r.id} className="break-inside-avoid">
                <td className={TD}>{splitDateTimeVn(r.administeredAt).date}</td>
                <td className={TD}>
                  <span className="font-semibold">{r.vaccineName}</span>
                  {product ? ` · ${product}` : ''}
                </td>
                <td className={`${TD} text-center`}>{`${r.doseNo}/${r.doseCount}`}</td>
                <td className={TD}>{r.batchNo ?? '—'}</td>
                <td className={TD}>{bookPlaceText(r, multiBranch)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <p className="mt-3 break-inside-avoid text-[12.5px]">
        Mũi kế tiếp gợi ý: {next.length === 0 ? 'không có' : next.map((d) => `${d.vaccineName} mũi ${d.doseNo} từ ${formatDobDisplay(d.fromDate)}`).join('; ')}.
      </p>
    </PrintDocument>
  );
}
