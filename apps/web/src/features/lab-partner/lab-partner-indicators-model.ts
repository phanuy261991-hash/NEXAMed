import type { LabPartnerIndicatorSummary, LabPartnerIndicatorValueInput, ParaclinicalResultValueView } from '@nexamed/shared';
import type { StatusBadgeTone } from '../../shared/ui/StatusBadge';

/**
 * Hàm thuần cho khối "Chỉ số" của kết quả đối tác (docs/DECISIONS.md #316): chip ở danh sách, kiểm số gõ trước khi gửi, gom các dòng đã thay đổi để chỉ gửi phần cần lưu.
 * Giá trị đang gõ giữ ở dạng CHỮ (như người dùng gõ, dấu phẩy hoặc chấm); máy chủ mới là nơi tính cờ ↑ ↓ và chụp khoảng tham chiếu khi lưu.
 */

/** Chip cột "Chỉ số" của danh sách "Đã có kết quả": chưa nhập gì (hoặc dịch vụ chưa khai chỉ số) là "Chỉ PDF" — trạng thái bình thường, không phải lỗi. */
export function indicatorSummaryBadge(summary: LabPartnerIndicatorSummary): { tone: StatusBadgeTone; label: string } {
  if (summary.total === 0 || summary.filled === 0) return { tone: 'neutral', label: 'Chỉ PDF' };
  if (summary.filled < summary.total) return { tone: 'warning', label: `Nhập dở ${summary.filled}/${summary.total}` };
  return { tone: 'success', label: `Đã nhập ${summary.filled}/${summary.total}` };
}

/** Số hợp lệ theo đúng luật của máy chủ (`parseLabNumber`): bỏ khoảng trắng đầu/cuối, dấu phẩy hoặc chấm thập phân. */
function isValidNumber(raw: string): boolean {
  const n = Number(raw.trim().replace(',', '.'));
  return raw.trim() !== '' && Number.isFinite(n);
}

/** Báo lỗi tại ô khi chỉ số dạng SỐ gõ sai; ô trống luôn hợp lệ (nhập chỉ số là tuỳ chọn). */
export function indicatorInputError(valueType: ParaclinicalResultValueView['valueType'], raw: string): string | null {
  if (valueType !== 'NUMBER' || raw.trim() === '') return null;
  return isValidNumber(raw) ? null : 'Nhập số, ví dụ 6,4';
}

/** Giá trị ban đầu của các ô: đúng số đã lưu (trống nếu chưa nhập). */
export function initialIndicatorDrafts(indicators: ParaclinicalResultValueView[]): Record<string, string> {
  return Object.fromEntries(indicators.map((i) => [i.indicatorId, i.valueText ?? '']));
}

/** Lỗi từng ô theo id chỉ số; không có lỗi thì đối tượng rỗng. */
export function collectIndicatorErrors(indicators: ParaclinicalResultValueView[], drafts: Record<string, string>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const i of indicators) {
    const message = indicatorInputError(i.valueType, drafts[i.indicatorId] ?? '');
    if (message) errors[i.indicatorId] = message;
  }
  return errors;
}

/** Chỉ các chỉ số đã ĐỔI so với số đang lưu (kể cả xoá thành trống) — chỉ số không đổi không gửi lại. */
export function buildIndicatorChanges(indicators: ParaclinicalResultValueView[], drafts: Record<string, string>): LabPartnerIndicatorValueInput[] {
  const changes: LabPartnerIndicatorValueInput[] = [];
  for (const i of indicators) {
    const next = (drafts[i.indicatorId] ?? '').trim();
    if (next === (i.valueText ?? '').trim()) continue;
    changes.push({ indicatorId: i.indicatorId, valueText: next === '' ? null : next });
  }
  return changes;
}
