import { describe, expect, it } from 'vitest';
import type { PregnancyTask } from '@nexamed/shared';
import { contactCell, gestationCell, parseFollowUpTab, taskCell } from './follow-up-view';

const missed: PregnancyTask = { kind: 'MISSED', name: null, on: '2026-12-21' };
const morphology: PregnancyTask = { kind: 'MILESTONE', name: 'Siêu âm hình thái', on: '2027-01-04' };
const due: PregnancyTask = { kind: 'DUE', name: null, on: '2027-01-06' };
const cell = (tasks: PregnancyTask[], nextVisitOn: string | null = null) => Object.values(taskCell({ tasks, nextVisitOn }));

describe('trang Theo dõi thai kỳ', () => {
  it('việc cần hẹn', () => {
    expect(cell([missed, morphology])).toEqual(['Lỡ hẹn khám 21/12/2026', 'Siêu âm hình thái, hạn 04/01/2027']);
    expect(cell([missed, morphology, due])).toEqual(['Lỡ hẹn khám 21/12/2026', 'Siêu âm hình thái, hạn 04/01/2027 và 1 việc nữa']);
    expect(cell([missed])).toEqual(['Lỡ hẹn khám 21/12/2026', '']);
    expect(cell([morphology])).toEqual(['Siêu âm hình thái', 'Hạn 04/01/2027']);
    expect(cell([due], '2026-12-30')).toEqual(['Sắp sinh', 'Hẹn khám 30/12/2026']);
    expect(cell([due])).toEqual(['Sắp sinh', 'Dự sinh 06/01/2027']);
    expect(cell([{ kind: 'OVERDUE', name: null, on: '2026-12-10' }])).toEqual(['Hỏi kết quả sinh', 'Dự sinh đã qua']);
    expect(cell([], '2026-12-30')).toEqual(['Hẹn khám 30/12/2026', '']);
    expect(cell([])).toEqual(['Chưa có hẹn khám', '']);
  });
  it('cuộc gọi, tuổi thai, tab', () => {
    expect(contactCell(null)).toBeNull();
    expect(contactCell({ contactedOn: '2026-12-26', result: 'CALL_BACK', callBackOn: '2026-12-29', byName: 'Lê Thị Thu' })).toEqual({ main: 'Hẹn gọi lại 29/12', sub: '26/12, Lê Thị Thu' });
    expect(contactCell({ contactedOn: '2026-12-24', result: 'REACHED', callBackOn: null, byName: 'Lê Thị Thu' })).toEqual({ main: 'Đã nghe máy', sub: '24/12, Lê Thị Thu' });
    const tag = { gestationalDays: 117, overdue: false, fetusCount: 1, highRisk: false };
    expect([gestationCell(tag), gestationCell({ ...tag, gestationalDays: null }), gestationCell({ ...tag, gestationalDays: null, overdue: true })]).toEqual(['16 tuần 5 ngày', 'Chưa rõ', 'Quá 42 tuần']);
    expect([parseFollowUpTab('due'), parseFollowUpTab('x'), parseFollowUpTab(null)]).toEqual(['due', 'call', 'call']);
  });
});
