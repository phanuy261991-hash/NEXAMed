import { describe, expect, it } from 'vitest';
import { emptyExam, examFromDraft, examRows, fillNormal, isEmptyExam } from './exam-view';

describe('Phiếu khám phụ khoa ở web', () => {
  it('"Tất cả bình thường" không đè kết quả đã ghi', () => {
    const findings = { ...emptyExam().findings, vagina: { status: 'ABNORMAL' as const, note: 'Đỏ' }, uterus: { status: 'NOT_EXAMINED' as const, note: '' } };
    const filled = fillNormal(findings);
    expect(filled.vagina).toEqual({ status: 'ABNORMAL', note: 'Đỏ' });
    expect(filled.uterus.status).toBe('NOT_EXAMINED');
    expect(filled.vulva.status).toBe('NORMAL');
  });

  it('còn vị trí chưa chọn loại thì chưa lưu được', () => {
    const mark = { diagram: 'CERVIX' as const, x: 10, y: 10, kind: '' as const, note: '' };
    expect(examFromDraft({ ...emptyExam(), marks: [mark] })).toBeNull();
    const ok = examFromDraft({ ...emptyExam(), marks: [{ ...mark, kind: 'POLYP' }] });
    expect(ok && isEmptyExam(ok)).toBe(false);
    expect(isEmptyExam(examFromDraft(emptyExam())!)).toBe(true);
  });

  it('dòng kết quả theo thứ tự khám, bỏ mục trống', () => {
    const c = examFromDraft({ ...emptyExam(), findings: { ...emptyExam().findings, vagina: { status: 'ABNORMAL', note: 'Đỏ' }, cervix: { status: 'NORMAL', note: '' } }, discharge: { amount: 'Nhiều', color: 'Vàng', texture: null, odor: null }, note: 'Hẹn lại' })!;
    expect(examRows(c)).toEqual([{ label: 'Âm đạo', value: 'Đỏ' }, { label: 'Khí hư', value: 'Lượng nhiều, vàng' }, { label: 'Cổ tử cung', value: 'Bình thường' }, { label: 'Ghi chú', value: 'Hẹn lại' }]);
  });
});
