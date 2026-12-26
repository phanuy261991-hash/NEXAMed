import { describe, expect, it } from 'vitest';
import * as shared from '@nexamed/shared';
import { USAGE_TIMING_OPTIONS, formatDrugUsage, routeDisplayName } from './prescription-usage';

describe('formatDrugUsage', () => {
  it('khớp từng chữ với bản ở @nexamed/shared (chặn hai bản lệch nhau)', () => {
    expect(USAGE_TIMING_OPTIONS.map((o) => o.value)).toEqual(shared.usageTimingSchema.options);
    for (const routeName of ['Uống', null])
      for (const usageTiming of [...shared.usageTimingSchema.options, null])
        for (const instruction of [null, '  ', 'Uống nhiều nước', 'Uống sau ăn no']) {
          const item = { routeName, usageTiming, instruction };
          expect(formatDrugUsage(item), JSON.stringify(item)).toBe(shared.formatDrugUsage(item));
        }
  });

  it.each([
    [{ routeName: 'Uống', usageTiming: 'AFTER_MEAL', instruction: null }, 'Uống sau ăn'],
    [{ routeName: 'Uống', usageTiming: 'ANY_TIME', instruction: null }, 'Uống, không phụ thuộc bữa ăn'],
    [{ routeName: null, usageTiming: null, instruction: null }, ''],
  ] as const)('%o → %s', (item, text) => expect(formatDrugUsage(item)).toBe(text));
});

it('routeDisplayName: tên viết tắt và "Khác" hiện tên đầy đủ', () => {
  expect(routeDisplayName({ name: 'Tiêm IV', fullName: 'Tiêm tĩnh mạch' })).toBe('Tiêm tĩnh mạch');
  expect(routeDisplayName({ name: 'Khác', fullName: 'Đặt dưới lưỡi' })).toBe('Đặt dưới lưỡi');
  expect(routeDisplayName({ name: 'Uống', fullName: 'Đường uống' })).toBe('Uống');
  expect(routeDisplayName({ name: 'Tiêm SC', fullName: null })).toBe('Tiêm SC');
});
