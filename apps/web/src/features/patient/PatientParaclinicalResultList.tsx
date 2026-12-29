import { useEffect, useRef } from 'react';
import { Eye, Printer, Stethoscope } from '@phosphor-icons/react';
import type { PatientParaclinicalResultRow } from '@nexamed/shared';
import { formatClockTime } from '../../shared/format/time';
import { PrintButton } from '../../shared/print/PrintButton';
import { EmptyState } from '../../shared/ui/EmptyState';
import { FlagArrow } from '../../shared/ui/FlagArrow';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TABLE_BODY_ROW_CLASS, TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, bodyCellClass, headCellClass, type CellAlign } from '../../shared/ui/table-style';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { lookupStatusBadge } from '../clinical-order/clinical-order-book-labels';
import { formatDateStringVi, toVietnamDateString } from '../encounter/follow-up-date';
import { RESTRICTED_INFO_NOTICE } from '../obgyn-history/obgyn-history-view';
import type { ParaclinicalGroup } from '../paraclinical-result/paraclinical-group';

interface ColumnDef {
  key: string;
  label: string;
  width: number;
  align: CellAlign;
  sticky?: 'right';
}

/** Sáu cột vừa màn 1280: chi nhánh nằm dưới tên dịch vụ, bác sĩ chỉ định và người duyệt chung một ô (ui-guidelines 9f). */
const LAB_COLUMNS: ColumnDef[] = [
  { key: 'date', label: 'Ngày · Mã phiếu', width: 146, align: 'left' },
  { key: 'service', label: 'Dịch vụ', width: 208, align: 'left' },
  { key: 'abnormal', label: 'Chỉ số bất thường', width: 230, align: 'left' },
  { key: 'people', label: 'Chỉ định · Duyệt', width: 170, align: 'left' },
  { key: 'status', label: 'Trạng thái', width: 126, align: 'center' },
  { key: 'action', label: 'Thao tác', width: 104, align: 'right', sticky: 'right' },
];

const IMAGING_COLUMNS: ColumnDef[] = [
  { key: 'date', label: 'Ngày · Mã phiếu', width: 146, align: 'left' },
  { key: 'service', label: 'Dịch vụ', width: 208, align: 'left' },
  { key: 'conclusion', label: 'Kết luận · Ảnh', width: 230, align: 'left' },
  { key: 'people', label: 'Chỉ định · Duyệt', width: 170, align: 'left' },
  { key: 'status', label: 'Trạng thái', width: 126, align: 'center' },
  { key: 'action', label: 'Thao tác', width: 104, align: 'right', sticky: 'right' },
];

const DASH = <span className="text-slate-400">—</span>;

/**
 * Bảng "Danh sách kết quả" của tab Kết quả cận lâm sàng (docs/DECISIONS.md #234, mockup đã duyệt): mỗi dòng một dịch vụ đã duyệt, mới nhất ở trên, cuộn xuống tự tải thêm, tiêu đề
 * dính trên, cột Thao tác dính phải. Dòng của chi nhánh khác nền xanh nhạt (như tab Lịch sử khám). Chỉ hiển thị — dữ liệu và thao tác do nơi gọi truyền vào.
 */
