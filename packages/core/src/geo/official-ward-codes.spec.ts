import { describe, expect, it } from 'vitest';
import { WARD_ITEMS } from './data';
import { officialWardCode } from './official-ward-codes';

describe('officialWardCode', () => {
  it('mọi phường/xã của danh mục đều có mã chính thức 5 số, không trùng nhau', () => {
    const codes = WARD_ITEMS.map((w) => officialWardCode(w.code));
    expect(codes.every((c) => c !== null && /^\d{5}$/.test(c))).toBe(true);
    expect(new Set(codes).size).toBe(WARD_ITEMS.length);
  });

  it('đúng một số xã đã đối chiếu tay; mã lạ hoặc tên gõ tay thì null', () => {
    expect(officialWardCode('60319078')).toBe('23954');
    expect(officialWardCode('70305005')).toBe('24846');
    expect(officialWardCode('Phường Bến Nghé')).toBeNull();
    expect(officialWardCode(null)).toBeNull();
  });
});
