import { describe, expect, it } from 'vitest';
import { isAppointmentDetailRestricted } from './appointment-creator-scope';

const ME = 'user-me';
const base = { creatorScopeEnabled: true, dataScope: 'created' as const, createdBy: 'user-other', actorId: ME };

describe('isAppointmentDetailRestricted', () => {
  it('bật + phạm vi created + lịch người khác tạo → bị ẩn', () => {
    expect(isAppointmentDetailRestricted(base)).toBe(true);
  });
  it('lịch do chính mình tạo → không ẩn', () => {
    expect(isAppointmentDetailRestricted({ ...base, createdBy: ME })).toBe(false);
  });
  it('lịch không có người tạo (đặt online/hệ thống) → coi như người khác', () => {
    expect(isAppointmentDetailRestricted({ ...base, createdBy: null })).toBe(true);
  });
  it('công tắc TẮT → không ẩn dù vai trò có phạm vi created', () => {
    expect(isAppointmentDetailRestricted({ ...base, creatorScopeEnabled: false })).toBe(false);
  });
  it('phạm vi khác created (global/personal/department/none) → không áp dụng', () => {
    for (const dataScope of ['global', 'personal', 'department', 'none'] as const) {
      expect(isAppointmentDetailRestricted({ ...base, dataScope })).toBe(false);
    }
  });
});
