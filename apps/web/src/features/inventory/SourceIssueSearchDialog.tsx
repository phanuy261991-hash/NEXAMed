import { useState, type FormEvent } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import type { ReturnableIssueLine } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';
import { toVnDateAndTime } from '../../shared/format/time';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { Button } from '../../shared/ui/Button';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, bodyCellClass, bodyRowClass, headCellClass } from '../../shared/ui/table-style';
import { unitLabel, useUnitNameByCode } from '../drug/useUnitNameByCode';
import { useReturnableIssueLinesQuery } from './inventory.queries';
import { issueLineKey, issueLotText, returnedFromText, sourceIssueText, toggleIssueLine } from './source-issue-lines';

/** Tìm phiếu xuất gốc cho phiếu nhập hoàn trả: đi từ thuốc, lô hoặc nơi nhận, không cần nhớ mã phiếu (docs/DECISIONS.md #358). */
export function SourceIssueSearchDialog({
  warehouseId,
  warehouseName,
  excludeReceiptId,
  currentIssueId,
  onPick,
  onClose,
}: {
  warehouseId: string;
  warehouseName: string;
  /** Phiếu đang sửa: số lượng của chính nó không tính là đã trả. */
  excludeReceiptId?: string;
  /** Phiếu xuất đang gắn; chọn phiếu khác thì các dòng lấy từ phiếu này được thay. */
  currentIssueId: string;
  onPick: (lines: ReturnableIssueLine[]) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ReturnableIssueLine[]>([]);
  const q = useDebouncedValue(search.trim(), 300);
  const linesQuery = useReturnableIssueLinesQuery({ warehouseId, q: q || undefined, excludeReceiptId, limit: 50 });
  const unitNameByCode = useUnitNameByCode();
  const items = linesQuery.data?.items ?? [];
  // Bảng đang hiện kết quả của từ khoá trước.
  const refreshing = q !== search.trim() || linesQuery.isPlaceholderData;
  const selectedKeys = new Set(selected.map(issueLineKey));
  const chosen = selected[0];

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (selected.length > 0) onPick(selected);
  }

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Tìm phiếu xuất gốc" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <form onSubmit={handleSubmit} className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-lg bg-white p-6 shadow-xl">
        <ModalHeader icon={MagnifyingGlass} title="Tìm phiếu xuất gốc" description={`Hàng đã xuất từ ${warehouseName} còn trả lại được`} onClose={onClose} />
        <input
          type="search"
          autoFocus
          maxLength={100}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Tìm phiếu xuất gốc"
          placeholder="Tên thuốc, số lô, khoa, người bệnh, mã phiếu"
          className="mb-3 w-full flex-none rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-900 placeholder:font-normal focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        />

        <div className="scroll-hover h-[420px] min-h-0 overflow-auto">
          {linesQuery.isPending ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-11 w-full" />
              ))}
            </div>
          ) : linesQuery.isError ? (
            <ListLoadError error={linesQuery.error} fallbackMessage="Không tải được phiếu xuất, vui lòng thử lại." onRetry={() => void linesQuery.refetch()} />
          ) : items.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-500">{q ? `Không có hàng nào khớp "${q}" đã xuất từ kho này mà còn trả được.` : 'Kho này chưa có phiếu xuất nào còn trả được.'}</p>
          ) : (
            <div aria-busy={refreshing} className={`${TABLE_FRAME_CLASS} ${refreshing ? 'opacity-60' : ''}`}>
              <table className="w-full min-w-[760px] border-collapse text-sm" aria-label="Phiếu xuất còn trả được">
                <thead>
                  <tr className={TABLE_HEAD_ROW_CLASS}>
                    <th scope="col" className={headCellClass('center', 'w-12')}><span className="sr-only">Chọn</span></th>
                    <th scope="col" className={headCellClass('center', 'w-32')}>Ngày xuất</th>
                    <th scope="col" className={headCellClass('left', 'w-[28%]')}>Trả từ</th>
                    <th scope="col" className={headCellClass('left')}>Thuốc · Lô</th>
                    <th scope="col" className={headCellClass('right', 'w-28')}>Đã xuất</th>
                    <th scope="col" className={headCellClass('right', 'w-36')}>Còn trả được</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((l) => {
                    const key = issueLineKey(l);
                    const toggle = () => setSelected((prev) => toggleIssueLine(prev, l));
                    return (
                      <tr key={key} onClick={toggle} className={bodyRowClass({ selected: selectedKeys.has(key), clickable: true })}>
                        <td className={bodyCellClass('center')}>
                          <SelectionCheckbox checked={selectedKeys.has(key)} onChange={toggle} ariaLabel={`Chọn ${l.drugName} ${issueLotText(l)} của phiếu ${l.issueNo}`} />
                        </td>
                        <td className={bodyCellClass('center', 'tabular-nums text-slate-900')}>{formatDobDisplay(toVnDateAndTime(l.occurredAt).date)}</td>
                        <td className={bodyCellClass('left')}>
                          <div className="font-medium text-slate-900">{returnedFromText(l)}</div>
                          <div className="text-xs text-slate-500">{[l.issueNo, l.patientCode, l.issueType === 'SERVICE_CONSUMPTION' && 'Dùng theo dịch vụ'].filter(Boolean).join(' · ')}</div>
                        </td>
                        <td className={bodyCellClass('left')}>
                          <div className="font-medium text-slate-900">{l.drugName}</div>
                          <div className="text-xs text-slate-500">{issueLotText(l)}</div>
                        </td>
                        <td className={bodyCellClass('right', 'text-slate-900')}>{l.issuedQuantity}</td>
                        <td className={bodyCellClass('right', 'font-semibold text-slate-900')}>
                          {l.returnableQuantity} {l.baseUnitCode && <span className="font-normal text-slate-500">{unitLabel(unitNameByCode, l.baseUnitCode)}</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {linesQuery.data?.hasMore && <p className="px-1 py-2 text-xs text-slate-500">Còn phiếu cũ hơn. Gõ thêm tên thuốc, số lô hoặc khoa để thu hẹp.</p>}
        </div>

        <div className="mt-4 flex flex-none items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <p className="min-w-0 text-sm text-slate-600" role="status">
            {chosen ? (
              <>
                Đã chọn {selected.length} dòng của <span className="font-semibold text-slate-900">{sourceIssueText(chosen)}</span>
                {currentIssueId && currentIssueId !== chosen.issueId && <span className="block text-amber-800">Các dòng lấy từ phiếu xuất cũ sẽ được thay.</span>}
              </>
            ) : (
              'Chọn được nhiều dòng của cùng một phiếu xuất.'
            )}
          </p>
          <div className="flex flex-none gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>Huỷ</Button>
            <Button type="submit" disabled={selected.length === 0}>Đưa vào phiếu</Button>
          </div>
        </div>
      </form>
    </div>
  );
}
