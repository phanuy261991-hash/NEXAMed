import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UpdatePregnancyDrugRuleRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { approvePregnancyDrugRules, commitPregnancyDrugImport, createPregnancyDrugRule, deletePregnancyDrugRule, listPregnancyDrugReviewers, listPregnancyDrugRules, updatePregnancyDrugRule } from './pregnancy-drug.api';

/** Màn quản trị: luôn lấy bản mới khi mở lại (người khác có thể vừa duyệt hoặc sửa). */
export function usePregnancyDrugRulesQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'pregnancy-drug'), queryFn: listPregnancyDrugRules, staleTime: 0 });
}

export function usePregnancyDrugReviewersQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'pregnancy-drug-reviewer'), queryFn: listPregnancyDrugReviewers });
}

function useRuleMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'pregnancy-drug') }) });
}

export const useCreatePregnancyDrugRuleMutation = () => useRuleMutation(createPregnancyDrugRule);
export const useUpdatePregnancyDrugRuleMutation = () => useRuleMutation(({ id, body }: { id: string; body: UpdatePregnancyDrugRuleRequest }) => updatePregnancyDrugRule(id, body));
export const useDeletePregnancyDrugRuleMutation = () => useRuleMutation(({ id, version }: { id: string; version: number }) => deletePregnancyDrugRule(id, version));
export const useApprovePregnancyDrugRulesMutation = () => useRuleMutation(approvePregnancyDrugRules);
export const useCommitPregnancyDrugImportMutation = () => useRuleMutation(commitPregnancyDrugImport);
