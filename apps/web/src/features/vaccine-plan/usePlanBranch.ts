import { useState } from 'react';
import type { FilterChip } from '../../shared/ui/FilterPopover';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import { useBranchesQuery } from '../branch/branch.queries';

/** Chi nhánh đang xem của Kế hoạch vắc-xin. Công ty một chi nhánh thì mọi thứ về chi nhánh đều ẩn; xem chi nhánh khác cần `company_report.read` (máy chủ kiểm lại). */
export interface PlanBranchState {
  /** Công ty có từ hai chi nhánh. */
  multiBranch: boolean;
  canChoose: boolean;
  /** Rỗng = chi nhánh đang làm. */
  branchId: string;
  /** Giá trị của ô chọn (luôn là id thật). */
  selectedId: string;
  options: Array<{ value: string; label: string }>;
  setBranchId: (id: string) => void;
  chips: (branchName: string | undefined) => FilterChip[];
}

export function usePlanBranch(): PlanBranchState {
  const user = useAuthStore((s) => s.user);
  const multiBranch = user?.multiBranchCompany === true;
  const canChoose = useHasPermission('company_report', 'read') && multiBranch;
  const branches = useBranchesQuery(false, canChoose);
  const currentId = user?.currentBranchId ?? '';
  const [picked, setPicked] = useState('');
  const branchId = canChoose && picked !== currentId ? picked : '';
  return {
    multiBranch,
    canChoose,
    branchId,
    selectedId: branchId || currentId,
    options: (branches.data?.items ?? []).map((b) => ({ value: b.id, label: b.name })),
    setBranchId: setPicked,
    chips: (branchName) => (multiBranch && branchName ? [{ key: 'branch', label: 'Chi nhánh', value: branchName.replace(/^chi nhánh\s+/i, ''), ...(branchId ? { onRemove: () => setPicked('') } : {}) }] : []),
  };
}
