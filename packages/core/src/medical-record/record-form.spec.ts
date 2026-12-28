import { describe, expect, it } from 'vitest';
import { SPECIALTY_IDS } from '@nexamed/shared';
import { DEFAULT_RECORD_FORM_CODE, recordFormCodeForSpecialty } from './record-form';

describe('mẫu bệnh án theo chuyên khoa (#359)', () => {
  it('Đa khoa, Nhi khoa, Sản phụ khoa đều ra MS 15/BV-01 (Phụ lục XXVIII không có mẫu ngoại trú riêng)', () => {
    for (const id of SPECIALTY_IDS) expect(recordFormCodeForSpecialty(id)).toBe('15/BV-01');
  });

  it('chuyên khoa lạ → mẫu chung', () => {
    expect(recordFormCodeForSpecialty('khong-co')).toBe(DEFAULT_RECORD_FORM_CODE);
  });
});
