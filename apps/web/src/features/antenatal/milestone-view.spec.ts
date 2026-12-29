import { describe, expect, it } from 'vitest';
import type { AntenatalMilestone, ClinicalOrderDetail } from '@nexamed/shared';
import { withAddedService } from '../clinical-order/clinical-order-draft';
import { currentMilestones, milestoneDetail, milestoneOutcome, orderableServices, orderedItem, parseWeek, parseWindow, remainingText, weekInput, weekRangeText } from './milestone-view';

const service = (name: string, fromDay: number, toDay: number) => ({ technicalServiceId: name, name, fromDay, toDay, isPerformedInHouse: true });
const milestone = (over: Partial<AntenatalMilestone>): AntenatalMilestone => ({
  key: 'M', name: 'Mốc', fromDay: 70, toDay: 147, fromOn: '2026-11-11', toOn: '2027-01-27', status: 'DUE', doneOn: null, resultText: null, place: null, note: null, services: [], ...over,
});
const aneuploidy = milestone({ services: [service('Double test', 77, 97), service('NIPT', 70, 147), service('Triple test', 98, 147)] });

describe('tuần thai', () => {
  it('nhập và hiển thị', () => {
    expect(['13', '13+6', ' 13 + 6 ', '13+7', '43', 'abc', ''].map(parseWeek)).toEqual([91, 97, 97, null, null, null, null]);
    expect([weekInput(97), weekInput(98)]).toEqual(['13+6', '14']);
    expect([[77, 97], [70, 147], [0, 97], [0, 280]].map(([fromDay, toDay]) => weekRangeText({ fromDay: fromDay!, toDay: toDay! }))).toEqual(['11 đến 13 tuần 6 ngày', '10 đến 21 tuần', 'Đến 13 tuần 6 ngày', 'Đến 40 tuần']);
    expect(parseWindow('', '13+6')).toEqual({ fromDay: 0, toDay: 97 });
    expect(parseWindow('22', '18')).toBe('Tuần kết thúc phải sau tuần bắt đầu.');
    expect(parseWindow('x', '18')).toMatch(/^Ghi tuần như 13/);
  });
});

describe('mốc ở màn khám', () => {
  it('mốc nhiều lựa chọn: nói rõ cái đã quá tuần, chỉ cho chỉ định cái còn làm được', () => {
    expect(remainingText(aneuploidy, 117)).toBe('Quá tuần làm Double test. Còn NIPT hoặc Triple test.');
    expect(milestoneDetail(aneuploidy, 117)).toBe('Quá tuần làm Double test. Còn NIPT hoặc Triple test. Đến 27/01/2027');
    expect(orderableServices(aneuploidy, 117).map((s) => s.name)).toEqual(['NIPT', 'Triple test']);
    expect(orderableServices(aneuploidy, 72).map((s) => s.name)).toEqual(['Double test', 'NIPT']);
    expect(remainingText(aneuploidy, 85)).toBeNull();
    expect(orderableServices({ ...aneuploidy, status: 'PASSED' }, 150)).toEqual([]);
  });
  it('dòng phụ và cột kết quả', () => {
    expect(milestoneDetail(milestone({ status: 'PASSED', fromDay: 77, toDay: 97 }), 117)).toBe('11 đến 13 tuần 6 ngày, chưa có kết quả');
    expect(milestoneDetail(milestone({ status: null, fromOn: null, toOn: null }), null)).toBe('10 đến 21 tuần');
    expect(milestoneOutcome(milestone({ status: 'DONE', doneOn: '2026-11-16', resultText: 'nhóm O' }), 117)).toBe('16/11/2026, nhóm O');
    expect(milestoneOutcome(milestone({ status: 'ELSEWHERE', doneOn: '2026-11-28', place: 'Từ Dũ', note: '1,4 mm' }), 117)).toBe('28/11/2026, Từ Dũ, 1,4 mm');
  });
  it('chỉ hiện việc cần làm và mốc kế tiếp', () => {
    const items = (['DONE', 'PASSED', 'DUE', 'UPCOMING', 'UPCOMING', 'DECLINED'] as const).map((status, i) => milestone({ key: String(i), status, fromDay: i === 3 ? 200 : 150 }));
    expect(currentMilestones(items).map((m) => m.key)).toEqual(['2', '4']);
  });
});

describe('thêm chỉ định từ mốc', () => {
  const line = { id: 'line', itemKind: 'TECHNICAL_SERVICE', technicalServiceId: 'NIPT', name: 'NIPT', performance: 'IN_HOUSE', quantity: 2, note: null, packageId: null, declinedAt: null, status: 'ORDERED', resultReturnedAt: null, editable: true } as unknown as ClinicalOrderDetail['items'][number];
  const order = { items: [line], packages: [] } as unknown as ClinicalOrderDetail;
  it('giữ mọi dòng đang có, dịch vụ không tự làm thì ra ngoài', () => {
    expect(withAddedService(order, { technicalServiceId: 'B', isPerformedInHouse: false }).items).toEqual([
      { id: 'line', performance: 'IN_HOUSE', technicalServiceId: 'NIPT', quantity: 2 },
      { performance: 'EXTERNAL', technicalServiceId: 'B', quantity: 1 },
    ]);
    expect(withAddedService(null, { technicalServiceId: 'B', isPerformedInHouse: true }).items).toHaveLength(1);
  });
  it('nhận ra dịch vụ đã chỉ định, bỏ dòng đã huỷ hoặc đã có kết quả', () => {
    expect(orderedItem(aneuploidy, order)?.id).toBe('line');
    expect(orderedItem(aneuploidy, { ...order, items: [{ ...line, status: 'CANCELLED' }] })).toBeUndefined();
    expect(orderedItem(aneuploidy, null)).toBeUndefined();
  });
});
