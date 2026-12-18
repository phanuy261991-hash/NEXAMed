import type { VaccinationConfirmation, VaccinationReaction } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';
import { formatDateTimeVn, splitDateTimeVn } from '../../shared/format/time';
import { PrintDocument } from '../../shared/print/PrintDocument';
import { GENDER_LABEL } from '../patient/patient-form.utils';
import { VACCINATION_REACTION_LABELS, VACCINATION_SITE_LABELS } from '../vaccination-queue/vaccination-labels';
import type { ProductNameLookup } from '../vaccine/useProductNameLookup';
import { observedMinutes } from './vaccination-record-format';

const TH = 'border border-slate-500 px-1.5 py-1 text-left font-semibold';
const TD = 'border border-slate-500 px-1.5 py-1 align-top';
const REACTIONS: VaccinationReaction[] = ['NORMAL', 'MILD', 'SEVERE'];

/**
 * Bản in M "Phiếu xác nhận sau tiêm chủng" (docs/DECISIONS.md #341 lát 4c): mũi vừa tiêm (sản phẩm, hãng, nước SX, lô, HSD, vị trí), thời gian theo dõi thực tế (ghi "về trước
 * giờ" kèm lý do), tình trạng sau tiêm, dặn dò chung + riêng vắc-xin, chữ ký người nhà và điều dưỡng. Khổ "Báo cáo" (REPORT), tiêu đề cố định.
 */
export function VaccinationConfirmPrintView({ data, productNames, printedAt }: { data: VaccinationConfirmation; productNames: ProductNameLookup; printedAt: string }) {
  const obs = data.observation;
  const minutes = observedMinutes(data.administeredAt, obs.observedAt);
  const site = data.siteCode === 'OTHER' && data.siteNote ? data.siteNote : VACCINATION_SITE_LABELS[data.siteCode];
  const product = [data.product.name, data.product.manufacturerCode ? productNames.manufacturerName(data.product.manufacturerCode) : null, data.product.countryOfOrigin ? productNames.countryName(data.product.countryOfOrigin) : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <PrintDocument
      documentType="REPORT"
      title="PHIẾU XÁC NHẬN SAU TIÊM CHỦNG"
      fixedTitle
      signatures={[{ label: 'Người nhà / người giám hộ' }, { label: 'Điều dưỡng thực hiện', name: data.nurseName || null }]}
      signatureDateText={`In ngày ${formatDateTimeVn(printedAt)}`}
    >
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 rounded border border-slate-500 px-3 py-2 text-[13px]">
        <p>
          Họ tên: <span className="font-semibold">{data.patient.fullName}</span>
        </p>
        <p>Mã BN: {data.patient.patientCode}</p>
        <p>
          Ngày sinh: {data.patient.dob ? formatDobDisplay(data.patient.dob) : '—'}
          {data.patient.gender ? ` (${GENDER_LABEL[data.patient.gender] ?? data.patient.gender})` : ''}
        </p>
        <p>Số phiếu: {obs.confirmNo}</p>
        <p>
          {data.roomName}
          {data.stationName ? ` · ${data.stationName}` : ''}
          {data.branchName ? ` — ${data.branchName}` : ''}
        </p>
        <p>Điều dưỡng: {data.nurseName}</p>
      </div>

      <table className="mt-3 w-full border-collapse text-[12.5px]">
        <thead>
          <tr className="bg-slate-100">
            <th className={TH}>Vắc-xin</th>
            <th className={TH}>Sản phẩm (hãng · nước SX)</th>
            <th className={`${TH} text-center`}>Mũi</th>
            <th className={TH}>Lô · HSD</th>
            <th className={`${TH} text-center`}>Giờ tiêm</th>
            <th className={TH}>Vị trí</th>
            <th className={`${TH} text-center`}>Hình thức</th>
          </tr>
        </thead>
        <tbody>
          <tr className="break-inside-avoid">
            <td className={TD}>{data.vaccineName}</td>
            <td className={`${TD} font-semibold`}>{product}</td>
            <td className={`${TD} text-center`}>{`${data.doseNo}/${data.doseCount}`}</td>
            <td className={TD}>
              {data.batchNo}
              {data.expiryDate ? ` · ${formatDobDisplay(data.expiryDate)}` : ''}
            </td>
            <td className={`${TD} text-center`}>{splitDateTimeVn(data.administeredAt).time}</td>
            <td className={TD}>{site}</td>
            <td className={`${TD} text-center font-semibold`}>{data.kind === 'PACK' ? 'Trong gói' : 'Tiêm lẻ'}</td>
          </tr>
        </tbody>
      </table>

      <div className="mt-3 break-inside-avoid rounded border border-slate-500 px-3 py-2 text-[12.5px] leading-relaxed">
        <p>
          Theo dõi sau tiêm: {splitDateTimeVn(data.administeredAt).time} – {splitDateTimeVn(obs.observedAt).time} ({minutes} phút)
          {obs.earlyLeaveReason ? `, về trước ${data.observationMinutes} phút quy định — lý do: ${obs.earlyLeaveReason}` : ''}
        </p>
        <p>
          Tình trạng sau tiêm:{' '}
          {REACTIONS.map((r) => (
            <span key={r} className="mr-3">
              {r === obs.reaction ? '☑' : '☐'} {VACCINATION_REACTION_LABELS[r]}
            </span>
          ))}
        </p>
        {obs.reactionNote && <p>Mô tả: {obs.reactionNote}</p>}
      </div>

      <div className="mt-3 break-inside-avoid rounded border border-slate-500 px-3 py-2 text-[12.5px] leading-relaxed">
        <p className="font-semibold">Dặn dò sau tiêm:</p>
        {data.advice.map((a, i) => (
          <p key={i} className="whitespace-pre-line">
            {a}
          </p>
        ))}
        <p className="mt-2 italic">Tôi đã được thông báo về mũi tiêm, đã ở lại theo dõi đủ thời gian quy định và xác nhận kết quả sau tiêm như trên.</p>
      </div>
    </PrintDocument>
  );
}
