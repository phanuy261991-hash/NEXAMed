import { describe, expect, it } from 'vitest';
import { describeIp, LOGIN_RESULT_LABELS, LOGIN_RESULT_TONE, LOGIN_TONE_CLASSES, UNKNOWN_IP_LABEL } from './login-history-model';
import { splitDateTimeVn } from '../../shared/format/time';

describe('describeIp', () => {
  it('IP thật được giữ nguyên', () => {
    expect(describeIp('192.168.3.12')).toEqual({ text: '192.168.3.12', known: true });
  });

  it('null (cổng Docker che IP) hiện "Không xác định"', () => {
    expect(describeIp(null)).toEqual({ text: UNKNOWN_IP_LABEL, known: false });
    expect(UNKNOWN_IP_LABEL).toBe('Không xác định');
  });
});

describe('nhãn và tín hiệu kết quả', () => {
  it('mỗi kết quả có nhãn tiếng Việt và màu: thành công xanh, sai mật khẩu đỏ, khoá/mở khoá vàng', () => {
    expect(LOGIN_RESULT_LABELS).toEqual({
      SUCCESS: 'Thành công',
      FAILED: 'Sai mật khẩu',
      LOCKED: 'Tài khoản bị khoá',
      UNLOCKED_TRUSTED_DEVICE: 'Mở khoá nhờ máy quen',
    });
    expect(LOGIN_RESULT_TONE).toEqual({ SUCCESS: 'ok', FAILED: 'bad', LOCKED: 'warn', UNLOCKED_TRUSTED_DEVICE: 'warn' });
    expect(Object.keys(LOGIN_TONE_CLASSES).sort()).toEqual(['bad', 'ok', 'warn']);
  });
});

describe('splitDateTimeVn', () => {
  it('đổi UTC sang giờ Việt Nam, kể cả qua nửa đêm', () => {
    expect(splitDateTimeVn('2026-11-27T01:00:19.000Z')).toEqual({ time: '08:00:19', date: '27/11/2026' });
    expect(splitDateTimeVn('2026-11-26T17:30:05.000Z')).toEqual({ time: '00:30:05', date: '27/11/2026' });
  });
});
