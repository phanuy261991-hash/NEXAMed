import { describe, expect, it } from 'vitest';
import { MODULE_PACK_IDS, MODULE_PACK_OPTIONS } from '@nexamed/shared';
import { MODULE_PACK_CHOICES, MODULE_PACK_ORDER } from './module-pack-choices';

describe('nhãn gói chức năng bổ sung ở web khớp @nexamed/shared', () => {
  it('đủ mọi gói, đúng thứ tự', () => {
    expect(MODULE_PACK_ORDER).toEqual([...MODULE_PACK_IDS]);
  });

  it('nhãn và mô tả trùng với shared', () => {
    for (const option of MODULE_PACK_OPTIONS) {
      expect(MODULE_PACK_CHOICES[option.id]).toEqual({ label: option.label, description: option.description });
    }
  });
});
