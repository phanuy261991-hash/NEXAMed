import { describe, expect, it } from 'vitest';
import type { PrescriptionPregnancyCheck, PrescriptionWarning } from '@nexamed/shared';
import { pregnancySignBlock, pregnancyWarningDetail, pregnancyWarningDrug, pregnancyWarningTitle, pregnantFormState, questionOf, subjectDetail, subjectTitle } from './pregnancy-drug-view';

const TODAY = '2026-12-29';
const warning = (over: Partial<PrescriptionWarning> = {}, stage: NonNullable<PrescriptionWarning['pregnancy']>['stage'] = 'TRIMESTER_3'): PrescriptionWarning => ({
  kind: 'pregnancy',
  label: 'Hoạt chất A',
  drugNames: ['Thuốc A'],
  key: 'k',
  acknowledged: null,
  severity: 'CONTRAINDICATED',
  pregnancy: { stage, reason: 'Lý do thử.', alternative: 'Thuốc B', source: 'Nguồn thử', note: null },
  ...over,
});
const check = (over: Partial<PrescriptionPregnancyCheck> = {}): PrescriptionPregnancyCheck => ({
  blockEnabled: true,
  subject: { status: 'PREGNANT', source: 'EPISODE', gestationalDays: 240, dueDate: null, answeredByName: null, answeredAt: null },
  question: null,
  defaultRulesPending: false,
  noRuleDrugNames: [],
  unverifiedDrugNames: [],
  ...over,
});

describe('cảnh báo thuốc cho thai phụ', () => {
  it('tiêu đề theo mức và giai đoạn', () => {
    expect(pregnancyWarningTitle(warning())).toBe('Không dùng cho thai 3 tháng cuối');
    expect(pregnancyWarningTitle(warning({}, 'PREGNANT_UNKNOWN'))).toBe('Không dùng khi mang thai');
    expect(pregnancyWarningTitle(warning({}, 'BREASTFEEDING'))).toBe('Không dùng khi cho con bú');
    expect(pregnancyWarningTitle(warning({ severity: 'CAUTION' }))).toBe('Thận trọng khi mang thai');
    expect(pregnancyWarningTitle(warning({ severity: 'CAUTION' }, 'BREASTFEEDING'))).toBe('Thận trọng khi cho con bú');
  });

  it('dòng phụ không lặp dấu chấm, bỏ phần trống; thuốc đang dùng ghi nguồn', () => {
    expect(pregnancyWarningDetail(warning())).toBe('Lý do thử. Thay bằng: Thuốc B. Nguồn: Nguồn thử.');
    const w = warning({ pregnancy: { stage: 'TRIMESTER_1', reason: null, alternative: null, source: 'Nguồn thử', note: 'đang dùng ngoài phòng khám' } });
    expect(pregnancyWarningDetail(w)).toBe('Nguồn: Nguồn thử.');
    expect(pregnancyWarningDrug(w)).toBe('Thuốc A (đang dùng ngoài phòng khám)');
  });

  it('chỉ chặn ký khi bật chặn và còn thuốc chống chỉ định chưa bỏ qua', () => {
    expect(pregnancySignBlock(check(), [warning()])).toBe('Có thuốc không dùng cho thai phụ. Đổi thuốc hoặc bỏ qua kèm lý do.');
    expect(pregnancySignBlock(check({ subject: { ...check().subject!, status: 'BREASTFEEDING' } }), [warning()])).toContain('người cho con bú');
    expect(pregnancySignBlock(check({ blockEnabled: false }), [warning()])).toBe('');
    expect(pregnancySignBlock(check(), [warning({ severity: 'CAUTION' })])).toBe('');
    expect(pregnancySignBlock(check(), [warning({ acknowledged: { at: '', byName: '', reason: 'x' } })])).toBe('');
    expect(pregnancySignBlock(null, [warning()])).toBe('');
  });
});

describe('tình trạng người bệnh', () => {
  it('tuổi thai và ba giai đoạn ở đúng mốc', () => {
    const title = (gestationalDays: number | null) => subjectTitle({ status: 'PREGNANT', gestationalDays });
    expect(title(240)).toBe('Đang mang thai, 34 tuần 2 ngày (3 tháng cuối)');
    expect(title(97)).toContain('3 tháng đầu');
    expect(title(98)).toContain('3 tháng giữa');
    expect(title(195)).toContain('3 tháng giữa');
    expect(title(196)).toContain('3 tháng cuối');
    expect(title(null)).toBe('Đang mang thai, chưa rõ tuổi thai');
  });

  it('nguồn thông tin: hồ sơ thai kỳ hoặc người trả lời', () => {
    const s = check().subject!;
    expect(subjectDetail({ ...s, dueDate: '2027-02-06' }, TODAY)).toBe('Theo hồ sơ thai kỳ, dự sinh 06/02/2027');
    expect(subjectDetail(s, TODAY)).toBe('Theo hồ sơ thai kỳ');
    const answer = { ...s, source: 'ANSWER' as const, answeredByName: 'BS. A', answeredAt: '2026-12-29T02:12:00.000Z' };
    expect(subjectDetail(answer, TODAY)).toBe('BS. A ghi lúc 09:12');
    expect(subjectDetail(answer, '2026-12-30')).toBe('BS. A ghi lúc 09:12 ngày 29/12/2026');
  });

  it('câu hỏi: lần đầu ba nút, lần sau nhắc câu trả lời cũ', () => {
    expect(questionOf(null).options.map((o) => o.label)).toEqual(['Không', 'Đang mang thai', 'Đang cho con bú']);
    const q = questionOf({ status: 'BREASTFEEDING', encounterDate: '2026-12-02' });
    expect(q.detail).toBe('Lần khám 02/12/2026: đang cho con bú.');
    expect(q.options.map((o) => o.label)).toEqual(['Vẫn cho con bú', 'Không', 'Đang mang thai']);
  });
});

describe('hộp Đang mang thai', () => {
  const form = (over: Partial<Parameters<typeof pregnantFormState>[0]>) => pregnantFormState({ mode: 'LMP', lmp: '', weeks: '', days: '', ...over }, TODAY);

  it('kinh cuối: tính tuổi thai, ngày dự sinh; chặn ngày sau hôm nay và từ 42 tuần', () => {
    expect(form({ lmp: '2026-11-02' })).toEqual({ body: { status: 'PREGNANT', lmp: '2026-11-02' }, days: 57, dueDate: '2027-08-09', error: null });
    expect(form({}).body).toBeNull();
    expect(form({ lmp: '2026-12-30' }).error).toContain('sau hôm nay');
    expect(form({ lmp: '2026-03-10' }).error).toContain('42 tuần');
    expect(form({ lmp: '2026-03-11' }).days).toBe(293);
  });

  it('tuổi thai: tuần và ngày lẻ', () => {
    expect(form({ mode: 'AGE', weeks: '8', days: '1' })).toMatchObject({ body: { status: 'PREGNANT', gestationalDays: 57 }, dueDate: '2027-08-09' });
    expect(form({ mode: 'AGE', weeks: '8' }).days).toBe(56);
    for (const bad of [{ weeks: '' }, { weeks: '42' }, { weeks: 'a' }, { weeks: '8', days: '7' }]) expect(form({ mode: 'AGE', ...bad }).body).toBeNull();
  });

  it('chưa rõ tuổi thai vẫn lưu được', () => {
    expect(form({ mode: 'UNKNOWN' })).toEqual({ body: { status: 'PREGNANT' }, days: null, dueDate: null, error: null });
  });
});
