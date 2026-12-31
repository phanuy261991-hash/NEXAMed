import { describe, expect, it } from 'vitest';
import type { CareEpisode, PostpartumExamResponse, PostpartumFollowUpItem, PostpartumScreening } from '@nexamed/shared';
import { postpartumEntry } from '../care-episode/care-episode-model';
import { postpartumMilestoneErrors } from '../antenatal/milestone-view';
import { contactText, dueText, followUpPrintTable } from './follow-up-list-view';
import { alertLine, contentFromPostpartumDraft, draftAlerts, infantSigns, infantWeightError, postpartumDays, postpartumDraft, postpartumVisitTitle, preparedText, visitName } from './postpartum-draft';
import { epdsDraft, epdsResult, epdsResultLine, epdsThresholdErrors, epdsTotalErrors, isMoodPositive, knownItem10, screeningBody, screeningSummary } from './screening-draft';

const birth: PostpartumExamResponse['birth'] = {
  careEpisodeId: 'e', deliveredOn: '2026-11-18', days: 43, deliveryMethodName: 'Mổ lấy thai', cesarean: true, gestationalDays: 275, birthPlace: null,
  infants: [{ id: 'a', label: 'Bé A', weightGram: 2350, living: true, patientId: null }, { id: 'b', label: 'Bé B', weightGram: 2200, living: false, patientId: null }],
} as never;
const noScreening = { state: 'NONE', item: null, thresholds: { watchFrom: 9, highFrom: 13 }, doctors: [] } as never;

describe('nháp phiếu khám sau sinh', () => {
  it('chỉ bé còn sống có ô nhập; ô trống là chưa ghi; cân nặng ngoài khoảng bị báo', () => {
    const draft = postpartumDraft({ item: null, birth });
    expect(draft.infants.map((b) => b.name)).toEqual(['Bé A']);
    draft.infants[0]!.weight = '4.900';
    expect(contentFromPostpartumDraft({ ...draft, conclusion: ' Ổn định ' })).toMatchObject({ involution: null, action: null, conclusion: 'Ổn định', infants: [{ infantId: 'a', weightGram: 4900, suckling: null }] });
    expect([infantWeightError(''), infantWeightError('4.900'), infantWeightError('90'), infantWeightError('abc')]).toEqual([undefined, undefined, 'Từ 300 đến 15.000 g.', 'Từ 300 đến 15.000 g.']);
  });
  it('dấu hiệu nguy hiểm tính ngay khi nhập', () => {
    const draft = postpartumDraft({ item: null, birth });
    const data = { birth, vitals: { temperatureC: 38.6, bpSystolic: 115, bpDiastolic: 75, weightGram: 56_000 } as never, screening: noScreening };
    const alerts = draftAlerts(data, contentFromPostpartumDraft({ ...draft, lochia: 'FOUL', infants: [{ ...draft.infants[0]!, suckling: 'POOR' }] }));
    expect(alertLine(alerts)).toBe('Cần xử trí: nhiệt độ 38,6 °C; sản dịch hôi; Bé A bú kém.');
    expect(infantSigns({ suckling: 'GOOD', cord: '', jaundice: 'MILD' })).toBe('vàng da nhẹ');
  });
  it('tên lần khám và việc đã chuẩn bị', () => {
    expect([visitName({ milestoneName: 'Khám 6 tuần', days: 43 }), visitName({ milestoneName: null, days: 20 })]).toEqual(['Lần khám 6 tuần', 'Lần khám sau sinh 2 tuần 6 ngày']);
    expect([postpartumVisitTitle({ milestoneName: 'Khám tuần đầu', days: 6 }), postpartumVisitTitle({ milestoneName: null, days: 21 })]).toEqual(['Khám sau sinh tuần đầu', 'Khám sau sinh 3 tuần']);
    expect(preparedText({ vitals: {} as never, screening: { state: 'HIDDEN' } as never })).toBe('Đã ghi sinh hiệu và sàng lọc');
    expect(postpartumDays('2026-11-18', '2026-12-31')).toBe(43);
  });
});

