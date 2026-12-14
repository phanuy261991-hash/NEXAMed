import { describe, expect, it } from 'vitest';
import { findVaccineScheduleProblem, type VaccineDoseInput } from '@nexamed/shared';
import { BYT_VACCINE_SCHEDULES } from './byt-schedule';

describe('BYT_VACCINE_SCHEDULES (Thông tư 10/2024/TT-BYT)', () => {
  it('mỗi vắc-xin có khoá nguồn riêng, tên riêng, ít nhất một mũi', () => {
    const refs = BYT_VACCINE_SCHEDULES.map((s) => s.sourceRef);
    expect(new Set(refs).size).toBe(refs.length);
    expect(new Set(BYT_VACCINE_SCHEDULES.map((s) => s.name)).size).toBe(BYT_VACCINE_SCHEDULES.length);
    for (const s of BYT_VACCINE_SCHEDULES) expect(s.doses.length).toBeGreaterThan(0);
  });

  it('mọi lịch qua đúng bộ kiểm lịch mũi của danh mục vắc-xin (số mũi liên tục, nhắc lại đứng sau, tuổi không giảm)', () => {
    for (const s of BYT_VACCINE_SCHEDULES) {
      const doses: VaccineDoseInput[] = s.doses.map((d, i) => ({
        doseNo: i + 1,
        isBooster: d.isBooster,
        minAge: d.minAge,
        recommendedAge: null,
        minInterval: d.minInterval ?? null,
        note: d.note ?? null,
      }));
      expect(findVaccineScheduleProblem(doses), s.name).toBeNull();
    }
  });

  it('chép đúng các mốc then chốt của văn bản (đối chiếu từng dòng)', () => {
    const byRef = (part: string) => BYT_VACCINE_SCHEDULES.find((s) => s.sourceRef.includes(part))!;
    // Bạch hầu phối hợp: 3 mũi từ 02 tháng, nhắc lại lúc đủ 18 tháng.
    const diphtheria = byRef('mục 3, vắc xin phối hợp có chứa thành phần bạch hầu').doses;
    expect(diphtheria.map((d) => [d.isBooster, d.minAge.value, d.minAge.unit])).toEqual([
      [false, 2, 'MONTH'],
      [false, 2, 'MONTH'],
      [false, 2, 'MONTH'],
      [true, 18, 'MONTH'],
    ]);
    expect(diphtheria[1]!.minInterval).toEqual({ value: 1, unit: 'MONTH' });
    // Bại liệt tiêm: đủ 5 tháng và đủ 9 tháng.
    expect(byRef('vắc xin bại liệt tiêm').doses.map((d) => d.minAge.value)).toEqual([5, 9]);
    // Sởi: chứa sởi 9 tháng; phối hợp 18 tháng. Rota: 2 mũi.
    expect(byRef('vắc xin có chứa thành phần sởi').doses[0]!.minAge).toEqual({ value: 9, unit: 'MONTH' });
    expect(byRef('vắc xin phối hợp có chứa thành phần sởi').doses[0]!.minAge).toEqual({ value: 18, unit: 'MONTH' });
    expect(byRef('vắc xin Rota').doses).toHaveLength(2);
    // Viêm não Nhật Bản B: 3 mũi, mũi 2 cách 1 – 2 tuần.
    const je = byRef('viêm não Nhật Bản B').doses;
    expect(je).toHaveLength(3);
    expect(je[1]!.minInterval).toEqual({ value: 1, unit: 'WEEK' });
  });
});
