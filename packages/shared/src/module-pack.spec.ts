import { describe, expect, it } from 'vitest';
import { MODULE_PACK_IDS, MODULE_PACK_OPTIONS, enabledModulePacksSchema, isServiceKindEnabled, modulePackLabel, resolveEnabledModulePacks } from './module-pack';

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
    expect(enabledModulePacksSchema.safeParse(['khong-co']).success).toBe(false);
  });

  it('loại dịch vụ cần gói nào để làm tại phòng khám; thủ thuật không cần gói', () => {
    const kinds = ['LAB', 'IMAGING', 'FUNCTIONAL', 'PROCEDURE'] as const;
    const allowed = (packs: Parameters<typeof isServiceKindEnabled>[1]) => kinds.filter((k) => isServiceKindEnabled(k, packs));
    expect(allowed([])).toEqual(['PROCEDURE']);
    expect(allowed(['lab'])).toEqual(['LAB', 'PROCEDURE']);
    expect(allowed(['imaging'])).toEqual(['IMAGING', 'FUNCTIONAL', 'PROCEDURE']);
    expect(allowed(['lab', 'imaging'])).toEqual([...kinds]);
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
