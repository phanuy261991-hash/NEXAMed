import { describe, expect, it } from 'vitest';
import { ACTIVE_INGREDIENT_SEED } from './active-ingredient-seed.data';
import { CROSS_ALLERGY_GROUP_SEED } from './cross-allergy-group-seed.data';
import { normalizeIngredientName, planActiveIngredientSeed, stripSaltSuffixes, type ExistingIngredient } from './active-ingredient-seed';

const have = (over: Partial<ExistingIngredient> & { id: string; name: string }): ExistingIngredient => ({
  altNames: [],
  atcCode: null,
  crossAllergyGroupCode: null,
  ...over,
});

describe('kho hoạt chất mặc định (#338)', () => {
  it('đủ bộ từ 3 tệp: 500 mục nguồn − 1 phối hợp − 3 biến thể gộp = 496', () => {
    expect(ACTIVE_INGREDIENT_SEED).toHaveLength(496);
  });

  it('tên không trùng nhau sau khi chuẩn hoá', () => {
    const keys = ACTIVE_INGREDIENT_SEED.map((s) => normalizeIngredientName(s.name));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('mã ATC là tuỳ chọn; có thì đúng 7 ký tự', () => {
    for (const s of ACTIVE_INGREDIENT_SEED) if (s.atc !== null) expect(s.atc).toMatch(/^[A-Z][0-9]{2}[A-Z]{2}[0-9]{2}$/);
    expect(ACTIVE_INGREDIENT_SEED.find((s) => s.name === 'Vilanterol')?.atc).toBeNull();
    expect(ACTIVE_INGREDIENT_SEED.find((s) => /^Oresol/.test(s.name))?.atc).toBeNull();
  });

  it('thuốc phối hợp HC254 không có trong kho', () => {
    expect(ACTIVE_INGREDIENT_SEED.some((s) => s.name.includes('+'))).toBe(false);
  });

  it('mọi mã nhóm dị ứng chéo của hoạt chất đều có trong danh sách nhóm; có 108 nhóm, mã không trùng', () => {
    const codes = new Set(CROSS_ALLERGY_GROUP_SEED.map((g) => g.code));
    expect(CROSS_ALLERGY_GROUP_SEED).toHaveLength(108);
    expect(codes.size).toBe(108);
    for (const s of ACTIVE_INGREDIENT_SEED) if (s.group !== null) expect(codes.has(s.group)).toBe(true);
  });
});

describe('planActiveIngredientSeed', () => {
  it('bỏ hậu tố muối cuối nhưng không bỏ "clorid"', () => {
    expect(stripSaltSuffixes('ambroxol hydroclorid')).toBe('ambroxol');
    expect(stripSaltSuffixes('bisoprolol fumarat')).toBe('bisoprolol');
    expect(stripSaltSuffixes('natri clorid')).toBe('natri clorid');
  });

  it('công ty trống: tạo mới đủ bộ', () => {
    const plan = planActiveIngredientSeed([]);
    expect(plan.create).toHaveLength(496);
    expect(plan.fill).toHaveLength(0);
  });

  it('mục trùng (khác muối) chỉ điền phần thiếu, không tạo trùng', () => {
    const plan = planActiveIngredientSeed([have({ id: 'a', name: 'Ambroxol hydroclorid' })]);
    expect(plan.create.some((s) => s.name === 'Ambroxol')).toBe(false);
    expect(plan.create).toHaveLength(495);
    const patch = plan.fill.find((p) => p.id === 'a');
    expect(patch?.atcCode).toBe(ACTIVE_INGREDIENT_SEED.find((s) => s.name === 'Ambroxol')?.atc);
    expect(patch?.altNames).toContain('Ambroxol');
  });

  it('không đè ATC/nhóm phòng khám đã nhập', () => {
    const plan = planActiveIngredientSeed([have({ id: 'a', name: 'Amoxicillin', atcCode: 'J01CA04', crossAllergyGroupCode: 'NHOM_RIENG' })]);
    const patch = plan.fill.find((p) => p.id === 'a');
    expect(patch?.atcCode).toBeUndefined();
    expect(patch?.crossAllergyGroupCode).toBeUndefined();
  });

  it('khớp được qua tên khác của mục đã có', () => {
    const plan = planActiveIngredientSeed([have({ id: 'x', name: 'Thuốc tên riêng', altNames: ['Paracetamol'] })]);
    expect(plan.create.some((s) => normalizeIngredientName(s.name) === 'paracetamol')).toBe(false);
  });

  it('chạy lại lần hai (đã điền xong) không còn gì để điền hay tạo', () => {
    const first = planActiveIngredientSeed([]);
    const existing = first.create.map((s, i) =>
      have({ id: `i${i}`, name: s.name, altNames: [...s.altNames], atcCode: s.atc, crossAllergyGroupCode: s.group }),
    );
    const second = planActiveIngredientSeed(existing);
    expect(second.create).toHaveLength(0);
    expect(second.fill).toHaveLength(0);
  });
});
