import type { DataTableColumn } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import type { IngredientDoseRuleItem } from '@nexamed/shared';
import { ruleAge, ruleDose, ruleInterval, ruleMax, ruleWeight } from './ingredient-dose-view';

export function DoseCell({ rule }: { rule: Parameters<typeof ruleDose>[0] }) {
  return rule.kind === 'CONTRAINDICATED' ? <StatusBadge tone="danger">Không dùng</StatusBadge> : <>{ruleDose(rule)}</>;
}

/** Tuổi, Liều, Tối đa, Cách ít nhất: dùng ở danh mục, hộp duyệt và hộp xem quy tắc của một hoạt chất. */
export const RULE_COLUMNS: DataTableColumn<IngredientDoseRuleItem>[] = [
  {
    key: 'age',
    header: 'Tuổi',
    cell: (r) => (
      <>
        {ruleAge(r)}
        {ruleWeight(r) && <span className="block text-[13px] text-slate-600">{ruleWeight(r)}</span>}
      </>
    ),
  },
  { key: 'dose', header: 'Liều', cell: (r) => <DoseCell rule={r} /> },
  { key: 'max', header: 'Tối đa', cell: ruleMax },
  { key: 'interval', header: 'Cách ít nhất', nowrap: true, cell: ruleInterval },
];
