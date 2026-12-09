import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BIRTH_HISTORY_LIMITS } from '@nexamed/shared';

/**
 * `apps/web` chỉ import KIỂU từ `@nexamed/shared` nên khai lại khoảng hợp lệ ở `birth-history-view.ts` (gói Nhi N1, #330).
 * Test này nằm ở API (import được giá trị từ shared) để hai bản không lệch nhau; CSDL có CHECK cùng khoảng (migration `20261209090000_pediatric_birth_history`).
 */
describe('khoảng hợp lệ của Tiền sử sinh khớp giữa shared, web và migration', () => {
  const webFile = readFileSync(resolve(__dirname, '../../../../web/src/features/birth-history/birth-history-view.ts'), 'utf8');
  const migration = readFileSync(resolve(__dirname, '../../../prisma/migrations/20261209090000_pediatric_birth_history/migration.sql'), 'utf8');

  it('khoảng hợp lệ từng ô', () => {
    const L = BIRTH_HISTORY_LIMITS;
    for (const key of ['gestationalAgeWeeks', 'birthWeightGram', 'birthLengthMm', 'birthHeadCircumferenceMm', 'apgar'] as const) {
      expect(webFile).toContain(`${key}: { min: ${L[key].min}, max: ${L[key].max} }`);
    }
    expect(webFile).toContain(`noteMaxLength: ${L.noteMaxLength}`);
  });

  it('CSDL có CHECK cùng khoảng', () => {
    const L = BIRTH_HISTORY_LIMITS;
    expect(migration).toContain(`BETWEEN ${L.gestationalAgeWeeks.min} AND ${L.gestationalAgeWeeks.max}`);
    expect(migration).toContain(`"birth_weight_gram" BETWEEN ${L.birthWeightGram.min} AND ${L.birthWeightGram.max}`);
    expect(migration).toContain(`"birth_length_mm" BETWEEN ${L.birthLengthMm.min} AND ${L.birthLengthMm.max}`);
    expect(migration).toContain(`"birth_head_circumference_mm" BETWEEN ${L.birthHeadCircumferenceMm.min} AND ${L.birthHeadCircumferenceMm.max}`);
    expect(migration).toContain(`"apgar_1" BETWEEN ${L.apgar.min} AND ${L.apgar.max}`);
    expect(migration).toContain(`char_length("note") <= ${L.noteMaxLength}`);
  });
});
