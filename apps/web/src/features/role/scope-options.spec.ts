import { describe, expect, it } from 'vitest';
import type { DataScope } from '@nexamed/shared';
import { scopeOptionsFor } from './scope-options';

const values = (opts: { value: string }[]) => opts.map((o) => o.value);
const appointmentRead = (dataScope: DataScope) => ({ dataScope, supportedScopes: ['none', 'created', 'personal', 'global'] as DataScope[] });

describe('scopeOptionsFor', () => {
  it('chỉ hiện các mức có tác dụng với quyền đó (#355)', () => {
    expect(values(scopeOptionsFor({ dataScope: 'none', supportedScopes: ['none', 'global'] }, true))).toEqual(['none', 'global']);
    expect(scopeOptionsFor({ dataScope: 'none', supportedScopes: ['none', 'department', 'global'] }, true).map((o) => o.label)).toEqual(['Không', 'Khoa/phòng', 'Toàn bộ']);
  });

  it('"Do tôi tạo" (#323): công tắc BẬT thì hiện, TẮT thì ẩn', () => {
    expect(values(scopeOptionsFor(appointmentRead('global'), true))).toEqual(['none', 'created', 'personal', 'global']);
    expect(values(scopeOptionsFor(appointmentRead('global'), false))).toEqual(['none', 'personal', 'global']);
  });

  it('"Do tôi tạo": công tắc TẮT nhưng đã chọn từ trước thì vẫn hiện, nhãn nêu rõ đang tắt', () => {
    expect(scopeOptionsFor(appointmentRead('created'), false).find((o) => o.value === 'created')!.label).toBe('Do tôi tạo (đang tắt)');
  });
});
