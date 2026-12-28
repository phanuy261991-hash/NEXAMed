import type { BranchLite, SpecialtyId } from '@nexamed/shared';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import { enabledSpecialtyIds } from './branch-specialty';
import { findCurrentBranch } from './branch-visibility';
import { useBranchesQuery } from './branch.queries';

/**
 * Khả năng chuyên khoa của chi nhánh đang làm việc (gói Nhi N1, docs/DECISIONS.md #330) — khai báo ở MỘT bảng, nơi dùng tra `useBranchCapabilities()`,
 * KHÔNG rẽ nhánh theo tên loại. Trùng bảng `specialtyCapabilities` ở `packages/shared/src/specialty.ts` (web không import giá trị từ gói này);
 * `specialty-capabilities-drift.spec.ts` ở API giữ hai bản khớp. `Record<SpecialtyId, …>` buộc thêm loại mới ở shared thì chỗ này báo lỗi biên dịch.
 */
export interface SpecialtyCapabilities {
  /** Ô "Vòng đầu" trong sinh hiệu (bé dưới 6 tuổi). */
  headCircumference: boolean;
  /** Ghi/sửa "Tiền sử sinh". Chi nhánh không có thì chỉ ĐỌC dữ liệu đã có. */
  birthHistory: boolean;
  /** Bước nhập cân nặng (gram): 100 g như hiện nay, 10 g (2 số lẻ theo kg) cho nhi. */
  weightStepGram: number;
  /** Biểu đồ tăng trưởng WHO (tab "Tăng trưởng", khung ở màn khám, Z-score ở hộp sinh hiệu) cho bệnh nhân từ 19 tuổi trở xuống. */
  growthChart: boolean;
  /** Báo cáo có bộ lọc nhóm tuổi (Mùa bệnh, Tỷ lệ quay lại) mở sẵn "Dưới 16 tuổi"; không có thì mở "Mọi tuổi". */
  childReports: boolean;
  /** Hồ sơ thai kỳ: mở được từ màn khám, lượt mới tự gắn vào hồ sơ đang mở. */
  pregnancyEpisode: boolean;
  /** Tiền sử sản phụ khoa (ghi, sửa) và phiếu khám phụ khoa của lượt khám. Chi nhánh không có thì chỉ ĐỌC tiền sử đã có. */
  obgynRecords: boolean;
}

export const SPECIALTY_CAPABILITIES: Record<SpecialtyId, SpecialtyCapabilities> = {
  general: { headCircumference: false, birthHistory: false, weightStepGram: 100, growthChart: false, childReports: false, pregnancyEpisode: false, obgynRecords: false },
  pediatric: { headCircumference: true, birthHistory: true, weightStepGram: 10, growthChart: true, childReports: true, pregnancyEpisode: false, obgynRecords: false },
  obstetric: { headCircumference: false, birthHistory: false, weightStepGram: 100, growthChart: false, childReports: false, pregnancyEpisode: true, obgynRecords: true },
};

/** Từ mốc tuổi này (năm, không gồm) trở lên ô Vòng đầu bị ẩn. */
export const HEAD_CIRCUMFERENCE_MAX_AGE_YEARS = 6;

/** Khả năng = hợp các loại đang bật; mã lạ bị bỏ, danh sách rỗng → như Đa khoa. */
export function capabilitiesOf(enabled: readonly string[]): SpecialtyCapabilities {
  const result: SpecialtyCapabilities = { ...SPECIALTY_CAPABILITIES.general };
  for (const id of enabled) {
    const caps = SPECIALTY_CAPABILITIES[id as SpecialtyId];
    if (!caps) continue;
    result.headCircumference ||= caps.headCircumference;
    result.birthHistory ||= caps.birthHistory;
    result.growthChart ||= caps.growthChart;
    result.childReports ||= caps.childReports;
    result.pregnancyEpisode ||= caps.pregnancyEpisode;
    result.obgynRecords ||= caps.obgynRecords;
    result.weightStepGram = Math.min(result.weightStepGram, caps.weightStepGram);
  }
  return result;
}

/** Ô Vòng đầu hiện khi chi nhánh có khả năng này VÀ bệnh nhân dưới 6 tuổi (`ageYears` chưa biết → ẩn). */
export function showsHeadCircumference(caps: SpecialtyCapabilities, ageYears: number | null): boolean {
  return caps.headCircumference && ageYears !== null && ageYears >= 0 && ageYears < HEAD_CIRCUMFERENCE_MAX_AGE_YEARS;
}

/** Khả năng của chi nhánh đang làm việc của phiên. Chưa chọn chi nhánh / chưa đăng nhập → như Đa khoa (không thêm gì). */
export function useBranchCapabilities(): SpecialtyCapabilities {
  const branch = useAuthStore((s) => findCurrentBranch(s.user));
  return capabilitiesOf(branch?.enabledSpecialties ?? []);
}

/** Các loại đang bật ở chi nhánh đang làm việc (ít nhất một). */
export function useBranchSpecialties(): SpecialtyId[] {
  const branch = useAuthStore((s) => findCurrentBranch(s.user));
  return enabledSpecialtyIds(branch?.enabledSpecialties ?? []);
}

/** Có chi nhánh nào trong danh sách đang bật loại `id` không (mã lạ bị bỏ). */
export function branchesHaveSpecialty(branches: readonly Pick<BranchLite, 'enabledSpecialties'>[], id: SpecialtyId): boolean {
  return branches.some((b) => b.enabledSpecialties.some((s) => s === id));
}

/**
 * Công ty có chi nhánh đang hoạt động bật loại `id` không — quyết định hiện/ẩn mục DÙNG CHUNG cả công ty chỉ có nghĩa với loại đó (vd. danh mục "Cách sinh" của Nhi).
 * Tài khoản có `branch.read` xem danh sách chi nhánh đầy đủ của công ty; không có thì dựa vào các chi nhánh được gán trong phiên.
 */
export function useCompanyHasSpecialty(id: SpecialtyId): boolean {
  const canReadBranches = useHasPermission('branch', 'read');
  const branchesQuery = useBranchesQuery(false, canReadBranches);
  const sessionBranches = useAuthStore((s) => s.user?.branches ?? []);
  const list = canReadBranches && branchesQuery.data ? branchesQuery.data.items : sessionBranches;
  return branchesHaveSpecialty(list, id);
}
