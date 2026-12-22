import { describe, expect, it } from 'vitest';
import { defaultBackupDir } from './service';

describe('thư mục sao lưu mặc định', () => {
  it('ưu tiên gợi ý của script khởi động', () => {
    expect(defaultBackupDir('C:\\NEXAMed', 'E:\\NEXAMed-backup')).toBe('E:\\NEXAMed-backup');
  });
  it('không có gợi ý: dùng đúng ổ đang cài, không đoán ổ D', () => {
    expect(defaultBackupDir('C:\\NEXAMed')).toBe('C:\\NEXAMed-backup');
    expect(defaultBackupDir('e:\\phong-kham')).toBe('E:\\NEXAMed-backup');
  });
  it('Linux/NAS', () => {
    expect(defaultBackupDir('/opt/nexamed')).toBe('/srv/nexamed-backup');
  });
});
