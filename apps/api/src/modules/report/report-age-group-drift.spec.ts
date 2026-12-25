import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLINICAL_SEASON_MIN_PREVIOUS, PATIENT_RETURN_SCHEDULED_TOLERANCE_DAYS, PATIENT_RETURN_WINDOW_DAYS, REPORT_AGE_GROUPS, REPORT_AGE_GROUP_IDS } from '@nexamed/shared';

/** `apps/web` chỉ import KIỂU từ `@nexamed/shared` nên khai lại nhãn nhóm tuổi và vài hằng số (#352); test này giữ hai bản không lệch nhau. */
describe('nhóm tuổi và hằng số báo cáo khớp giữa shared và web', () => {
  const web = (path: string) => readFileSync(resolve(__dirname, '../../../../web/src/features/report', path), 'utf8');

  it('nhãn và thứ tự nhóm tuổi', () => {
    const file = web('report-age-group.ts');
    const positions = REPORT_AGE_GROUP_IDS.map((id) => file.indexOf(`${id}: '${REPORT_AGE_GROUPS[id].label}'`));
    expect(positions.every((p) => p > 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  it('hằng số của Tỷ lệ quay lại và Mùa bệnh', () => {
    expect(web('patients/patients-model.ts')).toContain(`RETURN_WINDOW_DAYS = [${PATIENT_RETURN_WINDOW_DAYS.join(', ')}]`);
    expect(web('patients/patients-model.ts')).toContain(`RETURN_SCHEDULED_TOLERANCE_DAYS = ${PATIENT_RETURN_SCHEDULED_TOLERANCE_DAYS};`);
    expect(web('clinical/clinical-model.ts')).toContain(`SEASON_MIN_PREVIOUS = ${CLINICAL_SEASON_MIN_PREVIOUS};`);
  });
});
