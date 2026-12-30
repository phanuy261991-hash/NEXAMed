import { describe, expect, it } from 'vitest';
import { addMonths, isScreeningAbnormal, screeningActionText, screeningDueOn, screeningNeedsReason, screeningResultSchema, screeningResultText, suggestScreeningStep, type HpvType, type ScreeningMethod, type ScreeningPoint } from './cervical-screening';
import { DEFAULT_CONTRACEPTIVE_TYPES, contraceptiveDurationText, contraceptiveExpiresOn, injectionTiming } from './contraception';
import { emptyProcedureInput, isDeviceBlockedByPregnancy, procedureInputSchema, procedureIssues, type ProcedureInput } from './procedure-record';

type P = Omit<ScreeningPoint, 'id'>;
const pt = (method: ScreeningMethod, outcome: string, performedOn = '2026-12-30', hpvTypes: HpvType[] = [], awaitingHistology = false): P => ({ method, outcome, performedOn, hpvTypes, awaitingHistology });
const next = (target: P, earlier: P[] = [], age = 38) => {
  const s = suggestScreeningStep(target, earlier, age);
  return [s.action, s.months];
};

describe('suggestScreeningStep (QĐ 3792/QĐ-BYT)', () => {
  it.each<[string, P, P[], [string | null, number]]>([
    ['HPV âm', pt('HPV', 'NEGATIVE'), [], ['HPV', 60]],
    ['HPV 16', pt('HPV', 'POSITIVE', undefined, ['16']), [], ['COLPOSCOPY', 0]],
    ['HPV 18 kèm týp khác', pt('HPV', 'POSITIVE', undefined, ['18', 'OTHER']), [], ['COLPOSCOPY', 0]],
    ['12 týp khác', pt('HPV', 'POSITIVE', undefined, ['OTHER']), [], ['CYTOLOGY', 0]],
    ['HPV dương không ghi týp', pt('HPV', 'POSITIVE'), [], [null, 0]],
    ['HPV không đạt', pt('HPV', 'UNSATISFACTORY'), [], ['HPV', 0]],
    ['12 týp khác rồi NILM', pt('CYTOLOGY', 'NILM'), [pt('HPV', 'POSITIVE', '2026-12-01', ['OTHER'])], ['HPV', 12]],
    ['12 týp khác rồi ASC-US', pt('CYTOLOGY', 'ASC_US'), [pt('HPV', 'POSITIVE', '2026-12-01', ['OTHER'])], ['COLPOSCOPY', 0]],
    ['NILM', pt('CYTOLOGY', 'NILM'), [], ['CYTOLOGY', 36]],
    ['ASC-US', pt('CYTOLOGY', 'ASC_US'), [], ['HPV', 0]],
    ['ASC-US rồi HPV âm', pt('HPV', 'NEGATIVE'), [pt('CYTOLOGY', 'ASC_US', '2026-12-01')], ['CYTOLOGY', 36]],
    ['ASC-US rồi HPV khác dương', pt('HPV', 'POSITIVE', undefined, ['OTHER']), [pt('CYTOLOGY', 'ASC_US', '2026-12-01')], ['COLPOSCOPY', 0]],
    ['LSIL', pt('CYTOLOGY', 'LSIL'), [], ['COLPOSCOPY', 0]],
    ['LSIL dù HPV âm', pt('CYTOLOGY', 'LSIL'), [pt('HPV', 'NEGATIVE')], ['COLPOSCOPY', 0]],
    ['làm chung đều âm', pt('CYTOLOGY', 'NILM'), [pt('HPV', 'NEGATIVE')], ['HPV', 60]],
    ['làm chung lặp lại đều âm', pt('CYTOLOGY', 'NILM'), [pt('HPV', 'NEGATIVE'), pt('HPV', 'POSITIVE', '2025-12-20', ['OTHER'])], ['HPV', 36]],
    ['VIA âm', pt('VIA', 'NEGATIVE'), [], ['VIA', 36]],
    ['VIA âm sau HPV dương', pt('VIA', 'NEGATIVE'), [pt('HPV', 'POSITIVE', '2026-12-10', ['OTHER'])], ['HPV', 12]],
    ['VIA dương', pt('VIA', 'POSITIVE'), [], ['TREATMENT', 0]],
    ['VIA nghi ung thư', pt('VIA', 'SUSPECT'), [], ['TRANSFER', 0]],
    ['soi âm sau HPV', pt('COLPOSCOPY', 'NORMAL'), [pt('HPV', 'POSITIVE', '2026-11-01', ['16'])], ['CYTOLOGY', 24]],
    ['soi âm sau tế bào', pt('COLPOSCOPY', 'NORMAL'), [pt('CYTOLOGY', 'LSIL', '2026-11-01')], ['CYTOLOGY', 36]],
    ['soi âm không rõ trước đó', pt('COLPOSCOPY', 'NORMAL'), [], [null, 0]],
    ['soi bất thường không sinh thiết', pt('COLPOSCOPY', 'GRADE1'), [], ['TREATMENT', 0]],
    ['soi chờ giải phẫu bệnh', pt('COLPOSCOPY', 'GRADE2', undefined, [], true), [], [null, 0]],
    ['soi nghi xâm lấn', pt('COLPOSCOPY', 'SUSPECT', undefined, [], true), [], ['TRANSFER', 0]],
    ['sinh thiết lành', pt('HISTOLOGY', 'BENIGN'), [], ['CYTOLOGY', 24]],
    ['CIN 1', pt('HISTOLOGY', 'CIN1'), [], ['CYTOLOGY', 12]],
    ['CIN 2', pt('HISTOLOGY', 'CIN2'), [], ['TREATMENT', 0]],
    ['ung thư', pt('HISTOLOGY', 'CANCER'), [], ['TRANSFER', 0]],
    ['sau điều trị', pt('TREATMENT', 'LEEP'), [], ['HPV', 12]],
    ['HPV âm nhưng mới điều trị', pt('HPV', 'NEGATIVE'), [pt('TREATMENT', 'LEEP', '2025-12-30')], [null, 0]],
    ['kết quả làm sau không tính', pt('HPV', 'NEGATIVE', '2026-01-01'), [pt('CYTOLOGY', 'LSIL', '2026-06-01')], ['HPV', 60]],
  ])('%s', (_name, target, earlier, expected) => {
    expect(next(target, earlier)).toEqual(expected);
  });

  it('từ 65 tuổi, hai lần liên tiếp bình thường thì dừng', () => {
    const now = pt('HPV', 'NEGATIVE');
    expect(next(now, [pt('CYTOLOGY', 'NILM', '2023-01-01')], 66)[0]).toBe('STOP');
    expect(next(now, [pt('CYTOLOGY', 'LSIL', '2023-01-01')], 66)[0]).toBe('HPV');
    expect(next(now, [], 66)[0]).toBe('HPV');
  });
});

