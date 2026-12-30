import { describe, expect, it } from 'vitest';
import type { AbortionDose } from '@nexamed/shared';
import { blockersText, currentStep, daysBetween, doseGap, isAbortionDrugName, plannedDose, toReviewDraft, toReviewInput, validateReview } from './abortion-view';

const mife = { drug: 'MIFEPRISTONE', dose: 200, route: 'ORAL', place: 'CLINIC', takenAt: '2026-12-30T02:00:00.000Z', note: '' } as AbortionDose;
const steps = { ASSESSMENT: true, COUNSELING: true, CONSENT: false, PERFORM: false, RESULT: false };

describe('hiển thị hồ sơ phá thai', () => {
  it('bước đang làm', () => {
    expect(currentStep({ steps, status: 'OPEN' })).toBe('CONSENT');
    expect(currentStep({ steps, status: 'COMPLETED' })).toBe('RESULT');
    expect(currentStep({ steps, status: 'CANCELLED' })).toBe('ASSESSMENT');
  });

  it('lần thuốc dự kiến: mifepristone, rồi misoprostol sau 24 đến 48 giờ, quá 9 tuần thì tại phòng khám', () => {
    expect(plannedDose([], true)?.drug).toBe('MIFEPRISTONE');
    expect(plannedDose([mife], true)).toMatchObject({ drug: 'MISOPROSTOL', place: 'HOME', from: '2026-12-31T02:00:00.000Z', to: '2027-01-01T02:00:00.000Z' });
    expect(plannedDose([mife], false)?.place).toBe('CLINIC');
    expect(plannedDose([mife, { ...mife, drug: 'MISOPROSTOL' }], true)).toBeNull();
  });

  it('khoảng cách giữa hai thuốc, tính cả hai đầu', () => {
    const at = (takenAt: string) => doseGap({ drug: 'MISOPROSTOL', takenAt }, [mife]);
    expect(at('2026-12-31T02:00:00.000Z')?.ok).toBe(true);
    expect(at('2027-01-01T02:00:00.000Z')?.ok).toBe(true);
    expect(at('2026-12-31T01:59:00.000Z')).toEqual({ ok: false, text: 'Cách lần dùng mifepristone 23 giờ 59 phút, ngoài khoảng 24 đến 48 giờ.' });
    expect(at('2026-12-29T02:00:00.000Z')).toBeNull();
    expect(doseGap({ drug: 'MIFEPRISTONE', takenAt: mife.takenAt }, [mife])).toBeNull();
  });

  it('kết quả: ràng buộc theo từng nhánh và bỏ ô đã ẩn', () => {
    const ctx = { today: '2027-01-13', performedOn: '2026-12-30', medical: true, amend: false };
    const d = { ...toReviewDraft(null, 'PILL' as never), expelledOn: '2027-01-01', transferTo: 'BV Từ Dũ', management: 'TRANSFER' };
    expect(Object.keys(validateReview(d, ctx))).toEqual(['outcome']);
    expect(validateReview({ ...d, outcome: 'COMPLETE' }, ctx)).toEqual({});
    expect(validateReview({ ...d, outcome: 'COMPLETE', expelledOn: '2026-12-29' }, ctx).expelledOn).toBeTruthy();
    expect(validateReview({ ...d, outcome: 'COMPLETE', expelledOn: '' }, { ...ctx, medical: false })).toEqual({});
    expect(validateReview({ ...d, outcome: 'ONGOING', management: 'VACUUM' }, ctx).followUpOn).toBeTruthy();
    expect(toReviewInput({ ...d, outcome: 'COMPLETE' })).toMatchObject({ management: null, transferTo: '', expelledOn: '2027-01-01' });
    expect(toReviewInput({ ...d, outcome: 'INCOMPLETE' })).toMatchObject({ management: 'TRANSFER', transferTo: 'BV Từ Dũ', expelledOn: null });
  });

  it('nhận thuốc trong đơn, gộp điều còn thiếu, đếm ngày', () => {
    expect(isAbortionDrugName({ drugName: 'Mifestad 200', activeIngredient: 'Mifepriston 200mg' })).toBe(true);
    expect(isAbortionDrugName({ drugName: 'Paracetamol', activeIngredient: null })).toBe(false);
    expect(blockersText(['Chưa tư vấn.', 'Người bệnh chưa ký giấy cam kết.'])).toBe('Chưa đủ để thực hiện: chưa tư vấn; người bệnh chưa ký giấy cam kết.');
    expect(daysBetween('2026-12-28', '2026-12-30')).toBe(2);
  });
});
