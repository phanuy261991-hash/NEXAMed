import type { PregnancyTag } from '@nexamed/shared';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { PREGNANCY_RISK_LEVEL_LABELS, pregnancyTagText } from './pregnancy-view';

/** Dòng "Thai 16 tuần 5 ngày" kèm nhãn Nguy cơ cao trên thẻ hàng đợi; từ 42 tuần thay bằng lời nhắc cập nhật kết quả. */
export function PregnancyTagLine({ tag }: { tag: PregnancyTag | null }) {
  if (!tag) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] font-semibold">
      <span className={tag.overdue ? 'text-amber-800' : 'text-slate-900'}>{pregnancyTagText(tag)}</span>
      {tag.highRisk && <HighRiskBadge />}
    </div>
  );
}

/** Bác sĩ được báo hoặc bác sĩ của lượt mới thấy (#370). Lý do nằm trong phiếu khám. */
export function UrgentVisitLine({ item }: { item: { needsUrgentVisit: boolean } }) {
  return item.needsUrgentVisit ? (
    <div className="mt-1.5">
      <StatusBadge tone="danger">Cần gặp ngay</StatusBadge>
    </div>
  ) : null;
}

export function HighRiskBadge() {
  return <StatusBadge tone="danger">{PREGNANCY_RISK_LEVEL_LABELS.HIGH}</StatusBadge>;
}
