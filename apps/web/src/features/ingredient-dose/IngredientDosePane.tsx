import { useNavigate } from 'react-router-dom';
import { Scales } from '@phosphor-icons/react';
import type { IngredientDoseRuleItem } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import type { DataTableColumn } from '../../shared/ui/DataTable';
import { InfoStrip } from '../../shared/ui/InfoStrip';
import { useHasPermission } from '../auth/usePermission';
import { DefaultRuleApproveDialog } from '../default-rule/DefaultRuleApproveDialog';
import { DefaultRuleCatalogPane } from '../default-rule/DefaultRuleCatalogPane';
import { RuleNameCell } from '../default-rule/RuleNameCell';
import { exportIngredientDoseRules, listIngredientDoseRules } from './ingredient-dose.api';
import {
  useApproveIngredientDoseRulesMutation,
  useCreateIngredientDoseRuleMutation,
  useDeleteIngredientDoseRuleMutation,
  useIngredientDoseReviewersQuery,
  useIngredientDoseRulesQuery,
  useUpdateIngredientDoseRuleMutation,
} from './ingredient-dose.queries';
import { ruleAge, ruleDose, ruleName } from './ingredient-dose-view';
import { IngredientDoseFormModal } from './IngredientDoseFormModal';
import { IngredientDoseImportDialog } from './IngredientDoseImportDialog';
import { IngredientDoseViewDialog } from './IngredientDoseViewDialog';
import { RULE_COLUMNS } from './rule-columns';

const COLUMNS: DataTableColumn<IngredientDoseRuleItem>[] = [{ key: 'names', header: 'Hoạt chất', cell: (r) => <RuleNameCell rule={r} name={ruleName(r)} /> }, ...RULE_COLUMNS];
const APPROVE_COLUMNS: DataTableColumn<IngredientDoseRuleItem>[] = [{ key: 'names', header: 'Hoạt chất', cell: (r) => <span className="font-semibold text-slate-900">{ruleName(r)}</span> }, ...RULE_COLUMNS];
const approveNameOf = (r: IngredientDoseRuleItem) => `${ruleName(r)}, ${ruleAge(r)}`;

/** Danh mục "Liều trẻ em" theo hoạt chất (docs/DECISIONS.md #366). Công tắc kiểm liều và chặn ký dùng chung với quy tắc riêng của thuốc, nằm ở Cấu hình thanh toán. */
export function IngredientDosePane() {
  const navigate = useNavigate();
  const canConfigure = useHasPermission('clinic_config', 'update');
  const createMutation = useCreateIngredientDoseRuleMutation();
  const updateMutation = useUpdateIngredientDoseRuleMutation();

  return (
    <DefaultRuleCatalogPane
      watchKey="ingredient-dose"
      icon={Scales}
      header={
        <InfoStrip
          className="mb-4"
          action={
            canConfigure && (
              <Button type="button" variant="secondary" className="shrink-0 px-3 py-1 text-xs" onClick={() => navigate('/admin/system-config', { state: { pillKey: 'payment' } })}>
                Mở cấu hình
              </Button>
            )
          }
        >
          Áp cho trẻ dưới 16 tuổi, với thuốc chưa có quy tắc liều riêng. Bật tắt kiểm liều và chặn ký ở Cấu hình thanh toán.
        </InfoStrip>
      }
      text={{
        searchPlaceholder: 'Tìm theo hoạt chất',
        loadError: 'Không tải được danh mục liều trẻ em.',
        emptyDescription: 'Chưa có quy tắc thì chỉ thuốc có quy tắc liều riêng được kiểm liều.',
        tableLabel: 'Danh sách quy tắc liều trẻ em',
      }}
      query={useIngredientDoseRulesQuery()}
      fetchList={listIngredientDoseRules}
      deleteMutation={useDeleteIngredientDoseRuleMutation()}
      exportRules={exportIngredientDoseRules}
      columns={COLUMNS}
      searchTextOf={ruleName}
      deleteRowsOf={(r) => [
        { label: 'Hoạt chất', value: ruleName(r) },
        { label: 'Tuổi', value: ruleAge(r) },
        { label: 'Liều', value: ruleDose(r) },
      ]}
      renderForm={(props) => (
        <IngredientDoseFormModal
          {...props}
          submitting={createMutation.isPending || updateMutation.isPending}
          onSubmit={async (dto) => {
            if (props.item) await updateMutation.mutateAsync({ id: props.item.id, body: { ...dto, version: props.item.version } });
            else await createMutation.mutateAsync(dto);
          }}
        />
      )}
      renderView={(rule, onClose) => <IngredientDoseViewDialog rules={[rule]} onClose={onClose} />}
      renderApprove={(pending, onClose) => <ApproveDialog rules={pending} onClose={onClose} />}
      renderImport={(onClose) => <IngredientDoseImportDialog onClose={onClose} />}
    />
  );
}

function ApproveDialog({ rules, onClose }: { rules: IngredientDoseRuleItem[]; onClose: () => void }) {
  return (
    <DefaultRuleApproveDialog
      catalogName="Liều trẻ em"
      rules={rules}
      columns={APPROVE_COLUMNS}
      nameOf={approveNameOf}
      reviewers={useIngredientDoseReviewersQuery()}
      mutation={useApproveIngredientDoseRulesMutation()}
      onClose={onClose}
    />
  );
}