describe('sàng lọc trầm cảm', () => {
  const saved: PostpartumScreening = { lowMood: 'YES', lowInterest: 'NO', epds: { answers: null, total: 7, item10: 1, documentId: 'd', level: 'LOW' }, notifiedDoctor: { id: 'u', name: 'Phạm Minh Đức' }, version: 2, byName: 'Lan', recordedAt: '2026-12-31T02:05:00Z', signed: false } as never;
  it('tính điểm: câu tính ngược, thiếu câu thì chưa có điểm, câu 10 biết ngay', () => {
    const draft = epdsDraft(undefined);
    expect(epdsResult(draft)).toBeNull();
    // Lựa chọn trên cùng: câu 1, 2, 4 là 0 điểm; bảy câu tính ngược mỗi câu 3 điểm.
    expect(epdsResult({ ...draft, picks: Array(10).fill(0) })).toEqual({ answers: [0, 0, 3, 0, 3, 3, 3, 3, 3, 3], total: 21, item10: 3 });
    expect(knownItem10({ ...draft, picks: [...Array(9).fill(null), 2] })).toBe(1);
    // Mở lại bản đã ghi thì chọn đúng ô cũ.
    const again = epdsDraft({ answers: [0, 0, 3, 0, 3, 3, 3, 3, 3, 3], total: 21, item10: 3, level: 'HIGH', documentId: null } as never);
    expect(again.picks).toEqual(Array(10).fill(0));
  });
  it('nhập tổng điểm phải khớp câu 10', () => {
    expect(epdsTotalErrors({ total: '7', item10: '1' })).toEqual({});
    expect(epdsTotalErrors({ total: '31', item10: '' })).toEqual({ total: 'Từ 0 đến 30.', item10: 'Từ 0 đến 3.' });
    expect([epdsTotalErrors({ total: '2', item10: '3' }), epdsTotalErrors({ total: '30', item10: '0' })]).toEqual([{ total: 'Không khớp điểm câu 10.' }, { total: 'Không khớp điểm câu 10.' }]);
  });
  it('lưu hai câu nhanh không làm mất điểm EPDS đã ghi', () => {
    expect(screeningBody(saved, { lowMood: 'NO', lowInterest: 'NO' })).toEqual({ lowMood: 'NO', lowInterest: 'NO', epds: { answers: null, total: 7, item10: 1, documentId: 'd' }, notifiedDoctorId: 'u', version: 2 });
    expect(isMoodPositive({ lowMood: 'DECLINED', lowInterest: null })).toBe(false);
  });
  it('dòng kết quả và tóm tắt', () => {
    const t = { watchFrom: 9, highFrom: 13 };
    expect([8, 9, 13].map((n) => epdsResultLine(n, t).tone)).toEqual(['success', 'warning', 'danger']);
    expect(epdsResultLine(14, t).text).toBe('14 trên 30 điểm, nguy cơ cao: nên khám chuyên khoa sớm.');
    expect(screeningSummary(saved)).toEqual({ main: 'EPDS 7 trên 30 điểm', sub: 'Lan ghi 09:05, câu 10 1 điểm, đã báo Phạm Minh Đức' });
  });
  it('mốc điểm ở cấu hình', () => {
    expect(epdsThresholdErrors('9', '13')).toEqual({ watch: undefined, high: undefined });
    expect(epdsThresholdErrors('13', '13').high).toBe('Phải lớn hơn mốc cần lưu ý.');
    expect(epdsThresholdErrors('0', '31')).toEqual({ watch: 'Từ 1 đến 30 điểm.', high: 'Từ 1 đến 30 điểm.' });
  });
});

describe('nút Khám sau sinh ở thanh hồ sơ', () => {
  const episode = (closedOn: string | null, outcome: string | null = 'TERM') => ({ id: closedOn ?? 'open', closedOn, outcome }) as CareEpisode;
  const kind = (...list: CareEpisode[]) => postpartumEntry(list, '2026-12-31', 84);
  it('gắn lần sinh trong 12 tuần, báo quá hạn, hoặc hỏi lần sinh nơi khác', () => {
    expect(kind(episode('2026-10-08'))).toMatchObject({ kind: 'attach' });
    expect(kind(episode('2026-10-07'))).toMatchObject({ kind: 'expired' });
    expect(kind(episode('2026-05-01'))).toEqual({ kind: 'elsewhere' });
    expect(kind(episode('2026-12-01', 'MISCARRIAGE'), episode(null))).toEqual({ kind: 'elsewhere' });
    expect(kind(episode('2026-12-31'))).toEqual({ kind: 'elsewhere' });
    expect(kind(episode('2026-08-01'), episode('2026-12-10'))).toMatchObject({ kind: 'attach', episode: { id: '2026-12-10' } });
  });
});

describe('danh sách Sau sinh', () => {
  const item: PostpartumFollowUpItem = {
    careEpisodeId: 'e', patientId: 'p', patientCode: 'BN1', patientName: 'Mẹ Thử', phone: '0900000061', dueOn: '2026-12-22', status: 'OVERDUE', overdueDays: 9, nextVisitOn: null, lastContact: null,
    clinical: { deliveredOn: '2026-11-10', cesarean: false, days: 51, taskName: 'Khám 6 tuần', lastVisitName: 'Khám tuần đầu' },
  };
  it('hạn và liên hệ', () => {
    expect([dueText(item, '2026-12-31'), dueText({ ...item, status: 'DUE', dueOn: '2026-12-31' }, '2026-12-31'), dueText({ ...item, status: 'UPCOMING', dueOn: '2027-01-31' }, '2026-12-31')]).toEqual(['Quá 9 ngày', 'Đến hạn hôm nay', '31/01/2027']);
    const called = { ...item, lastContact: { contactedOn: '2026-12-29', result: 'NO_ANSWER' as const, byName: 'Hồng' } };
    expect([contactText(item), contactText(called), contactText({ ...called, nextVisitOn: '2027-01-13' }), contactText({ ...item, clinical: null })]).toEqual(['Đã khám tuần đầu', 'Gọi 29/12, không nghe máy', 'Đã hẹn 13/01', 'Chưa gọi']);
  });
  it('bản in của lễ tân không có lần sinh', () => {
    expect(followUpPrintTable([item], true, '2026-12-31').head).toHaveLength(7);
    const front = followUpPrintTable([{ ...item, clinical: null }], false, '2026-12-31');
    expect(front.head).toEqual(['Người bệnh', 'Điện thoại', 'Việc cần làm', 'Hạn', 'Liên hệ']);
    expect(JSON.stringify(front)).not.toMatch(/6 tuần|Sinh /);
  });
});

it('mốc sau sinh: khoảng ngày', () => {
  const m = { name: 'Khám 3 tuần', from: '18', to: '24', remind: '3' };
  expect(Object.values(postpartumMilestoneErrors(m)).filter(Boolean)).toEqual([]);
  expect(postpartumMilestoneErrors({ name: ' ', from: '24', to: '18', remind: '31' })).toEqual({ name: 'Nhập tên mốc.', from: undefined, to: 'Phải sau ngày bắt đầu.', remind: 'Từ 0 đến 30 ngày.' });
  expect(postpartumMilestoneErrors({ ...m, to: '85' }).to).toBe('Từ 1 đến 84.');
});