describe('tầm soát: chữ, ngày hẹn, lý do', () => {
  it('ghi rõ týp', () => {
    expect(screeningResultText(pt('HPV', 'POSITIVE', undefined, ['16', 'OTHER']))).toBe('Dương tính týp 16 và 12 týp khác');
    expect(screeningResultText(pt('HPV', 'POSITIVE'))).toBe('Dương tính, không ghi týp');
    expect(screeningActionText('CYTOLOGY', pt('CYTOLOGY', 'NILM'))).toBe('Tầm soát lại');
    expect(screeningActionText('CYTOLOGY', pt('HPV', 'POSITIVE'))).toBe('Làm tế bào');
    expect(isScreeningAbnormal(pt('TREATMENT', 'LEEP'))).toBe(false);
  });
  it('phân loại phải hợp phương pháp', () => {
    expect(screeningResultSchema.safeParse({ method: 'HPV', outcome: 'NILM', hpvTypes: [] }).success).toBe(false);
    expect(screeningResultSchema.safeParse({ method: 'HPV', outcome: 'NEGATIVE', hpvTypes: ['16'] }).success).toBe(false);
  });
  it('cộng tháng không tràn cuối tháng, làm ngay thì hẹn hôm nay', () => {
    expect(addMonths('2026-11-30', 3)).toBe('2027-02-28');
    expect(screeningDueOn('2026-01-01', 0, '2026-12-30')).toBe('2026-12-30');
  });
  it('khác gợi ý hoặc hẹn muộn hẳn thì cần lý do', () => {
    const s = suggestScreeningStep(pt('CYTOLOGY', 'ASC_US'), [], 38);
    const need = (action: 'HPV' | 'CYTOLOGY' | 'TRANSFER', due: string) => screeningNeedsReason(s, '2026-12-30', '2026-12-30', action, due);
    expect(need('HPV', '2026-12-30')).toBe(false);
    expect(need('CYTOLOGY', '2027-12-30')).toBe(false);
    expect(need('HPV', '2027-06-30')).toBe(true);
    expect(need('TRANSFER', '2026-12-30')).toBe(true);
  });
});

