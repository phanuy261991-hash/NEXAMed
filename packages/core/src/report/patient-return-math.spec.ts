import { describe, expect, it } from 'vitest';
import { REPORT_AGE_BANDS, REPORT_AGE_GROUPS } from '@nexamed/shared';
import { summarizeReturnRate, type ReturnRaw } from './patient-return-math';

const raw = (over: Partial<ReturnRaw>): ReturnRaw => ({ month: '2026-01', ageBand: 'Y1_TO_6Y', diseaseCode: 'J00-J06', diseaseName: 'Hô hấp trên', patients: 0, matured: 0, returned: 0, scheduled: 0, ...over });

describe('summarizeReturnRate', () => {
  const rows = [
    raw({ patients: 6, matured: 6, returned: 4, scheduled: 1 }),
    raw({ month: '2026-02', ageBand: 'UNDER_2M', diseaseCode: 'A00-A09', diseaseName: 'Đường ruột', patients: 3, matured: 1, returned: 1, scheduled: 1 }),
    raw({ month: '2026-03', diseaseCode: null, diseaseName: '', patients: 5 }),
  ];

  it('mẫu số là người đã đủ ngày; tự quay lại + theo hẹn = quay lại, cả số người lẫn phần trăm', () => {
    const { summary } = summarizeReturnRate(rows, ['2026-01', '2026-02', '2026-03'], null);
    expect(summary).toEqual({ patients: 14, matured: 7, returned: 5, scheduled: 2, self: 3, returnedPercent: 71.4, scheduledPercent: 28.6, selfPercent: 42.8 });
  });

  it('tháng chưa ai đủ ngày có tỷ lệ null, tháng trống vẫn hiện', () => {
    const { byMonth } = summarizeReturnRate(rows, ['2026-01', '2026-02', '2026-03', '2026-04'], null);
    expect(byMonth[2]).toMatchObject({ patients: 5, matured: 0, returnedPercent: null, selfPercent: null });
    expect(byMonth[3]).toMatchObject({ month: '2026-04', patients: 0 });
  });

  it('theo tuổi bỏ nhóm trống; theo bệnh bỏ người chưa có chẩn đoán, cắt theo giới hạn nhưng báo đủ số nhóm', () => {
    const r = summarizeReturnRate(rows, [], 1);
    expect(r.byAge.map((a) => [a.name, a.patients])).toEqual([['Dưới 2 tháng', 3], ['1 đến dưới 6 tuổi', 11]]);
    expect(r.byDisease.map((d) => d.code)).toEqual(['J00-J06']);
    expect(r.diseaseGroupCount).toBe(2);
  });
});

it('sáu nhóm tuổi nối liền nhau, không hở và không chồng', () => {
  const defs = REPORT_AGE_BANDS.map((b) => REPORT_AGE_GROUPS[b]);
  expect(defs[0]!.minMonths).toBeNull();
  expect(defs.at(-1)!.maxMonths).toBeNull();
  for (let i = 1; i < defs.length; i += 1) expect(defs[i]!.minMonths).toBe(defs[i - 1]!.maxMonths);
});