export function PatientParaclinicalResultList({
  group,
  rows,
  multiBranch,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  onView,
  onPrint,
  filtered,
}: {
  group: ParaclinicalGroup;
  rows: PatientParaclinicalResultRow[];
  multiBranch: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onLoadMore: () => void;
  onView: (row: PatientParaclinicalResultRow) => void;
  onPrint: (row: PatientParaclinicalResultRow) => void;
  /** Đang có bộ lọc → thông báo rỗng khác nhau. */
  filtered: boolean;
}) {
  const columns = group === 'lab' ? LAB_COLUMNS : IMAGING_COLUMNS;
  const minWidth = columns.reduce((sum, c) => sum + c.width, 0);

  // Cuộn tới đâu tự tải thêm tới đó: phần tử đệm cuối bảng, quan sát trong chính khung cuộn.
  const scrollRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = scrollRef.current;
    const sentinel = sentinelRef.current;
    if (!root || !sentinel || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting) && !isFetchingNextPage) onLoadMore();
      },
      { root, rootMargin: '120px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, onLoadMore, rows.length]);

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={Stethoscope}
        title={filtered ? 'Không có kết quả nào khớp bộ lọc' : 'Bệnh nhân chưa có kết quả đã duyệt'}
        description={filtered ? 'Thử bỏ bớt bộ lọc hoặc đổi khoảng thời gian.' : 'Kết quả hiện ở đây sau khi được duyệt và trả cho bệnh nhân.'}
      />
    );
  }

  return (
    <div className={TABLE_FRAME_CLASS}>
      <div ref={scrollRef} className="scroll-hover max-h-[460px] overflow-auto">
        <table className="border-collapse text-sm" aria-label="Danh sách kết quả" style={{ minWidth, width: '100%', tableLayout: 'fixed' }}>
          <colgroup>
            {columns.map((c) => (
              <col key={c.key} style={{ width: c.width }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-10">
            <tr className={TABLE_HEAD_ROW_CLASS}>
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={headCellClass(c.align, c.sticky ? 'sticky right-0 z-20 bg-slate-100' : undefined)}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              // Kết quả ở chi nhánh khác: nền xanh nhạt; ô dính cột phải đổi nền theo để không lộ khối trắng khi cuộn ngang.
              <tr key={row.itemId} className={`group ${TABLE_BODY_ROW_CLASS} hover:bg-slate-50 ${row.isOtherBranch ? 'bg-blue-50' : ''}`}>
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={bodyCellClass(c.align, c.sticky ? `sticky right-0 z-[1] ${row.isOtherBranch ? 'bg-blue-50' : 'bg-white'} group-hover:bg-slate-50` : undefined)}
                  >
                    {renderCell(c.key, row, { group, multiBranch, onView, onPrint })}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {hasNextPage && (
          <div ref={sentinelRef} className="px-3 py-3 text-center text-xs font-medium text-slate-500">
            {isFetchingNextPage ? 'Đang tải thêm…' : ' '}
          </div>
        )}
      </div>
    </div>
  );
}

function renderCell(
  key: string,
  row: PatientParaclinicalResultRow,
  { group, multiBranch, onView, onPrint }: { group: ParaclinicalGroup; multiBranch: boolean; onView: (row: PatientParaclinicalResultRow) => void; onPrint: (row: PatientParaclinicalResultRow) => void },
) {
  switch (key) {
    case 'date':
      return (
        <>
          <div className="whitespace-nowrap font-semibold tabular-nums text-brand-teal">
            {formatDateStringVi(toVietnamDateString(row.signedAt))} <span className="font-medium text-slate-600">{formatClockTime(row.signedAt)}</span>
          </div>
          <div className="whitespace-nowrap text-[13px] tabular-nums text-slate-600">{row.orderNo}</div>
        </>
      );
    case 'service':
      return (
        <>
          <div className="line-clamp-2 font-semibold text-slate-900" title={row.serviceName}>
            {row.serviceName}
          </div>
          {(row.categoryName || row.partnerName) && (
            <div className="text-[13px] text-slate-600">
              {row.categoryName}
              {row.categoryName && row.partnerName && ' · '}
              {row.partnerName && `Đối tác ${row.partnerName}`}
            </div>
          )}
          {multiBranch && row.branchName && <div className={`text-[13px] ${row.isOtherBranch ? 'font-semibold text-blue-700' : 'text-slate-600'}`}>{row.branchName}</div>}
        </>
      );
    case 'abnormal':
      return row.abnormals.length > 0 || row.hasHidden ? (
        <div className="flex flex-wrap items-center gap-1">
          {row.abnormals.map((a, i) => (
            <span key={i} className={`inline-flex max-w-full items-center gap-1 rounded-xl px-2 py-0.5 leading-snug [overflow-wrap:anywhere] text-[11.5px] font-semibold text-white ${a.flag === 'LOW' ? 'bg-amber-500' : 'bg-rose-600'}`}>
              {a.label} {a.valueText.replace('.', ',')}
              {a.unit ? ` ${a.unit}` : ''} {a.flag === 'HIGH' ? <FlagArrow direction="up" size={10} /> : a.flag === 'LOW' ? <FlagArrow direction="down" size={10} /> : '!'}
            </span>
          ))}
          {row.hasHidden && <span className="text-xs font-semibold text-slate-600">{RESTRICTED_INFO_NOTICE}</span>}
        </div>
      ) : row.evaluatedCount > 0 ? (
        <span className="text-xs font-semibold text-emerald-600">Không có chỉ số bất thường</span>
      ) : (
        DASH
      );
    case 'conclusion':
      if (!row.conclusionText && row.imageCount === 0) return DASH;
      return (
        <>
          <div className="line-clamp-2 font-medium text-slate-700" title={row.conclusionText ?? undefined}>
            {row.conclusionText ?? '—'}
          </div>
          {row.imageCount > 0 && <div className="text-[13px] tabular-nums text-slate-600">{row.imageCount} ảnh</div>}
        </>
      );
    case 'people':
      return <TwoLineCell strong={false} main={row.doctorName ?? '—'} sub={row.signedByName ? `Duyệt: ${row.signedByName}` : undefined} />;
    case 'status': {
      const badge = lookupStatusBadge(row.status);
      return <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>;
    }
    case 'action':
      return (
        <div className="flex items-center justify-end gap-1.5">
          <RowActionButton icon={Eye} label="Xem kết quả" tone="primary" onClick={() => onView(row)} />
          <PrintButton
            documentType={group === 'lab' ? 'LAB_RESULT' : 'IMAGING_RESULT'}
            onPrint={() => onPrint(row)}
            renderTrigger={({ onClick, disabled }) => <RowActionButton icon={Printer} label="In kết quả" tone="neutral" onClick={onClick} disabled={disabled} />}
          />
        </div>
      );
    default:
      return null;
  }
}
