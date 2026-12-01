import { describe, expect, it } from 'vitest';
import { scopeOptionsFor } from './scope-options';

const values = (opts: { value: string }[]) => opts.map((o) => o.value);

describe('scopeOptionsFor (#323 — mức "Do tôi tạo")', () => {
  it('công tắc BẬT: quyền xem/sửa/huỷ lịch hẹn có thêm mức "Do tôi tạo" ngay sau "Không"', () => {
    for (const action of ['read', 'update', 'cancel']) {
      const opts = scopeOptionsFor({ module: 'appointment', action, dataScope: 'global' }, true);
      expect(values(opts)).toEqual(['none', 'created', 'personal', 'department', 'global']);
      expect(opts[1]!.label).toBe('Do tôi tạo');
    }
  });

  it('công tắc TẮT: không có mức "Do tôi tạo"', () => {
    expect(values(scopeOptionsFor({ module: 'appointment', action: 'read', dataScope: 'global' }, false))).toEqual(['none', 'personal', 'department', 'global']);
  });

  it('công tắc TẮT nhưng đã chọn từ trước: vẫn hiện, nhãn nêu rõ đang tắt', () => {
    const opts = scopeOptionsFor({ module: 'appointment', action: 'read', dataScope: 'created' }, false);
    expect(values(opts)).toContain('created');
    expect(opts.find((o) => o.value === 'created')!.label).toBe('Do tôi tạo (đang tắt)');
  });

  it('quyền khác (kể cả lịch hẹn "Thêm") không bao giờ có mức "Do tôi tạo"', () => {
    expect(values(scopeOptionsFor({ module: 'appointment', action: 'create', dataScope: 'global' }, true))).not.toContain('created');
    expect(values(scopeOptionsFor({ module: 'patient', action: 'read', dataScope: 'global' }, true))).not.toContain('created');
  });
});
