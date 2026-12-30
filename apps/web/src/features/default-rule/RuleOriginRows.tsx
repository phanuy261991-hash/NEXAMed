import { splitDateTimeVn } from '../../shared/format/time';
import { InfoRow } from '../../shared/ui/InfoDialog';
import type { CatalogRule } from './default-rule-view';

/** Các dòng cuối của hộp xem quy tắc: nguồn, bản quy tắc, ai duyệt. */
export function RuleOriginRows({ rule }: { rule: CatalogRule }) {
  return (
    <>
      <InfoRow label="Nguồn">{rule.source}</InfoRow>
      {rule.sourceVersion && <InfoRow label="Bản quy tắc">{rule.sourceVersion}</InfoRow>}
      {rule.tier === 'DEFAULT' && <InfoRow label="Kích hoạt">{rule.approval ? `${rule.approval.reviewerName}, ${splitDateTimeVn(rule.approval.at).date}` : 'Chờ duyệt'}</InfoRow>}
      {rule.approval?.note && <InfoRow label="Ghi chú">{rule.approval.note}</InfoRow>}
    </>
  );
}
