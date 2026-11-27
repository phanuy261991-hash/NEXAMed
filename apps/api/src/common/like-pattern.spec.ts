import { describe, expect, it } from 'vitest';
import { escapeLikePattern } from './like-pattern';

describe('escapeLikePattern', () => {
  it('thoát %, _ và ký tự thoát', () => {
    expect(escapeLikePattern('50%_a\\b')).toBe('50\\%\\_a\\\\b');
  });
  it('giữ nguyên chuỗi thường, kể cả tiếng Việt có dấu', () => {
    expect(escapeLikePattern('Nguyễn Văn An')).toBe('Nguyễn Văn An');
    expect(escapeLikePattern('')).toBe('');
  });
});
