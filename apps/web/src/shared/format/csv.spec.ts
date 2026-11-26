import { describe, expect, it } from 'vitest';
import { toCsv } from './csv';

describe('toCsv', () => {
  it('nối dòng bằng CRLF, ô thường để nguyên', () => {
    expect(toCsv(['Dòng', 'Lý do'], [['12', 'Thiếu giá']])).toBe('Dòng,Lý do\r\n12,Thiếu giá');
  });

  it('bọc nháy ô có dấu phẩy, xuống dòng; nháy kép được nhân đôi', () => {
    expect(toCsv(['a'], [['x, y'], ['dòng 1\ndòng 2'], ['nói "có"']])).toBe('a\r\n"x, y"\r\n"dòng 1\ndòng 2"\r\n"nói ""có"""');
  });

  it('chỉ có tiêu đề khi không có dòng', () => {
    expect(toCsv(['Sheet', 'Dòng'], [])).toBe('Sheet,Dòng');
  });
});
