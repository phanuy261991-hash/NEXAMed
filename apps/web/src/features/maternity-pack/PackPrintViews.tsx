import type { MaternityPackBuyer, MaternityPackEpisode } from '@nexamed/shared';
import { formatVnd } from '../../shared/format/currency';
import { formatDobDisplay } from '../../shared/format/date';
import { PrintDocument } from '../../shared/print/PrintDocument';
import { alignClass, type CellAlign } from '../../shared/ui/table-style';
import { formatDay } from '../care-episode/pregnancy-view';
import { episodeText, type ServiceRow } from './maternity-pack-view';
import type { PackPrice } from './maternity-pack-sale-form';

const cell = (align: CellAlign = 'left') => `border border-slate-500 px-2 py-1 align-top ${alignClass(align)}`;
type PriceLines = Pick<PackPrice, 'subtotal' | 'basePrice' | 'discountPercent' | 'fixed' | 'extraPercent' | 'extraDiscountAmount' | 'total'>;

/** Các dòng cộng tiền của gói: dùng chung cho màn tư vấn và báo giá in. */
export function priceLines(p: PriceLines): { label: string; value: string; strong?: boolean }[] {
  return [
    { label: 'Cộng giá lẻ', value: formatVnd(p.subtotal) },
    ...(p.fixed ? [{ label: 'Giá cố định của gói mẫu', value: formatVnd(p.basePrice) }] : p.discountPercent > 0 ? [{ label: `Giảm theo gói mẫu ${p.discountPercent}%`, value: `-${formatVnd(p.subtotal - p.basePrice)}` }] : []),
    ...(p.extraDiscountAmount > 0 ? [{ label: `Giảm thêm ${p.extraPercent}%`, value: `-${formatVnd(p.extraDiscountAmount)}` }] : []),
    { label: 'Giá gói', value: formatVnd(p.total), strong: true },
  ];
}

interface PackSheet {
  packNo: string | null;
  packName: string;
  rows: ServiceRow[];
  staffName: string;
}
export type QuoteSheet = PackSheet & { buyer: Pick<MaternityPackBuyer, 'fullName' | 'patientCode' | 'phone'>; episode: MaternityPackEpisode | null; price: PriceLines };
export type FollowSheet = PackSheet & { buyer: Pick<MaternityPackBuyer, 'fullName' | 'dob' | 'phone'>; address: string; usableUntil: string; on: string };

function Line({ label, children }: { label: string; children: string }) {
  return (
    <p>
      {label}: <span className="font-semibold">{children || '...............'}</span>
    </p>
  );
}

function Rows({ head, rows }: { head: { label: string; align?: CellAlign }[]; rows: (string | number)[][] }) {
  return (
    <table className="mt-3 w-full border-collapse text-[13px]">
      <thead className="table-header-group">
        <tr>
          {head.map((h) => (
            <th key={h.label} scope="col" className={`${cell(h.align)} font-semibold`}>
              {h.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} className="break-inside-avoid">
            {row.map((value, j) => (
              <td key={j} className={`${cell(head[j]!.align)} tabular-nums`}>
                {value}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Báo giá đưa người mua xem trước khi chốt, in lại được khi gói đang chờ thu. */
export function PackQuotePrintView({ sheet }: { sheet: QuoteSheet }) {
  const e = sheet.episode;
  return (
    <PrintDocument documentType="REPORT" title="BÁO GIÁ GÓI THAI SẢN" fixedTitle subtitle={sheet.packNo && <p className="text-xs">Số: {sheet.packNo}</p>} signatures={[{ label: 'Người mua', name: sheet.buyer.fullName }, { label: 'Người tư vấn', name: sheet.staffName }]}>
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-[13px]">
        <div className="col-span-2">
          <Line label="Họ và tên">{sheet.buyer.fullName}</Line>
        </div>
        <Line label="Mã bệnh nhân">{sheet.buyer.patientCode}</Line>
        <Line label="Điện thoại">{sheet.buyer.phone ?? ''}</Line>
        <Line label="Tuổi thai">{e ? episodeText(e) : ''}</Line>
        <Line label="Ngày dự sinh">{e?.dueDate ? formatDay(e.dueDate) : ''}</Line>
        <div className="col-span-2">
          <Line label="Gói">{sheet.packName}</Line>
        </div>
      </div>
      <Rows
        head={[{ label: 'Dịch vụ' }, { label: 'Tuần thai' }, { label: 'Số lượt', align: 'center' }, { label: 'Đơn giá', align: 'right' }, { label: 'Thành tiền', align: 'right' }]}
        rows={sheet.rows.map((r) => [r.name, r.weeks, r.quantity, r.listPrice === null ? 'Chưa có giá' : formatVnd(r.listPrice), r.listPrice === null ? '' : formatVnd(r.listPrice * r.quantity)])}
      />
      <div className="ml-auto mt-3 w-80 break-inside-avoid text-[13px] leading-relaxed">
        {priceLines(sheet.price).map((l) => (
          <p key={l.label} className={`flex justify-between gap-4 ${l.strong ? 'text-[15px] font-semibold' : ''}`}>
            <span>{l.label}</span>
            <span className="tabular-nums">{l.value}</span>
          </p>
        ))}
      </div>
      <p className="mt-3 break-inside-avoid text-[13px] leading-relaxed">
        Gói dùng đến hết 6 tuần sau sinh, cho thai kỳ này. Thuốc, vắc-xin và dịch vụ ngoài bảng trên tính riêng. Khi huỷ gói, phần đã dùng tính theo giá đã giảm, phần còn lại được hoàn.
      </p>
    </PrintDocument>
  );
}

/** Phiếu người bệnh giữ: đã dùng, còn lại; không có tiền nên in được ở mọi chi nhánh. */
export function PackFollowPrintView({ sheet }: { sheet: FollowSheet }) {
  return (
    <PrintDocument documentType="REPORT" title="PHIẾU THEO DÕI GÓI THAI SẢN" fixedTitle subtitle={<p className="text-xs">Số: {sheet.packNo}</p>} signatures={[{ label: 'Người bệnh', name: sheet.buyer.fullName }, { label: 'Người lập phiếu', name: sheet.staffName }]}>
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-[13px]">
        <div className="col-span-2">
          <Line label="Họ và tên">{sheet.buyer.fullName}</Line>
        </div>
        <Line label="Ngày sinh">{formatDobDisplay(sheet.buyer.dob)}</Line>
        <Line label="Điện thoại">{sheet.buyer.phone ?? ''}</Line>
        <div className="col-span-2 space-y-1">
          <Line label="Địa chỉ">{sheet.address}</Line>
          <Line label="Gói">{sheet.packName}</Line>
          <Line label="Dùng đến">{sheet.usableUntil}</Line>
        </div>
      </div>
      <Rows head={[{ label: 'Dịch vụ' }, { label: 'Tuần thai' }, { label: 'Đã dùng', align: 'center' }, { label: 'Còn lại', align: 'center' }]} rows={sheet.rows.map((r) => [r.name, r.weeks, r.used, r.quantity - r.used])} />
      <p className="mt-3 text-[13px]">Tính đến ngày {formatDay(sheet.on)}. Mang phiếu này khi đến khám.</p>
    </PrintDocument>
  );
}
