import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { UpdateIngredientDoseRuleRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { approveIngredientDoseRules, commitIngredientDoseImport, createIngredientDoseRule, deleteIngredientDoseRule, listIngredientDoseReviewers, listIngredientDoseRules, updateIngredientDoseRule } from './ingredient-dose.api';

/** Màn quản trị: luôn lấy bản mới khi mở lại (người khác có thể vừa duyệt hoặc sửa). */
export function useIngredientDoseRulesQuery(enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'ingredient-dose'), queryFn: listIngredientDoseRules, staleTime: 0, enabled });
}

export function useIngredientDoseReviewersQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'ingredient-dose-reviewer'), queryFn: listIngredientDoseReviewers });
}

function useRuleMutation<TInput, TResult>(mutationFn: (input: TInput) => Promise<TResult>) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'ingredient-dose') }) });
}

export const useCreateIngredientDoseRuleMutation = () => useRuleMutation(createIngredientDoseRule);
export const useUpdateIngredientDoseRuleMutation = () => useRuleMutation(({ id, body }: { id: string; body: UpdateIngredientDoseRuleRequest }) => updateIngredientDoseRule(id, body));
export const useDeleteIngredientDoseRuleMutation = () => useRuleMutation(({ id, version }: { id: string; version: number }) => deleteIngredientDoseRule(id, version));
export const useApproveIngredientDoseRulesMutation = () => useRuleMutation(approveIngredientDoseRules);
export const useCommitIngredientDoseImportMutation = () => useRuleMutation(commitIngredientDoseImport);
