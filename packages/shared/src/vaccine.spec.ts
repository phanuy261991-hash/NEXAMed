import { describe, expect, it } from 'vitest';
import {
  createVaccineRequestSchema,
  findVaccineScheduleProblem,
  formatVaccineDoseCount,
  replaceVaccineDosesRequestSchema,
  type VaccineDoseInput,
} from './vaccine';

const dose = (over: Partial<VaccineDoseInput> & { doseNo: number }): VaccineDoseInput => ({
  isBooster: false,
  minAge: { value: 2, unit: 'MONTH' },
  recommendedAge: null,
  minInterval: null,
  note: null,
  ...over,
});

describe('findVaccineScheduleProblem', () => {
  it('lịch hợp lệ kiểu DPT: 3 mũi cơ bản + 1 nhắc lại', () => {
    expect(
      findVaccineScheduleProblem([
        dose({ doseNo: 1 }),
        dose({ doseNo: 2, minAge: { value: 3, unit: 'MONTH' }, minInterval: { value: 4, unit: 'WEEK' } }),
        dose({ doseNo: 3, minAge: { value: 4, unit: 'MONTH' }, minInterval: { value: 4, unit: 'WEEK' } }),
        dose({ doseNo: 4, isBooster: true, minAge: { value: 18, unit: 'MONTH' }, minInterval: { value: 6, unit: 'MONTH' } }),
      ]),
    ).toBeNull();
  });

  it('lịch rỗng là hợp lệ (vắc-xin chưa khai lịch)', () => {
    expect(findVaccineScheduleProblem([])).toBeNull();
  });

  it('số mũi phải liên tục từ 1, không trùng', () => {
    expect(findVaccineScheduleProblem([dose({ doseNo: 2 })])).toMatch(/liên tục từ 1/);
    expect(findVaccineScheduleProblem([dose({ doseNo: 1 }), dose({ doseNo: 1 })])).toMatch(/liên tục từ 1/);
  });

  it('mũi 1 không có khoảng cách so với mũi trước', () => {
    expect(findVaccineScheduleProblem([dose({ doseNo: 1, minInterval: { value: 4, unit: 'WEEK' } })])).toMatch(/Mũi 1/);
  });

  it('mũi nhắc lại phải đứng sau mọi mũi cơ bản', () => {
    expect(findVaccineScheduleProblem([dose({ doseNo: 1, isBooster: true }), dose({ doseNo: 2 })])).toMatch(/mũi cơ bản phải đứng trước/);
  });

  it('tuổi khuyến nghị không nhỏ hơn tuổi tối thiểu (so qua ngày, khác đơn vị)', () => {
    expect(findVaccineScheduleProblem([dose({ doseNo: 1, minAge: { value: 2, unit: 'MONTH' }, recommendedAge: { value: 30, unit: 'DAY' } })])).toMatch(/khuyến nghị/);
    expect(findVaccineScheduleProblem([dose({ doseNo: 1, minAge: { value: 2, unit: 'MONTH' }, recommendedAge: { value: 3, unit: 'MONTH' } })])).toBeNull();
  });

  it('tuổi tối thiểu không giảm dần theo số mũi', () => {
    expect(findVaccineScheduleProblem([dose({ doseNo: 1, minAge: { value: 6, unit: 'MONTH' } }), dose({ doseNo: 2, minAge: { value: 3, unit: 'MONTH' } })])).toMatch(/không được nhỏ hơn mũi 1/);
  });
});

describe('replaceVaccineDosesRequestSchema', () => {
  it('chuẩn hoá ô trống thành null và trả lỗi cụ thể khi lịch sai', () => {
    const ok = replaceVaccineDosesRequestSchema.parse({ version: 1, doses: [{ doseNo: 1, minAge: { value: 0, unit: 'DAY' }, note: '   ' }] });
    expect(ok.doses[0]).toMatchObject({ isBooster: false, recommendedAge: null, minInterval: null, note: null });
    const bad = replaceVaccineDosesRequestSchema.safeParse({ version: 1, doses: [{ doseNo: 3, minAge: { value: 0, unit: 'DAY' } }] });
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.issues[0]?.message).toMatch(/liên tục từ 1/);
  });

  it('chặn quá 20 mũi và tuổi ngoài khoảng', () => {
    const many = Array.from({ length: 21 }, (_, i) => ({ doseNo: i + 1, minAge: { value: 1, unit: 'YEAR' } }));
    expect(replaceVaccineDosesRequestSchema.safeParse({ version: 1, doses: many }).success).toBe(false);
    expect(replaceVaccineDosesRequestSchema.safeParse({ version: 1, doses: [{ doseNo: 1, minAge: { value: -1, unit: 'DAY' } }] }).success).toBe(false);
  });
});

describe('createVaccineRequestSchema', () => {
  it('cắt khoảng trắng, phòng bệnh và dặn dò trống → null, tên trống bị từ chối', () => {
    expect(createVaccineRequestSchema.parse({ name: '  Viêm gan B ', disease: ' ', postVaccinationAdvice: ' ' })).toEqual({ name: 'Viêm gan B', disease: null, postVaccinationAdvice: null });
    expect(createVaccineRequestSchema.parse({ name: 'Viêm gan B', postVaccinationAdvice: ' Theo dõi sốt ' }).postVaccinationAdvice).toBe('Theo dõi sốt');
    expect(createVaccineRequestSchema.safeParse({ name: '   ' }).success).toBe(false);
  });
});

describe('formatVaccineDoseCount', () => {
  it('định dạng số mũi', () => {
    expect(formatVaccineDoseCount(3, 1)).toBe('3 + 1 nhắc lại');
    expect(formatVaccineDoseCount(2, 0)).toBe('2 mũi');
    expect(formatVaccineDoseCount(0, 0)).toBe('Chưa có lịch');
  });
});
