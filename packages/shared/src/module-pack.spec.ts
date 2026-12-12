import { describe, expect, it } from 'vitest';
import { MODULE_PACK_IDS, MODULE_PACK_OPTIONS, enabledModulePacksSchema, modulePackLabel, resolveEnabledModulePacks } from './module-pack';

describe('gói chức năng bổ sung theo công ty (module-pack)', () => {
  it('mỗi mã đều có nhãn + mô tả, đúng thứ tự khai báo', () => {
    expect(MODULE_PACK_OPTIONS.map((o) => o.id)).toEqual([...MODULE_PACK_IDS]);
    for (const o of MODULE_PACK_OPTIONS) {
      expect(o.label).not.toBe('');
      expect(o.description).not.toBe('');
    }
    expect(modulePackLabel('vaccination')).toBe('Tiêm chủng & vắc-xin');
    expect(modulePackLabel('khac')).toBe('khac');
  });

  it('danh sách bật: rỗng được, không trùng, không mã lạ', () => {
    expect(enabledModulePacksSchema.safeParse([]).success).toBe(true);
    expect(enabledModulePacksSchema.safeParse(['vaccination']).success).toBe(true);
    expect(enabledModulePacksSchema.safeParse(['vaccination', 'vaccination']).success).toBe(false);
    expect(enabledModulePacksSchema.safeParse(['lab']).success).toBe(false);
  });

  it('chỉ tính dòng đang bật; mã lạ và dòng trùng bị bỏ qua; không có dòng = không gói nào', () => {
    expect(resolveEnabledModulePacks([])).toEqual([]);
    expect(resolveEnabledModulePacks([{ moduleCode: 'vaccination', isEnabled: false }])).toEqual([]);
    expect(resolveEnabledModulePacks([{ moduleCode: 'vaccination', isEnabled: true }])).toEqual(['vaccination']);
    expect(
      resolveEnabledModulePacks([
        { moduleCode: 'khong-co', isEnabled: true },
        { moduleCode: 'vaccination', isEnabled: true },
        { moduleCode: 'vaccination', isEnabled: true },
      ]),
    ).toEqual(['vaccination']);
  });
});
