import { StatusBadge } from '../../shared/ui/StatusBadge';
import { isPendingRule, type CatalogRule } from './default-rule-view';

/** Ô tên quy tắc ở danh mục, kèm nhãn "Chờ duyệt" nếu quy tắc mặc định chưa duyệt. */
export function RuleNameCell({ rule, name }: { rule: Pick<CatalogRule, 'tier' | 'approval'>; name: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-2 font-semibold text-slate-900">
      {name}
      {isPendingRule(rule) && <StatusBadge tone="warning">Chờ duyệt</StatusBadge>}
    </span>
  );
}
