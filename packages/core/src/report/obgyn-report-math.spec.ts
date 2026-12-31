import { describe, expect, it } from 'vitest';
import { inPregnancyList, summarizeMaternityPacks, summarizeMilestones, summarizePregnancies, type PackReportRow } from './obgyn-report-math';

const TODAY = '2026-12-31';
describe('báo cáo Sản phụ khoa', () => {
  const rows = [
    { dueDate: '2027-02-10', highRisk: true, plannedOn: '2026-12-22' },
    { dueDate: '2027-01-30', highRisk: false, plannedOn: TODAY },
    { dueDate: '2027-01-31', highRisk: false, plannedOn: null },
    { dueDate: null, highRisk: true, plannedOn: null },
  ];
  it('gom theo tháng dự sinh, chưa có ngày dự sinh xếp cuối; hẹn hôm nay chưa phải quá hẹn', () => {
    expect(summarizePregnancies(rows, TODAY)).toEqual({
      summary: { total: 4, highRisk: 2, overdue: 1, dueSoon: 1 },
      months: [{ month: '2027-01', total: 2, highRisk: 0, overdue: 0 }, { month: '2027-02', total: 1, highRisk: 1, overdue: 1 }, { month: null, total: 1, highRisk: 1, overdue: 0 }],
    });
  });
  it('danh sách của một con số khớp đúng con số đó', () => {
    const size = (kind: Parameters<typeof inPregnancyList>[1], month?: string) => rows.filter((r) => inPregnancyList(r, kind, month, TODAY)).length;
    expect([size('ALL'), size('HIGH_RISK'), size('OVERDUE'), size('DUE_SOON'), size('ALL', '2027-01'), size('ALL', 'NONE'), size('HIGH_RISK', '2027-01')]).toEqual([4, 2, 1, 1, 2, 1, 0]);
  });

  it('đủ mốc: bỏ mốc tới sau lúc sinh, làm nơi khác tính là đã làm, từ chối thì không', () => {
    const service = (id: string, fromDay: number, toDay: number) => [{ technicalServiceId: id, fromDay, toDay }];
    const milestones = [
      { key: 'A', name: 'A', fromDay: 0, toDay: 97, services: service('s1', 0, 97), isActive: true },
      { key: 'B', name: 'B', fromDay: 168, toDay: 195, services: service('s2', 168, 195), isActive: true },
      { key: 'C', name: 'C', fromDay: 252, toDay: 280, services: [], isActive: true },
    ];
    const birth = { dueDate: '2026-12-01', results: [{ technicalServiceId: 's1', signedOn: '2026-04-10' }, { technicalServiceId: 's2', signedOn: '2026-08-20' }], marks: new Map() };
    const report = summarizeMilestones(milestones, [
      { ...birth, deliveredOn: '2026-10-20' }, // 34 tuần: chưa tới mốc C
      { ...birth, deliveredOn: '2026-11-30', marks: new Map([['C', { status: 'ELSEWHERE' as const }]]) },
      { ...birth, deliveredOn: '2026-11-30', marks: new Map([['C', { status: 'DECLINED' as const }]]) },
    ]);
    expect(report.full).toBe(2);
    expect(report.milestones.map((m) => [m.done, m.eligible])).toEqual([[3, 3], [3, 3], [1, 2]]);
  });

  it('gói: thu và hoàn tính trong kỳ, còn phải phục vụ là số dư cuối kỳ của mọi gói còn hiệu lực', () => {
    const pack = (extra: Partial<PackReportRow> = {}): PackReportRow => ({
      name: 'Trọn kỳ', status: 'PAID', paidOn: '2026-12-10', refundedOn: null, refundAmount: 0, totalAmount: 1_000_000, charges: [], episode: { closedOn: null, delivered: false },
      items: [{ quantity: 4, used: 1, packPrice: 200_000 }, { quantity: 1, used: 0, packPrice: 200_000 }], ...extra,
    });
    const { summary, packs } = summarizeMaternityPacks(
      [
        pack(),
        pack({ paidOn: '2026-11-01', charges: [{ on: '2026-12-05', amount: 150_000 }], totalAmount: 1_150_000 }), // bán kỳ trước, đổi gói kỳ này
        pack({ refundedOn: '2026-12-20', refundAmount: 800_000 }),
        pack({ refundedOn: '2027-01-05', refundAmount: 800_000 }), // hoàn sau kỳ: cuối kỳ vẫn còn nợ
        pack({ paidOn: '2026-05-01', episode: { closedOn: '2026-10-01', delivered: true } }), // quá 42 ngày sau sinh
      ],
      '2026-12-01',
      TODAY,
    );
    expect(summary).toEqual({ sold: 3, collected: 3_150_000, refunded: 800_000, usedTurns: 3, totalTurns: 15, remaining: 2_400_000 });
    expect(packs).toEqual([{ name: 'Trọn kỳ', ...summary }]);
  });
});