describe('tránh thai', () => {
  it('tính hạn thay', () => {
    const tcu = DEFAULT_CONTRACEPTIVE_TYPES[0]!;
    expect(contraceptiveExpiresOn(tcu, '2026-12-30')).toBe('2036-12-30');
    expect([contraceptiveDurationText(120), contraceptiveDurationText(3)]).toEqual(['10 năm', '3 tháng']);
  });
  it('so ngày tiêm với ngày hẹn', () => {
    const t = (on: string) => injectionTiming('2026-11-10', 28, on).status;
    expect([t('2026-10-26'), t('2026-10-27'), t('2026-11-10'), t('2026-12-08'), t('2026-12-09')]).toEqual(['TOO_EARLY', 'EARLY', 'ON_TIME', 'LATE', 'TOO_LATE']);
    expect(injectionTiming(null, 28, '2026-12-30').status).toBe('FIRST');
  });
});

describe('procedureIssues', () => {
  const ctx = { now: '2026-12-30T05:00:00.000Z', performedOn: '2026-12-30', pregnant: false, inflamed: false };
  const done = (form: Parameters<typeof emptyProcedureInput>[0], patch: Partial<ProcedureInput> = {}): ProcedureInput => ({
    ...emptyProcedureInput(form),
    startedAt: '2026-12-30T02:00:00.000Z',
    endedAt: '2026-12-30T02:15:00.000Z',
    doctorId: '01a269a1-afaa-725a-af13-567938a5b813',
    complication: 'NONE',
    ...patch,
  });
  it('phiếu trống lưu nháp được, ký thì báo thiếu', () => {
    expect(procedureInputSchema.safeParse(emptyProcedureInput('IUD')).success).toBe(true);
    expect(Object.keys(procedureIssues('IUD', emptyProcedureInput('IUD'), ctx)).sort()).toEqual(['action', 'complication', 'doctorId', 'endedAt', 'startedAt']);
  });
  it('từng mẫu phiếu', () => {
    const device = emptyProcedureInput('IUD').device!;
    expect(procedureIssues('IUD', done('IUD', { device: { ...device, action: 'REMOVE' } }), ctx)).toEqual({ removeReason: 'Ghi lý do tháo.' });
    expect(Object.keys(procedureIssues('IMPLANT', done('IMPLANT', { device: { ...device, action: 'NEW' } }), ctx)).sort()).toEqual(['expiresOn', 'site', 'typeCode']);
    expect(Object.keys(procedureIssues('COLPOSCOPY', done('COLPOSCOPY'), ctx)).sort()).toEqual(['adequacy', 'impression']);
    expect(procedureIssues('CERVICAL_TREATMENT', done('CERVICAL_TREATMENT'), ctx)).toEqual({ method: 'Chọn phương pháp.' });
    expect(procedureIssues('OTHER', done('OTHER'), ctx)).toEqual({ description: 'Ghi diễn biến.' });
    expect(procedureIssues('OTHER', done('OTHER', { description: 'x', complication: 'PERFORATION' }), ctx)).toHaveProperty('complication');
  });
  it('đang mang thai, viêm cấp', () => {
    const device = emptyProcedureInput('IUD').device!;
    expect(isDeviceBlockedByPregnancy({ device: { ...device, action: 'NEW' } }, true)).toBe(true);
    expect(isDeviceBlockedByPregnancy({ device: { ...device, action: 'REMOVE' } }, true)).toBe(false);
    expect(procedureIssues('OTHER', done('OTHER', { description: 'x' }), { ...ctx, inflamed: true })).toHaveProperty('overrideReason');
    expect(procedureIssues('IMPLANT', done('IMPLANT', { device: { ...device, action: 'REMOVE', removeReason: 'x' } }), { ...ctx, inflamed: true })).toEqual({});
  });
  it('giờ không hợp lệ', () => {
    expect(procedureIssues('OTHER', done('OTHER', { description: 'x', endedAt: '2026-12-30T01:00:00.000Z' }), ctx)).toEqual({ endedAt: 'Phải sau giờ bắt đầu.' });
    expect(procedureIssues('OTHER', done('OTHER', { description: 'x', endedAt: '2026-12-30T06:00:00.000Z' }), ctx)).toEqual({ endedAt: 'Không được sau bây giờ.' });
  });
});
