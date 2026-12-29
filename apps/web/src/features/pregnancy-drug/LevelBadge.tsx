import type { PregnancyDrugRuleItem } from '@nexamed/shared';
import type { DataTableColumn } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { LEVEL_LABEL, RULE_STAGES, type RuleLevel } from './pregnancy-drug-view';

export function LevelBadge({ level }: { level: RuleLevel }) {
  if (level === null) return <span className="text-slate-500">Không khai</span>;
  return <StatusBadge tone={level === 'CONTRAINDICATED' ? 'danger' : 'warning'}>{LEVEL_LABEL[level]}</StatusBadge>;
}

/** Bốn cột mức, dùng ở danh mục và hộp duyệt. */
export const LEVEL_COLUMNS: DataTableColumn<PregnancyDrugRuleItem>[] = RULE_STAGES.map(({ key, label }) => ({
  key,
  header: label,
  align: 'center',
  nowrap: true,
  cell: (r) => (r[key] === null ? <span aria-label="Không khai">—</span> : <LevelBadge level={r[key]} />),
}));
