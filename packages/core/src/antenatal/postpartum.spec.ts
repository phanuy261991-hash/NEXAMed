import { describe, expect, it } from 'vitest';
import { DEFAULT_POSTPARTUM_MILESTONES as M } from '@nexamed/shared';
import { comparePostpartumTasks, daysAfterBirth, isWithinPostpartum, postpartumMilestoneAt, postpartumTask } from './postpartum';

const task = (deliveredOn: string, handledDays: number[] = [], today = '2026-12-31') => postpartumTask({ deliveredOn, today, milestones: M, handledDays });

describe('khám sau sinh', () => {
  it('chỉ tính cho hồ sơ đã sinh, từ ngày sau ngày sinh', () => {
    expect(daysAfterBirth({ outcome: 'TERM', closedOn: '2026-11-18' }, '2026-12-31')).toBe(43);
    expect(daysAfterBirth({ outcome: 'TERM', closedOn: '2026-12-31' }, '2026-12-31')).toBeNull();
    expect(daysAfterBirth({ outcome: 'MISCARRIAGE', closedOn: '2026-11-18' }, '2026-12-31')).toBeNull();
    expect(daysAfterBirth({ outcome: 'ABORTION', closedOn: '2026-11-18' }, '2026-12-31')).toBeNull();
    expect(daysAfterBirth({ outcome: null, closedOn: null }, '2026-12-31')).toBeNull();
    expect([84, 85, null].map(isWithinPostpartum)).toEqual([true, false, false]);
  });

  it('lần khám thuộc mốc muộn nhất đã bắt đầu nhắc', () => {
    expect([1, 2, 7, 27, 28, 60].map((d) => postpartumMilestoneAt(M, d)?.key ?? null)).toEqual([null, 'FIRST_WEEK', 'FIRST_WEEK', 'FIRST_WEEK', 'SIX_WEEKS', 'SIX_WEEKS']);
  });

  it('quá hạn, tới hạn, chưa tới hạn như danh sách Sau sinh', () => {
    expect(task('2026-11-10')).toMatchObject({ key: 'SIX_WEEKS', status: 'OVERDUE', overdueDays: 9 });
    expect(task('2026-12-24')).toMatchObject({ key: 'FIRST_WEEK', status: 'DUE', dueOn: '2026-12-31', overdueDays: 0 });
    expect(task('2026-12-20', [4])).toMatchObject({ key: 'SIX_WEEKS', status: 'UPCOMING', dueOn: '2027-01-31' });
    expect(task('2026-12-02')).toMatchObject({ key: 'SIX_WEEKS', status: 'DUE', dueOn: '2027-01-13' });
    expect(task('2026-12-20')).toMatchObject({ key: 'FIRST_WEEK', status: 'OVERDUE', overdueDays: 4 });
  });

  it('rời danh sách khi xong mốc cuối hoặc quá 12 tuần; mốc tắt thì không nhắc', () => {
    expect(task('2026-11-18', [43])).toBeNull();
    expect(task('2026-10-08')).not.toBeNull();
    expect(task('2026-10-07')).toBeNull();
    expect(postpartumTask({ deliveredOn: '2026-12-24', today: '2026-12-31', handledDays: [], milestones: M.map((m) => ({ ...m, isActive: m.key === 'SIX_WEEKS' })) })).toMatchObject({ key: 'SIX_WEEKS', status: 'UPCOMING' });
  });

  it('quá hạn lên đầu, rồi hạn gần trước', () => {
    const rows = [
      { status: 'UPCOMING', dueOn: '2027-01-01' },
      { status: 'DUE', dueOn: '2027-01-13' },
      { status: 'DUE', dueOn: '2026-12-31' },
      { status: 'OVERDUE', dueOn: '2026-12-22' },
    ] as const;
    expect([...rows].sort(comparePostpartumTasks).map((r) => r.dueOn)).toEqual(['2026-12-22', '2026-12-31', '2027-01-13', '2027-01-01']);
  });
});
