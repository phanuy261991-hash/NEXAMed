import { Pill } from '@phosphor-icons/react';
import type { PregnancyDrugRuleItem } from '@nexamed/shared';
import type { DataTableColumn } from '../../shared/ui/DataTable';
import { useHasPermission } from '../auth/usePermission';
import { DefaultRuleApproveDialog } from '../default-rule/DefaultRuleApproveDialog';
import { DefaultRuleCatalogPane } from '../default-rule/DefaultRuleCatalogPane';
import { RuleNameCell } from '../default-rule/RuleNameCell';
import { LEVEL_COLUMNS } from './LevelBadge';
import { exportPregnancyDrugRules, listPregnancyDrugRules } from './pregnancy-drug.api';
import {
  useApprovePregnancyDrugRulesMutation,
  useCreatePregnancyDrugRuleMutation,
  useDeletePregnancyDrugRuleMutation,
  usePregnancyDrugReviewersQuery,
  usePregnancyDrugRulesQuery,
  useUpdatePregnancyDrugRuleMutation,
} from './pregnancy-drug.queries';
import { PregnancyDrugConfigCard } from './PregnancyDrugConfigCard';
import { PregnancyDrugFormModal } from './PregnancyDrugFormModal';
import { PregnancyDrugImportDialog } from './PregnancyDrugImportDialog';
import { PregnancyDrugViewDialog } from './PregnancyDrugViewDialog';

const COLUMNS: DataTableColumn<PregnancyDrugRuleItem>[] = [
  { key: 'label', header: 'Hoạt chất, nhóm', cell: (i) => <RuleNameCell rule={i} name={i.label} /> },
  ...LEVEL_COLUMNS,
  { key: 'reason', header: 'Lý do', cell: (i) => i.reason ?? '' },
];
/** Hộp duyệt chỉ có dòng chờ duyệt nên không lặp nhãn "Chờ duyệt". */
const APPROVE_COLUMNS: DataTableColumn<PregnancyDrugRuleItem>[] = [{ key: 'label', header: 'Hoạt chất, nhóm', cell: (i) => <span className="font-semibold text-slate-900">{i.label}</span> }, ...COLUMNS.slice(1)];
const nameOf = (i: PregnancyDrugRuleItem) => i.label;
const searchTextOf = (i: PregnancyDrugRuleItem) => `${i.label} ${i.names.join(' ')}`;

/** Danh mục "Thuốc cho thai phụ" (docs/DECISIONS.md #364). Thẻ cấu hình cần `clinic_config.update`. */
export function PregnancyDrugPane() {
  const canConfigure = useHasPermission('clinic_config', 'update');
  const createMutation = useCreatePregnancyDrugRuleMutation();
  const updateMutation = useUpdatePregnancyDrugRuleMutation();

  return (
    <DefaultRuleCatalogPane
      watchKey="pregnancy-drug"
      icon={Pill}
      header={canConfigure && <PregnancyDrugConfigCard />}
      text={{
        searchPlaceholder: 'Tìm theo hoạt chất, nhóm',
        loadError: 'Không tải được danh mục thuốc cho thai phụ.',
        emptyDescription: 'Chưa có quy tắc thì tab Kê đơn không cảnh báo thuốc cho thai phụ.',
        tableLabel: 'Danh sách quy tắc thuốc cho thai phụ',
      }}
      query={usePregnancyDrugRulesQuery()}
      fetchList={listPregnancyDrugRules}
      deleteMutation={useDeletePregnancyDrugRuleMutation()}
      exportRules={exportPregnancyDrugRules}
      columns={COLUMNS}
      searchTextOf={searchTextOf}
      deleteRowsOf={(i) => [{ label: 'Hoạt chất, nhóm', value: i.label }]}
      renderForm={(props) => (
        <PregnancyDrugFormModal
          {...props}
          submitting={createMutation.isPending || updateMutation.isPending}
          onSubmit={async (dto) => {
            if (props.item) await updateMutation.mutateAsync({ id: props.item.id, body: { ...dto, version: props.item.version } });
            else await createMutation.mutateAsync(dto);
          }}
        />
      )}
      renderView={(rule, onClose) => <PregnancyDrugViewDialog rule={rule} onClose={onClose} />}
      renderApprove={(pending, onClose) => <ApproveDialog rules={pending} onClose={onClose} />}
      renderImport={(onClose) => <PregnancyDrugImportDialog onClose={onClose} />}
    />
  );
}

function ApproveDialog({ rules, onClose }: { rules: PregnancyDrugRuleItem[]; onClose: () => void }) {
  return (
    <DefaultRuleApproveDialog
      catalogName="Thuốc cho thai phụ"
      rules={rules}
      columns={APPROVE_COLUMNS}
      nameOf={nameOf}
      reviewers={usePregnancyDrugReviewersQuery()}
      mutation={useApprovePregnancyDrugRulesMutation()}
      onClose={onClose}
    />
  );
}
