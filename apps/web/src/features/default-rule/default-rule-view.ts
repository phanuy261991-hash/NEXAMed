import type { RuleTier } from '@nexamed/shared';

/** Phần chung của các danh mục có bộ quy tắc mặc định phải duyệt: Thuốc cho thai phụ (docs/DECISIONS.md #364), Liều trẻ em (#366). */
export interface CatalogRule {
  id: string;
  tier: RuleTier;
  version: number;
  source: string;
  sourceVersion: string | null;
  approval: { at: string; reviewerName: string; note: string | null } | null;
}

export const isPendingRule = (rule: Pick<CatalogRule, 'tier' | 'approval'>): boolean => rule.tier === 'DEFAULT' && rule.approval === null;

export const tierLabel = (tier: RuleTier): string => (tier === 'DEFAULT' ? 'Mặc định' : 'Phòng khám');
