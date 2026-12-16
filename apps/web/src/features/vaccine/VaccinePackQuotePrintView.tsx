import type { PatientGender } from '@nexamed/shared';
import { formatVnd, formatVndPlain } from '../../shared/format/currency';
import { formatDobDisplay } from '../../shared/format/date';
import { formatDateTimeVn } from '../../shared/format/time';
import { PrintDocument } from '../../shared/print/PrintDocument';
import { GENDER_LABEL } from '../patient/patient-form.utils';

export interface QuoteRow {
  vaccineName: string;
  productName: string;
  manufacturer: string;
  country: string;
  doseLabel: string;
  plannedDate: string | null;
  unitPrice: number | null;
}

/** Dữ liệu bản in "Danh sách gói tiêm chủng đã chốt" — dựng từ form đang tư vấn hoặc từ một gói đã lưu. */
export interface QuoteData {
  packNo: string | null;
  buyerName: string;
  patientCode: string | null;
  dob: string;
  gender: PatientGender;
  weightText: string | null;
  packName: string;
  isCustomized: boolean;
  sellerName: string;
  rows: QuoteRow[];
  subtotal: number;
  /** "Chiết khấu 5%" hoặc "Giá cố định của gói" — `null` = không có dòng chiết khấu. */
  discountLabel: string | null;
  discountAmount: number;
  extraPercent: number;
  extraAmount: number;
  total: number;
  validityMonths: number;
}

const TH = 'border border-slate-500 px-1.5 py-1 text-left font-semibold';
const TD = 'border border-slate-500 px-1.5 py-1 align-top';

/**
 * Bản in L (docs/DECISIONS.md #341 lát 3b mục 5a): đưa người mua xem trước khi chốt, hoặc in lại gói đang chờ thu / đã bán. Chỉ hiện khi in (`PrintDocument` mặc định ẩn trên màn hình).
 * Chứng từ dùng khổ của "Báo cáo" (REPORT) với tiêu đề cố định.
 */
export function VaccinePackQuotePrintView({ data, printedAt }: { data: QuoteData; printedAt: string }) {
  return (
    <PrintDocument
      documentType="REPORT"
      title="DANH SÁCH GÓI TIÊM CHỦNG ĐÃ CHỐT"
      fixedTitle
      signatures={[{ label: 'Người tư vấn' }, { label: 'Người mua gói' }]}
      signatureDateText={`In ngày ${formatDateTimeVn(printedAt)}`}
    >
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 rounded border border-slate-500 px-3 py-2 text-[13px]">
        <p>
          Họ tên: <span className="font-semibold">{data.buyerName}</span>
        </p>
        <p>Mã BN: {data.patientCode ?? 'Chưa có (tạo khi chốt gói)'}</p>
        <p>
          Ngày sinh: {formatDobDisplay(data.dob)} ({GENDER_LABEL[data.gender] ?? data.gender}){data.weightText ? ` · ${data.weightText}` : ''}
        </p>
        <p>Số phiếu: {data.packNo ?? 'Chưa lưu'}</p>
        <p>
          Gói: <span className="font-semibold">{data.packName}{data.isCustomized ? ' (riêng)' : ''}</span>
        </p>
        <p>Người tư vấn: {data.sellerName}</p>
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
            <th className={`${TH} text-center`}>Lịch dự kiến</th>
            <th className={`${TH} text-right`}>Đơn giá</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((r, i) => (
            <tr key={i} className="break-inside-avoid">
              <td className={`${TD} text-center`}>{i + 1}</td>
              <td className={TD}>{r.vaccineName}</td>
              <td className={`${TD} font-semibold`}>{r.productName || 'Chưa chọn'}</td>
              <td className={TD}>{r.manufacturer}</td>
              <td className={TD}>{r.country}</td>
              <td className={`${TD} text-center`}>{r.doseLabel}</td>
              <td className={`${TD} text-center`}>{r.plannedDate ? formatDobDisplay(r.plannedDate) : '—'}</td>
              <td className={`${TD} text-right tabular-nums`}>{r.unitPrice === null ? '—' : formatVndPlain(r.unitPrice)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="ml-auto mt-3 w-80 break-inside-avoid text-[13px] leading-relaxed">
        <p className="flex justify-between">
          <span>Tổng đơn giá</span>
          <span className="tabular-nums">{formatVnd(data.subtotal)}</span>
        </p>
        {data.discountLabel && (
          <p className="flex justify-between">
            <span>{data.discountLabel}</span>
            <span className="tabular-nums">− {formatVnd(data.discountAmount)}</span>
          </p>
        )}
        {data.extraAmount > 0 && (
          <p className="flex justify-between">
            <span>Hạ thêm {data.extraPercent}%</span>
            <span className="tabular-nums">− {formatVnd(data.extraAmount)}</span>
          </p>
        )}
        <p className="mt-0.5 flex justify-between border-t border-slate-500 pt-0.5 text-[15px] font-semibold">
          <span>Giá gói cần thanh toán</span>
          <span className="tabular-nums">{formatVnd(data.total)}</span>
        </p>
      </div>

      <p className="mt-3 break-inside-avoid rounded border border-slate-500 px-3 py-2 text-[12.5px] leading-relaxed">
        Ngày tiêm dự kiến chỉ để tham khảo; lịch hẹn chính thức được xếp sau khi thanh toán và có thể đổi theo tình trạng sức khoẻ của trẻ. Vui lòng thanh toán tại quầy Thu ngân. Gói có hạn dùng{' '}
        {data.validityMonths} tháng kể từ ngày thanh toán. Gói chưa tiêm mũi nào được hoàn toàn bộ; đã tiêm từ 1 mũi thì các mũi còn lại chỉ bảo lưu đến hết hạn, không hoàn tiền.
      </p>
    </PrintDocument>
  );
}
