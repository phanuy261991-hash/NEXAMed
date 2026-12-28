import type { ReturnableIssueLine } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';

type Line = Pick<ReturnableIssueLine, 'issueId' | 'drugId' | 'batchNo'>;

/** Một lô của một phiếu xuất. */
export const issueLineKey = (l: Line): string => `${l.issueId}|${l.drugId}|${l.batchNo ?? ''}`;

/** Tích hoặc bỏ tích một dòng. Phiếu nhập chỉ gắn được một phiếu xuất nên tích dòng của phiếu khác thì bỏ các dòng đang chọn. */
export function toggleIssueLine<T extends Line>(selected: T[], line: T): T[] {
  const key = issueLineKey(line);
  if (selected.some((s) => issueLineKey(s) === key)) return selected.filter((s) => issueLineKey(s) !== key);
  return [...selected.filter((s) => s.issueId === line.issueId), line];
}

/** Nơi đã nhận hàng: khoa phòng, hoặc người bệnh. */
export function returnedFromText(l: Pick<ReturnableIssueLine, 'issueType' | 'departmentName' | 'patientName'>): string {
  if (l.issueType === 'INTERNAL_ALLOCATION') return l.departmentName ?? 'Dùng nội bộ';
  return l.patientName ?? '—';
}

export function sourceIssueText(l: Pick<ReturnableIssueLine, 'issueNo' | 'issueType' | 'departmentName' | 'patientName'>): string {
  return `${l.issueNo} · ${returnedFromText(l)}`;
}

export function issueLotText(l: Pick<ReturnableIssueLine, 'batchNo' | 'expiryDate'>): string {
  return [l.batchNo && `Lô ${l.batchNo}`, l.expiryDate && `HSD ${formatDobDisplay(l.expiryDate)}`].filter(Boolean).join(' · ');
}
