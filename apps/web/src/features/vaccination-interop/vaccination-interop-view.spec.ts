import { describe, expect, it } from 'vitest';
import type { ImmunizationProfileResponse } from '@nexamed/shared';
import { formToRequest, joinMissing, needsPatientInfo, profileToForm, submissionNote, validateImmunizationForm } from './vaccination-interop-view';

const place = { sameAsCurrent: false, provinceCode: null, wardCode: null, detail: null };
const parent = { fullName: null, birthYear: null, nationalId: null };
const profile: ImmunizationProfileResponse = {
  patientId: '00000000-0000-4000-8000-000000000001',
  patientVersion: 3,
  profileVersion: null,
  nationalId: null,
  ethnicity: '1',
  nationality: 'VNM',
  current: { provinceCode: '79', wardCode: '27139', detail: null },
  permanent: { ...place, sameAsCurrent: true },
  hometown: { ...place, provinceCode: '79', wardCode: '27139', detail: 'Ấp 1' },
  birth: place,
  birthRegistration: place,
  father: parent,
  mother: { fullName: 'Mẹ', birthYear: 1994, nationalId: null },
  missing: [],
};
const now = new Date('2026-12-25T03:42:00Z');
const row = { missing: [], attempts: 0, nextAttemptAt: null, sentAt: null };

describe('hàng gửi mũi tiêm', () => {
  it('dòng phụ theo trạng thái', () => {
    const missing = [{ code: 'NATIONAL_ID', scope: 'PATIENT' as const, message: 'Số định danh cá nhân' }];
    expect(submissionNote({ ...row, status: 'NEEDS_INFO', missing }, true, now)).toBe('thiếu 1 mục');
    expect(submissionNote({ ...row, status: 'SENT', sentAt: '2026-12-25T01:56:00Z' }, true, now)).toBe('08:56');
    expect(submissionNote({ ...row, status: 'SENT', sentAt: '2026-12-24T09:06:00Z' }, true, now)).toBe('24/12/2026 16:06');
    expect(submissionNote({ ...row, status: 'FAILED', attempts: 2 }, true, now)).toBe('thử 2 lần');
    expect(submissionNote({ ...row, status: 'PENDING', nextAttemptAt: '2026-12-25T03:50:00Z' }, true, now)).toBe('thử lại lúc 10:50');
  });

  it('chưa bật gửi, hoặc đã tới giờ gửi, thì không hứa giờ thử lại', () => {
    expect(submissionNote({ ...row, status: 'PENDING', nextAttemptAt: '2026-12-25T03:50:00Z' }, false, now)).toBeNull();
    expect(submissionNote({ ...row, status: 'PENDING', nextAttemptAt: '2026-12-25T03:40:00Z' }, true, now)).toBeNull();
  });

  it('phân biệt mục thiếu ở hồ sơ với mục thiếu ở danh mục Vắc-xin', () => {
    const vaccine = { code: 'ANTIGEN', scope: 'VACCINE' as const, message: 'Kháng nguyên' };
    const patient = { code: 'BIRTH_PLACE', scope: 'PATIENT' as const, message: 'Nơi sinh (tỉnh, xã)' };
    expect(needsPatientInfo([vaccine])).toBe(false);
    expect(needsPatientInfo([vaccine, patient])).toBe(true);
    expect(joinMissing([vaccine, patient])).toBe('Kháng nguyên, nơi sinh');
  });
});

describe('biểu mẫu thông tin tiêm chủng quốc gia', () => {
  it('mở rồi lưu ngay thì giữ nguyên dữ liệu và phiên bản', () => {
    const req = formToRequest(profileToForm(profile), profile);
    expect(req).toMatchObject({ patientVersion: 3, profileVersion: null, nationalId: null, ethnicity: '1', nationality: 'VNM' });
    for (const k of ['permanent', 'hometown', 'birth', 'birthRegistration', 'father', 'mother'] as const) expect(req[k]).toEqual(profile[k]);
  });

  it('"Như nơi ở" không chép địa chỉ đã gõ', () => {
    const form = profileToForm(profile);
    form.hometown.sameAsCurrent = true;
    expect(formToRequest(form, profile).hometown).toEqual({ ...place, sameAsCurrent: true });
  });

  it('chỉ chặn định dạng sai, không chặn ô trống', () => {
    const form = profileToForm(profile);
    expect(validateImmunizationForm(form, 2026)).toEqual({});
    form.nationalId = '12 34';
    form.father.birthYear = '2090';
    form.mother.nationalId = '12';
    expect(Object.keys(validateImmunizationForm(form, 2026)).sort()).toEqual(['fatherYear', 'motherId', 'nationalId']);
  });
});
