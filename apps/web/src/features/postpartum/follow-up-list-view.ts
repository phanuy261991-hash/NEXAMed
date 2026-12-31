import type { PostpartumFollowUpItem, PostpartumTaskStatus } from '@nexamed/shared';
import type { StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { formatDay } from '../care-episode/pregnancy-view';
import { formatPhone } from '../follow-up/follow-up-model';
import { POSTPARTUM_CONTACT_LABELS, formatPostpartumAge } from './postpartum-model';

/** Chữ của tab "Sau sinh" ở Theo dõi thai kỳ, dùng chung cho bảng và bản in. */
export const TASK_STATUS: Record<PostpartumTaskStatus, { label: string; tone: StatusBadgeTone }> = {
  OVERDUE: { label: 'Quá hạn', tone: 'danger' },
  DUE: { label: 'Sắp tới hạn', tone: 'warning' },
  UPCOMING: { label: 'Chưa tới hạn', tone: 'dark' },
};
const lowerFirst = (s: string) => s.charAt(0).toLocaleLowerCase('vi-VN') + s.slice(1);
const shortDay = (date: string) => formatDay(date).slice(0, 5);

export const birthCell = (i: PostpartumFollowUpItem): string => (i.clinical ? `${i.clinical.cesarean ? 'Mổ' : 'Sinh'} ${formatDay(i.clinical.deliveredOn)}` : '');
export const ageCell = (i: PostpartumFollowUpItem): string => (i.clinical ? formatPostpartumAge(i.clinical.days) : '');
/** Lễ tân chỉ biết có việc cần hẹn. */
export const taskText = (i: PostpartumFollowUpItem): string => i.clinical?.taskName ?? 'Hẹn khám sau sinh';
export function dueText(i: PostpartumFollowUpItem, today: string): string {
  if (i.status === 'OVERDUE') return `Quá ${i.overdueDays} ngày`;
  return i.dueOn === today ? 'Đến hạn hôm nay' : formatDay(i.dueOn);
}
/** Lịch đã hẹn, cuộc gọi gần nhất, rồi mới tới lần khám trước. */
export function contactText(i: PostpartumFollowUpItem): string {
  if (i.nextVisitOn) return `Đã hẹn ${shortDay(i.nextVisitOn)}`;
  if (i.lastContact) return `Gọi ${shortDay(i.lastContact.contactedOn)}, ${lowerFirst(POSTPARTUM_CONTACT_LABELS[i.lastContact.result])}`;
  return i.clinical?.lastVisitName ? `Đã ${lowerFirst(i.clinical.lastVisitName)}` : 'Chưa gọi';
}

export function followUpPrintTable(items: readonly PostpartumFollowUpItem[], clinical: boolean, today: string): { head: string[]; rows: string[][] } {
  const only = (cells: string[]) => (clinical ? cells : []);
  return {
    head: ['Người bệnh', 'Điện thoại', ...only(['Lần sinh', 'Sau sinh']), 'Việc cần làm', 'Hạn', 'Liên hệ'],
    rows: items.map((i) => [`${i.patientName}\n${i.patientCode}`, formatPhone(i.phone), ...only([birthCell(i), ageCell(i)]), taskText(i), `${TASK_STATUS[i.status].label}\n${dueText(i, today)}`, contactText(i)]),
  };
}
