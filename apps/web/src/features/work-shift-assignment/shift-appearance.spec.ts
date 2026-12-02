import { describe, expect, it } from 'vitest';
import { formatHours, hoursBetween, personInitials, shiftPillStyle, shiftShortName, shiftTintStyle } from './shift-appearance';

describe('shift-appearance', () => {
  it('nền thẻ ca là màu ca pha 12% với trắng, chữ pha 72% với đen (đúng mockup)', () => {
    expect(shiftTintStyle('#059669')).toEqual({
      background: 'color-mix(in srgb, #059669 12%, #fff)',
      color: 'color-mix(in srgb, #059669 72%, #000)',
    });
    expect(shiftPillStyle('#d97706').borderColor).toBe('color-mix(in srgb, #d97706 40%, #fff)');
  });

  it('tên ngắn của ca', () => {
    expect(shiftShortName('Ca sáng')).toBe('Sáng');
    expect(shiftShortName('ca chiều')).toBe('Chiều');
    expect(shiftShortName('Hành chính')).toBe('Hành chính');
    expect(shiftShortName('Ca')).toBe('Ca');
  });

  it('chữ cái đầu avatar lấy hai từ cuối, bỏ chức danh viết tắt', () => {
    expect(personInitials('BS. Nguyễn Thanh Phong')).toBe('TP');
    expect(personInitials('Lễ tân Ngọc Trâm')).toBe('NT');
    expect(personInitials('Trần Gia Bảo')).toBe('GB');
    expect(personInitials('Admin')).toBe('A');
  });

  it('số giờ của ca', () => {
    expect(hoursBetween('07:30', '11:30')).toBe(4);
    expect(hoursBetween('17:30', '22:00')).toBe(4.5);
    expect(formatHours(4)).toBe('4');
    expect(formatHours(4.5)).toBe('4.5');
  });
});
