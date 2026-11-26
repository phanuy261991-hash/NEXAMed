import { describe, expect, it } from 'vitest';
import { checkPasswordRequirements, COMMON_PASSWORDS } from '@nexamed/shared';
import { checkPasswordRequirementsPreview, COMMON_PASSWORDS_PREVIEW } from './password-policy-preview';

// Bản sao phía web của `packages/shared/src/password-policy.ts` — test giữ hai bản không lệch nhau (#305).
describe('password-policy-preview khớp packages/shared', () => {
  it('cùng danh sách mật khẩu phổ biến', () => {
    expect([...COMMON_PASSWORDS_PREVIEW]).toEqual([...COMMON_PASSWORDS]);
  });

  const samples: Array<[string, string]> = [
    ['', 'mai.tran'],
    ['abc', 'mai.tran'],
    ['chuchucuchu', 'mai.tran'],
    ['12345678', 'mai.tran'],
    ['Moi@Pass2026', 'mai.tran'],
    ['xMAI.tranx9', 'mai.tran'],
    ['Password123', 'mai.tran'],
    ['PASSWORD123', 'mai.tran'],
    ['abc12345', 'ab'],
    ['ab12cd34', 'ab'],
    ['Tiếng-Việt9', 'mai.tran'],
  ];
  it.each(samples)('cùng kết quả cho %j (tên đăng nhập %j)', (password, username) => {
    expect(checkPasswordRequirementsPreview(password, username)).toEqual(checkPasswordRequirements(password, username));
  });
});
