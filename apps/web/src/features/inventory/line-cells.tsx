import { CaretDown, CaretRight, Plus, Trash } from '@phosphor-icons/react';
import { entryCellClass } from '../../shared/ui/table-style';

/** Dòng phụ "Lô … · HSD …" của dòng hàng trong các phiếu kho. */
export function batchText(line: { isBatchManaged: boolean; batchNo?: string | null; expiryDate?: string | null }): string {
  if (!line.isBatchManaged) return 'Không quản lý lô';
  return [`Lô ${line.batchNo || '—'}`, line.expiryDate ? `HSD ${line.expiryDate.split('-').reverse().join('/')}` : null].filter(Boolean).join(' · ');
}

/** Nút xoá một dòng hàng khỏi phiếu đang soạn. */
export function RemoveLineButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Xoá dòng ${name}`} className="text-slate-400 hover:text-rose-600">
      <Trash size={16} weight="bold" aria-hidden="true" />
    </button>
  );
}

/** Dòng tên thuốc gộp các lô của cùng một mặt hàng (Phiếu nhập, Phiếu kiểm kê): thu gọn/xổ ra khi có từ 2 lô, nút thêm lô ở cột cuối. */
export function DrugGroupRow({
  name,
  code,
  batchCount,
  collapsed,
  onToggle,
  colSpan,
  editable,
  onAddBatch,
  addLabel,
}: {
  name: string;
  code: string;
  batchCount: number;
  collapsed: boolean;
  onToggle: () => void;
  /** Số cột mà ô tên trải qua (không kể cột nút cuối khi đang soạn). */
  colSpan: number;
  editable: boolean;
  /** Không truyền khi mặt hàng không quản lý lô. */
  onAddBatch?: () => void;
  addLabel: string;
}) {
  return (
    <tr className="border-b border-slate-200 bg-slate-50">
      <td colSpan={colSpan} className={entryCellClass('left')}>
        <div className="flex min-w-0 items-center gap-1.5 font-semibold text-slate-900" title={name}>
          {batchCount > 1 && (
            <button type="button" onClick={onToggle} aria-label={collapsed ? `Xổ ra ${name}` : `Thu gọn ${name}`} aria-expanded={!collapsed} className="flex-shrink-0 text-slate-400 hover:text-slate-700">
              {collapsed ? <CaretRight size={13} weight="bold" aria-hidden="true" /> : <CaretDown size={13} weight="bold" aria-hidden="true" />}
            </button>
          )}
          <span className="truncate">
            {name} <span className="text-[13px] font-medium text-slate-600">({code})</span>
          </span>
          {batchCount > 1 && <span className="flex-shrink-0 text-[13px] font-semibold text-blue-600">· {batchCount} lô</span>}
        </div>
      </td>
      {editable && (
        <td className={entryCellClass('center')}>
          {onAddBatch && (
            <button type="button" onClick={onAddBatch} aria-label={`${addLabel} cho ${name}`} title={addLabel} className="rounded-full p-1 text-blue-600 hover:bg-blue-50">
              <Plus size={15} weight="bold" aria-hidden="true" />
            </button>
          )}
        </td>
      )}
    </tr>
  );
}
