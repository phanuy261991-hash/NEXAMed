import { describe, expect, it } from 'vitest';
import { DEFAULT_ANTENATAL_SCHEDULE, type AntenatalSchedule } from '@nexamed/shared';
import { dateOfGestation, matchMilestoneResults, milestoneStatus, suggestNextAntenatalVisit } from './milestones';

const DUE = '2027-06-09';
const on = (weeks: number, days = 0) => dateOfGestation(DUE, weeks * 7 + days);
const link = (key: string, technicalServiceId: string, fromDay: number, toDay: number) => ({ key, name: key, fromDay, toDay, isActive: true, services: [{ technicalServiceId, fromDay, toDay }] });
const milestones: AntenatalSchedule['milestones'] = [link('CBC1', 'cbc', 0, 97), link('CBC2', 'cbc', 196, 224), link('OGTT', 'ogtt', 168, 195)];

describe('mốc khám thai', () => {
  it('ngày dương lịch theo tuổi thai', () => {
    expect([on(18), on(22), on(13, 6), on(40)]).toEqual(['2027-01-06', '2027-02-03', '2026-12-08', DUE]);
  });

  it('một dịch vụ gắn hai mốc: kết quả tính cho mốc gần nhất', () => {
    const match = (...at: [number, number?][]) => [...matchMilestoneResults(milestones, at.map((a) => ({ technicalServiceId: 'cbc', signedOn: on(...a) })), DUE)].map(([k, r]) => [k, r.signedOn]);
    expect(match([10])).toEqual([['CBC1', on(10)]]);
    expect(match([20])).toEqual([['CBC1', on(20)]]);
    expect(match([30])).toEqual([['CBC2', on(30)]]);
    expect(match([10], [12], [30])).toEqual([['CBC1', on(12)], ['CBC2', on(30)]]);
  });

  it('làm muộn vẫn tính, làm quá sớm thì không', () => {
    const ogtt = (signedOn: string) => matchMilestoneResults(milestones, [{ technicalServiceId: 'ogtt', signedOn }], DUE).has('OGTT');
    expect([ogtt(on(30)), ogtt(on(23)), ogtt(on(12))]).toEqual([true, true, false]);
    expect(matchMilestoneResults(milestones, [{ technicalServiceId: 'other', signedOn: on(20) }], DUE).size).toBe(0);
  });

  it('chưa rõ tuổi thai: tính cho mốc đầu tiên có dịch vụ đó', () => {
    expect([...matchMilestoneResults(milestones, [{ technicalServiceId: 'cbc', signedOn: '2027-01-01' }], null).keys()]).toEqual(['CBC1']);
  });

  it('trạng thái theo tuổi thai, kết quả thắng dấu tích tay', () => {
    const window = { fromDay: 77, toDay: 97 };
    expect([76, 77, 97, 98].map((d) => milestoneStatus(window, d, false, undefined))).toEqual(['UPCOMING', 'DUE', 'DUE', 'PASSED']);
    expect(milestoneStatus(window, 98, false, { status: 'ELSEWHERE' })).toBe('ELSEWHERE');
    expect(milestoneStatus(window, 98, true, { status: 'DECLINED' })).toBe('DONE');
    expect(milestoneStatus(window, null, false, undefined)).toBeNull();
  });

  it('gợi ý ngày hẹn theo lịch 6 lần', () => {
    const next = (weeks: number, days = 0) => suggestNextAntenatalVisit(DEFAULT_ANTENATAL_SCHEDULE.visits, DUE, weeks * 7 + days);
    expect(next(16, 5)).toMatchObject({ on: on(19), content: 'Khám thai, siêu âm hình thái' });
    // Còn dưới một tuần tới khoảng 18 đến 20 tuần: lần khám này chính là lần đó.
    expect(next(17, 4)?.fromDay).toBe(168);
    expect(next(37)).toBeNull();
    expect(suggestNextAntenatalVisit(DEFAULT_ANTENATAL_SCHEDULE.visits, null, null)).toBeNull();
  });
});
