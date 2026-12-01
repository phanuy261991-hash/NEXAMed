import { describe, expect, it } from 'vitest';
import { BALANCE_GRID, EXPIRY_GRID } from './stock-balance-grid';

/** Rộng vùng nội dung ở màn laptop 1280px (trừ thanh bên 240px và lề): bảng phải vừa khung này, không bắt cuộn ngang. */
const CONTENT_WIDTH_1280 = 1014;

describe('Khuôn cột bảng Tồn kho', () => {
  it('vừa khung màn 1280px, không bắt cuộn ngang (ca lỗi cũ: tối thiểu khai 900 nhưng cột cố định đã 958 → cột Tên thuốc bị ép về 0)', () => {
    expect(BALANCE_GRID.minWidth).toBeLessThanOrEqual(CONTENT_WIDTH_1280);
    expect(EXPIRY_GRID.minWidth).toBeLessThanOrEqual(CONTENT_WIDTH_1280);
  });

  it('cột Tên thuốc / vật tư luôn còn chỗ đọc được', () => {
    expect(BALANCE_GRID.template).toContain('minmax(150px, 1.6fr)');
    expect(EXPIRY_GRID.template).toContain('minmax(180px, 1.6fr)');
  });
});
