import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { failedSources } from './failed-sources';

const denied = new ApiError('PERMISSION_DENIED', 'Không có quyền');
const source = (label: string, over: Partial<{ isError: boolean; data: unknown; error: unknown }>, required?: boolean) => ({
  label,
  required,
  query: { isError: false, data: undefined, error: null, refetch: () => undefined, ...over },
});

describe('failedSources', () => {
  it('tách danh mục tải lỗi và danh mục bắt buộc mà tài khoản không có quyền', () => {
    const result = failedSources([
      source('kho', { isError: true, error: new Error('Failed to fetch') }),
      source('nhà cung cấp', { data: [] }),
      source('đơn vị tính', { isError: true, data: [1], error: new Error('x') }),
      source('tài khoản quỹ', { isError: true, error: denied }),
      source('loại tiếp nhận', { isError: true, error: denied }, true),
      source('khoa', {}),
    ]);
    expect(result.failed.map((s) => s.label)).toEqual(['kho']);
    expect(result.denied.map((s) => s.label)).toEqual(['loại tiếp nhận']);
  });
});
