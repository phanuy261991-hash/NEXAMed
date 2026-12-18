import { StatusBadge } from '../../shared/ui/StatusBadge';

/** Nhãn hình thức mũi tiêm: "Trong gói" (xanh ngọc) / "Tiêm lẻ" (xám đậm) — dùng ở màn khám, hàng đợi tiêm và hộp ghi mũi tiêm (#341 lát 4a/4b). */
export function VaccinationKindBadge({ kind }: { kind: 'PACK' | 'SINGLE' }) {
  return kind === 'PACK' ? <StatusBadge tone="teal">Trong gói</StatusBadge> : <StatusBadge tone="dark">Tiêm lẻ</StatusBadge>;
}
