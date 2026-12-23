import { Trash } from '@phosphor-icons/react';
import type { ConsumptionRecordLine, DrugItemType } from '@nexamed/shared';
import { ITEM_TYPE_SHORT_LABEL } from '../drug/drug-item-type';
import { formatVnd } from '../../shared/format/currency';
import { formatDobDisplay } from '../../shared/format/date';
import { DataTable } from '../../shared/ui/DataTable';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { unitLabel, useUnitNameByCode } from '../drug/useUnitNameByCode';
import { removeDraftLine, updateDraftQuantity, type ConsumptionDraftLine } from './consumption-model';

function ItemTypeBadge({ itemType }: { itemType: DrugItemType }) {
  return <StatusBadge tone={itemType === 'MEDICINE' ? 'success' : 'info'}>{ITEM_TYPE_SHORT_LABEL[itemType]}</StatusBadge>;
}

const itemCell = (line: { drugName: string; drugCode: string }) => <TwoLineCell truncate={false} main={line.drugName} sub={line.drugCode} />;

/**
 * Bảng vật tư/thuốc ĐANG SOẠN (định mức hoặc vật tư đã dùng chưa lưu). `showLot` thêm cột Lô với chữ "Tự chọn theo hạn dùng" — lô do máy chủ chọn
 * lúc lưu (FEFO), người dùng không chọn tay. Số lượng luôn theo đơn vị CƠ SỞ của mặt hàng.
 */
export function ConsumptionDraftTable({
  lines,
  onChange,
  disabled,
  showLot,
  lotHint,
  emptyText,
  idPrefix,
}: {
  lines: ConsumptionDraftLine[];
  onChange: (lines: ConsumptionDraftLine[]) => void;
  disabled?: boolean;
  showLot?: boolean;
  /** Dòng nhỏ dưới chữ "Tự chọn theo hạn dùng" của cột Lô (ví dụ "trong Kho thủ thuật" khi chi nhánh có nhiều kho). */
  lotHint?: string;
  emptyText: string;
  /** Tiền tố id ô số lượng (nhiều bảng cùng trang). */
  idPrefix: string;
}) {
  const unitNameByCode = useUnitNameByCode();
  return (
    <DataTable
      entry
      minWidth={showLot ? 700 : 560}
      ariaLabel="Vật tư, thuốc đang soạn"
      rows={lines}
      getRowKey={(l) => l.drugId}
      empty={emptyText}
      columns={[
        { key: 'item', header: 'Vật tư / thuốc', cell: itemCell },
        { key: 'type', header: 'Loại', align: 'center', nowrap: true, cell: (l) => <ItemTypeBadge itemType={l.itemType} /> },
        ...(showLot ? [{ key: 'lot', header: 'Lô', cell: () => <TwoLineCell strong={false} truncate={false} main="Tự chọn theo hạn dùng" sub={lotHint} /> }] : []),
        {
          key: 'quantity',
          header: 'Số lượng',
          align: 'right',
          nowrap: true,
          cell: (l) => (
            <input
              id={`${idPrefix}-qty-${l.drugId}`}
              type="text"
              inputMode="numeric"
              aria-label={`Số lượng ${l.drugName}`}
              disabled={disabled}
              value={l.quantity}
              onChange={(e) => onChange(updateDraftQuantity(lines, l.drugId, e.target.value))}
              // Bảng này nằm trong form của màn chứa nó (vd. "Duyệt & trả kết quả"): Enter ở ô số lượng không được gửi form đó.
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.preventDefault();
              }}
              className="w-20 rounded-md border border-slate-300 px-2 py-1.5 text-right text-[15px] font-normal tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
            />
          ),
        },
        { key: 'unit', header: 'Đơn vị', align: 'center', nowrap: true, cell: (l) => (l.baseUnitCode ? unitLabel(unitNameByCode, l.baseUnitCode) : '—') },
        {
          key: 'actions',
          header: <span className="sr-only">Thao tác</span>,
          align: 'center',
          widthClassName: 'w-14',
          cell: (l) => !disabled && <RowActionButton icon={Trash} label={`Xoá ${l.drugName}`} tone="danger" onClick={() => onChange(removeDraftLine(lines, l.drugId))} />,
        },
      ]}
    />
  );
}

/**
 * Bảng vật tư/thuốc ĐÃ GHI (chỉ đọc): mỗi dòng một lô — "số lô · HSD". `showCost` (máy chủ chỉ trả giá vốn cho người có quyền xem báo cáo chi phí) thêm
 * cột "Giá vốn" (theo đơn vị cơ sở) và "Thành tiền" từng dòng, để người quản lý đối chiếu với dòng tổng và báo cáo; người ghi không thấy hai cột này.
 */
export function ConsumptionRecordTable({ lines, showCost }: { lines: ConsumptionRecordLine[]; showCost: boolean }) {
  const unitNameByCode = useUnitNameByCode();
  return (
    <DataTable
      minWidth={showCost ? 860 : 640}
      ariaLabel="Vật tư, thuốc đã ghi"
      rows={lines}
      getRowKey={(l) => `${l.drugId}-${l.batchNo ?? ''}-${lines.indexOf(l)}`}
      columns={[
        { key: 'item', header: 'Vật tư / thuốc', cell: itemCell },
        { key: 'type', header: 'Loại', align: 'center', nowrap: true, cell: (l) => <ItemTypeBadge itemType={l.itemType} /> },
        { key: 'lot', header: 'Lô · hạn dùng', nowrap: true, cell: (l) => (l.batchNo ? <TwoLineCell strong={false} main={l.batchNo} sub={l.expiryDate && `HSD ${formatDobDisplay(l.expiryDate.slice(0, 10))}`} /> : <span className="text-slate-600">Không theo lô</span>) },
        { key: 'quantity', header: 'Số lượng', align: 'right', nowrap: true, cell: (l) => <span className="font-semibold">{l.quantity}</span> },
        { key: 'unit', header: 'Đơn vị', align: 'center', nowrap: true, cell: (l) => (l.baseUnitCode ? unitLabel(unitNameByCode, l.baseUnitCode) : '—') },
        ...(showCost
          ? [
              { key: 'unitCost', header: 'Giá vốn', align: 'right' as const, nowrap: true, cell: (l: ConsumptionRecordLine) => (l.unitCost === null ? '—' : formatVnd(l.unitCost)) },
              { key: 'cost', header: 'Thành tiền', align: 'right' as const, nowrap: true, cell: (l: ConsumptionRecordLine) => <span className="font-semibold">{l.unitCost === null ? '—' : formatVnd(l.unitCost * l.quantity)}</span> },
            ]
          : []),
      ]}
    />
  );
}
