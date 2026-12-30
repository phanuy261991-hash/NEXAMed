import { describe, expect, it } from 'vitest';
import { COUNSELING_TOPICS, abortionBlockers, abortionGestationalDays, abortionPerformedAt, abortionStepDone, currentAbortionMethod, type AbortionContent } from './abortion-record';

const guardian = { fullName: 'A', relationship: 'Mẹ', idNumber: '1', phone: '0900000001', present: true };
const content = (patch: Record<string, unknown> = {}): AbortionContent =>
  ({
    assessment: { datingBasis: 'LMP', lmpOn: '2026-11-11', ultrasoundOn: null, ultrasoundDays: null, method: 'MEDICAL', contraindications: [], cautions: [], assessedOn: '2026-12-30' },
    counseling: { topics: [...COUNSELING_TOPICS], decisionConfirmed: true },
    consent: { patientSigned: true, guardian, guardianSigned: true },
    procedure: null,
    pastProcedures: [],
    doses: [],
    reviews: [],
    ...patch,
  }) as unknown as AbortionContent;
const adult = { minor: false, on: '2026-12-30' };

describe('hồ sơ phá thai', () => {
  it('tuổi thai theo kinh cuối hoặc siêu âm', () => {
    expect(abortionGestationalDays({ datingBasis: 'LMP', lmpOn: '2026-11-11', ultrasoundOn: '2026-12-20', ultrasoundDays: 10 }, '2026-12-30')).toBe(49);
    expect(abortionGestationalDays({ datingBasis: 'ULTRASOUND', lmpOn: '2026-11-11', ultrasoundOn: '2026-12-20', ultrasoundDays: 45 }, '2026-12-30')).toBe(55);
    expect(abortionGestationalDays({ datingBasis: 'ULTRASOUND', lmpOn: '2026-11-11', ultrasoundOn: null, ultrasoundDays: null }, '2026-12-30')).toBeNull();
  });

  it('đủ 12 tuần 0 ngày vẫn làm được, thêm một ngày thì chặn', () => {
    const at = (lmpOn: string) => abortionBlockers(content({ assessment: { ...content().assessment, lmpOn } }), adult);
    expect(at('2026-10-07')).toEqual([]);
    expect(at('2026-10-06')).toHaveLength(1);
  });

  it('xử trí sót không xét lại tuổi thai, thai còn tiến triển thì vẫn xét', () => {
    const late = { assessment: { ...content().assessment, lmpOn: '2026-10-01' } };
    expect(abortionBlockers(content({ ...late, reviews: [{ outcome: 'INCOMPLETE', management: 'VACUUM' }] }), adult)).toEqual([]);
    expect(abortionBlockers(content({ ...late, reviews: [{ outcome: 'ONGOING', management: 'VACUUM' }] }), adult)).toHaveLength(1);
  });

  it('thiếu tư vấn, thiếu cam kết; dưới 18 thiếu người giám hộ', () => {
    expect(abortionBlockers(content({ counseling: null, consent: null }), adult)).toHaveLength(2);
    expect(abortionBlockers(content({ counseling: { topics: COUNSELING_TOPICS.slice(1), decisionConfirmed: true } }), adult)).toHaveLength(1);
    const minor = { ...adult, minor: true };
    expect(abortionBlockers(content(), minor)).toEqual([]);
    expect(abortionBlockers(content({ consent: { patientSigned: true, guardian: { ...guardian, present: false }, guardianSigned: false } }), minor)).toHaveLength(2);
    expect(abortionStepDone(content({ consent: { patientSigned: true, guardian: null, guardianSigned: false } }), true).CONSENT).toBe(false);
  });

  it('xử trí ở lần khám lại thay phương pháp ban đầu; ngày thực hiện là lần đầu tiên', () => {
    const c = content({ doses: [{ takenAt: '2026-12-30T02:00:00.000Z' }], reviews: [{ outcome: 'INCOMPLETE', management: 'VACUUM' }] });
    expect(currentAbortionMethod(c)).toBe('VACUUM');
    expect(abortionStepDone(c, false).PERFORM).toBe(false);
    expect(abortionPerformedAt({ ...c, procedure: { startedAt: '2027-01-10T02:00:00.000Z' } as AbortionContent['procedure'] })).toBe('2026-12-30T02:00:00.000Z');
    expect(abortionPerformedAt(content())).toBeNull();
  });
});
