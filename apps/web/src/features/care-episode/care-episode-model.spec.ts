import { describe, expect, it } from 'vitest';
import type { CareEpisode } from '@nexamed/shared';
import { consultationEpisodeState, episodePeriodText, suggestedEpisodeTitle, unassignedVisitCount } from './care-episode-model';

const episode = (patch: Partial<CareEpisode>): CareEpisode => ({
  id: 'e1',
  kind: 'PREGNANCY',
  title: 'Thai kỳ 2026',
  openedOn: '2026-10-05',
  note: null,
  closedOn: null,
  closedByName: null,
  closeNote: null,
  birthWeeks: null,
  reopenReason: null,
  encounterCount: 4,
  dueDate: '2027-06-09',
  datingMethod: 'ULTRASOUND',
  datingReferenceOn: '2026-11-16',
  datings: [],
  fetusCount: 1,
  fetusNames: [],
  chorionicity: null,
  riskLevel: null,
  riskFactors: [],
  riskOther: null,
  foundRisks: [],
  outcome: null,
  outcomeHidden: false,
  deliveryMethod: null,
  deliveryMethodName: null,
  birthPlace: null,
  abortionMethod: null,
  transferTo: null,
  infants: [],
  completedCount: 3,
  version: 1,
  ...patch,
});

describe('hồ sơ dài hạn', () => {
  it('tên điền sẵn theo năm', () => {
    expect(suggestedEpisodeTitle('PREGNANCY', '2026-12-28')).toBe('Thai kỳ 2026');
  });

  it('dòng thời gian: đang mở và đã đóng', () => {
    expect(episodePeriodText(episode({}))).toBe('Mở 05/10/2026 · 3 lượt');
    expect(episodePeriodText(episode({ openedOn: '2024-03-11', closedOn: '2024-10-02', completedCount: 1 }))).toBe('11/03/2024 đến 02/10/2024 · 1 lượt');
  });

  it('khối ở đầu màn khám: đủ bốn tình huống', () => {
    const open = episode({});
    const closed = episode({ id: 'e0', closedOn: '2024-10-02' });
    expect(consultationEpisodeState([open, closed], 'e1', true)).toEqual({ kind: 'attached', episode: open });
    // Lượt cũ gắn hồ sơ đã đóng: vẫn hiện đúng hồ sơ của lượt, không hiện hồ sơ đang mở.
    expect(consultationEpisodeState([open, closed], 'e0', true)).toEqual({ kind: 'attached', episode: closed });
    expect(consultationEpisodeState([open, closed], null, false)).toEqual({ kind: 'detached', episode: open });
    expect(consultationEpisodeState([closed], null, true)).toEqual({ kind: 'none' });
    expect(consultationEpisodeState([closed], null, false)).toEqual({ kind: 'hidden' });
    expect(consultationEpisodeState([], null, false)).toEqual({ kind: 'hidden' });
  });

  it('số lượt không thuộc hồ sơ nào không bao giờ âm', () => {
    expect(unassignedVisitCount(6, [episode({}), episode({ id: 'e0', completedCount: 1 })])).toBe(2);
    expect(unassignedVisitCount(2, [episode({})])).toBe(0);
  });
});
