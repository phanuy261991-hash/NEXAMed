import { Scales } from '@phosphor-icons/react';
import type { IngredientDoseRuleItem } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { DataTable } from '../../shared/ui/DataTable';
import { DialogShell, InfoRow } from '../../shared/ui/InfoDialog';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { tierLabel } from '../default-rule/default-rule-view';
import { RuleOriginRows } from '../default-rule/RuleOriginRows';
import { ruleAge, ruleDose, ruleInterval, ruleMax, ruleName, ruleWeight } from './ingredient-dose-view';
import { RULE_COLUMNS } from './rule-columns';

/** Xem quy tắc. Hoạt chất có nhiều quy tắc theo tuổi (mở từ form thuốc) thì hiện dạng bảng. */
export function IngredientDoseViewDialog({ rules, onClose }: { rules: IngredientDoseRuleItem[]; onClose: () => void }) {
  const rule = rules[0];
  if (!rule) return null;
  const single = rules.length === 1;
  const weight = ruleWeight(rule);
  return (
    <DialogShell label={ruleName(rule)} wide={!single}>
      <ModalHeader icon={Scales} title={ruleName(rule)} subtitle={!single ? 'Quy tắc liều trẻ em' : rule.tier === 'DEFAULT' ? 'Quy tắc mặc định, chỉ xem' : 'Quy tắc của phòng khám'} onClose={onClose} />
      {single ? (
        <dl>
          <InfoRow label="Tuổi">{ruleAge(rule)}</InfoRow>
          {weight && <InfoRow label="Cân nặng">{weight}</InfoRow>}
          <InfoRow label="Liều">{ruleDose(rule)}</InfoRow>
          {rule.kind !== 'CONTRAINDICATED' && (
            <>
              <InfoRow label="Tối đa">{ruleMax(rule)}</InfoRow>
              <InfoRow label="Cách ít nhất">{ruleInterval(rule)}</InfoRow>
            </>
          )}
          <RuleOriginRows rule={rule} />
        </dl>
      ) : (
        <DataTable ariaLabel="Quy tắc của hoạt chất" rows={rules} getRowKey={(r) => r.id} columns={[...RULE_COLUMNS, { key: 'tier', header: 'Nguồn', nowrap: true, cell: (r) => tierLabel(r.tier) }]} />
      )}
      <div className="mt-5 flex justify-end">
        <Button type="button" variant="secondary" onClick={onClose}>
          Đóng
        </Button>
      </div>
    </DialogShell>
  );
}
