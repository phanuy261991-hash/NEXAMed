import { describe, expect, it } from 'vitest';
import { DEFAULT_ANTENATAL_SCHEDULE, gestationalDaysOn } from '@nexamed/shared';
import { comparePregnancyFollowUps, inPregnancyTab, pregnancyTasks, type PregnancyFollowUpInput } from './follow-up';
import { dateOfGestation } from './milestones';

const today = '2026-12-28';
/** Ngày dự sinh để hôm nay đúng tuổi thai này. */
const at = (days: number, extra: Partial<PregnancyFollowUpInput> = {}): PregnancyFollowUpInput => {
  const shift = gestationalDaysOn(today, today) - days;
  const dueDate = new Date(Date.parse(today) + shift * 86_400_000).toISOString().slice(0, 10);
  return { dueDate, days, today, nextVisitOn: null, missedOn: null, milestones: DEFAULT_ANTENATAL_SCHEDULE.milestones, done: new Set(['INFECTION']), marks: new Map(), ...extra };
};
const brief = (p: PregnancyFollowUpInput) => pregnancyTasks(p).map((t) => t.name ?? t.kind);

describe('việc cần gọi của thai kỳ', () => {
  it('mốc đang trong tuần hoặc sắp tới một tuần, chưa có hẹn trước hạn', () => {
    expect(brief(at(117))).toEqual(['Sàng lọc lệch bội']);
    expect(brief(at(119))).toEqual(['Sàng lọc lệch bội', 'Siêu âm hình thái']);
    expect(brief(at(117, { nextVisitOn: '2027-01-10' }))).toEqual([]);
    expect(brief(at(117, { nextVisitOn: '2027-03-01' }))).toEqual(['Sàng lọc lệch bội']);
    expect(brief(at(117, { marks: new Map([['ANEUPLOIDY', { status: 'DECLINED' }]]) }))).toEqual([]);
  });
  it('lỡ hẹn đứng trước mốc, có hẹn mới thì thôi', () => {
    expect(brief(at(147, { missedOn: '2026-12-21' }))).toEqual(['MISSED', 'Sàng lọc lệch bội', 'Siêu âm hình thái']);
    expect(brief(at(200, { missedOn: '2026-12-21', nextVisitOn: today }))).toEqual([]);
  });
  it('sắp sinh từ 37 tuần, từ 42 tuần chỉ còn hỏi kết quả sinh', () => {
    expect(brief(at(258, { done: new Set(['GBS', 'INFECTION']) }))).toEqual([]);
    expect(brief(at(259, { done: new Set(['GBS', 'INFECTION']) }))).toEqual(['DUE']);
    expect(brief(at(294, { missedOn: '2026-12-01' }))).toEqual(['OVERDUE']);
  });
  it('chưa rõ ngày dự sinh chỉ xét lỡ hẹn', () => {
    expect(brief({ ...at(100), dueDate: null, days: null })).toEqual([]);
    expect(brief({ ...at(100), dueDate: null, days: null, missedOn: '2026-12-01' })).toEqual(['MISSED']);
  });
  it('tab và thứ tự gọi', () => {
    const task = (kind: 'MISSED' | 'DUE') => [{ kind, name: null, on: dateOfGestation(today, 280) }];
    expect((['call', 'missed', 'milestone', 'due', 'all'] as const).map((t) => inPregnancyTab(t, task('DUE')))).toEqual([true, false, false, true, true]);
    expect(inPregnancyTab('call', [])).toBe(false);
    const contact = (contactedOn: string, callBackOn: string | null) => ({ contactedOn, callBackOn, result: callBackOn ? ('CALL_BACK' as const) : ('REACHED' as const) });
    const rows = [
      { id: 'không việc', tasks: [], lastContact: null },
      { id: 'đã gọi', tasks: task('DUE'), lastContact: contact('2026-12-24', null) },
      { id: 'mai gọi lại', tasks: task('DUE'), lastContact: contact('2026-12-26', '2026-12-29') },
      { id: 'chưa gọi, sắp sinh', tasks: task('DUE'), lastContact: null },
      { id: 'chưa gọi, lỡ hẹn', tasks: task('MISSED'), lastContact: null },
      { id: 'hôm nay gọi lại', tasks: task('DUE'), lastContact: contact('2026-12-27', today) },
    ];
    expect(rows.sort((a, b) => comparePregnancyFollowUps(a, b, today)).map((r) => r.id)).toEqual(['hôm nay gọi lại', 'chưa gọi, lỡ hẹn', 'chưa gọi, sắp sinh', 'mai gọi lại', 'đã gọi', 'không việc']);
  });
});
