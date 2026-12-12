import { describe, expect, it } from 'vitest';
import { parseModulePackList } from './tenant-module.helper';

describe('parseModulePackList (biến TENANT_MODULES của script cài đặt)', () => {
  it('không đặt / rỗng / chỉ dấu phẩy = không gói nào', () => {
    expect(parseModulePackList(undefined)).toEqual([]);
    expect(parseModulePackList('')).toEqual([]);
    expect(parseModulePackList(' , ')).toEqual([]);
  });

  it('nhận mã hợp lệ, bỏ khoảng trắng', () => {
    expect(parseModulePackList(' vaccination ')).toEqual(['vaccination']);
  });

  it('mã lạ hoặc trùng là lỗi tiếng Việt nêu các mã hợp lệ', () => {
    expect(() => parseModulePackList('khong-co')).toThrow(/TENANT_MODULES không hợp lệ.*vaccination/);
    expect(() => parseModulePackList('vaccination,vaccination')).toThrow(/không hợp lệ/);
  });
});
