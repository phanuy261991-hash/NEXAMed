import { describe, expect, it } from 'vitest';
import { doseState, patientPackState, splitPatientPacks } from './vaccine-pack-patient';

const TODAY = '2026-12-16';

describe('patientPackState / splitPatientPacks', () => {
  const pending = { id: 'p', status: 'PENDING_PAYMENT' as const, expiresOn: null };
  const active = { id: 'a', status: 'PAID' as const, expiresOn: TODAY };
  const expired = { id: 'e', status: 'PAID' as const, expiresOn: '2026-12-15' };
  const refunded = { id: 'r', status: 'REFUNDED' as const, expiresOn: '2027-12-01' };

  it('gói còn hạn đến hết ngày hạn dùng; qua ngày là hết hạn', () => {
    expect(patientPackState(active, TODAY)).toBe('ACTIVE');
    expect(patientPackState(expired, TODAY)).toBe('EXPIRED');
    expect(patientPackState(pending, TODAY)).toBe('PENDING');
    expect(patientPackState(refunded, TODAY)).toBe('REFUNDED');
  });

  it('chờ thu + đang dùng ở trên, hết hạn + đã hoàn vào mục kết thúc, giữ thứ tự', () => {
    const { current, ended } = splitPatientPacks([expired, pending, refunded, active], TODAY);
    expect(current.map((p) => p.id)).toEqual(['p', 'a']);
    expect(ended.map((p) => p.id)).toEqual(['e', 'r']);
  });
});

describe('doseState', () => {
  it('quá hẹn trước hôm nay, sắp đến trong 7 ngày (kể cả hôm nay), còn lại dự kiến', () => {
    expect(doseState('2026-12-15', TODAY, 7)).toBe('OVERDUE');
    expect(doseState(TODAY, TODAY, 7)).toBe('SOON');
    expect(doseState('2026-12-23', TODAY, 7)).toBe('SOON');
    expect(doseState('2026-12-24', TODAY, 7)).toBe('PLANNED');
    expect(doseState('2027-01-05', '2026-12-31', 7)).toBe('SOON');
  });

  it('số ngày Sắp đến theo cấu hình', () => {
    expect(doseState('2026-12-23', TODAY, 3)).toBe('PLANNED');
    expect(doseState('2026-12-19', TODAY, 3)).toBe('SOON');
  });
});
