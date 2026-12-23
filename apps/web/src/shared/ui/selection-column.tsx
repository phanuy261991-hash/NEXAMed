import type { useRowSelection } from '../hooks/useRowSelection';
import type { DataTableColumn } from './DataTable';
import { SelectionCheckbox } from './SelectionCheckbox';

/** Cột ô chọn dòng đầu bảng `DataTable`, đi cùng `useRowSelection` + `SelectionToolbar`. */
export function selectionColumn<T>(selection: ReturnType<typeof useRowSelection>, getId: (row: T) => string, getLabel: (row: T) => string): DataTableColumn<T> {
  return {
    key: 'select',
    header: <SelectionCheckbox checked={selection.allLoadedSelected} indeterminate={selection.someLoadedSelected} onChange={selection.toggleAll} ariaLabel="Chọn tất cả" />,
    align: 'center',
    widthClassName: 'w-12',
    cell: (row) => <SelectionCheckbox checked={selection.isSelected(getId(row))} onChange={() => selection.toggle(getId(row))} ariaLabel={`Chọn ${getLabel(row)}`} />,
  };
}
