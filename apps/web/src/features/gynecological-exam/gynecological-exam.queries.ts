import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AmendGynecologicalExamRequest, SaveGynecologicalExamRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useHasPermission } from '../auth/usePermission';
import { amendGynecologicalExam, getGynecologicalExam, saveGynecologicalExam } from './gynecological-exam.api';

/** `enabled`: lượt khám loại Sản phụ khoa. Khoá nằm dưới 'encounter' nên "Hoàn tất khám" tự làm mới phiếu (đã ký). */
export function useGynecologicalExamQuery(encounterId: string, enabled: boolean) {
  const { tenantId } = useAppConfig();
  const canRead = useHasPermission('gynecological_exam', 'read');
  return useQuery({ queryKey: queryKey(tenantId, 'encounter', 'gynecological-exam', encounterId), queryFn: () => getGynecologicalExam(encounterId), enabled: enabled && canRead });
}

export function useSaveGynecologicalExamMutation(encounterId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ amendmentReason, ...body }: SaveGynecologicalExamRequest & Partial<AmendGynecologicalExamRequest>) =>
      amendmentReason === undefined ? saveGynecologicalExam(encounterId, body) : amendGynecologicalExam(encounterId, { ...body, amendmentReason }),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKey(tenantId, 'encounter', 'gynecological-exam', encounterId), saved);
    },
  });
}
