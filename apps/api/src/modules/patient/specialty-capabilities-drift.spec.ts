import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HEAD_CIRCUMFERENCE_MAX_AGE_YEARS, SPECIALTY_IDS, specialtyCapabilities } from '@nexamed/shared';

/**
 * `apps/web` chỉ import KIỂU từ `@nexamed/shared` nên khai lại bảng khả năng chuyên khoa ở `specialty-capabilities.ts` (gói Nhi N1, #330).
 * Test này nằm ở API (import được giá trị từ shared) để hai bản không lệch nhau.
 */
describe('bảng khả năng chuyên khoa khớp giữa shared và web', () => {
  const webFile = readFileSync(resolve(__dirname, '../../../../web/src/features/branch/specialty-capabilities.ts'), 'utf8');

  it('từng loại: cờ khả năng giống nhau', () => {
    for (const id of SPECIALTY_IDS) {
      const caps = specialtyCapabilities([id]);
      const line = `${id}: { headCircumference: ${caps.headCircumference}, birthHistory: ${caps.birthHistory}, weightStepGram: ${caps.weightStepGram}, growthChart: ${caps.growthChart}, childReports: ${caps.childReports}, pregnancyEpisode: ${caps.pregnancyEpisode}, obgynRecords: ${caps.obgynRecords} }`;
      expect(webFile, `bảng web thiếu hoặc lệch dòng của loại ${id}`).toContain(line);
    }
  });

  it('mốc tuổi tối đa còn nhập vòng đầu', () => {
    expect(webFile).toContain(`HEAD_CIRCUMFERENCE_MAX_AGE_YEARS = ${HEAD_CIRCUMFERENCE_MAX_AGE_YEARS}`);
  });
});
